// Spike 2: drawing in C, and which way to put a frame on the panel.
//
// JS decides what to draw (fills, sprite blits, the lamp's centre); the host
// draws into an 8-bit indexed canvas and applies the lamp while scaling 3x.
//
// Phases, each logged as CPU %, ms per frame and frames per second:
//   1  SDL window surface + SDL_UpdateWindowSurface, 30 fps   (the Worker walks by himself)
//   2  straight into /dev/fb0, 30 fps                          (the Worker walks by himself)
//   3  straight into /dev/fb0, 20 fps                          (the Worker walks by himself)
//   4  /dev/fb0 at 30 fps, and the pad is yours, for a minute
// The HUD shows the phase as that many white blocks at the right.
// It stops itself at the end, on a held Start, or on SIGTERM.

import * as host from 'brick:host';
import { SEED, SYSTEMS } from './bench.js';
import { createState, spawnIn, UNITS } from '../sim/state.js';
import { step, enterRoom } from '../sim/step.js';
import { VERB } from '../sim/frame.js';
import { gridOf } from '../sim/room.js';
import { floorPlan } from '../core/gen.js';
import { foesOf } from '../core/foes.js';
import { TILE, COLS, ROWS, T } from '../core/grid.js';

const say = (s) => host.log(`[${(host.now() / 1000).toFixed(1)}] ${s}`);
const HERE = import.meta.url.replace(/^file:\/\//, '').replace(/[^/]*$/, '');
const rgb = (h) => parseInt(h.slice(1), 16);

// --- palette: colour numbers, set once -------------------------------------------
const C = {
  black: 0,
  [T.FLOOR]: 1, [T.WALL]: 2, [T.RUBBLE]: 3, [T.SARC]: 4, [T.NICHE]: 5, [T.STAIR_D]: 6, [T.STAIR_U]: 7, [T.GRASS]: 8,
  wallTop: 9, workerL: 16, workerD: 17, dogL: 18, dogD: 19, senL: 20, senD: 21, pip: 30, white: 31,
};
const COLOURS = {
  [C[T.FLOOR]]: '#2b2521', [C[T.WALL]]: '#4a443f', [C[T.RUBBLE]]: '#736d6a', [C[T.SARC]]: '#b1afa8',
  [C[T.NICHE]]: '#16130f', [C[T.STAIR_D]]: '#d77000', [C[T.STAIR_U]]: '#e5cba6', [C[T.GRASS]]: '#3d4a2a',
  [C.wallTop]: '#736d6a', [C.workerL]: '#e5cba6', [C.workerD]: '#2b2521', [C.dogL]: '#c2836b', [C.dogD]: '#3a1d14',
  [C.senL]: '#8a9472', [C.senD]: '#242822', [C.pip]: '#a5004c', [C.white]: '#e5cba6',
};

// --- sprites: text art to 0/1/2, uploaded once -------------------------------------
const ACTOR = { down: 0, up: 1, right: 2, dog: 3, sentinel: 4 };
{
  let cur = [], id = 0;
  for (const raw of host.readText(HERE + '../assets/sheets/drafts/actors-20.txt').split('\n')) {
    const line = raw.trim();
    if (!/^[#@.]{20}$/.test(line)) continue;
    cur.push(line);
    if (cur.length === 20) {
      host.sprite(id++, Uint8Array.from(cur.join(''), (ch) => (ch === '#' ? 1 : ch === '@' ? 2 : 0)));
      cur = [];
    }
  }
}

// --- the picture -----------------------------------------------------------------
const SCALE = 3, HUD = 16;
const W = COLS * TILE, H = ROWS * TILE + HUD;
host.canvas(W, H);
for (const [i, h] of Object.entries(COLOURS)) host.palette(+i, rgb(h));
host.palette(0, 0);

function draw(s, phase) {
  const g = gridOf(s);
  for (let ty = 0; ty < ROWS; ty++)
    for (let tx = 0; tx < COLS; tx++) {
      const t = g[ty * COLS + tx];
      host.fill(tx * TILE, HUD + ty * TILE, TILE, TILE, C[t] ?? C.white);
      if (t === T.WALL) host.fill(tx * TILE, HUD + ty * TILE, TILE, 2, C.wallTop);
    }
  for (const f of s.foes) {
    const x = Math.round(f.x / UNITS), y = Math.round(f.y / UNITS);
    const sen = f.kind === 'sentinel';
    host.blit(sen ? ACTOR.sentinel : ACTOR.dog, x - 10, HUD + y - 14, s.x < f.x ? 1 : 0, sen ? C.senL : C.dogL, sen ? C.senD : C.dogD);
  }
  const x = Math.round(s.x / UNITS), y = Math.round(s.y / UNITS);
  const [i, flip] = [[ACTOR.up, 0], [ACTOR.right, 0], [ACTOR.down, 0], [ACTOR.right, 1]][s.facing] ?? [0, 0];
  host.blit(i, x - 10, HUD + y - 14, flip, C.workerL, C.workerD);
  host.fill(0, 0, W, HUD, C.black);
  for (let k = 0; k < Math.min(20, s.hp); k++) host.fill(4 + k * 6, 5, 4, 6, C.pip);
  for (let k = 0; k < phase; k++) host.fill(W - 10 - k * 8, 5, 6, 6, C.white);
  host.lamp(s.floor >= 0 ? 1 : 0, x, HUD + y, 120, HUD);
}

// --- the pad ------------------------------------------------------------------------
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
// While the Worker walks by himself: right and left by turns, a second each.
const auto = (tick) => 1 << (Math.floor(tick / 60) % 2 ? VERB.LEFT : VERB.RIGHT);

// --- the run ------------------------------------------------------------------------
const s = createState(SEED);
{
  const plan = floorPlan(SEED, 0, 0);
  const room = plan.cells.find((r) => foesOf(SEED, 0, 0, r).length) ?? plan.stairUp;
  s.site = 0; s.floor = 0; s.room = room;
  const p = spawnIn(SEED, 0, 0, room);
  s.x = p.x; s.y = p.y;
  enterRoom(s);
  s.hp = Math.max(s.hp, 12);
}

say('open: ' + host.open());
say(host.fbinfo());
const { w: SW, h: SH } = host.size();
const X0 = (SW - W * SCALE) >> 1, Y0 = (SH - H * SCALE) >> 1;
say(`canvas ${W}x${H} indexed at ${SCALE}x, placed at ${X0},${Y0}`);

const PHASES = [
  { n: 1, mode: 0, fps: 30, ms: 12000, auto: true, what: 'SDL surface, 30 fps' },
  { n: 2, mode: 1, fps: 30, ms: 12000, auto: true, what: 'fb0 direct, 30 fps' },
  { n: 3, mode: 1, fps: 20, ms: 12000, auto: true, what: 'fb0 direct, 20 fps' },
  { n: 4, mode: 1, fps: 30, ms: 60000, auto: false, what: 'fb0 direct, 30 fps, your pad' },
];
const TICK = 1000 / 60, QUIT_HOLD = 1000;
let prevRaw = 0, startHeld = -1, why = 'done', stop = false;

for (const P of PHASES) {
  if (stop) break;
  say(`phase ${P.n}: ${P.what}`);
  const FRAME = 1000 / P.fps, t0 = host.now(), cpu0 = host.cpu();
  let last = t0, acc = 0, nextFrame = t0;
  const m = { ticks: 0, tick: 0, tickWorst: 0, frames: 0, js: 0, write: 0, push: 0, worst: 0 };
  while (host.now() - t0 < P.ms) {
    const now = host.now();
    const raw = host.pad();
    if (raw < 0) { why = 'quit signal'; stop = true; break; }
    if (raw !== prevRaw) { say(`pad: ${named(raw)}`); prevRaw = raw; }
    if (raw & (1 << BTN.START)) { if (startHeld < 0) startHeld = now; else if (now - startHeld > QUIT_HOLD) { why = 'held Start'; stop = true; break; } }
    else startHeld = -1;

    acc += now - last; last = now;
    let n = 0;
    while (acc >= TICK && n < 5) {
      const a = host.now();
      step(s, P.auto ? auto(s.tick) : toFrame(raw), SYSTEMS);
      const d = host.now() - a;
      m.ticks++; m.tick += d; if (d > m.tickWorst) m.tickWorst = d;
      acc -= TICK; n++;
    }
    if (acc > TICK * 5) acc = 0;
    if (P.auto) s.hp = Math.max(s.hp, 12);              // the scripted walk is a measurement, not a fight

    if (now >= nextFrame - 2) {
      nextFrame = Math.max(nextFrame + FRAME, now - FRAME);
      const a = host.now();
      draw(s, P.n);
      const b = host.now();
      const r = host.show(P.mode, X0, Y0, SCALE);
      const total = host.now() - a;
      m.frames++; m.js += b - a; m.write += r.write; m.push += r.push; if (total > m.worst) m.worst = total;
    }
    const spare = TICK - (host.now() - now);
    if (spare > 1) host.sleep(spare - 0.5);
  }
  const wall = host.now() - t0, f = m.frames || 1;
  say(`phase ${P.n} result: cpu ${(100 * (host.cpu() - cpu0) / wall).toFixed(1)}% of a core over ${(wall / 1000).toFixed(0)} s · ` +
      `frame: js ${(m.js / f).toFixed(2)} + write ${(m.write / f).toFixed(2)} + push ${(m.push / f).toFixed(2)} ms, ${m.worst.toFixed(1)} worst, ` +
      `${(m.frames * 1000 / wall).toFixed(1)} fps · tick ${(m.tick / (m.ticks || 1)).toFixed(2)} ms, ${m.tickWorst.toFixed(1)} worst, ${m.ticks} ticks`);
}

say(`stopping: ${why}`);
host.close();
