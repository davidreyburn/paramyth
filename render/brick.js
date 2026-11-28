// L5 for the TrimUI Brick. Decides what to draw; the host (brick/host/main.c)
// does the pixels: an 8-bit canvas of colour numbers, scaled 3x into the
// framebuffer with the lamp applied as it goes. Reads everything, changes nothing.
//
// The pack is the same manifest the browser uses, and the cell choice is the
// same code (drawsFor, variantFor, glazeFor), so a room looks like itself on
// both. What differs is only how a tinted cell is made: here a cell is stored
// once as light/dark/clear and given two colour numbers when it is drawn.

import { roomTiles, floorCount, floorPlan, fieldPlan, GW, FIELD_CAMP, COLS, ROWS, TILE, T, solidTile, gw, gh, boxOf } from '../core/gen.js';
import { UNITS, surface, MAX_HP, saying, px, lampVec, friendly, swingPhase, dodgePhase, dodgeTable, FADE_TICKS, POP_TICKS, REMAINS_FADE } from '../sim/state.js';
import { FOE } from '../core/foes.js';
import { blastOf } from '../core/items.js';
import { liveBlasts, capsHere } from '../sim/blast.js';
import { steer } from '../sim/space.js';
import { h } from '../core/addr.js';
import { TONES, P, SURFACE_LIFT, LIGHT_BANDS, LIGHT_BEYOND, FLICKER, LAMP_BACK } from '../core/palette.js';
import { drawsFor, shadeTone, variantFor, glazeFor } from './tileset.js';
import { visible, gridOf, containerItems, roomView } from '../sim/room.js';
import { campStations } from '../core/camp.js';
import { prompt } from '../sim/prompt.js';
import { hitBox, carriedBulk, tier, PACK_COLS, PACK_ROWS, CONT_COLS, CONT_ROWS, STASH_COLS, STASH_ROWS, BULK_BUDGET, STASH_SLOTS } from '../sim/carry.js';
import { itemValue, viewOf, leadFor, placeLabel, atPlace, nameFor, nameTier, APPRAISAL_FEE, leads, placeHere } from '../sim/record.js';
import { WEAR_ADJ } from '../core/names.js';
import { SLOTS, bulkOf } from '../core/items.js';

export const HUD = 16;                       // world pixels above the room: 48 on the panel
export const W = COLS * TILE, H = ROWS * TILE + HUD;
const NAME = Object.fromEntries(Object.entries(T).map(([k, v]) => [v, k]));
const rgb = (h) => parseInt(h.slice(1), 16);

// The draft actors, until they join a sheet: ids 0..4 in the host's store.
const ACTOR = { down: 0, up: 1, right: 2, dog: 3, sentinel: 4, shambler: 15 };
// Walk frames (cells 5..12 of the drafts): two per facing for the Worker, a
// stride for the dog, a step for the Sentinel. Alternated every 8 ticks, as
// render/canvas.js steps a sprite's walk.
const WALK = { [ACTOR.down]: [5, 6], [ACTOR.up]: [7, 8], [ACTOR.right]: [9, 10], [ACTOR.dog]: [11, ACTOR.dog], [ACTOR.sentinel]: [12, ACTOR.sentinel], [ACTOR.shambler]: [16, ACTOR.shambler] };
const RAISED = 17;                    // the shambler's wind-up: arms up
const ACTOR_TONE = {
  worker: { light: '#e5cba6', dark: '#2b2521' },
  dog: { light: '#c2836b', dark: '#3a1d14' },
  sentinel: { light: '#8a9472', dark: '#242822' },
  shambler: { light: '#8a7a8a', dark: '#2a1a2a' },
};
// The camp's keepers, drawn as people (drafts 13 and 14); the stash stays the
// pack's gold chest. Their tones are their own, like timber and glaze.
const KEEPER = {
  quartermaster: { id: 13, tone: { light: '#cbb48a', dark: '#3d3425' } },
  appraiser: { id: 14, tone: { light: '#a8b49a', dark: '#30382b' } },
};
const FIRST_CELL = 64;                // sprite ids below are the drafts' (actors, keepers, shamblers)

