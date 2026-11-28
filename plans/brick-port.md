# The Brick Port

*v0.2, 2026-11-27. Paramyth reimagined for the TrimUI Brick: the same world and
the same simulation, presented for a 4:3 panel at 400 PPI held in two hands.
Branch `brick-port`.*

## What the Brick is

Allwinner A133P, four Cortex-A53, 1 GB, a **1024×768 panel at about 400 PPI**
(65 mm wide), one virtual pad, no browser. SDL 2.32 on the `mali` fbdev driver
is the display. Facts and their evidence marks live in
`~/code/brick-radio/KNULLI-DEV-NOTES.md`; this plan builds on its ✅ entries and
treats its ❓ ones as experiments.

## Decided (David, 2026-11-27)

- **Reimagine freely** for the device; the browser build is not the template.
- **Text like Brick Radio:** its approved sizes, its look.
- **Controls:** A interact · B dodge/cancel · X attack · Y tool · R1 guard ·
  L1 sprint · **L2 drop** · **Select map** · Start inventory.
- **Art:** needs a plan, and Claude makes what it can (below).

## The format

### A room is a screen, at exactly 3×

*(David, 2026-11-27: "make the rooms based off the size of the Brick screen".)*

A room is **17 × 12 tiles** of 20 px: 340 × 240, drawn at **exactly 3×** to
1020 × 768. A tile is 60 panel pixels, **3.8 mm**, and every art pixel is a clean
3×3 block. The 16 world pixels left at the top (48 panel pixels) are the HUD
band. No camera: you always see the whole room, as the browser did.

- `core/grid.js` says `COLS = 17, ROWS = 12`; the generator, the camp, and every
  gate take their size from it. The camp was redrawn at 17 × 12.
- What the smaller rooms exposed, now fixed: `mainSpace` took the open region
  nearest the centre, not the largest, so a one-tile pocket could swallow both
  stairs; crypt halls had only sixteen layouts; and several test fixtures
  assumed a 30-tile runway.
- **Open:** two combat gates fail — two dogs overlap for 3 ticks, and a circling
  dog does not get all the way round. The dog's orbit (40–54 px) and lunge
  (75 px) were tuned for rooms twice as wide. Whether to retune the dog or keep
  it and accept tighter fights is a design call, best made in hand.
- The tiers still separate within a 15-tile runway: a light Worker breaks
  contact, a laden one is bitten, an overloaded one sooner.

### The map

With a room on one screen, the map is for the **floor**: Select shows the
rooms of this floor as a grid of cells, the one you're in lit, the ones you've
seen in outline, stairs and leads marked, at UI scale with Radio-sized labels.
D-pad scrolls between floors you've visited; B or Select closes it.

### Two layers

| Layer | Logical size | Scale | Holds |
|---|---|---|---|
| World | 340 × 256 | 3× | the room (340 × 240) and the HUD band above it |
| UI | 512 × 384 | 2× | HUD, toasts, menus, map |

The UI layer is **Brick Radio's canvas exactly**, so its approved sizes carry over
as numbers: **30** title, **21** list rows and body, **16** status, **14** labels,
in DejaVu Sans Mono without anti-aliasing. The fonts are baked into bitmap atlases
at build time, so the device needs nothing beyond SDL.

- **HUD:** one band across the top: health, carried bulk against capacity, depth.
  The world fills the rest.
- **Toasts** (what the button will do) sit low over the world, one line, 16 px.
- **Menus** (inventory, appraiser, quartermaster, stash, saves) become Radio-style
  lists: about nine rows, D-pad moves, A acts, B goes back, and a footer showing
  the controls that work on that screen.
- **Quit** is **hold Start** (about a second, with a fill so you see it coming): it
  saves and returns to EmulationStation. B is taken by dodge, so the Brick habit
  of holding B can't be used.

### Time and battery

- The simulation ticks at a fixed 60 Hz, as it does now.
- The world is drawn at most 30 times a second, and not at all when nothing
  changed. Menus redraw on input only.
- Power button sleep pauses the game; the save is written on suspend and on quit.

## The stack

`core/` and `sim/` are pure ESM with no DOM, so they run unchanged. The Brick
needs a different host under L5, not a different game.

| | Browser | Brick |
|---|---|---|
| L0–L4 `core/` `sim/` | as is | **as is**, byte for byte |
| JS engine | V8 / JSC | **QuickJS-ng**, embedded |
| Drawing | Canvas2D | the subset `render/` uses, in the host's C |
| Display | `<canvas>` | SDL2 window **surface**, never `SDL_Renderer` |
| Input | keyboard, Gamepad API | SDL joystick → the same `VERB` frame |
| Saves | `localStorage` | files in `/userdata/system/configs/paramyth/` |
| Package | Pages, PWA | PortMaster zip: `Paramyth.sh` + `paramyth/` |

