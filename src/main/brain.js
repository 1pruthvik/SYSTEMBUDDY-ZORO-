// The companion brain: tracks activity, looks at the screen when it changes, decides when Zoro speaks.
const { powerMonitor } = require('electron');
const { captureRegion } = require('./capture');
const { hamming } = require('./phash');
const P = require('./prompts');
const { friendly } = require('./ai/util');

const COOLDOWN = { quiet: 600, normal: 180, chatty: 60 }; // seconds between unprompted lines
const moodIntent = { happy: 'greet', impressed: 'impressed', proud: 'impressed', concerned: 'review', annoyed: 'nudge', sleepy: 'neutral', neutral: 'neutral' };

class Brain {
  constructor(deps) {
    this.d = deps; // { settings, store, classifier, getProvider, ui, tts, fallback, onStatus }
    this.current = null;            // {hwnd, procName, title, category, blocked, bounds, since}
    this.away = false;
    this.awaySince = 0;
    this.pausedUntil = 0;
    this.last = { at: 0, hash: null, hwnd: null };
    this.analyzing = false;
    this.lastSpokeAt = 0;
    this.lastError = '';
    this.queue = null;
    this.streak = { category: null, since: Date.now(), lastOther: 0 };
    this.activeSince = Date.now();
    this.lastNudge = { entertainment: 0, break: 0, late: '' };
    this.aiDown = false;
    this.aiDownNotified = false;
    this.lastShot = null;           // kept in memory for 3 min only, for "Help me fix it"
    this.thinking = false;
    this.watchTimer = null;
  }

  get s() { return this.d.settings.get(); }

  // ── status helpers ──
  get watchingActive() {
    return this.s.watching.enabled && Date.now() >= this.pausedUntil;
  }

  status() {
    return {
      watching: this.s.watching.enabled,
      paused: this.s.watching.enabled && Date.now() < this.pausedUntil,
      pausedUntil: this.pausedUntil,
      thinking: this.thinking,
      away: this.away,
      aiDown: this.aiDown,
      blocked: !!this.current?.blocked,
    };
  }

  pushStatus() { this.d.onStatus?.(this.status()); }

  pause(ms) {
    this.pausedUntil = ms === Infinity ? Number.MAX_SAFE_INTEGER : Date.now() + ms;
    this.pushStatus();
  }

  resume() { this.pausedUntil = 0; this.pushStatus(); }

  // ── blocklist ──
  isBlocked(procName, title) {
    const hay = `${procName} ${title}`.toLowerCase();
    return this.s.blocklist.some((w) => w && hay.includes(w.toLowerCase()));
  }

  // ── activity updates from the tracker ──
  setActiveWindow(info) {
    if (!info) { this.current = null; return; }
    const blocked = this.isBlocked(info.procName, info.title);
    const changed = !this.current || this.current.hwnd !== info.hwnd || this.current.title !== info.title;
    let category = this.current?.category || 'other';
    if (changed || !this.current) {
      category = blocked ? 'private' : this.d.classifier.classify(info.procName, info.title, { allowAI: this.s.ai.provider !== 'offline' }).category;
    }
    const since = this.current && this.current.category === category ? this.current.since : Date.now();
    this.current = { ...info, blocked, category, since };
    if (changed) this.pushStatus();
  }

  refreshCategory() {
    if (!this.current || this.current.blocked) return;
    this.current.category = this.d.classifier.classify(this.current.procName, this.current.title, { allowAI: false }).category;
  }

  context(extra = {}) {
    const c = this.current && !this.current.blocked ? {
      procName: this.current.procName, title: this.current.title, category: this.current.category,
      sinceSec: (Date.now() - this.current.since) / 1000,
    } : (this.current?.blocked ? { procName: 'a private app', title: '(hidden for privacy)', category: 'private' } : null);
    return { current: c, recent: this.d.store.recentMemory(8), today: this.d.store.today(), ...extra };
  }

  // ── loops ──
  start() {
    this.tickTimer = setInterval(() => this.tick(), 1000);
    this.scheduleWatch(4000);
  }

