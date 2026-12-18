// Moves the pet window around the screen: perches on the focused window's top edge,
// runs or jumps between windows, wanders, dodges the cursor, and handles drag/throw + gravity.
const { screen } = require('electron');

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

class Mover {
  constructor({ getWin, getSettings, onMove, onPositionChanged, onLand }) {
    this.getWin = getWin;
    this.getSettings = getSettings;
    this.onMove = onMove;                 // (state:{moving,dir,jumping,falling,dragging}) -> renderer
    this.onPositionChanged = onPositionChanged; // bubble follows
    this.onLand = onLand;
    this.m = { w: 144, h: 176, footPad: 0, topPad: 0, sidePad: 0 };
    this.pos = null;
    this.anim = null;
    this.perch = { kind: 'floor' };
    this.dragging = false;
    this.fall = null;
    this.hit = false;
    this.lastInteraction = 0;
    this.nearSince = 0;
    this.timer = null;
    this.moveState = '';
    this.lastWindow = null;
    this.droppedOn = null;
  }

  // ── geometry ──
  setMetrics(m) {
    this.m = { ...this.m, ...m };
    if (this.pos) this.refresh(true);
  }

  displayFor(rect) { return screen.getDisplayMatching(rect); }

  feetY(surfaceY) { return Math.round(surfaceY - this.m.h + this.m.footPad); }

  clampToDisplay(x, display) {
    const db = display.workArea;
    const pad = this.m.sidePad;
    return clamp(x, db.x - pad, db.x + db.width - this.m.w + pad);
  }

  floorTarget(display, preferX) {
    const wa = display.workArea;
    const x = preferX ?? (wa.x + wa.width - this.m.w - 60);
    return { x: this.clampToDisplay(x, display), y: this.feetY(wa.y + wa.height) };
  }

  windowRange(b) {
    const lo = b.x - this.m.sidePad + 6;
    const hi = b.x + b.width - this.m.w + this.m.sidePad - 6;
    return hi >= lo ? [lo, hi] : [b.x + b.width / 2 - this.m.w / 2, b.x + b.width / 2 - this.m.w / 2];
  }

  initialOffset(b) {
    const side = this.getSettings().perchSide;
    const [lo, hi] = this.windowRange(b);
    let x;
    if (side === 'center') x = b.x + b.width / 2 - this.m.w / 2;
    else if (side === 'right') x = b.x + b.width - this.m.w - 150; // keep clear of min/max/close buttons
    else if (side === 'random') x = lo + Math.random() * (hi - lo);
    else x = b.x + 24;
    return clamp(x, lo, hi) - b.x;
  }

  hasRoomAbove(b, display) {
    const wa = display.workArea;
    return this.feetY(b.y) + this.m.topPad >= wa.y;
  }

  // ── public: react to the focused window ──
  // info: {hwnd, bounds, maximized, fullscreen} or null for "desktop"
  followWindow(info) {
    const s = this.getSettings();
    if (!this.pos) this.placeInitial();
    if (this.dragging || this.fall) return;

    if (s.followMode === 'free') return;
    if (this.perch.kind === 'free' && info && this.droppedOn === info.hwnd) return; // stay where user dropped him
    this.droppedOn = null;

    if (s.followMode === 'floor' || !info) return this.goFloor(info ? this.displayFor(info.bounds) : null);

    const b = info.bounds;
    const display = this.displayFor(b);
    if (info.maximized || info.fullscreen || !this.hasRoomAbove(b, display)) return this.goFloor(display);

    const same = this.perch.kind === 'window' && this.perch.hwnd === info.hwnd;
    const offsetX = same ? this.perch.offsetX : this.initialOffset(b);
    const [lo, hi] = this.windowRange(b);
    const tx = this.clampToDisplay(clamp(b.x + offsetX, lo, hi), display);
    const ty = this.feetY(b.y);
    const moved = same && this.perch.bounds && (this.perch.bounds.x !== b.x || this.perch.bounds.y !== b.y || this.perch.bounds.width !== b.width);
    this.perch = { kind: 'window', hwnd: info.hwnd, offsetX: tx - b.x, bounds: { ...b } };

    if (same && moved && !this.anim) this.setPos(tx, ty);           // window dragged: stick to it
    else if (same && this.anim) { this.anim.tx = tx; this.anim.ty = ty; } // retarget mid-flight
    else if (!same) this.travel(tx, ty);
  }

