// L1: the world. Every room is a pure function of its address.
// Nothing here is ever stored; the delta records only what play changed.

import { h, hi, hrange, hpick, hchance, pair } from './addr.js';
import { pickKind, isContainer, isSolidItem } from './items.js';
import { campRoom } from './camp.js';

// The grid's shape lives in grid.js so authored places can share it without a
// circular import. Re-exported here because everything already reads it from gen.
export { TILE, COLS, ROWS, T, solidTile, groundTile, breakable, sized, gw, gh } from './grid.js';
import { TILE, COLS, ROWS, T, solidTile, groundTile, sized, gw, gh, hollow } from './grid.js';

// Floors below zero are the surface. -1 is the Field: one floor above every
// mausoleum (plans/the-wide-field.md), 9 x 7 rooms with the Company Camp at the
// centre and a mouth for each site in the ring between. The Field belongs to
// no site; it is always addressed as site 0, whichever mouth you came up.
export const CAMP = -1;
export const FW = 9, FH = 7;                 // the Field's room grid
export const FIELD_CAMP = (FH >> 1) * FW + (FW >> 1);   // 31, the centre
export const MOUTHS = 6;                     // sites, and so mouths, to start

export const GW = 3, GH = 2;                 // room grid per floor below

// No PILLAR type and RUBBLE is solid — both decided in grid.js, which is the
// one place the tile vocabulary lives.

// Depth is era, and the depth that matters is ABSOLUTE, not floor-within-site.
// Keying era to the local floor index capped it at 1 and left four archetype
// generators unreachable — see case-study-log 2026-09-22. Tints are pushed far
// apart because the atlas could not distinguish the first two.
export const ERAS = [
  // Small rooms (plans/large-rooms.md): a tunnel or a chamber, dark round it,
  // about one room in five, listed twice-over against the rest to weight it.
  { name:'Recent',      tint:'#7a6242', arch:['vestibule','vestibule','salvage-cut','salvage-cut','tunnel'] },
  { name:'War Dead',    tint:'#6b7355', arch:['crypt-hall','crypt-hall','niche-gallery','niche-gallery','chamber'] },
  { name:'Imperial',    tint:'#4a5f7a', arch:['hero-tomb','hero-tomb','reliquary','reliquary','chamber'] },
  { name:'Lost Empire', tint:'#6b4a72', arch:['ascension-chamber','warden-post'] },
];

// Strata, per design/world-shape.md. A mausoleum floor sits one level below the
// Field, so floors 0..3 occupy absolute depths 1..4 — which means the deepest
// mausoleums do reach imperial material, as the Ransacked Archive implies.
export const absDepth = (floor) => floor + 1;
export const eraFor = (d) => d <= 1 ? ERAS[0] : d <= 3 ? ERAS[1] : d <= 8 ? ERAS[2] : ERAS[3];

// Connected-by-construction floor shapes. Determinism without a solver.
const SHAPES = [
  [1,1,0, 0,1,0], [1,1,1, 0,0,0], [1,1,0, 1,1,0], [1,0,0, 1,1,1],
  [1,1,1, 0,1,0], [0,1,1, 1,1,0], [1,1,1, 1,0,1], [1,1,1, 1,1,1],
  [0,1,0, 1,1,1], [1,1,0, 0,1,1],
];

export const floorCount = (seed, site) => hrange(2, 4, seed, site, 0xf100);

const cellsOf = (seed, site, floor) => {
  const shape = hpick(SHAPES, seed, site, floor, 0x5ade);
  const cells = [];
  for (let i = 0; i < GW * GH; i++) if (shape[i]) cells.push(i);
  return { shape, cells };
};

const gpos = (i) => [i % GW, (i / GW) | 0];
function nearestCell(cells, target) {
  const [tx, ty] = gpos(target);
  let best = cells[0], bd = Infinity;
  for (const c of cells) {                       // ascending, so ties are stable
    const [x, y] = gpos(c);
    const d = Math.abs(x - tx) + Math.abs(y - ty);
    if (d < bd) { bd = d; best = c; }
  }
  return best;
}

// A descent and the ascent that answers it are ONE SHAFT. The up-stair is
// therefore derived from the down-stair above it, not rolled independently:
// it lands in the same grid cell where that cell exists on this floor, and in
// the nearest one where it does not. Independent rolls put the two ends of a
// staircase in unrelated rooms.
export function stairDownCell(seed, site, floor) {
  if (floor < 0) return mouthOf(seed, site);
  if (floor >= floorCount(seed, site) - 1) return -1;
  return hpick(cellsOf(seed, site, floor).cells, seed, site, floor, 0xd0);
}
export function stairUpCell(seed, site, floor) {
  if (floor < 0) return -1;
  // Floor 0's up-stair is the way back to the camp, so it always exists.
  if (floor === 0) return cellsOf(seed, site, 0).cells[0];
  const above = stairDownCell(seed, site, floor - 1);
  const { cells } = cellsOf(seed, site, floor);
  return cells.includes(above) ? above : nearestCell(cells, above);
}

export function floorPlan(seed, site, floor) {
  if (floor < 0) return fieldPlan(seed, site);
  const { shape, cells } = cellsOf(seed, site, floor);

  const links = [];
  for (const i of cells) {
    const gx = i % GW, gy = (i / GW) | 0;
    if (gx + 1 < GW && shape[i + 1]) links.push([i, i + 1, 'h']);
    if (gy + 1 < GH && shape[i + GW]) links.push([i, i + GW, 'v']);
  }

  return {
    shape, cells, links, w: GW, h: GH, spans: {},
    stairDown: stairDownCell(seed, site, floor),
    stairUp: stairUpCell(seed, site, floor),
    era: eraFor(absDepth(floor)),
  };
}

