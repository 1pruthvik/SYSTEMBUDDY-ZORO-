// Local data store: time-per-category stats, short text memory, category cache.
// Text summaries only. Screenshots are NEVER stored.
const fs = require('fs');
const path = require('path');

const dayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

class Store {
  constructor(dir) {
    this.file = path.join(dir, 'data.json');
    this.data = { days: {}, memory: [], catCache: {} };
    this._timer = null;
  }

  load() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      this.data = { days: raw.days || {}, memory: raw.memory || [], catCache: raw.catCache || {} };
    } catch { /* first run */ }
    this._prune();
    return this;
  }

  _prune() {
    const keys = Object.keys(this.data.days).sort();
    while (keys.length > 30) delete this.data.days[keys.shift()];
    if (this.data.memory.length > 60) this.data.memory = this.data.memory.slice(-60);
  }

  addTime(category, app, seconds = 1) {
    const k = dayKey();
    const day = (this.data.days[k] ||= { categories: {}, apps: {} });
    day.categories[category] = (day.categories[category] || 0) + seconds;
    if (app) day.apps[app] = (day.apps[app] || 0) + seconds;
    this.saveSoon();
  }

  today() { return this.data.days[dayKey()] || { categories: {}, apps: {} }; }

  remember(entry) {
    this.data.memory.push({ t: Date.now(), ...entry });
    this._prune();
    this.saveSoon();
  }

  recentMemory(n = 10) { return this.data.memory.slice(-n); }

  getCat(key) { return this.data.catCache[key]; }
  setCat(key, cat) { this.data.catCache[key] = cat; this.saveSoon(); }

  clearAll() {
    this.data = { days: {}, memory: [], catCache: {} };
    this.saveNow();
  }

  saveSoon() {
    if (this._timer) return;
    this._timer = setTimeout(() => { this._timer = null; this.saveNow(); }, 15000);
  }

  saveNow() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(this.file, JSON.stringify(this.data));
    } catch (e) { console.error('store save failed', e); }
  }
}

module.exports = { Store, dayKey };
