# Marks and Origins

*v0.1, 2026-09-26. Phase 1 built as 0.9.0. The design is in
`design/provenance.md`, "The base layer"; this is the plan for getting it into
the game in a way that is minimal and viable first, expandable, and fun.*

## What was true, and what was wrong with it

- "Mark" meant *evidence of an act*: thirteen strings, one per act, invented
  inline in `core/provenance.js`. `design/provenance.md` had eight classes. The
  code had walked away from the doc.
- `possessionsOf` had worked since 0.4.0 and the player's only handle on it
  was a **name** in a text line. Names do not recur legibly. Nothing on the
  glass ever said *you have seen this before*.
- Every item was its category — `sword`, `trinket` — so the world had objects
  and no *things*.
- Stats never change (`plans/review-2026-09-24.md`), so Lore is 0 forever and
  any design that needs Lore to be fun is not fun.

## The shape

**Everything derives from what already exists.** Every chain begins with a
`made` event whose actor has a house. So:

```
house          → society     a lookup, no new generation dimension
house          → sigil       if the house has one, and a premium roll passes
society × kind → name        a written pool
chain acts     → wear        the existing evidence table, demoted
```

No new address fields, no new delta, no save change, no schema bump. Three
pure functions and two tables. And because the room's occupant makes half of
what lies in their grave, **a trove's items visibly share a sigil**.

## Phase 1 — built (0.9.0)

| Piece | Where |
|---|---|
| `HOUSES` per era, each `{ name, society, sigil? }`; `SOCIETY`, `SIGILS`, `WEAR` | `core/provenance.js` |
| `societyOf`, `markState`, `wearOf`, `worthOf` — pure functions of the chain | `core/provenance.js` |
| The premium roll, once, at the making | `chainOf` |
| `NAME_POOLS`, `nameOf` — society × kind, ~75 written names | `core/names.js` |
| `viewOf(s, key)` — three axes gated by Insight / Lore / Swift and `known`; four mark states | `sim/record.js` |
| `itemValue` as an **estimate** from what is visible, or the truth when every axis is read | `sim/record.js` |
| Names in the toast, the panel, the status page | `sim/prompt.js`, `render/canvas.js` |
| The four-line readout | `render/canvas.js` |
| Sigil glyphs, overridable per pack | `assets/packs/onebit.json` `marks` |

Gates: every society, sigil, wear category and written name reachable; Scrapper,
Bandit and Unrecorded never marked; a sigil is a premium (most quality goods
bear none); effaced only ever from `defaced`; the surface makes nothing
imperial and the depths nothing crude; mark, origin, wear and name are pure; a
blind eye sees only `[?]`; a Worker never learns *which* society; a Worker
still tells crude from made from alien; the fee reads all three; the eight
glyphs render on the device's font and no two are the same picture at 8px.

### Deliberately not in Phase 1

- Lore tiers above what a Worker has. The data is there (`SOCIETY[*].tier`);
  it lights up when stats move.
- Any change to the chain, leads or the inversion. They are the deeper record.
- Free Kingdoms swords. The era-0 kind table has no swords, so the Free
  Kingdoms make pots, bones and trinkets until Phase 2 gives a society its own
  kind pool.

## Phase 2 — expandable

- **Society constrains kind.** Kind is picked first, exactly as today; society
  is then picked from those *allowed for that kind at that depth*. A Depths
  crystal exists; a Depths chair does not, because no pool names one. Adding
  content is adding a `(society, kind)` pair with names.
- **Unrecorded's alien objects**, Outer Lands houses, Depths — as pools first.
  "Physically unheard of" is a name until it earns a sprite.
- **Lore tiers**: 1 resolves Free Kingdoms and Aurelion, 2 Old Empire and
  Outer Lands, 3 Depths against Unrecorded. Data now, live when stats move.
- **Sigils as art.** `marks` in the pack maps a sigil id to a glyph today and
  to a cell tomorrow, which is `design/provenance.md`'s part-based sprite
  composition arriving through the same swap point as everything else.

## Phase 3 — the multipliers

- **Effacement as a player verb.** `[—]` is visible now from the chain; a file
  makes it something you can *do*, which is the first amendment and the start
  of forgery.
- **Commissions by sigil** (backlog #1): the factor slides a sigil, not a name.
- **Stat advancement** is a dependency, not part of this. The plan lights up
  axis by axis as it lands.

## Risks

- **Eight sigils is a small vocabulary.** A player sees all eight within an
  hour, so a sigil can never identify a *person* — only a lineage or a class.
  Origin and stratum do the narrowing. Chosen, and worth watching in play.
- **Once the eight are learned, Insight alone gives the society.** Also chosen:
  the character needs Lore to name the house; the player learning the mapping
  is real mastery. Lore's long-term job is *name the house, and say whether the
  mark is real*.
- **The glyph gate proves the desktop font, not the Retroid's.** It is in the
  page gates so that the device pass runs it. Until then, "renders here" is the
  least-verified claim in this release.