// Both sides of an edge compute the same opening from the normalized pair key,
// so neighbours agree without either storing anything.
export function exitAt(seed, site, floor, a, b, axis) {
  const [lo, hi_] = pair(a, b);
  return axis === 'h'
    ? hrange(3, ROWS - 4, seed, site, floor, lo, hi_, 0xe1)
    : hrange(4, COLS - 5, seed, site, floor, lo, hi_, 0xe2);
}

export function linksFor(plan, room) {
  return plan.links.filter((l) => l[0] === room || l[1] === room);
}

// The open part of a small room, [x0, y0, x1, y1]: a 3 x 3 junction at the
// centre for a tunnel, a 5-9 x 4-6 room for a chamber, set a little off centre.
function smallSpace(archetype, seed, site, floor, room) {
  const cx = COLS >> 1, cy = ROWS >> 1;
  if (archetype === 'tunnel') return [cx - 1, cy - 1, cx + 1, cy + 1];
  const w = hrange(5, 9, seed, site, floor, room, 0x5ca1), hh = hrange(4, 6, seed, site, floor, room, 0x5ca2);
  const ox = hrange(-1, 1, seed, site, floor, room, 0x5ca3), oy = hrange(-1, 1, seed, site, floor, room, 0x5ca4);
  const x0 = Math.max(2, Math.min(COLS - 2 - w, cx - (w >> 1) + ox)), y0 = Math.max(2, Math.min(ROWS - 2 - hh, cy - (hh >> 1) + oy));
  return [x0, y0, x0 + w - 1, y0 + hh - 1];
}

function carve(g, archetype, seed, site, floor, room) {
  const set = (x, y, t) => { if (x>0 && y>0 && x<COLS-1 && y<ROWS-1) g[y*COLS+x] = t; };
  // A pillar is a 2x2 mass, which the nine-slice renders as four outer corners
  // — masonry with edges, rather than a blank square.
  const pillar = (x, y) => { set(x, y, T.WALL); set(x+1, y, T.WALL); set(x, y+1, T.WALL); set(x+1, y+1, T.WALL); };
  const k = [seed, site, floor, room];

  switch (archetype) {
    // Small rooms: the screen is mostly rock. A tunnel is a junction the
    // doorways' passages meet at; a chamber is a room smaller than the screen.
    // The passages are carved after the doors (roomTiles), the rock hollowed
    // to void after that.
    case 'tunnel':
    case 'chamber': {
      for (let y = 1; y < ROWS - 1; y++) for (let x = 1; x < COLS - 1; x++) g[y * COLS + x] = T.WALL;
      const [x0, y0, x1, y1] = smallSpace(archetype, ...k);
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(x, y, T.FLOOR);
      break;
    }
    case 'vestibule':
      for (let n = 0; n < 14; n++)
        set(hrange(2, COLS-3, ...k, n, 1), hrange(2, ROWS-3, ...k, n, 2), T.RUBBLE);
      break;

    case 'salvage-cut':
      // Solid masses with rubble spilled around them — never interleaved.
      for (let n = 0; n < 4; n++) {
        const x = hrange(4, COLS-8, ...k, n, 3), y = hrange(3, ROWS-6, ...k, n, 4);
        const w = hrange(2, 5, ...k, n, 5), hh = hrange(2, 3, ...k, n, 6);
        for (let j = 0; j < hh; j++) for (let i = 0; i < w; i++) set(x+i, y+j, T.WALL);
        for (let m = 0; m < 5; m++) {
          const rx = x + hrange(-1, w, ...k, n, m, 7), ry = y + hrange(-1, hh, ...k, n, m, 8);
          if (g[ry*COLS+rx] !== T.WALL) set(rx, ry, T.RUBBLE);
        }
      }
      break;

    case 'crypt-hall':
      for (let row = 0; row < 2; row++) {
        const y = row === 0 ? 5 : ROWS - 7;
        // A screen-wide room fits only two pairs a row, so the row's start
        // shifts too; with a fixed start there were sixteen crypt halls.
        for (let x = 3 + hrange(0, 2, ...k, row, 0xc0); x < COLS - 4; x += 5)
          if (hchance(5, 6, ...k, x, y)) { set(x, y, T.SARC); set(x+1, y, T.SARC); }
      }
      break;

    case 'niche-gallery':
      for (let x = 3; x < COLS - 3; x += 3) {
        if (hchance(3, 4, ...k, x, 7)) set(x, 1, T.NICHE);
        if (hchance(3, 4, ...k, x, 8)) set(x, ROWS-2, T.NICHE);
      }
      for (let n = 0; n < 3; n++)
        pillar(hrange(6, COLS-8, ...k, n, 9), hrange(6, ROWS-8, ...k, n, 10));
      break;

    case 'hero-tomb': {
      const cx = COLS >> 1, cy = ROWS >> 1;
      for (let i = -2; i <= 2; i++) for (let j = -1; j <= 1; j++) set(cx+i, cy+j, T.SARC);
      for (const [dx, dy] of [[-7,-4],[6,-4],[-7,3],[6,3],[-11,-1],[10,-1]]) pillar(cx+dx, cy+dy);
      break;
    }

    case 'reliquary':
      for (let cy = 4; cy < ROWS - 4; cy += 6) for (let cx = 5; cx < COLS - 6; cx += 8) {
        for (let i = 0; i < 6; i++) { set(cx+i, cy, T.WALL); set(cx+i, cy+4, T.WALL); }
        for (let j = 0; j <= 4; j++) { set(cx, cy+j, T.WALL); set(cx+6, cy+j, T.WALL); }
        set(cx + hrange(1, 5, ...k, cx, cy, 11), cy+4, T.FLOOR);   // one way in
        set(cx+3, cy+2, T.SARC);
      }
      break;

    case 'ascension-chamber': {
      const cx = COLS >> 1, cy = ROWS >> 1;
      for (let a = 0; a < 6; a++) {
        const ang = (a * 2 * Math.PI) / 6;
        pillar(cx + Math.round(Math.cos(ang) * 11), cy + Math.round(Math.sin(ang) * 5));
      }
      set(cx, cy, T.SARC);
      break;
    }

    case 'warden-post':
      for (let n = 0; n < 3; n++) {
        const x = hrange(5, COLS-12, ...k, n, 12), y = hrange(4, ROWS-8, ...k, n, 13);
        const w = hrange(5, 9, ...k, n, 14);
        for (let i = 0; i < w; i++) set(x+i, y, T.WALL);
        for (let j = 0; j < 3; j++) set(x, y+j, T.WALL);
      }
      break;
  }
}

