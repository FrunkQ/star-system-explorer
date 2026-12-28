# JD4: an armoured drop ship that can leave again

Alex, 25 Dec 2026, 22:39: "have the ship look a bit like the drop ship from alien? heavy shielding for the incomong
glowing plasma as it slows down and an engine capable of getting off planet - so sci-fi engines - near future efficient
one". 22:40: "can you make the scince work with teh hardware we have?"

## What was built

- **Kittiwake, again.** 37 m, 111 t, flat armour plate, a tiled belly, four engine pods on stub wings. Our own shape and
  name; nothing is copied from the film.
- **The hardware.** Four particle-bed nuclear engines burning nothing: they heat hydrogen (part `engine-particle-bed`,
  figures of the Timberwind 45 study: 441 kN and 1,000 s in vacuum, 1.5 t). 74 t of hydrogen fits the hull's own tanks.
  A chemical ship would need to be about nine tenths propellant to do the same.
- **The sums.** `an_armoured_drop_ship_lands_on_its_engines_and_can_leave_again` (sse-nav): lands at about 2 m/s, peak
  1.9 g, peak heat 30 to 36 W/cm² of the tiles' 66, under 5% of the hydrogen used, and what is left reaches orbit from
  Earth. The Land card asks the kernel the same (`ship_at_world`'s take-off check) for any lander whose engine says what
  it does in vacuum, and says how much it needs and has.
- **`shape.solids`** (sse.part/1): flat-sided bodies, outlines along a part, for wedges, hulls, wings and feet. Volume and
  area follow them. The Shipyard and the ground draw the same prisms (`solid-pieces.ts`).
- **A belly lander** (`lander.belly_down`, `belly-lander.ts`): drawn from its build in its two states, `entry` (engines
  astern, feet folded) and `landed`. It leans back by its lift to drag; its tiles glow, not a disc; one flame a nozzle.
- **Paint** (Alex, 23:21: "we do need some paint or texture on that hull"). A design's `look` names library materials for its
  plate and tiles, bands, stripes, a number and how far soot has crept up (`livery.ts`). New materials `armour-plate` and
  `armour-tiles`, textures `armour-plating`, `armour-tile-grid` and `chips` in base-ships, wide enough to read at a distance.
  The ground view lights them itself, so it takes a material's colour layers only (`materialColour`), not relief or shine.
- **Hydrogen's flame**: pale blue and faint, where kerosene's soot was orange (fudge register, JD4-drop-ship).
- **The camera meets the fire.** The meter now counts the glowing air and the hot belly (`fireLooks`): at night they used to
  burn the picture out to white. The window looks out from the bow, since the hull would fill the view from over it.
- **For the video** (Alex, 23:17: "on SOME shots we need the stats at the side"). While the film plays, `data-film-now` on the
  ground view holds the frame's height, speed, load, heating, belly temperature and thrust as JSON. An infrared still of the
  hull is drawn outside the app (project files `sse4/handover-screens/JD4-screens/infrared-tool`); its upper hull is a guess.

## Traps

- The ship broker sizes tanks from the palette's plain parts: a part with `solids` is one craft's hull, so it is left out.
- The meter's eye is in a level frame of its own; far downrange, where the craft is must be read from the film camera's.
- Kernel fields `vacuum_thrust_n`, `vacuum_isp_s`, `belly_down` and `solids` are skipped when absent, so no golden moved.
- The craft's nose points east in the site's frame; the pad's masts stand north and south of it for that reason.
- The take-off check is from `ship_at_world`: a low orbit's speed and a gravity loss, with no air drag. It passes on Earth
  with little to spare.

## JD5: the re-entry livery is standard (Alex, 25 Dec 2026: "have them as standard on every ship that does reentry")

- Rule: a way down whose peak heating reaches 0.5 W/cm² (`throughAir`, Surface.svelte) dresses the craft in `standardLivery` (renderer `livery.ts`): armour plate, armour tiles, soot up 30% of its height, a fleet colour, a warning stripe and a two-digit number from its name. The physics decides, never the kind of craft; the Moon's landers stay plain.
- It fits any craft: the stock landers, a party ship on its tail, a belly lander. A design's own `look` wins field by field (`bands: []`, `number: null` turn them off).
- A craft named from a pack's design that gives no `look` (Apollo, the fan ships) gets plate, tiles and soot but no made-up stripe or number. The party's ship now brings its named design's paint and states.
- The hot face shows its tiles as it glows; the glowing air was already round every craft.
- Every ship style's heat shield wears `armour-tiles` in the Shipyard and the plans, in place of `ablator`.
- Not done: the stripe, number and soot are drawn on the way down and on the ground, not in the Shipyard. Not seen on a real graphics card.

## The drop ship flies the drop by itself (Alex, 26 Dec 2026: "get that to do teh drop")

- Land used to suggest only a stock lander from the world's air, so the drop on Samsa VI opened on the capsule.
- Rule (`landerOverhead`, ui-contract `landing.ts`): the first craft in orbit of the world whose design has `lander` figures is suggested; else the first such design in orbit in the set a place was found for. The party's own ship comes before it, and a lander picked by hand or carried by a link is never changed. No ship is named in the code.
- The walk "Drop into the jungle" has nothing in orbit, so it still asks for the Kittiwake by hand.
- `tests/ui/bug-hunt.e2e.mjs` checks it when the place is found, after the set goes down, and on coming back to the world.

## Rough air rocks the ship (Alex, 27 Dec 2026: "buffetting should shake /rock the vessel")

- Four blocks in `sse.flight`: `air_spring` (how fast the air swings a tilted craft straight), `shaking_followed` (how much of a
  shaking it follows), `rough_ride` (rock and jolt from gusts and its own wake), `hull_load` (push and heat as a share of its
  limits). Figures for every craft in base-nav `descent.ride` (fudge F-TV11-ride).
- `plan_descent` takes `rough` (the weather column's bands) and then answers `ride`, one line for each telemetry line. Without
  `rough` the answer is as it was, so no existing golden moved. The ground view asks once the descent is flying.
- The craft pitches and rolls by that much, the window turns with it, and every camera but the ground's rattles with the jolts.
  Swings keep to watched time, stop with the film, and are off where motion is reduced. `data-film-now` carries the figures.
- The old view shake grew with steady load, so a smooth hard braking shook the picture. Now only jolts do.
- The hull creaks with `hull_load`: a craft's own `g_limit`, where every lander was taken as 8 g before. A lander that gives none
  is taken as 15 g, so the stock ones creak a little less from push alone; heat counts as it did.
- Engine sound is written up, not built: `handover/design/SSE4-engine-sound.md`.
