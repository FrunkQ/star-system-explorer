# P1: decks from the mix

Package 1 of the SSE3 parity audit (`handover/status/sse3-parity-2026-12-01.md`, section 5). Built 1 Dec 2026. Colour (PQ13, P2) is the thread "Draw Jupiter's storms and cloud colours"; the interface between the two is below.

## What changed

A giant's clouds used to come from a temperature table (`packs/base-weather` `clouds.chemistry`, Sudarsky et al. 2000) with fixed cover and optical depth per zone. Now:

- **Any data sheet substance condenses** if it has a vapour curve (`phases.vapour_pressure`) and a share in the air, or if it is a pair solid with `phases.condenses_from` (NH4SH from NH3 + H2S, Lewis 1969: log10(p_NH3 p_H2S / atm²) = 14.82 − 4705/T). No code names a substance: a new sheet row makes its own cloud (test `a_new_gas_on_the_sheet_makes_its_own_cloud_with_no_code`).
- **The temperature profile** is the dry adiabat T₁ (p / 1 bar)^κ down to the skin temperature (F_out / 2σ)^¼, isothermal above (block `sse.weather.skin_temperature`; Catling and Kasting 2017). This replaced the fixed "isothermal above 0.1 bar".
- **Deepest first.** Searching up from 1000 bar, the first deck to saturate forms. A vapour deck caps its gas at p_sat/p above its base; a pair deck uses up the scarcer gas from both. Then the next deck is found on what is left. A deck whose base is colder than the substance's triple point is named "... ice".
- **How much cloud** comes from Ackerman and Marley 2001 (ApJ 556, 872), read in full:
  - `sse.weather.cloud_particle_size`: eddy mixing K from the internal heat flux (their eq 5, L = H, K ≥ 10⁵ cm²/s), the Stokes radius where fall speed equals w = K/H, then r_eff = r_w f_sed^{1/α} exp(−(α+1) ln²σ / 2) with σ = 2, α = 2.
  - `sse.weather.cloud_column`: condensed column W = q (M_c/μ) p / (g (1 + f_sed)), optical depth τ = 3W / (2 ρ r_eff), cloud scale height H / (1 + f_sed) (their eq 7 and 18). f_sed = 3 is their baseline, in `clouds.mix.f_sed`.
- **Cover and belts.** Zones take the deck's full τ; belts take τ × (belt_tau/zone_tau) and the old belt cover from the pack. That split is a stand-in (fudge row P1-belts) until a downdraft model exists.
- **The table stays** as the cited fallback when nothing on the sheet condenses (hot giants: no Fe, MgSiO3, Na2S or KCl rows yet). Test `a_hot_giant_with_nothing_that_condenses_takes_the_table`.

Every deck is in `GiantLayout.decks` with base and top pressure, base temperature, share, column (kg/m²), particle size (µm), optical depth, whether it came from the mix, and a why line. The why lines are also in the layout's `why`.

## Data sheet

- `h2s`: triple point 187.66 K and 23.2 kPa (Goodwin 1983, via NIST), sublimation 25.4 kJ/mol at 175 K (Giauque and Blue 1936), vaporisation 19.5 kJ/mol at 200 K (Dykyj et al. 1999), a Clausius-Clapeyron vapour curve from the triple point, a white condensed-colour stand-in until P2. Solid density 1120 kg/m³ is from memory (fudge row P1-sheet-rows).
- `nh4sh` (new): the Lewis 1969 equilibrium as `condenses_from`; solid density 1170 kg/m³ from memory.

## SSE3's lab rows, rerun (tests)

- `one_jovian_air_cooled_makes_its_decks_in_order`: one Jovian mix (CH4 0.3%, NH3 0.026%, H2S 0.008%) at 220, 190, 165, 134, 110 and 80 K. NH4SH appears first and deepest, then ammonia, then methane; once formed a deck stays, in the same order from the bottom.
- `saturn_has_no_methane_deck_and_uranus_does`; Saturn's skin temperature is 76 to 84 K.
- `more_methane_sinks_the_ice_giant_deck_under_more_methane`: methane 0.5% to 8% at 76 K; the deck base sinks and the methane gas above its top grows with every step. **The colour half of this row (pale cyan to deep blue) is P2 and the renderer's**, not this package: the decks and their columns are what the colour thread reads.
- `deck_bases_sit_where_their_vapour_saturates`: Jupiter (with the fixture's H2S 80 ppm and H2O 0.25%, Wong et al. 2004, Li et al. 2020) is water, ammonium hydrosulphide, ammonia ice, bases 4 to 9, 1.5 to 3.5 and 0.5 to 0.9 bar.
- `sulphur_rich_air_freezes_hydrogen_sulphide_instead_of_ammonia`: with more H2S than NH3, the pair deck uses up the ammonia and an H2S deck forms above.
- `the_cloud_held_answers_the_air`: Jupiter's ammonia column is 0.1 to 5 kg/m² and its particles 5 to 80 µm; doubling the ammonia nearly doubles the column (more than 1.8 times).

Red checks: removing the pair subtraction fails the sulphur test and the cooled-air test. Removing the skin profile does not fail the Saturn test (Saturn has no methane deck on the old profile either); only the absolute skin-temperature range in that test gates the skin.

## What the picture will see (not yet looked at on screen)

The mix decks are much thicker than the table's fixed numbers: Jupiter's ammonia deck τ is around 100 in zones (belts about 25), and the ice giants' methane τ runs into the thousands. Belts therefore turn more opaque; the contrast is carried by cover and the chromophore. Nothing here has been seen in True (the cloud machine draws True blank).

## Interface with the colour thread (agreed 1 Dec)

- Every `Layer` field keeps its name and meaning (condensate, cloud_cover, optical_depth, particle_radius_um, base_m, top_m with z = H ln(1 bar / p)).
- A giant can have any number of decks, listed deepest first; the top deck is the last (code that read `layers[2]` reads the last).
- `GiantLayout.decks` carries pressures and the rest, above.
- The colour thread's PR 842 adds optical fields on `h2s` and a minimal `nh4sh` row; whoever merges second folds the other's fields into the same rows.

## Goldens

- `tests/golden/weather-giants.json`, `tests/golden/weather.json`, `tests/fixtures/weather/carry.json`: re-blessed on purpose, because the giants' decks, heights, cover and optical depths now come from the mix.
- `tests/golden/reach/G/sse.weather.{cloud_column,cloud_particle_size,skin_temperature}.txt`: new blocks.
- `packs/base-physics/pack.json` and `packs/base-reference/pack.json`: regenerated from the formulas and the sheet script.
- The core `tests/golden/contract.jsonl` did not change.

## Next (not in this package)

- Hot giants: sheet rows for Fe, MgSiO3, Na2S and KCl (AM01 Appendix A curves), then the table only covers what has no row.
- Grown giants' default air (`base-climate` `giant_gases`) has no H2S, so it makes no NH4SH: P3.
- Belts from a downdraft model instead of the pack ratio.
- Fudge rows: `docs/fudges/0400-.../P1-*.md`, `docs/fudges/0160-.../P1-deck-search.md`.