// The room's main walkable component, seeded from its most central floor tile.
function mainSpace(g) {
  const W_ = gw(g), H_ = gh(g);
  // The LARGEST open region, not the one nearest the centre: a feature can
  // wall a one-tile pocket at the centre, and the stairs then went into it,
  // sealed (found when rooms shrank to the Brick's screen; latent before).
  const label = new Int32Array(g.length).fill(-1);
  let best = -1, bestSize = 0, n = 0;
  for (let s = 0; s < g.length; s++) {
    if (label[s] >= 0 || solidTile(g[s])) continue;
    let size = 0; label[s] = n;
    const st = [s];
    while (st.length) {
      const i = st.pop(), x = i % W_, y = (i / W_) | 0; size++;
      for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W_ || ny >= H_) continue;
        const j = ny * W_ + nx;
        if (label[j] >= 0 || solidTile(g[j])) continue;
        label[j] = n; st.push(j);
      }
    }
    if (size > bestSize) { bestSize = size; best = n; }
    n++;
  }
  const seen = new Uint8Array(g.length);
  for (let i = 0; i < g.length; i++) if (label[i] === best) seen[i] = 1;
  return seen;
}

const memo = new Map();                       // in-memory only, never saved

export function roomTiles(seed, site, floor, room) {
  if (floor < 0) site = 0;                    // the Field is one place, whichever site you came from
  const key = `${seed}|${site}|${floor}|${room}`;
  const hit = memo.get(key);
  if (hit) return hit;
  if (floor < 0) {
    const plan = fieldPlan(seed, site);
    const out = room === FIELD_CAMP ? { ...campRoom(), plan } : fieldRoom(seed, site, room, plan);
    memo.set(key, out);
    return out;
  }

  const plan = floorPlan(seed, site, floor);
  const g = new Uint8Array(COLS * ROWS);
  for (let x = 0; x < COLS; x++) { g[x] = T.WALL; g[(ROWS-1)*COLS + x] = T.WALL; }
  for (let y = 0; y < ROWS; y++) { g[y*COLS] = T.WALL; g[y*COLS + COLS-1] = T.WALL; }

  const archetype = hpick(plan.era.arch, seed, site, floor, room, 0xa5);
  carve(g, archetype, seed, site, floor, room);

  // (stray-wall pass moved below the door carve)
  const demoteStrays = () => {
  // A wall must be part of a mass. An isolated wall tile has no edge to show,
  // so a nine-slice resolves it to the top-left corner — which reads as broken
  // masonry speckled through a room. Demote strays to rubble. Border walls sit
  // outside this loop and are never touched.
  for (let y = 1; y < ROWS-1; y++) {
    for (let x = 1; x < COLS-1; x++) {
      const i = y*COLS + x;
      if (g[i] !== T.WALL) continue;
      if (g[i-COLS] === T.WALL || g[i+COLS] === T.WALL ||
          g[i-1] === T.WALL   || g[i+1] === T.WALL) continue;
      g[i] = T.RUBBLE;
    }
  }
  };
  demoteStrays();

  // Openings are punched last so no feature can wall over one. That was not
  // enough: a feature can wall the tile INSIDE a doorway, leaving the opening
  // itself clear and unreachable. The approach has to be carved too.
  const doors = [];
  for (const [a, b, axis] of linksFor(plan, room)) {
    const p = exitAt(seed, site, floor, a, b, axis);
    const [lo] = pair(a, b);
    if (axis === 'h') {
      const x = room === lo ? COLS - 1 : 0, dx = room === lo ? -1 : 1;
      g[p*COLS + x] = T.FLOOR; g[(p+1)*COLS + x] = T.FLOOR;
      doors.push({ i: p*COLS + x, dx, dy: 0 }, { i: (p+1)*COLS + x, dx, dy: 0 });
    } else {
      const y = room === lo ? ROWS - 1 : 0, dy = room === lo ? -1 : 1;
      g[y*COLS + p] = T.FLOOR; g[y*COLS + p+1] = T.FLOOR;
      doors.push({ i: y*COLS + p, dx: 0, dy }, { i: y*COLS + p + 1, dx: 0, dy });
    }
  }

  // A small room's doorways reach its space by passages: in from the edge,
  // then along to the space's centre row or column. Each doorway tile carves
  // its own, so passages come out as wide as the door.
  const small = archetype === 'tunnel' || archetype === 'chamber';
  if (small) {
    const [x0, y0, x1, y1] = smallSpace(archetype, seed, site, floor, room);
    const mx = (x0 + x1) >> 1, my = (y0 + y1) >> 1;
    // A tunnel's passage is one tile wide (its doorway's first tile carves it,
    // the second opens beside it); a chamber's is as wide as its door.
    for (const d of doors.filter((_, k) => archetype === 'chamber' || k % 2 === 0)) {
      let x = d.i % COLS, y = (d.i / COLS) | 0;
      const inside = (xx, yy) => xx >= x0 && xx <= x1 && yy >= y0 && yy <= y1;
      // In from the edge, one step, then straight for the space.
      x += d.dx; y += d.dy;
      while (!inside(x, y) && x > 0 && y > 0 && x < COLS - 1 && y < ROWS - 1) {
        g[y * COLS + x] = T.FLOOR;
        if (d.dx && x !== mx && !(y >= y0 && y <= y1 && x >= x0 && x <= x1)) {
          if ((d.dx > 0 && x < x0) || (d.dx < 0 && x > x1)) x += d.dx; else y += Math.sign(my - y) || 1;
        } else if (d.dy && y !== my) {
          if ((d.dy > 0 && y < y0) || (d.dy < 0 && y > y1)) y += d.dy; else x += Math.sign(mx - x) || 1;
        } else { x += Math.sign(mx - x); y += Math.sign(my - y); if (!Math.sign(mx - x) && !Math.sign(my - y)) break; }
      }
    }
  }

  let reach = mainSpace(g);
  for (const d of doors) {
    if (reach[d.i]) continue;
    let x = (d.i % COLS) + d.dx, y = ((d.i / COLS) | 0) + d.dy;
    for (let k = 0; k < Math.max(COLS, ROWS); k++) {
      if (x < 1 || y < 1 || x >= COLS - 1 || y >= ROWS - 1) break;
      const j = y*COLS + x;
      if (reach[j]) break;
      g[j] = T.FLOOR;
      x += d.dx; y += d.dy;
    }
    reach = mainSpace(g);
  }

  demoteStrays();
  // The rock round a small room is void: walls only where it meets the floor.
  if (small) { const hol = hollow(g); for (let i = 0; i < g.length; i++) g[i] = hol[i]; }

  // Stairs go on a real floor tile, never stamped over whatever was carved
  // there. Deterministic scan from a hashed start, so the spot is stable.
  // A screen-sized room can be too cramped for the preferred spot (two tiles
  // in from the wall, four from the other stair), so the scan relaxes once
  // rather than leave a shaft without its stair.
  const placeStair = (salt, avoid) => {
    const n = COLS * ROWS, start = h(seed, site, floor, room, salt) % n;
    for (const [edge, apart] of [[2, 4], [1, 2]]) {
      for (let k = 0; k < n; k++) {
        const i = (start + k) % n;
        const x = i % COLS, y = (i / COLS) | 0;
        if (x < edge || y < edge || x >= COLS - edge || y >= ROWS - edge) continue;
        if (g[i] !== T.FLOOR || !reach[i]) continue;
        if (avoid >= 0) {
          const ax = avoid % COLS, ay = (avoid / COLS) | 0;
          if (Math.abs(x - ax) + Math.abs(y - ay) < apart) continue;
        }
        return i;
      }
    }
    return -1;
  };

  let downAt = -1;
  if (plan.stairDown === room) { downAt = placeStair(0xd1, -1); if (downAt >= 0) g[downAt] = T.STAIR_D; }
  if (plan.stairUp === room)   { const i = placeStair(0x1f, downAt); if (i >= 0) g[i] = T.STAIR_U; }

  const protect = doors.map((d) => d.i);
  for (let i = 0; i < g.length; i++) if (g[i] === T.STAIR_D || g[i] === T.STAIR_U) protect.push(i);
  const out = { grid: g, archetype, era: plan.era, plan, reach, protect };
  if (memo.size > 512) memo.clear();
  memo.set(key, out);
  return out;
}

