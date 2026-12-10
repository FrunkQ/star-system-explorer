# OC1: heat carried by the sea's currents

Thread "Add ocean currents to the climate" (opened 6 Dec 2026), branch `claude/project-thread-au6fyv`. Track status `handover/status/ocean-currents.md`.

## Why
Alex, 6 Dec 23:44: ocean currents so the sea ice sits right and the edges of the ice are roughened by what lies under them. 23:50: maps should show the warm and cold current flows, "worked out from topology quickly", recomputed only on big changes, a few simple cycles.

Measured before OC1 (fixture Earth with its land strips): the sea column at 52.5 N was -2.4 C and at 57.5 N -7.3 C in late winter (real about +5 and +3); 62.5 N annual -6.7 C. The climate had no ocean heat transport at all.

## What it does
Any world with a surface liquid, coasts and air (never by name): `crates/sse-climate/src/ocean.rs`, settings in `packs/base-climate/pack.json` `ocean`.

1. **Wind stress** per band from the climate's own 10 m wind (`wind::ten_metre_of`), rho_a C_D <|V| u> with gusts by Gauss-Hermite, C_D over a sea roughened as Charnock 1955.
2. **Gyres.** Sverdrup interior transport curl(tau) / (rho beta) per metre of basin, times the basin's width from the coasts (`ebm::resample` of the land share). The return is a boundary current on the side the spin sends it (Stommel 1948), 300 km wide at 35 degrees, scaled by Munk's (beta_ref / beta)^(1/3). Where the curl changes sign the edge carries the weaker gyre's transport (the jet between gyres; fudge OC1-intergyre).
3. **Branch temperatures** marched from each gyre's source with relaxation reach eps C_v Psi / (w lambda), lambda the sea's exchange with the air (sensible, latent from the liquid's own vapour curve, longwave; Haney 1971). The heat carried is eps C_v |Psi| (T_N - T_S), eps = `gyre_contrast_share` 0.2 (the one fitted number, fudge OC1-gyre-contrast-share).
4. **Eddies** carry heat down the band gradient, K 1000 m2/s over 500 m (Marshall and Radko 2003 scale), coasts or not.
5. **Overturning under the easterlies** (Held 2001) is coded and off (`easterly_overturning` false, fudge OC1-tropics): with it on, the rain block's Hadley moisture (read off the air's diffusion) dries Earth's Sahara band to steppe.
6. The heat's divergence is added to each band's sea column in `ebm::cycle_two` every step; it makes no heat (test). `Season.ocean_w` and `current_k` keep the heat and the boundary-minus-interior contrast; `Climate.ocean` keeps the gyres; a "why" line says how many PW the sea carries.
7. **Per place.** `Climate::sea_place(lat, weight, depth, phase)`: the band's sea plus the boundary contrast times exp(-x/delta) minus its basin mean (so the basin keeps its mean), and a shallow sea's seasonal swing scaled by |lambda + i omega C_open| / |lambda + i omega C_here|. `sse-surface` `ocean_cover.rs` works out each sea cell's distance from its basin's spin-west coast on the layers' 2 degree grid (`Layers.current`), and the sea-ice arm of the cover now reads `Layers::sea_freeze_t` (that place's sea, mixed with the land column by the land-borne air share) instead of the band's air.
8. **Current lines.** `ocean_cover::current_lines`: per gyre and per basin, a boundary line (inset half the boundary width) and an interior line (two thirds across), in flow order, each with warm_k (boundary minus interior, signed), its season swing and transport. Carried in `survey.climate.currents`; `ClimateSummary.currents` and `currentTone` in ui-contract; drawn by `packages/views/body/src/CurrentsMap.svelte` in the climate panel (warm red, cold blue, mild muted, arrows in flow order). Worked out once with the layers, so only a change that rebuilds the climate redraws them.

## Results (fixture Earth with land strips)
- Ocean heat about 0.4 PW at 40 N, 0.5 to 0.8 PW at 50 N, converging northward (50 > 60 > 70 > 80), under 0.2 PW at 85 N; about -0.4 to -1 PW at 40 S. Trenberth and Caron 2001: about 1 to 1.5 PW at 20 to 30 N, under 0.5 PW by 60 N.
- Late-winter sea: 52.5 N -2.4 to -0.4 C, 57.5 N -7.3 to -5.0 C. Annual: 52.5 N 2.4 to 4.4 C, 62.5 N -6.7 to -2.3 C; equator 29.7 to 27.6 C. Pole-to-equator contrast 50.7 K to 35.6 K.
- The cold western boundary (the Labrador side) runs 6 to 10 K colder than across its basin; the warm side the other way.

## Honest gaps (OC2)
- Earth's sea at 57.5 N still freezes all round in late winter, so Norway's sea is not yet open. Two causes, both missing: winter deepening of the mixed layer (a 150 m winter layer adds about 3.5 K to the winter minimum) and the density-driven overturning (about 0.5 PW into the Nordic seas, Czaja and Marshall 2006). Fudge OC1-gaps.
- The air's diffusion d_earth (0.45) was not refit with the ocean in (fudge OC1-d-earth-not-refit); the trade-wind overturning waits for that refit with the weather owner.
- Heat capacity is water's for any liquid (fudge OC1-liquid-heat).
- The current lines are a diagram in the climate panel, not yet drawn on the 3D globe or the main map.