  stop() { clearInterval(this.tickTimer); clearTimeout(this.watchTimer); }

  scheduleWatch(ms) {
    clearTimeout(this.watchTimer);
    this.watchTimer = setTimeout(() => this.watchTick().finally(() => this.scheduleWatch(this.s.watching.intervalSec * 1000)), ms);
  }

  tick() {
    const s = this.s;
    const idle = powerMonitor.getSystemIdleTime();
    const now = Date.now();

    // away / back
    if (!this.away && idle >= s.brain.awayMin * 60) {
      this.away = true; this.awaySince = now - idle * 1000;
      this.d.ui.intent('sleep');
      this.pushStatus();
    } else if (this.away && idle < 3) {
      this.away = false;
      const mins = Math.round((now - this.awaySince) / 60000);
      this.activeSince = now;
      this.d.ui.intent('wake');
      this.pushStatus();
      this.generateAndSay(`The user just came back to the computer after being away for about ${mins} minutes. Greet them.`, 'back', { intent: 'greet', force: true });
    }

    // time accounting (only while actually active)
    if (this.current && idle < 60) {
      const cat = this.current.blocked ? 'private' : this.current.category;
      this.d.store.addTime(cat, this.current.blocked ? 'private app' : this.current.procName, 1);
      // streak per category for nudges
      if (this.streak.category !== cat) {
        if (now - this.streak.lastOther > 120000 || !this.streak.category) this.streak = { category: cat, since: now, lastOther: now };
        else this.streak.lastOther = now;
      } else this.streak.lastOther = now;
    }

    // deliver queued speech once the user stops typing
    if (this.queue && idle >= 2) {
      const q = this.queue; this.queue = null;
      if (now - q.at < 45000) this.deliver(q.text, q.opts);
    }

    this.ticks = (this.ticks || 0) + 1;
    if (this.ticks % 30 === 0) this.checkNudges(idle);
    if (this.lastShot && now - this.lastShot.at > 180000) this.lastShot = null;
    if (this.pausedUntil && now >= this.pausedUntil) { this.pausedUntil = 0; this.pushStatus(); }
  }

  checkNudges(idle) {
    const s = this.s;
    if (!s.brain.nudges || this.away || idle > 60) return;
    const now = Date.now();
    // too much entertainment / social
    const fun = ['entertainment', 'social', 'gaming', 'shopping'];
    if (fun.includes(this.streak.category)) {
      const mins = (now - this.streak.since) / 60000;
      if (mins >= s.brain.entertainmentNudgeMin && now - this.lastNudge.entertainment > 20 * 60000) {
        this.lastNudge.entertainment = now;
        this.generateAndSay(`The user has spent ${Math.round(mins)} minutes straight on ${this.streak.category} (${this.current?.blocked ? 'private app' : this.current?.title || ''}). Nudge them back to real work, firmly but caring.`, 'nudge', { intent: 'nudge' });
        return;
      }
    }
    // break reminder
    if (s.brain.breakReminderMin > 0 && now - this.activeSince > s.brain.breakReminderMin * 60000 && now - this.lastNudge.break > s.brain.breakReminderMin * 60000) {
      this.lastNudge.break = now;
      this.activeSince = now;
      this.generateAndSay(`The user has been working continuously for ${s.brain.breakReminderMin} minutes. Tell them to take a short break (stretch, water, eyes).`, 'break', { intent: 'nudge' });
      return;
    }
    // late night
    const h = new Date().getHours();
    const today = new Date().toDateString();
    if (s.brain.lateNightHour >= 0 && h >= s.brain.lateNightHour && h < 5 && this.lastNudge.late !== today) {
      this.lastNudge.late = today;
      this.generateAndSay(`It is ${new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })} at night and the user is still on the computer. Tell them to sleep.`, 'late', { intent: 'nudge' });
    }
  }

