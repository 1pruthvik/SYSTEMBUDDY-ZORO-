// Creates and manages the three windows: pet (sprite), bubble (speech + chat), settings.
const { BrowserWindow, screen } = require('electron');
const path = require('path');

const R = (...p) => path.join(__dirname, '..', ...p);

class UI {
  constructor({ getSettings, iconPath }) {
    this.getSettings = getSettings;
    this.iconPath = iconPath;
    this.pet = null;
    this.bubble = null;
    this.settingsWin = null;
    this.userVisible = true;
    this.hiddenByFullscreen = false;
    this.tempHiddenUntil = 0;
    this.bubbleSize = { w: 300, h: 100 };
    this.bubbleWanted = false;
    this.petRect = null;
    this.chatOpen = false;
    this.petReady = false;
  }

  // ── windows ──
  createPet() {
    const s = this.getSettings();
    this.pet = new BrowserWindow({
      width: 144, height: 176, x: 0, y: 0,
      transparent: true, backgroundColor: '#00000000', frame: false, resizable: false,
      maximizable: false, minimizable: false, fullscreenable: false, hasShadow: false,
      skipTaskbar: true, focusable: false, show: false, alwaysOnTop: true,
      webPreferences: {
        preload: R('preload', 'index.js'), contextIsolation: true, nodeIntegration: false,
        backgroundThrottling: false, sandbox: false,
      },
    });
    this.pet.setAlwaysOnTop(s.alwaysOnTop, 'screen-saver');
    this.pet.setIgnoreMouseEvents(true, { forward: true });
    try { this.pet.setContentProtection(!!s.hideFromCapture); } catch { /* unsupported */ }
    this.pet.loadFile(R('renderer', 'pet', 'index.html'));
    this.pet.on('closed', () => { this.pet = null; });
    return this.pet;
  }

  createBubble() {
    const s = this.getSettings();
    this.bubble = new BrowserWindow({
      width: 300, height: 100, x: 0, y: 0,
      transparent: true, backgroundColor: '#00000000', frame: false, resizable: false,
      maximizable: false, minimizable: false, fullscreenable: false, hasShadow: false,
      skipTaskbar: true, focusable: true, show: false, alwaysOnTop: true,
      webPreferences: {
        preload: R('preload', 'index.js'), contextIsolation: true, nodeIntegration: false,
        backgroundThrottling: false, sandbox: false,
      },
    });
    this.bubble.setAlwaysOnTop(s.alwaysOnTop, 'screen-saver');
    try { this.bubble.setContentProtection(!!s.hideFromCapture); } catch { /* unsupported */ }
    this.bubble.loadFile(R('renderer', 'bubble', 'index.html'));
    this.bubble.on('closed', () => { this.bubble = null; });
    return this.bubble;
  }

  openSettings(tab) {
    if (this.settingsWin && !this.settingsWin.isDestroyed()) {
      this.settingsWin.show(); this.settingsWin.focus();
      if (tab) this.settingsWin.webContents.send('settings:tab', tab);
      return this.settingsWin;
    }
    this.settingsWin = new BrowserWindow({
      width: 980, height: 760, minWidth: 760, minHeight: 560,
      title: 'Zoro Companion: Settings', autoHideMenuBar: true, show: false,
      backgroundColor: '#0f1512', icon: this.iconPath,
      webPreferences: { preload: R('preload', 'index.js'), contextIsolation: true, nodeIntegration: false },
    });
    this.settingsWin.loadFile(R('renderer', 'settings', 'index.html'), tab ? { hash: tab } : undefined);
    this.settingsWin.once('ready-to-show', () => this.settingsWin.show());
    this.settingsWin.on('closed', () => { this.settingsWin = null; });
    return this.settingsWin;
  }

