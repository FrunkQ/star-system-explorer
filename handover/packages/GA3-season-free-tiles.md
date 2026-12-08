# GA3: season-free tiles

Track GA (ground atlas), owner thread "Speed up a world's first ground visit", 8 Dec 2026. Asked by the coordinator
after GA2 (PR 1074): split a tile so the register shares the globe's faces and a clock step redraws only the season.
Exact: no golden moved, core or area.

## What a tile's season touches

`Atlas::build_in` worked a tile out in one pass. Only the cover layers (`Layers::sample`: lying snow, frost, sea ice,
wetness, colour) read the year's phase. The rest does not: heights (plates, craters, landforms, stamps, cloud tops),
slopes, the ground's material, cover, age and flow (`ground_base`), the airless ground's own albedo, and the tile's
features, places and layer blocks. Everything after `Layers::sample` (the ice lag, the top layer, space weathering,
rays, frost laid over) reads what the season changed, so it stays seasonal.

## What changed

- `Atlas::tile_ground(key)` works the season-free part out once (`TileGround`: per-sample heights, albedo before the
  layers, elevation, slope, material, cover, age, flow, plus the tile's features, crater and ray blocks and layer
  blocks). `tile_ground_kept` keeps it per tile key in `ground_cache`, beside `feature_cache` and reset wherever the
  others are; at most 8 tiles (about 2 MB each at 256 x 256 samples), then the cache starts again.
- `build_in` takes the kept ground and lays the season over it. The sample direction is worked out again with the
  same expression rather than kept (1.5 MB a tile saved).
- Test `a_season_laid_over_a_kept_ground_is_the_tile_built_cold` (cover tests): on every face of a layered Earth, a
  tile built over a ground kept from another season equals the tile built cold, at five seasons, and the seasons do
  differ. Seen red with the cover layers' albedo for the first season seen moved into the kept part.
- The stamp tests that set an atlas field by hand on a clone (`stamp_kit = None`, the early-draw switch) now drop the
  kept grounds too, as they already dropped the stamp cache: a clone shares its caches, and only the setters reset
  them.

## Speed (native release without LTO, Sol, store on)

| | before | after |
|---|---|---|
| Mars register (quick survey) after its six globe faces | 1.32 s | 0.35 to 0.49 s |
| Earth register after its six globe faces | 0.82 s | 0.50 s |
| Mars six globe faces on a clock step (120 days) | 3.4 to 3.6 s | 3.2 to 3.8 s (no change, see below) |

## Found: a clock step rebuilds the whole atlas

Every clock step misses `surface.atlas` once per visited world, plus `climate.ice_ages` and about 35 envelopes, so the
kept grounds start again with a fresh atlas. Two Mars atlas records 120 days apart differ in one field only:
`body.perihelion_ls_deg` (251.0436 to 251.0951 degrees). `adopt.rs` fills it from `orbits::perihelion_seasons` at the
raw date, and for Sol that reads the measured series' osculating elements. This breaks the promise of
`detail::orbit_epoch_gyr` that nothing an Orbit atlas holds moves within a thousand years. Snapping that date to the
atlas's grain moves core golden lines, so it goes with the kept-results store's grain rows (told to "Build the one
kept-results store", 8 Dec). Once it is closed, a clock step pays only the seasonal pass: about half a tile's work,
the rest being the cover layers' snow year and the tile's SHA-256.
