// Activity classifier: user-editable rules first, then AI for unknown apps (cached forever).
const fs = require('fs');
const path = require('path');

function browserSite(title, procName) {
  // "Video title - YouTube - Google Chrome"  ->  site "youtube"
  let parts = String(title).split(/\s[-–—|]\s/).map((s) => s.trim()).filter(Boolean);
  if (parts.length > 1) parts = parts.slice(0, -1); // drop browser name
  if (parts.length > 1 && /^(person|profile|work|personal)\b/i.test(parts[parts.length - 1])) parts = parts.slice(0, -1);
  return (parts[parts.length - 1] || procName || '').toLowerCase().slice(0, 60);
}

class Classifier {
  constructor({ store, userConfigPath, defaultConfigPath, classifyWithAI }) {
    this.store = store;
    this.userConfigPath = userConfigPath;
    this.defaultConfigPath = defaultConfigPath;
    this.classifyWithAI = classifyWithAI;
    this.cfg = { browsers: [], categories: {} };
    this.pending = new Set();
    this.onLearned = null;
  }

  load() {
    try {
      if (!fs.existsSync(this.userConfigPath)) {
        fs.mkdirSync(path.dirname(this.userConfigPath), { recursive: true });
        fs.copyFileSync(this.defaultConfigPath, this.userConfigPath);
      }
      this.cfg = JSON.parse(fs.readFileSync(this.userConfigPath, 'utf8'));
    } catch (e) {
      console.error('categories.json invalid, using defaults', e.message);
      this.cfg = JSON.parse(fs.readFileSync(this.defaultConfigPath, 'utf8'));
    }
    this.cfg.browsers = (this.cfg.browsers || []).map((s) => s.toLowerCase());
    return this;
  }

  rawText() { return fs.readFileSync(this.userConfigPath, 'utf8'); }

  saveRawText(text) {
    const parsed = JSON.parse(text); // throws on invalid JSON -> shown to user
    if (!parsed.categories || typeof parsed.categories !== 'object') throw new Error('Missing "categories" object');
    fs.writeFileSync(this.userConfigPath, JSON.stringify(parsed, null, 2));
    this.load();
  }

  names() { return [...Object.keys(this.cfg.categories || {}), 'other']; }

  isBrowser(procName) { return this.cfg.browsers.includes(String(procName).toLowerCase()); }

  matchRules(procName, title) {
    const p = String(procName).toLowerCase();
    const t = String(title).toLowerCase();
    const cats = this.cfg.categories || {};
    const browser = this.isBrowser(p);
    if (!browser) {
      for (const [name, rule] of Object.entries(cats)) {
        if ((rule.apps || []).some((a) => a.toLowerCase() === p)) return name;
      }
    }
    for (const [name, rule] of Object.entries(cats)) {
      if ((rule.titleKeywords || []).some((k) => k && t.includes(k.toLowerCase()))) return name;
    }
    return null;
  }

  cacheKey(procName, title) {
    return this.isBrowser(procName) ? `web:${browserSite(title, procName)}` : `app:${String(procName).toLowerCase()}`;
  }

  /** returns {category, source} immediately; unknowns are classified by AI in the background */
  classify(procName, title, { allowAI = true } = {}) {
    const rule = this.matchRules(procName, title);
    if (rule) return { category: rule, source: 'rule' };
    const key = this.cacheKey(procName, title);
    const cached = this.store.getCat(key);
    if (cached) return { category: cached, source: 'cache' };
    if (allowAI && this.classifyWithAI && !this.pending.has(key)) {
      this.pending.add(key);
      this.classifyWithAI(procName, title, this.names())
        .then((cat) => {
          const c = this.names().includes(cat) ? cat : 'other';
          this.store.setCat(key, c);
          if (this.onLearned) this.onLearned(key, c);
        })
        .catch(() => { /* AI offline: try again later */ })
        .finally(() => { const t = setTimeout(() => this.pending.delete(key), 60000); t.unref?.(); });
    }
    return { category: 'other', source: 'pending' };
  }
}

module.exports = { Classifier, browserSite };
