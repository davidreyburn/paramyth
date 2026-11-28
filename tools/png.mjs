// A PNG writer with no dependencies: RGBA, 8-bit, filter none. Shared by the
// sheet builder and the icon builder so there is one of these, not two.
import { deflateSync, inflateSync } from 'node:zlib';

const crcTable = [...Array(256)].map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (tag, data) => { const t = Buffer.from(tag); const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc(Buffer.concat([t, data]))); return Buffer.concat([len, t, data, c]); };

// `pixel(x, y)` returns [r, g, b, a].
export function encodePNG(w, h, pixel) {
  const raw = Buffer.alloc(h * (1 + w * 4));
  for (let y = 0; y < h; y++) {
    raw[y * (1 + w * 4)] = 0;
    for (let x = 0; x < w; x++) raw.set(pixel(x, y), y * (1 + w * 4) + 1 + x * 4);
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// The project's text art: cells of 20 rows of 20 in `#` (light), `@` (dark), `.` (clear).
export function readCells(text) {
  const cells = []; let cur = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (line.startsWith('#') && !/^[#@.]{20}$/.test(line)) continue;
    if (!line) { if (cur.length) { cells.push(cur); cur = []; } continue; }
    if (!/^[#@.]{20}$/.test(line)) throw new Error(`bad row: ${JSON.stringify(raw)}`);
    cur.push(line);
  }
  if (cur.length) cells.push(cur);
  cells.forEach((c, i) => { if (c.length !== 20) throw new Error(`cell ${i} has ${c.length} rows, not 20`); });
  return cells;
}

// A PNG reader for what the packs use: 8-bit RGBA, not interlaced.
export function decodePNG(buf) {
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

// A sheet as the Brick's host loads it (brick/host/main.c loadCells): split into
// tile x tile cells of 0 clear, 1 nearer the light tone, 2 nearer the dark.
export function cellsOf(buf, light, dark, tile) {
  const { w, h, px } = decodePNG(buf), cols = Math.floor(w / tile), rows = Math.floor(h / tile);
  const L = [light >> 16 & 255, light >> 8 & 255, light & 255], D = [dark >> 16 & 255, dark >> 8 & 255, dark & 255];
  const data = new Uint8Array(cols * rows * tile * tile);
  for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++)
    for (let y = 0; y < tile; y++) for (let x = 0; x < tile; x++) {
      const i = ((cy * tile + y) * w + cx * tile + x) * 4;
      if (px[i + 3] < 8) continue;
      const near = (q) => Math.abs(px[i] - q[0]) + Math.abs(px[i + 1] - q[1]) + Math.abs(px[i + 2] - q[2]);
      data[((cy * cols + cx) * tile + y) * tile + x] = near(L) <= near(D) ? 1 : 2;
    }
  return { cols, rows, tile, data };
}
