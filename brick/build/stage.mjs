// Assembles the port folder exactly as it ships, for brick/deploy.sh and
// brick/package.sh:
//
//   node brick/build/stage.mjs <dir>     -> <dir>/Paramyth.sh and <dir>/paramyth/
//
// paramyth/ holds the host (brick/out/paramyth), the fonts, the game's modules
// at their own paths (brick/main.js imports ../core/… and ../render/…), the
// pack's manifest and its sheets in art/, and the PortMaster metadata.
//
// The sheets are copied byte for byte as they are: the licensed set's terms
// forbid redistributing it modified (NOTICE), so the Brick reads the
// unmodified PNGs and splits them into cells in memory at launch, as the
// browser does. A missing sheet is left out, and the game draws flat colour.

import { cpSync, mkdirSync, readFileSync, rmSync, existsSync, writeFileSync, chmodSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const OUT = process.argv[2];
if (!OUT) { console.error('usage: node brick/build/stage.mjs <dir>'); process.exit(2); }
const PORT = join(OUT, 'paramyth');
const need = (p) => { if (!existsSync(join(ROOT, p))) { console.error(`missing ${p}: run brick/build/build.sh first`); process.exit(1); } };
need('brick/out/paramyth');
need('brick/fonts/body.font');

rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(PORT, 'art'), { recursive: true });
const copy = (from, to = from) => cpSync(join(ROOT, from), join(PORT, to), { recursive: true });

copy('brick/out/paramyth', 'paramyth');
chmodSync(join(PORT, 'paramyth'), 0o755);
copy('brick/fonts', 'fonts');
for (const p of ['brick/main.js', 'core', 'sim', 'systems', 'render', 'app/save.js', 'assets/sheets/drafts/actors-20.txt']) copy(p);
for (const p of ['LICENSE', 'NOTICE']) copy(p);

// The pack: its manifest, and each sheet as art/<name>.png, unmodified.
const packFile = join(ROOT, 'assets/packs/onebit.json');
const pack = JSON.parse(readFileSync(packFile, 'utf8'));
writeFileSync(join(PORT, 'art/onebit.json'), JSON.stringify(pack));
const shipped = [];
for (const [name, rel] of Object.entries(pack.sheets)) {
  const src = join(dirname(packFile), decodeURIComponent(rel));
  if (!existsSync(src)) { console.log(`  art: no ${name} sheet here (${rel}); it will draw flat`); continue; }
  cpSync(src, join(PORT, 'art', `${name}.png`));
  shipped.push(name);
}

// PortMaster metadata and the launcher.
for (const f of ['port.json', 'gameinfo.xml', 'screenshot.png']) if (existsSync(join(ROOT, 'brick/port', f))) copy(join('brick/port', f), f);
cpSync(join(ROOT, 'brick/Paramyth.sh'), join(OUT, 'Paramyth.sh'));
chmodSync(join(OUT, 'Paramyth.sh'), 0o755);
console.log(`staged ${OUT}: Paramyth.sh + paramyth/ (sheets: ${shipped.join(', ')})`);
