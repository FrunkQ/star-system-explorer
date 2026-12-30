# WX0c: the air on a frozen sea

Thread "Fix keizer's impossible ice planet air", 30 Dec 2026. The tester keizer's ice planet has 29 mbar of air; its Weather panel read 4,868 °C and 15,600 bar.

- Cause: a tile's height under a sea is the sea's floor. The panel told the kernel "under the sea" for open water only, so over a sea frozen over the air was carried down its adiabat to the floor. On a world a large part water that is hundreds of kilometres. Reproduced on a grown world two fifths water, given 29 mbar at 3 AU: floor 874 km down, 5,132 K and 5,159 bar.
- Now `weather { want: "place" }` takes `ice` (ice covers the place). Ice below the datum of a world with a sea is that sea frozen over: the air is read at the sea's top, in the sea's own season, and no waves are told. A dry world's ice in low ground (Hellas) keeps its real depth, and so its denser air.
- The same mistake in flight: `plan_descent` flew every craft down to the sea's floor, open or frozen, and a launch did over a frozen one. Both now use `SiteReport.surface_m`: the top of the sea or its ice, a lake's level, else the ground.
- Golden moved on purpose: area `flying`, the capsule on Earth at 5 N 100 E: air at touchdown 1.60 to 1.21 kg/m³ (it had landed 3 km under the sea), touchdown 6.6 to 7.6 m/s, still landed. Epoch entry `2026-12-30-landings-meet-the-sea.md`.
- Tests: `frozen_sea_air_tests.rs`, `place-weather.test.ts`.
- Seen, not changed: on such a world, sea floor whose rock is "ice" is never given an ice cover (`Layers::lies`), so about half of a sea at 191 K is still marked as open water.
