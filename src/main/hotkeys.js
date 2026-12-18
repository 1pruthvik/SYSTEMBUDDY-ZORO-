// Global hotkeys (configurable in Settings). Returns which ones registered successfully.
const { globalShortcut } = require('electron');

function registerHotkeys(hotkeys, actions) {
  globalShortcut.unregisterAll();
  const result = {};
  for (const [name, accel] of Object.entries(hotkeys)) {
    if (!accel || !actions[name]) { result[name] = { ok: false, error: 'not set' }; continue; }
    try {
      const ok = globalShortcut.register(accel, actions[name]);
      result[name] = ok ? { ok: true, accel } : { ok: false, accel, error: 'already used by another app' };
    } catch (e) {
      result[name] = { ok: false, accel, error: `invalid shortcut (${e.message})` };
    }
  }
  return result;
}

module.exports = { registerHotkeys };
