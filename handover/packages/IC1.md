# IC1: seasonal ice caps in the climate

Built by the thread "Build seasonal ice caps in the climate", 6 Dec 2026, from the L5 diagnosis (thread "Draw rays,
caps and marks on rocky worlds"): Mars's caps reached 69° (6.5% of the ground) because surface cover froze any band
whose annual mean was under 165 K (`cold_trap_k`), and the climate's seasons used bare-ground albedo even under frost.

## What changed

**Frost brightens what it covers (`sse-climate/src/exchange.rs`).** The W8 exchange already lays and lifts the main
gas's frost. Each step a band's Bond albedo is now the ground's blended with that frost's own albedo
(`exchange.frost_albedo`, CO2 0.45 after Pollack et al. 1993 and Gary-Bicas et al. 2020, water 0.43 after Kieffer 1976)
by the share of the band the frost covers, from its depth (`water::cover_share_table`, the same snow-cover block
`sse.surface.snow_cover_fraction` the surface uses). The world's mean albedo must still come out at its own Bond albedo,
so the bare ground's share is refitted once a year by a damped, bounded step (`ground_shift_max` 0.3; fudge 0500/0090).
Nitrogen is left out of the table: with it Pluto's ice ran to its south pole (fudge 0500/0080; Lewis et al. 2021,
Forget et al. 2017).

**Lasting ice by vapour stability (`sse-climate/src/ice.rs`, new).** For every condensable that is neither the
exchange's main gas nor the surface liquid, a band keeps ice all year where its yearly mean vapour density over ice
is no more than the air's (Mellon and Jakosky 1993; density form after Schorghofer and Aharonson 2005), with the air's
humidity floored by the coldest trap (Richardson and Wilson 2002), and only where the ice stays solid (peak under the
triple point). The ice's own temperature is the band's, patched for the ice's albedo, plus a daily swing from the
first harmonic of sunlight against radiation, air coupling and the ground's thermal inertia (Carslaw and Jaeger
1959). Result on `Climate::lasting_ice` (gas, albedo, vapour, peak, ratio, lasts per band) and a why line.

**Surface cover (`sse-surface/src/cover.rs`).** The 165 K rule (`cold_trap_k`) is gone; a dry world's ground is ice
where `ClimateModel::ice_lasts_at` says its climate keeps ice all year.

## Results

- Fixture Mars (real orbit): water ice lasts in the top band only, 87.5°N; vapour ratio 1.04 at 82.5°N, 1.11 at 77.5°N.
  The real residual cap reaches about 80°N (outliers like Louth to 70°N). Before: caps to 69° at both poles.
- Grey σT⁴ outgoing longwave (tried, reverted) widened the Mars cap to 72.5°N but moved Mars's winds and dust sweep;
  held for its own package with the wind owners (fudge 0500/0100, Koll and Cronin 2018).
- Pluto: methane lasts everywhere, CO at the equatorial trap. Triton: methane poleward of 78°. Earth and Venus: none.
- Earth's climate unchanged (liquid surface: no frost albedo, water is the surface liquid).

## Found, not built

- The kernel carries no perihelion solar longitude for Mars; which pole keeps the residual cap depends on it.
- Earth's winter sea-ice at 50 to 58°N is missing ocean heat transport, not ice physics: its own package.

## Tests

`ice_tests.rs` (Mars keeps water ice at its north pole only; seasonal frost brightens the poles; no lasting ice on Earth
or Venus), `cover_tests::ice_where_it_is_cold_enough` (Mars with its own air keeps a polar cap and no equatorial ice;
the fixture's orbit is circular so the cap falls to either pole), `strengths_tests` eccentric summers compares
hemisphere maxima. Goldens: `tests/golden/surface-cover.json` (two layer hashes), `tests/golden/weather.json` and `weather-swap.json` (Mars only: its climate now carries frost albedo). No contract line, core or area, moved (`cargo test -p sse-kernel` green unchanged).
