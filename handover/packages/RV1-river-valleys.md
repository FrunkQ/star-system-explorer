# RV1: river valleys cut into the ground

Thread "Build the Another Bug Hunt pack", 26 Dec 2026. Alex, 13:31 UTC, on a card: "Carve real valleys, then a 60 m
dam". Before this no big river on Samsa VI had banks over about 20 m, because the drainage is routed on cells tens to
hundreds of km apart and the ground between them never saw it.

## What it does
- `crates/sse-surface/src/valleys.rs`, one more term of the atlas's height, built once from the wear's drainage net.
  Globe, map, ground, landing and rivers all read it.
- **Depth.** Relief = 21,600 m x sqrt(mean flow in m3/s) x slope, the block
  `sse.surface.river_valley` ("How deep a river's valley is"), which anyone can open and change. A river in balance with uplift needs steeper side
  streams the less water they carry, which gives this form. The river's level is solved from the mouth upward, so no
  bed lies under the next one downstream or under the sea, and the level never rises along a reach.
- **Shape.** A flat floor as wide as the river takes to fall 4.5 cm on either side, then sides of at most 0.55 (29
  degrees) on average.
- **Plains.** Sediment on a cell shrinks the valley (10 m halves it): a river that drops its load builds a plain.
- **The mean height stays.** What a valley takes out is given back to its cells as lift, so the sea level and the
  plates' heights still fit.
- **Volcanoes, craters and landforms.** Where rivers run now, the valley is cut last, through whatever stands in the
  way. On a dry world craters and lava lie on the old valleys.
- **Worlds whose plates do not move** get no more cut out of a cell than the wear really removed there.
- **The line.** A river wanders off the straight line between two cells, and the river list on the ground follows the
  same line, so the water lies on the valley's floor (this closes `GU3c-snap` for the kernel's own drainage).
- **Measured worlds** keep their measured ground.

## Checked against Earth
Public elevation tiles (AWS terrain tiles, SRTM), 29 stretches of real river. The number was fitted on 17 of them and
the other 12 were kept back. Fit: 21,600, spread a factor of 1.46. Kept back: 20,500, spread a factor of 2.1. Plains
rivers (Loire, Missouri, Irrawaddy, Ganges) are cut too deep by the bare rule, which is what the sediment term is for.
The scripts and the numbers are in project files `sse4/designs/rv1-measurements/`.

## Cost
Release build, 24 tiles a level, with and without: 4.20 and 4.18 ms at level 4, 7.61 and 7.54 at level 10, 9.19 and
9.27 at level 12. About half a megabyte a world.

## Not done
- One number for every world: rock strength, gravity and the liquid are not in it (fudge `RV1-valleys`).
- No side valleys, terraces or meanders.
- The climate reads the ground it always did; a valley makes no weather of its own.
- True on a real graphics card has not been looked at.

## Goldens moved, on purpose
The ground of drawn worlds with rivers changed, so `surface-cover.json`, `surface-wear.json`, the landforms area and one
line of the core file (the drawn Earth's survey) changed with it. The block adds its own reach file.

## Joined to main after CR12 (26 Dec 2026)
The made-up Earth has new continents (PR 1363), so its saved answers were made again on top: its survey in
`contract.jsonl` (one line), `areas/landforms.jsonl` and `surface-wear.json`. It has 351 reaches of valley where the old
one had over 500: less of its land drains far, so the test asks for 200.

## 2 Jan 2027: the rivers are laid once

On an RTX 4070 a landing's view took about 38 ms of the page's own time a picture (12.9 km over the jungle), 58% of it in
`riverWaterAt`: it laid every river in the site's plane again for each point the view asked. It now lays them once for a
site and returns what answers a point, asking only the stretches within its 500 m cell. The answers are the same
(`ground-rivers.test.ts` compares them with asking every stretch).
