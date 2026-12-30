# L7k: coasts with bays and headlands (29 Dec 2026)

Seen on Samsa VI: long smooth curves and straight runs of coast, along the 300 km plate cells. What is sea is read from the plate history's ground (`liquid = oceans && h < 0`), a straight slope between one height a cell, before the generated detail, whose largest wave is well below a cell. So the sizes between were missing.

- `coast_wander` (`atlas.rs`): between a land cell and a sea cell the ground is drawn to one side by a noise of the missing sizes (fudge L7-coast). It moves ground and never raises it: the first version added height, and a small test Earth went from 8 named peaks to 20.
- Ground read coarsely leaves out the sizes it cannot carry, as the detail octaves do, and `tolerance_m` states what that costs (`coast_tolerance_m`).
- Beside a lake nothing moves: a lake's level is its lowest way out over that ground (L7i), and a bay there let one lake out, with a straight-cut shore.
- **A landing on a high lake is a splashdown.** `site.rs` asked only whether the ground lay below the sea's level. It now asks for a lake too, and says how high the water stands (`liquid_level_m`, 0 for a sea). A launch pad over a lake stands at the lake's surface.

**Figures**, the test Earth, before and after: land 21.70% and 21.76% (the level-2 tiles); the sea's mean depth over the whole globe 2,556.5 and 2,560.9 m (0.2%). The wear, the climate, the rain, the ocean currents and the names on the map are the same to the bit.

**Currents.** The first version moved them: the strongest on the contract's Earth went from 87 to 64 million m3/s for a shoreline that moved less than 0.1% of the land. That was the grid. The cover's grid asks one point in each cell whether it is sea, and one cell of cape there cuts a basin in two. Ground read with no detail (`octaves == 0`, as that grid reads it) is now the history's own, so the basins, the rain and the names follow the ocean's shape and not each bay (`coast_least`).

**Gates.** `a_coast_wanders_and_the_sea_keeps_its_room`: coast steps on the grid 0.149 before (red), 0.133 now (chance 0.125); small boxes of coast to a large one 9.4 before (red), 10.4 now; land and sea within half a per cent. `a_site_under_a_lake_is_under_its_liquid`: 442 of 444 sites on deep lake water; none before.

**Test moved.** `solution_caves_are_one_world_from_any_window` started at the first wet limestone on its grid, which held no spring once the coasts moved. It now starts at the first place, from the equator out, with a dozen caves in each of its two windows and a spring among them: 0 N, 140 E on the rain of PR 1453 (it was 5 N, 130 W before that joined), in place of 0, 60 W. It still reads two windows and 24 caves; 8 of them drain to a spring.

**Left.** No continental shelf: the sea floor falls from the coast straight to the deep, since crust is either land or ocean floor a cell at a time. Coasts by a lake stay smooth. A descent over water still flies to the bed, not the surface, as it did over the sea.
