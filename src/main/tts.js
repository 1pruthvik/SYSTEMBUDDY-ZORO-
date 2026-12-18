// Text-to-speech: Windows system voices (instant) or Kokoro local AI voice (worker thread).
const path = require('path');
const { Worker } = require('worker_threads');

function cleanForSpeech(text) {
  return String(text || '')
    .replace(/https?:\/\/\S+/g, 'a link')
    .replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '')
    .replace(/[*_#`>~|]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 600);
}

class TTS {
  constructor({ settings, ui, cacheDir }) {
    this.settings = settings;
    this.ui = ui;
    this.cacheDir = cacheDir;
    this.worker = null;
    this.seq = 0;
    this.pending = new Map();
    this.kokoroFailed = false;
    this.onProgress = null;
  }

  ensureWorker() {
    if (this.worker) return this.worker;
    const file = path.join(__dirname, '..', 'workers', 'tts-worker.mjs');
    this.worker = new Worker(file, { workerData: { cacheDir: this.cacheDir } });
    this.worker.on('message', (m) => {
      if (m.type === 'progress') { this.onProgress?.(m); return; }
      const p = this.pending.get(m.id);
      if (!p) return;
      this.pending.delete(m.id);
      m.ok ? p.resolve(m) : p.reject(new Error(m.error));
    });
    this.worker.on('error', (e) => {
      for (const p of this.pending.values()) p.reject(e);
      this.pending.clear();
      this.worker = null;
    });
    this.worker.on('exit', () => { this.worker = null; });
    return this.worker;
  }

  call(msg, timeoutMs = 300000) {
    const id = ++this.seq;
    const w = this.ensureWorker();
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => { this.pending.delete(id); reject(new Error('voice engine timeout')); }, timeoutMs);
      this.pending.set(id, { resolve: (v) => { clearTimeout(t); resolve(v); }, reject: (e) => { clearTimeout(t); reject(e); } });
      w.postMessage({ ...msg, id });
    });
  }

  async kokoroVoices() {
    const r = await this.call({ type: 'voices' });
    return r.voices;
  }

  async speak(text, { force = false } = {}) {
    const v = this.settings.get().voice;
    if (!v.enabled && !force) return;
    const clean = cleanForSpeech(text);
    if (!clean) return;
    if (v.engine === 'kokoro' && !this.kokoroFailed) {
      try {
        const r = await this.call({ type: 'speak', text: clean, voice: v.kokoroVoice, speed: v.rate });
        this.ui.send('bubble', 'tts:audio', { wav: r.wav });
        return { ok: true, engine: 'kokoro' };
      } catch (e) {
        console.warn('[tts] kokoro failed, falling back to system voice:', e.message);
        if (/Cannot find (package|module)|ERR_MODULE_NOT_FOUND/.test(e.message)) this.kokoroFailed = true;
        this.ui.send('bubble', 'tts:system', { text: clean, voice: v.systemVoice, rate: v.rate });
        return { ok: false, engine: 'system', error: e.message };
      }
    }
    this.ui.send('bubble', 'tts:system', { text: clean, voice: v.systemVoice, rate: v.rate });
    return { ok: true, engine: 'system' };
  }

  stop() { this.ui.send('bubble', 'tts:stop', {}); }

  dispose() { try { this.worker?.terminate(); } catch { /* ignore */ } }
}

module.exports = { TTS, cleanForSpeech };
