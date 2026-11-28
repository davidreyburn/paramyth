// Paramyth on the TrimUI Brick. Wiring only, like app/main.js: the rules are
// in core/ and sim/, the picture in render/brick.js, the pixels in the host.
//
//   paramyth brick/main.js          (run by Paramyth.sh from the port folder)
//
// Saves are files in /userdata/system/configs/paramyth/, outside the port
// folder, so an update or an uninstall never takes them (KNULLI-DEV-NOTES §3).
// They are written at the game's own checkpoints and on every way out: a held
// Start, EmulationStation's quit signal, or the power button's sleep.

import * as host from 'brick:host';
import { createState } from '../sim/state.js';
import { step } from '../sim/step.js';
import combat from '../systems/combat/index.js';
import { VERB, hasVerb } from '../sim/frame.js';
import { listSlots, writeSlot, clearSlot, restore, freshSeed, checkpoint, compatible, useStore } from '../app/save.js';
import { createBrickRenderer, loadSheets, readActors, W, H } from '../render/brick.js';
import { VERSION } from '../core/version.js';
import { placeHere } from '../sim/record.js';

const SYSTEMS = [combat];
const HERE = import.meta.url.replace(/^file:\/\//, '').replace(/[^/]*$/, '');
const say = (s) => host.log(`[${(host.now() / 1000).toFixed(1)}] ${s}`);

// --- saves: files, not localStorage -------------------------------------------------
const ON_BRICK = host.readFile('/userdata/system/knulli.conf') !== null;
const DATA = ON_BRICK ? '/userdata/system/configs/paramyth/' : (host.dataDir && host.dataDir()) || HERE + '../.saves/';
const file = (k) => DATA + k.replace(/[^a-z0-9.]/gi, '_') + '.json';
useStore({
  get: (k) => { try { return host.readFile(file(k)); } catch { return null; } },
  set: (k, v) => { try { return host.writeFile(file(k), v); } catch { return false; } },
  del: (k) => { try { host.removeFile(file(k)); } catch {} },
});

// --- art and type --------------------------------------------------------------------
function load() {
  let pack = null, cells = {};
  try {
    pack = JSON.parse(host.readText(HERE + '../art/onebit.json'));
    cells = loadSheets(host, pack, HERE + '../art/');
    const missing = Object.keys(pack.sheets).filter((n) => !cells[n]);
    if (missing.length) say(`art: no ${missing.join(', ')}; flat colour for those`);
  } catch (e) { say(`art: no pack (${e.message}); flat colour`); pack = null; }
  const fonts = {};
  ['label', 'status', 'body', 'title'].forEach((name, id) => {
    fonts[name] = { id, ...host.font(id, new Uint8Array(host.readBytes(HERE + `../fonts/${name}.font`))) };
  });
  const actors = readActors(host.readText(HERE + '../assets/sheets/drafts/actors-20.txt'));
  return { pack, cells, fonts, actors };
}

// --- the pad -----------------------------------------------------------------------------
// Joystick indices from KNULLI-DEV-NOTES §4, checked on this Brick (2026-11-28).
const BTN = { B: 4, A: 5, X: 6, Y: 7, L1: 8, R1: 9, L2: 10, R2: 11, SELECT: 12, START: 13 };
const MAP = [
  [BTN.A, VERB.INTERACT], [BTN.B, VERB.DODGE], [BTN.B, VERB.CANCEL], [BTN.X, VERB.ATTACK],
  [BTN.Y, VERB.TOOL], [BTN.R1, VERB.GUARD], [BTN.L1, VERB.SPRINT], [BTN.L2, VERB.DROP],
  [BTN.SELECT, VERB.MAP], [BTN.START, VERB.INVENTORY],
];
const HAT = [[1, VERB.UP], [2, VERB.RIGHT], [4, VERB.DOWN], [8, VERB.LEFT]];
function toFrame(raw) {
  let f = 0;
  for (const [b, v] of MAP) if (raw & (1 << b)) f |= 1 << v;
  for (const [m, v] of HAT) if ((raw >>> 24) & m) f |= 1 << v;
  return f;
}

// --- the run ---------------------------------------------------------------------------
say(`Paramyth ${VERSION} on ${ON_BRICK ? 'the Brick' : 'a desktop'}; saves in ${DATA}`);
say('open: ' + host.open());
// How a frame reaches the panel. Through SDL's window surface, changed pixels
// only, updating only their rectangle (3): the default, because writing
// straight to the framebuffer (2) goes to a layer the panel does not show
// after the Brick wakes from sleep (2026-11-28). Test switches, gone at the
// next restart: /tmp/paramyth.fb for the framebuffer, /tmp/paramyth.sdl for
// SDL updating everything every frame (0).
const SHOW = host.readFile('/tmp/paramyth.fb') !== null ? 2 : host.readFile('/tmp/paramyth.sdl') !== null ? 0 : 3;
say(`frames: ${['through SDL, every pixel', '', 'straight to the framebuffer', 'through SDL, changed pixels only'][SHOW]}`);
const art = load();
const r = createBrickRenderer(host, art);
const { w: SW, h: SH } = host.size();
const X0 = (SW - W * 3) >> 1, Y0 = (SH - H * 3) >> 1;

let mode = 'title', slot = -1, state = null, lastSaved = '';

// The rooms you have been in, for the map: the Brick's own memory, kept
// beside the save (the simulation does not track it, and the browser has no map).
const seenFile = (n) => file(`paramyth.slot.${n}.seen`);
let seen = new Set(), seenSaved = 0, mapOpen = false;
function loadSeen(n) {
  seen = new Set();
  try { const raw = host.readFile(seenFile(n)); if (raw) seen = new Set(JSON.parse(raw)); } catch {}
  seenSaved = seen.size;
}
function saveSeen() {
  if (slot < 0 || seen.size === seenSaved) return;
  if (host.writeFile(seenFile(slot), JSON.stringify([...seen]))) seenSaved = seen.size;
}
const title = { cur: 0, confirm: -1, note: '', slots: listSlots(), last: 0 };

function save(why) {
  if (mode !== 'game' || slot < 0) return;
  const now = checkpoint(state);
  if (why !== 'exit' && now === lastSaved) return;
  if (writeSlot(slot, state)) { lastSaved = now; saveSeen(); if (why) say(`saved slot ${slot + 1}: ${why}`); }
  else say(`could not save slot ${slot + 1} (${why || 'checkpoint'})`);
}

function begin(n) {
  slot = n;
  const sv = title.slots[n].save;
  state = compatible(sv) ? restore(sv) : createState(freshSeed(n));
  lastSaved = checkpoint(state);
  loadSeen(n); seen.add(placeHere(state)); mapOpen = false;
  mode = 'game';
  say(`slot ${n + 1}: ${compatible(sv) ? 'restored' : 'a new world'}, seed ${state.seed.toString(16)}`);
}

// Title input: rising edges, as the browser's title does it.
function titleStep(frame) {
  const press = (v) => hasVerb(frame, v) && !hasVerb(title.last, v);
  const n = title.slots.length;
  if (press(VERB.UP)) { title.cur = (title.cur + n - 1) % n; title.confirm = -1; }
  if (press(VERB.DOWN)) { title.cur = (title.cur + 1) % n; title.confirm = -1; }
  if (press(VERB.ATTACK)) {
    if (!title.slots[title.cur].save) title.note = 'that slot is already empty';
    else if (title.confirm === title.cur) {
      clearSlot(title.cur); host.removeFile(seenFile(title.cur)); title.slots = listSlots(); title.confirm = -1; title.note = `slot ${title.cur + 1} deleted`;
    } else { title.confirm = title.cur; title.note = ''; }
  } else if (press(VERB.INTERACT)) {
    if (title.slots[title.cur].bad) title.note = 'that save is from another version — delete it to reuse the slot';
    else begin(title.cur);
  } else if ((frame & ~title.last) && title.confirm >= 0) title.confirm = -1;
  title.last = frame;
}

const TICK = 1000 / 60, FRAME = 1000 / 30, QUIT_HOLD = 1000;
let lastFrame = 0, masked = 0;
let last = host.now(), acc = 0, nextFrame = last, startHeld = -1, why = '', cpu0 = host.cpu(), t0 = last, frames = 0;

for (;;) {
  const now = host.now();
  const raw = host.pad();
  if (raw < 0) { why = 'quit signal'; break; }
  if (raw & (1 << BTN.START)) {
    if (startHeld < 0) startHeld = now;
    else if (now - startHeld > QUIT_HOLD) { why = 'held Start'; break; }
  } else startHeld = -1;

  // A long gap means the Brick slept (the power button). Save, and do not
  // replay the missing time as a burst of ticks.
  if (now - last > 2000) { save('woke from sleep'); acc = 0; last = now; }
  acc += now - last; last = now;
  let n = 0;
  while (acc >= TICK && n < 5) {
    const f = toFrame(raw);
    if (mode === 'title') titleStep(f);
    else if (mapOpen) {
      // The map pauses the world. B, Select or Start closes it.
      const rose = f & ~lastFrame;
      if (rose & ((1 << VERB.CANCEL) | (1 << VERB.MAP) | (1 << VERB.INVENTORY))) { mapOpen = false; masked = f; }
    } else if (!state.screen && (f & ~lastFrame & (1 << VERB.MAP))) mapOpen = true;
    else {
      // The button that closed the map is still down: the game must not see it
      // arrive (B would dodge). It is masked until it is let go.
      masked &= f;
      step(state, f & ~masked, SYSTEMS);
      seen.add(placeHere(state));
    }
    lastFrame = f;
    acc -= TICK; n++;
  }
  if (acc > TICK * 5) acc = 0;
  if (mode === 'game') save('');

  if (now >= nextFrame - 2) {
    nextFrame = Math.max(nextFrame + FRAME, now - FRAME);
    if (mode === 'title') r.title(title);
    else r.draw(state, mapOpen ? { map: seen } : {});
    host.show(SHOW, X0, Y0, 3);
    frames++;
  }
  if (now - t0 > 60000) {
    say(`minute: cpu ${(100 * (host.cpu() - cpu0) / (now - t0)).toFixed(0)}% of a core, ${(frames * 1000 / (now - t0)).toFixed(0)} fps, ${mode}`);
    t0 = now; cpu0 = host.cpu(); frames = 0;
  }
  const spare = TICK - (host.now() - now);
  if (spare > 1) host.sleep(spare - 0.5);
}

save('exit');
say(`stopping: ${why}`);
host.close();