// cells: { [sheetName]: { cols, rows, tile, data: Uint8Array } }, from loadSheets().
// actors: the draft text art, as an array of 20-line cells.
// fonts: { label, status, body, title }, each { id, w, h } as host.font() returned.
export function createBrickRenderer(host, { pack = null, cells = {}, actors = [], fonts = null } = {}) {
  host.canvas(W, H);
  // The lamp's palette rows, from the browser's own constants: each band adds
  // its warm colour (the 'lighter' pass) and then darkens (the dark pass).
  LIGHT_BANDS.forEach((b, i) => host.band(i, (b.warm[0] << 16) | (b.warm[1] << 8) | b.warm[2],
    Math.round(b.warm[3] * 256), Math.round((1 - b.dark) * 256)));
  host.band(3, 0, 0, Math.round((1 - LIGHT_BEYOND) * 256));   // beyond the lamp: unlit
  host.band(4, 0, 0, 256);                                      // daylight: the tile's own colour
  host.band(5, 0, 0, 56);                                       // behind a screen: the browser's 22%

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

  // Interface colours live at 192 and up, which the host never lights or
  // darkens: a menu is read, not seen by lamplight.
  const uiColours = new Map();
  const ui = (hex) => {
    let i = uiColours.get(hex);
    if (i === undefined) {
      i = 192 + uiColours.size;
      if (i > 255) throw new Error('interface palette full');
      uiColours.set(hex, i);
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
                 STAIR_D: '#d77000', STAIR_U: '#e5cba6', GRASS: '#3d4a2a',
                 BANK: '#4a5a30', OUTCROP: '#6b655e', RUIN: '#8a857a', FENCE: '#6b4a24',
                 TRACK: '#7a6a4f', ROOF: '#6b4530', FACADE: '#9a907e', DOOR: '#6b4a24', COPSE: '#3e5428',
                 ROT: '#6a0a32', DEEPROT: '#2a0614', VOID: '#000000' };

  function room(s, tone) {
    const grid = gridOf(s), W_ = gw(grid), H_ = gh(grid);
    // The ground an overlay or a connected solid stands on: grass on the
    // Field, floor below and in the camp.
    const ground = roomTiles(s.seed, s.site, s.floor, s.room).archetype === 'field' ? 'GRASS' : 'FLOOR';
    const at = (tx, ty) => (tx < 0 || ty < 0 || tx >= W_ || ty >= H_ ? -1 : grid[ty * W_ + tx]);
    // Into the room surface, the room's own size, in room pixels: drawn once,
    // and the camera's window copied out of it every frame (plans/large-rooms.md).
    host.room(W_ * TILE, H_ * TILE);
    host.target(1);
    host.fill(0, 0, W_ * TILE, H_ * TILE, 0);
    for (let ty = 0; ty < H_; ty++)
      for (let tx = 0; tx < W_; tx++) {
        const t = grid[ty * W_ + tx], name = NAME[t] || 'FLOOR';
        const x = tx * TILE, y = ty * TILE;
        let drew = false;
        if (pack) {
          // Rot frays into grass, not against stone: for rot, a solid neighbour is more rot.
          const same = (nx, ny) => { const o = at(nx, ny); return o === -1 || o === t || (t === T.ROT && o >= 0 && solidTile(o)); };
          // A solid standing in the rot stands on rot, not on a halo of grass.
          const rotted = [at(tx, ty - 1), at(tx + 1, ty), at(tx, ty + 1), at(tx - 1, ty)].filter((o) => o === T.ROT).length >= 2;
          const under = rotted && t !== T.ROT ? 'ROT' : ground;
          const draws = drawsFor(pack, name, tx, ty, [
            same(tx, ty - 1), same(tx + 1, ty), same(tx, ty + 1), same(tx - 1, ty),
            same(tx - 1, ty - 1), same(tx + 1, ty - 1), same(tx + 1, ty + 1), same(tx - 1, ty + 1)], under);
          for (const [sheet, gx, gy, shade, fixed] of draws || [])
            drew = cell(sheet, gx, gy, shadeTone(fixed || tone, shade), x, y) || drew;
        }
        if (!drew) host.fill(x, y, TILE, TILE, colour(FLAT[name] || FLAT.FLOOR));
      }
    // Scars: where a cap broke furniture. Part of the kept room, like the floor.
    const def = pack && pack.decals && pack.decals.scar;
    if (def) for (const tile of roomView(s).scars) {
      const tx = tile % W_, ty = (tile / W_) | 0;
      const [sheet, gx, gy] = variantFor(def.cells, tx, ty);
      cell(sheet, gx, gy, shadeTone(def.tone || tone, def.shade === undefined ? 1 : def.shade), tx * TILE, ty * TILE);
    }
    host.target(0);
  }

  function things(s, tone) {
    for (const c of visible(s)) {
      const W_ = gw(gridOf(s)), tx = c.tile % W_, ty = (c.tile / W_) | 0, x = OX + tx * TILE, y = OY + ty * TILE;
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
        const tx = st.tile % gw(gridOf(s)), ty = (st.tile / gw(gridOf(s))) | 0;
        const keeper = KEEPER[st.kind];
        if (keeper && actors[keeper.id]) {
          host.blit(keeper.id, OX + tx * TILE, OY + ty * TILE, 0, colour(keeper.tone.light), colour(keeper.tone.dark));
          continue;
        }
        const def = pack.stations[st.kind];
        if (!def) continue;
        const [sheet, gx, gy] = variantFor(def.cells, tx, ty);
        cell(sheet, gx, gy, def.tone || tone, OX + tx * TILE, OY + ty * TILE);
      }
  }

  function actor(id, x, y, flip, tone) {
    host.blit(id, OX + x - 10, OY + y - 14, flip ? 1 : 0, colour(tone.light), colour(tone.dark));
  }

  // The camera, and the offset from room pixels to the screen's canvas: set
  // each frame by draw(). For a one-screen room it is (0, HUD), as always.
  let camX = 0, camY = 0, OX = 0, OY = HUD;

  // --- the world's moving parts: the browser's, as sprites and dither ------------
  // Every one is a function of the state (mode, modeAt, tick), so two draws of
  // one state are the same picture, as render/canvas.js promises.
  const dot = (x, y, hex) => host.fill(x, y, 1, 1, colour(hex));
  const outline = (x, y, w, hh, hex) => {
    const c = colour(hex);
    host.fill(x, y, w, 1, c); host.fill(x, y + hh - 1, w, 1, c); host.fill(x, y, 1, hh, c); host.fill(x + w - 1, y, 1, hh, c);
  };
  // A sprite whose feet stay put while it is squashed or stretched.
  const stand = (id, x, y, w, hh, flip, tone, level = 16) =>
    host.blitEx(id, OX + x - (w >> 1), OY + y + 6 - hh, w, hh, flip ? 1 : 0, colour(tone.light), colour(tone.dark), level);

  // Spores over the rot: pale-green motes rising from about one rotten tile in
  // six, each on its own beat. The palette's one cold-bright colour, drawn in
  // the interface band so no lamp dims it: fungal light, which should read as
  // wrong from across a room (design/palette.md). A function of the tick.
  function spores(s) {
    if (s.floor >= 0) return;
    const g = gridOf(s), c = ui(P.spore), W_ = gw(g);
    for (let i = 0; i < g.length; i++) {
      if (g[i] !== T.ROT) continue;
      const k = h(s.seed, i, 0x5b0e);
      if (k % 6) continue;
      const life = 48, age = (s.tick + (k >> 3)) % life;
      const x = OX + (i % W_) * TILE + 4 + ((k >> 7) % 12) + (((age >> 3) + (k >> 11)) % 3) - 1;
      const y = OY + ((i / W_) | 0) * TILE + 16 - (age >> 1);
      if (age < life - 4) host.fill(x, y, 1, 1, c);
    }
  }

  // Your remains: a faint verdigris disc that breathes, dithered, fading when emptied.
  function auras(s) {
    for (const r of s.remains) {
      if (r.gone || r.site !== s.site || r.floor !== s.floor || r.room !== s.room) continue;
      const W_ = gw(gridOf(s)), cx = OX + (r.tile % W_) * TILE + (TILE >> 1), cy = OY + ((r.tile / W_) | 0) * TILE + (TILE >> 1);
      let level = 3 + (((s.tick / 24) | 0) % 3);
      if (r.fadeAt) level = Math.max(0, Math.round(level * (1 - (s.tick - r.fadeAt) / REMAINS_FADE)));
      if (!level) continue;
      for (let y = -14; y <= 14; y++) {
        const half = Math.floor(Math.sqrt(196 - y * y));
        host.dither(cx - half, cy + y, half * 2 + 1, 1, colour(P.verdigris), level);
      }
    }
  }

  // A set cap blinks, faster as the fuse runs down.
  function charges(s) {
    for (const c of capsHere(s)) {
      const def = blastOf(c.kind); if (!def) continue;
      const age = s.tick - c.at, left = def.fuse - age;
      const on = left <= 12 ? (age & 1) === 0 : ((age >> 3) & 1) === 0;
      const x = OX + Math.round(px(c.x)), y = OY + Math.round(px(c.y));
      host.fill(x - 2, y - 2, 5, 5, 0);
      host.fill(x - 1, y - 1, 3, 3, colour(on ? P.ember : P.lanternDeep));
    }
  }

  // The telegraph (plans/foe-behaviour.md, step 3), with the sprite in place of
  // the glyph: asleep dim; circling in its own colour; the CROUCH squashed and
  // ember with the line it will spring along dotted out; the dash stretched
  // along its line; recovery flat and dull; a stagger shuddering and pale.
  function foes(s) {
    for (const f of s.foes) {
      const def = FOE[f.kind], k = ACTOR[f.kind] !== undefined && f.kind !== 'down' ? f.kind : 'dog';
      const art = pack && pack.foes && pack.foes[f.kind];
      const age = s.tick - f.modeAt;
      const crouch = f.mode === 'lunge' && def && age < def.lungeWindup;
      const dash = f.mode === 'lunge' && !crouch, stagger = f.mode === 'stagger';
      let w = 20, hh = 20, light = (art && art.tone) || ACTOR_TONE[k].light;
      if (f.mode === 'asleep') light = '#6b6357';
      else if (crouch) { w = 26; hh = 13; light = P.ember; }
      else if (dash) { const alongX = Math.abs(f.aimX - f.x) >= Math.abs(f.aimY - f.y); w = alongX ? 29 : 16; hh = alongX ? 16 : 29; light = P.ember; }
      else if (f.mode === 'recover') { hh = 17; light = '#8f6a58'; }
      else if (stagger) light = P.parchment;
      const x = Math.round(px(f.x)) + (stagger ? ((s.tick & 1) ? 1 : -1) : 0), y = Math.round(px(f.y));
      if (crouch) {
        const x0 = Math.round(px(f.x)), y0 = Math.round(px(f.y)), x1 = Math.round(px(f.aimX)), y1 = Math.round(px(f.aimY));
        const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
        for (let d = 8; d < n; d += 6) dot(OX + x0 + Math.round(((x1 - x0) * d) / n), OY + y0 + Math.round(((y1 - y0) * d) / n), P.lanternDeep);
      }
      const facingLeft = dash ? f.aimX < f.x : s.x < f.x;
      // Moving modes stride, each foe off its own beat so a pack does not march.
      let id = ACTOR[k];
      // A shambler's wind-up is its own drawing, arms raised, not a squash.
      if (k === 'shambler' && crouch) { w = 20; hh = 20; id = RAISED; }
      else if ((f.mode === 'circle' || dash) && WALK[id]) {
        let beat = 0; for (const ch of String(f.id)) beat = (beat * 31 + ch.charCodeAt(0)) >>> 0;
        id = WALK[id][((s.tick >> (dash ? 2 : 3)) + beat) & 1];
      }
      stand(id, x, y, w, hh, facingLeft, { light, dark: ACTOR_TONE[k].dark });
    }
  }

  // Where something died: a one-pixel ring growing from the spot, whole for
  // half its life and then every other pixel, in the kind's colour.
  function pops(s) {
    for (const p of s.pops) {
      const age = s.tick - p.at;
      if (age < 0 || age >= POP_TICKS) continue;
      const art = pack && pack.foes && pack.foes[p.kind];
      const hex = (art && art.pop) || P.rot;
      const cx = OX + Math.round(px(p.x)), cy = OY + Math.round(px(p.y)), r = 2 + age * 2, broken = age >= POP_TICKS / 2;
      let x = r, y = 0, err = 1 - r, i = 0;
      const put = (dx, dy) => { if (!broken || (i++ & 1) === 0) dot(cx + dx, cy + dy, hex); };
      while (x >= y) {
        put(x, y); put(y, x); put(-y, x); put(-x, y); put(-x, -y); put(-y, -x); put(y, -x); put(x, -y);
        y++;
        if (err < 0) err += 2 * y + 1; else { x--; err += 2 * (y - x) + 1; }
      }
    }
  }

  // The swing: drawn for exactly the ticks its hitbox is live.
  function swing(s) {
    if (swingPhase(s) !== 'active') return;
    const b = hitBox(s);
    const x0 = Math.round(px(b.x0)), y0 = Math.round(px(b.y0)), w = Math.round(px(b.x1)) - x0, hh = Math.round(px(b.y1)) - y0;
    host.dither(OX + x0, OY + y0, w, hh, colour(P.parchment), 5);
    outline(OX + x0, OY + y0, w, hh, P.parchment);
  }

  // The blast: its box for exactly the ticks it hurts, bright, then thinning.
  function blasts(s) {
    for (const b of liveBlasts(s)) {
      const age = s.tick - b.at;
      const x0 = Math.round(px(b.x - b.r)), y0 = Math.round(px(b.y - b.r)), w = Math.round(px(2 * b.r));
      host.dither(OX + x0, OY + y0, w, w, colour(P.ember), age < 2 ? 10 : Math.max(2, 6 - ((age - 2) >> 1)));
      outline(OX + x0, OY + y0, w, w, age < 2 ? P.parchment : P.ember);
    }
  }

  // You. The roll leaves two dithered afterimages where you were 3 and 6 ticks
  // ago and a few flecks along the path; while the i-frames last you lean
  // along the roll, and upright again is the tell that you can be hit.
  function player(s) {
    const x = Math.round(px(s.x)), y = Math.round(px(s.y));
    const [id, flip] = [[ACTOR.up, 0], [ACTOR.right, 0], [ACTOR.down, 0], [ACTOR.right, 1]][s.facing] ?? [0, 0];
    const phase = dodgePhase(s);
    if (phase) {
      const d = s.dodge, tab = dodgeTable(d), t = s.tick - d.at;
      const back = (n) => { let v = 0; for (let k = Math.max(0, t - n); k < t; k++) v += tab.speeds[k] || 0; return v; };
      const [ux, uy] = steer(d.dx * 256, d.dy * 256, 256);
      for (const [n, level] of [[6, 4], [3, 7]]) {
        const dist = back(n);
        if (!dist) continue;
        stand(id, Math.round(px(s.x) - (ux * dist) / 256), Math.round(px(s.y) - (uy * dist) / 256), 20, 20, flip, ACTOR_TONE.worker, level);
      }
      const span = back(8);
      for (let i = 0; i < 6; i++) {
        const along = h(s.seed, d.at, i, 0xd0d6e) % Math.max(1, span), side = (h(s.seed, d.at, i, 0xd0d6f) % 7) - 3;
        if (((s.tick + i) & 1) === 0)
          dot(OX + Math.round(px(s.x) - (ux * along) / 256 + (uy * side) / 256), OY + Math.round(px(s.y) - (uy * along) / 256 - (ux * side) / 256), P.parchment);
      }
    }
    let w = 20, hh = 20, body = id, bob = 0;
    if (phase === 'roll') { const alongX = Math.abs(s.dodge.dx) >= Math.abs(s.dodge.dy); w = alongX ? 27 : 16; hh = alongX ? 16 : 27; }
    else if (s.moving && WALK[id]) { const step = (s.tick >> 3) & 1; body = WALK[id][step]; bob = step; }
    stand(body, x, y - bob, w, hh, flip, ACTOR_TONE.worker);
  }

  // Arriving on a floor: the room resolves out of black through the dither.
  function fade(s) {
    const age = s.tick - (s.arrivedAt ?? -FADE_TICKS);
    if (age < 0 || age >= FADE_TICKS) return;
    const level = Math.ceil(16 * (1 - age / FADE_TICKS));
    if (level > 0) host.dither(0, HUD, W, H - HUD, 0, level);
  }

  // The lamp, exactly as render/canvas.js drawLight decides it: an egg aimed
  // where the simulation has eased it (s.lampDir), s.lamp in radius, breathing
  // by FLICKER.pulse and crumbling at its edge by FLICKER.edge, both keyed to
  // the tick. The host lays it on 4x4 blocks and chooses each pixel's row.
  function lamp(s) {
    if (s.screen && fonts) return host.lamp(2, 0, 0, 0, 0, 0, 0, 0, 0, HUD);
    if (surface(s)) return host.lamp(0, 0, 0, 0, 0, 0, 0, 0, 0, HUD);
    const chunk = (s.tick / (60 / FLICKER.hz)) | 0;
    const pulse = 1 + ((h(chunk, 0x11) % 201) / 100 - 1) * FLICKER.pulse;
    const [fx, fy] = lampVec(s.lampDir);
    host.lamp(1, OX + px(s.x), OY + px(s.y), px(s.lamp) * pulse, fx, fy, LAMP_BACK, chunk, FLICKER.edge, HUD);
  }

  // The room's tiles are a function of its address and its grid (rubble breaks),
  // so they are drawn once into the canvas, kept by the host, and restored each
  // frame. Re-deriving 204 tiles a frame cost 19 ms of QuickJS on the Brick.
  let kept = '';
  function roomKey(s) {
    const g = gridOf(s);
    let h = 2166136261;
    for (let i = 0; i < g.length; i++) h = Math.imul(h ^ g[i], 16777619);
    return `${s.site}:${s.floor}:${s.room}:${h >>> 0}:${roomView(s).scars.size}`;
  }

  // Draw a frame into the host's canvas. `hud(fill)` draws the band.
  // opts: { hud } for a test band, or { map: Set of places seen } for the map.
  function draw(s, opts = {}) {
    const hud = typeof opts === 'function' ? opts : opts.hud;
    const era = roomTiles(s.seed, s.site, s.floor, s.room).era;
    const tone = TONES[era.name] || TONES.Recent;
    const key = roomKey(s);
    // Above ground the room's own pair is lifted toward day, as the browser
    // does; things keep their colours (core/palette.js, SURFACE_LIFT).
    if (key !== kept) { room(s, shadeTone(tone, surface(s) ? SURFACE_LIFT : 1)); kept = key; }
    // The camera: centred on you and held inside the room; a room the size of
    // the screen never moves it. A room smaller than the screen sits centred.
    const g = gridOf(s), RWp = gw(g) * TILE, RHp = gh(g) * TILE, VW = W, VH = H - HUD;
    const want = (p, room, view) => room <= view ? -((view - room) >> 1) : Math.max(0, Math.min(room - view, Math.round(p) - (view >> 1)));
    camX = want(px(s.x), RWp, VW); camY = want(px(s.y), RHp, VH);
    OX = -camX; OY = HUD - camY;
    host.restore(camX, camY, HUD);
    auras(s);
    things(s, tone);
    spores(s);
    charges(s);
    foes(s);
    pops(s);
    swing(s);
    blasts(s);
    player(s);
    fade(s);
    const x = Math.round(px(s.x)), y = Math.round(px(s.y));
    host.fill(0, 0, W, HUD, 0);
    if (hud) hud((x0, y0, w, h, hex) => host.fill(x0, y0, w, h, ui(hex)));
    else if (fonts) band(s, era);
    if (fonts && opts.map) { floorMap(s, opts.map); host.lamp(2, 0, 0, 0, 0, 0, 0, 0, 0, HUD); return; }
    if (fonts) { toast(s); screen(s, tone); }
    lamp(s);
  }

  // --- interface -----------------------------------------------------------------
  // Sizes are Brick Radio's, approved in the hand: at 3x, 20/14/11/9 world
  // pixels are 60/42/33/27 on the panel against Radio's 60/42/32/28.
  const C = {
    panel: '#0c0b09', rule: '#3d372f', plate: '#191714', plateOn: '#2e2921', edge: '#332d26',
    text: '#e5cba6', bone: '#b1afa8', dim: '#6b6357', faint: '#4a443c', label: '#9d9284',
    lamp: '#d77000', hp: '#c2836b', hpGone: '#2a2622', warn: '#c2836b', lead: '#b09a63',
    read: '#9aa87e', unread: '#7d7060',
  };
  // A name's colour is the worth band this Worker can see (sim/record.js nameTier).
  const TIER = { plain: '#b1afa8', unread: '#e5cba6', crude: '#8a8580', made: '#ece6d8', green: '#8fbf6a',
                 blue: '#78a4dc', violet: '#b48ad4', sigil: '#f0c63c', named: '#e8893a' };
  const cap = (w) => String(w).replace(/^./, (c) => c.toUpperCase());
  const len = (str) => [...String(str)].length;
  const say = (f, x, y, str, hex, max) => host.text(fonts[f].id, x, y, String(str), ui(hex), max);
  const sayMid = (f, y, str, hex, cx = W >> 1, max = W - 8) => {
    const w = Math.min(len(str) * fonts[f].w, max);
    return say(f, cx - (w >> 1), y, str, hex, max);
  };
  const sayRight = (f, xr, y, str, hex) => say(f, xr - len(str) * fonts[f].w, y, str, hex);
  const box = (x, y, w, h, bg, line) => {
    host.fill(x, y, w, h, ui(bg));
    if (!line) return;
    host.fill(x, y, w, 1, ui(line)); host.fill(x, y + h - 1, w, 1, ui(line));
    host.fill(x, y, 1, h, ui(line)); host.fill(x + w - 1, y, 1, h, ui(line));
  };

  // The band above the room: health, the load, and where you are.
  function band(s, era) {
    const f = fonts.status, y = (HUD - f.h) >> 1;
    let x = 4;
    if (!friendly(s)) {                       // no health where nothing can hurt you
      for (let k = 0; k < MAX_HP; k++) host.fill(x + k * 5, 5, 3, 6, ui(k < s.hp ? C.hp : C.hpGone));
      x += MAX_HP * 5 + 6;
    }
    const bulk = carriedBulk(s), t = tier(bulk);
    say('status', x, y, `${bulk}/${BULK_BUDGET} ${t}`, t === 'overloaded' ? C.warn : t === 'laden' ? C.bone : C.dim);
    const where = s.floor < 0
      ? (s.room === FIELD_CAMP ? 'the camp' : 'the Field')
      : `${era.name} \u00b7 ${s.floor + 1}/${floorCount(s.seed, s.site)}`;
    sayRight('status', W - 4, y, where, C.dim);
  }

  // One line over the bottom of the room: what the button does here, or what
  // just happened.
  function toast(s) {
    if (s.screen) return;
    const p = saying(s) || prompt(s);
    if (!p || !p.text) return;
    const f = fonts.body, w = Math.min(len(p.text) * f.w + 16, W - 8), x = (W - w) >> 1, y = H - f.h - 14;
    box(x, y, w, f.h + 6, C.panel, p.refuse ? '#9a5140' : C.faint);
    sayMid('body', y + 3, p.text, p.refuse ? C.warn : C.text, W >> 1, w - 12);
  }

  // --- the screens: the same grids as the browser, in Brick sizes ------------------
  const CELL = 24, PLATE = 22, ICON = 20, PAD = 6;
  function plate(x, y, ref, idx, tone, on) {
    box(x, y, PLATE, PLATE, on ? C.plateOn : C.plate, on ? C.lamp : C.edge);
    const kind = ref && (ref.kind || ref);
    if (!kind) return;
    const def = pack && pack.items && pack.items[kind];
    if (def) {
      const [sheet, gx, gy] = variantFor(def.cells, idx, 0);
      const tn = def.tone || glazeFor(pack, kind, ref.key) || tone;
      const id = cellId(sheet, gx, gy);
      if (id >= 0) { host.blit(id, x + 1, y + 1, 0, ui(tn.light), ui(tn.dark)); return; }
    }
    host.fill(x + 7, y + 7, PLATE - 14, PLATE - 14, ui(C.text));
  }
  function panel(x, y, cols, rows, title, items, tone, active) {
    const tf = fonts.label, w = cols * CELL + PAD * 2, h = rows * CELL + PAD * 2 + tf.h;
    box(x, y, w, h, C.panel, C.rule);
    say('label', x + PAD, y + 3, title, C.label, w - PAD * 2);
    for (let i = 0; i < cols * rows; i++)
      plate(x + PAD + (i % cols) * CELL, y + PAD + tf.h + ((i / cols) | 0) * CELL, items[i], i, tone, i === active);
    return { w, h };
  }

  function screen(s, tone) {
    if (!s.screen) return;
    // The room stays faintly in view behind a screen: draw() puts every world
    // pixel in the lamp's darkest band (16%), as the browser darks it to 22%.
    if (s.screen === 'status') return statusPage(s);
    const sf = fonts.status, lh = sf.h;
    const isStash = s.screen === 'stash', isAppraiser = s.screen === 'appraiser', isPack = s.screen === 'pack';
    const two = s.screen === 'container' || isStash;
    const cont = s.screen === 'container' ? containerItems(s, s.screenKey) : isStash ? s.stash : [];
    const lCols = isStash ? STASH_COLS : CONT_COLS, lRows = isStash ? STASH_ROWS : CONT_ROWS;
    const contW = lCols * CELL + PAD * 2, packW = PACK_COLS * CELL + PAD * 2;
    const total = two ? contW + 8 + packW : packW;
    const x0 = (W - total) >> 1;
    const ROW = isPack ? 36 : 0;
    const panelH = (two ? Math.max(lRows, PACK_ROWS) : PACK_ROWS) * CELL + PAD * 2 + fonts.label.h;
    const cardH = fonts.body.h + lh + 4;
    const block = cardH + 6 + ROW + panelH + 3 + fonts.label.h;
    const info = HUD + Math.max(2, (H - HUD - block) >> 1), y0 = info + cardH + 6;
    box(4, info - 2, W - 8, cardH + 2, C.panel, null);

    if (two) {
      const title = isStash ? `STASH \u00b7 ${cont.length}/${STASH_SLOTS}`
                  : cont.length ? `INSIDE \u00b7 ${cont.length} left` : 'INSIDE \u00b7 empty';
      panel(x0, y0, lCols, lRows, title, cont, tone, s.side === 0 ? s.cur : -1);
    }
    const px = two ? x0 + contW + 8 : x0, bulk = carriedBulk(s);
    if (isPack) {
      const pitch = Math.floor(packW / SLOTS.length), rx = px + ((packW - pitch * SLOTS.length) >> 1);
      box(px, y0, packW, ROW, C.panel, C.rule);
      const NAMES = { weapon: 'WEAP', tool: 'TOOL', armor: 'ARMR', helm: 'HELM', accessory: 'ACCS' };
      for (const [i, slot] of SLOTS.entries()) {
        const cx = rx + i * pitch + (pitch >> 1), on = s.side === 2 && s.cur === i;
        sayMid('label', y0 + 2, NAMES[slot], on ? C.lamp : C.dim, cx);
        plate(cx - (PLATE >> 1), y0 + 2 + fonts.label.h, s.equipped[slot], i, tone, on);
      }
    }
    const p = panel(px, y0 + ROW,
      PACK_COLS, PACK_ROWS,
      isAppraiser ? `APPRAISER \u00b7 ${s.scrap} scrap` : `PACK \u00b7 ${bulk}/${BULK_BUDGET} ${tier(bulk).toUpperCase()}`,
      s.carried, tone, s.side === 1 ? s.cur : -1);

    const hint = isStash ? 'A move \u00b7 Y move all \u00b7 B close'
               : isAppraiser ? `A appraise, ${APPRAISAL_FEE} scrap \u00b7 B close`
               : two ? (s.side === 0 ? 'A take \u00b7 Y take all \u00b7 B close' : 'A put down \u00b7 Y put all down \u00b7 B close')
               : s.side === 2 ? 'A unequip \u00b7 \u2193 pack \u00b7 Select status \u00b7 B close'
               : 'A equip \u00b7 Y put all down \u00b7 \u2191 gear \u00b7 Select status';
    sayMid('label', Math.min(H - fonts.label.h - 1, y0 + ROW + p.h + 3), hint, C.dim);

    // What the cursor is on, in two lines (plans/item-names.md): its name in
    // the colour of the worth this Worker can see, then weight, price, mark and
    // the wear that can be read. `~` is an estimate.
    const under = s.side === 0 ? cont[s.cur] : s.side === 2 ? s.equipped[SLOTS[s.cur]] : s.carried[s.cur];
    if (s.side === 2 && !under) sayMid('body', info, `${cap(SLOTS[s.cur])} — empty`, C.dim);
    if (under && under.kind) {
      const v = viewOf(s, under.key, under.kind), val = itemValue(s, under);
      sayMid('body', info, v.name, TIER[nameTier(s, under.kind, under.key)] || C.text);
      const glyph = (id) => (pack && pack.marks && pack.marks[id]) || v.mark.glyph;
      const slot = v.mark.state === 'read' ? `[${glyph(v.mark.sigil)}]` : v.mark.state === 'unread' ? '[?]'
                 : v.mark.state === 'effaced' ? '[—]' : '';
      const wearAdj = Object.fromEntries(WEAR_ADJ);
      const worn = v.wear.filter((w) => w.legible).map((w) => wearAdj[w.cat]);
      if (v.wear.some((w) => !w.legible)) worn.push('?');
      const line = [`${bulkOf(under.kind)} bulk`, `${v.full ? '' : '~'}${val} scrap`, slot, worn.join(', ')].filter(Boolean).join(' · ');
      sayMid('status', info + fonts.body.h + 1, line, C.bone);
    }
  }

  function statusPage(s) {
    const f = fonts.status, lh = f.h + 1, x = 10, y = HUD + 6, w = W - 20;
    box(x, y, w, H - HUD - 12, C.panel, C.rule);
    say('body', x + 8, y + 4, 'WORKER', C.text);
    say('status', x + 8 + 7 * fonts.body.w, y + 4 + fonts.body.h - f.h, 'the Company\u2019s, for now', C.dim);
    const bulk = carriedBulk(s);
    const wielding = s.equipped.weapon ? nameFor(s, s.equipped.weapon.kind, s.equipped.weapon.key) : 'fists';
    const worn = SLOTS.filter((k) => k !== 'weapon' && s.equipped[k]).map((k) => nameFor(s, s.equipped[k].kind, s.equipped[k].key));
    const left = [['might', s.stats.might], ['swift', s.stats.swift], ['vigor', s.stats.vigor],
                  ['lore', s.stats.lore], ['insight', s.stats.insight], ['charm', s.stats.charm]];
    const right = [['health', `${s.hp}/${MAX_HP}`], ['scrap', s.scrap], ['bulk', `${bulk}/${BULK_BUDGET} ${tier(bulk)}`],
                   ['deaths', s.deaths || 0], ['rooms', s.moves], ['records', s.known.length]];
    const top = y + fonts.body.h + 10;
    const col = (rows, cx, vx) => rows.forEach(([k, v], i) => {
      say('status', cx, top + i * lh, k.toUpperCase(), C.dim);
      say('status', vx, top + i * lh, v, C.bone);
    });
    col(left, x + 8, x + 8 + 8 * f.w);
    col(right, x + 8 + 17 * f.w, x + 8 + 25 * f.w);
    const yy = top + 6 * lh + 6;
    say('status', x + 8, yy, 'WIELDING', C.dim); say('status', x + 8 + 9 * f.w, yy, wielding, C.bone, w - 16 - 9 * f.w);
    say('status', x + 8, yy + lh, 'WEARING', C.dim); say('status', x + 8 + 9 * f.w, yy + lh, worn.length ? worn.join(', ') : 'nothing', C.bone, w - 16 - 9 * f.w);
    sayMid('status', yy + lh * 2 + 8, 'Insight reads the mark, Lore the origin,', C.faint);
    sayMid('status', yy + lh * 3 + 8, 'Swift the wear. None moves yet.', C.faint);
    sayMid('label', H - fonts.label.h - 10, 'Select pack \u00b7 B close', C.dim);
  }

  // The floor map (Select): this floor's rooms on their grid. A room you have
  // been in is a miniature of its walls with its stairs marked; one you have
  // not is an outline and a question; yours is lit, with you on it; a room a
  // lead of yours points to is starred. The room behind is dimmed, as for a screen.
  function floorMap(s, seen) {
    const plan = s.floor < 0 ? fieldPlan(s.seed, s.site) : floorPlan(s.seed, s.site, s.floor);
    const K = 3, RW = COLS * K, RH = ROWS * K, GAP = 12, w = plan.w || GW;
    // A window of the floor, centred on you: the Field is 9 x 7 rooms, and a
    // whole-floor map would be 500 pixels wide on a 340-pixel canvas.
    const total = Math.max(...plan.cells.map((c) => (c / w) | 0)) + 1;
    const VW = Math.min(w, 5), VH = Math.min(total, 4);
    const ox = Math.max(0, Math.min(w - VW, (s.room % w) - (VW >> 1)));
    const oy = Math.max(0, Math.min(total - VH, ((s.room / w) | 0) - (VH >> 1)));
    // A room is its box of cells (a set piece covers several): in view if any part is.
    const inView = (c) => { const b = boxOf(plan, c); return b.x + b.cw > ox && b.y + b.ch > oy && b.x < ox + VW && b.y < oy + VH; };
    const sizeOf = (c) => { const b = boxOf(plan, c); return [b.cw * RW + (b.cw - 1) * GAP, b.ch * RH + (b.ch - 1) * GAP]; };
    const mw = VW * RW + (VW - 1) * GAP, mh = VH * RH + (VH - 1) * GAP;
    const x0 = (W - mw) >> 1, y0 = HUD + 20 + ((H - HUD - 40 - mh) >> 1);
    const at = (c) => { const b = boxOf(plan, c); return [x0 + (b.x - ox) * (RW + GAP), y0 + (b.y - oy) * (RH + GAP)]; };
    const here = s.room, wanted = new Set(leads(s).map((l) => l.place));
    const seenHere = (c) => c === here || seen.has(`${s.site}:${s.floor}:${c}`);
    box(x0 - 8, y0 - 8, mw + 16, mh + 16, C.panel, C.rule);
    // Doorways between rooms either side of which you have been.
    for (const [a, b, axis] of plan.links) {
      if ((!seenHere(a) && !seenHere(b)) || !inView(a) || !inView(b)) continue;
      const [ax, ay] = at(a);
      if (axis === 'h') host.fill(ax + RW, ay + (RH >> 1) - 2, GAP, 4, ui(C.dim));
      else host.fill(ax + (RW >> 1) - 2, ay + RH, 4, GAP, ui(C.dim));
    }
    for (const c of plan.cells) {
      if (!inView(c)) continue;
      const [x, y] = at(c), [bw, bh] = sizeOf(c), mine = c === here;
      if (seenHere(c)) {
        const g = roomTiles(s.seed, s.site, s.floor, c).grid, gW = gw(g);
        host.fill(x, y, bw, bh, ui('#16130f'));
        for (let i = 0; i < g.length; i++) {
          const t = g[i], hex = t === T.STAIR_D ? P.ember : t === T.STAIR_U ? P.parchment
                              : t === T.WALL || t === T.RUIN ? '#5a534c' : t === T.BANK ? '#3f4a2c' : t === T.FENCE ? '#6b4a24'
                              : t === T.ROOF || t === T.FACADE || t === T.DOOR ? '#6b4530' : t === T.COPSE ? '#2f4220' : t === T.TRACK ? '#4a3f2e'
                              : t === T.ROT ? '#6a0a32' : t === T.DEEPROT ? '#3a0618'
                              : t === T.RUBBLE || t === T.SARC || t === T.OUTCROP ? '#3a342e' : t === T.VOID ? '#000000' : null;
          if (hex) host.fill(x + (i % gW) * K * bw / (gW * K), y + ((i / gW) | 0) * K * bh / (gh(g) * K), K, K, ui(hex));
        }
      } else {
        host.fill(x, y, bw, bh, ui('#0c0b09'));
        sayMid('body', y + ((bh - fonts.body.h) >> 1), '?', C.faint, x + (bw >> 1));
      }
      const edge = mine ? C.lamp : C.edge;
      host.fill(x, y, bw, 1, ui(edge)); host.fill(x, y + bh - 1, bw, 1, ui(edge));
      host.fill(x, y, 1, bh, ui(edge)); host.fill(x + bw - 1, y, 1, bh, ui(edge));
      if (wanted.has(`${s.site}:${s.floor}:${c}`)) say('status', x + bw - fonts.status.w - 1, y + 1, '*', C.lamp);
      if (s.floor < 0 && c === FIELD_CAMP) sayMid('label', y + bh - fonts.label.h - 1, 'camp', C.dim, x + (bw >> 1));
      if (mine) {
        const g = gridOf(s);
        const px_ = x + Math.round(px(s.x) * bw / (gw(g) * TILE)), py_ = y + Math.round(px(s.y) * bh / (gh(g) * TILE));
        host.fill(px_ - 2, py_ - 2, 5, 5, ui('#000000')); host.fill(px_ - 1, py_ - 1, 3, 3, ui(C.text));
      }
    }
    const era = roomTiles(s.seed, s.site, s.floor, s.room).era;
    const title = s.floor < 0 ? `THE FIELD · site ${s.site}` : `${era.name.toUpperCase()} · floor ${s.floor + 1} of ${floorCount(s.seed, s.site)}`;
    sayMid('body', HUD + 6, title, C.text);
    sayMid('label', H - fonts.label.h - 6, 'stairs: orange down, pale up · * a lead · B close', C.dim);
  }

  // The front door: three saves, or a fresh world in an empty one.
  // t: { cur, confirm, note, slots: [{ n, summary, bad, save }] }
  function title(t) {
    host.fill(0, 0, W, H, ui('#050404'));
    sayMid('title', 34, 'PARAMYTH', C.text);
    sayMid('status', 34 + fonts.title.h + 2, 'salvage in the Barrowlands', C.dim);
    sayMid('label', 34 + fonts.title.h + fonts.status.h + 4, '\u00a9 2026 David Reyburn', C.faint);
    const top = 95, rowH = fonts.body.h + fonts.status.h + 12;
    t.slots.forEach((sl, i) => {
      const on = i === t.cur, y = top + i * rowH;
      box(24, y - 4, W - 48, rowH - 4, on ? C.plateOn : C.panel, on ? C.lamp : C.edge);
      const head = sl.bad ? `${i + 1}  an older save` : sl.summary ? `${i + 1}  ${sl.summary.where}` : `${i + 1}  empty \u2014 a new world`;
      say('body', 32, y, head, on ? C.text : C.bone, W - 64);
      const sub = t.confirm === i ? 'press X again to delete it'
                : sl.summary ? `${sl.summary.scrap} scrap \u00b7 ${sl.summary.deaths} deaths \u00b7 ${sl.summary.moves} rooms \u00b7 v${sl.summary.version}`
                : sl.bad ? 'another version \u00b7 X twice to delete' : '';
      say('status', 32, y + fonts.body.h + 1, sub, t.confirm === i ? C.warn : C.dim, W - 64);
    });
    if (t.note) sayMid('status', H - 52, t.note, C.lead);
    sayMid('label', H - fonts.label.h * 2 - 8, 'A play \u00b7 X delete \u00b7 hold Start to quit', C.dim);
    // The tileset's credit, as its terms ask and NOTICE promises.
    sayMid('label', H - fonts.label.h - 3, 'art: Playdate Dungeon Tileset by schwarnhild', C.faint);
    host.lamp(0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
  }

  return { draw, title, colours: () => colours.size + uiColours.size, cells: () => cellIds.size };
}

// The pack's sheets, as they ship in art/<name>.png, split into cells by the
// host (loadCells) against the pack's two tones. Missing sheets are left out:
// whatever used them falls back to flat colour.
export function loadSheets(host, pack, dir) {
  const hex = (s) => parseInt(s.slice(1), 16), cells = {};
  for (const name of Object.keys(pack.sheets)) {
    const c = host.loadCells(`${dir}${name}.png`, hex(pack.twoTone.light), hex(pack.twoTone.dark), pack.tile);
    if (c) cells[name] = c;
  }
  return cells;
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
