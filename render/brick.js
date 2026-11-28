// L5 for the TrimUI Brick. Decides what to draw; the host (brick/host/main.c)
// does the pixels: an 8-bit canvas of colour numbers, scaled 3x into the
// framebuffer with the lamp applied as it goes. Reads everything, changes nothing.
//
// The pack is the same manifest the browser uses, and the cell choice is the
// same code (drawsFor, variantFor, glazeFor), so a room looks like itself on
// both. What differs is only how a tinted cell is made: here a cell is stored
// once as light/dark/clear and given two colour numbers when it is drawn.

import { roomTiles, FIELD_CAMP, COLS, ROWS, TILE, T } from '../core/gen.js';
import { UNITS, surface } from '../sim/state.js';
import { TONES } from '../core/palette.js';
import { drawsFor, shadeTone, variantFor, glazeFor } from './tileset.js';
import { visible, gridOf } from '../sim/room.js';
import { campStations } from '../core/camp.js';

export const HUD = 16;                       // world pixels above the room: 48 on the panel
export const W = COLS * TILE, H = ROWS * TILE + HUD;
const NAME = Object.fromEntries(Object.entries(T).map(([k, v]) => [v, k]));
const rgb = (h) => parseInt(h.slice(1), 16);

// The draft actors, until they join a sheet: ids 0..4 in the host's store.
const ACTOR = { down: 0, up: 1, right: 2, dog: 3, sentinel: 4 };
const ACTOR_TONE = {
  worker: { light: '#e5cba6', dark: '#2b2521' },
  dog: { light: '#c2836b', dark: '#3a1d14' },
  sentinel: { light: '#8a9472', dark: '#242822' },
};
const FIRST_CELL = 16;

