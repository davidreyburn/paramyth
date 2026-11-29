# Next: Fights, Scrolls, Floors

*2026-11-28. David: "what would be the next best thing to add to make this
more fun? I would like to see more interesting dungeon layouts, one-time use
Scrolls, and a stats screen (R1/L1) between start menu screens as well as a
different weapon class, like a hammer with a slower attack and AoE. weapons
should have an actual sprite and animation now. please make a plan". A plan;
nothing here is built yet.*

## The order, and why

1. **Weapons you can see, and a second class.** Every fight is a swing, so
   this changes the most minutes of play. The sword's blow is a lit
   rectangle today; a blade you see arc, and a hammer you see rise and fall,
   make every fight read better and give the first real choice of how to fight.
2. **The menu's pages, with a stats page** (L1/R1). Small, and it is where
   the hammer's numbers and the scrolls are read.
3. **Scrolls.** One-time effects: decisions to make in a bad moment.
4. **Floors worth exploring.** The largest piece: bigger floors with
   loops, set pieces, secrets and hazards. Last because it is the most work,
   and because the weapons and scrolls give its rooms something to be about.

## 1. Weapons: classes, sprites, animation

**A weapon class is data.** Today every swing shares one timing (6 ticks of
wind-up, 6 active, 10 recovery) and one shape (a box in front of you). Each
class gets its own, in `core/items.js`:

| | Blade (sword) | Hammer (new) |
|---|---|---|
| Wind-up / active / recovery | 6 / 6 / 10 ticks (as now) | **16** / 5 / 18 |
| Hit shape | a box in front of you | **a ring where it lands**: radius 18 px, one tile ahead, everything in it |
| Damage | 3 | 5 |
| Knockback | 24 | 40 (it moves a Sentinel) |
| Extra | — | staggers what it hits; breaks rubble and outcrops under the ring, like a small cap |
| Bulk | 3 | 6 |
| Feel | quick, safe, precise | slow, committed, crowd-clearing: the shambler answer |

The hammer's long wind-up is the risk, telegraphed to you the way a dog's
crouch is to it: you see yourself raise it. Rolling cancels nothing once it
has begun, so you choose the moment.

Where it comes from: hammers turn up as salvage like swords, with nouns per
society (*Maul, Mallet, Warhammer, Sledge*), so the [Adjective] [Noun] names
carry over ("Aurelion Maul"). The quartermaster sells nothing yet, so the
first hammer is found, which is the point: you find a different way to fight.

**Sprites and animation** (own text art, at 3×, like the actors):

- Each weapon has a **pack icon** and a **held sprite** drawn in your hand,
  facing where you face (three facings drawn, left mirrored).
- **The blade's swing: 4 frames** (raised, mid, through, follow), arcing across
  the box that hits. The lit rectangle goes: what you see IS the hit, by the
  same rule, because the arc covers exactly the box and only during the
  active ticks.
- **The hammer: 4 frames** (raised high over the wind-up, falling, the impact
  with a dust ring that is exactly the hit ring, recovery). The impact also
  shakes the camera by a pixel or two for a few frames: the first screen shake
  in the game, kept for the heaviest blow.
- Fists get a jab frame.

Gates: each class's timing and shape from data; the hammer hits everything in
its ring and nothing outside it; it breaks what a cap breaks under the ring;
replay holds; the drawn arc covers the hitbox exactly while it is live.

## 2. The menu's pages, and a stats page

Start opens the menu; **L1 and R1 turn its pages**, in a ring, with the page
names along the top and the current one lit:

| Pack | Worker | Stats |
|---|---|---|
| the grid, the gear row (as now) | who you are: stats, what you wield and wear (today's status page) | **new**: the numbers |

The **Stats** page:
- **your weapon:** class, damage, reach, speed (blows a second), knockback;
- **your load:** bulk, tier, walking and rolling speed at that tier;
- **this run:** rooms walked, the deepest floor reached, foes slain by
  kind, scrap earned, items appraised, deaths;
- **scrolls read**, by kind.

Select keeps toggling to the floor map outside the menu. In the menu, B or
Start closes it. L1/R1 already mean sprint and guard in the world; in the menu
the world is still, so nothing collides.

Run statistics are new delta: a few counters (`s.stats.run`), small and saved.

## 3. Scrolls

One-time use: read it, and it is gone. A scroll is an item like any other
(bulk 1, provenance, a name: "Fine Scroll" until read, then what it is),
found in ruins and containers, rarer deeper. **Read it from the pack**: A on a
scroll offers *Read*, and the menu closes on the effect. Six to start, each
answering a situation the game already makes:

| Scroll | Effect | The moment it is for |
|---|---|---|
| **Mending** | restores half your health | the long walk home, hurt |
| **Lantern** | the lamp at twice its radius for this floor | a dark floor with dogs in it |
| **Return** | you are in the camp, cargo and all | overloaded, far down, a pack closing |
| **Warding** | foes in this room flee from you for 10 s | cornered |
| **Reading** | appraises everything you carry, free | a pack of unknowns |
| **Mapping** | every room of this floor shown on the map | finding the stairs |

What a scroll IS is unknown until read, the roguelike way, which the names
already do: an unread scroll shows "Fine Scroll" or "Inscribed Scroll", and its
kind once read. So the first time you read a Return scroll might be the time
you needed it, or not.

Gates: each effect does what it says and only that; a scroll is consumed;
Return never leaves you in a wall; replay holds.

## 4. Floors worth exploring

Floors are 3 × 2 rooms today, chosen from ten shapes, with one archetype per
room. The aim: a floor you want to learn.

- **Bigger floors**, 4 × 3 and 5 × 4 at depth, grown by a walk from the
  stairs rather than stamped from a list, with **loops** (a second way round,
  so a dog chase can be escaped and a route can be chosen).
- **Set pieces**, using the large rooms: a **long hall** (2-3 screens) as a
  floor's spine; a **crypt** (2 × 2) with niches the whole way round; at the
  bottom of a site, a **tomb** worth the descent, with its best salvage.
- **Small rooms with purpose**: a tunnel that is a shortcut, a chamber that is
  a cache behind it.
- **Secrets**: a wall that is rubble from the far side; a cracked wall a cap
  opens onto a sealed chamber (the world-shape design's "obstruction is
  content").
- **Hazards**: rot seeping up in the War Dead strata (the same rot, the same
  shamblers, underground); collapsed floors you can fall through to the floor
  below (a one-way shortcut, with a landing).
- **Builders**: each site's mausoleum has a style, chosen by its era and a
  hash (pillared, galleried, cramped, flooded), so two mausoleums feel
  different, as world-shape asks.

Gates: every floor connected, with a loop where it has more than six rooms;
every stair reachable; secrets never seal a way out; the atlas tool grows a
view of whole floors, so these shapes can be seen at a glance.

## For David

1. **Order:** weapons, menu, scrolls, floors, as above? The alternative is
   floors first, for the biggest change.
2. **The hammer:** found only (recommended), or also sold by the quartermaster?
3. **Scrolls unknown until read** (recommended), or always labelled?
4. **Screen shake** on the hammer's impact: yes (recommended), or never?
