// ─────────────────────────────────────────────────────────────
//  Zoro Companion: Electron main process (wires every module together)
// ─────────────────────────────────────────────────────────────
const { app, ipcMain, screen, dialog, shell, Menu, globalShortcut } = require('electron');
const path = require('path');
const fs = require('fs');

const { Settings } = require('./settings');
const { Store } = require('./store');
const { Classifier } = require('./classifier');
const { discoverPets, loadPet } = require('./petLoader');
const petdex = require('./petdex');
const { Tracker, describe } = require('./tracker');
const { Mover } = require('./mover');
const { UI } = require('./ui');
const { Brain } = require('./brain');
const { Chat } = require('./chat');
const { TTS } = require('./tts');
const { createHookServer } = require('./hookServer');
const { registerHotkeys } = require('./hotkeys');
const { createTray } = require('./tray');
const { createProvider, testProvider } = require('./ai');
const { createOllama } = require('./ai/ollama');
const P = require('./prompts');
const { captureRegion } = require('./capture');
const { DEFAULT_PERSONA } = require('./defaults');

const ROOT = path.join(__dirname, '..', '..');
const RES = path.join(ROOT, 'resources');
const ICONS = {
  app: path.join(RES, 'icons', 'icon.png'),
  normal: path.join(RES, 'icons', 'tray.png'),
  watching: path.join(RES, 'icons', 'tray-watching.png'),
};

if (process.env.ZORO_USER_DATA) app.setPath('userData', process.env.ZORO_USER_DATA);
if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }
if (process.platform === 'win32') app.setAppUserModelId('com.zoro.companion');

let settings, store, classifier, ui, mover, tracker, brain, chat, tts, hooks, trayCtl;
let pets = [];
let currentPet = null;
let lastActive = null;
let hotkeyStatus = {};
let provider = null;
let providerKey = '';
let selfPids = new Set();
const userPetsDir = () => path.join(app.getPath('userData'), 'pets');

// ── helpers ──
function getProvider() {
  const key = JSON.stringify([settings.get().ai, settings.secrets]);
  if (key !== providerKey) { provider = createProvider(settings.get(), settings.secrets); providerKey = key; }
  return provider;
}

function reloadPets() {
  pets = discoverPets(path.join(RES, 'pets'), userPetsDir());
  return pets;
}

function petSummary(p) {
  return { id: p.id, name: p.name, description: p.description, source: p.source, removable: p.removable, sheetUrl: p.sheetUrl, json: p.json };
}

function sendPet() {
  const s = settings.get();
  currentPet = pets.find((p) => p.id === s.petId) || pets[0];
  if (!currentPet) { console.error('No pets found!'); return; }
  ui.petReady = false;
  ui.send('pet', 'pet:load', { pet: petSummary(currentPet), scale: s.scale, frameMs: s.frameMs });
  trayCtl?.refresh();
}

function usePet(id) {
  if (!pets.find((p) => p.id === id)) reloadPets();
  if (!pets.find((p) => p.id === id)) return false;
  settings.update({ petId: id });
  return true;
}

function setWatching(on) {
  settings.update({ watching: { enabled: !!on } });
  if (on) brain.resume();
}

function trayState() {
  const st = brain.status();
  return { ...st, visible: ui.userVisible, pets: pets.map((p) => ({ id: p.id, name: p.name })), petId: currentPet?.id };
}

function pushStatus(st) {
  ui.send('pet', 'pet:status', st);
  ui.send('settings', 'status', st);
  trayCtl?.refresh();
}

function refreshSelfPids() {
  try { selfPids = new Set(app.getAppMetrics().map((m) => m.pid)); } catch { /* ignore */ }
  selfPids.add(process.pid);
}

// ── active window handling ──
function handleRaw(raw) {
  const d = describe(raw, { selfPids, selfExe: process.execPath });
  if (['self', 'shell', 'untitled', 'tiny', 'minimized', 'none'].includes(d.kind)) return;
  if (d.kind === 'desktop') {
    lastActive = null;
    brain.setActiveWindow(null);
    ui.setFullscreenHidden(false);
    mover.followWindow(null);
    return;
  }
  let bounds = { x: raw.l, y: raw.t, width: raw.r - raw.l, height: raw.b - raw.t };
  if (raw.aware === 2 && typeof screen.screenToDipRect === 'function') {
    try { bounds = screen.screenToDipRect(null, bounds); } catch { /* keep physical */ }
  }
  const db = screen.getDisplayMatching(bounds).bounds;
  const fullscreen = Math.abs(bounds.x - db.x) <= 2 && Math.abs(bounds.y - db.y) <= 2
    && Math.abs(bounds.width - db.width) <= 4 && Math.abs(bounds.height - db.height) <= 4;
  const info = {
    hwnd: raw.hwnd, procName: raw.proc || 'unknown', title: raw.title || '', path: raw.path || '',
    bounds, maximized: !!raw.max, fullscreen,
  };
  lastActive = info;
  ui.setFullscreenHidden(settings.get().hideInFullscreen && fullscreen);
  brain.setActiveWindow(info);
  mover.followWindow(info);
}

