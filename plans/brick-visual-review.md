# Brick Visual Review

*2026-11-28. Every kind of scene the Brick shows, rendered through
`render/brick.js` with the baked fonts and the lamp, and compared with
`render/canvas.js`: the title, the camp, the Field, the mausoleum mouth, a room
in each of the three reachable strata, and the pack, container, stash,
appraiser and status screens. David's verdict after playing: the fight is
"just like the browser version". What follows is what still is not.*

Fixed in this pass: the blasting cap's icon (`paramyth-20.txt` cell 1), redrawn
in the outline style of the actors. The solid disc read as a grey blob under
its iron tone. It changes the browser's icon too, deliberately: one sheet.

## Light

1. **The surface is not daylit.** The browser lifts the stratum tones above
   ground (`SURFACE_LIFT`), so the camp and the Field read as day. The Brick
   draws the camp in dungeon tones; it looks like a cellar. *Small:* apply the
   lift to the tone in `draw()` when `surface(s)`.
2. **The lamp is a plain circle.** The browser's lamp aims where you face
   (`LAMP_AIM`, eased by `lampStep`), spills only `LAMP_BACK` (34%) behind you,
   warms the bands nearest the flame (`LIGHT_BANDS[].warm`), breathes and
   crumbles at its edge (`FLICKER`), and is darker beyond (`LIGHT_BEYOND`). The
   Brick has none of this. *Medium:* the host decides a pixel's band from its
   distance scaled by `lampShape(cos θ)`, per pixel only on rows the lamp
   reaches; warmth becomes part of each band's palette row; flicker is a
   per-frame radius from the same state the browser reads. Keep row skipping.
3. **Health shows in the camp.** The browser hides the pips where nothing can
   hurt you (`friendly`), and colours them `#c2836b`, not rot red. *Tiny.*

## Type and layout

4. **The 9-pixel label size is unreadable.** DejaVu Sans Mono without
   anti-aliasing has 7 pixels for a capital at that size: A is a lump and M a
   blob. *Small:* bake labels at 10 px (30 on the panel against Radio's 28), or
   draw a 5×7 pixel font as text art like the sprites. Recommend 10 px first,
   and the pixel font only if 10 still smears.
5. **Lines overflow.** The item line on every screen ("Ashmark market-weight ·
   bulk 1 · 4 scrap (est.)") runs edge to edge or is cut; the appraiser's
   title is cut ("20 scr…"); on the title the second line of each slot sits on
   the box's edge and slot 3's is cut. *Small:* the item line becomes two
   (the name; then bulk and value), the appraiser title "APPRAISER · 20 scrap",
   and title rows a few pixels taller with the note wrapped.
6. **Screens sit on black.** The browser darkens the room behind a screen; the
   Brick replaces it. *Small:* draw the room through a dense black dither (the
   same Bayer matrix), so where you are stays faintly in view; and move the
   item lines down beside the panels instead of floating at the top.
7. **The status page lost a line.** "Insight reads the mark, Lore the origin,
   Swift the wear. None moves yet." is gone, leaving the bottom half empty.
   *Tiny:* restore it, wrapped.
8. **Leads have no home.** The browser's HUD carried the lead you hold ("Ser
   Vane of Ashmark · interred · Barrow 2, floor 3") and HERE when you stand in
   its room; its own comment calls that "the thing a player actually needs to
   read while walking". The Brick's band has room for one line of status.
   *A design call for David:* (a) a second band line, which costs the room 16
   pixels of height; (b) the lead as a toast on entering a room that matches,
   and in full on the status page; (c) the lead replaces the place label in the
   band while one is held. Recommend (b).

## Art

9. **The actors do not move.** No walk frames, so the Worker and the dogs slide.
   *Medium:* two walk frames per facing for the Worker, a walk and a crouch for
   the dog, a step for the Sentinel; then attack and hurt poses. Text art, drawn
   and checked at 3× the way the first drafts were.
10. **Two line weights.** The tileset's objects are filled light shapes with
    dark detail; the actors and the new cap are light outlines over a dark
    body. Side by side the actors read lighter than the world. *A choice for
    David:* keep the outline style (it reads well over busy floors) or fill the
    Worker's cloak with the light tone. Worth one side-by-side on the device.
11. **Stations are furniture.** The quartermaster is a table and the appraiser
    a chair: the manifest's own placeholder note. *Medium:* draw them as people
    at their counters, in the actors' style.
12. **The draft actors live outside the pack.** The Brick reads them from
    `assets/sheets/drafts/`; the browser still draws glyphs. *Small, but a
    choice:* move them into `paramyth-20` and the manifest's `player` and
    `foes` entries, which gives the browser the same sprites.

## Behaviour (not visual, found on the way)

13. **The dog was tuned for rooms twice as wide.** Two combat gates fail. Now
    that a fight can be seen on the Brick, judge it in hand before retuning.
14. **Select outside a screen does nothing.** The floor map from the port plan
    is not built yet.

## Done (2026-11-28)

- **1** daylight above ground (the room's pair lifted by `SURFACE_LIFT`);
  **2** the lamp, now the browser's: the egg aimed by `s.lampDir`, its three
  warm bands from `LIGHT_BANDS`, black beyond, 4×4 blocks, breathing and
  crumbling by `FLICKER`, all as palette rows chosen by the host per block;
  **3** no health in the camp, in the browser's colours; **4** labels at 10 px
  (capitals now whole); **5** the item line split in two, the appraiser's
  title shortened, the title's rows taller; **6** a screen dims the room behind
  it (a palette row at 22%) instead of blacking it out; **7** the status line
  restored. **10** the Worker's cloak is filled (David).
- **9** walk frames: two per facing for the Worker with a one-pixel bob, a
  stride for the dog (circling or dashing, each off its own beat), a step for
  the Sentinel; **11** the quartermaster and the appraiser drawn as people;
  **14** the floor map on Select, which pauses the world: this floor's rooms,
  those you have been in drawn from their walls with their stairs, the rest a
  question, leads starred. The Brick remembers the rooms you have seen, beside
  each save (`paramyth.slot.N.seen.json`).
- Still open: **8** leads (later, David), **12** moot for now (the browser is
  not the concern), **13** the dog.

## Order

1. Tiny and small, all at once: 1, 3, 4, 5, 6, 7.
2. The lamp: 2.
3. With David's answers: 8, 10, 12.
4. The art: 9, 11.
5. The map and the dog: 14, 13.
