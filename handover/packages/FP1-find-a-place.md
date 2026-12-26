# FP1: "Find a place" lists every kind of land a world has

Alex, 26 Dec 2026, 15:46: "why do we have a 'find a jungle' as an option? Seems weird - what about every other available
biome". The Land screen's lone "Find a jungle" is now "Find a place": it opens a list of the kinds of land this world
has, and a press goes to a good example. Pressing the same kind again goes to the next one.

## How it works

`packages/ui-contract/src/land-kinds.ts`; no kernel change and no golden moved.

- `readLand` reads what the kernel already works out and lists the kinds found, so a world never offers one it lacks:
  - **What grows**: the living cover (thick woods, open woods, low plants). Nothing on a world with no land life.
  - **Climate**: the survey's zones, with the climate pack's own ids, labels and reasons. A new area in a pack is
    listed with no change here.
  - **Ground**: the tiles' material and cover (basalt, ice, fresh lava...), offered where the climate does not part the land.
  - **Landforms**: flat ground, and the register's craters, mountains, volcanoes, canyons, ridges, cliffs, dunes and
    broken ground. A feature the kernel made up on a measured world goes by what it is, never a made-up name.
  - A climate or rock that is the same everywhere is left out: it tells no place from another.
- `findLand` picks the place. Land that covers an area: the cells furthest inside it, 8 degrees or more apart. Thick
  woods: the thickest eight, wettest first (the old "Find a jungle" rule). Flat ground: the least sloping of four spots
  the landing sums judge. Landforms: named ones first, then the size that shows best, or a size asked for.
- Any other thread can call both. `findLand(session, where, land, "landform:crater", { size_m: [1000, 5000] })` gives a
  crater a dome fits; `turn` goes round the examples.

The walk "Drop into the jungle" has one step more (Find a place, then Thick woods). "Find a place for Samsa VI colony"
is a pack's own search for several things at once (`findSetting`) and stays its own button.

## Measured (cloud, kernel in Node, three worlds at a time)

The list: 0.3 to 2.7 s (the Moon's 9,095 features 1.1 s, Earth 2.7 s). A press: at once, but woods 3 to 6 s (eight
weather reads) and flat ground 2 to 10 s (four landings judged); both are kept for the next press.

## Limits

- Caves are not in the list. The cave survey looks 25 km round one site and takes about a second, so whether a world
  has any is not known without searching it. The map on the ground still shows the ones near you.
- Climate zones follow latitude and height (the climate has no longitude yet), so Earth's desert is found in Brazil.
- "Thick woods" can be cold forest as well as jungle; "Rainforest" under Climate is the warm, wet one.
- Sizes a mountain, volcano or crater shows best at (300, 600 and 20 km) are a choice of view, not physics.