// cells: { [sheetName]: { cols, rows, tile, data: Uint8Array } }, from .cells files.
// actors: the draft text art, as an array of 20-line cells.
export function createBrickRenderer(host, { pack = null, cells = {}, actors = [] } = {}) {
  host.canvas(W, H);

  // Colour numbers, handed out as colours are first used. 0 is black.
  const colours = new Map([['#000000', 0]]);
  host.palette(0, 0);
  const colour = (hex) => {
    let i = colours.get(hex);
    if (i === undefined) {
      i = colours.size;
      if (i > 255) throw new Error('palette full: 256 colours in use');
      colours.set(hex, i);
      host.palette(i, rgb(hex));
    }
    return i;
  };

  actors.forEach((rows, id) =>
    host.sprite(id, Uint8Array.from(rows.join(''), (ch) => (ch === '#' ? 1 : ch === '@' ? 2 : 0))));

  // Sheet cells, uploaded to the host the first time each is drawn.
  const cellIds = new Map();
  const cellId = (sheet, gx, gy) => {
    const key = `${sheet}:${gx}:${gy}`;
    let id = cellIds.get(key);
    if (id !== undefined) return id;
    const c = cells[sheet];
    if (!c || gx < 0 || gy < 0 || gx >= c.cols || gy >= c.rows) id = -1;
    else {
      id = FIRST_CELL + cellIds.size;
      const n = c.tile * c.tile, at = (gy * c.cols + gx) * n;
      host.sprite(id, c.data.slice(at, at + n));
    }
    cellIds.set(key, id);
    return id;
  };

  // One cell at a tile position, in a two-tone pair. False if there is no art.
  const cell = (sheet, gx, gy, tone, x, y) => {
    const id = cellId(sheet, gx, gy);
    if (id < 0) return false;
    host.blit(id, x, y, 0, colour(tone.light), colour(tone.dark));
    return true;
  };

  const FLAT = { FLOOR: '#2b2521', WALL: '#4a443f', RUBBLE: '#736d6a', SARC: '#b1afa8', NICHE: '#16130f',
                 STAIR_D: '#d77000', STAIR_U: '#e5cba6', GRASS: '#3d4a2a' };

  function room(s, tone) {
    const grid = gridOf(s);
    const at = (tx, ty) => (tx < 0 || ty < 0 || tx >= COLS || ty >= ROWS ? -1 : grid[ty * COLS + tx]);
    host.fill(0, HUD, W, H - HUD, 0);
    for (let ty = 0; ty < ROWS; ty++)
      for (let tx = 0; tx < COLS; tx++) {
        const t = grid[ty * COLS + tx], name = NAME[t] || 'FLOOR';
        const x = tx * TILE, y = HUD + ty * TILE;
        let drew = false;
        if (pack) {
          const same = (nx, ny) => { const o = at(nx, ny); return o === -1 || o === t; };
          const draws = drawsFor(pack, name, tx, ty, [
            same(tx, ty - 1), same(tx + 1, ty), same(tx, ty + 1), same(tx - 1, ty),
            same(tx - 1, ty - 1), same(tx + 1, ty - 1), same(tx + 1, ty + 1), same(tx - 1, ty + 1)]);
          for (const [sheet, gx, gy, shade, fixed] of draws || [])
            drew = cell(sheet, gx, gy, shadeTone(fixed || tone, shade), x, y) || drew;
        }
        if (!drew) host.fill(x, y, TILE, TILE, colour(FLAT[name] || FLAT.FLOOR));
      }
  }

  function things(s, tone) {
    for (const c of visible(s)) {
      const tx = c.tile % COLS, ty = (c.tile / COLS) | 0, x = tx * TILE, y = HUD + ty * TILE;
      const def = pack && pack.items && pack.items[c.kind];
      if (def) {
        const list = c.open && def.opened ? def.opened : def.cells;
        const [sheet, gx, gy] = variantFor(list, tx, ty);
        const fixed = def.tone || glazeFor(pack, c.kind, c.key);
        if (cell(sheet, gx, gy, shadeTone(fixed || tone, def.shade === undefined ? 1 : def.shade), x, y)) continue;
      }
      host.fill(x + 6, y + 6, TILE - 12, TILE - 12, colour('#e5cba6'));
    }
    if (surface(s) && s.room === FIELD_CAMP && pack && pack.stations)
      for (const st of campStations()) {
        const def = pack.stations[st.kind];
        if (!def) continue;
        const tx = st.tile % COLS, ty = (st.tile / COLS) | 0;
        const [sheet, gx, gy] = variantFor(def.cells, tx, ty);
        cell(sheet, gx, gy, def.tone || tone, tx * TILE, HUD + ty * TILE);
      }
  }

  function actor(id, x, y, flip, tone) {
    host.blit(id, x - 10, HUD + y - 14, flip ? 1 : 0, colour(tone.light), colour(tone.dark));
  }

  // The room's tiles are a function of its address and its grid (rubble breaks),
  // so they are drawn once into the canvas, kept by the host, and restored each
  // frame. Re-deriving 204 tiles a frame cost 19 ms of QuickJS on the Brick.
  let kept = '';
  function roomKey(s) {
    const g = gridOf(s);
    let h = 2166136261;
    for (let i = 0; i < g.length; i++) h = Math.imul(h ^ g[i], 16777619);
    return `${s.site}:${s.floor}:${s.room}:${h >>> 0}`;
  }

  // Draw a frame into the host's canvas. `hud(fill)` draws the band.
  function draw(s, hud) {
    const era = roomTiles(s.seed, s.site, s.floor, s.room).era;
    const tone = TONES[era.name] || TONES.Recent;
    const key = roomKey(s);
    if (key !== kept) { room(s, tone); host.keep(); kept = key; }
    else host.restore();
    things(s, tone);
    for (const f of s.foes) {
      const k = f.kind === 'sentinel' ? 'sentinel' : 'dog';
      actor(ACTOR[k], Math.round(f.x / UNITS), Math.round(f.y / UNITS), s.x < f.x, ACTOR_TONE[k]);
    }
    const x = Math.round(s.x / UNITS), y = Math.round(s.y / UNITS);
    const [id, flip] = [[ACTOR.up, 0], [ACTOR.right, 0], [ACTOR.down, 0], [ACTOR.right, 1]][s.facing] ?? [0, 0];
    actor(id, x, y, flip, ACTOR_TONE.worker);
    host.fill(0, 0, W, HUD, 0);
    if (hud) hud((x0, y0, w, h, hex) => host.fill(x0, y0, w, h, colour(hex)));
    host.lamp(surface(s) ? 0 : 1, x, HUD + y, 120, HUD);
  }

  return { draw, colours: () => colours.size, cells: () => cellIds.size };
}

// Read a .cells file (brick/build/pack-art.mjs) from an ArrayBuffer.
export function readCells(buf) {
  const b = new Uint8Array(buf), v = new DataView(buf);
  if (String.fromCharCode(b[0], b[1], b[2], b[3]) !== 'PMC1') throw new Error('not a .cells file');
  return { cols: v.getUint16(4, true), rows: v.getUint16(6, true), tile: v.getUint16(8, true), data: b.subarray(10) };
}

// The draft text art, as cells of 20 rows.
export function readActors(text) {
  const out = []; let cur = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!/^[#@.]{20}$/.test(line)) continue;
    cur.push(line);
    if (cur.length === 20) { out.push(cur); cur = []; }
  }
  return out;
}
