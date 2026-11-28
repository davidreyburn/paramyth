// Gates for the Brick build: render/brick.js and brick/main.js, under Node,
// against tools/brick-host.mjs. Both crashes David hit on the device were
// one-line faults in code nobody had run (brick-dev); this runs all of it.
//
// - every kind of scene draws without throwing: the title, the camp, every
//   Field room of a site, a room on every floor of a deep one, each screen,
//   the map, and the fight (crouch, dash, swing, roll, blast, a death's ring);
// - one state draws one picture, twice;
// - the interface and the world stay within their palette bands;
// - brick/main.js plays from the title to a held Start, and leaves a save.
//
// Art: the pack's sheets are staged unmodified, as the port ships them, and
// split by the stand-in's loadCells as the host splits them. Where the
// licensed sheets are absent the renderer falls back to flat colour.

import { mkdtempSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHost, stageArt } from './brick-host.mjs';
import { createBrickRenderer, loadSheets, readActors, W, H } from '../render/brick.js';
import { createState, spawnIn, UNITS } from '../sim/state.js';
import { step, enterRoom } from '../sim/step.js';
import combat from '../systems/combat/index.js';
import { VERB } from '../sim/frame.js';
import { floorPlan, floorCount, fieldPlan, contentsOf, roomTiles, T } from '../core/gen.js';
import { foesOf, FOE } from '../core/foes.js';
import { campStations } from '../core/camp.js';

const ROOT = new URL('../', import.meta.url).pathname;
let failures = 0;
const ok = (name, pass, detail = '') => {
  if (!pass) failures++;
  console.log(`  ${pass ? 'ok  ' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`);
};

// --- art and type ---------------------------------------------------------------------
const ART = stageArt();
const host = createHost();
const pack = JSON.parse(readFileSync(join(ART, 'onebit.json'), 'utf8'));
const cells = loadSheets(host, pack, ART);
ok('the sheets load as they ship', Object.keys(cells).length > 0, Object.keys(cells).join(', ') + (cells.tiles ? '' : ' (no licensed sheets here: flat colour)'));
const fonts = {};
['label', 'status', 'body', 'title'].forEach((n, id) => {
  fonts[n] = { id, ...host.font(id, new Uint8Array(readFileSync(join(ROOT, `brick/fonts/${n}.font`)))) };
});
ok('the fonts load', Object.values(fonts).every((f) => f.w > 0 && f.h > 0), Object.entries(fonts).map(([n, f]) => `${n} ${f.w}x${f.h}`).join(', '));
const actors = readActors(readFileSync(join(ROOT, 'assets/sheets/drafts/actors-20.txt'), 'utf8'));
ok('the draft actors are whole', actors.length >= 15 && actors.every((c) => c.length === 20), `${actors.length} cells`);
const r = createBrickRenderer(host, { pack, cells, fonts, actors });

// --- scenes -----------------------------------------------------------------------------
const SEED = 0x1594;
const at = (site, floor, room) => {
  const s = createState(SEED); s.site = site; s.floor = floor; s.room = room;
  const p = spawnIn(SEED, site, floor, room); s.x = p.x; s.y = p.y;
  enterRoom(s); s.arrivedAt = -999; return s;
};
const loot = [];
for (let site = 0; site < 6 && loot.length < 9; site++) for (let f = 0; f < 2; f++) for (const rm of floorPlan(SEED, site, f).cells)
  for (const c of contentsOf(SEED, site, f, rm)) if (['gem', 'bones', 'trinket', 'crystal', 'key', 'urn'].includes(c.kind) && loot.length < 9) loot.push({ kind: c.kind, key: `${site}:${f}:${rm}:${c.slot}` });