  // ── Tier 2: real-time screen understanding ──
  async watchTick() {
    const s = this.s;
    if (s.ai.provider === 'offline' || !this.watchingActive || this.away || this.analyzing) return;
    const cur = this.current;
    if (!cur || cur.blocked || !cur.bounds) return;
    if (powerMonitor.getSystemIdleTime() > s.watching.idlePauseSec) return;

    let shot;
    try { shot = await captureRegion(cur.bounds, s.watching.maxImageWidth); } catch (e) { console.warn('capture failed', e.message); return; }
    if (!shot) return;
    // the window may have changed while capturing; re-check privacy
    if (!this.current || this.current.hwnd !== cur.hwnd || this.isBlocked(this.current.procName, this.current.title)) return;

    const dist = hamming(shot.hash, this.last.hash);
    const stale = Date.now() - this.last.at > s.watching.maxStaleSec * 1000;
    if (this.last.hwnd === cur.hwnd && dist < s.watching.changeThreshold && !stale) return;

    this.analyzing = true;
    this.thinking = true; this.pushStatus();
    try {
      const categories = this.d.classifier.names();
      const prompt = P.screenAnalysisPrompt(this.context(), categories, s.brain.talkativeness);
      const provider = this.d.getProvider();
      const ask = (extra = '') => provider.chat({
        system: P.personaSystem(s),
        messages: [{ role: 'user', content: prompt + extra, images: [shot.b64] }],
        json: true, kind: 'vision', maxTokens: 500, timeoutMs: 150000,
      });
      let a = P.normalizeAnalysis(P.parseJsonLoose(await ask()), categories);
      if (!a) a = P.normalizeAnalysis(P.parseJsonLoose(await ask('\nIMPORTANT: output valid JSON only.')), categories);
      this.setAIDown(false);
      if (!a) return;

      this.last = { at: Date.now(), hash: shot.hash, hwnd: cur.hwnd };
      this.lastShot = { at: Date.now(), b64: shot.b64, analysis: a };
      this.d.store.remember({ app: cur.procName, category: a.category, activity: a.activity, error: a.error_detected ? a.error_summary : undefined });
      // teach the classifier from what the AI actually saw
      if (cur.category === 'other' && a.category !== 'other') {
        this.d.store.setCat(this.d.classifier.cacheKey(cur.procName, cur.title), a.category);
        cur.category = a.category;
      }
      this.d.onAnalysis?.(a, cur);

      if (a.error_detected) {
        const key = a.error_summary.slice(0, 50);
        if (key && key === this.lastError) return; // don't nag about the same error
        this.lastError = key;
        this.say(a.zoro_line || a.error_summary, {
          intent: 'error', tone: 'bad', priority: 'error',
          actions: [{ id: 'fix', label: '🗡️ Help me fix it' }, { id: 'dismiss', label: 'Later' }],
        });
      } else if (a.should_speak) {
        this.lastError = '';
        this.say(a.zoro_line, { intent: moodIntent[a.mood] || 'neutral' });
      }
    } catch (e) {
      this.setAIDown(true, e);
    } finally {
      this.analyzing = false;
      this.thinking = false;
      this.pushStatus();
      shot = null;
    }
  }

  setAIDown(down, err) {
    if (down) {
      console.warn('[brain] AI error:', err?.message);
      this.lastAIError = friendly(err);
      if (!this.aiDown) { this.aiDown = true; this.pushStatus(); }
      if (!this.aiDownNotified) {
        this.aiDownNotified = true;
        this.deliver(`${this.pickFallback('offline')} (${this.lastAIError})`, {
          intent: 'review', tone: 'bad', actions: [{ id: 'open-ai-settings', label: 'Open AI settings' }],
        });
      }
    } else if (this.aiDown) {
      this.aiDown = false; this.aiDownNotified = false; this.pushStatus();
    }
  }

  // ── speaking ──
  pickFallback(kind) {
    const list = this.d.fallback[kind] || this.d.fallback.click || ['...'];
    return list[Math.floor(Math.random() * list.length)];
  }

