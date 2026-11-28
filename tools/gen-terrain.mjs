// The surface's own solids, generated: the earth bank at the world's edge, the
// outcrops a cap can open, the ruins of monuments, and the Company's fence
// (plans/field-terrain.md). Own art, owing nothing to the licensed set.
//
//   node tools/gen-terrain.mjs     -> assets/sheets/terrain-20.txt and terrain-20.png
//
// Each type is a CONNECTED set, laid out as the pack's nine-slice expects: a
// 3x3 block of pieces (a side is open where the neighbour is not the same type)
// and, at columns 3-4 of the first two rows, the four inner corners (enclosed,
// open only at one diagonal). So a cluster draws as one mass and an edge as one
// bank, not as a row of squares. Types stack downward, three rows each.
//
// `#` is the pack's light tone and `@` its dark, so the pack's fixed tones
// colour them; `.` is clear, and the ground under the piece shows through.

import { writeFile, readFile } from 'node:fs/promises';
import { encodePNG } from './png.mjs';

const N = 20, COLS = 5;
const hash = (...v) => { let h = 2166136261; for (const x of v) h = Math.imul(h ^ (x & 0xffff), 16777619); h ^= h >>> 13; return (Math.imul(h, 1274126177) >>> 0) / 4294967296; };

// The pieces of a nine-slice: [ox, oy] with ox 0 = west open, 2 = east open;
// oy 0 = north open, 2 = south open; 1 = closed both ways. Inner corners name
// the one open diagonal.
const PIECES = [];
for (let oy = 0; oy < 3; oy++) for (let ox = 0; ox < 3; ox++) PIECES.push({ col: ox, row: oy, ox, oy });
for (const [k, col, row] of [['nw', 3, 0], ['ne', 4, 0], ['sw', 3, 1], ['se', 4, 1]]) PIECES.push({ col, row, inner: k });

// Which sides are open for a piece (true = grass beyond).
const opens = (p) => p.inner ? { n: false, s: false, w: false, e: false }
  : { w: p.ox === 0, e: p.ox === 2, n: p.oy === 0, s: p.oy === 2 };

// A mass: how far in from each open side the solid begins, how round its
// outer corners are, and how ragged its rim is.
function massMask(p, m, round, ragged, salt) {
  const o = opens(p), out = [];
  for (let y = 0; y < N; y++) {
    const row = [];
    for (let x = 0; x < N; x++) {
      const jx = ragged ? Math.floor(hash(salt, y, 1) * (ragged + 1)) : 0;
      const jy = ragged ? Math.floor(hash(salt, x, 2) * (ragged + 1)) : 0;
      const L = o.w ? m.w + jx : 0, R = o.e ? N - 1 - m.e - jx : N - 1;
      const T = o.n ? m.n + jy : 0, B = o.s ? N - 1 - m.s - jy : N - 1;
      let inside = x >= L && x <= R && y >= T && y <= B;
      // Round the corners where two open sides meet.
      const corner = (cx, cy) => (x - cx) ** 2 + (y - cy) ** 2 > round * round;
      if (inside && o.w && o.n && x < L + round && y < T + round && corner(L + round, T + round)) inside = false;
      if (inside && o.e && o.n && x > R - round && y < T + round && corner(R - round, T + round)) inside = false;
      if (inside && o.w && o.s && x < L + round && y > B - round && corner(L + round, B - round)) inside = false;
      if (inside && o.e && o.s && x > R - round && y > B - round && corner(R - round, B - round)) inside = false;
      // An inner corner: the mass everywhere but a notch at the open diagonal.
      if (p.inner) {
        const cx = p.inner.includes('w') ? 0 : N - 1, cy = p.inner.includes('n') ? 0 : N - 1;
        const r = Math.max(m.w, m.e, m.n, m.s) + round;
        if ((x - cx) ** 2 + (y - cy) ** 2 < r * r) inside = false;
      }
      row.push(inside);
    }
    out.push(row);
  }
  return out;
}

// Distance (in pixels, up to 9) from a solid pixel to the nearest clear one
// in a given direction: tells a face from a crown.
const reach = (mask, x, y, dx, dy) => {
  for (let k = 1; k < 10; k++) {
    const xx = x + dx * k, yy = y + dy * k;
    if (xx < 0 || yy < 0 || xx >= N || yy >= N) return 99;
    if (!mask[yy][xx]) return k;
  }
  return 99;
};
const edgeOf = (mask, x, y) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => reach(mask, x, y, dx, dy) === 1);

// --- the four types -----------------------------------------------------------------

// The earth bank: a turf crown (light, a few dark tufts) and an earth face
// (dark, a few light stones) toward the walkable side. The world ends at the
// foot of a barrow.
function bank(p) {
  const mask = massMask(p, { n: 3, s: 6, w: 5, e: 5 }, 4, 1, 0xba7c);
  return mask.map((row, y) => row.map((on, x) => {
    if (!on) return '.';
    if (edgeOf(mask, x, y)) return '@';
    const below = reach(mask, x, y, 0, 1), side = Math.min(reach(mask, x, y, 1, 0), reach(mask, x, y, -1, 0));
    if (below <= 4 || side <= 3) return hash(0xba7d, x, y, p.col, p.row) < 0.1 ? '#' : '@';   // the face
    return hash(0xba7e, x, y) < 0.12 ? '@' : '#';                                            // the crown
  }).join(''));
}

