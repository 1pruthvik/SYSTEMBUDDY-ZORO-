// Captures ONLY the active window's region, in memory. Nothing is written to disk.
const { desktopCapturer, screen } = require('electron');
const { dhashNativeImage } = require('./phash');

function intersect(a, b) {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const r = Math.min(a.x + a.width, b.x + b.width);
  const btm = Math.min(a.y + a.height, b.y + b.height);
  return r > x && btm > y ? { x, y, width: r - x, height: btm - y } : null;
}

/**
 * @param {{x,y,width,height}} bounds  window bounds in DIP
 * @param {number} maxWidth            downscale target
 * @returns {Promise<{b64:string, hash:string, width:number, height:number}|null>}
 */
async function captureRegion(bounds, maxWidth = 1024) {
  const display = screen.getDisplayMatching(bounds);
  const db = display.bounds;
  const sf = display.scaleFactor || 1;
  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: { width: Math.round(db.width * sf), height: Math.round(db.height * sf) },
  });
  if (!sources.length) return null;
  // Never substitute a different monitor: its pixels may contain private content.
  const src = sources.find((s) => String(s.display_id) === String(display.id));
  if (!src) return null;
  const img = src.thumbnail;
  if (!img || img.isEmpty()) return null;

  const area = intersect(bounds, db);
  if (!area) return null;
  const isz = img.getSize();
  const kx = isz.width / db.width;
  const ky = isz.height / db.height;
  const rect = {
    x: Math.max(0, Math.round((area.x - db.x) * kx)),
    y: Math.max(0, Math.round((area.y - db.y) * ky)),
    width: Math.round(area.width * kx),
    height: Math.round(area.height * ky),
  };
  rect.width = Math.min(rect.width, isz.width - rect.x);
  rect.height = Math.min(rect.height, isz.height - rect.y);
  if (rect.width < 20 || rect.height < 20) return null;

  let cropped = img.crop(rect);
  const hash = dhashNativeImage(cropped);
  if (rect.width > maxWidth) {
    cropped = cropped.resize({ width: maxWidth, quality: 'good' });
  }
  const jpeg = cropped.toJPEG(72);
  const size = cropped.getSize();
  return { b64: jpeg.toString('base64'), hash, width: size.width, height: size.height };
}

module.exports = { captureRegion, intersect };
