// dHash perceptual hash: used to skip AI calls when the screen hasn't really changed.
// Input: BGRA (Electron toBitmap on Windows) or RGBA buffer of a 9x8 image.

function dhashFromPixels(buf, width = 9, height = 8, order = 'bgra') {
  const [ri, gi, bi] = order === 'rgba' ? [0, 1, 2] : [2, 1, 0];
  const gray = new Float64Array(width * height);
  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    gray[i] = 0.299 * buf[o + ri] + 0.587 * buf[o + gi] + 0.114 * buf[o + bi];
  }
  const bytes = new Uint8Array(8);
  let bit = 0;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      if (gray[y * width + x] > gray[y * width + x + 1]) bytes[bit >> 3] |= 1 << (bit & 7);
      bit++;
    }
  }
  return Buffer.from(bytes).toString('hex');
}

function hamming(a, b) {
  if (!a || !b || a.length !== b.length) return 64;
  let d = 0;
  for (let i = 0; i < a.length; i += 2) {
    let x = parseInt(a.substr(i, 2), 16) ^ parseInt(b.substr(i, 2), 16);
    while (x) { d += x & 1; x >>= 1; }
  }
  return d;
}

// Electron NativeImage -> hash
function dhashNativeImage(img) {
  const small = img.resize({ width: 9, height: 8, quality: 'good' });
  return dhashFromPixels(small.toBitmap(), 9, 8, 'bgra');
}

module.exports = { dhashFromPixels, hamming, dhashNativeImage };
