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
