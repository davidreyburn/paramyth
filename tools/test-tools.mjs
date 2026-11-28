// Gates for the tools: the Blasting Cap first. Run: node tools/test-tools.mjs
// Written from what was observed, like the rest — a cap that lands in the
// wrong place or hurts twice would have shown up here first.

import { createState, hashState, spawnIn, toDelta, UNITS, MAX_HP, saying } from '../sim/state.js';
import { step, applyAction, enterRoom } from '../sim/step.js';
import combat from '../systems/combat/index.js';
import { VERB, setVerb } from '../sim/frame.js';
import { KIND, blastOf, slotOf, isTool } from '../core/items.js';
import { roomTiles, floorPlan, floorCount, contentsOf, COLS, ROWS, TILE, T, solidTile } from '../core/gen.js';
import { gridOf, roomView } from '../sim/room.js';
import { plantAt, inBlast, liveBlasts, capsHere, brokenKey } from '../sim/blast.js';
import { HALF, impulse } from '../sim/space.js';
import { FOE } from '../core/foes.js';

let failures = 0;
const ok = (n, c, d = '') => { console.log(`${c ? '  ok  ' : '  FAIL'}  ${n}${d ? '  ' + d : ''}`); if (!c) failures++; };
const SEED = 0x1594;
const SYSTEMS = [combat];
const CAP = blastOf('bcap');
const ref = (kind, n = 0) => ({ kind, key: `0:0:0:${n}` });
const tileAt = (s) => Math.floor(s.y / (TILE * UNITS)) * COLS + Math.floor(s.x / (TILE * UNITS));
const centre = (t) => ({ x: ((t % COLS) * TILE + TILE / 2) * UNITS, y: (((t / COLS) | 0) * TILE + TILE / 2) * UNITS });
// Press, then release: a held button is one press, and the next only counts
// once the last was let go.
const press = (s, verb) => { step(s, setVerb(0, verb, true), SYSTEMS); step(s, 0, SYSTEMS); };
const wait = (s, n) => { for (let i = 0; i < n; i++) step(s, 0, SYSTEMS); };

// A place underground with a rubble tile beside a reachable floor tile. The
// player stands on the floor, facing the rubble.
function rubbleSpot() {
  for (let site = 0; site < 8; site++)
    for (let fl = 0; fl < floorCount(SEED, site); fl++)
      for (const room of floorPlan(SEED, site, fl).cells) {
        const { grid: tiles, reach } = roomTiles(SEED, site, fl, room);
        // Objects stand on floor tiles; for this fixture a tile with one on it is not floor.
        const grid = Uint8Array.from(tiles);
        for (const c of contentsOf(SEED, site, fl, room)) if (grid[c.tile] === T.FLOOR) grid[c.tile] = T.WALL;
        for (let t = 0; t < grid.length; t++) {
          if (grid[t] !== T.RUBBLE) continue;
          const x = t % COLS, y = (t / COLS) | 0;
          for (const [dx, dy, facing] of [[1, 0, 3], [-1, 0, 1], [0, 1, 0], [0, -1, 2]]) {
            const nx = x + dx, ny = y + dy;
            if (nx < 1 || ny < 1 || nx >= COLS - 1 || ny >= ROWS - 1) continue;
            const n = ny * COLS + nx;
            // Behind you: three tiles of floor, somewhere to step clear of the
            // blast. One was enough only while rooms were wide enough that the
            // first spot found happened to have more.
            const behind = [1, 2, 3].map((k) => [nx + dx * k, ny + dy * k]);
            const clear = behind.every(([bx, by]) => bx > 0 && by > 0 && bx < COLS - 1 && by < ROWS - 1 &&
              grid[by * COLS + bx] === T.FLOOR && reach[by * COLS + bx]);
            // And beyond the rubble, room for the blast to shove a foe into.
            // The hurt fixture puts its foe just EAST of you, so east is what must be open.
            const passable = (xx, yy) => xx > 0 && yy > 0 && xx < COLS - 1 && yy < ROWS - 1 &&
              (grid[yy * COLS + xx] === T.FLOOR || grid[yy * COLS + xx] === T.RUBBLE);
            const open = passable(nx + 1, ny) && passable(nx + 2, ny);
            if (grid[n] === T.FLOOR && reach[n] && clear && open) return { site, floor: fl, room, rubble: t, stand: n, facing };
          }
        }
      }
  return null;
}
function at(spot) {
  const s = createState(SEED);
  s.site = spot.site; s.floor = spot.floor; s.room = spot.room;
  const c = centre(spot.stand); s.x = c.x; s.y = c.y; s.facing = spot.facing;
  s.hp = 1000;
  enterRoom(s);
  s.foes = [];                                     // the rubble is the subject
  return s;
}