  goFloor(display) {
    display = display || this.displayFor(this.rect());
    const onSameFloor = this.perch.kind === 'floor' && this.perch.displayId === display.id;
    this.perch = { kind: 'floor', displayId: display.id };
    const t = this.floorTarget(display, this.pos ? this.pos.x : undefined);
    if (onSameFloor && this.pos && Math.abs(this.pos.y - t.y) < 2) return;
    this.travel(t.x, t.y);
  }

  placeInitial() {
    const d = screen.getPrimaryDisplay();
    const t = this.floorTarget(d);
    this.perch = { kind: 'floor', displayId: d.id };
    this.setPos(t.x, t.y);
  }

  refresh(snap = false) {
    // re-apply after a size change
    if (!this.pos) return;
    if (this.perch.kind === 'window' && this.perch.bounds) {
      const b = this.perch.bounds;
      const p = { x: b.x + this.perch.offsetX, y: this.feetY(b.y) };
      return snap ? this.setPos(p.x, p.y) : this.travel(p.x, p.y);
    }
    if (this.perch.kind === 'floor') {
      const t = this.floorTarget(this.displayFor(this.rect()), this.pos.x);
      return snap ? this.setPos(t.x, t.y) : this.travel(t.x, t.y);
    }
  }

  rect() {
    const p = this.pos || { x: 0, y: 0 };
    return { x: Math.round(p.x), y: Math.round(p.y), width: this.m.w, height: this.m.h };
  }

