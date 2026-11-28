# The Wide Field

*2026-11-28. David: "this thing needs an overall jolt of fun. the basic idea is
proven out, now the company camp needs to be larger and more realistic in its
design. the overworld needs to expand out farther, with fewer hard limits
immediately. there should be large inaccessible buildings as well as ruins you
can go in, and at the edges of the area are the Rotfields, which will begin to
spawn shambler enemies and damage you if you walk into it." A plan; nothing
here is built yet.* **Built 2026-11-28, steps 1–5 (see Done).**

## Where it stands

- **The Field is six rooms**, 3 × 2 screens: the camp is room 0, one mouth
  stands two rooms away, and an earth bank closes every side the world ends
  on. You meet the edge of the world on your second screen.
- **The camp is one screen**: three stalls in a walled yard.
- **One site.** `design/world-shape.md` calls the surface "a field of mouths
  over a connected underworld", dozens of them. The address model already has
  `site`; only site 0 is ever used.
- **The Field shares the dungeon's 3 × 2 room grid** (`GW`, `GH`). It needs its own.

## The shape

### A field of many rooms, the camp at its heart

**9 × 7 rooms** (153 × 84 tiles; a minute and a half to walk across), with
the Company Camp at the centre. Distance from the camp sets everything:

| Ring | Rooms from camp | What is there |
|---|---|---|
| **The camp** | 0 | 2 × 2 rooms, authored |
| **The near Field** | 1–2 | Open grass, a track from each camp gate, ruins to explore, few dogs |
| **The far Field** | 3 | Mausoleum mouths, buildings, ruins, dog packs |
| **The Rotfields** | 4 (the outer ring) | Rot ground that hurts, shamblers, the richest ruins |
| **Deep rot** | beyond | The world's edge: rot too thick to cross, not a bank |

Room edges are open everywhere inside the Field: crossing is walking. The only
hard edge is the deep rot at the very outside, which reads as danger, not as a
wall.

### Many mouths, many sites

**One mouth per site**, 6 to start (world-shape wants 30–50 eventually), in
the far ring, spaced so no two share a room or a neighbour. Going down mouth
*k* puts you in site *k*'s mausoleum; coming up puts you at mouth *k*. The
Field itself belongs to no site. This is what lets the Deep connect mausoleums
later, which is the game's central progression.

### The camp: larger, and a place

2 × 2 rooms (34 × 24 tiles), authored, stone-walled (David), with two gates,
north and south, each opening onto a track:

- the **quartermaster's store**: a counter under an awning, crates stacked behind;
- the **appraiser's tent**, lamplit, a table and a lens;
- the **strongroom** for the stash, a barred door;
- **bunk tents** in a row, a **cookfire** with benches, a **well**;
- a **wagon yard** with a cart and barrels, a **notice board**;
- a **watchtower** at a corner, which can't be climbed yet;
- workers about: people at the fire and the wagons, ambient, not yet talking.

Every station stays reachable from both gates; nothing hunts inside the walls.

### Buildings you can't enter, ruins you can

New Field archetypes, chosen by ring and hashed per room:

- **Buildings**: large, whole, shut: a barn, a chapel, a stone hall, a
  shuttered house, 4 × 3 to 7 × 5 tiles. A roof drawn from above, a facade
  with a door that doesn't open. Landmarks, and the reason the land looks
  lived in once.
- **Ruins you go in**: the same buildings, roofless and broken. Walls with
  gaps, rubble, a floor, and **salvage**: the Field's first loot, a reason to
  walk it and not just cross it. Richer toward the rot.
- **Copses** (trees as one impassable mass, like the outcrops), and the outcrops.
- **Tracks**: worn dirt paths from the camp's gates out toward the mouths, so
  the way somewhere is readable from the ground.
- **Cellars**, later: a stair in a ruin down to a one- to three-room floor of
  its own. Not in the first pass.

### The Rotfields

**Rot ground** (`T.ROT`): walkable, purple-red, spreading in tongues and
patches from the outer ring inward. Its edge is ragged noise, thickening
toward the outside until it becomes deep rot, which is solid.

