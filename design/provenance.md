# Provenance

*v0.2, 2026-09-26. Chains are **amendable**: the truth is computed and
immutable, the record is written and contestable. v0.2 adds the **base layer** —
mark, origin, wear — in front of the chain.*

## The three tiers

This is the whole design, and everything below is consequence.

```
truth    = chain(item)                 pure function of address. Immutable. Arithmetic.
record   = truth ⊕ amendments          what is written down. Mutable, contestable.
view     = redact(record, actor)       what this character can perceive.
```

**What happened cannot be changed. What is written about it can.**

A forger does not alter history — they alter the record. An appraiser does not
discover truth — they add authority to a claim. A buyer pays for the *record*.
And a character with enough Insight or Lore reads closer to the *truth*, which
means they can detect that a seam exists.

That detection is not a judgement call and there is no judge model in the loop:
`record ≠ truth` is a comparison of two computed values. It is the Babel
verifier — a claim about the world that is true or false as arithmetic —
turned into the central economic mechanic of a game.

## Truth: the computed chain

An item's chain is a pure function of its address, per `pure-world`. It is an
ordered list of events, oldest first:

```
event = { era, actor, act, place }
```

- **era** — position in the world's periodization; derived from the site's depth
- **actor** — an actor address, resolving through L1 to name, house, faction, fate
- **act** — a verb from a closed vocabulary
- **place** — a site address

**Act vocabulary** (closed, versioned, ~16 entries): `made · owned · carried ·
gave · sold · stole · lost · hid · bled-on · killed-with · killed-by ·
repaired · defaced · consecrated · interred · buried-with`

Chain length scales with depth, because depth is era:

| Stratum | Typical chain | Actors |
|---|---|---|
| Field, Mausoleums | 2–4 events | Salvagers, Red Hand, Aurelion war dead |
| Barrow Deep | 5–9 events | Imperial houses, Archive, Temple |
| Frontier Halls | 8–14 events | Lost Empire, Old Apostles |
| Fundament and below | long, and strange | **Not people** |

## The base layer: mark, origin, wear

*Settled with DJ, 2026-09-26. Built in 0.9.0.*

A chain is never shown as a list of facts. In front of it sit **three things
about an object that could plausibly be known** without a scholar, each
independently readable, each read by a different stat:

| Axis | Is | Reader | Count |
|---|---|---|---|
| **Mark** | one of eight house sigils, or none | **Insight** | 8 |
| **Origin** | which society made it | **Lore** | 8 |
| **Wear** | what its history did to it, physically | **Swift** | 6 |

Independence is what multiplies: eight sigils × eight societies × a handful of
wear states is a large, legible space from a tiny vocabulary. And every axis
derives from the chain — the mark and origin from the maker's house, the wear
from the acts — so nothing is stored and saves do not change.

### Societies

| Society | Where it belongs | Coarse | Marks? |
|---|---|---|---|
| **Scrapper** | surface | *crude* | never — nothing worth marking |
| **Bandit** | surface. The Red Hand. Never sworn to anyone | *crude* | never |
| **Free Kingdoms** | surface, recent: the Company, Ashmark | *made* | yes |
| **Aurelion** | the war dead; Grimhaven | *made* | yes |
| **Old Empire** | the imperial strata | *made* | yes |
| **Outer Lands** | rare at any depth — trade goods travel | *made* | yes |
| **Depths** | the Fundament and below | *alien* | one sigil, which is not quite a mark |
| **Unrecorded** | commoner the deeper you go | *alien* | never — alien makes with no concept of an artisan's mark |

**Origin is where it was made, not where you found it.** A bandit hold is full
of goods made elsewhere; "Bandit" as an origin means *crudely made by bandits*.
The Aurelion sword in their camp is Aurelion-made and stolen, and the chain
records the theft. That is what keeps a bandit hold worth robbing.

**Unrecorded is told apart by what it is, not by a stamp.** A seamless vessel
bears no sigil and needs none; it cannot be mistaken for a scrapper's cookpot.
Unrecorded rising with depth is the base layer's own version of *below, the
names stop working*.

### Marks

A sigil belongs to a **house**, and recurs across everything that house made.
That recurrence is the point: a name in a text line does not recur legibly, a
shape does. Three urns bearing `Þ` is a pattern a player notices unprompted —
and it is the first time the actor-graph inversion has had a *picture*.

A sigil is a **premium** mark. Even in a marking society most things bear none,
so a sigil's mere presence is free information: an hour in, a player knows
*marked means carry it*; then the skill moves up a level to *which* mark; then
to *whether the mark is genuine*. Three tiers of mastery from one bit.