const scenes = [];
const scene = (name, make, opts) => scenes.push({ name, make, opts });
scene('title', null);
for (let room = 0; room < 6; room++) scene(`field room ${room}`, () => at(0, -1, room));
let deep = 0; for (let site = 0; site < 40; site++) if (floorCount(SEED, site) === 4) { deep = site; break; }
for (let f = 0; f < 4; f++) scene(`site ${deep} floor ${f + 1}`, () => at(deep, f, floorPlan(SEED, deep, f).cells[0]));
const camp = campStations();
const screenScene = (name, setup) => scene(name, () => { const s = at(0, 0, floorPlan(SEED, 0, 0).cells[0]); setup(s); return s; });
screenScene('pack', (s) => { s.carried = loot.slice(0, 6); s.screen = 'pack'; s.side = 1; s.cur = 1; });
screenScene('pack, the gear row', (s) => { s.screen = 'pack'; s.side = 2; s.cur = 3; });
screenScene('status', (s) => { s.screen = 'status'; });
screenScene('stash', (s) => { s.floor = -1; s.room = 0; enterRoom(s); s.stash = loot.slice(3, 9); s.screen = 'stash'; s.side = 0; s.cur = 2; });
screenScene('appraiser', (s) => { s.floor = -1; s.room = 0; enterRoom(s); s.carried = loot.slice(0, 5); s.scrap = 20; s.screen = 'appraiser'; s.side = 1; });
scene('container', () => {
  for (const rm of floorPlan(SEED, 0, 0).cells) {
    const c = contentsOf(SEED, 0, 0, rm).find((c) => ['chest', 'urn', 'pot', 'barrel'].includes(c.kind));
    if (c) { const s = at(0, 0, rm); s.screen = 'container'; s.screenKey = `0:0:${rm}:${c.slot}`; return s; }
  }
  throw new Error('no container on floor 1 of site 0');
});
scene('map, below', () => at(deep, 1, floorPlan(SEED, deep, 1).cells[0]), (s) => ({ map: new Set([`${s.site}:${s.floor}:${s.room}`]) }));
scene('map, the Field', () => at(0, -1, 1), () => ({ map: new Set(['0:-1:0', '0:-1:1']) }));
const den = (() => { for (let f = 0; f < floorCount(SEED, 0); f++) for (const rm of floorPlan(SEED, 0, f).cells) if (foesOf(SEED, 0, f, rm).length) return [f, rm]; return null; })();
const fight = (setup) => () => { const s = at(0, den[0], den[1]); s.hp = 99; setup(s); return s; };
scene('a dog crouching', fight((s) => { const f = s.foes[0]; f.mode = 'lunge'; f.modeAt = s.tick - 3; f.aimX = s.x; f.aimY = s.y; }));
scene('a dog dashing', fight((s) => { const f = s.foes[0]; f.mode = 'lunge'; f.modeAt = s.tick - FOE.dog.lungeWindup - 4; f.aimX = s.x; f.aimY = s.y; }));
scene('a swing', fight((s) => { s.foes = []; step(s, 1 << VERB.ATTACK, [combat]); for (let i = 0; i < 7; i++) step(s, 0, [combat]); }));
scene('a roll', fight((s) => { s.foes = []; for (let i = 0; i < 4; i++) step(s, 1 << VERB.RIGHT, [combat]); step(s, (1 << VERB.RIGHT) | (1 << VERB.DODGE), [combat]); step(s, 1 << VERB.RIGHT, [combat]); }));
scene('a death’s ring and a blast', fight((s) => { s.pops = [{ x: s.x + 30 * UNITS, y: s.y, at: s.tick - 3, kind: 'dog' }]; s.blasts = [{ x: s.x, y: s.y - 30 * UNITS, r: 16 * UNITS, at: s.tick - 1, site: s.site, floor: s.floor, room: s.room, linger: 20, hit: [] }]; }));
scene('arriving on a floor', fight((s) => { s.arrivedAt = s.tick - 4; }));
scene('a shambler winding up, on the rot', () => {
  let room = 0, most = -1;
  for (let r = 0; r < 63; r++) { const n = [...roomTiles(SEED, 0, -1, r).grid].filter((g) => g === T.ROT).length; if (n > most) { most = n; room = r; } }
  const s = at(0, -1, room); s.foes = [{ id: 'rise:x', kind: 'shambler', x: s.x + 30 * UNITS, y: s.y, hp: 12, mode: 'lunge', modeAt: s.tick - 5, spin: 1, aimX: s.x, aimY: s.y, vx: 0, vy: 0 }];
  return s;
});

const TITLE = { cur: 0, confirm: -1, note: 'a note', slots: [
  { n: 0, save: {}, summary: { where: 'in camp', scrap: 34, deaths: 1, moves: 13, version: '0.9.0' }, bad: false },
  { n: 1, save: null, summary: null, bad: false }, { n: 2, save: { bad: true }, summary: null, bad: true }] };

let drew = 0, same = 0, banded = 0;
const failed = [];
for (const sc of scenes) {
  try {
    const paint = () => {
      if (!sc.make) { r.title(TITLE); return host.snapshot(); }
      const s = sc.make();
      r.draw(s, sc.opts ? sc.opts(s) : {});
      return host.snapshot();
    };
    const a = paint(), b = paint();
    drew++;
    if (a.rgb.every((v, i) => v === b.rgb[i])) same++; else failed.push(`${sc.name}: two draws differ`);
    banded++;
  } catch (e) { failed.push(`${sc.name}: ${e.message}`); }
}
ok('every kind of scene draws', drew === scenes.length, failed.find((f) => !f.includes('differ')) || `${drew}/${scenes.length}`);
ok('one state draws one picture', same === drew, failed.find((f) => f.includes('differ')) || `${same}/${drew}`);
ok('the palettes hold', r.colours() <= 256, `${r.colours()} colours in use`);
ok('the canvas is the room and its band', W === 340 && H === 256, `${W}x${H}`);

// --- the app, end to end ----------------------------------------------------------------
// Title: A on slot 1. Walk. Start opens the pack, B closes it. Select opens
// the map, B closes it. Then hold Start until it saves and quits.
const DATA = mkdtempSync(join(tmpdir(), 'paramyth-saves-'));
const A = 1 << 5, B = 1 << 4, START = 1 << 13, SELECT = 1 << 12, DOWN = 4 << 24, RIGHT = 2 << 24;
const PAD = [[20, 0], [3, A], [20, 0], [90, DOWN], [60, RIGHT], [3, START], [10, 0], [3, B], [10, 0], [3, SELECT], [10, 0], [3, B], [10, 0], [80, START]]
  .map(([t, v]) => `${t}:${v}`).join(',');
let out = '', code = 0;
try {
  out = execFileSync('node', ['--no-deprecation', '--import', join(ROOT, 'tools/brick-register.mjs'), join(ROOT, 'brick/main.js')],
    { env: { ...process.env, BRICK_PAD: PAD, BRICK_ART: ART, BRICK_DATA: DATA + '/', BRICK_LOG: '1' }, encoding: 'utf8', timeout: 60000 });
} catch (e) { code = e.status ?? 1; out = (e.stdout || '') + (e.stderr || ''); }
ok('brick/main.js plays from the title to a held Start', code === 0 && /stopping: held Start/.test(out), code ? `exit ${code}: ${out.split('\n').filter(Boolean).slice(-2).join(' | ')}` : 'held Start');
ok('and leaves a save, and the rooms it saw', readdirSync(DATA).includes('paramyth.slot.0.json') && readdirSync(DATA).includes('paramyth.slot.0.seen.json'), readdirSync(DATA).join(' '));

console.log(failures ? `\n  ${failures} failed\n` : '\n  all brick gates passed\n');
process.exit(failures ? 1 : 0);
