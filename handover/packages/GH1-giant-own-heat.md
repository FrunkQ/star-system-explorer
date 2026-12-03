# GH1: giants' own heat feeding their weather

Thread "Build the giant gallery sweep rows" (Opus, 1 Dec 2026), the package after GL1 (PR 880). Found while building
the giant lab: no giant in SSE4 had heat of its own in its weather. `climate::conditions` set
`internal_flux_w_m2` from an extra nothing ever filled, so the Sol giants and every grown giant ran their weather on
0 W/m² (no plumes, no renewal by rising air, a skin from starlight alone), and a young grown giant was no warmer
than an old one. Only the weather's own fixture Jupiter carried 5.4 W/m². Scoped with the coordinator 1 Dec:
builder-sized, no clash with the heat flow thread (rocky interiors) or PR 864.

## What was built

- **Measured heat for the Sol giants** (`scripts/build-base-sol.py` `GIANT_HEAT`, fact
  `interior.internal_heat_flux`, W/m² over the sphere). Each from the same Voyager energy balance as the Bond albedo
  the pack already carries, so absorbed starlight plus own heat gives the measured effective temperature: Jupiter
  5.444 (Hanel et al. 1981), Saturn 2.01 (Hanel et al. 1983), Uranus 0.0412 and Neptune 0.4338 (σ(T_eff⁴ − T_eq⁴)
  from Pearl et al. 1990 and Pearl and Conrath 1991). All four abstracts read on 1 Dec (Consensus) and scored onto
  `handover/citations/papers/`. Cassini's later budgets are larger (Jupiter 7.485 with albedo 0.503, Li et al. 2018;
  Saturn 2.84 with 0.41, Wang et al. 2024; Uranus 0.078, Wang et al. 2025); moving to them means moving each albedo
  with its heat, left for a later package.
- **The cooling law as a block** `sse.light.giant_cooling` (packs/base-physics/formulas/light.json): Burrows et al.
  2001 eq. 1, L = L0 L☉ (t/Gyr)^−at (M/m0 M☉)^am, F = L/4πR², its fit numbers editable settings (4e-5, 1.3, 2.64,
  0.05, youngest 1 Myr). Full text read 1 Dec: it is eq. 1, not eq. 3 as the code said (corrected). Formation's
  `cooling_luminosity` and the brown dwarf phase of the life line now run it (formation goldens unchanged: same
  maths). Fudge F-S25 updated: it gives Jupiter about 0.95 W/m² against the measured 5.4.
- **A giant's own heat at any date** (`sse-surface` `giant_field::own_heat_w_m2`): measured heat carried to other
  dates by the law's shape (mass cancels), else the law at the giant's mass, age and radius. Below formation's
  envelope mass (10 Earth masses) a thin envelope holds none. Carried on `Body::own_heat_w_m2` from the catalogue.
- **Fed to the weather and the temperature**: `climate::conditions` uses it for `internal_flux_w_m2` (and says so in
  its assumptions); a grown giant's temperature at each date is warmed by the ratio of its glow with heat to its glow
  without (`warmed_k`, `glow_k` on `sse.light.effective_temperature`); an adopted giant with no measured temperature
  the same at adoption; a measured giant's temperature through time follows its glow (starlight and heat) from now,
  so the Sol giants keep 165, 134, 76 and 72 K today. Fudge GH-1: the shape of the air is held; the proper fix is a
  radiative-convective profile (Robinson and Catling 2012).

## Tests

- `sol_tests::giants_weather_reads_their_measured_own_heat`: the weather's conditions carry Jupiter 5.444, Saturn
  2.01, Neptune 0.4338, Uranus under 0.1, Earth 0; Jupiter and Neptune keep their measured 1 bar temperatures. Seen red
  with the measured facts removed (Jupiter then reads the law's 1.0 W/m²); main reads 0 for every giant.
- `sse-surface tests::grown_giants_carry_their_own_heat`: a small world's thin envelope reads none; a grown
  Jupiter-mass giant reads 0.5 to 2 W/m² at 4.57 Gyr, t^−1.3 back to 10 Myr exactly, the weather's conditions carry
  it, it is over 100 K warmer at 10 Myr than now and warmer today than without its heat.

## Goldens, on purpose

- Reach: new line `tests/golden/reach/G/sse.light.giant_cooling.txt` ("cannot follow": fitted with the real
  constants, so a nudged G leaves it).
- Core `tests/golden/contract.jsonl` lines 352 and 366, and `areas/small-bodies.jsonl` one line: adopted systems'
  state hashes. They move with the new block in the shipped physics alone (checked with the adoption warming switched
  off: same hashes). Core lane: after PR 851 and the heat flow PR.
- `areas/giants.jsonl`, the `lab_giants` case: the 10 Myr cell's own heat moves in the last digit (15498.327002087344
  to ...346), the cooling ratio now coming from the block.

## Honest state

- Grown giants' temperature is still the equilibrium one warmed by their heat, not a 1 bar level (fudge GH-1).
- Burrows' law is about five times low for Jupiter; catalogued giants carry measured heat instead (F-S25).
- Not looked at in the browser yet: a grown giant's decks move with its warmer air; Sol giants' weather now has
  plumes, which the stirred clouds track (stirring off by default) and the storms thread read.

## CI hang on the first run (3 Dec 2026)

The first CI run's UI job hung for six hours in `small-shape.test.ts`. The Sol pack printed the new own-heat facts in "W m-2", a unit the UI's Sol door (`toSI` in `packages/ui-contract/src/sol.ts`) does not know, so the door threw. The test then never closed its kernel workers, and Node waited on them until GitHub cancelled the job. The fix is to print the facts in "W/m2", the unit the door and the heat flow facts already use. The full `npm run ui:test` passes locally (1435 tests).