Eight sigils, eight houses: two Aurelion, two Free Kingdoms, two Old Empire,
one Outer Lands, one Depths. The glyphs are abstract on purpose — a sigil you
must learn is more Vance than a picture of dirt — and are drawn from the two
blocks every monospace font ships, chosen for distinct silhouette at 8px:

`Þ`  `Ω`  `Ξ`  `§`  `Δ`  `Ψ`  `¤`  `Ø`

**The mark has four states**, and the fourth is where the mystery lives:

```
[Þ]   read
[?]   there is a sigil and you cannot read it
[—]   there WAS a sigil and someone filed it off
      (nothing)   genuinely unmarked
```

`[?]` strictly means *your* eyes failed; it never means the world has no
answer. `[—]` is effacement: visible as effacement, silent about what it
concealed. It costs nothing now, and it is the square forgery will land on.

### Wear

The act table survives, demoted to the one job it was always good at. Six
categories — `polish` · `staining` · `grave-dirt` · `inscribed` · `repair` ·
`effacement` — each read by Swift at a tier. `inscribed` is deliberately split:
Swift sees that there is engraving; what it *says* is Lore's, later, and is the
hook language deciphering needs.

### What a Worker sees

A Worker starts at Insight 1, Swift 1, **Lore 0** — and stats do not yet move.
So out of the box you see *the sigil and the wear, and cannot say where it is
from*. That is the fairness rule from `design/core-loop.md` landing exactly:
enough to judge whether a thing is worth a question, not enough to answer it.
At Lore 0 origin still resolves to a **coarse class** — crude, made, alien — so
junk is told from quality and quality from the strange, without anyone being
told which quality.

```
Aurelion arming sword · bulk 3 · 21 scrap (est.)
[?]  made
worn smooth · stained · [?]
```

What the appraiser sells is **origin**, which is also the biggest price
multiplier. The economics and the fiction agree without being forced.

### Worth

Origin sets the band, a sigil multiplies it, wear moves it a little either way.
This replaces summing thirteen per-act numbers with something a player can
*estimate*: the price shown is the true one when every axis is read, and
otherwise an estimate built from what this character can see and nothing else.
A marked thing therefore prices higher for a Worker before anyone tells them
why, and the fee buys the one number that moves it most.

### The deeper record

None of this replaces the chain. **Mark, origin and wear are the layer that
could plausibly be known; who exactly, and what they did, and where, is the
deeper record underneath.** `possessionsOf`, leads and the appraiser's full
reading all survive intact — this is their legible front door. Sigil narrows to
a house, society and stratum narrow further, and the *name* is what you pay for.

Once a player has learned the eight sigils, Insight alone tells them the
society. That is chosen, not accidental: the character needs Lore to *name the
house*, and the player learning the mapping themselves is real mastery rather
than a stat purchase. It also sets forgery up: a player who has learned to trust
sigils is a player who can be sold one.

### Names

Every portable thing has a name, and a name is **society × kind**, chosen once
per address: *Aurelion arming sword*, *notched hanger*, *Vault canopic jar*,
*ring of black glass*. Written, not generated — the texture is the point. Only
the (society, kind) pairs that can occur are filled; a pair with no pool keeps
the kind's plain label, which is how a chest stays a chest without a hole
showing. Phase 2 lets a society *constrain* which kinds it produces at all.

## The record: amendments

An amendment is a delta entry attached to an item address:

```
amendment = { author, kind, claim, era }
```

| Kind | Effect on record | Who |
|---|---|---|
| **attest** | Confirms an event; adds market authority | Guild appraiser, scholar |
| **assert** | Claims an event without authority | Anyone. Sellers, rumors, you |
| **annotate** | A note with no market effect | You, labeling your own stock |
| **efface** | Removes an event from the record | Anyone with a file and a reason |
| **forge** | Inserts a false event, with fabricated marks | Specialists, at a price |
| **inherit** | Appended automatically by play | The world |

`inherit` is the one that writes itself. You carried it, you killed with it, you
died holding it — the chain records that, unprompted, forever. **Your corpse
writes provenance**, and an appraiser three regions and forty hours away will
one day read your own name back to you.

Amendments are cheap to store: an author id, a kind, and a claim, attached to an
address. A mature world's amendment table is kilobytes.

## Detection

When `record ≠ truth`, a **seam** exists.

- **Below the threshold** — the character sees the record and believes it.
- **At the threshold** — the character perceives *that something is wrong*. A
  stamp sits a half-millimetre proud. The wear does not match the claimed
  ownership. The grave-dirt is from the wrong stratum.
- **Well above** — the character reads what the record conceals.