  applySettings(s) {
    for (const w of [this.pet, this.bubble]) {
      if (!w || w.isDestroyed()) continue;
      w.setAlwaysOnTop(s.alwaysOnTop, 'screen-saver');
      try { w.setContentProtection(!!s.hideFromCapture); } catch { /* ignore */ }
    }
  }

  send(win, ch, data) {
    const w = win === 'pet' ? this.pet : win === 'bubble' ? this.bubble : this.settingsWin;
    if (w && !w.isDestroyed()) w.webContents.send(ch, data);
  }

  broadcastSettingsWin(ch, data) { this.send('settings', ch, data); }

  // ── visibility ──
  get visible() {
    return this.userVisible && !this.hiddenByFullscreen && Date.now() >= this.tempHiddenUntil;
  }

  updateVisibility() {
    if (!this.pet) return;
    if (this.visible && this.petReady) {
      if (!this.pet.isVisible()) this.pet.showInactive();
      if (this.bubbleWanted && this.bubble && !this.bubble.isVisible()) { this.positionBubble(); this.bubble.showInactive(); }
    } else {
      if (this.pet.isVisible()) this.pet.hide();
      if (this.bubble?.isVisible()) this.bubble.hide();
    }
  }

  toggleVisible(force) {
    this.userVisible = typeof force === 'boolean' ? force : !this.userVisible;
    this.tempHiddenUntil = 0;
    this.updateVisibility();
    return this.userVisible;
  }

  hideFor(ms) {
    this.tempHiddenUntil = Date.now() + ms;
    this.updateVisibility();
    setTimeout(() => this.updateVisibility(), ms + 50);
  }

  setFullscreenHidden(v) {
    if (this.hiddenByFullscreen === v) return;
    this.hiddenByFullscreen = v;
    this.updateVisibility();
  }

  // ── bubble ──
  setPetRect(r) {
    this.petRect = r;
    if (this.bubble?.isVisible()) this.positionBubble();
  }

  positionBubble() {
    if (!this.bubble || !this.petRect) return;
    const p = this.petRect;
    const { w, h } = this.bubbleSize;
    const d = screen.getDisplayMatching(p).workArea;
    const topPad = this.petTopPad || 0;
    let x = Math.round(p.x + p.width / 2 - w / 2);
    x = Math.max(d.x + 4, Math.min(d.x + d.width - w - 4, x));
    let y = Math.round(p.y + topPad - h + 6);
    const below = y < d.y + 2;
    if (below) y = Math.round(p.y + p.height - (this.petFootPad || 0) + 4); // no room above: show below
    if (below !== this.bubbleBelow) { this.bubbleBelow = below; this.send('bubble', 'bubble:placement', { below }); }
    y = Math.max(d.y + 2, Math.min(d.y + d.height - h - 2, y));
    this.bubble.setBounds({ x, y, width: w, height: h });
  }

  onBubbleSize({ w, h }) {
    this.bubbleSize = { w: Math.ceil(Math.min(Math.max(w, 60), 460)), h: Math.ceil(Math.min(Math.max(h, 30), 560)) };
    this.positionBubble();
    if (this.bubbleWanted && this.visible && this.bubble && !this.bubble.isVisible()) this.bubble.showInactive();
  }

  showBubble() {
    this.bubbleWanted = true;
    this.updateVisibility();
  }

  hideBubble() {
    this.bubbleWanted = false;
    this.chatOpen = false;
    if (this.bubble?.isVisible()) this.bubble.hide();
  }

  say(payload) {
    this.send('bubble', 'bubble:say', payload);
    this.showBubble();
  }

  openChat(prefill) {
    this.chatOpen = true;
    this.send('bubble', 'bubble:chat-open', { prefill: prefill || '' });
    this.bubbleWanted = true;
    if (!this.visible) this.toggleVisible(true);
    this.positionBubble();
    this.bubble?.show();
    this.bubble?.focus();
  }

  intent(name, opts = {}) { this.send('pet', 'pet:intent', { name, ...opts }); }
}

module.exports = { UI };