- **Standing on rot hurts:** 1 health every 90 ticks (1.5 s), more on deeper
  rot. A first touch says so ("The ground is rotten"), so it's never a mystery.
- **Spore light:** pale-green motes rise from rot. That's the palette's one
  cold-bright colour ("its scarcity is what makes fungal light read as wrong").
  The danger is visible from a distance, in the dark and in daylight.
- **Shamblers** rise from rot while you are near it:
  - slow (about half your walk), tough (twice a dog), relentless: they walk
    straight at you;
  - a telegraphed swipe (arms raised, a beat, then the blow); you can outwalk
    one, and a pack makes a wall;
  - up to 2 at a time in the outer ring, 4 deeper; one rises every ~6 s while
    you're on or beside rot, never in a room you can see the camp from;
  - **they stay on the rot**: a shambler won't step onto clean ground. The
    rot is the danger; the Field stays a hub you can cross;
  - when they fall they burst in rot-red, like the dogs.
- Spawning is deterministic (keyed to the room and the tick), so replay holds.

## The work, in order

1. **The Field's own grid**: `FW × FH` = 9 × 7, the camp at the centre, the
   Field site-less, mouths per site. A save schema bump (1 to 2): an old save
   on the Field moves to the camp, and its Field-only records (broken tiles,
   drops, remains on the surface) are released; below ground nothing changes.
   The map shows a window of the Field around you.
2. **The camp**, authored at 34 × 24, with its props as art.
3. **Field archetypes**: buildings, ruins with salvage, copses, tracks; the
   rings.
4. **The Rotfields**: `T.ROT` and deep rot, damage over time, spore motes,
   the warning.
5. **Shamblers**: the foe (`core/foes.js`), its machine in `systems/combat`,
   spawning, its sprite and telegraph.
6. **Tuning on the Brick**: walk times, rot damage, shambler numbers.

Each step ships with gates:
- every mouth, gate and station reachable from the camp;
- every Field room crossable, and no room sealed;
- nothing hunts in the camp;
- rot hurts only on rot, and shamblers never leave it;
- spawning reproduces under replay, and its caps hold;
- the camp is identical in every world;
- an old save loads and lands in the camp.

The atlas tool grows a whole-Field view, coloured by ring, the way world-shape
says such bugs are caught.

## Done (2026-11-28)

David's answers: 9 × 7; the camp is **a central building with three rooms off
it**; six mouths; rot hurts **and can make cargo Filthy**, a name that overrides
its adjective; shamblers **follow you off the rot, but no more rise** once
you're off it; ruins now, cellars later; old saves not migrated (schema 2).

1. The Field's own grid, rings, six mouths each its own site; moves check the
   neighbour really is beside you; the map shows a 5 × 4 window.
2. The Company's house: a hall, the quartermaster's store, the strongroom,
   the appraiser's office; a trodden yard all round where the tracks arrive.
3. Tracks to every mouth; whole, shut buildings; ruins with salvage; copses;
   rings choosing what stands where.
4. The Rotfields: rot by noise from the edge (a third of the outer ring),
   deep rot as the world's edge, a point every 1.5 s, Filthy cargo, spores.
5. Shamblers: the Sentinel's machine, slow and tough, arms raised to wind up;
   they rise every 6 s on rot (2, or 4 in rotten rooms), follow you off it,
   and are never remembered when killed.

Found on the way: on open ground a laden runner escapes a dog (0 of 8), which
the old camp's walled row had hidden. Reported by the combat gate as a
measurement for David; the dog is unchanged.

## For David (answered)

1. **Size.** 9 × 7 rooms recommended. Smaller (7 × 5) is quicker to cross and
   to build; larger wants roads and a faster way home.
2. **The camp's footprint.** 2 × 2 rooms recommended: big enough to feel like
   a place, small enough to cross in ten seconds.
3. **Mouths.** 6 to start, each its own mausoleum.
4. **Rot damage.** Health only, 1 per 1.5 s. The alternative also corrodes
   cargo (fragile things break), which is harsher and more Paramyth.
5. **Shamblers stay on the rot?** Recommended yes. If they follow you off it,
   the whole outer Field becomes a chase.
6. **Ruins first, cellars later?** Recommended.