// The outcrop: weathered rock, a ragged rim, a shadowed foot, sparse cracks so a
// cap reads as able to open it.
function outcrop(p) {
  const mask = massMask(p, { n: 3, s: 4, w: 3, e: 3 }, 5, 1, 0x0c7a);
  const crack = (x, y) => {
    // Short diagonal cracks seeded per piece, a few pixels each.
    for (let c = 0; c < 2; c++) {
      const sx = 4 + Math.floor(hash(0xc0, c, p.col, p.row) * 12), sy = 4 + Math.floor(hash(0xc1, c, p.col, p.row) * 10);
      const len = 3 + Math.floor(hash(0xc2, c, p.col, p.row) * 3), dir = hash(0xc3, c, p.col, p.row) < 0.5 ? 1 : -1;
      for (let k = 0; k < len; k++) if (x === sx + k * dir && (y === sy + k || y === sy + k + 1)) return true;
    }
    return false;
  };
  return mask.map((row, y) => row.map((on, x) => {
    if (!on) return '.';
    if (edgeOf(mask, x, y)) return '@';
    if (reach(mask, x, y, 0, 1) <= 3) return '@';          // the foot, in shadow
    if (crack(x, y)) return '@';
    return '#';
  }).join(''));
}

// The ruin: dressed stone in courses, the corners worn round, the foot in shadow.
function ruin(p) {
  const mask = massMask(p, { n: 2, s: 3, w: 2, e: 2 }, 2, 0, 0x7a11);
  return mask.map((row, y) => row.map((on, x) => {
    if (!on) return '.';
    if (edgeOf(mask, x, y)) return '@';
    if (reach(mask, x, y, 0, 1) <= 2) return '@';
    const course = Math.floor(y / 5);
    if (y % 5 === 4) return '@';                            // mortar between courses
    if ((x + (course % 2 ? 4 : 0)) % 8 === 0) return '@';   // joints, staggered
    return '#';
  }).join(''));
}

// The fence: a post in every tile and rails toward whichever neighbours are
// fence. A piece only says which sides are OPEN; a closed side has fence
// beyond it, so the rails run toward the closed sides.
function fence(p) {
  const o = opens(p), g = [...Array(N)].map(() => Array(N).fill('.'));
  const put = (x, y, ch) => { if (x >= 0 && y >= 0 && x < N && y < N) g[y][x] = ch; };
  const timber = (x0, y0, x1, y1) => {            // a light bar with a dark outline
    for (let y = y0 - 1; y <= y1 + 1; y++) for (let x = x0 - 1; x <= x1 + 1; x++) if (g[y]?.[x] === '.') put(x, y, '@');
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) put(x, y, '#');
  };
  const horiz = p.inner || !o.w || !o.e, vert = p.inner || !o.n || !o.s;
  if (horiz) {
    const x0 = o.w ? 9 : 0, x1 = o.e ? 10 : N - 1;
    timber(x0, 6, x1, 6); timber(x0, 12, x1, 12);
  }
  if (vert) {
    const y0 = o.n ? 9 : 0, y1 = o.s ? 10 : N - 1;
    timber(6, y0, 6, y1); timber(13, y0, 13, y1);
  }
  timber(8, 3, 11, 16);                              // the post
  for (let y = 4; y < 16; y += 4) put(9, y, '@');    // its grain
  return g.map((r) => r.join(''));
}

// The track: worn dirt, a few pebbles, its edges fraying into the grass.
function track(p) {
  const mask = massMask(p, { n: 1, s: 1, w: 1, e: 1 }, 2, 1, 0x7a0c);
  return mask.map((row, y) => row.map((on, x) => {
    if (!on) return '.';
    if (edgeOf(mask, x, y)) return hash(0x7a0d, x, y, p.col, p.row) < 0.5 ? '#' : '.';
    return hash(0x7a0e, x, y) < 0.07 ? '@' : '#';
  }).join(''));
}

// A roof from above: shingle courses with staggered joints; the eaves, where
// the roof ends over open ground, in shadow.
function roof(p) {
  const mask = massMask(p, { n: 1, s: 0, w: 1, e: 1 }, 1, 0, 0x7a0f);
  return mask.map((row, y) => row.map((on, x) => {
    if (!on) return '.';
    if (edgeOf(mask, x, y)) return '@';
    if (y % 4 === 3) return '@';
    if ((x + (Math.floor(y / 4) % 2 ? 3 : 0)) % 6 === 0) return '@';
    return '#';
  }).join(''));
}

