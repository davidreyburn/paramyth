// The 'brick:host' that brick/main.js gets under Node. Its pad is a script and
// its clock is virtual (one tick a poll), so a minute of play runs in moments.
//
//   BRICK_PAD   comma-separated "ticks:raw" steps; raw is the host's pad word
//               (buttons in bits 0-23, the hat in 24-27). After the script the
//               pad reports a quit (-1), as SIGTERM would on the device.
//   BRICK_ART   a staged art/ folder: onebit.json and <sheet>.png (default: staged from the pack)
//   BRICK_DATA  folder for saves (default a fresh one under the OS temp dir)
//   BRICK_SHOT  if set, a PNG of the last frame shown
import { mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHost, stageArt } from './brick-host.mjs';

const ROOT = new URL('../', import.meta.url).pathname;
const steps = (process.env.BRICK_PAD || '').split(',').filter(Boolean).map((s) => s.split(':').map(Number));
const script = (n) => { for (const [ticks, raw] of steps) { if (n < ticks) return raw; n -= ticks; } return -1; };
let clock = 0;
const art = process.env.BRICK_ART || stageArt();
const host = createHost({
  pad: (n) => { clock += 1000 / 60; return script(n); },
  now: () => clock,
  log: (s) => { if (process.env.BRICK_LOG) console.log(s); },
  data: process.env.BRICK_DATA || mkdtempSync(join(tmpdir(), 'paramyth-brick-')) + '/',
  // The port folder's layout on the device: art/ and fonts/ beside brick/.
  map: (p) => {
    if (existsSync(p)) return p;
    const a = p.match(/\/art\/([^/]+)$/), f = p.match(/\/fonts\/([^/]+)$/);
    return a ? join(art, a[1]) : f ? join(ROOT, 'brick/fonts', f[1]) : p;
  },
});
const close = host.close;
host.close = () => { if (process.env.BRICK_SHOT) host.png(process.env.BRICK_SHOT); close(); };
export const { open, size, pad, now, sleep, cpu, log, readText, readBytes, readFile, writeFile, removeFile, dataDir, loadCells,
  canvas, room, target, restore, palette, band, fill, dither, sprite, blit, blitEx, font, text, lamp, show, fbinfo } = host;
export { close };
