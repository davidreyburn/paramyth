// Renders brick/port/screenshot.png through the Brick's own renderer and the
// stand-in host: a lamp-lit room with a dog in it, at the panel's 1024x768.
//   node brick/port/screenshot.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createHost, stageArt } from '../../tools/brick-host.mjs';
import { encodePNG } from '../../tools/png.mjs';
import { createBrickRenderer, loadSheets, readActors, W, H } from '../../render/brick.js';
import { createState, spawnIn } from '../../sim/state.js';
import { enterRoom } from '../../sim/step.js';
import { floorPlan } from '../../core/gen.js';
import { foesOf } from '../../core/foes.js';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const host = createHost(), art = stageArt();
const pack = JSON.parse(readFileSync(art + 'onebit.json', 'utf8'));
const fonts = {};
['label', 'status', 'body', 'title'].forEach((n, id) => { fonts[n] = { id, ...host.font(id, new Uint8Array(readFileSync(ROOT + `brick/fonts/${n}.font`))) }; });
const r = createBrickRenderer(host, { pack, cells: loadSheets(host, pack, art), fonts, actors: readActors(readFileSync(ROOT + 'assets/sheets/drafts/actors-20.txt', 'utf8')) });
const SEED = 0x1594, plan = floorPlan(SEED, 0, 0), room = plan.cells.find((rm) => foesOf(SEED, 0, 0, rm).length);
const s = createState(SEED); s.site = 0; s.floor = 0; s.room = room;
const p = spawnIn(SEED, 0, 0, room); s.x = p.x; s.y = p.y; enterRoom(s); s.arrivedAt = -999; s.facing = 1; s.lampDir = 0;
r.draw(s);
const { rgb } = host.snapshot(), X0 = (1024 - W * 3) >> 1, Y0 = (768 - H * 3) >> 1;
writeFileSync(new URL('./screenshot.png', import.meta.url), encodePNG(1024, 768, (x, y) => {
  const cx = Math.floor((x - X0) / 3), cy = Math.floor((y - Y0) / 3);
  if (cx < 0 || cy < 0 || cx >= W || cy >= H) return [0, 0, 0, 255];
  const c = rgb[cy * W + cx]; return [(c >>> 16) & 255, (c >>> 8) & 255, c & 255, 255];
}));
console.log('brick/port/screenshot.png');
