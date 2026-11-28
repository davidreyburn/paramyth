# Large and Small Rooms

*2026-11-28. David: "is it possible to have certain rooms where the camera
scrolls to accommodate? ie, a large boss arena, or dramatic hallway. the
standard is 1 screen = 1 room, but certain rooms could intentionally break
that." Then: "make the main room of the company camp the first place it
happens. one room thats double or triple height with a couple of closed
doors. also, the entirety of each screen doesn't have to be used, rooms can be
tunnels, hallways, or smaller chambers as well." Built the same day.*

## The rule

One screen is one room, and a room may break that on purpose, both ways:

- **Larger:** a set piece covers several cells of its floor's grid (a hallway
  2-3 wide, a shaft, an arena 2 x 2), and the camera scrolls. Rare, so it
  means something: the camp, a mausoleum's last hall, the Deep's landmarks.
- **Smaller:** a room is a tunnel or a chamber in the dark. It is still one
  screen to the simulation; the rest of the screen is `T.VOID`, solid and
  drawn black, with walls only where void meets floor (`hollow()`).

## How it works

- **A grid carries its size** (`sized`, `gw`, `gh` in `core/grid.js`): every
  piece of code that handles any room (reachability, placement, collision,
  moves, positions) reads the room's own width and height; the generators of
  ordinary rooms still make 17 x 12.
- **Plans carry spans.** `boxOf(plan, room)` is a room's cells; `ownerOf(plan,
  cell)` the room a cell belongs to. A span's extra cells are not rooms.
- **Moves work in floor coordinates.** The point just past an edge falls in
  some cell; its room is where you go, at the same place on the floor. A
  crossing that would land you in something solid is refused (the camp's
  long sides are walls).
- **The host has two surfaces**: the screen's canvas and the room, as big as
  the room. The room is drawn once; each frame copies the camera's window out
  of it (`room`, `target`, `restore(x, y, top)`).
- **The camera** centres on you, held inside the room; a room the size of the
  screen never moves it. While it scrolls every pixel changes, so a frame
  costs what a full write does (about 41% of a core at 30 fps, measured in
  spike 3): one more reason big rooms stay rare.
- **The map** draws a span as one room across its cells.

## Built

1. The kernel: sized grids, spans, floor-coordinate moves, the crossing rule.
2. **The Company's house**, 17 x 36, three screens tall over three Field
   cells: a great hall between pillars with a door at each end; the
   quartermaster's store and the strongroom off its north end, the
   appraiser's office, and two doors that stay shut. Yards north and south
   where the tracks arrive. Its mass hollowed to void.
3. The camera and the host's room surface; the map's spans.
4. Small rooms below ground: **tunnels** (a 3 x 3 junction, one-wide passages
   from each doorway) in the Recent strata and **chambers** (5-9 x 4-6) in the
   War Dead and Imperial, about one room in five each, holding little.

## Next

- A dramatic hallway in a mausoleum: a span 2 or 3 cells wide, authored.
- An arena, when there is a boss to put in it: the camera then frames you and
  the boss together, and a short pan shows the room on entry.
- An edge marker for a foe off screen, for lit set pieces.
- The closed doors are doors to somewhere later.