- **Why not pygame:** a second sim in Python would break replay, the load-bearing gate.
- **Why not Node:** it isn't on the device, it's about 100 MB to bundle, and it still has no canvas.
- **Cross-compile** with the recipe proven for LittleGPTracker
  (`~/code/brick-config/lgpt/build/`), linking the device's own `libSDL2`.
- The renderer reuses `render/`'s logic but not its layout: a Brick
  `render/brick.js` draws the two layers above, and `app/` splits into what is
  browser-only and what both hosts share (the loop, toasts, the menus' state).

**Risk: speed.** QuickJS is an interpreter on a slow core. The 60 Hz tick
has to fit, and so does the light pass, which builds `ImageData` every frame in
JS today. If either doesn't fit, the busiest code moves into the host as native
calls; we don't change the stack.

**Risk: determinism across engines.** `core/gen.js` and `sim/state.js` call `Math`
functions like sine, whose last bits ECMAScript doesn't pin. The spike compares
room hashes and a replay between Node and QuickJS; a difference is a kernel bug
to fix in `core/`, not a porting problem.

## Art

### Where it stands

The pack manifest records the licensed 1-bit set as **cleared to ship as is, not
to derive from** (DJ, 2026-09-25), so a Brick zip may carry it. It is not in the
repository; the build copies it from `inbox/1-bit tileset/`.

What has no art yet, from the manifest's own notes:

- **The Worker and the foes are glyphs** (`@`, `D`, `S`). On a 3× handheld they
  are the most-looked-at things on screen, so they come first.
- Stations borrow a table, a chair and the chest. There is no pillar, the niche
  borrows a grate, and the blast scar borrows rubble.

### How it gets made

- **Text art, as now.** `#` light, `@` dark, `.` clear, 20 × 20, in the format
  `tools/build-sheet.mjs` already builds. The diff shows pixels, the stratum
  remap tints it, and it owes nothing to the licensed set.
- **Claude draws it,** renders it at 3× on a lit floor, looks at the result,
  and redraws. Then David judges it on the device, from a screenshot and in his
  hand.
- **Texture is generated,** as the grass already is: seeded noise for floors,
  scatter and scars. Characters and objects are drawn by hand.
- **Animation is cheap and few-framed:** two walk frames per facing, one for
  attack, one for dodge, one for hurt. Left is right flipped, which the renderer
  already does. Foes get a telegraph frame (the dog's crouch, the Sentinel's
  wind-up), because a telegraph is how a fight is read.

First drafts: `assets/sheets/drafts/actors-20.txt` (Worker down, up and right;
rot-touched dog; Sentinel). They aren't wired into a pack yet.

### Order

1. Worker: three facings × idle and two walk frames, then attack, dodge, hurt.
2. Dog and Sentinel: idle, move, telegraph, hurt.
3. The quartermaster and the appraiser as people, not furniture.
4. Pillar, niche, scar.
5. Optionally, own floors and walls, so a release depends on no licence at all.

## Spike: proves or kills the plan

A few hundred lines, run on the device, because every Brick surprise so far
showed up in the first ten minutes there.

1. QuickJS-ng + SDL2 host, cross-compiled; a 340 × 256 canvas scaled 3× into a
   1024 × 768 window surface. Clean exit to EmulationStation on SIGTERM.
2. Load `core/` and `sim/` unchanged; run replay and purity; compare a room
   hash with Node's.
3. Time `step()` over a recorded log: **ms per tick**, budget well under 16.
4. Draw a real room with the draft Worker and a per-pixel lamp: **ms per frame**,
   and CPU per thread over a whole minute.
5. Read the pad into the `VERB` frame; walk the Worker around.
6. David, one minute with it in hand: is a 3.8 mm tile the right size, does the
   Worker read, is the room the right size in the hand?

Nothing on the device is started without saying so first (the `brick` skill's
rules apply); test scripts go in `/tmp`, never under `roms/ports/`.

## Spike results (2026-11-28, on the Brick)

QuickJS-ng v0.17.0 embedded in a 1.2 MB host, cross-compiled on aleph, linked
against the Brick's own SDL2. Launched through EmulationStation, closed by it
cleanly, removed afterwards.

| Question | Answer |
|---|---|
| Does the stack run? | **Yes.** `mali`, a 1024×768 `RGB888` window surface, the pad as "TRIMUI Brick Controller" (17 buttons, 1 hat) |
| Same world as Node? | **Yes.** World hash `355d84be` over 246 rooms and state hash `9fe6d090` after 3600 ticks, both identical to V8; replay holds |
| Does the tick fit? | **Easily.** 0.28 ms per tick in the bench, 0.5–0.8 ms in play, 2.9 ms worst; the budget is 16.7 |
| Does drawing in JS fit? | **No.** 156 ms a frame (tiles, sprites and a per-pixel lamp over 87k pixels): 6 fps, a whole core |
| Present cost | 15 ms a frame for the full panel, as the manual predicted |
| The pad | D-pad on the hat, B on 4 and A on 5, as the manual's table says |

So the plan holds, and its fallback is now the plan: **drawing moves into the
host**. JavaScript decides what to draw (a list of fills, blits and the lamp's
centre); C does the pixels. Expect a frame in single-digit milliseconds.

Present is the next cost: 15 ms at 30 fps is about 45% of a core before
anything is drawn. Two levers: redraw only the tiles that changed and push those
rectangles (`SDL_UpdateWindowSurfaceRects`), and drop to 20 fps when nothing
fast is on screen. Both to be measured, not assumed.

## Spike 2 results (2026-11-28): drawing in C, and how to show a frame

JS sends fills and sprite blits; the host draws an 8-bit indexed canvas and
applies the lamp by choosing a palette row per pixel while it scales 3×.
Scripted walking for phases 1–3, the pad for phase 4.

| Phase | CPU (one core) | A frame |
|---|---|---|
| SDL surface + `SDL_UpdateWindowSurface`, 30 fps | 69% | 1.2 ms JS + 5.5 write + 12.7 push |
| `/dev/fb0` written directly, 30 fps | **37%** | 1.7 ms JS + 7.4 write |
| `/dev/fb0` directly, 20 fps | **30%** | the same |
| `/dev/fb0`, 30 fps, a whole minute | **38%** | 1.7 + 7.6, 20.8 worst |

- Drawing in C took a frame from 156 ms to under 10. The stack holds.
- **Writing the framebuffer directly halves the cost.** fb0 is 1024×768 with a
  16384-line virtual height, `yoffset` 0, XRGB; the frames landed in it.
- **Confirmed on the panel** in a rerun (David: "a hooded figure walking around
  in the darkness", during the direct phases). The first run showed nothing
  because the battery saver had dimmed the screen before launch (5 min idle) and
  the scripted phases press nothing. The host now keeps
  `/var/run/battery-saver/paramyth.pause` while it runs and removes it on exit;
  both checked. The rerun matched: 68% SDL, 38% direct at 30 fps, 28% at 20.
- A game tick costs 1.2–1.6 ms in play with two dogs, against 0.28 ms in the
  camp-heavy bench: about 9% of a core at 60 Hz. Watch it as systems are added.
- What's left is writing 3 MB of pixels per frame. Next: compose the frame,
  compare it with the last one, and write only the pixels that changed. The
  lamp moves with the Worker, but only its band edges change.

## Spike 3 results (2026-11-28): the real renderer, and only what changed

`render/brick.js` draws through the same pack manifest and the same cell code as
the browser (`drawsFor`, `variantFor`, `glazeFor`); the licensed sheets become
light/dark/clear cells at build time (`brick/build/pack-art.mjs`, output in the
ignored `brick/out/art/`). The room is drawn once and kept by the host; the
host writes only the pixels that changed, and skips rows whose colour numbers
and lamp did not change. A screenshot mid-walk is clean.

| Phase, 30 fps | CPU (one core) | JS + write a frame | Pixels written |
|---|---|---|---|
| Every pixel, walking | 41% | 1.8 + 8.8 ms | 87,040 |
| Changed only, walking | **26%** | 1.7 + 3.8 ms | ~1,800 |
| Changed only, standing | **15%** | 1.8 + 0.3 ms | 0 |

- Re-deriving 204 tiles a frame had cost 20 ms of QuickJS; keeping the room
  took it to 1.8 ms.
- Times in ms move with the clock: the governor lowers it as load falls, so the
  same tick measured 0.55 ms at 70% load and 1.3 ms at 30%. Compare CPU shares.
- The buttons: A, B, X and Y arrive under their printed names (David pressed
  each once), matching KNULLI-DEV-NOTES §4.
- What is left standing still is the game itself: 60 ticks at ~1.3 ms is 8% of
  a core, and 1.8 ms of JS a frame is 5%. Both are fine for now.

## Layout (proposed)

| Path | What |
|---|---|
| `brick/host/` | C: QuickJS embedding, SDL2 window, drawing subset, pad, files |
| `brick/main.js` | The Brick entry: wires `core/`, `sim/` and `render/brick.js` to the host |
| `render/brick.js` | The two-layer renderer |
| `brick/fonts/` | Baked DejaVu Sans Mono atlases at 14/16/21/30 |
| `brick/Paramyth.sh` | The launcher: logs, syncs, `exec`s the host |
| `brick/build/` | The cross-compile container and script |
| `assets/sheets/drafts/` | Art in progress, before it joins a sheet |
