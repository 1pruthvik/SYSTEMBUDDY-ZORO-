// Unit tests for the pure logic (run: npm test). No Electron needed.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const os = require('os');

const { validate, deepMerge } = require('../src/main/settings');
const { DEFAULTS } = require('../src/main/defaults');
const { dhashFromPixels, hamming } = require('../src/main/phash');
const { Classifier, browserSite } = require('../src/main/classifier');
const P = require('../src/main/prompts');
const { describe: describeWin } = require('../src/main/tracker');
const { discoverPets } = require('../src/main/petLoader');
const { cleanForSpeech } = require('../src/main/tts');

test('settings: validate fills defaults and clamps', () => {
  const s = validate({ scale: 99, followMode: 'bogus', watching: { intervalSec: 1 }, brain: { talkativeness: 'chatty' } });
  assert.equal(s.scale, 1.5);
  assert.equal(s.followMode, DEFAULTS.followMode);
  assert.equal(s.watching.intervalSec, 5);
  assert.equal(s.watching.enabled, false);
  assert.equal(s.brain.talkativeness, 'chatty');
  assert.equal(s.ai.provider, 'offline');
  assert.ok(s.ai.openai.visionModel && 'chatModel' in s.ai.openai);
  assert.ok(s.ai.gemini.visionModel && 'chatModel' in s.ai.gemini);
});

test('settings: deepMerge keeps nested values', () => {
  const m = deepMerge({ a: { b: 1, c: 2 } }, { a: { c: 3 } });
  assert.deepEqual(m, { a: { b: 1, c: 3 } });
});

test('dHash: identical images = 0, different images > threshold', () => {
  const w = 64; const h = 64;
  const mk = (fn) => { const px = Buffer.alloc(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = fn(x, y); const i = (y * w + x) * 4; px[i] = px[i + 1] = px[i + 2] = v; px[i + 3] = 255; } return px; };
  const a = dhashFromPixels(mk((x) => x * 4), w, h);
  const b = dhashFromPixels(mk((x) => x * 4), w, h);
  const c = dhashFromPixels(mk((x, y) => ((x * 7 + y * 13) % 50) * 5), w, h);
  assert.equal(hamming(a, b), 0);
  assert.ok(hamming(a, c) > 6, `distance ${hamming(a, c)}`);
  assert.equal(hamming(a, null), 64);
});

test('classifier: rules, browser sites, cache and AI fallback', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zc-'));
  const mem = {};
  const store = { getCat: (k) => mem[k], setCat: (k, v) => { mem[k] = v; } };
  let aiCalls = 0;
  const c = new Classifier({
    store,
    userConfigPath: path.join(dir, 'categories.json'),
    defaultConfigPath: path.join(__dirname, '..', 'config', 'categories.json'),
    classifyWithAI: async () => { aiCalls++; return 'work'; },
  }).load();
  assert.equal(c.classify('Code', 'index.js - my-app - Visual Studio Code').category, 'coding');
  assert.equal(c.classify('chrome', 'Funny cats - YouTube - Google Chrome').category, 'entertainment');
  assert.equal(c.classify('msedge', 'LeetCode - Two Sum - Microsoft Edge').category, 'coding');
  const r = c.classify('weirdapp', 'Weird App');
  assert.equal(r.source, 'pending');
  await new Promise((res) => setTimeout(res, 20));
  assert.equal(aiCalls, 1);
  assert.equal(c.classify('weirdapp', 'Weird App').category, 'work');
  assert.throws(() => c.saveRawText('{ not json'));
  assert.ok(c.names().includes('other'));
  assert.equal(typeof browserSite('Inbox - Gmail - Google Chrome', 'chrome'), 'string');
});

test('prompts: parseJsonLoose handles fences, prose and thinking', () => {
  assert.deepEqual(P.parseJsonLoose('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(P.parseJsonLoose('<think>hmm {x}</think> Sure! {"b":2} done'), { b: 2 });
  assert.equal(P.parseJsonLoose('nothing here'), null);
});

test('prompts: normalizeAnalysis validates the model output', () => {
  const a = P.normalizeAnalysis({ activity: 'Coding in VS Code', category: 'CODING', mood: 'weird', should_speak: 'true', error_detected: false, zoro_line: '**Keep going.**' }, ['coding', 'other']);
  assert.equal(a.category, 'coding');
  assert.ok(P.MOODS.includes(a.mood));
  assert.equal(typeof a.should_speak, 'boolean');
  assert.equal(P.normalizeAnalysis(null, ['coding']), null);
});

test('prompts: builders include context', () => {
  const s = validate({});
  const ctx = { current: { procName: 'code', title: 'app.js', category: 'coding', sinceSec: 600 }, recent: [{ t: Date.now(), activity: 'fixing a bug' }], today: { categories: { coding: 3600 } } };
  assert.match(P.personaSystem(s), /Zoro/);
  assert.match(P.screenAnalysisPrompt(ctx, ['coding', 'other'], 'normal'), /JSON/);
  assert.match(P.contextBlock(ctx), /code/);
  assert.ok(P.linePrompt('hello', ctx).length > 10);
});

test('tracker.describe filters shell/self windows', () => {
  const base = { hwnd: 1, title: 'x', cls: 'Chrome_WidgetWin_1', pid: 5, proc: 'chrome', path: 'C:/chrome.exe', l: 0, t: 0, r: 800, b: 600 };
  assert.equal(describeWin(base).kind, 'app');
  assert.equal(describeWin({ ...base, cls: 'Shell_TrayWnd' }).kind, 'shell');
  assert.equal(describeWin({ ...base, cls: 'Progman' }).kind, 'desktop');
  assert.equal(describeWin(base, { selfPids: new Set([5]) }).kind, 'self');
  assert.equal(describeWin({ ...base, min: true }).kind, 'minimized');
  assert.equal(describeWin({ ...base, r: 50 }).kind, 'tiny');
});

test('petLoader finds the bundled Zoro packs (with sprite fallback)', () => {
  const pets = discoverPets(path.join(__dirname, '..', 'resources', 'pets'), path.join(os.tmpdir(), 'none-xyz'));
  const ids = pets.map((p) => p.id);
  for (const id of ['chibi-zoro', 'zoro', 'zoro-king-of-hell']) assert.ok(ids.includes(id), `${id} missing`);
  const koh = pets.find((p) => p.id === 'zoro-king-of-hell');
  assert.match(koh.spritePath, /\.webp$/); // pet.json says .png, real file is .webp
});

test('tts: cleanForSpeech strips emoji/markdown/urls', () => {
  assert.equal(cleanForSpeech('**Oi!** ⚔️ see https://x.com now'), 'Oi! see a link now');
});

test('tracker: PowerShell script embeds clean C# and fits the Windows command-line limit', () => {
  const { PS_SCRIPT } = require('../src/main/tracker');
  assert.ok(PS_SCRIPT.includes('[DllImport("user32.dll")]'), 'C# quotes must not be escaped');
  assert.ok(!PS_SCRIPT.includes('\\"user32'), 'no backslash-escaped quotes');
  assert.ok(!/^'@/m.test(PS_SCRIPT.split("@'")[1].split("\n'@")[0]), 'here-string must not terminate early');
  const encoded = Buffer.from(PS_SCRIPT, 'utf16le').toString('base64');
  assert.ok(encoded.length < 30000, `encoded command too long: ${encoded.length}`);
});
