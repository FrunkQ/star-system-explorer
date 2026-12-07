# IC3: dry worlds radiate as σT⁴, on the ground the year reaches

Built by the thread "Build seasonal ice caps in the climate", 7 Dec 2026, after IC1 (held back there) and IC2. Core
lane: seven contract lines move (two from IC3, five from the shared air heat capacity).

## What changed

**Outgoing heat (`sse-climate/src/ebm.rs` `Emission`, used by `steady`, `cycle` and the W8 exchange).** The diffusive
climate radiated every world on Budyko's straight line A + B T with Earth's water-vapour slope. That line is right
where a surface liquid evaporates: its vapour's greenhouse grows with temperature and cancels the curvature of σT⁴
(Koll and Cronin 2018). On a solid world with no evaporating liquid there is no such feedback, so the band now
radiates ε σ T⁴ with the world's own effective emissivity ε, linearised about the band's temperature each step so a
step stays one tridiagonal solve. The level (A, or ε) is refitted each year so the global mean is the world's own.
Earth, Titan and the ocean worlds keep the straight line unchanged.

**The ground the year's heat reaches (`ebm::seasonal_inertia`).** With σT⁴ alone Mars's summer pole cooled less and its
frost edge ran too far (the frost-edge Sol test went red). The seasonal capacity read wet rock's inertia on every
world. On a dry rocky world the year's wave reaches the same loose grains the day's does, their conductivity set by the
gas in their pores (`wind::diurnal_inertia`, Presley and Christensen 1997): about 250 on Mars (Mellon et al. 2000's
widespread unit, 180 to 250). Wet ground and icy ground keep the dense value (below Pluto's loose frost the year's wave
reaches compact ice; Pluto's seasonal inertia is hundreds to a thousand or more). The surface's annual skin depth
(`sse-surface/src/ground.rs` `annual_skin_m`) and the lasting-ice daily swing read the same function.

## Results

- `dry_worlds_radiate_as_sigma_t4` (sse-climate): a dry world's outgoing flux follows ε σ T⁴; an ocean world's stays
  on the line.
- Every Sol test passes, the frost edge and Pluto's pressure among them, with no tuning.
- Mars's swept (dark) share of bare ground fell to 17% (from PQ19c's 39%): honest temperatures slow the winds, and the
  dust mantle still reads blown sand's stand-in wind (`saltation.ten_metre_share`, fudge 0100), so small real winds
  strip little. Alex 7 Dec 2026 ("yes - close enough!") accepted 17% for now: the test floor
  (`mars_dust_mantle_leaves_swept_rock_dark`) is 15%, the gap logged as fudge "ic3-dust-swept-short". The real fix is
  low-wind sand start-up (Sullivan and Kok 2017, W10 route 3) with the mantle on the one near-ground wind.

## Goldens

- Core (`tests/golden/contract.jsonl`), seven lines: two `surface_surveyed`, `frames_made`, and four `weather_read` (Earth, Titan) after the shared air heat capacity; the first three read the
  dry world's climate).
- Areas: `ground.jsonl`, `landforms.jsonl`; crate goldens `surface-cover.json`, `weather.json`, `weather-swap.json` (Mars's and the dry worlds' climate).

**Air's heat capacity from the one block.** After VC1 merged, the climate's six own copies of the air's heat
capacity (3.5 R / M, in ebm.rs four times and wind.rs twice) read `air_heat::air_cp` at the surface temperature, the
gas mix's own cp (agreed with "Make rocky-world clouds by stirring"). That moves more goldens: areas `climate` and
`light`, crate `surface-wear` and `weather-storms`.

## Still open

- Earth's 50 to 58°N winter sea ice wants ocean heat transport (the ocean thread's).
