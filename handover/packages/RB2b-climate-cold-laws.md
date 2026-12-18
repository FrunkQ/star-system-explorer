# RB2b: the climate's cold laws as blocks (track RB, physics debt)

Design: `design/SSE4-physics-debt-and-repeat-blocks.md` (accepted by Alex 15 Dec 2026). Status: `status/physics-debt.md`.
Scope (Alex 17 Dec 2026, yes to question 3 of the kernel trim, `audits/kernel-trim-2026-12-16.md` section 3): laws run
once per body, band or tile move into blocks in batches; per-cell and per-step laws stay in Rust or shaders.

## What moved (17 Dec 2026)

Twenty laws in `sse-climate` are now 28 formula blocks in `packs/base-physics/formulas/` (`climate.json`, `air.json`,
`surface.json`), run through `sse_physics` (`run` by name, `law` held where a band loop runs them):

| Block | Was | Runs |
|---|---|---|
| `sse.climate.thermal_wind`, `super_rotation_strength`, `baroclinic_strength`, `day_night_contrast`, `night_side_temperature`, `collapse_share`, `regime_lengths`, `sse.air.knudsen` | `strengths.rs::strengths` and `sigmoid` (W7b) | once per world |
| `sse.climate.giant_jet_count`, `rhines_jet_width`, `polar_rhines_length` | `circulation.rs::giant_jets`, `rhines_width_m`, `polar_jet_lat` | once per giant (and per band for widths) |
| `sse.surface.saltation_threshold`, `thin_air_threshold_ratio`, `wall_wind`, `weibull_exceedance`, `saltation_impact_threshold`, `saltation_transport_share`, `gusty_mean_wind`, `frost_lofting`, `sse.air.lennard_jones_viscosity` | `saltation.rs` (`u_star`, `thin_ratio`, `viscosity`, `wind_for`, `above`, `saltation`, `mean_wind_with`, `lofting`) | per band, and once per ground tile (`Ground::band`) |
| `sse.surface.regolith_thermal_inertia`, `daytime_balance_terms`, `daytime_mixed_layer`, `thermal_gust_spread` | `wind.rs::diurnal_inertia`, `daytime_for`, `convective_for` (W10) | per band per season; `daytime_for`'s fixed point repeats the held step (a solver's stepping) |
| `sse.climate.surface_sun_share`, `ebm_coefficients`, `seasonal_skin_capacity`, `seasonal_heat_capacity` | `ebm.rs::surface_sun_fraction`, `coefficients`, `heat_capacity`, `column_capacities` | once per world |

The formula language gained `erfc` and `tgamma` (number blocks `math.erfc`, `math.gamma`, the same pinned maths; `gamma`
is a letter in an existing block, so the function is `tgamma`). Numbers that are not whole numbers 0 to 32 are block
settings (Neufeld's six coefficients, Presley and Christensen's 0.11, guards), never Rust constants.

Units: thermal inertia has a half power of the second, which `sse_core::quantity` cannot hold, so the inertia, skin and
viscosity-fit blocks take plain SI numbers (unit `1`, named so). Angles go in as radians and the polar jet's length
comes out in metres; degrees are turned in the plumbing.

**Same answers.** Every block keeps the Rust's order of operations: `contract.jsonl` and every area golden are
unchanged. Only the new blocks' reach files are new; the 28 are declared `Follows` in `sse-atoms/src/reach.rs`.

**Edits reach.** `sse-surface/src/rb2b_tests.rs`: every RB2b law is a held formula block in force, and a pack that
raises `sse.climate.rhines_jet_width`'s least cosine narrows a giant's polar jet.

## Left in Rust, on purpose

- **Per-place water** (`water.rs`: `degree_days_per_day`, `fu_evaporation`, `phi`): `water_at` runs per map cell
  (`climate_map`, `wear`, `frames`), so it stays code under the per-tile rule.
- `wind.rs` `pattern`, `drag_scale_of` (the 10 m wind and drag balance), `circulation.rs` `circulation`,
  `pattern_wind`, `ebm.rs` `insolation`, `moisture`, `land_sea_coupling`, `p_sat`/`frost_k`, the orbit helpers:
  run per band per step inside the EBM; next batch only if they prove cold enough.
- EW1's three blocks (`continental_swing`, `orographic_rainout`, `overturning_sink_warming`) stay `cannot_follow`:
  declaring them moves existing reach goldens, which needs a generator epoch (a core-lane change).

## Ledger

`rust-laws.txt` 1,074 to 1,054: `strengths`, `sigmoid`, `giant_jets`, `polar_jet_lat`, `rhines_width_m`, `coefficients`,
`column_capacities`, `heat_capacity`, `surface_sun_fraction`, saltation's eight, `convective_for`, `daytime_for`,
`diurnal_inertia`. Checked by hand that none keeps a law beside its block call (the gate's one-call gap).

## Speed fix after the first CI run

The first push put the WebKit browser harness over its 120 s wait (main
already sits near 116 s there). A call count over the kernel contract run
found the sand laws running per map cell in the cover loop
(`sse-surface/src/cover.rs`): about a million Weibull exceedances, and the
other sand laws tens of thousands of times each, every one looked up by
name. `saltation::Laws` now holds the seven sand laws once (RB0's held
law); the cover loop takes them before the map and calls the `_with`
forms, and the per-body forms take them per call as before. Same bits:
no golden moved. Native kernel contract run: 23.3 to 23.8 s against
main's 22.8 to 23.3 s on the same machine.