// --- the item ------------------------------------------------------------------
{
  ok('the Blasting Cap is a tool', isTool('bcap') && slotOf('bcap') === 'tool');
  ok('and reads B.Cap on the glass', KIND.bcap.label === 'B.Cap', KIND.bcap.label);
  ok('a Worker is issued one', createState(SEED).equipped.tool?.kind === 'bcap');
  ok('it is cheap: the low end of the scrap sink', KIND.bcap.value <= 3, `${KIND.bcap.value} scrap`);
  let found = 0;
  for (let site = 0; site < 8; site++)
    for (let fl = 0; fl < floorCount(SEED, site); fl++)
      for (const room of floorPlan(SEED, site, fl).cells)
        for (const c of contentsOf(SEED, site, fl, room)) if (c.kind === 'bcap') found++;
  ok('and more can be found in the world', found > 0, `${found} lying about in 8 sites`);
  ok('its shove is the heavy impact a sword is not', impulse(CAP.knock, FOE.sentinel.weight) > 0 && impulse(KIND.sword.knock, FOE.sentinel.weight) === 0,
     `knock ${CAP.knock} moves a Sentinel; ${KIND.sword.knock} does not`);
}

// --- setting one ----------------------------------------------------------------
const spot = rubbleSpot();
ok('the world has rubble beside floor to test against', !!spot, spot ? `site ${spot.site} floor ${spot.floor} room ${spot.room}` : 'none');
if (spot) {
  {
    const s = at(spot);
    ok('the tile ahead is the rubble, and it is solid', solidTile(gridOf(s)[spot.rubble]));
    const p = plantAt(s);
    ok('a cap set facing rubble lands at your feet', p.x === s.x && p.y === s.y, 'the tile ahead is solid');
    press(s, VERB.TOOL);
    ok('the tool verb sets it', s.charges.length === 1 && s.charges[0].kind === 'bcap', `${s.charges.length} set`);
    ok('and empties the slot', s.equipped.tool === null);
    ok('it shows up in this room', capsHere(s).length === 1);
    ok('and nothing has happened yet', s.blasts.length === 0 && s.broken.length === 0);
    const setAt = s.charges[0].at;
    let n = 0;
    while (s.charges.length && n < 200) { wait(s, 1); n++; }
    ok('nothing happens for the length of the fuse, then it goes', s.charges.length === 0 && s.blasts.length === 1 && s.blasts[0].at - setAt === CAP.fuse,
       `set at ${setAt}, went at ${s.blasts[0]?.at}: ${CAP.fuse} ticks`);
    ok('and the rubble is floor', gridOf(s)[spot.rubble] === T.FLOOR);
    // A line of delta per tile: sometimes two, when a second rubble sits inside the square.
    ok('recorded as a line of delta per tile', s.broken.includes(brokenKey(spot.site, spot.floor, spot.room, spot.rubble)) && s.broken.length <= 4, s.broken.join(' '));
    ok('while the generator still says rubble — the world stays pure', roomTiles(SEED, spot.site, spot.floor, spot.room).grid[spot.rubble] === T.RUBBLE);
    wait(s, CAP.linger - 1);
    ok('the blast lingers', s.blasts.length === 1, `still there after ${CAP.linger - 1} ticks`);
    wait(s, 1);
    ok('then is gone', s.blasts.length === 0, `${CAP.linger} ticks`);
    // Walk onto where the rubble was.
    const toward = [VERB.UP, VERB.RIGHT, VERB.DOWN, VERB.LEFT][spot.facing];
    for (let i = 0; i < 60 && tileAt(s) !== spot.rubble; i++) step(s, setVerb(0, toward, true), SYSTEMS);
    ok('and you can walk where the rubble was', tileAt(s) === spot.rubble);
  }

  // The next cap from the pack takes the slot.
  {
    const s = at(spot);
    s.carried = [ref('bones', 1), ref('bcap', 2), ref('bcap', 3)];
    press(s, VERB.TOOL);
    ok('the next cap from the pack takes its place', s.equipped.tool?.kind === 'bcap' && s.equipped.tool.key === '0:0:0:2' && s.carried.length === 2,
       `slot ${s.equipped.tool?.key}, pack ${s.carried.map((r) => r.kind).join(',')}`);
    press(s, VERB.TOOL); press(s, VERB.TOOL);
    ok('until there are none', s.equipped.tool === null && s.charges.length === 3 && s.carried.length === 1);
    press(s, VERB.TOOL);
    ok('and an empty hand says so', s.charges.length === 3 && !!saying(s), saying(s)?.text);
  }

  // In camp the verb refuses, out loud.
  {
    const s = createState(SEED);
    press(s, VERB.TOOL);
    ok('no caps in camp', s.charges.length === 0 && !!saying(s) && s.equipped.tool !== null, saying(s)?.text);
  }

  // The break is saved and replayed.
  {
    const s = at(spot);
    press(s, VERB.TOOL); wait(s, CAP.fuse + 2);
    const d = JSON.parse(JSON.stringify(toDelta(s)));
    const r = Object.assign(createState(SEED), d); enterRoom(r);
    ok('the break survives a save', gridOf(r)[spot.rubble] === T.FLOOR);
    const a = at(spot), b = at(spot);
    const frames = [setVerb(0, VERB.TOOL, true), ...Array(CAP.fuse + CAP.linger + 5).fill(0)];
    for (const f of frames) step(a, f, SYSTEMS);
    for (const f of frames) step(b, f, SYSTEMS);
    ok('and replays', hashState(a) === hashState(b) && a.broken.length >= 1, `${hashState(a).toString(16)} vs ${hashState(b).toString(16)}, ${a.broken.length} broken`);
    ok('everything about it is an integer', s.blasts.every((x) => Number.isInteger(x.x) && Number.isInteger(x.r)) && s.charges.every((c) => Number.isInteger(c.x)));
  }

  // It hurts what stands in it, once, and shoves it.
  {
    const hurt = (kind) => {
      const s = at(spot);
      const f = { id: 'target', kind, x: s.x + 2 * HALF + 4 * UNITS, y: s.y, hp: FOE[kind].hp,
                  mode: 'stagger', modeAt: s.tick + 10000, spin: 1, aimX: 0, aimY: 0, vx: 0, vy: 0 };   // held still
      s.foes = [f];
      press(s, VERB.TOOL);
      const x0 = f.x;
      let hurtTicks = 0, prev = f.hp;
      for (let i = 0; i < CAP.fuse + CAP.linger + 2; i++) { step(s, 0, SYSTEMS); if (s.foes.length && f.hp < prev) { hurtTicks++; prev = f.hp; } }
      const dead = !s.foes.length;
      return { dead, hp: f.hp, hurtTicks, moved: (f.x - x0) / UNITS };
    };
    const dog = hurt('dog');
    ok('a dog in the blast is hurt', dog.dead || dog.hp === FOE.dog.hp - CAP.damage, dog.dead ? 'dead' : `hp ${dog.hp}`);
    ok('and only once, though the blast lingers', dog.hurtTicks <= 1, `${dog.hurtTicks} hurt ticks`);
    const sen = hurt('sentinel');
    ok('a Sentinel in the blast is hurt', sen.hp === FOE.sentinel.hp - CAP.damage, `hp ${sen.hp}/${FOE.sentinel.hp}`);
    ok('and MOVED — the cap is what a sword is not', sen.moved > 2, `${sen.moved.toFixed(1)}px`);
  }

  // It hurts you too, if you stand there; not if you step clear.
  {
    const s = at(spot);
    press(s, VERB.TOOL); wait(s, CAP.fuse + 2);
    ok('standing on your own cap hurts', s.hp === 1000 - CAP.self, `hp ${s.hp}`);
    const c = at(spot);
    press(c, VERB.TOOL);
    // Step clear: away from the rubble, along whatever is open.
    const away = [VERB.DOWN, VERB.LEFT, VERB.UP, VERB.RIGHT][c.facing];
    for (let i = 0; i < CAP.fuse + 3; i++) step(c, setVerb(0, away, true), SYSTEMS);
    ok('stepping clear does not', c.hp === 1000 && c.broken.length >= 1, `hp ${c.hp}, ${c.broken.length} broken`);
  }
}