// ---------------------------------------------------------------------------
// The surface. design/world-shape.md: "Open, traversable, dotted with mausoleum
// mouths, salvage camps, bandit holds, broken monuments. Dangerous but
// survivable. The hub." Floor -1 is a floor like the others — a GW x GH grid of
// rooms, all present, all linked — except that room 0 is the authored camp and
// the rest are open ground. The mouth of the mausoleum stands in a room at
// least two away from the camp: nobody sleeps next to that.

const FIELD_ERA = { name: 'Recent', tint: '#7a6242', arch: ['field'] };
const FIELD_CELLS = [...Array(FW * FH).keys()];
const fx = (i) => i % FW, fy = (i) => (i / FW) | 0;

// The rings, by where a room lies: the camp; the near Field (next to it); the
// far Field (between), where the mouths are; the outer ring along the border,
// which is the Rotfields.
export function fieldRing(room) {
  if (room === FIELD_CAMP) return 'camp';
  const x = fx(room), y = fy(room);
  if (x === 0 || y === 0 || x === FW - 1 || y === FH - 1) return 'outer';
  if (Math.max(Math.abs(x - fx(FIELD_CAMP)), Math.abs(y - fy(FIELD_CAMP))) === 1) return 'near';
  return 'far';
}

// The mouths: one per site, in the far ring, no two in neighbouring rooms
// (diagonals included). Seeded, so a world's mouths stay where they are.
const mouthMemo = new Map();
export function fieldMouths(seed) {
  if (mouthMemo.has(seed)) return mouthMemo.get(seed);
  const far = FIELD_CELLS.filter((i) => fieldRing(i) === 'far')
    .map((i) => [h(seed, i, 0xa0a7), i]).sort((a, b) => a[0] - b[0]).map(([, i]) => i);
  const picked = [];
  for (const i of far) {
    if (picked.length >= MOUTHS) break;
    if (picked.some((j) => Math.abs(fx(i) - fx(j)) <= 1 && Math.abs(fy(i) - fy(j)) <= 1)) continue;
    picked.push(i);
  }
  const out = picked.map((room, site) => ({ room, site }));
  mouthMemo.set(seed, out);
  return out;
}
export const mouthOf = (seed, site) => (fieldMouths(seed).find((m) => m.site === site) || { room: -1 }).room;
export const siteAt = (seed, room) => { const m = fieldMouths(seed).find((x) => x.room === room); return m ? m.site : -1; };

