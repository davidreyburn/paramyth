# Field Terrain

*2026-11-28. Built the same day (see Done). David, playing on the Brick: "in the overworld the rubble looks
bad, it has square edges that are miscolored. there should be different tiles
for walls or large impassable areas." A plan; nothing here is built yet.*

## What is wrong

**One tile does three jobs.** The Field (`fieldRoom` in `core/gen.js`) is grass
plus `T.RUBBLE` and `T.WALL`:

| Where | Tile | What it should be |
|---|---|---|
| The world's edge: a line round every room that has no neighbour | `RUBBLE`, one boulder a tile | A boundary you read as the end of the world: continuous, unbreakable |
| Obstacles: 2–3 × 1–2 clusters | `RUBBLE`, one boulder a tile | An outcrop: one mass, breakable by a cap ("obstruction is content") |
| Monuments: 1–2 × 2–3 | `WALL`, the dungeon's nine-slice | Weathered masonry standing in grass |

**The miscoloured squares.** `RUBBLE` is an overlay whose base is hard-coded
`FLOOR` (`assets/packs/onebit.json`), so every boulder is drawn on the
dungeon's stone slab, in the stratum's tone, lifted ×1.9 for daylight. On grass
that is a pale square with masonry edges under each rock. The browser draws it
the same way; it is the pack, not the port.

**A hole in the world.** `sim/blast.js` breaks every `RUBBLE` tile in a blast's
square. The edge is rubble, so a cap set against the end of the world opens
it. What walking through the gap does is unchecked: at best nothing, at worst
a room transition to a room that does not exist.

**Monuments borrow the crypt.** `WALL` on the Field uses the dungeon wall set
in the lifted stratum tone, so a ruin outside reads as a piece of corridor.

## The fix

### 1. Tile types that say what they are (`core/grid.js`, `core/gen.js`)

| New type | Solid | Breakable | Used for |
|---|---|---|---|
| `T.BANK` | yes | **no** | the world's edge |
| `T.OUTCROP` | yes | yes, like rubble | Field obstacles |
| `T.RUIN` | yes | no | Field monuments |

`RUBBLE` stays for rubble underground, where it already reads correctly on the
stone floor. `fieldRoom` writes the new types; `sim/blast.js` breaks
`OUTCROP` as well as `RUBBLE`, and never `BANK`. The new types are appended to
`T` and to `SOLID`, so no existing number changes and saves (which store broken
tiles by index, never types) are unaffected.

### 2. Art that tiles as a mass (own art, text, `paramyth-20.txt`)

All three are **connected**: a tile picks its piece from which neighbours are
the same type, as `WALL` already does through `nineslice` and its inner
corners. That is what makes a cluster one outcrop and the edge one bank,
instead of a row of squares.

- **Bank** (the edge): a raised earth bank, grass on its crown, a darker face
  toward the walkable ground. Barrowlands: the land is heaped, and the end of a
  room is the foot of a barrow. 9 pieces + 4 inner corners.
- **Outcrop**: weathered rock, a lit top edge and a shadowed foot, cracks drawn
  sparse so a cap reads as able to open it. 9 + 4.
- **Ruin**: dressed stone gone round at the edges, lichen at the base, in a
  fixed stone tone rather than the stratum's. 9 + 4.

That is 39 cells, drawn and checked at 3× the way the actors were, against
grass, in daylight, beside the Worker.

### 3. The base under an overlay is the room's ground

An overlay's `base` becomes the ground it stands on: `GRASS` on the Field,
`FLOOR` below. One change in how the renderer resolves an overlay (the
manifest says `"base": "GROUND"`), so a rock in grass has grass under it and
nothing else changes underground. Needed even after step 1, because rubble can
still appear on grass where a monument breaks.

### 4. Gates

- Every Field room's edge that has no neighbour is `BANK` its whole length,
  corners included, and nothing in the simulation changes a `BANK`.
- A cap against the edge breaks no edge tile (the hole, as a test).
- Every Field room is still walkable edge to edge; every outcrop is reachable
  to be blasted.
- The pack has a cell for every connected piece of each new type.

## Order

1. The gate for the hole, failing; then `BANK` and the blast rule, passing.
2. The base fix (3): the miscoloured squares go at once, before any new art.
3. Outcrop art and `OUTCROP`; then the bank; then the ruin.
4. Each checked at 3× on the Mac, then on the device in daylight.

## Done (2026-11-28)

- David chose: **an earth bank** for the world's edge, **a fence** where it is
  the Company's (the camp's palisade and its stalls), and **outcrops stay
  breakable**.
- `T.BANK`, `T.OUTCROP`, `T.RUIN`, `T.FENCE`, appended; `breakable()` is
  rubble and outcrop only; a broken outcrop leaves grass.
- The Field's edge is bank, its obstacles outcrop, its monuments and the
  mausoleum's face ruin. The camp was fenced for an hour; David wanted its
  stone walls back, so `#` there is `WALL` again. `FENCE` and its art stay in
  the pack, unused, for wherever a fence is wanted next.
- `tools/gen-terrain.mjs` generates all four as connected sets
  (`terrain-20.txt`, the diffable source of truth's output, and `.png`).
- An overlay's or a connected tile's `base` may be `GROUND`: grass on the
  Field, floor below. `drawsFor` takes the ground; the asset gate resolves
  `GROUND` for both.
- The hole is a gate: a cap against the end of the world opens none of it.

## For David (answered)

- **What is the edge of the world?** Recommended: an earth bank, the foot of a
  barrow, which suits the Barrowlands. Alternatives: a dry-stone wall (the
  Company's fence), a bramble thicket, a cliff.
- **Should outcrops stay breakable?** Recommended: yes, as boulders are now;
  the design calls obstruction content for the cap.
