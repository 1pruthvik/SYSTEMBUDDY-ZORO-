// Sprite-sheet logic shared by the pet window and the settings preview.
// Works with Codex/Petdex packs: 8 columns of 192x208 cells; v1 = 9 rows, v2 = 11 rows (+ optional pet.json "animations").
(function (root) {
  const STD_ROWS = ['idle', 'running-right', 'running-left', 'waving', 'jumping', 'failed', 'waiting', 'running', 'review'];

  function loadImage(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`Cannot load sprite: ${url}`));
      img.src = url;
    });
  }

  // Read alpha so we can count frames per row and find the transparent padding around the character.
  function analyse(img, json) {
    const cols = Number(json?.columns) || 8;
    const cw = Number(json?.cellWidth) || Math.round(img.naturalWidth / cols);
    const ch = Number(json?.cellHeight) || 208;
    const rows = Number(json?.atlasRows) || Math.max(1, Math.round(img.naturalHeight / ch));
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    const data = g.getImageData(0, 0, c.width, c.height).data;
    const W = c.width;
    const opaque = (x, y) => data[(y * W + x) * 4 + 3] > 24;

    const counts = [];
    const box = { top: ch, bottom: 0, left: cw, right: 0 };
    for (let r = 0; r < rows; r++) {
      let n = 0;
      for (let col = 0; col < cols; col++) {
        let hits = 0;
        const x0 = col * cw; const y0 = r * ch;
        for (let y = y0; y < Math.min(y0 + ch, c.height); y += 3) {
          for (let x = x0; x < Math.min(x0 + cw, W); x += 3) {
            if (opaque(x, y)) {
              hits++;
              if (r === 0) {
                const ly = y - y0; const lx = x - x0;
                if (ly < box.top) box.top = ly; if (ly > box.bottom) box.bottom = ly;
                if (lx < box.left) box.left = lx; if (lx > box.right) box.right = lx;
              }
            }
          }
        }
        if (hits > 12) n = col + 1;
      }
      counts.push(n);
    }
    if (box.bottom === 0) Object.assign(box, { top: 0, bottom: ch, left: 0, right: cw });
    return { cols, cw, ch, rows, counts, box, canvas: c, data };
  }

  // Build the animation table: name -> {row, frames, timing[], loop}
  function buildAnimations(sheet, json, defaultMs) {
    const A = {};
    const named = json?.animations && typeof json.animations === 'object' ? json.animations : null;
    const claimed = new Set();
    if (named) {
      for (const [name, a] of Object.entries(named)) {
        const row = Number(a.sourceRowIndex ?? a.row);
        if (!Number.isInteger(row) || row < 0 || row >= sheet.rows) continue;
        const frames = Math.max(1, Math.min(sheet.cols, Number(a.frameCount) || sheet.counts[row] || 1));
        const timing = Array.isArray(a.timingMs) && a.timingMs.length ? a.timingMs.map(Number) : [Number(a.frameMs) || defaultMs];
        A[name] = { row, frames, timing, loop: a.playback !== 'once', label: a.displayName || name };
        if (a.playback === 'once') claimed.add(row);
      }
    }
    STD_ROWS.forEach((name, row) => {
      if (A[name] || row >= sheet.rows || !sheet.counts[row]) return;
      if (named && claimed.has(row)) return; // row reused for a named special move
      A[name] = { row, frames: sheet.counts[row], timing: [defaultMs], loop: true, label: name };
    });
    // v2 sheets: rows 9/10 hold the directional run cycles when rows 1/2 are special moves
    if (sheet.rows >= 11) {
      if (!A['running-right'] && sheet.counts[9]) A['running-right'] = { row: 9, frames: sheet.counts[9], timing: [defaultMs], loop: true };
      if (!A['running-left'] && sheet.counts[10]) A['running-left'] = { row: 10, frames: sheet.counts[10], timing: [defaultMs], loop: true };
    }
    if (!A.idle) A.idle = { row: 0, frames: Math.max(1, sheet.counts[0] || 1), timing: [defaultMs], loop: true };
    return A;
  }

  const api = { STD_ROWS, loadImage, analyse, buildAnimations };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ZoroSprite = api;
}(typeof window !== 'undefined' ? window : globalThis));