// The camp is the first room larger than a screen (plans/large-rooms.md): it
// covers three cells, one above and one below its own, and the camera scrolls.
export const FIELD_SPANS = { [FIELD_CAMP]: { x: FW >> 1, y: (FH >> 1) - 1, cw: 1, ch: 3 } };
const FIELD_ROOMS = FIELD_CELLS.filter((c) => {
  const b = FIELD_SPANS[FIELD_CAMP];
  return c === FIELD_CAMP || !(fx(c) >= b.x && fx(c) < b.x + b.cw && fy(c) >= b.y && fy(c) < b.y + b.ch);
});

export function fieldPlan(seed) {
  const plan = { shape: FIELD_CELLS.map(() => 1), cells: FIELD_ROOMS, links: [], w: FW, h: FH, spans: FIELD_SPANS,
                 mouths: fieldMouths(seed), stairDown: -1, stairUp: -1, era: FIELD_ERA, camp: FIELD_CAMP };
  // Links between ROOMS, from cell adjacency: a span's cells are its room's.
  const seen = new Set();
  for (const i of FIELD_CELLS) for (const [j, axis] of [[i + 1, 'h'], [i + FW, 'v']]) {
    if ((axis === 'h' && fx(i) + 1 >= FW) || (axis === 'v' && fy(i) + 1 >= FH)) continue;
    const a = ownerOf(plan, i), b = ownerOf(plan, j);
    if (a < 0 || b < 0 || a === b) continue;
    const key = a < b ? `${a}|${b}|${axis}` : `${b}|${a}|${axis}`;
    if (!seen.has(key)) { seen.add(key); plan.links.push([Math.min(a, b), Math.max(a, b), axis]); }
  }
  return plan;
}

// A room's place on its floor's grid, in cells: where it starts, and how many
// cells across and down it covers. One cell for nearly every room.
export const boxOf = (plan, room) => (plan.spans && plan.spans[room]) || { x: room % plan.w, y: (room / plan.w) | 0, cw: 1, ch: 1 };
// The room a cell belongs to, or -1 when the floor has nothing there.
export function ownerOf(plan, cell) {
  if (plan.cells.includes(cell)) return cell;
  const x = cell % plan.w, y = (cell / plan.w) | 0;
  for (const [r, b] of Object.entries(plan.spans || {}))
    if (x >= b.x && x < b.x + b.cw && y >= b.y && y < b.y + b.ch) return Number(r);
  return -1;
}

// The mausoleum's face: a small walled front with the stairs inside and the
// approach open to the south. Stamped whole, so the mouth always reads the same.
// In the wide Field it stands in the room's north-east, clear of the tracks.
const MOUTH = ['####', '#>>#', '#>>#', '#..#'];
const MOUTH_AT = { x: 11, y: 2 };              // its top-left corner

// --- tracks: worn paths from the camp to every mouth -------------------------
// Rooms are crossed at fixed places, so neighbours agree without asking: two
// tiles wide, at rows 8-9 across a west or east edge and columns 7-8 across a
// north or south edge, meeting at the room's junction (columns 7-8, rows 8-9).
const TRACK_ROWS = [8, 9], TRACK_COLS = [7, 8];
const trackMemo = new Map();
export function trackEdges(seed) {
  if (trackMemo.has(seed)) return trackMemo.get(seed);
  const edges = new Map();                     // room -> Set of 'n','s','e','w'
  const add = (r, e) => { if (!edges.has(r)) edges.set(r, new Set()); edges.get(r).add(e); };
  for (const m of fieldMouths(seed)) {
    // Across first, then along: the path leaves the camp east or west, then turns.
    let x = fx(FIELD_CAMP), y = fy(FIELD_CAMP);
    const tx = fx(m.room), ty = fy(m.room);
    while (x !== tx) { const nx = x + Math.sign(tx - x); add(y * FW + x, nx > x ? 'e' : 'w'); add(y * FW + nx, nx > x ? 'w' : 'e'); x = nx; }
    while (y !== ty) { const ny = y + Math.sign(ty - y); add(y * FW + x, ny > y ? 's' : 'n'); add(ny * FW + x, ny > y ? 'n' : 's'); y = ny; }
  }
  trackMemo.set(seed, edges);
  return edges;
}

