// The Brick spike: proves or kills plans/brick-port.md. Run by the host:
//   paramyth brick/spike.js
//
// 1. bench(): world hash, state hash and replay, to compare with Node's.
// 2. A real room, screen-sized, drawn at exactly 3x with the draft actors and a
//    banded lamp computed per pixel in JS (the expensive path, on purpose).
// 3. The pad drives the Worker. Every change of buttons is logged with its
//    indices, so the control map can be checked against the labels.
// It stops itself after three minutes, on a held Start, or on SIGTERM.

import * as host from 'brick:host';
import { bench, SEED, SYSTEMS } from './bench.js';
import { createState, spawnIn, UNITS } from '../sim/state.js';
import { step, enterRoom } from '../sim/step.js';
import { VERB } from '../sim/frame.js';
import { gridOf } from '../sim/room.js';
import { floorPlan } from '../core/gen.js';
import { foesOf } from '../core/foes.js';
import { TILE, COLS, ROWS, T } from '../core/grid.js';

const say = (s) => host.log(`[${(host.now() / 1000).toFixed(1)}] ${s}`);
const HERE = import.meta.url.replace(/^file:\/\//, '').replace(/[^/]*$/, '');

// --- 1. the engine ------------------------------------------------------------
say('bench: node said world 355d84be, state 9fe6d090, replay true');
for (const [k, v] of Object.entries(bench(host.now))) say(`bench: ${k} ${v}`);

// --- 2. the picture ------------------------------------------------------------
const SCALE = 3, HUD = 16;
const W = COLS * TILE, H = ROWS * TILE + HUD;          // 340 x 256 at 3x is 1020 x 768
const px = new Uint32Array(W * H);
const rgb = (h) => parseInt(h.slice(1), 16);

// Draft actors, from text art. `#` light, `@` dark, `.` clear.
const cells = [];
{
  let cur = [];
  for (const raw of host.readText(HERE + '../assets/sheets/drafts/actors-20.txt').split('\n')) {
    const line = raw.trim();
    if (/^[#@.]{20}$/.test(line)) { cur.push(line); if (cur.length === 20) { cells.push(cur); cur = []; } }
  }
}
const ACTOR = { down: 0, up: 1, right: 2, dog: 3, sentinel: 4 };
const TONE = { worker: [rgb('#e5cba6'), rgb('#2b2521')], dog: [rgb('#c2836b'), rgb('#3a1d14')], sentinel: [rgb('#8a9472'), rgb('#242822')] };

function sprite(i, x0, y0, [light, dark], flip = false) {
  const c = cells[i];
  if (!c) return;
  for (let y = 0; y < 20; y++) {
    const yy = y0 + y;
    if (yy < HUD || yy >= H) continue;
    const row = c[y];
    for (let x = 0; x < 20; x++) {
      const ch = row[flip ? 19 - x : x];
      if (ch === '.') continue;
      const xx = x0 + x;
      if (xx < 0 || xx >= W) continue;
      px[yy * W + xx] = ch === '#' ? light : dark;
    }
  }
}

const TILE_RGB = {
  [T.FLOOR]: rgb('#2b2521'), [T.WALL]: rgb('#4a443f'), [T.RUBBLE]: rgb('#736d6a'),
  [T.SARC]: rgb('#b1afa8'), [T.NICHE]: rgb('#16130f'), [T.STAIR_D]: rgb('#d77000'),
  [T.STAIR_U]: rgb('#e5cba6'), [T.GRASS]: rgb('#3d4a2a'),
};

function fill(x, y, w, h, c) {
  for (let j = y; j < y + h; j++) px.fill(c, j * W + x, j * W + x + w);
}

// The banded lamp, per pixel: four bands by squared distance, a lookup table
// per band. No smooth gradient, by the palette's own rule.
const BANDS = [[0.52, 256], [0.80, 190], [1.00, 120]];   // radius fraction, brightness /256
const OUTSIDE = 40, LAMP = 120;                            // px
const LUT = [...BANDS.map(([, b]) => b), OUTSIDE].map((b) => Uint8Array.from({ length: 256 }, (_, v) => (v * b) >> 8));
function lamp(cx, cy) {
  const r2 = BANDS.map(([f]) => (f * LAMP) ** 2);
  for (let y = HUD; y < H; y++) {
    const dy = (y - cy) ** 2;
    let i = y * W;
    for (let x = 0; x < W; x++, i++) {
      const d = (x - cx) * (x - cx) + dy;
      const lut = d < r2[0] ? LUT[0] : d < r2[1] ? LUT[1] : d < r2[2] ? LUT[2] : LUT[3];
      const c = px[i];
      px[i] = (lut[c >>> 16] << 16) | (lut[(c >>> 8) & 255] << 8) | lut[c & 255];
    }
  }
}

function draw(s) {
  const g = gridOf(s);
  for (let ty = 0; ty < ROWS; ty++)
    for (let tx = 0; tx < COLS; tx++) {
      const t = g[ty * COLS + tx];
      fill(tx * TILE, HUD + ty * TILE, TILE, TILE, TILE_RGB[t] ?? 0xff00ff);
      if (t === T.WALL) fill(tx * TILE, HUD + ty * TILE, TILE, 2, rgb('#736d6a'));
    }
  for (const f of s.foes) {
    const x = Math.round(f.x / UNITS), y = Math.round(f.y / UNITS);
    const k = f.kind === 'sentinel' ? 'sentinel' : 'dog';
    sprite(ACTOR[k], x - 10, HUD + y - 14, TONE[k], s.x < f.x);   // drawn facing right; flipped to face you
  }
  const x = Math.round(s.x / UNITS), y = Math.round(s.y / UNITS);
  const [i, flip] = [[ACTOR.up, false], [ACTOR.right, false], [ACTOR.down, false], [ACTOR.right, true]][s.facing] ?? [0, false];
  sprite(i, x - 10, HUD + y - 14, TONE.worker, flip);
  if (s.floor >= 0) lamp(x, HUD + y);
  fill(0, 0, W, HUD, 0);
  // HUD stand-in: health as pips, so the band is visibly in use.
  for (let k = 0; k < Math.min(20, s.hp); k++) fill(4 + k * 6, 5, 4, 6, rgb('#a5004c'));
}

// --- 3. the pad -----------------------------------------------------------------
// Joystick indices from KNULLI-DEV-NOTES.md §4; the labels are David's map.
const BTN = { B: 4, A: 5, X: 6, Y: 7, L1: 8, R1: 9, L2: 10, R2: 11, SELECT: 12, START: 13 };
const MAP = [
  [BTN.A, VERB.INTERACT], [BTN.B, VERB.DODGE], [BTN.B, VERB.CANCEL], [BTN.X, VERB.ATTACK],
  [BTN.Y, VERB.TOOL], [BTN.R1, VERB.GUARD], [BTN.L1, VERB.SPRINT], [BTN.L2, VERB.DROP],
  [BTN.SELECT, VERB.MAP], [BTN.START, VERB.INVENTORY],
];
const HAT = [[1, VERB.UP], [2, VERB.RIGHT], [4, VERB.DOWN], [8, VERB.LEFT]];
function toFrame(raw) {
  let f = 0;
  for (const [b, v] of MAP) if (raw & (1 << b)) f |= 1 << v;
  const hat = (raw >>> 24) & 15;
  for (const [m, v] of HAT) if (hat & m) f |= 1 << v;
  return f;
}
const named = (raw) => {
  const out = [];
  for (let b = 0; b < 24; b++) if (raw & (1 << b)) out.push(Object.keys(BTN).find((k) => BTN[k] === b) ?? `#${b}`);
  const hat = (raw >>> 24) & 15;
  if (hat) out.push('hat' + ['', 'U', 'R', 'UR', 'D', '', 'DR', '', 'L', 'UL', '', '', 'DL'][hat]);
  return out.join(' ') || 'none';
};

// --- the run ----------------------------------------------------------------------
// Start where there is something to see: the first room on the first floor
// below with a foe in it, else the room with the way up.
const s = createState(SEED);
{
  const plan = floorPlan(SEED, 0, 0);
  const room = plan.cells.find((r) => foesOf(SEED, 0, 0, r).length) ?? plan.stairUp;
  s.site = 0; s.floor = 0; s.room = room;
  const p = spawnIn(SEED, 0, 0, room);
  s.x = p.x; s.y = p.y;
  enterRoom(s);
}

say('open: ' + host.open());
const { w: SW, h: SH } = host.size();
const X0 = (SW - W * SCALE) >> 1, Y0 = (SH - H * SCALE) >> 1;
say(`canvas ${W}x${H} at ${SCALE}x, placed at ${X0},${Y0} on ${SW}x${SH}; room ${COLS}x${ROWS}, floor ${s.floor} room ${s.room}, ${s.foes.length} foes`);

const TICK = 1000 / 60, FRAME = 1000 / 30, LIMIT = 180000, QUIT_HOLD = 1000;
const t0 = host.now();
let last = t0, acc = 0, nextFrame = t0, prevRaw = 0, startHeld = -1, why = 'time limit';
let win = { t: t0, cpu: host.cpu(), ticks: 0, tickMs: 0, tickWorst: 0, frames: 0, drawMs: 0, lampMs: 0, presentMs: 0, frameWorst: 0 };

for (;;) {
  const now = host.now();
  if (now - t0 > LIMIT) break;
  const raw = host.pad();
  if (raw < 0) { why = 'quit signal'; break; }
  if (raw !== prevRaw) { say(`pad: ${named(raw)}  (raw ${(raw >>> 0).toString(16)})`); prevRaw = raw; }
  if (raw & (1 << BTN.START)) { if (startHeld < 0) startHeld = now; else if (now - startHeld > QUIT_HOLD) { why = 'held Start'; break; } }
  else startHeld = -1;

  acc += now - last; last = now;
  let n = 0;
  while (acc >= TICK && n < 5) {
    const a = host.now();
    step(s, toFrame(raw), SYSTEMS);
    const d = host.now() - a;
    win.ticks++; win.tickMs += d; if (d > win.tickWorst) win.tickWorst = d;
    acc -= TICK; n++;
  }
  if (acc > TICK * 5) acc = 0;

  // A fixed cadence with a little slack: scheduling from `now` slipped a tick
  // every few frames and drew at 23 fps instead of 30.
  if (now >= nextFrame - 2) {
    nextFrame = Math.max(nextFrame + FRAME, now - FRAME);
    const a = host.now();
    draw(s);
    const b = host.now();
    host.present(px, W, H, X0, Y0, SCALE);
    const c = host.now();
    win.frames++; win.drawMs += b - a; win.presentMs += c - b; if (c - a > win.frameWorst) win.frameWorst = c - a;
  }

  if (now - win.t >= 5000) {
    const cpu = host.cpu(), wall = now - win.t;
    say(`5s: cpu ${(100 * (cpu - win.cpu) / wall).toFixed(0)}% of a core · ` +
        `tick ${(win.tickMs / win.ticks).toFixed(2)} ms mean ${win.tickWorst.toFixed(1)} worst (${win.ticks}) · ` +
        `frame draw ${(win.drawMs / win.frames).toFixed(1)} + present ${(win.presentMs / win.frames).toFixed(1)} ms, ${win.frameWorst.toFixed(0)} worst, ${(win.frames * 1000 / wall).toFixed(0)} fps · ` +
        `room ${s.floor}:${s.room} hp ${s.hp}`);
    win = { t: now, cpu, ticks: 0, tickMs: 0, tickWorst: 0, frames: 0, drawMs: 0, lampMs: 0, presentMs: 0, frameWorst: 0 };
  }

  const spare = TICK - (host.now() - now);
  if (spare > 1) host.sleep(spare - 0.5);
}

say(`stopping: ${why}, after ${((host.now() - t0) / 1000).toFixed(0)} s`);
host.close();
