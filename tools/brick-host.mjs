// The Brick's host, in JavaScript: brick/host/main.c's `brick:host` module,
// function for function, so render/brick.js and brick/main.js run under Node.
// Used by the gate (tools/test-brick.mjs) and to render frames on a desktop.
//
//   import { createHost } from './brick-host.mjs';
//   const host = createHost({ pad: (n) => 0, files: '/tmp/x/' });
//   host.snapshot()  -> { w, h, rgb: Uint32Array }  the composed canvas, as the C host would show it
//
// Not a second implementation to keep in step by hand forever: where they
// could drift (palette rows, the lamp's grid, text clipping), the gate compares
// what this draws against the rules, and the device is the final word.
//
// To run brick/main.js itself: `node --import ./tools/brick-register.mjs brick/main.js`
// (tools/brick-host-module.mjs is the instance it gets; BRICK_PAD scripts it).

import { readFileSync, writeFileSync, existsSync, mkdirSync, unlinkSync, mkdtempSync, copyFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { encodePNG, cellsOf } from './png.mjs';

const BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
const UI_FIRST = 192, BANDS = 6, LQ = 4, B_NONE = 4, B_DIM = 5;

export function createHost({ pad = () => 0, now = () => performance.now(), log = () => {}, map = (p) => p, data = null } = {}) {
  // Two surfaces, as the host has (plans/large-rooms.md): 0 the screen's
  // canvas, 1 the room. Drawing goes to the target; snapshots are surface 0.
  const S = [{ w: 0, h: 0, px: null }, { w: 0, h: 0, px: null }];
  let tgt = 0, cw = 0, ch = 0, cv = null;
  const aim = (n) => { tgt = n; cw = S[n].w; ch = S[n].h; cv = S[n].px; };
  const base = new Uint32Array(256), pal = [...Array(BANDS)].map(() => new Uint32Array(256));
  const mix = [[0, 0, 0, 0, 256], [0, 0, 0, 0, 256], [0, 0, 0, 0, 256], [0, 0, 0, 0, 0], [0, 0, 0, 0, 256], [0, 0, 0, 0, 56]];
  const spr = [], fonts = [];
  let grid = null, gw = 0, gh = 0, top = 0, calls = 0, opened = false;

  const mixColour = (i) => {
    const c = base[i];
    for (let b = 0; b < BANDS; b++) {
      if (i >= UI_FIRST) { pal[b][i] = c; continue; }
      const [wr, wg, wb, a, k] = mix[b];
      const r = Math.min(255, ((c >>> 16) & 255) + ((wr * a) >> 8));
      const g = Math.min(255, ((c >>> 8) & 255) + ((wg * a) >> 8));
      const l = Math.min(255, (c & 255) + ((wb * a) >> 8));
      pal[b][i] = (((r * k) >> 8) << 16) | (((g * k) >> 8) << 8) | ((l * k) >> 8);
    }
  };
  const inside = (x, y) => x >= 0 && y >= 0 && x < cw && y < ch;

  const host = {
    open() { opened = true; return 'video node, 1024x768 (stand-in), pad scripted'; },
    size() { return { w: 1024, h: 768 }; },
    close() { opened = false; },
    pad() { return pad(calls++); },
    now, sleep() {}, cpu: () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; },
    log: (s) => log(s),
    readText: (p) => readFileSync(map(p), 'utf8'),
    readBytes: (p) => { const b = readFileSync(map(p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); },
    dataDir: () => data,
    loadCells: (p, light, dark, tile) => (existsSync(map(p)) ? cellsOf(readFileSync(map(p)), light, dark, tile) : null),
    readFile: (p) => (existsSync(p) ? readFileSync(p, 'utf8') : null),
    writeFile: (p, s) => { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, s); return true; },
    removeFile: (p) => { try { unlinkSync(p); } catch {} return true; },

    canvas(w, h) {
      S[0] = { w, h, px: new Uint8Array(w * h) }; S[1] = { w, h, px: new Uint8Array(w * h) }; aim(0);
      gw = Math.ceil(w / LQ); gh = Math.ceil(h / LQ); grid = new Uint8Array(gw * gh).fill(B_NONE);
    },
    room(w, h) { if (S[1].w !== w || S[1].h !== h) S[1] = { w, h, px: new Uint8Array(w * h) }; if (tgt === 1) aim(1); },
    target(n) { aim(n === 1 ? 1 : 0); },
    restore(ox = 0, oy = 0, top = 0) {
      const a = S[0], b = S[1];
      for (let y = top; y < a.h; y++) for (let x = 0; x < a.w; x++) {
        const rx = ox + x, ry = oy + y - top;
        a.px[y * a.w + x] = rx >= 0 && ry >= 0 && rx < b.w && ry < b.h ? b.px[ry * b.w + rx] : 0;
      }
    },
    palette(i, c) { if (i < 0 || i > 255) throw new RangeError('palette index'); base[i] = c & 0xffffff; mixColour(i); },
    band(b, w, a, keep) { if (b < 0 || b >= BANDS) throw new RangeError('band'); mix[b] = [(w >> 16) & 255, (w >> 8) & 255, w & 255, a, keep]; for (let i = 0; i < 256; i++) mixColour(i); },
    fill(x, y, w, h, c) {
      for (let yy = Math.max(0, y); yy < Math.min(ch, y + h); yy++) cv.fill(c, yy * cw + Math.max(0, x), yy * cw + Math.max(0, Math.min(cw, x + w)));
    },
    dither(x, y, w, h, c, level) {
      for (let yy = Math.max(0, y); yy < Math.min(ch, y + h); yy++)
        for (let xx = Math.max(0, x); xx < Math.min(cw, x + w); xx++) if (BAYER[yy & 3][xx & 3] < level) cv[yy * cw + xx] = c;
    },
    sprite(id, a) { if (id < 0 || id >= 1024 || a.length < 400) throw new RangeError('sprite'); spr[id] = Uint8Array.from(a.subarray(0, 400)); },
    blit(id, x0, y0, flip, li, dk) { host.blitEx(id, x0, y0, 20, 20, flip, li, dk, 16); },
    blitEx(id, x0, y0, w, h, flip, li, dk, level) {
      const s = spr[id]; if (!s) throw new RangeError(`no sprite ${id}`);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const xx = x0 + x, yy = y0 + y;
        if (!inside(xx, yy) || BAYER[yy & 3][xx & 3] >= level) continue;
        const sx = ((x * 20) / w) | 0, sy = ((y * 20) / h) | 0, v = s[sy * 20 + (flip ? 19 - sx : sx)];
        if (v) cv[yy * cw + xx] = v === 1 ? li : dk;
      }
    },
    font(id, b) {
      const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
      if (String.fromCharCode(b[0], b[1], b[2], b[3]) !== 'PMF1') throw new RangeError('font');
      const w = v.getUint16(6, true), h = v.getUint16(8, true), base_ = v.getUint16(10, true), n = v.getUint16(12, true);
      const cps = []; for (let i = 0; i < n; i++) cps.push(v.getUint32(14 + i * 4, true));
      fonts[id] = { w, h, cps, ink: b.subarray(14 + n * 4) };
      return { w, h, base: base_ };
    },
    text(id, x, y, s, c, max = 1 << 30) {
      const F = fonts[id]; if (!F) throw new RangeError('no such font');
      let cs = [...String(s)];
      const room = Math.floor(max / F.w);
      if (cs.length > room) cs = [...cs.slice(0, Math.max(0, room - 1)), '…'];
      cs.forEach((chr, i) => {
        let g = F.cps.indexOf(chr.codePointAt(0)); if (g < 0) g = F.cps.indexOf(63);
        for (let yy = 0; yy < F.h; yy++) for (let xx = 0; xx < F.w; xx++)
          if (F.ink[g * F.w * F.h + yy * F.w + xx] && inside(x + i * F.w + xx, y + yy)) cv[(y + yy) * cw + x + i * F.w + xx] = c;
      });
      return cs.length * F.w;
    },
    lamp(mode, cx, cy, R, fx, fy, back, chunk, edge, top_) {
      top = top_;
      if (mode !== 1) { grid.fill(mode === 2 ? B_DIM : B_NONE); return; }
      const qx = cx / LQ, qy = (cy - top) / LQ, R2 = Math.max(1, (R / LQ) ** 2), lim = [0.52 ** 2, 0.8 ** 2, 1];
      for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
        const dx = gx + 0.5 - qx, dy = gy + 0.5 - qy, d2 = dx * dx + dy * dy, d = Math.sqrt(d2);
        const cosT = d > 1e-6 ? (dx * fx + dy * fy) / d : 1, sh = back + (1 - back) * (1 + cosT) / 2, t2 = d2 / (R2 * sh * sh);
        let r = ((gx * 73856093) ^ (gy * 19349663) ^ (chunk * 83492791)) >>> 0; r = Math.imul(r ^ (r >>> 13), 1274126177) >>> 0;
        const e = 1 + (((r >>> 16) % 201) / 100 - 1) * edge;
        grid[gy * gw + gx] = t2 <= lim[0] ? 0 : t2 <= lim[1] ? 1 : t2 <= e * e ? 2 : 3;
      }
    },
    show() { aim(0); return { write: 0, push: 0, pixels: cw * ch }; },
    fbinfo: () => 'fb0: stand-in',

    // For gates and desktop renders: the canvas as the host composes it.
    snapshot() {
      aim(0);
      const rgb = new Uint32Array(cw * ch);
      for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
        const i = y * cw + x, b = y >= top ? grid[((y - top) / LQ | 0) * gw + (x / LQ | 0)] : B_NONE;
        rgb[i] = pal[b][cv[i]];
      }
      return { w: cw, h: ch, rgb, indices: cv.slice() };
    },
    png(file, scale = 3) {
      const { w, h, rgb } = host.snapshot();
      writeFileSync(file, encodePNG(w * scale, h * scale, (x, y) => { const c = rgb[((y / scale) | 0) * w + ((x / scale) | 0)]; return [(c >>> 16) & 255, (c >>> 8) & 255, c & 255, 255]; }));
    },
  };
  return host;
}

// An art/ folder as brick/build/stage.mjs ships it: the manifest and each of
// the pack's sheets, unmodified, as <name>.png. Sheets absent here are left out.
export function stageArt(dir = mkdtempSync(join(tmpdir(), 'paramyth-art-'))) {
  const packFile = fileURLToPath(new URL('../assets/packs/onebit.json', import.meta.url));
  const pack = JSON.parse(readFileSync(packFile, 'utf8'));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'onebit.json'), JSON.stringify(pack));
  for (const [name, rel] of Object.entries(pack.sheets)) {
    const src = join(dirname(packFile), decodeURIComponent(rel));
    if (existsSync(src)) copyFileSync(src, join(dir, `${name}.png`));
  }
  return dir + '/';
}
