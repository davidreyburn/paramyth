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
  ROT:17, DEEPROT:18 };

// RUBBLE blocks. A rock is a rock. GRASS is the Field's ground: walked on.
const SOLID = [false, true, true, true, false, false, false, false, true, true, true, true, false, true, true, true, true, false, true];
// Ground you can stand on, walk over, drop a thing onto.
export const groundTile = (t) => t === T.FLOOR || t === T.GRASS || t === T.TRACK || t === T.ROT;
export const solidTile = (t) => SOLID[t];
// What a blast opens: rubble below, outcrops above. Never a bank, a ruin or a fence.
export const breakable = (t) => t === T.RUBBLE || t === T.OUTCROP;