// ── context menu on the pet ──
function petMenu() {
  const st = brain.status();
  return Menu.buildFromTemplate([
    { label: '💬  Chat', click: () => ui.openChat() },
    { label: '⚔️  Special attack', click: () => ui.intent('special') },
    { label: '📊  Daily recap', click: () => brain.recap() },
    { type: 'separator' },
    { label: st.watching ? '👁  Screen watching: ON (turn off)' : '👁  Screen watching: OFF (turn on)', click: () => setWatching(!st.watching) },
    { label: 'Pause watching 15 min', enabled: st.watching, click: () => brain.pause(15 * 60000) },
    { label: 'Pause watching 1 hour', enabled: st.watching, click: () => brain.pause(60 * 60000) },
    { label: 'Resume watching', enabled: st.watching && st.paused, click: () => brain.resume() },
    { type: 'separator' },
    { label: 'Hide for 10 minutes', click: () => ui.hideFor(10 * 60000) },
    { label: 'Switch pet', submenu: pets.map((p) => ({ label: p.name, type: 'radio', checked: p.id === currentPet?.id, click: () => usePet(p.id) })) },
    { label: '⚙️  Settings…', click: () => ui.openSettings() },
    { label: 'Quit', click: () => app.quit() },
  ]);
}

// ── settings changes ──
function onSettingsChanged(s, prev) {
  ui.applySettings(s);
  if (s.petId !== prev.petId || s.scale !== prev.scale || s.frameMs !== prev.frameMs) sendPet();
  if (JSON.stringify(s.hotkeys) !== JSON.stringify(prev.hotkeys)) applyHotkeys();
  if (s.hookPort !== prev.hookPort) hooks.start();
  if (s.startWithWindows !== prev.startWithWindows) {
    try { app.setLoginItemSettings({ openAtLogin: s.startWithWindows }); } catch { /* ignore */ }
  }
  if (s.followMode !== prev.followMode || s.perchSide !== prev.perchSide) {
    if (mover.perch.kind === 'window') mover.perch = { kind: 'floor' };
    mover.followWindow(lastActive);
  }
  if (JSON.stringify(s.blocklist) !== JSON.stringify(prev.blocklist) && lastActive) brain.setActiveWindow({ ...lastActive, title: lastActive.title });
  if (!s.hideInFullscreen) ui.setFullscreenHidden(false);
  brain.pushStatus();
}

function applyHotkeys() {
  hotkeyStatus = registerHotkeys(settings.get().hotkeys, {
    toggleVisible: () => { ui.toggleVisible(); trayCtl?.refresh(); },
    toggleWatching: () => {
      const st = brain.status();
      if (!st.watching) { setWatching(true); ui.say({ text: '👁 Screen watching ON.', tone: '', actions: [] }); }
      else if (st.paused) { brain.resume(); ui.say({ text: '👁 Watching resumed.', tone: '', actions: [] }); }
      else { brain.pause(Infinity); ui.say({ text: '⏸ Watching paused. Press again to resume.', tone: '', actions: [] }); }
    },
    openChat: () => ui.openChat(),
  });
  ui.send('settings', 'hotkeys', hotkeyStatus);
}

// ── IPC: pet window ──
function setupPetIPC() {
  ipcMain.on('pet:metrics', (_e, m) => {
    const w = Math.max(16, Math.round(m.w));
    const h = Math.max(16, Math.round(m.h));
    mover.setMetrics({ w, h, footPad: m.footPad || 0, topPad: m.topPad || 0, sidePad: m.sidePad || 0 });
    ui.petTopPad = m.topPad || 0;
    ui.petFootPad = m.footPad || 0;
    if (!mover.pos) mover.placeInitial();
    else mover.setPos(mover.pos.x, mover.pos.y);
    ui.petReady = true;
    mover.perch = { kind: 'none' };
    mover.followWindow(lastActive);
    ui.updateVisibility();
    pushStatus(brain.status());
  });
  ipcMain.on('pet:hit', (_e, hit) => {
    mover.hit = !!hit;
    if (!ui.pet) return;
    if (hit) ui.pet.setIgnoreMouseEvents(false);
    else ui.pet.setIgnoreMouseEvents(true, { forward: true });
  });
  ipcMain.on('pet:drag-start', () => { mover.startDrag(); });
  ipcMain.on('pet:drag-end', () => { mover.endDrag(lastActive); });
  ipcMain.on('pet:click', (_e, { count }) => {
    mover.noteInteraction();
    if (count >= 2) ui.intent('special');
    else { ui.intent('greet'); ui.openChat(); }
  });
  ipcMain.on('pet:context', () => { mover.noteInteraction(); petMenu().popup({ window: ui.pet }); });
}