  async generateLine(event, fallbackKind) {
    if (this.s.ai.provider === 'offline') return this.pickFallback(fallbackKind);
    try {
      const text = await this.d.getProvider().chat({
        system: P.personaSystem(this.s),
        messages: [{ role: 'user', content: P.linePrompt(event, this.context()) }],
        kind: 'chat', maxTokens: 120, timeoutMs: 60000,
      });
      this.setAIDown(false);
      const line = P.cleanLine(text, 300);
      return line || this.pickFallback(fallbackKind);
    } catch (e) {
      this.setAIDown(true, e);
      return this.pickFallback(fallbackKind);
    }
  }

  async generateAndSay(event, fallbackKind, opts = {}) {
    const line = await this.generateLine(event, fallbackKind);
    this.say(line, { ...opts, priority: opts.force ? 'force' : opts.priority });
  }

  // decides whether a line may be spoken now
  say(text, opts = {}) {
    if (!text) return;
    const now = Date.now();
    const cd = (COOLDOWN[this.s.brain.talkativeness] || 180) * 1000;
    const prio = opts.priority;
    if (!prio && now - this.lastSpokeAt < cd) return;
    if (prio === 'error' && now - this.lastSpokeAt < 45000) return;
    const idle = powerMonitor.getSystemIdleTime();
    if (prio !== 'force' && idle < 2) { this.queue = { text, opts, at: now }; return; } // user typing: wait
    this.deliver(text, opts);
  }

  deliver(text, opts = {}) {
    this.lastSpokeAt = Date.now();
    if (opts.intent) this.d.ui.intent(opts.intent);
    this.d.ui.say({ text, tone: opts.tone || '', actions: opts.actions || [], sticky: !!opts.actions?.length });
    this.d.tts?.speak(text);
  }

  // ── agent hook events (Codex / Claude Code / scripts) ──
  agentEvent({ state, message, source }) {
    const who = source ? source.charAt(0).toUpperCase() + source.slice(1) : 'Your agent';
    const map = {
      working: ['think', `${who} is working...`, 'agent', true],
      thinking: ['think', `${who} is thinking...`, 'agent', true],
      waiting: ['nudge', `${who} needs your input.`, 'agent', true],
      done: ['done', `${who} finished.`, 'good', false],
      error: ['error', `${who} hit an error.`, 'bad', false],
    };
    const m = map[state];
    if (state === 'idle') { this.d.ui.intent('neutral'); this.d.ui.hideBubble(); return; }
    if (!m) { this.deliver(message || '...', { intent: 'greet' }); return; }
    this.lastSpokeAt = Date.now();
    this.d.ui.intent(m[0]);
    this.d.ui.say({ text: message ? `${m[1]} ${message}` : m[1], tone: m[2], sticky: m[3], actions: [] });
    if (state === 'done' || state === 'error') this.d.tts?.speak(message || m[1]);
  }

  // ── daily recap ──
  statsText() {
    const t = this.d.store.today();
    const cats = Object.entries(t.categories).sort((a, b) => b[1] - a[1]).map(([c, s]) => `${c}: ${Math.round(s / 60)} min`).join(', ');
    const apps = Object.entries(t.apps).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([c, s]) => `${c}: ${Math.round(s / 60)} min`).join(', ');
    return `Categories: ${cats || 'none yet'}\nTop apps: ${apps || 'none yet'}`;
  }

  async recap() {
    this.d.ui.intent('think');
    try {
      const text = await this.d.getProvider().chat({
        system: P.personaSystem(this.s),
        messages: [{ role: 'user', content: P.recapPrompt(this.context({ recent: this.d.store.recentMemory(30) }), this.statsText()) }],
        kind: 'chat', maxTokens: 300, timeoutMs: 90000,
      });
      this.setAIDown(false);
      const line = P.cleanLine(text, 900);
      this.deliver(line, { intent: 'impressed', actions: [{ id: 'dismiss', label: 'OK' }] });
      return line;
    } catch (e) {
      this.setAIDown(true, e);
      const line = `Today: ${this.statsText().replace(/\n/g, '. ')}`;
      this.deliver(line, { intent: 'review', actions: [{ id: 'dismiss', label: 'OK' }] });
      return line;
    }
  }
}

module.exports = { Brain, COOLDOWN };