function fieldRoom(seed, site, room, plan) {
  site = 0;
  const g = new Uint8Array(COLS * ROWS).fill(T.GRASS);
  const gx = fx(room), gy = fy(room), ring = fieldRing(room);
  const k = [seed, room];

  // Where the world ends, deep rot: too thick to cross (plans/the-wide-field.md;
  // it was an earth bank, plans/field-terrain.md). Everywhere else the edge is
  // open its whole length: crossing is walking.
  const openN = gy > 0, openS = gy + 1 < FH, openW = gx > 0, openE = gx + 1 < FW;
  for (let x = 0; x < COLS; x++) { if (!openN) g[x] = T.DEEPROT; if (!openS) g[(ROWS - 1) * COLS + x] = T.DEEPROT; }
  for (let y = 0; y < ROWS; y++) { if (!openW) g[y * COLS] = T.DEEPROT; if (!openE) g[y * COLS + COLS - 1] = T.DEEPROT; }
  // A corner is solid only where it meets the world's edge, so nothing leaves
  // diagonally into a room that is not there; inside the Field corners are grass.
  if (!openN || !openW) g[0] = T.DEEPROT;
  if (!openN || !openE) g[COLS - 1] = T.DEEPROT;
  if (!openS || !openW) g[(ROWS - 1) * COLS] = T.DEEPROT;
  if (!openS || !openE) g[ROWS * COLS - 1] = T.DEEPROT;

  // Nothing is built on the track, the mouth, or the two tiles inside the edge.
  const reserved = new Uint8Array(COLS * ROWS);
  const reserve = (x0, y0, x1, y1) => { for (let y = Math.max(0, y0); y <= Math.min(ROWS - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(COLS - 1, x1); x++) reserved[y * COLS + x] = 1; };
  const lay = (x0, y0, x1, y1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) g[y * COLS + x] = T.TRACK; reserve(x0 - 1, y0 - 1, x1 + 1, y1 + 1); };

  const mouth = siteAt(seed, room) >= 0;
  const edges = trackEdges(seed).get(room) || new Set();
  const [c0, c1] = TRACK_COLS, [r0, r1] = TRACK_ROWS;
  if (edges.has('w')) lay(0, r0, c1, r1);
  if (edges.has('e')) lay(c0, r0, COLS - 1, r1);
  if (edges.has('n')) lay(c0, 0, c1, r1);
  if (edges.has('s')) lay(c0, r0, c1, ROWS - 1);
  if (mouth) {
    // The spur from the junction to the mouth's open front.
    lay(c0, r0, MOUTH_AT.x + 2, r1);
    lay(MOUTH_AT.x + 1, MOUTH_AT.y + MOUTH.length, MOUTH_AT.x + 2, r1);
    reserve(MOUTH_AT.x - 1, MOUTH_AT.y - 1, MOUTH_AT.x + 4, MOUTH_AT.y + MOUTH.length);
  }

  // Features, by ring. Each is tried at a few hashed places and kept only where
  // it overlaps nothing reserved and nothing else (with a tile between).
  // Everything stays two tiles inside the edges, so a ring of open ground
  // always joins every edge of the room to every other.
  const taken = new Uint8Array(COLS * ROWS);
  const free = (x0, y0, w, h) => {
    if (x0 < 2 || y0 < 2 || x0 + w > COLS - 2 || y0 + h > ROWS - 2) return false;
    for (let y = y0 - 1; y <= y0 + h; y++) for (let x = x0 - 1; x <= x0 + w; x++) if (taken[y * COLS + x] || reserved[y * COLS + x]) return false;
    return true;
  };
  const protect = [];
  const place = (kind, n) => {
    const [w, h] = SIZES[kind](k, n);
    for (let tries = 0; tries < 24; tries++) {
      const x0 = hrange(2, COLS - 2 - w, ...k, n, tries, 0xf1e3), y0 = hrange(2, ROWS - 2 - h, ...k, n, tries, 0xf1e4);
      if (!free(x0, y0, w, h)) continue;
      for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) taken[y * COLS + x] = 1;
      BUILD[kind](g, x0, y0, w, h, (...v) => h_(...k, n, ...v), protect);
      return true;
    }
    return false;
  };
  const h_ = (...v) => h(...v);
  const pick = (table, n) => { const r = h(...k, n, 0xf1e5) % 100; let acc = 0; for (const [kind, p] of table) { acc += p; if (r < acc) return kind; } return null; };
  const major = mouth ? null : pick(ring === 'near' ? [['ruin', 30]] : ring === 'far' ? [['building', 45], ['ruin', 40], ['copse', 15]] : [['ruin', 60], ['building', 40]], 1);
  const built = major && place(major, 1) ? major : null;
  const smalls = hrange(ring === 'outer' ? 2 : 1, ring === 'near' ? 2 : 3, ...k, 0xf1e2);
  for (let n = 0; n < smalls; n++) place(h(...k, n, 0xf1e6) % 3 === 0 ? 'copse' : 'outcrop', 10 + n);

  // The Rotfields: rot creeps in from the world's edge, in tongues and
  // patches, by smooth noise over the whole Field so neighbours agree. It
  // takes grass and track, never stone: a ruin's floor stays clean.
  let rot = 0;
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const i = y * COLS + x;
    if (g[i] !== T.GRASS && g[i] !== T.TRACK) continue;
    if (rotAt(seed, gx * COLS + x, gy * ROWS + y)) { g[i] = T.ROT; rot++; }
  }

  if (mouth) {
    for (let r = 0; r < MOUTH.length; r++)
      for (let c = 0; c < MOUTH[r].length; c++) {
        const ch = MOUTH[r][c], i = (MOUTH_AT.y + r) * COLS + (MOUTH_AT.x + c);
        g[i] = ch === '#' ? T.RUIN : ch === '>' ? T.STAIR_D : T.GRASS;   // dressed stone, as the monuments
      }
  }

  const reach = mainSpace(g);
  for (let i = 0; i < g.length; i++) if (g[i] === T.STAIR_D) protect.push(i);
  const kinds = [built, mouth ? 'mouth' : null].filter(Boolean);
  return { grid: g, archetype: 'field', features: kinds, ring, rot, era: FIELD_ERA, plan, reach, protect };
}

