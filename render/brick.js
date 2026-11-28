// L5 for the TrimUI Brick. Decides what to draw; the host (brick/host/main.c)
// does the pixels: an 8-bit canvas of colour numbers, scaled 3x into the
// framebuffer with the lamp applied as it goes. Reads everything, changes nothing.
//
// The pack is the same manifest the browser uses, and the cell choice is the
// same code (drawsFor, variantFor, glazeFor), so a room looks like itself on
// both. What differs is only how a tinted cell is made: here a cell is stored
// once as light/dark/clear and given two colour numbers when it is drawn.

import { roomTiles, floorCount, FIELD_CAMP, COLS, ROWS, TILE, T } from '../core/gen.js';
import { UNITS, surface, MAX_HP, saying } from '../sim/state.js';
import { TONES } from '../core/palette.js';
import { drawsFor, shadeTone, variantFor, glazeFor } from './tileset.js';
import { visible, gridOf, containerItems } from '../sim/room.js';
import { campStations } from '../core/camp.js';
import { prompt } from '../sim/prompt.js';
import { carriedBulk, tier, PACK_COLS, PACK_ROWS, CONT_COLS, CONT_ROWS, STASH_COLS, STASH_ROWS, BULK_BUDGET, STASH_SLOTS } from '../sim/carry.js';
import { itemValue, viewOf, leadFor, placeLabel, atPlace, nameFor, APPRAISAL_FEE } from '../sim/record.js';
import { SLOTS, bulkOf } from '../core/items.js';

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
// fonts: { label, status, body, title }, each { id, w, h } as host.font() returned.
export function createBrickRenderer(host, { pack = null, cells = {}, actors = [], fonts = null } = {}) {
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
    if (hud) hud((x0, y0, w, h, hex) => host.fill(x0, y0, w, h, ui(hex)));
    else if (fonts) band(s, era);
    if (fonts) { toast(s); screen(s, tone); }
    host.lamp(surface(s) ? 0 : 1, x, HUD + y, 120, HUD);
  }

  // --- interface -----------------------------------------------------------------
  // Sizes are Brick Radio's, approved in the hand: at 3x, 20/14/11/9 world
  // pixels are 60/42/33/27 on the panel against Radio's 60/42/32/28.
  const C = {
    panel: '#0c0b09', rule: '#3d372f', plate: '#191714', plateOn: '#2e2921', edge: '#332d26',
    text: '#e5cba6', bone: '#b1afa8', dim: '#6b6357', faint: '#4a443c', label: '#9d9284',
    lamp: '#d77000', hp: '#a5004c', hpGone: '#2b1520', warn: '#c2836b', lead: '#b09a63',
    read: '#9aa87e', unread: '#7d7060',
  };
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
    for (let k = 0; k < MAX_HP; k++) host.fill(4 + k * 5, 5, 3, 6, ui(k < s.hp ? C.hp : C.hpGone));
    const bulk = carriedBulk(s), t = tier(bulk);
    say('status', 4 + MAX_HP * 5 + 6, y, `${bulk}/${BULK_BUDGET} ${t}`, t === 'overloaded' ? C.warn : t === 'laden' ? C.bone : C.dim);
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
    host.fill(0, HUD, W, H - HUD, ui('#050404'));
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
    const info = HUD + 3, y0 = info + lh * 4 + 4;

    if (two) {
      const title = isStash ? `STASH \u00b7 ${cont.length}/${STASH_SLOTS}`
                  : cont.length ? `CONTAINER \u00b7 ${cont.length} left` : 'CONTAINER \u00b7 empty';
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
      isAppraiser ? `APPRAISER \u00b7 you have ${s.scrap} scrap` : `PACK \u00b7 ${bulk}/${BULK_BUDGET} ${tier(bulk).toUpperCase()}`,
      s.carried, tone, s.side === 1 ? s.cur : -1);

    const hint = isStash ? 'A move \u00b7 Y move all \u00b7 B close'
               : isAppraiser ? `A appraise, ${APPRAISAL_FEE} scrap \u00b7 B close`
               : two ? (s.side === 0 ? 'A take \u00b7 Y take all \u00b7 B close' : 'A put down \u00b7 Y put all down \u00b7 B close')
               : s.side === 2 ? 'A unequip \u00b7 \u2193 pack \u00b7 Select status \u00b7 B close'
               : 'A equip \u00b7 Y put all down \u00b7 \u2191 gear \u00b7 Select status';
    sayMid('label', Math.min(H - fonts.label.h - 1, y0 + ROW + p.h + 3), hint, C.dim);

    // What the cursor is on: its name, weight and price, and what this
    // character can read of its history. Four lines above the panels.
    const under = s.side === 0 ? cont[s.cur] : s.side === 2 ? s.equipped[SLOTS[s.cur]] : s.carried[s.cur];
    if (s.side === 2 && !under) sayMid('status', info, `${SLOTS[s.cur]} \u2014 empty`, C.dim);
    if (under && under.kind) {
      const v = viewOf(s, under.key, under.kind), val = itemValue(s, under);
      sayMid('status', info, `${v.name} \u00b7 bulk ${bulkOf(under.kind)} \u00b7 ${val} scrap${v.full ? '' : ' (est.)'}`, C.text);
      const glyph = (id) => (pack && pack.marks && pack.marks[id]) || v.mark.glyph;
      const slot = v.mark.state === 'read' ? `[${glyph(v.mark.sigil)}]` : v.mark.state === 'unread' ? '[?]'
                 : v.mark.state === 'effaced' ? '[\u2014]' : '';
      sayMid('status', info + lh, `${slot}${slot ? ' ' : ''}${v.origin.label}`, v.origin.state === 'read' ? C.read : C.unread);
      sayMid('status', info + lh * 2, v.wear.length ? v.wear.map((w) => (w.legible ? w.label : '[?]')).join(' \u00b7 ') : 'unworn', C.unread);
      const lead = leadFor(s, under.key);
      if (lead) {
        const there = atPlace(s, lead.place);
        sayMid('status', info + lh * 3, `\u2192 ${lead.actor.name} ${lead.actor.house} \u00b7 ${lead.act} \u00b7 ${there ? 'HERE' : placeLabel(lead.place)}`, there ? C.lamp : C.lead);
      }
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
    sayMid('label', H - fonts.label.h - 10, 'Select pack \u00b7 B close', C.dim);
  }

  // The front door: three saves, or a fresh world in an empty one.
  // t: { cur, confirm, note, slots: [{ n, summary, bad, save }] }
  function title(t) {
    host.fill(0, 0, W, H, ui('#050404'));
    sayMid('title', 34, 'PARAMYTH', C.text);
    sayMid('status', 34 + fonts.title.h + 2, 'salvage in the Barrowlands', C.dim);
    const top = 96, rowH = fonts.body.h + fonts.status.h + 8;
    t.slots.forEach((sl, i) => {
      const on = i === t.cur, y = top + i * rowH;
      box(24, y - 3, W - 48, rowH - 4, on ? C.plateOn : C.panel, on ? C.lamp : C.edge);
      const head = sl.bad ? `${i + 1}  an older save` : sl.summary ? `${i + 1}  ${sl.summary.where}` : `${i + 1}  empty \u2014 a new world`;
      say('body', 32, y, head, on ? C.text : C.bone, W - 64);
      const sub = t.confirm === i ? 'press X again to delete it'
                : sl.summary ? `${sl.summary.scrap} scrap \u00b7 ${sl.summary.deaths} deaths \u00b7 ${sl.summary.moves} rooms \u00b7 v${sl.summary.version}`
                : sl.bad ? 'from another version: delete it to reuse the slot' : '';
      say('status', 32, y + fonts.body.h + 1, sub, t.confirm === i ? C.warn : C.dim, W - 64);
    });
    if (t.note) sayMid('status', H - 40, t.note, C.lead);
    sayMid('label', H - fonts.label.h - 6, 'A play \u00b7 X delete \u00b7 hold Start to quit', C.dim);
    host.lamp(0, 0, 0, 0, 0);
  }

  return { draw, title, colours: () => colours.size + uiColours.size, cells: () => cellIds.size };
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