// --- what a blast does to the things in it: plans/blast-interactions.md --------
{
  const { forceOn } = await import('../core/items.js');
  const { thingsIn, containerItems } = await import('../sim/room.js');
  const { SURVIVOR_ODDS } = await import('../sim/blast.js');
  const { putDownRef } = await import('../sim/step.js');

  ok('a chest stands; everything else breaks', forceOn('chest') === 'stands' && ['barrel', 'pot', 'urn', 'table', 'chair', 'gem', 'sword'].every((k) => forceOn(k) === 'breaks'));

  // Every place a given kind stands beside reachable, EMPTY floor. You stand
  // on the floor facing it, so the cap lands at your feet and the square
  // covers it. Empty matters: a pot under your feet once broke in a gem's
  // fixture and scarred the tile the gem was supposed to leave clean.
  function besides(kind, sites = 8) {
    const out = [];
    for (let site = 0; site < sites; site++)
      for (let fl = 0; fl < floorCount(SEED, site); fl++)
        for (const room of floorPlan(SEED, site, fl).cells) {
          const { grid, reach } = roomTiles(SEED, site, fl, room);
          const all = contentsOf(SEED, site, fl, room);
          const busy = new Set(all.map((c) => c.tile));
          for (const c of all) {
            if (c.kind !== kind) continue;
            const x = c.tile % COLS, y = (c.tile / COLS) | 0;
            for (const [dx, dy, facing] of [[1, 0, 3], [-1, 0, 1], [0, 1, 0], [0, -1, 2]]) {
              const nx = x + dx, ny = y + dy;
              if (nx < 1 || ny < 1 || nx >= COLS - 1 || ny >= ROWS - 1) continue;
              const t = ny * COLS + nx;
              if (grid[t] !== T.FLOOR || !reach[t] || busy.has(t)) continue;
              out.push({ site, floor: fl, room, thing: c, stand: t, facing });
              break;
            }
          }
        }
    return out;
  }
  const beside = (kind) => besides(kind)[0] || null;
  const standAt = (spot) => {
    const s = createState(SEED);
    s.site = spot.site; s.floor = spot.floor; s.room = spot.room;
    const c = centre(spot.stand); s.x = c.x; s.y = c.y; s.facing = spot.facing; s.hp = 1000;
    enterRoom(s); s.foes = [];
    return s;
  };
  const here = (s) => thingsIn(s, s.site, s.floor, s.room);
  const blow = (s) => { press(s, VERB.TOOL); wait(s, CAP.fuse + 2); };

  // A barrel breaks; a scar remains; you can walk where it stood.
  {
    const spot = beside('barrel');
    ok('there is a barrel beside floor to test against', !!spot);
    if (spot) {
      const s = standAt(spot);
      const key = `${spot.site}:${spot.floor}:${spot.room}:${spot.thing.slot}`;
      ok('the barrel is there before', here(s).some((t) => t.key === key));
      blow(s);
      ok('a barrel in the square is gone after', !here(s).some((t) => t.key === key));
      ok('and it is taken, not dropped: its key still has a history', s.taken.includes(key) && !s.dropped.some((d) => d.key === key));
      ok('a blasted barrel leaves a scar on its tile', roomView(s).scars.has(spot.thing.tile), [...roomView(s).scars].join(','));
      const d = JSON.parse(JSON.stringify(toDelta(s)));
      const r = Object.assign(createState(SEED), d); enterRoom(r);
      ok('the scar survives a save', roomView(r).scars.has(spot.thing.tile));
      const toward = [VERB.UP, VERB.RIGHT, VERB.DOWN, VERB.LEFT][spot.facing];
      for (let i = 0; i < 60 && tileAt(s) !== spot.thing.tile; i++) step(s, setVerb(0, toward, true), SYSTEMS);
      ok('and you can walk where the barrel stood', tileAt(s) === spot.thing.tile);
    }
  }

  // A loose thing on the floor in the square is gone.
  {
    const spot = beside('table');
    ok('there is a table beside floor to test against', !!spot);
    if (spot) {
      const s = standAt(spot);
      s.carried = [ref('gem', 7)];
      ok('a gem put down lands at your feet', putDownRef(s, s.carried[0]) && s.dropped[0].tile === spot.stand);
      s.carried = [];
      blow(s);
      ok('a loose gem in the square is gone', !s.dropped.some((d) => d.key === '0:0:0:7') && !here(s).some((t) => t.key === '0:0:0:7'));
      ok('and a gem leaves no scar; furniture does', !roomView(s).scars.has(spot.stand) && roomView(s).scars.has(spot.thing.tile));
    }
  }

  // A chest stands, contents and all.
  {
    const spot = beside('chest');
    ok('there is a chest beside floor to test against', !!spot);
    if (spot) {
      const s = standAt(spot);
      const key = `${spot.site}:${spot.floor}:${spot.room}:${spot.thing.slot}`;
      const before = containerItems(s, key).map((x) => x.key).join(',');
      blow(s);
      ok('a chest in the square stands', here(s).some((t) => t.key === key) && !s.taken.includes(key));
      ok('with its contents intact', containerItems(s, key).map((x) => x.key).join(',') === before, `${before.split(',').filter(Boolean).length} inside`);
    }
  }

  // A broken container leaves one thing behind, one time in three — the same
  // one on replay, keyed to the container and not to luck.
  {
    let tried = 0, spared = 0, agreed = 0, keyed = 0, wrong = 0;
    // Across the whole world: 27 pots once read 15% by bad luck against a true 34%.
    for (const spot of [...besides('pot', 24), ...besides('urn', 24), ...besides('barrel', 24)]) {
      const key = `${spot.site}:${spot.floor}:${spot.room}:${spot.thing.slot}`;
      const a = standAt(spot), b = standAt(spot);
      const inside = containerItems(a, key);
      if (!inside.length) continue;
      tried++;
      blow(a); blow(b);
      const left = a.dropped.filter((d) => d.tile === spot.thing.tile);
      if (left.length) {
        spared++;
        if (left.length === 1 && left[0].key === inside[0].key) keyed++;
      }
      if (JSON.stringify(a.dropped) === JSON.stringify(b.dropped) && hashState(a) === hashState(b)) agreed++;
      if (!inside.every((x) => a.taken.includes(x.key))) wrong++;
    }
    ok('enough containers with something in them to measure', tried >= 40, `${tried} containers`);
    ok('a broken container leaves one thing behind about one time in three', spared > 0 && spared / tried >= 0.22 && spared / tried <= 0.45,
       `${spared}/${tried} spared, odds ${SURVIVOR_ODDS.join(' in ')}`);
    ok('the survivor is its first thing, on the pot\'s tile, with its own key', keyed === spared, `${keyed}/${spared}`);
    ok('the rest are taken, so no trove advertises them', wrong === 0);
    ok('and the same pot gives the same answer on replay', agreed === tried, `${agreed}/${tried}`);
  }
}

