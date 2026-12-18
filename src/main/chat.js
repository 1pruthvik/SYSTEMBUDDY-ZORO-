// Chat with Zoro: streaming replies with live activity context + local commands that work without AI.
const P = require('./prompts');
const { friendly } = require('./ai/util');

const UNIT_MS = (u = 'm') => (u.startsWith('s') ? 1000 : u.startsWith('h') ? 3600000 : 60000);

class Chat {
  constructor(deps) {
    this.d = deps; // { settings, brain, ui, tts, getProvider, pets:{list, use}, setWatching, openSettings }
    this.history = [];
    this.busy = false;
    this.abort = null;
  }

  systemPrompt() {
    return `${P.personaSystem(this.d.settings.get())}
You are chatting with the user through a small speech bubble. You know what they're doing from this live context:
${P.contextBlock(this.d.brain.context())}
If they ask for detailed help (code, steps), you may answer in up to 8 short sentences. Keep it plain text.`;
  }

  async send(text, { images, displayText } = {}) {
    text = String(text || '').trim();
    if (!text) return;
    this.d.mover?.noteInteraction();
    if (!images && this.localCommand(text)) return;
    if (this.busy) { this.abort?.abort(); }
    this.busy = true;
    this.abort = new AbortController();
    const ui = this.d.ui;
    ui.send('bubble', 'bubble:stream-start', { user: displayText || text });
    ui.intent('think');
    this.history.push({ role: 'user', content: text, images });
    let full = '';
    try {
      full = await this.d.getProvider().chat({
        system: this.systemPrompt(),
        messages: this.history.slice(-12).map((m, i, arr) => ({
          role: m.role, content: m.content,
          images: i === arr.length - 1 ? m.images : undefined, // only resend the newest image
        })),
        onToken: (t) => ui.send('bubble', 'bubble:token', { t }),
        signal: this.abort.signal,
        kind: images ? 'vision' : 'chat',
        maxTokens: 700,
        timeoutMs: 180000,
      });
      full = P.cleanLine(full, 4000);
      this.history.push({ role: 'assistant', content: full });
      if (this.history.length > 24) this.history = this.history.slice(-24);
      // drop image data from history after use
      for (const m of this.history) delete m.images;
      ui.send('bubble', 'bubble:stream-end', { ok: true, text: full });
      ui.intent('neutral');
      this.d.brain.setAIDown(false);
      this.d.tts?.speak(full);
    } catch (e) {
      this.history.pop();
      const msg = friendly(e);
      ui.send('bubble', 'bubble:stream-end', { ok: false, error: msg });
      ui.intent('error');
    } finally {
      this.busy = false;
    }
  }

  // "Help me fix it" from an error bubble: send the recent screenshot to the vision model
  async helpFix() {
    const shot = this.d.brain.lastShot;
    const a = shot?.analysis;
    const q = `I have this problem on my screen${a?.error_summary ? `: ${a.error_summary}` : ''}. Explain what is wrong and give me the exact fix, step by step.`;
    if (shot && Date.now() - shot.at < 180000) {
      this.d.ui.openChat();
      return this.send(q, { images: [shot.b64], displayText: 'Help me fix it' });
    }
    this.d.ui.openChat(q);
  }

  say(text, intent = 'greet') {
    this.d.ui.intent(intent);
    this.d.ui.say({ text, tone: '', actions: [] });
  }

  localCommand(raw) {
    const t = raw.trim().toLowerCase();
    let m;
    const d = this.d;

    if ((m = t.match(/^(?:pause|stop watching)(?:\s+for)?\s*(\d+)?\s*(s|sec|secs|seconds?|m|min|mins|minutes?|h|hr|hrs|hours?)?$/))) {
      const ms = m[1] ? Number(m[1]) * UNIT_MS(m[2]) : 30 * 60000;
      d.brain.pause(ms);
      this.say(`Fine. I'll close my eyes for ${Math.round(ms / 60000)} minutes.`, 'neutral');
      return true;
    }
    if (/^(resume|watch on|start watching)$/.test(t)) {
      d.setWatching(true); d.brain.resume();
      this.say('Eyes open. Get to work.', 'greet');
      return true;
    }
    if (/^(watch off|stop watching forever)$/.test(t)) {
      d.setWatching(false);
      this.say("Screen watching is off. I won't look.", 'neutral');
      return true;
    }
    if ((m = t.match(/^hide(?:\s+for\s+(\d+)\s*(m|min|mins|minutes?|h|hr|hours?))?$/))) {
      d.ui.hideBubble();
      if (m[1]) d.ui.hideFor(Number(m[1]) * UNIT_MS(m[2])); else d.ui.toggleVisible(false);
      return true;
    }
    if (/^(summary|recap|daily recap|day summary)$/.test(t)) { d.ui.hideBubble(); d.brain.recap(); return true; }
    if ((m = raw.trim().match(/^remind me (?:in|after)\s+(\d+(?:\.\d+)?)\s*(s|sec|secs|seconds?|m|min|mins|minutes?|h|hr|hrs|hours?)\b\s*(?:to\s+)?(.*)$/i))) {
      const ms = Number(m[1]) * UNIT_MS(m[2].toLowerCase());
      const what = m[3].trim() || 'your timer is done';
      setTimeout(() => {
        d.ui.toggleVisible(true);
        d.ui.intent('nudge');
        d.ui.say({ text: `⏰ Oi! ${what}.`, tone: 'agent', actions: [{ id: 'dismiss', label: 'Got it' }], sticky: true });
        d.tts?.speak(`Oi! ${what}.`);
      }, ms);
      this.say(`Got it. In ${m[1]} ${m[2]}: ${what}.`, 'impressed');
      return true;
    }
    if ((m = t.match(/^switch pet (.+)$/))) {
      const q = m[1].trim();
      const pet = d.pets.list().find((p) => p.id.toLowerCase() === q || p.name.toLowerCase().includes(q));
      if (pet) d.pets.use(pet.id); else this.say(`No pet called "${q}". Check Settings > Pets.`, 'review');
      return true;
    }
    if (/^(settings|open settings)$/.test(t)) { d.openSettings(); return true; }
    if (/^(clear|forget|reset chat)$/.test(t)) { this.history = []; this.say('Forgotten.', 'neutral'); return true; }
    if (/^(attack|special|dance|show me a move)$/.test(t)) { d.ui.intent('special'); return true; }
    if (/^(help|commands|\?)$/.test(t)) {
      this.say('Commands: pause 30m, resume, watch off, hide, hide for 10m, summary, remind me in 10 min to ..., switch pet <name>, attack, clear, settings.', 'review');
      return true;
    }
    return false;
  }
}

module.exports = { Chat };
