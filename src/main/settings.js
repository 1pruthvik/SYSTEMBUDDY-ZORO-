// Settings: load / validate / save. API keys are encrypted with Electron safeStorage.
const fs = require('fs');
const path = require('path');
const { DEFAULTS } = require('./defaults');

let electron = null;
try { electron = require('electron'); } catch { /* running in unit tests */ }

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);

function deepMerge(base, over) {
  const out = Array.isArray(base) ? [...base] : { ...base };
  if (!isObj(over)) return out;
  for (const [k, v] of Object.entries(over)) {
    if (isObj(v) && isObj(base?.[k])) out[k] = deepMerge(base[k], v);
    else if (v !== undefined) out[k] = v;
  }
  return out;
}

const num = (v, lo, hi, def) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def;
};
const oneOf = (v, list, def) => (list.includes(v) ? v : def);
const str = (v, def, max = 4000) => (typeof v === 'string' ? v.slice(0, max) : def);
const bool = (v, def) => (typeof v === 'boolean' ? v : def);

// Validate + clamp every field. Unknown values fall back to defaults.
function validate(s) {
  const d = DEFAULTS;
  const o = deepMerge(d, s);
  return {
    onboarded: bool(o.onboarded, false),
    petId: str(o.petId, d.petId, 200),
    scale: num(o.scale, 0.4, 1.5, d.scale),
    frameMs: num(o.frameMs, 40, 500, d.frameMs),
    followMode: oneOf(o.followMode, ['window', 'floor', 'free'], d.followMode),
    perchSide: oneOf(o.perchSide, ['left', 'center', 'right', 'random'], d.perchSide),
    wander: bool(o.wander, d.wander),
    gravity: bool(o.gravity, d.gravity),
    avoidCursor: bool(o.avoidCursor, d.avoidCursor),
    hideInFullscreen: bool(o.hideInFullscreen, d.hideInFullscreen),
    hideFromCapture: bool(o.hideFromCapture, d.hideFromCapture),
    alwaysOnTop: bool(o.alwaysOnTop, d.alwaysOnTop),
    startWithWindows: bool(o.startWithWindows, d.startWithWindows),
    watching: {
      enabled: bool(o.watching.enabled, false),
      intervalSec: num(o.watching.intervalSec, 5, 600, d.watching.intervalSec),
      changeThreshold: num(o.watching.changeThreshold, 0, 64, d.watching.changeThreshold),
      maxStaleSec: num(o.watching.maxStaleSec, 30, 3600, d.watching.maxStaleSec),
      maxImageWidth: num(o.watching.maxImageWidth, 320, 2048, d.watching.maxImageWidth),
      idlePauseSec: num(o.watching.idlePauseSec, 30, 3600, d.watching.idlePauseSec),
    },
    blocklist: Array.isArray(o.blocklist)
      ? o.blocklist.map((x) => String(x).trim()).filter(Boolean).slice(0, 200)
      : d.blocklist,
    brain: {
      talkativeness: oneOf(o.brain.talkativeness, ['quiet', 'normal', 'chatty'], d.brain.talkativeness),
      nudges: bool(o.brain.nudges, d.brain.nudges),
      entertainmentNudgeMin: num(o.brain.entertainmentNudgeMin, 5, 600, d.brain.entertainmentNudgeMin),
      breakReminderMin: num(o.brain.breakReminderMin, 0, 600, d.brain.breakReminderMin),
      lateNightHour: num(o.brain.lateNightHour, -1, 5, d.brain.lateNightHour),
      awayMin: num(o.brain.awayMin, 1, 120, d.brain.awayMin),
      language: str(o.brain.language, d.brain.language, 40) || d.brain.language,
      persona: str(o.brain.persona, d.brain.persona, 6000) || d.brain.persona,
    },
    ai: {
      provider: oneOf(o.ai.provider, ['offline', 'ollama', 'gemini', 'openai'], d.ai.provider),
      ollama: {
        baseUrl: str(o.ai.ollama.baseUrl, d.ai.ollama.baseUrl, 300) || d.ai.ollama.baseUrl,
        visionModel: str(o.ai.ollama.visionModel, d.ai.ollama.visionModel, 200),
        chatModel: str(o.ai.ollama.chatModel, '', 200),
        disableThinking: bool(o.ai.ollama.disableThinking, true),
      },
      gemini: {
        visionModel: str(o.ai.gemini.visionModel, d.ai.gemini.visionModel, 200),
        chatModel: str(o.ai.gemini.chatModel, '', 200),
      },
      openai: {
        baseUrl: str(o.ai.openai.baseUrl, d.ai.openai.baseUrl, 300) || d.ai.openai.baseUrl,
        visionModel: str(o.ai.openai.visionModel, d.ai.openai.visionModel, 200),
        chatModel: str(o.ai.openai.chatModel, '', 200),
      },
      temperature: num(o.ai.temperature, 0, 2, d.ai.temperature),
    },
    voice: {
      enabled: bool(o.voice.enabled, false),
      engine: oneOf(o.voice.engine, ['system', 'kokoro'], d.voice.engine),
      systemVoice: str(o.voice.systemVoice, '', 200),
      kokoroVoice: str(o.voice.kokoroVoice, d.voice.kokoroVoice, 60),
      rate: num(o.voice.rate, 0.5, 2, 1),
    },
    hotkeys: {
      toggleVisible: str(o.hotkeys.toggleVisible, d.hotkeys.toggleVisible, 60),
      toggleWatching: str(o.hotkeys.toggleWatching, d.hotkeys.toggleWatching, 60),
      openChat: str(o.hotkeys.openChat, d.hotkeys.openChat, 60),
    },
    hookPort: Math.round(num(o.hookPort, 1024, 65535, d.hookPort)),
  };
}

