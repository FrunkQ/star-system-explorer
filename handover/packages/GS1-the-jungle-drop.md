# GS1: the jungle drop itself (25 Dec 2026)

The scene of the golden shot plan's section 6: our own system, world, drop ship and base, opened from the front page by
the walk "Drop into the jungle" (`jungle-drop.walk.json`). Its pieces are ordinary content any game master can use.

## What it is

- **Varrow and Ixora** (`packs/base-starters`, `varrow`): made up, so they enter as authored, not as measured. Only the
  star, orbit, size, water, air and the plants' pigment are typed. Climate, ground, weather and woods are worked out.
- **Find a jungle** (now "Thick woods" under "Find a place", `FP1-find-a-place.md`): reads what grows over the whole world, takes the
  eight thickest woods, asks the weather at each, and goes to the one it rains on most. About 7 s here. It says why
  where there are none. The ground differs in every campaign, so a place to go is never typed.
- **Put something here** works on a spot chosen on the map, before going down.
- **Landing base** (`groups` in `packs/base-parts`): several designs in one press, the pad on the spot itself, one Undo.
- **Kittiwake drop ship** (`designs` in `packs/base-parts`): a design with `lander` figures is offered on the Land
  screen and drawn as itself. A pack's own designs join the list the same way.

## Kernel changes

- A world whose record names its plants' pigment (`life.pigment.flora`) has land plants, in the pigment named
  (`living.rs`). The real Earth has the fact, so it is no longer bare in some campaigns.
- The descent (`sse-nav/src/descent.rs`), found by flying the Kittiwake: engines without a parachute lit at 53 km and ran
  dry. They now wait where the air below will do the braking (`air_finishes`), reckon drag falling with speed
  (`stopping_distance`), go straight down when nearly still, and feed the braking profile forward by how fast the craft
  really falls. The two laws are blocks: `sse.flight.slowed_by_air` (Allen and Eggers 1958; the report's own pages
  were not reachable from here to check a section number) and `sse.flight.braking_in_air`. Generator epoch raised: `2026-12-25-drop-ship-descent.md`.
- On a small world whose thin air reaches far up (Triton, Pluto) the usual entry, 2° below the horizon at orbital speed,
  passes over the ground and stays in orbit: every craft went round until its time ran out, and a strong engine never lit,
  as its stopping distance is short. Lift had nothing to do with it. When that happens it now comes in just steep enough
  for the path's low point to be the ground (`plan_from_orbit`), and says so. Airless worlds too, for craft with engines.
  Only descents that ended "still descending" change, so no golden file moves. An entry given by the asker is flown as given.
  The ship card's "Entry and landing" check (`entry.rs`) comes in the same way.

## Found by looking and mended

- Rain blown back on the window was drawn in straight cells and looked like static. It now streams out from the middle.
- What was last done ("Put Halden on the ground") no longer sits over the flight figures (`FrameFill.flying`).
- A right press on the system chart opened the body's card under the pointer, which took the menu. The body is picked as
  the menu opens. The menu's own focus could scroll the page, and a scroll closes the menu: it no longer scrolls.

## Not done

- The dam and its lake (DM1) wait for the all-liquids work, so the pad does not yet stand below a dammed river.
- The Kittiwake's figures are typed (fudge row GS1-drop-ship).
- The walk plays on the watching clock, like the film. True on a real graphics card is owed.

## Varrow's figures mended (26 Dec 2026)

Look ahead said Ixora had already lost its oceans. Varrow was typed at 1.1 solar masses and 1.36 times the Sun's light; the ageing model gives that mass 1.72 times at 4.5 billion years. Its light is what the jungle's climate was tuned to, so the mass moved: 1.06 solar masses, 1.355 L, 1.092 R, 5,960 K, all as the model gives them. The orbit (1.115 au) and age stay. Now Ixora loses its oceans in 100 million years (it gets 1.09 times Earth's sunlight against the 1.10 limit), is not swallowed by the giant, and ends 2.03 au from a 0.574 solar mass white dwarf. `varrow_is_the_star_its_mass_and_age_make` holds the typed figures to the model within 1%, and fails on the old ones.

Look ahead reads a star's mass and age, not its typed light, so any other hand-typed star can disagree with itself the same way; nothing checks that yet.

## The right-click that found no Land (29 Dec 2026)

Online the walk stopped at its first step on PRs 1443 and 1452 ("never reached step land"), by luck. Caught here once in 60 tries timed to the caption's slide:

1. The step begins, and the caption slides for 200 ms from the foot of the page to its place beside Ixora, across the planet.
2. The press came while it crossed, so the browser test found the caption in the way and scrolled the chart 17 px to get round it, then pressed.
3. The browser tells of a scroll up to a frame late. The menu opened first, and took that scroll as its own: it closed 6 ms after it opened, before the walk had looked.

Mended: the menu closes only when something its object stands in is scrolled from where it was when the menu opened (`scrollersOf`, `movedSince`); a panel the object is not in no longer closes it. The caption takes no press while it slides, but its buttons do (it slides all the time beside a control that keeps moving). Checks in `object-menu.e2e` and `guide.e2e`, both seen to fail on the old build. No wait was lengthened.

A person could meet each part, rarely: a right-click just after a scroll closed its own menu, and a press within a fifth of a second of a step's start went to the caption.
