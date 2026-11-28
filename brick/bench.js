// The engine-independent half of the spike: the same numbers from Node and
// from QuickJS on the Brick, so they can be compared line for line.
//
//   node brick/bench.js            prints the reference from Node
//   (on the Brick, spike.js calls bench() and logs the same lines)
//
// worldHash: every room of the first sites, folded. Purity across engines —
//   if QuickJS's Math differs from V8's in a way the generator feels, this differs.
// stateHash: a fixed pseudo-random frame log stepped from the seed, with combat.
//   Replay across engines: the frame log is the bug report, so it must replay anywhere.

import { createState, hashState } from '../sim/state.js';
import { step } from '../sim/step.js';
import combat from '../systems/combat/index.js';
import { floorPlan, floorCount, roomTiles } from '../core/gen.js';

export const SEED = 0x1594;
export const SYSTEMS = [combat];

const fnv = (h, b) => Math.imul(h ^ b, 16777619) >>> 0;

export function worldHash(sites = 12) {
  let h = 2166136261, rooms = 0;
  for (let site = 0; site < sites; site++)
    for (let f = -1; f < floorCount(SEED, site); f++)
      for (const room of floorPlan(SEED, site, f).cells) {
        const g = roomTiles(SEED, site, f, room).grid;
        for (let i = 0; i < g.length; i++) h = fnv(h, g[i]);
        rooms++;
      }
  return { hash: h.toString(16), rooms };
}

export function frameLog(n) {
  const log = new Int32Array(n);
  for (let i = 0; i < n; i++) log[i] = (Math.imul(i, 2654435761) >>> 0) & 0x7ff;
  return log;
}

// `now` is a millisecond clock: performance.now in Node, host.now on the Brick.
export function bench(now, ticks = 3600) {
  const log = frameLog(ticks);
  const t0 = now();
  const w = worldHash();
  const t1 = now();
  const s = createState(SEED);
  let worst = 0;
  for (let i = 0; i < log.length; i++) {
    const a = now();
    step(s, log[i], SYSTEMS);
    const d = now() - a;
    if (d > worst) worst = d;
  }
  const t2 = now();
  const again = createState(SEED);
  for (let i = 0; i < log.length; i++) step(again, log[i], SYSTEMS);
  return {
    world: `${w.hash} over ${w.rooms} rooms in ${(t1 - t0).toFixed(0)} ms`,
    state: hashState(s).toString(16),
    replay: hashState(again) === hashState(s),
    tick: `${((t2 - t1) / ticks).toFixed(3)} ms mean, ${worst.toFixed(2)} ms worst, over ${ticks} ticks`,
  };
}

// Run directly under Node: print the reference.
if (typeof process !== 'undefined' && process.argv?.[1]?.endsWith('bench.js')) {
  const r = bench(() => performance.now());
  for (const [k, v] of Object.entries(r)) console.log(`${k.padEnd(7)}${v}`);
}
