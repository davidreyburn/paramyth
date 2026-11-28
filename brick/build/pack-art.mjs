// Converts the pack's sheets into the Brick's cell format, at build time.
//
//   node brick/build/pack-art.mjs [dir]  -> brick/out/art/ (or dir)/<sheet>.cells + onebit.json
//
// The art is genuinely two-tone, so each pixel becomes 0 (clear), 1 (the
// pack's light tone) or 2 (its dark tone): the same values the host's sprite
// store and the draft text art use, tinted per stratum at draw time exactly as
// tonedSheet() remaps them in the browser.
//
// A .cells file: "PMC1", u16 cols, u16 rows, u16 tile (little-endian), then
// cols * rows cells of tile * tile bytes, row-major by cell.
//
// The output is a format change of the licensed sheets, not new art, and it
// lives in brick/out/, which git ignores: it ships in a build, never in the
// repository (see .gitignore and NOTICE).

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { inflateSync } from 'node:zlib';

const ROOT = new URL('../../', import.meta.url);
const PACK = new URL('assets/packs/onebit.json', ROOT);
const OUT = process.argv[2] ? new URL(`file://${process.argv[2].replace(/\/?$/, '/')}`) : new URL('brick/out/art/', ROOT);

// A PNG reader for what the packs use: 8-bit RGBA, not interlaced.
function decodePNG(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let p = 8, w = 0, h = 0, idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), type = buf.toString('latin1', p + 4, p + 8), data = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') {
      w = data.readUInt32BE(0); h = data.readUInt32BE(4);
      if (data[8] !== 8 || data[9] !== 6 || data[12] !== 0) throw new Error(`unsupported PNG: depth ${data[8]} type ${data[9]} interlace ${data[12]}`);
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    p += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat)), bpp = 4, stride = w * bpp, out = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const row = out.subarray(y * stride, (y + 1) * stride), up = y ? out.subarray((y - 1) * stride, y * stride) : null;
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? row[i - bpp] : 0, b = up ? up[i] : 0, c = up && i >= bpp ? up[i - bpp] : 0;
      let v = src[i];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      row[i] = v & 255;
    }
  }
  return { w, h, px: out };
}

const pack = JSON.parse(await readFile(PACK, 'utf8'));
const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
const L = hex(pack.twoTone.light), D = hex(pack.twoTone.dark), T = pack.tile;
await mkdir(OUT, { recursive: true });

for (const [name, rel] of Object.entries(pack.sheets)) {
  const file = new URL(decodeURIComponent(rel), PACK);
  let img;
  try { img = decodePNG(await readFile(file)); }
  catch (e) { console.log(`${name}: missing (${e.code || e.message}) — the Brick falls back to flat colour for it`); continue; }
  const cols = Math.floor(img.w / T), rows = Math.floor(img.h / T);
  const body = Buffer.alloc(cols * rows * T * T);
  for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) {
    const base = (cy * cols + cx) * T * T;
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const i = ((cy * T + y) * img.w + cx * T + x) * 4, px = img.px;
      if (px[i + 3] < 8) continue;
      const near = (q) => Math.abs(px[i] - q[0]) + Math.abs(px[i + 1] - q[1]) + Math.abs(px[i + 2] - q[2]);
      body[base + y * T + x] = near(L) <= near(D) ? 1 : 2;
    }
  }
  const head = Buffer.alloc(10);
  head.write('PMC1', 0, 'latin1'); head.writeUInt16LE(cols, 4); head.writeUInt16LE(rows, 6); head.writeUInt16LE(T, 8);
  await writeFile(new URL(`${name}.cells`, OUT), Buffer.concat([head, body]));
  console.log(`${name}: ${cols}x${rows} cells`);
}
await writeFile(new URL('onebit.json', OUT), JSON.stringify(pack));