// --- the world's edge holds ------------------------------------------------------
// The Field's edge was a line of rubble, and a cap breaks rubble: a cap set
// against the end of the world opened it (plans/field-terrain.md). The edge is
// a bank now, and nothing a cap does changes it.
{
  const s = createState(SEED);
  s.site = 0; s.floor = -1; s.room = 1;                     // a Field room on the north row: its north edge is the world's
  s.x = (5 * TILE + TILE / 2) * UNITS; s.y = (1 * TILE + TILE / 2) * UNITS; s.facing = 0;
  enterRoom(s); s.foes = []; s.hp = 1000;
  s.equipped.tool = { kind: 'bcap', key: 'issue:0:0:1' };
  const edge = (t) => t < COLS;                             // row 0
  ok('the Field room has a closed north edge to test', [...Array(COLS).keys()].every((x) => solidTile(roomTiles(SEED, 0, -1, 1).grid[x])));
  press(s, VERB.TOOL); wait(s, CAP.fuse + 4);
  const opened = s.broken.filter((k) => k.startsWith('0:-1:1:') && edge(Number(k.split(':')[3])));
  ok('a cap against the end of the world breaks none of it', opened.length === 0, opened.length ? `opened ${opened.join(' ')}` : 'held');
}

// --- the Rotfields (plans/the-wide-field.md, step 4) ----------------------------
{
  const { FW, FH, FIELD_CAMP, fieldRing, ROWS: R } = await import('../core/gen.js');
  const { ROT_TICKS } = await import('../sim/step.js');
  const { nameFor } = await import('../sim/record.js');
  let rotOutside = 0, edgeOk = true, rotRooms = 0;
  for (let room = 0; room < FW * FH; room++) {
    const g = roomTiles(SEED, 0, -1, room).grid;
    const n = [...g].filter((x) => x === T.ROT).length;
    if (n) rotRooms++;
    if (n && fieldRing(room) !== 'outer') rotOutside++;
    const x = room % FW, y = (room / FW) | 0;
    for (let i = 0; i < COLS; i++) { if (y === 0 && g[i] !== T.DEEPROT) edgeOk = false; if (y === FH - 1 && g[(R - 1) * COLS + i] !== T.DEEPROT) edgeOk = false; }
    for (let j = 0; j < R; j++) { if (x === 0 && g[j * COLS] !== T.DEEPROT) edgeOk = false; if (x === FW - 1 && g[j * COLS + COLS - 1] !== T.DEEPROT) edgeOk = false; }
  }
  ok('rot lies in the outer ring, and nowhere nearer the camp', rotRooms > 0 && rotOutside === 0, `${rotRooms} rooms with rot`);
  ok('the world’s edge is deep rot all round', edgeOk);
  ok('and deep rot is solid, and nothing breaks it', solidTile(T.DEEPROT) && !(await import('../core/grid.js')).breakable(T.DEEPROT));

  // Stand on rot, and on clean ground, for the same time.
  let room = -1, tile = -1;
  for (let r = 0; r < FW * FH && tile < 0; r++) {
    const { grid, reach } = roomTiles(SEED, 0, -1, r);
    for (let i = 0; i < grid.length; i++) if (grid[i] === T.ROT && reach[i] && (i % COLS) > 1 && (i % COLS) < COLS - 2 && ((i / COLS) | 0) > 1 && ((i / COLS) | 0) < R - 2) { room = r; tile = i; break; }
  }
  ok('there is rot to stand on', tile >= 0);
  const on = createState(SEED); on.room = room; enterRoom(on); on.foes = []; on.hp = 12;
  on.x = ((tile % COLS) * TILE + TILE / 2) * UNITS; on.y = (((tile / COLS) | 0) * TILE + TILE / 2) * UNITS;
  on.carried = [{ kind: 'gem', key: '1:0:1:3' }, { kind: 'trinket', key: '1:0:2:4' }, { kind: 'bones', key: '1:0:3:5' }];
  step(on, 0, SYSTEMS);
  ok('the first step onto rot says so', !!saying(on) && saying(on).text === 'The ground is rotten', saying(on)?.text);
  for (let i = 0; i < ROT_TICKS * 6; i++) step(on, 0, SYSTEMS);
  ok('rot takes a point every second and a half', on.hp === 12 - 6, `${12 - on.hp} points in ${ROT_TICKS * 6} ticks`);
  ok('and fouls cargo: Filthy things are called so', on.filthy.length > 0 && on.filthy.every((k) => nameFor(on, on.carried.find((r) => r.key === k).kind, k).startsWith('Filthy ')),
     on.filthy.map((k) => nameFor(on, on.carried.find((r) => r.key === k).kind, k)).join(', ') || 'none fouled');
  const off = createState(SEED); off.hp = 12;
  for (let i = 0; i < ROT_TICKS * 6; i++) step(off, 0, SYSTEMS);
  ok('clean ground costs nothing', off.hp === 12 && off.filthy.length === 0);
}

