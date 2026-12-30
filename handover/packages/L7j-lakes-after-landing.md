# L7j: lakes after landing (29 Dec 2026)

L7i draws a generated lake at its own height from space, but after landing its water was a flat brown and grey patch: the ground view knew one level of water, the sea's.

- `readPatch` (renderer `surface-patch.ts`) lifts a lake's samples to its own level, from the tile's `lake_dm`, and marks them (`Patch.lake`). A lake is not a sea: `patchHasSea` leaves lakes out, so a lake alone brings no tide or wave words.
- `ground-clipmap.ts` takes the water's depth from the tile beyond the patch as well, so a lake keeps its colour to the horizon (`Surface.svelte` passes `depth`).
- Ground read at another time (`ground-then.ts`): where the water has gone, the lake goes too.

**Gates.** `surface-patch.test.ts` (a lake lies flat at its own level and is no sea) and `ground-then.test.ts` (bared ground holds no lake).

**Seen** beside a Samsa VI lake (12.879, 39.628, 250 m up) in Chromium's software drawing: open water, paler at the shore, where the brown patch was. Not yet seen on the PC.

**Left.** Whether a landing site is wet is still asked of the sea's level only (`site.rs`); that moves stored answers and goes with the coasts.
