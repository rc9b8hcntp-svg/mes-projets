// Dessine build/icon.png (512 x 512) sans aucune dépendance : une grille d'applis sur fond bleu.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const S = 512;

// Couverture (0..1) d'un rectangle arrondi pour le pixel (x, y), avec bord adouci
function coverage(x, y, x0, y0, x1, y1, r) {
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const qx = Math.abs(x - cx) - (x1 - x0) / 2 + r;
  const qy = Math.abs(y - cy) - (y1 - y0) / 2 + r;
  const d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
  return Math.min(1, Math.max(0, 0.5 - d));
}

const raw = Buffer.alloc(S * (S * 4 + 1));
const size = 85, gap = 24, start = Math.round((S - (3 * size + 2 * gap)) / 2);

for (let y = 0; y < S; y++) {
  raw[y * (S * 4 + 1)] = 0; // filtre PNG « aucun »
  for (let x = 0; x < S; x++) {
    const px = x + 0.5, py = y + 0.5;
    const t = y / (S - 1);
    // fond : dégradé bleu, coins arrondis
    let r = 46 + (20 - 46) * t, g = 110 + (60 - 110) * t, b = 235 + (170 - 235) * t;
    let a = coverage(px, py, 20, 20, S - 20, S - 20, 105);
    // 9 pastilles, celle du centre en vert
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) {
        const x0 = start + col * (size + gap), y0 = start + row * (size + gap);
        const c = coverage(px, py, x0, y0, x0 + size, y0 + size, 21);
        if (c <= 0) continue;
        const [cr, cg, cb, ca] = row === 1 && col === 1 ? [76, 201, 90, 1] : [255, 255, 255, 0.92];
        const k = c * ca;
        r = r * (1 - k) + cr * k; g = g * (1 - k) + cg * k; b = b * (1 - k) + cb * k;
      }
    }
    const o = y * (S * 4 + 1) + 1 + x * 4;
    raw[o] = Math.round(r); raw[o + 1] = Math.round(g); raw[o + 2] = Math.round(b); raw[o + 3] = Math.round(a * 255);
  }
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(S, 0); ihdr.writeUInt32BE(S, 4);
ihdr[8] = 8; ihdr[9] = 6; // 8 bits, RGBA

const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
]);
fs.writeFileSync(path.join(__dirname, 'icon.png'), png);
console.log('build/icon.png créé');
