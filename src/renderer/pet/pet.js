/* global ZoroSprite, zoro */
// Pet window: draws the sprite, turns moods/movement into animations, alpha hit-testing, drag & clicks.
(() => {
  const canvas = document.getElementById('c');
  const g = canvas.getContext('2d', { willReadFrequently: true });
  const wrap = document.getElementById('wrap');
  const badge = document.getElementById('badge');
  const zzz = document.getElementById('zzz');

  let sheet = null; let img = null; let A = {}; let pet = null; let scale = 0.75; let defaultMs = 120;
  let move = {};              // from main: {moving, dir, jumping, falling, dragging}
  let thinking = false; let sleeping = false;
  let oneShot = null;         // {name, loopsLeft, mirror, until}
  let idleAlt = null;         // {name, until}
  let cur = { name: 'idle', frame: 0, acc: 0, mirror: false };
  let clickCycle = 0;
  let status = {};
  let last = performance.now();

  const pick = (...names) => names.find((n) => A[n]);
  const INTENTS = {
    greet: ['waving', 'jumping'],
    wake: ['waving', 'jumping'],
    impressed: ['jumping', 'waving'],
    done: ['jumping', 'waving'],
    review: ['review', 'waiting'],
    error: ['failed', 'review', 'waiting'],
    nudge: ['waving', 'waiting'],
  };

  // ── loading ──
  zoro.on('pet:load', async ({ pet: p, scale: s, frameMs }) => {
    try {
      pet = p; scale = s; defaultMs = frameMs || 120;
      img = await ZoroSprite.loadImage(p.sheetUrl);
      sheet = ZoroSprite.analyse(img, p.json);
      A = ZoroSprite.buildAnimations(sheet, p.json, defaultMs);
      const w = Math.round(sheet.cw * scale); const h = Math.round(sheet.ch * scale);
      canvas.width = w; canvas.height = h;
      canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
      const b = sheet.box;
      const topPad = Math.round(b.top * scale);
      const footPad = Math.max(0, Math.round((sheet.ch - b.bottom - 1) * scale));
      const sidePad = Math.round(Math.min(b.left, sheet.cw - b.right) * scale);
      badge.style.top = `${Math.max(0, topPad - 18)}px`;
      badge.style.right = `${Math.max(0, sidePad - 10)}px`;
      zzz.style.left = `${Math.round(w * 0.62)}px`;
      zzz.style.top = `${Math.max(0, topPad - 6)}px`;
      oneShot = null; idleAlt = null; clickCycle = 0;
      setAnim('idle', false, true);
      zoro.send('pet:metrics', { w, h, footPad, topPad, sidePad });
      scheduleAwakening();
    } catch (e) {
      console.error(e);
    }
  });

  zoro.on('pet:move', (st) => {
    move = st || {};
    if (move.landed) { oneShot = null; }
  });

  zoro.on('pet:status', (st) => {
    status = st || {};
    sleeping = !!st.away;
    wrap.classList.toggle('sleep', sleeping);
    renderBadge();
  });

  function renderBadge() {
    let text = ''; let warn = false;
    if (status.aiDown) { text = '⚠ AI offline'; warn = true; }
    else if (status.watching && status.paused) text = '⏸ paused';
    else if (status.watching && status.blocked) text = '🙈 private';
    else if (status.watching && status.thinking) text = '👁 looking…';
    else if (status.watching) text = '👁';
    badge.textContent = text;
    badge.classList.toggle('show', !!text);
    badge.classList.toggle('warn', warn);
  }

  zoro.on('pet:intent', ({ name }) => {
    if (!sheet) return;
    if (name === 'think') { thinking = true; return; }
    if (name === 'neutral') { thinking = false; return; }
    if (name === 'sleep') { sleeping = true; wrap.classList.add('sleep'); return; }
    if (name === 'wake') { sleeping = false; wrap.classList.remove('sleep'); }
    if (name === 'special') { playSpecial(); return; }
    thinking = false;
    const list = INTENTS[name] || INTENTS.greet;
    const n = pick(...list);
    if (n) playOnce(n, A[n].loop ? 2 : 1);
  });

  function playOnce(name, loops = 1) {
    oneShot = { name, loopsLeft: loops };
    setAnim(name, false, true);
  }

  function playSpecial() {
    const click = pet?.json?.interactions?.click;
    const list = (click?.animations || []).filter((n) => A[n]);
    if (list.length) {
      const n = click.mode === 'random' ? list[Math.floor(Math.random() * list.length)] : list[clickCycle++ % list.length];
      playOnce(n, 1);
      return;
    }
    const seq = ['jumping', 'waving', 'review'].filter((n) => A[n]);
    if (seq.length) playOnce(seq[clickCycle++ % seq.length], 2);
  }

  // King of Hell "awakening": a haki aura every few minutes (uses pet.json timing; skill image files are optional)
  let awakenTimer = null;
  function scheduleAwakening() {
    clearTimeout(awakenTimer);
    wrap.classList.remove('awaken');
    const aw = pet?.json?.awakening;
    if (!aw || !Array.isArray(aw.intervalMs)) return;
    const [lo, hi] = aw.intervalMs;
    awakenTimer = setTimeout(() => {
      wrap.classList.add('awaken');
      setTimeout(() => { wrap.classList.remove('awaken'); scheduleAwakening(); }, aw.durationMs || 6000);
    }, lo + Math.random() * Math.max(0, hi - lo));
  }

  // ── which animation should play right now ──
  function baseAnim() {
    if (move.dragging) return [pick('jumping', 'failed', 'idle'), false];
    if (move.falling || move.jumping) return [pick('jumping', 'idle'), false];
    if (move.moving) {
      if (move.dir === 'left' || move.dir < 0) {
        if (A['running-left']) return ['running-left', false];
        return [pick('running', 'running-right', 'idle'), !!(A.running || A['running-right'])];
      }
      return [pick('running-right', 'running', 'idle'), false];
    }
    if (oneShot) return [oneShot.name, false];
    if (thinking) return [pick('review', 'waiting', 'idle'), false];
    if (sleeping) return [pick('waiting', 'idle'), false];
    if (!idleAlt) idleAlt = { name: 'idle', until: Date.now() + 8000 + Math.random() * 14000 };
    return [A[idleAlt.name] ? idleAlt.name : 'idle', false];
  }

  function rollIdle() {
    const ib = pet?.json?.idleBehavior;
    let list = (ib?.animations || ['idle', 'idle', 'waiting', 'review']).filter((n) => A[n]);
    if (!list.length) list = ['idle'];
    const n = list[Math.floor(Math.random() * list.length)];
    idleAlt = { name: n, until: Date.now() + (n === 'idle' ? 8000 + Math.random() * 14000 : 3000 + Math.random() * 3000) };
  }
  setInterval(() => { if (idleAlt && Date.now() >= idleAlt.until) rollIdle(); }, 1000);

  function setAnim(name, mirror, restart) {
    if (!A[name]) name = 'idle';
    if (restart || cur.name !== name || cur.mirror !== mirror) cur = { name, frame: 0, acc: 0, mirror };
  }

  // ── render loop ──
  function frameTime(a, f) {
    const t = a.timing[f] ?? a.timing[a.timing.length - 1] ?? defaultMs;
    return Math.max(30, t * (sleeping ? 1.8 : 1));
  }

  function loop(now) {
    requestAnimationFrame(loop);
    if (!sheet) return;
    const dt = Math.min(200, now - last); last = now;
    const [name, mirror] = baseAnim();
    setAnim(name, mirror, false);
    const a = A[cur.name];
    cur.acc += dt;
    while (cur.acc >= frameTime(a, cur.frame)) {
      cur.acc -= frameTime(a, cur.frame);
      cur.frame += 1;
      if (cur.frame >= a.frames) {
        if (oneShot && oneShot.name === cur.name) {
          oneShot.loopsLeft -= 1;
          if (oneShot.loopsLeft <= 0) { oneShot = null; cur.frame = a.frames - 1; break; }
        }
        cur.frame = 0;
      }
    }
    draw(a, cur.frame, cur.mirror);
  }

  let lastDrawn = '';
  function draw(a, f, mirror) {
    const key = `${a.row}:${f}:${mirror}`;
    if (key === lastDrawn) return;
    lastDrawn = key;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    if (mirror) { g.translate(canvas.width, 0); g.scale(-1, 1); }
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, f * sheet.cw, a.row * sheet.ch, sheet.cw, sheet.ch, 0, 0, canvas.width, canvas.height);
  }
  requestAnimationFrame(loop);

  // ── mouse: alpha hit-test (click-through on transparent pixels), drag, click, right-click ──
  let hit = false; let down = null; let dragging = false; let clickTimer = null; let clicks = 0;

  function alphaAt(x, y) {
    if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) return 0;
    try { return g.getImageData(Math.floor(x), Math.floor(y), 1, 1).data[3]; } catch { return 0; }
  }

  function setHit(v) {
    if (v === hit) return;
    hit = v;
    zoro.send('pet:hit', v);
  }

  window.addEventListener('mousemove', (e) => {
    if (dragging) {
      if (e.buttons === 0) endDrag();
      return;
    }
    if (down && e.buttons & 1) {
      if (Math.abs(e.screenX - down.x) + Math.abs(e.screenY - down.y) > 5) {
        dragging = true;
        zoro.send('pet:drag-start');
      }
      return;
    }
    // a small margin around opaque pixels makes him easier to grab
    const x = e.clientX; const y = e.clientY;
    const solid = alphaAt(x, y) > 30 || alphaAt(x + 4, y) > 30 || alphaAt(x - 4, y) > 30 || alphaAt(x, y + 4) > 30 || alphaAt(x, y - 4) > 30;
    setHit(solid);
  });

  window.addEventListener('mouseleave', () => { if (!dragging && !down) setHit(false); });

  window.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    down = { x: e.screenX, y: e.screenY };
  });

  function endDrag() {
    dragging = false; down = null;
    zoro.send('pet:drag-end');
  }

  window.addEventListener('mouseup', (e) => {
    if (e.button !== 0) return;
    if (dragging) { endDrag(); return; }
    if (!down) return;
    down = null;
    clicks += 1;
    clearTimeout(clickTimer);
    clickTimer = setTimeout(() => { zoro.send('pet:click', { count: clicks }); clicks = 0; }, 260);
  });

  window.addEventListener('contextmenu', (e) => { e.preventDefault(); zoro.send('pet:context'); });
  window.addEventListener('blur', () => { if (dragging) endDrag(); });
})();