Insight finds physical seams; Lore finds historical ones — a claim that cannot be
true because the named house was extinct by that era. The two catch different
forgeries, which is a reason to build for one or the other, or to pay someone
who did.

**And you have a record too.** Sell an attested forgery and get caught, and an
amendment is written against *your* name. The player is an actor in the graph
like any other, with a chain that follows them.

## The actor graph, and how troves are found

Actors are addresses. `actor(id)` yields name, house, faction, era, fate. And
because chains name actors, the relation inverts:

```
possessionsOf(actorId) → the set of item addresses whose chains name them
```

**This is the treasure map, and it is the answer to how a player uncovers
troves, graves and storehouses.**

You recover a signet ring. Insight reads the heraldry; Lore names the house; the
chain's `interred` event names a place you have never been. That place exists,
at that address, with the rest of that person's grave goods still in it —
because the same function that generated the ring generated them.

The deduction chain in practice:

1. Find an object with a legible mark.
2. Resolve the actor. Now you know a name.
3. The actor's other possessions are computable. Some you already hold.
4. One of the events names a **place**.
5. Go there. It is real, and it is stocked, because it was always computed that
   way.

Every discovery vector the design wants is a different route into that same
loop. **Language deciphering** makes inscriptions readable, unlocking `place`
events you could see but not parse. **Pursuit of bandits** works because a Red
Hand raider carries goods with chains, and the chains name where they camp.
**Adventure** is the brute-force version: walk in and find it.

### Guaranteed solvability

The risk I flagged early is real: if cross-references only *sometimes* resolve
within reach, the deduction loop feels broken rather than deep. So it is a
constraint on the generator, not a hope.

**For every region, seed a set of resolved actors whose full possession set is
placed within that region's reach.** There is always a deducible trove nearby.
Beyond those, cross-references may run anywhere — including down — and those are
the long threads that pull a player deeper than they meant to go.

This wants a gate: *for N sampled regions, assert at least K resolvable actors
whose possessions are all reachable without leaving the region.*

## Perception, by stat

`viewFor(actor, item)` is the single function. No separate knowledge store, per
`view-redacts`.

| | Low | Mid | High |
|---|---|---|---|
| **Insight** | A sigil is present: `[?]` | The common sigils, by shape | The rare ones; a filed-off sigil seen *as* filed off |
| **Lore** | The coarse class: crude / made / alien | Free Kingdoms, Aurelion by name | Old Empire, Outer Lands; then Depths against Unrecorded |
| **Swift** | The common wear: polish, staining, grave-dirt, engraving | Repair, effacement | *(the hands feel a forged stamp sitting proud — later)* |
| **Charm** | — | What a buyer will believe | What the *dead* remember of it |

Charm's high tier is the strange one and it should stay strange: carrying a
dead man's goods changes how his kind respond to you. That is a combat and
dialogue effect derived from provenance, and it is the cheapest possible bridge
between the salvage layer and the encounter layer.

**Appraisal services** are the alternative to having the stats. They cost coin
and time — and **they report**. The Guild learns what you found, and factions
act on what the Guild knows. So a perceptive build is not buying knowledge, it
is buying **privacy**, and both routes stay live.

## Layer placement

- **L1** — `item(address)`, `actor(id)`, `site(address)`. Pure.
- **L2** — `chain(item)`, `possessionsOf(actor)`, `marksOf(chain)`. Pure, from L1.
- **L3** — the amendment table, and what this player knows. The only mutable part.
- **L4** — `appraisal`, `language`, `economy`, `forgery` as separate systems that
  read L2/L3 and never each other.

`forgery` is deletable: remove it and no amendment of kind `forge` is ever
written, every record equals its truth, seams never occur, and the game is a
simpler and entirely playable one. That is the module test passing on the most
entangled-looking system in the design.

## Open questions

1. **Amendment authority decay.** Does an attestation from a discredited
   appraiser lose force retroactively? Interesting, and it makes the record
   time-dependent, which complicates `viewFor`.
2. **Can the player efface their own inherited entries?** Filing your name off a
   thing you did is thematically loud and mechanically a reputation-laundering
   exploit. Probably yes, probably expensive, probably leaves a seam.
3. **Chain length ceiling.** Fundament-era chains want to be long. Rendering and
   reading a fourteen-event chain on a 640×360 screen is a UI problem before it
   is a design one.
4. **Do non-human actors resolve to names?** Below the Fundament the `actor`
   field points at something the name-generator has no vocabulary for. That is
   an opportunity, not a bug, but it needs an answer before those strata build.
5. **Other players' amendments** (LAN module). Once amendments cross machines,
   one player's forgery is another's problem. That is the best version of this
   system and it should not be built first.
