// L1: the Company Camp — the first AUTHORED place.
//
// `design/world-shape.md` calls for hand-placed anchors with generated tissue
// between them. This is the first anchor: a fixed layout that never varies by
// seed. It is room 0 of the Field — the surface floor above every mausoleum —
// and it opens onto the Field along its east and south sides. The mausoleum
// mouth is NOT here: nobody sleeps next to that (DJ, 2026-09-25). It stands
// in a field room at least two rooms away; core/gen.js places it.
//
// Grid symbols: # stone wall · . the floor inside · t the trodden yard · g grass · , rubble
//               Q quartermaster · S stash · A appraiser

import { COLS, ROWS, T, solidTile, sized, hollow } from './grid.js';

// The Company's house: the first room larger than a screen (plans/large-rooms.md,
// David 2026-11-28: "make the main room of the company camp the first place it
// happens. one room thats double or triple height with a couple of closed
// doors"). Three screens tall, 17 x 36. A great hall runs the length of it
// between pillars, door at each end; off it the quartermaster's store and the
// strongroom (north), the appraiser's office, and two doors that stay shut.
// Trodden yards north and south, where the tracks arrive. The mass between the
// rooms is hollowed to void, so the walls are one tile thick.
const MAP = [
  'ttttttttttttttttt',
  'ttttttttttttttttt',
  '#######...#######',
  '#....#.....#....#',
  '#....#.....#....#',
  '#.Q..#.....#..S.#',
  '#...............#',
  '#...............#',
  '#....#.....#....#',
  '######.....######',
  '#....#.....######',
  '#....#.....######',
  '#.A........D#####',
  '#..........######',
  '#....#.....######',
  '#....#.....######',
  '######.....######',
  '######.....######',
  '######.....######',
  '######.#.#.######',
  '######.....######',
  '######.....######',
  '######.....######',
  '######.#.#.######',
  '#####D.....######',
  '######.....######',
  '######.....######',
  '######.#.#.######',
  '######.....######',
  '######.....######',
  '######.....######',
  '######.....######',
  '######.....######',
  '#######...#######',
  'ttttttttttttttttt',
  'ttttttttttttttttt',
];
export const CAMP_W = 17, CAMP_H = 36;

export const STATION = { QUARTERMASTER: 'quartermaster', STASH: 'stash', APPRAISER: 'appraiser' };

const CHAR = {
  '#': T.WALL, '.': T.FLOOR, ',': T.RUBBLE, 'g': T.GRASS, 't': T.TRACK, 'D': T.DOOR,
  'Q': T.FLOOR, 'S': T.FLOOR, 'A': T.FLOOR,
};
const STATION_CHAR = { Q: STATION.QUARTERMASTER, S: STATION.STASH, A: STATION.APPRAISER };

// The camp is the same every time, so build it once.
let built = null;

export function campRoom() {
  if (built) return built;
  const W = CAMP_W, H = CAMP_H;

  if (MAP.length !== H) throw new Error(`camp is ${MAP.length} rows, its span is ${H}`);
  for (const [i, row] of MAP.entries())
    if (row.length !== W) throw new Error(`camp row ${i} is ${row.length} wide, the room is ${W}`);

  const raw = new Uint8Array(W * H);
  const stations = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const c = MAP[y][x];
      const t = CHAR[c];
      if (t === undefined) throw new Error(`camp has an unknown symbol '${c}' at ${x},${y}`);
      raw[y * W + x] = t;
      if (STATION_CHAR[c]) stations.push({ tile: y * W + x, kind: STATION_CHAR[c] });
    }
  }
  const grid = sized(hollow(raw, W, H), W, H);

  // Everything is walkable from the yards; the camp is not a puzzle.
  const reach = new Uint8Array(W * H);
  const start = (H - 1) * W + (W >> 1);                    // the south yard
  reach[start] = 1;
  const st = [start];
  while (st.length) {
    const i = st.pop(), x = i % W, y = (i / W) | 0;
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      if (reach[j] || solidTile(grid[j])) continue;
      reach[j] = 1; st.push(j);
    }
  }

  for (const s of stations) {
    if (!reach[s.tile]) throw new Error(`camp station '${s.kind}' is unreachable from the yards`);
  }

  built = {
    grid, reach, stations, protect: [],
    archetype: 'company-camp',
    era: { name: 'Recent', tint: '#7a6242', arch: ['company-camp'] },
  };
  return built;
}

export const campStations = () => campRoom().stations;