// --- shamblers (plans/the-wide-field.md, step 5) --------------------------------
{
  const { FW, FH, ROWS: R } = await import('../core/gen.js');
  const { RISE_TICKS } = await import('../sim/step.js');
  // A room with plenty of rot, and you standing on it, foes cleared.
  let room = -1, tile = -1, most = 0;
  for (let r = 0; r < FW * FH; r++) {
    const { grid, reach } = roomTiles(SEED, 0, -1, r);
    const n = [...grid].filter((x) => x === T.ROT).length;
    if (n <= most) continue;
    for (let i = 0; i < grid.length; i++) if (grid[i] === T.ROT && reach[i] && (i % COLS) > 2 && (i % COLS) < COLS - 3 && ((i / COLS) | 0) > 2 && ((i / COLS) | 0) < R - 3) { room = r; tile = i; most = n; break; }
  }
  const stand = () => {
    const s = createState(SEED); s.room = room; enterRoom(s); s.foes = []; s.hp = 1000;
    s.x = ((tile % COLS) * TILE + TILE / 2) * UNITS; s.y = (((tile / COLS) | 0) * TILE + TILE / 2) * UNITS;
    return s;
  };
  const shamblers = (s) => s.foes.filter((f) => f.kind === 'shambler');
  const a = stand();
  for (let i = 0; i < RISE_TICKS - 1; i++) step(a, 0, SYSTEMS);
  ok('nothing rises before its time', shamblers(a).length === 0);
  step(a, 0, SYSTEMS); step(a, 0, SYSTEMS);
  ok('then a shambler rises from the rot', shamblers(a).length === 1, `${shamblers(a).length}`);
  const f = shamblers(a)[0];
  const ft = Math.floor(f.y / (TILE * UNITS)) * COLS + Math.floor(f.x / (TILE * UNITS));
  ok('on rot, at least four tiles from you', roomTiles(SEED, 0, -1, room).grid[ft] === T.ROT
     && Math.abs(ft % COLS - tile % COLS) + Math.abs(((ft / COLS) | 0) - ((tile / COLS) | 0)) >= 4);
  // Held where it stands: their swipes would otherwise knock you off the rot
  // and out of the room, which is the game working, not the cap.
  const [hx, hy] = [a.x, a.y];
  for (let i = 0; i < RISE_TICKS * 8; i++) { a.hp = 1000; a.x = hx; a.y = hy; a.vx = 0; a.vy = 0; step(a, 0, SYSTEMS); }
  const cap = [...roomTiles(SEED, 0, -1, room).grid].filter((x) => x === T.ROT).length > COLS * R * 0.4 ? 4 : 2;
  ok('and no more than the room allows', shamblers(a).length <= cap && shamblers(a).length >= 2, `${shamblers(a).length} up, cap ${cap}`);

  // Off the rot: those up keep coming, and no more rise.
  const b = stand();
  for (let i = 0; i < RISE_TICKS + 2; i++) step(b, 0, SYSTEMS);
  const { grid, reach } = roomTiles(SEED, 0, -1, room);
  let clean = -1;
  for (let i = 0; i < grid.length; i++) if ((grid[i] === T.GRASS || grid[i] === T.FLOOR) && reach[i]) { clean = i; break; }
  b.x = ((clean % COLS) * TILE + TILE / 2) * UNITS; b.y = (((clean / COLS) | 0) * TILE + TILE / 2) * UNITS;
  const sh = shamblers(b)[0], d0 = Math.abs(sh.x - b.x) + Math.abs(sh.y - b.y);
  for (let i = 0; i < RISE_TICKS * 3; i++) { b.hp = 1000; step(b, 0, SYSTEMS); }
  ok('off the rot, no more rise', shamblers(b).length <= 1, `${shamblers(b).length} up`);
  const d1 = shamblers(b).length ? Math.abs(shamblers(b)[0].x - b.x) + Math.abs(shamblers(b)[0].y - b.y) : 0;
  ok('but the one that rose follows you off it', shamblers(b).length === 0 || d1 < d0, `${(d0 / UNITS).toFixed(0)}px to ${(d1 / UNITS).toFixed(0)}px`);

  // Killing one leaves nothing in the save; rising replays.
  const c = stand();
  for (let i = 0; i < RISE_TICKS + 2; i++) step(c, 0, SYSTEMS);
  const before = c.slain.length;
  applyAction(c, { k: 'hurtFoe', id: shamblers(c)[0].id, n: 999 });
  ok('a risen shambler killed is not remembered', c.slain.length === before && shamblers(c).length === 0);
  const d = stand(), e = stand();
  for (let i = 0; i < RISE_TICKS * 3; i++) { step(d, (i * 2654435761) & 0x7ff, SYSTEMS); step(e, (i * 2654435761) & 0x7ff, SYSTEMS); }
  ok('rising replays: two runs, one world', hashState(d) === hashState(e) && JSON.stringify(d.foes) === JSON.stringify(e.foes));
}

console.log(failures ? `\n  ${failures} failed\n` : '\n  all tool gates passed\n');
process.exit(failures ? 1 : 0);
