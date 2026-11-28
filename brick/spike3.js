// Spike 3: the real renderer (render/brick.js) with the tileset, and writing
// only the pixels that changed.
//
//   1  every pixel, 30 fps, the Worker walking by himself
//   2  changed pixels only, 30 fps, walking by himself
//   3  changed pixels only, 30 fps, standing still
//   4  changed pixels only, 30 fps, the pad is yours for a minute
// The HUD shows the phase as that many white blocks at the right.

import * as host from 'brick:host';
import { SEED, SYSTEMS } from './bench.js';
import { createState, spawnIn } from '../sim/state.js';
import { step, enterRoom } from '../sim/step.js';
import { VERB, VERB_NAMES } from '../sim/frame.js';
import { floorPlan } from '../core/gen.js';
import { foesOf } from '../core/foes.js';
import { createBrickRenderer, readCells, readActors, W, H } from '../render/brick.js';

const say = (s) => host.log(`[${(host.now() / 1000).toFixed(1)}] ${s}`);
const HERE = import.meta.url.replace(/^file:\/\//, '').replace(/[^/]*$/, '');

// --- art ---------------------------------------------------------------------------
let pack = null;
const cells = {};
try {
  pack = JSON.parse(host.readText(HERE + '../art/onebit.json'));
  for (const name of Object.keys(pack.sheets)) {
    try { cells[name] = readCells(host.readBytes(HERE + `../art/${name}.cells`)); }
    catch (e) { say(`art: no ${name} (${e.message})`); }
  }
} catch (e) { say(`art: no pack (${e.message}); flat colour`); }
const actors = readActors(host.readText(HERE + '../assets/sheets/drafts/actors-20.txt'));
const r = createBrickRenderer(host, { pack, cells, actors });
say(`art: ${Object.keys(cells).join(', ') || 'none'}; ${actors.length} draft actors`);

// --- the pad -------------------------------------------------------------------------
const BTN = { B: 4, A: 5, X: 6, Y: 7, L1: 8, R1: 9, L2: 10, R2: 11, SELECT: 12, START: 13 };
const MAP = [
  [BTN.A, VERB.INTERACT], [BTN.B, VERB.DODGE], [BTN.B, VERB.CANCEL], [BTN.X, VERB.ATTACK],
  [BTN.Y, VERB.TOOL], [BTN.R1, VERB.GUARD], [BTN.L1, VERB.SPRINT], [BTN.L2, VERB.DROP],
  [BTN.SELECT, VERB.MAP], [BTN.START, VERB.INVENTORY],
];
const HAT = [[1, VERB.UP], [2, VERB.RIGHT], [4, VERB.DOWN], [8, VERB.LEFT]];
const toFrame = (raw) => {
  let f = 0;
  for (const [b, v] of MAP) if (raw & (1 << b)) f |= 1 << v;
  for (const [m, v] of HAT) if ((raw >>> 24) & m) f |= 1 << v;
  return f;
};
const named = (raw) => {
  const out = [];
  for (let b = 0; b < 24; b++) if (raw & (1 << b)) out.push(Object.keys(BTN).find((k) => BTN[k] === b) ?? `#${b}`);
  const hat = (raw >>> 24) & 15;
  if (hat) out.push('hat' + ['', 'U', 'R', 'UR', 'D', '', 'DR', '', 'L', 'UL', '', '', 'DL'][hat]);
  return out.join(' ') || 'none';
};
const verbs = (f) => VERB_NAMES.filter((n) => f & (1 << VERB[n])).join(' ') || '-';
const walk = (tick) => 1 << (Math.floor(tick / 60) % 2 ? VERB.LEFT : VERB.RIGHT);

// --- the run ------------------------------------------------------------------------
const s = createState(SEED);
{
  const plan = floorPlan(SEED, 0, 0);
  const room = plan.cells.find((rm) => foesOf(SEED, 0, 0, rm).length) ?? plan.stairUp;
  s.site = 0; s.floor = 0; s.room = room;
  const p = spawnIn(SEED, 0, 0, room);
  s.x = p.x; s.y = p.y;
  enterRoom(s);
}

say('open: ' + host.open());
const { w: SW, h: SH } = host.size();
const X0 = (SW - W * 3) >> 1, Y0 = (SH - H * 3) >> 1;

const PHASES = [
  { n: 1, mode: 1, ms: 12000, input: 'walk', what: 'every pixel, walking' },
  { n: 2, mode: 2, ms: 12000, input: 'walk', what: 'changed pixels, walking' },
  { n: 3, mode: 2, ms: 12000, input: 'still', what: 'changed pixels, standing' },
  { n: 4, mode: 2, ms: 15000, input: 'pad', what: 'changed pixels, your pad' },
];
const TICK = 1000 / 60, FRAME = 1000 / 30;
let prevRaw = 0, startHeld = -1, why = 'done', stop = false;

for (const P of PHASES) {
  if (stop) break;
  say(`phase ${P.n}: ${P.what}`);
  const t0 = host.now(), cpu0 = host.cpu();
  let last = t0, acc = 0, nextFrame = t0;
  const m = { ticks: 0, tick: 0, frames: 0, js: 0, write: 0, px: 0, worst: 0 };
  while (host.now() - t0 < P.ms) {
    const now = host.now();
    const raw = host.pad();
    if (raw < 0) { why = 'quit signal'; stop = true; break; }
    if (raw !== prevRaw) { say(`pad: ${named(raw)} -> ${verbs(toFrame(raw))}`); prevRaw = raw; }
    if (raw & (1 << BTN.START)) { if (startHeld < 0) startHeld = now; else if (now - startHeld > 1000) { why = 'held Start'; stop = true; break; } }
    else startHeld = -1;

    acc += now - last; last = now;
    let n = 0;
    while (acc >= TICK && n < 5) {
      const f = P.input === 'walk' ? walk(s.tick) : P.input === 'pad' ? toFrame(raw) : 0;
      const a = host.now();
      step(s, f, SYSTEMS);
      m.ticks++; m.tick += host.now() - a;
      acc -= TICK; n++;
    }
    if (acc > TICK * 5) acc = 0;
    if (P.input !== 'pad') { s.hp = Math.max(s.hp, 12); for (const f of s.foes) f.mode = 'asleep'; }

    if (now >= nextFrame - 2) {
      nextFrame = Math.max(nextFrame + FRAME, now - FRAME);
      const a = host.now();
      r.draw(s, (fill) => {
        for (let k = 0; k < Math.min(20, s.hp); k++) fill(4 + k * 6, 5, 4, 6, '#a5004c');
        for (let k = 0; k < P.n; k++) fill(W - 10 - k * 8, 5, 6, 6, '#e5cba6');
      });
      const b = host.now();
      const res = host.show(P.mode, X0, Y0, 3);
      const total = host.now() - a;
      m.frames++; m.js += b - a; m.write += res.write; m.px += res.pixels; if (total > m.worst) m.worst = total;
    }
    const spare = TICK - (host.now() - now);
    if (spare > 1) host.sleep(spare - 0.5);
  }
  const wall = host.now() - t0, f = m.frames || 1;
  say(`phase ${P.n} result: cpu ${(100 * (host.cpu() - cpu0) / wall).toFixed(1)}% of a core · ` +
      `frame: js ${(m.js / f).toFixed(2)} + write ${(m.write / f).toFixed(2)} ms, ${m.worst.toFixed(1)} worst, ` +
      `${Math.round(m.px / f)} of ${W * H} pixels written, ${(m.frames * 1000 / wall).toFixed(1)} fps · ` +
      `tick ${(m.tick / (m.ticks || 1)).toFixed(2)} ms · ${r.colours()} colours, ${r.cells()} cells`);
}
say(`stopping: ${why}`);
host.close();
