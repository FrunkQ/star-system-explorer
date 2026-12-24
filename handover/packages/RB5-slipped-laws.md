# RB5: laws that slipped into Rust since 7 December are blocks

From Alex's "yes fix - lets get tyhe foundations right" (22 Dec 2026). Work after 7 Dec (crater rays, wind streaks, vents,
arches, star pairs, giants' vortices) wrote its laws in Rust, where nobody can see or edit them.

## Done

23 formula blocks in `packs/base-physics`, each with words for every port, a source and an example, and the engine runs them:

- **Ground** (`sse.surface.`): `crater_rays`, `ray_cover`, `crater_lee`, `crater_sand_trap`, `trapped_sand_share`,
  `rock_overhang`, `vent_power`, `lava_lake_radius`, `vent_degassing_chance`, `plume_stifling`, `plume_flight`,
  `vent_life`, `plume_deposit`.
- **Giants** (`sse.weather.`): `vortex_core_vorticity`, `vortex_largest_size`, `vortex_merger`, `vortex_contact`.
- **Pairs** (`sse.orbit.`, `sse.star.`): `pair_eccentricity`, `separation_after_transfer`, `separation_after_drain`,
  `separation_after_wind`, `mass_ratio_share`, `mass_ratio_draw`.

Rust constants that were the laws' numbers (ray share and depth, streak length, lee, scour, floor and lifting) are gone;
the blocks' settings are the only copy. `plume_stifling` takes its scale height from `sse.air.scale_height`.
The formula language gains `asin` (and the flow block `math.asin`), needed by a plume's flight over a curved world.
Tile and grid loops hold their laws once (`RayLaws::take`, `StreakLaws::take`, `PairLaws`).

Tests: `sse-surface/src/rb5_tests.rs` (all 23 are held formula blocks; an edit reaches the crater floors).

## Goldens

No answer moves: `contract.jsonl` and every area golden are bit for bit the same, as each block keeps its Rust's order of
operations. New files only: a reach golden for each new block and `math.asin`.

## What stays Rust

- `stirred.rs` and the per-step carrying of eddies: per-step laws stay kernel code (Alex, 17 Dec 2026).
- The bookkeeping round the laws: laying out arms, frames and distances, drawing from keys, Kepler's days, kicks. Marked
  `// plumbing:` only where the function is geometry or solver stepping and nothing else.
- Still on the ledger and mixed with bookkeeping: `rays.rs::of`, `vents.rs::vents`, `pair.rs::strip`.

Rust laws ledger: 951 to 926.

## Found

- `docs/citations/surfaces.md` had McEwen and Soderblom 1983 under the wrong DOI (90074-1); it is 90075-1.
- `rock_overhang` cites Cruikshank and Aydin 1994 for arches, as Timoshenko and Gere's textbook has no link; the textbook is
  named in the block's explanation.

## Speed

Kernel scenarios timed in Node, main and this branch in turn (surface, atlas, impacts, cover, stars, giants, time): no
slower within the noise. Kernel 22.61 MB, main 22.60 MB.

## Added 24 Dec 2026: Mars's ground, slowed by the blocks, sped up again

The "Land on a world" walk went from 22 to 29 s online to 47 to 49 s with RB5, then red (Mars's landmarks not listed in
30 s). A trace put it in the wind marks round craters (`streaks.rs`), asked for every crater near every spot.

- A crater's own part (its wind, its east and north, its rim) is worked out once a tile (`InWind`), not once a spot.
- The lee block is not asked where it answers exactly 1 (past the streak's end, or 6.2 of its widths to the side, read
  from its own settings). `a_lee_ends_where_its_block_says_so` checks every place skipped against the block.
- `trapped_sand_share` is held for the tile, and the lee's length is read once a list, not once a crater.

Mars's six map tiles and its landmark survey, seconds, optimised native build on a busy machine: before RB5 3.7 to 4.6
and 3.1 to 3.9; with RB5 7.6 to 7.9 and 7.1 to 9.3; now 4.9 and 4.1. No golden moves.

### The rest of it, the same day

Those times were native. In the browser's own kernel (wasm, run in Node) most of the slowdown was still there: each
step of a block is a call the browser cannot fold away, and Mars asks the two crater blocks millions of times.

- A crater's marks are now worked out for a whole tile at once (`streaks::over`), each block run down all the crater's
  places (`Law::run_many`), in the old order, so the same bits.
- The list form of a formula (`sse-formula` `many.rs`, RB8) refused any formula with a choice. It now works out the side
  its places take, or both where they differ, and still hands the list back when any step fails on either side.

Wasm kernel, seconds, Mars's six tiles and its landmark survey: before RB5 2.3 to 2.5 and 2.2 to 2.5; with the fix
above 5.9 to 6.0 and 5.8 to 6.0; now 1.7 to 1.8 and 1.5. The tiles and surveys of Mars and Earth hash the same in all
three. Time a change to a per-place law in wasm, not natively.