// ── IPC: bubble window ──
function setupBubbleIPC() {
  ipcMain.on('bubble:size', (_e, sz) => ui.onBubbleSize(sz));
  ipcMain.on('bubble:hidden', () => ui.hideBubble());
  ipcMain.on('bubble:chat-send', (_e, text) => chat.send(String(text || '').slice(0, 4000)));
  ipcMain.on('bubble:action', (_e, { action }) => {
    if (action === 'fix') chat.helpFix();
    else if (action === 'open-ai-settings') { ui.hideBubble(); ui.openSettings('ai'); }
    else ui.hideBubble();
  });
}

// ── IPC: settings window ──
function setupSettingsIPC() {
  const handle = (ch, fn) => ipcMain.handle(ch, async (_e, arg) => {
    try { return await fn(arg); } catch (e) { return { error: String(e.message || e) }; }
  });

  handle('settings:get', () => ({ ...settings.publicView(), categories: classifier.names(), defaultPersona: DEFAULT_PERSONA }));
  handle('settings:save', (patch) => { settings.update(patch || {}); return { ...settings.publicView(), categories: classifier.names() }; });
  handle('app:info', () => ({
    version: app.getVersion(),
    platform: process.platform,
    trackerSupported: tracker.supported,
    userData: app.getPath('userData'),
    hooks: hooks.status(),
    hotkeys: hotkeyStatus,
    status: brain.status(),
    lastAIError: brain.lastAIError || '',
    active: lastActive ? { procName: lastActive.procName, title: brain.current?.blocked ? '(private)' : lastActive.title, category: brain.current?.category } : null,
  }));

  handle('pets:list', () => ({ pets: reloadPets().map(petSummary), current: currentPet?.id, userDir: userPetsDir() }));
  handle('pets:use', (id) => ({ ok: usePet(id) }));
  handle('pets:import', async () => {
    const r = await dialog.showOpenDialog(ui.settingsWin, { title: 'Choose a pet folder (with pet.json + spritesheet)', properties: ['openDirectory'] });
    if (r.canceled || !r.filePaths[0]) return { canceled: true };
    const src = r.filePaths[0];
    const pet = loadPet(src, { source: 'import' });
    if (!pet) throw new Error('That folder has no valid pet.json + spritesheet.');
    const dest = path.join(userPetsDir(), path.basename(src).replace(/[^\w.-]+/g, '-'));
    fs.mkdirSync(userPetsDir(), { recursive: true });
    fs.cpSync(src, dest, { recursive: true });
    reloadPets();
    return { ok: true, id: (pets.find((p) => p.dir === dest) || {}).id };
  });
  handle('pets:delete', (id) => {
    const p = pets.find((x) => x.id === id);
    if (!p || !p.removable) throw new Error('Only pets you installed can be deleted.');
    fs.rmSync(p.dir, { recursive: true, force: true });
    reloadPets();
    if (currentPet?.id === id) usePet(pets[0]?.id);
    return { ok: true };
  });
  handle('pets:open-folder', () => { fs.mkdirSync(userPetsDir(), { recursive: true }); shell.openPath(userPetsDir()); return { ok: true }; });
  handle('petdex:search', (q) => petdex.search(q || ''));
  handle('petdex:install', async (slug) => {
    const r = await petdex.install(slug, userPetsDir());
    reloadPets();
    const p = pets.find((x) => x.dir === r.dir);
    return { ok: true, id: p?.id };
  });

  handle('ai:test', async ({ vision } = {}) => {
    let image;
    if (vision) {
      const d = screen.getPrimaryDisplay();
      const shot = await captureRegion(d.bounds, 768);
      image = shot?.b64;
      if (!image) throw new Error('Screen capture failed');
    }
    return testProvider(getProvider(), { image });
  });
  handle('ai:models', async () => ({ models: await getProvider().listModels() }));
  handle('ai:ollama-status', () => createOllama(settings.get().ai.ollama, { temperature: 0.5 }).status());
  handle('ai:ollama-pull', async (model) => {
    const o = createOllama(settings.get().ai.ollama, { temperature: 0.5 });
    let lastSent = 0;
    await o.pull(model, (p) => {
      const now = Date.now();
      if (now - lastSent > 250 || p.status === 'success') { lastSent = now; ui.send('settings', 'ai:pull-progress', { model, ...p }); }
    });
    return { ok: true };
  });

  handle('stats:get', () => {
    const days = store.data.days;
    const keys = Object.keys(days).sort().slice(-7);
    return { today: store.today(), week: keys.map((k) => ({ day: k, ...days[k] })), memory: store.recentMemory(30) };
  });
  handle('stats:recap', () => brain.recap());
  handle('data:delete', () => { store.clearAll(); chat.history = []; return { ok: true }; });

  handle('categories:get', () => ({ text: classifier.rawText() }));
  handle('categories:save', (text) => { classifier.saveRawText(text); brain.refreshCategory(); return { ok: true, names: classifier.names() }; });

  handle('tts:voices', async () => ({ voices: await tts.kokoroVoices() }));
  handle('tts:test', async (text) => tts.speak(text || "Oi. I'm Roronoa Zoro. Let's get stronger together.", { force: true }));
  handle('hooks:status', () => hooks.status());
  handle('hotkeys:status', () => hotkeyStatus);
  handle('shell:open', (url) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { ok: true }; });
  handle('chat:test-say', async () => { await brain.generateAndSay('The user just opened the settings and wants to hear you talk. Introduce yourself briefly.', 'greet', { intent: 'greet', force: true }); return { ok: true }; });
}