class Settings {
  constructor(dir) {
    this.file = path.join(dir, 'settings.json');
    this.data = validate({});
    this.secrets = {};          // decrypted, memory only
    this.listeners = [];
  }

  load() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      this.data = validate(raw);
      this.secrets = this._decrypt(raw.secretsEnc || {});
    } catch {
      this.data = validate({});
    }
    return this.data;
  }

  get() { return this.data; }

  // what the settings window may see (keys are masked)
  publicView() {
    return {
      ...this.data,
      hasKey: { gemini: !!this.secrets.gemini, openai: !!this.secrets.openai },
    };
  }

  update(patch) {
    const prev = this.data;
    const prevSecrets = { ...this.secrets };
    const incoming = { ...patch };
    if (incoming.secrets) {
      for (const [k, v] of Object.entries(incoming.secrets)) {
        if (typeof v !== 'string') continue;
        if (v === '__DELETE__') delete this.secrets[k];
        else if (v.trim()) this.secrets[k] = v.trim();
      }
      delete incoming.secrets;
    }
    delete incoming.hasKey;
    this.data = validate(deepMerge(this.data, incoming));
    try { this.save(); } catch (e) {
      this.data = prev;
      this.secrets = prevSecrets;
      throw new Error(`Could not save settings: ${e.message}`);
    }
    for (const fn of this.listeners) { try { fn(this.data, prev); } catch (e) { console.error(e); } }
    return this.data;
  }

  onChange(fn) { this.listeners.push(fn); }

  save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const out = { ...this.data, secretsEnc: this._encrypt(this.secrets) };
    fs.writeFileSync(this.file, JSON.stringify(out, null, 2));
  }

  _encrypt(obj) {
    const out = {};
    const ss = electron?.safeStorage;
    const can = ss && ss.isEncryptionAvailable && ss.isEncryptionAvailable();
    for (const [k, v] of Object.entries(obj)) {
      out[k] = can ? { enc: ss.encryptString(v).toString('base64') } : { plain: Buffer.from(v).toString('base64') };
    }
    return out;
  }

  _decrypt(obj) {
    const out = {};
    const ss = electron?.safeStorage;
    for (const [k, v] of Object.entries(obj || {})) {
      try {
        if (v.enc && ss) out[k] = ss.decryptString(Buffer.from(v.enc, 'base64'));
        else if (v.plain) out[k] = Buffer.from(v.plain, 'base64').toString();
      } catch { /* unreadable on this machine */ }
    }
    return out;
  }
}

module.exports = { Settings, validate, deepMerge };
