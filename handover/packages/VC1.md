# VC1: an air's own heat capacity, and Venus's acid cloud where it saturates

Found 6 Dec 2026 by "Wire or remove the three unused engines": Venus's only condensing cloud
was water at about 38 km, and sulphuric acid was not in the rocky-world cloud maths. The
coordinator gave it to this thread as owner of rocky-world cloud maths: "a general condensable
from the substance table, not a Venus special".

## What was wrong

- Every dry adiabat used cp = 7/2 R / M, the value for a two-atom gas, in seven places (weather
  `circulation::condensation`, `hooks::column`, `aerosols::n_strat`; climate `ebm.rs` four times).
  Carbon dioxide at Venus's surface takes about 50 J/mol/K, not 29, so Venus's air cooled 13 K/km
  instead of the measured 7.7 to 8 and water reached saturation by 38 km.
- Sulphuric acid had no row on the master data sheet, so it could not condense. The acid deck came
  only from a named photochemical rule pinned to the pack's `layer: 1`, which drew it at 4 to 13 km
  (the real deck is 48 to 70 km).

## What it does

- **Data sheet** (`scripts/gas_heat_rows.py`): `thermal.cp_ideal_gas` from 100 to 1000 K for N2,
  O2, H2O, CO2, CH4, CO, H2, NH3 and SO2 (NIST-JANAF tables). A new `h2so4` row is worked out from
  JANAF H-075 and H-076 with no typed per-kilogram number: triple point 283.456 K; latent heat of
  vaporisation 78.86 kJ/mol; fusion 10.71 kJ/mol; vapour pressure 0.039 Pa at 298 K from the
  gas-minus-liquid free energy, carried down to the triple point. Density is from CRC, 1830 kg/m³.
  All values were read from fetched text, so they are marked unverified.
- **One block** `sse_climate::air_heat`:
  - `GasCp` (table or fixed), filled into `ClimateSettings::gas_cp` from the sheet. This is a new
    field on a widely built struct; it is `serde(default)`, and `from_packs` fills it.
  - `air_cp` mixes by mole fraction at a temperature.
  - `dry_lapse`, `adiabat_t` (fixed 250 m midpoint steps) and `adiabat_top`.
  - A one-atom gas is 5/2 R exactly. A gas without a table takes its rigid value (fudge row
    `VC1-rigid-gas-cp`).
- **Weather switched**:
  - The condensation walk cools by the air's own cp at each step.
  - The descent column's mid-layer temperatures read `adiabat_t`.
  - The plume factor's stratosphere reads `air_cp`. Earth's reference stays two-atom, 3.50 R by
    JANAF. `atmosphere_factor` and `plume_height_km` now take the weather settings.
- **Acid as a condensable** (`circulation::vapour_share`, `made_share`, `base_of`, `made_base`,
  `deck_place`):
  - A substance's vapour is, in order of what applies: humid air over its own liquid, the air's own
    share, or what a photochemical rule makes of it. A rule makes all of its scarcest ingredient,
    one molecule each (fudge row `VC1-made-vapour`).
  - The lowest saturating substance is the cloud.
  - A chemical deck goes in the height band holding its substance's base, and spans from the base
    to where the dry adiabat meets the tropopause temperature. If the substance is off the sheet or
    never saturates, the rule's `layer` stays.
- **Climate's four copies** go with "Build seasonal ice caps in the climate" at its next push after
  VC1 lands (agreed 7 Dec 01:20). It owns the climate goldens.

## Checks

- `air_heat_tests.rs`:
  - CO2 at 737 K equals the JANAF interpolation.
  - Ends are held.
  - N2 is 7/2 R within 0.5%.
  - Noble gases are 5/2 R exactly.
  - The rigid fallback holds.
  - Sulphuric acid is 0.03 to 0.05 Pa at 298 K and 80 to 160 Pa at 400 K.
- `acid_tests.rs`:
  - Dry lapse: Venus 7.3 to 8.3 K/km (7.77), Earth 9.6 to 9.9, Titan 1.2 to 1.4.
  - Venus's made acid vapour is min(SO2, H2O); Earth makes none.
  - Venus's cloud is acid with its base between 40 and 50 km (43.9). Water would saturate only 5 km
    or more above it.
  - The deck layer spans from the acid base to between 10 km above it and 75 km (top 59.8).
- Run with the old 7/2 R / M put back, two of the three weather tests go red: Venus 13.2 K/km, and
  the acid base at 27.2 km.

## Goldens moved, on purpose

- `tests/golden/weather.json`: Venus's field.
- `tests/golden/weather-aerosols.json`: plume heights shift by about 0.1% (the world's stratosphere
  cp now comes from its gases).
- Kernel lines: see the PR.

## Not yet

- The climate's own four copies (above).
- The giants' cloud heights keep their own rigid cp (5/2, 7/2, 4 R; fudge row 0140); they should read
  `air_heat` next.
- The tropopause height elsewhere is still a fixed number of scale heights.
- The acid deck's cover and optical depth stay the rule's stand-ins (row 0050).
- Venus's base is 4 km low and its top 10 km low (see `VC1-made-vapour`).