// ── app start ──
app.whenReady().then(async () => {
  const userData = app.getPath('userData');
  settings = new Settings(userData); settings.load();
  store = new Store(userData).load();
  const fallback = JSON.parse(fs.readFileSync(path.join(ROOT, 'config', 'fallback-lines.json'), 'utf8'));

  classifier = new Classifier({
    store,
    userConfigPath: path.join(userData, 'categories.json'),
    defaultConfigPath: path.join(ROOT, 'config', 'categories.json'),
    classifyWithAI: async (procName, title, names) => {
      const txt = await getProvider().chat({
        messages: [{ role: 'user', content: P.classifyPrompt(procName, title, names) }],
        json: true, kind: 'chat', maxTokens: 40, timeoutMs: 60000,
      });
      return P.parseJsonLoose(txt)?.category;
    },
  }).load();
  classifier.onLearned = () => brain.refreshCategory();

  ui = new UI({ getSettings: () => settings.get(), iconPath: ICONS.app });
  ui.createPet();
  ui.createBubble();

  mover = new Mover({
    getWin: () => ui.pet,
    getSettings: () => settings.get(),
    onMove: (st) => ui.send('pet', 'pet:move', st),
    onPositionChanged: (r) => ui.setPetRect(r),
  });

  tts = new TTS({ settings, ui, cacheDir: path.join(userData, 'models') });
  tts.onProgress = (p) => ui.send('settings', 'tts:progress', p);

  brain = new Brain({
    settings, store, classifier, ui, tts, fallback,
    getProvider,
    onStatus: (st) => pushStatus(st),
  });
  chat = new Chat({
    settings, brain, ui, tts, mover, getProvider,
    pets: { list: () => pets, use: usePet },
    setWatching,
    openSettings: () => ui.openSettings(),
  });
  hooks = createHookServer({ onEvent: (ev) => brain.agentEvent(ev), getPort: () => settings.get().hookPort });

  reloadPets();
  setupPetIPC();
  setupBubbleIPC();
  setupSettingsIPC();
  settings.onChange(onSettingsChanged);

  ui.pet.webContents.on('did-finish-load', () => { sendPet(); pushStatus(brain.status()); });

  trayCtl = createTray({
    icons: ICONS,
    getState: trayState,
    actions: {
      toggleVisible: () => { ui.toggleVisible(); trayCtl.refresh(); },
      toggleWatching: () => setWatching(!settings.get().watching.enabled),
      pause: (ms) => brain.pause(ms),
      resume: () => brain.resume(),
      openChat: () => ui.openChat(),
      recap: () => brain.recap(),
      usePet,
      openSettings: () => ui.openSettings(),
      quit: () => app.quit(),
    },
  });

  applyHotkeys();
  hooks.start();
  try { app.setLoginItemSettings({ openAtLogin: settings.get().startWithWindows }); } catch { /* ignore */ }

  refreshSelfPids();
  setInterval(refreshSelfPids, 10000);
  tracker = new Tracker();
  tracker.on('raw', handleRaw);
  tracker.on('unsupported', () => console.warn('Active-window tracking is Windows-only; Zoro will stay on the taskbar.'));
  tracker.start();

  setInterval(() => mover.checkCursor(), 120);
  setInterval(() => { if (Math.random() < 0.45) mover.wander(); }, 18000);
  brain.start();

  screen.on('display-metrics-changed', () => mover.refresh(true));
  screen.on('display-removed', () => { mover.perch = { kind: 'none' }; mover.followWindow(lastActive); });

  if (!settings.get().onboarded) ui.openSettings('welcome');
  if (process.env.ZORO_SMOKE) runSmoke();
});

