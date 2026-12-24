'use strict';
/* Карточка кастомки: фон + дата, день недели и время по Москве → PNG 1280 × 720.
   Без сторонних библиотек: фон и буквы лежат готовыми картинками в card/, здесь они только складываются.
   Карточка уходит в Telegram и показывается в превью ссылки на комнату. */
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const { promisify } = require('util');
const deflate = promisify(zlib.deflate);
const DIR = path.join(__dirname, 'card');
const MSK = 3 * 3600e3;

// PNG 8 бит без чересстрочности: серый (1 канал) или RGB (3 канала)
function readPNG(file) {
  const b = fs.readFileSync(path.join(DIR, file)), idat = [];
  let w = 0, h = 0, ch = 3;
  for (let p = 8; p < b.length;) {
    const n = b.readUInt32BE(p), t = b.toString('latin1', p + 4, p + 8), d = b.subarray(p + 8, p + 8 + n);
    if (t === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); ch = d[9] === 0 ? 1 : 3; if (d[8] !== 8 || (d[9] !== 0 && d[9] !== 2) || d[12]) throw new Error('формат PNG'); }
    else if (t === 'IDAT') idat.push(d);
    p += 12 + n;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat)), L = w * ch, px = Buffer.alloc(L * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (L + 1)], s = y * (L + 1) + 1, o = y * L;
    for (let x = 0; x < L; x++) {
      const a = x >= ch ? px[o + x - ch] : 0, u = y ? px[o + x - L] : 0, c = x >= ch && y ? px[o + x - L - ch] : 0;
      let q = 0;
      if (f === 1) q = a; else if (f === 2) q = u; else if (f === 3) q = (a + u) >> 1;
      else if (f === 4) { const pa = Math.abs(u - c), pb = Math.abs(a - c), pc = Math.abs(a + u - 2 * c); q = pa <= pb && pa <= pc ? a : pb <= pc ? u : c; }
      px[o + x] = raw[s + x] + q;
    }
  }
  return { w, h, ch, px };
}
const CRC = new Int32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? (n >>> 1) ^ 0xEDB88320 : n >>> 1; return n; });
function chunk(t, d) {
  const b = Buffer.alloc(d.length + 12); b.writeUInt32BE(d.length, 0); b.write(t, 4, 'latin1'); d.copy(b, 8);
  let c = -1; for (let i = 4; i < b.length - 4; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8);
  b.writeUInt32BE(~c >>> 0, b.length - 4); return b;
}
async function writePNG({ w, h, px }) {
  const L = w * 3, raw = Buffer.alloc((L + 1) * h);
  for (let y = 0; y < h; y++) {
    const o = y * L, s = y * (L + 1); raw[s] = y ? 2 : 0; // фильтр «от верхней строки»
    for (let x = 0; x < L; x++) raw[s + 1 + x] = px[o + x] - (y ? px[o + x - L] : 0);
  }
  const hd = Buffer.alloc(13); hd.writeUInt32BE(w, 0); hd.writeUInt32BE(h, 4); hd[8] = 8; hd[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', hd), chunk('IDAT', await deflate(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0))]);
}

let G = null, A = null; const BG = {};
function put(im, k, x, y, [r, g, b]) {
  const m = G.g[k]; if (!m) return x;
  const [sx, sy, w, h, dx, dy, adv] = m, X = Math.round(x + dx), Y = y + dy;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const a = A.px[(sy + j) * A.w + sx + i]; if (!a) continue;
    const o = ((Y + j) * im.w + X + i) * 3;
    im.px[o] += (r - im.px[o]) * a / 255; im.px[o + 1] += (g - im.px[o + 1]) * a / 255; im.px[o + 2] += (b - im.px[o + 2]) * a / 255;
  }
  return x + adv;
}
const cache = new Map();
/* t — время начала (мс). Новогодний фон: 1 декабря – 14 января, как на сайте */
async function gameCard(t) {
  const d = new Date(t + MSK), mo = d.getUTCMonth(), ny = mo === 11 || (mo === 0 && d.getUTCDate() <= 14), key = Math.floor(t / 60e3);
  if (cache.has(key)) return cache.get(key);
  if (!G) { G = JSON.parse(fs.readFileSync(path.join(DIR, 'glyphs.json'), 'utf8')); A = readPNG('glyphs.png'); }
  const bg = ny ? 'bg-ny.png' : 'bg.png'; if (!BG[bg]) BG[bg] = readPNG(bg);
  const im = { w: BG[bg].w, h: BG[bg].h, px: Buffer.from(BG[bg].px) };
  let x = G.date[0]; for (const c of String(d.getUTCDate())) x = put(im, 'd' + c, x, G.date[1], [247, 240, 224]);
  put(im, 'm' + mo, x + G.space, G.date[1], [247, 240, 224]);
  put(im, 'w' + d.getUTCDay(), G.week[0], G.week[1], [190, 199, 189]);
  x = G.time[0]; for (const c of d.toISOString().slice(11, 16)) x = put(im, 't' + c, x, G.time[1], [33, 24, 10]);
  const png = await writePNG(im);
  cache.set(key, png); if (cache.size > 12) cache.delete(cache.keys().next().value);
  return png;
}
module.exports = { gameCard };