// The front wall under the eaves: shadow at the top, whitewashed planks, a
// stone footing. Its ends are outlined where the wall stops.
function facade(p, door = false) {
  const o = opens(p);
  return [...Array(N)].map((_, y) => [...Array(N)].map((_, x) => {
    if (!door && ((o.w && x === 0) || (o.e && x === N - 1))) return '@';   // a door sits inside the wall
    if (y < 3 || y >= N - 3) return '@';
    if (door && x >= 6 && x <= 13) {
      if (x === 6 || x === 13 || y === 3) return '#';
      return (x === 9 || x === 10) ? '#' : (y === 11 && x === 11) ? '#' : '@';
    }
    return x % 5 === 2 ? '@' : '#';
  }).join(''));
}

// A copse: leaf clumps with dark hollows between, ragged at the rim, the foot
// in shadow.
function copse(p) {
  const mask = massMask(p, { n: 2, s: 3, w: 2, e: 2 }, 5, 2, 0xc095);
  return mask.map((row, y) => row.map((on, x) => {
    if (!on) return '.';
    if (edgeOf(mask, x, y)) return '@';
    if (reach(mask, x, y, 0, 1) <= 2) return '@';
    const cx = (x + 3 * (Math.floor(y / 5) % 2)) % 6, cy = y % 5;
    return (cx === 0 || cy === 0) && hash(0xc096, x, y) < 0.7 ? '@' : '#';
  }).join(''));
}

// Rot: rotten ground, mottled, fraying into the grass at its edges, dark pocks
// in it. Walked on, and it hurts.
function rot(p) {
  const mask = massMask(p, { n: 2, s: 2, w: 2, e: 2 }, 4, 2, 0x2071);
  return mask.map((row, y) => row.map((on, x) => {
    if (!on) return '.';
    if (edgeOf(mask, x, y)) return hash(0x2072, x, y, p.col, p.row) < 0.6 ? '@' : '.';
    // Mostly dark, veined with the bright rot: diseased ground, not paint.
    const m = hash(0x2073, x >> 1, y >> 1, p.col);
    return m < 0.7 ? '@' : '#';
  }).join(''));
}

// Deep rot: too thick to cross. A dark heaving mass with a few bright lesions.
function deeprot(p) {
  const mask = massMask(p, { n: 1, s: 1, w: 1, e: 1 }, 3, 1, 0x2074);
  return mask.map((row, y) => row.map((on, x) => {
    if (!on) return '.';
    return hash(0x2075, x, y, p.col, p.row) < 0.09 ? '#' : '@';
  }).join(''));
}

const TYPES = [
  ['bank', 'the earth bank: the world ends at the foot of a barrow', bank],
  ['outcrop', 'the outcrop: rock a cap can open', outcrop],
  ['ruin', 'the ruin: a monument\u2019s dressed stone', ruin],
  ['fence', 'the fence: the Company\u2019s palisade round the camp', fence],
  ['track', 'the track: a worn path from the camp to the mouths', track],
  ['roof', 'a roof: a building that is whole and shut', roof],
  ['facade', 'its front wall', (p) => facade(p)],
  ['door', 'its door, which does not open', (p) => facade(p, true)],
  ['copse', 'a copse: trees as one mass', copse],
  ['rot', 'rot: rotten ground, walked on, and it hurts', rot],
  ['deeprot', 'deep rot: the world\u2019s edge, too thick to cross', deeprot],
];

// Lay out: each type a block of COLS x 3 cells, types stacked.
const ROWS = TYPES.length * 3, sheet = [...Array(ROWS * N)].map(() => Array(COLS * N).fill('.'));
let text = `# The surface's solids, GENERATED by tools/gen-terrain.mjs: edit that, not this.\n# ${COLS} cells a row; each type is a 3x3 nine-slice and its four inner corners\n# (columns 3-4 of its first two rows). \`#\` light, \`@\` dark, \`.\` clear.\n`;
TYPES.forEach(([name, what, draw], ti) => {
  for (const p of PIECES) {
    const cell = draw(p);
    if (cell.length !== N || cell.some((r) => r.length !== N)) throw new Error(`${name} piece is not ${N}x${N}`);
    const label = p.inner ? `inner ${p.inner}` : `${['w', '', 'e'][p.ox]}${['n', '', 's'][p.oy]}`.replace(/^$/, 'centre') + ' open';
    text += `\n# ${name} [${p.col},${ti * 3 + p.row}]: ${label}${p.col === 0 && p.row === 0 ? ` — ${what}` : ''}\n${cell.join('\n')}\n`;
    cell.forEach((r, y) => [...r].forEach((ch, x) => { sheet[(ti * 3 + p.row) * N + y][p.col * N + x] = ch; }));
  }
});

const pack = JSON.parse(await readFile(new URL('../assets/packs/onebit.json', import.meta.url), 'utf8'));
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const L = [...hex(pack.twoTone.light), 255], D = [...hex(pack.twoTone.dark), 255];
const png = encodePNG(COLS * N, ROWS * N, (x, y) => { const ch = sheet[y][x]; return ch === '#' ? L : ch === '@' ? D : [0, 0, 0, 0]; });
await writeFile(new URL('../assets/sheets/terrain-20.txt', import.meta.url), text);
await writeFile(new URL('../assets/sheets/terrain-20.png', import.meta.url), png);
console.log(`terrain-20: ${TYPES.length} types, ${PIECES.length} pieces each, ${COLS * N}x${ROWS * N}`);