// Developer self-test: ZORO_SMOKE=<folder> captures every window to PNG, exercises the brain and quits.
async function runSmoke() {
  const out = process.env.ZORO_SMOKE;
  fs.mkdirSync(out, { recursive: true });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const log = (...a) => console.log('[smoke]', ...a);
  await wait(4000);
  log('pets', pets.map((p) => p.id).join(','), 'current', currentPet?.id, 'petReady', ui.petReady, 'petBounds', JSON.stringify(ui.pet?.getBounds()));
  brain.agentEvent({ state: 'done', message: 'Build passed', source: 'codex' });
  await wait(1200);
  const shot = async (w, name) => { if (w && !w.isDestroyed()) { const img = await w.webContents.capturePage(); fs.writeFileSync(path.join(out, `${name}.png`), img.toPNG()); log('saved', name, JSON.stringify(w.getBounds())); } };
  await shot(ui.pet, 'pet');
  await shot(ui.bubble, 'bubble-say');
  ui.openChat();
  await wait(400);
  chat.send('help');
  await wait(800);
  await shot(ui.bubble, 'bubble-chat-help');
  chat.send('what am i doing?');
  await wait(6000);
  await shot(ui.bubble, 'bubble-chat-ai');
  for (const tab of ['welcome', 'general', 'pets', 'watching', 'brain', 'ai', 'voice', 'stats', 'hooks']) {
    ui.openSettings(tab);
    await wait(tab === 'welcome' ? 3500 : 1500);
    await shot(ui.settingsWin, `settings-${tab}`);
  }
  usePet('zoro-king-of-hell');
  await wait(2500);
  ui.intent('special');
  await wait(500);
  await shot(ui.pet, 'pet-koh-special');
  if (process.env.ZORO_SMOKE_AI) {
    // end-to-end: fake active window → follow it → capture → vision model → Zoro reacts
    settings.update({ petId: 'chibi-zoro', ai: { provider: 'openai', openai: { baseUrl: process.env.ZORO_SMOKE_AI, visionModel: 'mock-vision' } }, watching: { enabled: true } });
    await wait(2500);
    handleRaw({ hwnd: 777, title: 'index.js - my-app - Visual Studio Code', cls: 'Chrome_WidgetWin_1', pid: 999999, proc: 'Code', path: 'C:/Code.exe', l: 300, t: 300, r: 1100, b: 800, max: false, min: false, aware: 0 });
    await wait(2500);
    brain.lastSpokeAt = 0; // the agent-event test above just spoke
    log('perch', JSON.stringify(mover.perch), 'petBounds', JSON.stringify(ui.pet.getBounds()), 'category', brain.current?.category);
    await brain.watchTick();
    await wait(2500);
    log('memory', JSON.stringify(store.recentMemory(1)));
    await shot(ui.pet, 'e2e-pet');
    await shot(ui.bubble, 'e2e-bubble-error');
    log('bubble', JSON.stringify(ui.bubble.getBounds()), 'visible', ui.bubble.isVisible());
    await chat.helpFix();
    await wait(2500);
    await shot(ui.bubble, 'e2e-helpfix');
    // a private window must never be captured
    handleRaw({ hwnd: 778, title: 'Bitwarden', cls: 'X', pid: 999998, proc: 'Bitwarden', path: '', l: 100, t: 100, r: 900, b: 700, max: false, min: false, aware: 0 });
    await wait(300);
    const before = brain.last.at;
    await brain.watchTick();
    log('private-window-captured', brain.last.at !== before, 'blocked', brain.current.blocked);
  }
  log('status', JSON.stringify(brain.status()));
  log('hooks', JSON.stringify(hooks.status()));
  app.quit();
}

app.on('second-instance', () => { ui?.toggleVisible(true); ui?.openSettings(); });
app.on('window-all-closed', () => { /* keep running in the tray */ });
app.on('before-quit', () => {
  try { store?.saveNow(); } catch { /* ignore */ }
  try { tracker?.stop(); } catch { /* ignore */ }
  try { tts?.dispose(); } catch { /* ignore */ }
  try { globalShortcut.unregisterAll(); } catch { /* ignore */ }
});