  // ── animation ──
  travel(tx, ty) {
    if (!this.pos) { this.setPos(tx, ty); return; }
    const dx = tx - this.pos.x;
    const dy = ty - this.pos.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 2) { this.setPos(tx, ty); return; }
    const jump = Math.abs(dy) > 8;
    const dur = jump ? clamp(0.38 + dist / 1500, 0.42, 1.15) : clamp(Math.abs(dx) / 330, 0.12, 4);
    const arc = jump ? 36 + Math.min(170, Math.abs(dy) * 0.22 + Math.abs(dx) * 0.06) : 0;
    this.anim = { sx: this.pos.x, sy: this.pos.y, tx, ty, t0: Date.now(), dur: dur * 1000, arc, jump };
    this.emitMove({ moving: true, dir: dx >= 0 ? 'right' : 'left', jumping: jump });
    this.ensureTimer();
  }

  ensureTimer() {
    if (this.timer) return;
    this.timer = setInterval(() => this.tick(), 16);
  }

  stopTimerIfIdle() {
    if (!this.anim && !this.fall && !this.dragging && this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  tick() {
    const now = Date.now();
    if (this.dragging) {
      const c = screen.getCursorScreenPoint();
      this.setPos(c.x - this.grab.x, c.y - this.grab.y);
      return;
    }
    if (this.fall) {
      const f = this.fall;
      const dt = (now - f.last) / 1000;
      f.last = now;
      f.vy = Math.min(f.vy + 2600 * dt, 2400);
      let ny = this.pos.y + f.vy * dt;
      if (ny >= f.ty) {
        ny = f.ty;
        this.fall = null;
        this.setPos(this.pos.x, ny);
        this.emitMove({ moving: false, landed: true });
        this.onLand?.();
      } else this.setPos(this.pos.x, ny);
      this.stopTimerIfIdle();
      return;
    }
    if (this.anim) {
      const a = this.anim;
      const t = clamp((now - a.t0) / a.dur, 0, 1);
      const e = a.jump ? easeInOut(t) : t;
      const x = a.sx + (a.tx - a.sx) * e;
      const y = a.sy + (a.ty - a.sy) * e - a.arc * 4 * t * (1 - t);
      this.setPos(x, y);
      if (t >= 1) {
        this.anim = null;
        this.setPos(a.tx, a.ty);
        this.emitMove({ moving: false });
      }
    }
    this.stopTimerIfIdle();
  }

  setPos(x, y) {
    const win = this.getWin();
    this.pos = { x, y };
    if (!win || win.isDestroyed()) return;
    win.setBounds({ x: Math.round(x), y: Math.round(y), width: this.m.w, height: this.m.h });
    this.onPositionChanged?.(this.rect());
  }

  emitMove(state) {
    const key = JSON.stringify(state);
    if (key === this.moveState) return;
    this.moveState = key;
    this.onMove?.(state);
  }

  // ── dragging + gravity ──
  startDrag() {
    if (!this.pos) return;
    const c = screen.getCursorScreenPoint();
    this.grab = { x: c.x - this.pos.x, y: c.y - this.pos.y };
    this.anim = null;
    this.fall = null;
    this.dragging = true;
    this.lastInteraction = Date.now();
    this.emitMove({ moving: false, dragging: true });
    this.ensureTimer();
  }

  endDrag(activeInfo) {
    if (!this.dragging) return;
    this.dragging = false;
    this.lastInteraction = Date.now();
    const s = this.getSettings();
    const display = this.displayFor(this.rect());
    const x = this.clampToDisplay(this.pos.x, display);
    this.droppedOn = activeInfo?.hwnd ?? null;
    this.perch = { kind: 'free' };
    if (!s.gravity) { this.setPos(x, this.pos.y); this.emitMove({ moving: false }); this.stopTimerIfIdle(); return; }

    // land on the focused window's top edge if we're above it, else on the taskbar
    let ty = this.floorTarget(display).y;
    const center = x + this.m.w / 2;
    const feet = this.pos.y + this.m.h - this.m.footPad;
    if (activeInfo && !activeInfo.maximized && !activeInfo.fullscreen) {
      const b = activeInfo.bounds;
      if (center > b.x && center < b.x + b.width && feet <= b.y + 4 && this.hasRoomAbove(b, display)) {
        ty = this.feetY(b.y);
        this.perch = { kind: 'window', hwnd: activeInfo.hwnd, offsetX: x - b.x, bounds: { ...b } };
        this.droppedOn = null;
      }
    }
    if (this.perch.kind === 'free' && ty === this.floorTarget(display).y) this.perch = { kind: 'free', floor: true };
    this.setPos(x, this.pos.y);
    if (ty - this.pos.y < 3) { this.setPos(x, ty); this.emitMove({ moving: false }); this.stopTimerIfIdle(); return; }
    this.fall = { vy: 0, ty, last: Date.now() };
    this.emitMove({ moving: false, falling: true });
    this.ensureTimer();
  }

  // ── wandering / dodging ──
  surfaceRange() {
    if (this.perch.kind === 'window' && this.perch.bounds) return this.windowRange(this.perch.bounds);
    if (this.perch.kind === 'floor' || this.perch.floor) {
      const wa = this.displayFor(this.rect()).workArea;
      return [wa.x - this.m.sidePad, wa.x + wa.width - this.m.w + this.m.sidePad];
    }
    return null;
  }

  walkBy(dx) {
    const r = this.surfaceRange();
    if (!r || !this.pos || this.anim || this.dragging || this.fall) return false;
    let tx = clamp(this.pos.x + dx, r[0], r[1]);
    if (Math.abs(tx - this.pos.x) < 20) tx = clamp(this.pos.x - dx, r[0], r[1]); // blocked: go the other way
    if (Math.abs(tx - this.pos.x) < 20) return false;
    if (this.perch.kind === 'window') this.perch.offsetX = tx - this.perch.bounds.x;
    this.travel(tx, this.pos.y);
    return true;
  }

  wander() {
    const s = this.getSettings();
    if (!s.wander || Date.now() - this.lastInteraction < 8000) return;
    const dist = (40 + Math.random() * 160) * (Math.random() < 0.5 ? -1 : 1);
    this.walkBy(dist);
  }

  // called every ~120 ms
  checkCursor() {
    const s = this.getSettings();
    if (!s.avoidCursor || !this.pos || this.anim || this.dragging || this.fall) { this.nearSince = 0; return; }
    if (Date.now() - this.lastInteraction < 5000) { this.nearSince = 0; return; }
    const c = screen.getCursorScreenPoint();
    const r = this.rect();
    const box = {
      x: r.x + this.m.sidePad - 12, y: r.y + this.m.topPad - 12,
      w: r.width - this.m.sidePad * 2 + 24, h: r.height - this.m.topPad - this.m.footPad + 24,
    };
    const near = c.x >= box.x && c.x <= box.x + box.w && c.y >= box.y && c.y <= box.y + box.h;
    if (!near) { this.nearSince = 0; return; }
    if (!this.nearSince) { this.nearSince = Date.now(); return; }
    if (Date.now() - this.nearSince > 1400) {
      this.nearSince = 0;
      const dir = c.x < r.x + r.width / 2 ? 1 : -1;
      this.walkBy(dir * (box.w + 30));
    }
  }

  noteInteraction() { this.lastInteraction = Date.now(); this.nearSince = 0; }
}

module.exports = { Mover };
