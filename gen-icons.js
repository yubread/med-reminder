// Pure Node.js PNG generator - no dependencies
const fs = require('fs');
const zlib = require('zlib');

function crc32(data) {
  let crc = 0xFFFFFFFF;
  const table = [];
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) c = (c & 1) ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c;
  }
  for (const byte of data) crc = table[(crc ^ byte) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const typeAndData = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typeAndData));
  return Buffer.concat([len, typeAndData, crc]);
}

function createPNG(size, drawFn) {
  const width = size, height = size;
  // Raw pixel data: RGBA
  const raw = Buffer.alloc(height * (1 + width * 4)); // filter byte + pixels per row
  for (let y = 0; y < height; y++) {
    raw[y * (1 + width * 4)] = 0; // no filter
    for (let x = 0; x < width; x++) {
      const idx = y * (1 + width * 4) + 1 + x * 4;
      const [r, g, b, a] = drawFn(x, y, size);
      raw[idx] = r; raw[idx+1] = g; raw[idx+2] = b; raw[idx+3] = a;
    }
  }
  const deflated = zlib.deflateSync(raw, { level: 9 });
  const signature = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflated),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 0xFF, (n >> 8) & 0xFF, n & 0xFF];
}

function roundRect(x, y, w, h, r) {
  return (px, py) => {
    const dx = Math.min(px - x, x + w - px);
    const dy = Math.min(py - y, y + h - py);
    if (dx < 0 || dy < 0) return [0, 0, 0, 0];
    if (dx >= r && dx <= w - r) return [1]; // inside x range
    if (dy >= r && dy <= h - r) return [1]; // inside y range
    const cx = dx < r ? x + r : x + w - r;
    const cy = dy < r ? y + r : y + h - r;
    const d = Math.sqrt((px - cx) ** 2 + (py - cy) ** 2);
    return d <= r ? [1] : [0];
  };
}

function drawIcon(size) {
  const bg1 = hexToRgb('#4A90E2');
  const bg2 = hexToRgb('#357ABD');
  const white = [255, 255, 255, 255];
  const pink = hexToRgb('#FF6B8A').concat(255);
  const green = hexToRgb('#73D13D').concat(255);
  const s = size;
  const bg = (px, py) => {
    const t = py / s;
    return bg1.map((c, i) => Math.round(c + (bg2[i] - c) * t)).concat(255);
  };

  const r20 = Math.round(s * 20 / 192);
  const isBg = roundRect(0, 0, s, s, r20 * 2);
  const isInner = roundRect(r20*0.6, r20*0.6, s-r20*1.2, s-r20*1.2, r20*1.4);

  // Pill 1 (top) - rx=20/192
  const p1w = Math.round(s * 100 / 192), p1h = Math.round(s * 40 / 192);
  const p1x = Math.round(s * 46 / 192), p1y = Math.round(s * 56 / 192);
  const p1r = Math.round(s * 20 / 192);
  const isP1Left = roundRect(p1x, p1y, p1w/2, p1h, p1r);
  const isP1Right = roundRect(p1x + p1w/2, p1y, p1w/2, p1h, p1r);
  const isP1 = roundRect(p1x, p1y, p1w, p1h, p1r);

  // Pill 2 (bottom)
  const p2w = Math.round(s * 80 / 192), p2h = Math.round(s * 32 / 192);
  const p2x = Math.round(s * 66 / 192), p2y = Math.round(s * 106 / 192);
  const p2r = Math.round(s * 16 / 192);
  const isP2Left = roundRect(p2x, p2y, p2w/2, p2h, p2r);
  const isP2Right = roundRect(p2x + p2w/2, p2y, p2w/2, p2h, p2r);
  const isP2 = roundRect(p2x, p2y, p2w, p2h, p2r);

  // Clock circle
  const cr = Math.round(s * 18 / 192), ccx = Math.round(s * 146 / 192), ccy = Math.round(s * 56 / 192);
  const isClock = (px, py) => {
    const d = Math.sqrt((px - ccx) ** 2 + (py - ccy) ** 2);
    return d <= cr ? [1] : [0];
  };

  return (px, py) => {
    if (!isBg(px, py)[0]) return [0, 0, 0, 0]; // transparent outside
    if (!isInner(px, py)[0]) return bg(px, py); // inner background
    let col = bg(px, py);
    // Pill 1 white right half
    if (isP1Right(px, py)[0]) col = white;
    // Pill 1 pink left half
    if (isP1Left(px, py)[0]) col = pink;
    if (isP1(px, py)[0]) {} // already set
    // Pill 2 white right half
    if (isP2Right(px, py)[0]) col = white;
    // Pill 2 green left half
    if (isP2Left(px, py)[0]) col = green;
    // Clock circle (semi-transparent white overlay)
    if (isClock(px, py)[0]) col = [255, 255, 255, Math.round(255 * 0.4)];
    return col;
  };
}

fs.writeFileSync('icon-192.png', createPNG(192, drawIcon(192)));
fs.writeFileSync('icon-512.png', createPNG(512, drawIcon(512)));
console.log('Icons generated: icon-192.png, icon-512.png');