// Smooth value noise over the whole Field, in tiles: one lattice for every
// room, so rot that runs off one room's edge carries on into the next.
function noise2(seed, x, y, cell) {
  const gx0 = Math.floor(x / cell), gy0 = Math.floor(y / cell);
  const fx_ = x / cell - gx0, fy_ = y / cell - gy0;
  const v = (a, b) => (h(seed, a, b, 0x707) % 1000) / 500 - 1;       // -1..1 at lattice points
  const s = (t) => t * t * (3 - 2 * t);
  const a = v(gx0, gy0), b = v(gx0 + 1, gy0), c = v(gx0, gy0 + 1), d = v(gx0 + 1, gy0 + 1);
  const ix = s(fx_), iy = s(fy_);
  return (a * (1 - ix) + b * ix) * (1 - iy) + (c * (1 - ix) + d * ix) * iy;
}
// Rot at a Field tile (world coordinates): thick at the edge, thinning inward,
// reaching about 7 tiles in on average and up to ~14 along its tongues.
export function rotAt(seed, wx, wy) {
  const W = FW * COLS, H = FH * ROWS;
  const d = Math.min(wx, wy, W - 1 - wx, H - 1 - wy);
  const reach = 7 + 5 * noise2(seed, wx, wy, 9) + 2 * noise2(seed ^ 0x5eed, wx, wy, 4);
  return d < reach;
}

// The Field's features: their sizes, and how each is laid down.
const SIZES = {
  outcrop:  (k, n) => [hrange(2, 3, ...k, n, 0xf1e6), hrange(1, 2, ...k, n, 0xf1e7)],
  copse:    (k, n) => [hrange(2, 4, ...k, n, 0xf1e6), hrange(2, 3, ...k, n, 0xf1e7)],
  building: (k, n) => [hrange(4, 6, ...k, n, 0xf1e6), hrange(3, 4, ...k, n, 0xf1e7)],
  ruin:     (k, n) => [hrange(5, 7, ...k, n, 0xf1e6), hrange(4, 5, ...k, n, 0xf1e7)],
};
const BUILD = {
  outcrop(g, x0, y0, w, h) { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) g[y * COLS + x] = T.OUTCROP; },
  copse(g, x0, y0, w, h, hh) {
    // Trees as one mass, its corners sometimes bare so it reads as grown.
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
      const corner = (x === x0 || x === x0 + w - 1) && (y === y0 || y === y0 + h - 1);
      if (!corner || hh(x, y, 0xc0) % 2) g[y * COLS + x] = T.COPSE;
    }
  },
  // Whole and shut: a roof seen from above, the front wall along its foot, and
  // a door in the front that does not open.
  building(g, x0, y0, w, h, hh) {
    for (let y = y0; y < y0 + h - 1; y++) for (let x = x0; x < x0 + w; x++) g[y * COLS + x] = T.ROOF;
    for (let x = x0; x < x0 + w; x++) g[(y0 + h - 1) * COLS + x] = T.FACADE;
    g[(y0 + h - 1) * COLS + x0 + 1 + (hh(0xd0) % (w - 2))] = T.DOOR;
  },
  // Roofless and broken, and you can go in: dressed stone round a flagged
  // floor, a doorway in one side, a gap or two elsewhere, rubble within.
  ruin(g, x0, y0, w, h, hh, protect) {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
      const edge = x === x0 || y === y0 || x === x0 + w - 1 || y === y0 + h - 1;
      g[y * COLS + x] = edge ? T.RUIN : T.FLOOR;
    }
    // The doorway: two tiles in the south side, kept clear of anything solid.
    const d = x0 + 1 + (hh(0xd1) % (w - 3));
    for (const x of [d, d + 1]) { g[(y0 + h - 1) * COLS + x] = T.FLOOR; protect.push((y0 + h - 1) * COLS + x); }
    // A breach in another wall, often.
    if (hh(0xd2) % 3) {
      const side = hh(0xd3) % 3;
      if (side === 0) g[y0 * COLS + x0 + 1 + (hh(0xd4) % (w - 2))] = T.FLOOR;
      else if (side === 1) g[(y0 + 1 + (hh(0xd4) % (h - 2))) * COLS + x0] = T.FLOOR;
      else g[(y0 + 1 + (hh(0xd4) % (h - 2))) * COLS + x0 + w - 1] = T.FLOOR;
    }
    // Rubble inside, away from the doorway.
    if (hh(0xd5) % 2 && h > 3) g[(y0 + 1) * COLS + x0 + 1 + (hh(0xd6) % (w - 2))] = T.RUBBLE;
  },
};

export const isSolid = (grid, tx, ty) =>
  tx >= 0 && ty >= 0 && tx < gw(grid) && ty < gh(grid) ? solidTile(grid[ty * gw(grid) + tx]) : false;


// ---------------------------------------------------------------------------
// Contents: what lies in a room. A pure function of its address, like the room
// itself — nothing is placed until something is taken, and only the taking is
// recorded.