## Tests
`crates/sse-climate/src/ocean_tests.rs` (8, each seen red with the ocean block renamed): heat poleward in both hemispheres within measured bands and converging; the easterly overturning carries the tropics' heat when on; currents warm the high-latitude sea and cool the tropics; the currents move heat and make none; gyres need coasts and turn with the spin; no ocean without a sea or without land; the basin keeps its mean and shallow seas swing more; off the cold coast is colder than across the basin. `sse-surface` `cover_tests.rs` `the_gyres_draw_warm_and_cold_currents_on_earth`. `tests/ui/currents.test.ts` for `currentTone`.

Changed tests: `cover_tests.rs` `ice_where_it_is_cold_enough` reads each sea cell's own freezing temperature (`sea_freeze_t`) for sea cells, as the design says, instead of the band air; the check is not looser. `rivers_tests.rs` `earth_rivers_cross_their_site` picks bed cells whose receiver is also a bed: the old median cell became a river mouth once the coast's climate moved.

## Integration points
- Widely built structs gained fields: `Climate.ocean` (Option, serde default), `ebm::Season.ocean_w` and `current_k` (Vec, skipped when empty), `ClimateSettings.ocean` (Option, serde default), `sse_surface::Layers.current` and `currents`. Anything building these by struct literal must add them.
- `wind::ten_metre_of`, `wind::drag_scale_of` and `saltation::air_density_of` are new entry points taking `Conditions` instead of a whole `Climate` (the old functions wrap them).
- Weather owner: the trade-wind overturning and the d_earth refit (OC2) touch the rain block's Hadley moisture.
- Seasonal ice caps (IC1/IC2): agreed boundary; lasting ice reads no sea temperature; IC2 will warn before touching `cycle_two`.
- Ground and rivers owner: the rivers test change above.

## Goldens
Re-blessed on main at a6e9c260 (after RC1 to RC3), and again after PR 1024 (speed), PR 1030 (ship sums) and PR 1035 (seasonal ice caps, IC1) merged: `Climate` now carries both `ocean` and IC1's `lasting_ice`; and after VC1 (PR 1047), the sea-air exchange's sensible term reads each air's own heat capacity (`air_heat::air_cp`) instead of 3.5 R/M. Every move is the sea column changing on worlds with a liquid sea, coasts and air, or the reversed-spin fix:
- `contract.jsonl` (core): 7 lines, Earth's `surface_surveyed` (climate, cover, and the new `currents`) and the aerostat survey, and Earth's and Titan's `weather_read` lines (climate, systems, field, report).
- `surface-cover.json`, `surface-wear.json`, `areas/ground.jsonl`, `areas/landforms.jsonl`, `areas/light.jsonl`: sea ice now from each place's own sea; coastal climate moved.
- `weather.json`, `weather-swap.json`, `weather-storms.json`: the fixture Earth's tropical sea is 2 K cooler (29.7 to 27.6 C, nearer the real 27 to 28), so less of it passes the tropical cyclone threshold and three tropical storms of thirteen on day 100 go (the known overcount of Earth cyclones, 134 a year against about 80, moves the right way).
- `wind::expect` is now summed for |u| so a reversed spin mirrors exactly (`a_backwards_spin_turns_the_weather_winds` caught the 1e-16 difference once the wind fed the sea); other worlds' wind values move only at the last digit.

## Follow-up, 10 Dec 2026 (handed to the field draw branch)
Under the field draw, `cover_tests::ice_where_it_is_cold_enough` failed: 10 of 88 samples poleward of 80° were dry land 1 to 3 K too warm for ice. With the currents off it passed. Cause: the gyres and eddies traded heat between ice-covered bands using the sea column's sub-freezing temperature, which no water has; on the cover fixture (sea round every latitude) the 85° interface carried 0.064 PW into a 0.7 million km² cap of sea (about 90 W/m²), 8 K of polar warming. Fix: `Gyres::water_k` floors the water at the liquid's freezing point (`freeze_k`, its triple point) for every current term; frozen bands trade nothing, open water still warms the first frozen band. New test `ice_covered_seas_trade_no_heat_by_their_ice` (absolute: under 0.01 PW at ±85°), red without the fix at 0.091 PW.
- Fixture Earth after: 57.5° N late-winter sea −5.1 °C (was −5.0), 52.5° N annual 5.1 (4.4), 62.5° N annual −3.5 (−2.3), equator 28.0 (27.6); heat 0.50 PW at 40° N, 0.45 at 50° N, 0.08 at 60° N (was 0.35: that part came from supercooled water; the real ~0.3 PW at 60° N is the overturning, OC2), −0.91 at 40° S.
- Two of OC1's own checks had relied on the supercooled water: the "cold Labrador Current" contrast moves from 60° N to 50° N (off Newfoundland, where the real one meets open water), and the cold-coast place check from 57.5° N to 52.5° N (6 K east over west in late winter); further north the fixture's winter sea is ice on both coasts. Bounds unchanged.
- Map lines take their tone from their strongest contrast along their course (`ocean_cover::current_lines`), since a subpolar current's ice-covered stretch shows none.
- `synoptic::tests::the_days_pattern_keeps_the_seasons_cover` passes again with this change on the field draw branch.
