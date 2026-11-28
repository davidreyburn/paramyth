// The grid's shape, shared by generated rooms and authored places alike so
// neither has to import the other. 20px tiles divide 640x320 exactly.

export const TILE = 20, COLS = 17, ROWS = 12;

export const T = { FLOOR:0, WALL:1, RUBBLE:2, SARC:3, NICHE:4, STAIR_D:5, STAIR_U:6, GRASS:7,
  // The surface's own solids (plans/field-terrain.md). Appended, so no number
  // above changes. BANK: the world's edge, an earth bank; nothing opens it.
  // OUTCROP: rock on the Field; a cap opens it as it opens rubble. RUIN: a
  // monument's masonry. FENCE: the Company's palisade round the camp.
  BANK:8, OUTCROP:9, RUIN:10, FENCE:11,
  // The wide Field's (plans/the-wide-field.md). TRACK: a worn dirt path,
  // walked on. ROOF, FACADE and DOOR: a building that is whole and shut. COPSE:
  // trees as one mass.
  TRACK:12, ROOF:13, FACADE:14, DOOR:15, COPSE:16,
  // The Rotfields. ROT: rotten ground, walked on, and it hurts. DEEPROT: too
  // thick to cross; it is the world's edge on the Field, where the bank was.
  ROT:17, DEEPROT:18,
  // Nothing: solid, and drawn as the dark. A room need not fill its screen
  // (plans/large-rooms.md): tunnels, chambers, the mass between a house's
  // rooms are void, with walls only where void meets floor.
  VOID:19 };

// RUBBLE blocks. A rock is a rock. GRASS is the Field's ground: walked on.
const SOLID = [false, true, true, true, false, false, false, false, true, true, true, true, false, true, true, true, true, false, true, true];
// Ground you can stand on, walk over, drop a thing onto.
// A room's size travels with its grid (plans/large-rooms.md): most rooms are
// one screen, COLS x ROWS, and a set piece may be several. The size rides on
// the array itself, so code that takes a grid needs no new arguments.
export const sized = (g, w, h) => { g.w = w; g.h = h; return g; };
export const gw = (g) => g.w || COLS;
export const gh = (g) => g.h || ROWS;
export const groundTile = (t) => t === T.FLOOR || t === T.GRASS || t === T.TRACK || t === T.ROT;
export const solidTile = (t) => SOLID[t];
// What a blast opens: rubble below, outcrops above. Never a bank, a ruin or a fence.
export const breakable = (t) => t === T.RUBBLE || t === T.OUTCROP;

// Hollow out solid masses: a wall tile with no walkable tile among its eight
// neighbours becomes VOID, leaving walls one tile thick where they face a room.
export function hollow(g, w = COLS, h = ROWS) {
  const walk = (x, y) => x >= 0 && y >= 0 && x < w && y < h && !SOLID[g[y * w + x]];
  const out = g.slice();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (g[y * w + x] !== T.WALL) continue;
    let near = false;
    for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1 && !near; dx++) if ((dx || dy) && walk(x + dx, y + dy)) near = true;
    if (!near) out[y * w + x] = T.VOID;
  }
  return out;
}