const contentsMemo = new Map();

function freeFloorTile(grid, start, used, reach) {
  const W_ = gw(grid), H_ = gh(grid);
  const n = W_ * H_;
  for (let k = 0; k < n; k++) {
    const i = (start + k) % n;
    const x = i % W_, y = (i / W_) | 0;
    if (x < 2 || y < 2 || x >= W_ - 2 || y >= H_ - 2) continue;
    if (grid[i] !== T.FLOOR || used.has(i)) continue;
    if (reach && !reach[i]) continue;          // never in a sealed pocket
    return i;
  }
  return -1;
}

// May a solid thing stand here? Only ONE thing is protected: the ways out.
//
// Obstruction is content, not a defect (DJ, 2026-09-22) — tools for breaking
// boulders and driving tunnels are coming, so loot behind a wall is something
// to come back for, and unreachable floor is a mining target. What must never
// happen is a player sealed on a floor with no route to a door or a stair,
// because nothing in the game can yet undo that.
function keepsWayOut(grid, protect, blockedSet, extra) {
  const W_ = gw(grid), H_ = gh(grid);
  if (!protect.length) return true;
  const shut = (i) => solidTile(grid[i]) || blockedSet.has(i) || i === extra;

  const cx = W_ >> 1, cy = H_ >> 1;
  let start = -1, bd = Infinity;
  for (let i = 0; i < grid.length; i++) {
    if (shut(i)) continue;
    const d = Math.abs((i % W_) - cx) + Math.abs(((i / W_) | 0) - cy);
    if (d < bd) { bd = d; start = i; }
  }
  if (start < 0) return false;

  const seen = new Uint8Array(grid.length);
  seen[start] = 1;
  const st = [start];
  while (st.length) {
    const i = st.pop(), x = i % W_, y = (i / W_) | 0;
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W_ || ny >= H_) continue;
      const j = ny * W_ + nx;
      if (seen[j] || shut(j)) continue;
      seen[j] = 1; st.push(j);
    }
  }
  return protect.every((i) => seen[i]);
}

export function contentsOf(seed, site, floor, room) {
  if (floor < 0 && room === FIELD_CAMP) return [];   // nobody leaves salvage lying in camp
  if (floor < 0) site = 0;
  const key = `${seed}|${site}|${floor}|${room}`;
  const hit = contentsMemo.get(key);
  if (hit) return hit;

  const { grid, protect } = roomTiles(seed, site, floor, room);
  const depth = absDepth(floor);
  // On the Field, salvage lies only in ruins (on their flagged floor, which is
  // what freeFloorTile looks for), and more of it toward the rot.
  const ring = floor < 0 ? fieldRing(room) : null;
  // A small room holds little: a tunnel's junction at most one thing, a
  // chamber a few (plans/large-rooms.md).
  const arch = floor < 0 ? null : roomTiles(seed, site, floor, room).archetype;
  const n = floor < 0 ? hrange(ring === 'near' ? 1 : 2, ring === 'outer' ? 5 : 3, seed, site, floor, room, 0xc000)
          : arch === 'tunnel' ? hrange(0, 1, seed, site, floor, room, 0xc000)
          : arch === 'chamber' ? hrange(1, 3, seed, site, floor, room, 0xc000)
          : hrange(2, 6, seed, site, floor, room, 0xc000);
  const used = new Set();      // tiles already holding something
  const choke = new Set();     // tiles a solid thing may never stand on
  const solids = new Set();    // solid placements so far
  const out = [];

  for (let slot = 0; slot < n; slot++) {
    const kind = pickKind(depth, h(seed, site, floor, room, slot, 0xc002));
    const solid = isSolidItem(kind);
    let start = h(seed, site, floor, room, slot, 0xc001) % (COLS * ROWS);
    let tile = -1;

    for (let tries = 0; tries < 12; tries++) {
      const t = freeFloorTile(grid, start, solid ? new Set([...used, ...choke]) : used);
      if (t < 0) break;
      if (!solid || keepsWayOut(grid, protect, solids, t)) { tile = t; break; }
      choke.add(t);                       // learned: nothing solid goes here
      start = (t + 1) % (COLS * ROWS);
    }
    if (tile < 0) continue;               // no legal spot for this one; skip it

    used.add(tile);
    if (solid) solids.add(tile);
    out.push({ slot, tile, kind });
  }

  if (contentsMemo.size > 512) contentsMemo.clear();
  contentsMemo.set(key, out);
  return out;
}

// What is inside a container, and where it lands when opened. Adjacent tiles,
// so opening a chest spills onto the floor you can already see.
export function insideOf(seed, site, floor, room, slot) {
  const here = contentsOf(seed, site, floor, room).find((c) => c.slot === slot);
  if (!here || !isContainer(here.kind)) return [];

  const { grid } = roomTiles(seed, site, floor, room);
  const depth = absDepth(floor);
  const n = hrange(0, 2, seed, site, floor, room, slot, 0xc100);
  const taken = new Set(contentsOf(seed, site, floor, room).map((c) => c.tile));
  const out = [];

  for (let i = 0; i < n; i++) {
    const tile = freeFloorTile(grid, h(seed, site, floor, room, slot, i, 0xc101) % (COLS * ROWS), taken);
    if (tile < 0) break;
    taken.add(tile);
    let kind = pickKind(depth, h(seed, site, floor, room, slot, i, 0xc102));
    if (isContainer(kind)) kind = 'trinket';        // no nested containers
    out.push({ slot, idx: i, tile, kind });
  }
  return out;
}
