# Item Names

*2026-11-28. Built the same day (see Done). David: "items need an overhaul. they are too wordy. they need to
take the form of [Adjective] [Item Name] and maintain a concise format." A
plan; nothing here is built yet.*

## Where they are

`core/names.js` holds 98 hand-picked names, one pool per society × kind,
chosen per address.

- **Long and shapeless.** Mean 15.8 characters, longest 26. Five forms at once:
  possessives ("a scrapper's finger-bones"), articles ("the unnumbered's
  bones"), clauses ("key to nothing found", "bones that are not bones"),
  commas ("crystal, warm to the touch") and plain nouns ("tar-bucket").
- **They give the game away.** 30 of the 98 carry their society ("Aurelion
  arming sword", "Isles salt-jar", "Archive seal"). Origin is meant to be read
  with Lore or bought from the appraiser, and the biggest number in an item's
  price; the name hands it to a Worker with Lore 0.
- **The card is four lines.** Name; bulk, price and origin; wear; lead. On the
  Brick that is a block of text above every grid.

## What RPGs do, and why it works

| Convention | Seen in | What it buys |
|---|---|---|
| A **base noun** that says what the thing is, and **one word** in front that says what is special about it | Diablo, Path of Exile, Borderlands, Torchlight | You read the noun and know the item; you read the word and know why you care |
| **Title Case, two or three words**, no articles or clauses | Zelda, Hades, Stardew, Souls, nearly all | Names scan in a list at a glance and fit any panel |
| **Unidentified things go by appearance**, and the name changes when you learn what they are | NetHack, Brogue, Caves of Qud, Diablo's "unidentified" | Learning is visible and rewarding: the same object, a better name |
| **Colour carries tier** (grey, white, green, blue, purple, gold) | Diablo, WoW, Destiny, Borderlands; now near universal | Worth is read before a word is |
| **Possessive names for the singular few** ("X's Y") | Souls, Elden Ring, Diablo uniques | Rarity you can tell from grammar alone, because it is rare |
| **Flavour in the description, not the name** | Souls, Hollow Knight | The name stays short; the story waits for whoever looks |

Paramyth already has the hard part of the third row: an object's mark, origin
and wear are read by Insight, Lore and Swift, or bought from the appraiser.
The names just don't show it.

## The proposal

### The form: [Adjective] [Noun]

Title Case. Two words, where a hyphenated compound counts as one ("Ash-Urn",
"Oath-Ring"). At most 20 characters (18 left no room for "Silver Market-Weight").

- **The noun says what it is**, authored per society × kind, so the texture
  of the old pools survives in the nouns: *Sabre, Gladius, Cutlass, Arming
  Sword; Cookpot, Crock, Kettle; Ash-Urn, Canopic Jar, Vessel; Oath-Ring,
  Sun-Disc, Market-Weight, Compass-Stone; Garnet, Pearl, Topaz.* No noun names
  a society.
- **The adjective is the best thing this Worker can read about it**, first
  match wins:
  1. **Origin read** (Lore, or appraised): the society, as an adjective.
     *Scrap, Bandit, Ashmark, Aurelion, Isles, Imperial, Deep, Seamless.*
  2. **Else the strongest legible wear** (Swift): *Inscribed, Grave-Soiled,
     Stained, Worn, Mended, Scoured.*
  3. **Else what anyone can see** (the coarse class): *Crude, Fine, Strange.*

So a thing's name grows as you learn it: **Crude Cookpot** → **Stained
Cookpot** → **Scrap Cookpot**; **Fine Sabre** → **Inscribed Sabre** →
**Aurelion Sabre**.

- **The singular few:** once the appraiser shows an object belonged to a named
  person, it takes their name: **Vane's Sabre**. The possessive is reserved
  for that, so its grammar alone says rare.
- **Company issue and furniture** keep plain names in the same case: *Issue
  Sword, B.Cap, Chest, Barrel*.

### Colour

The name's colour is the worth band you can see: neutral bone while the
origin is unread; then crude grey, made white, Aurelion green, Isles and
Imperial blue, Deep and Seamless violet. A read sigil turns it gold; a named
owner, orange. Six colours, each a decision the player already makes.

### The card: two lines

```
Aurelion Sabre                       (in its colour)
3 bulk · ~14 scrap · [Ω] · Inscribed, Worn
```

`~` marks an estimate. The mark slot keeps its meaning: [Ω] read, [?] unread,
[—] effaced. The lead leaves the card (leads are parked).

### Before and after

| Now | A Worker at Lore 0 | Once read |
|---|---|---|
| a scrapper's finger-bones | Crude Finger-Bones | Scrap Finger-Bones |
| crystal, warm to the touch | Strange Crystal | Seamless Crystal |
| Aurelion arming sword | Fine Arming Sword | Aurelion Arming Sword |
| key to nothing found | Strange Key | Deep Key |
| camp-pot, blackened | Crude Camp-Pot | Bandit Camp-Pot |
| Ashmark market-weight | Fine Market-Weight | Ashmark Market-Weight |

## The work

1. `core/names.js`: noun pools (rewritten from the current names, society
   words taken out) and the three adjective tables.
2. `nameFor(s, kind, key)` composes from `viewOf`: what is read, by this
   Worker, now. Pure, nothing stored, so saves are unaffected; a name changes
   only when the Worker's stats or the appraiser's receipts do.
3. Both renderers: the two-line card and the colour. On the Brick the card
   sits in one band above the grids instead of four lines.
4. Gates, new:
   - every name is Title Case, two words, at most 18 characters;
   - no noun contains a society's name;
   - **no unread origin ever shows in a name**: for every item a Lore-0 Worker
     can find, the adjective is wear or coarse, never a society;
   - every (society, kind) that can occur has a noun, and every society,
     wear and coarse class has its adjective;
   - existing coverage: every noun is reachable.

## Done (2026-11-28)

David's answers: Free Kingdoms are **Silver**, the Outer Lands **Outer**;
names change as you learn; colour by worth band; "[Name]'s [Noun]" only for the
singular few. Built as planned: `core/names.js` (nouns, three adjective tables),
`nameFor` and `nameTier` in `sim/record.js` composing from what this Worker
reads, the two-line card on the Brick, and the gates (form, no society in a
noun, no unread origin in a name, coverage). Grave-dirt reads **Buried**, a
repair **Mended**. "Someone notable" is a lead whose actor is notable, once
appraised. Wear reads at Swift 1, so a new Worker mostly sees wear words.

## For David (answered)

1. **The society adjectives.** Proposed above (*Scrap, Bandit, Ashmark,
   Aurelion, Isles, Imperial, Deep, Seamless*). Free Kingdoms as **Ashmark**
   (a town) or **Free**? Outer Lands as **Isles** or **Outer**?
2. **Names that change as you learn.** Recommended: yes, the roguelike way. The
   alternative is a fixed name with the adjective read only on the card.
3. **Colour by worth band.** Recommended: yes.
4. **"[Name]'s [Noun]" for the singular few.** Recommended: yes, and only
   them.
