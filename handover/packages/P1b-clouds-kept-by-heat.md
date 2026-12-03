# P1b: how much cloud a giant keeps

Follow-up to P1 (`packages/P1-decks-from-the-mix.md`), 1 Dec 2026. Asked by the coordinator after the Giant lab re-shoot (PR 864 colour sum on main) showed every giant pale: the lab builder traced it to P1's methane deck, optical depth about 39,000 at 76 K and 2.3% methane, a white wall that hid the blue methane air above it.

## The cause, confirmed

On the weather fixtures P1 gave Uranus's methane deck 506 kg/m² and optical depth 95,757, Neptune's 294 kg/m² and 43,033. Uranus's real methane cloud has an opacity well under one. P1 used Ackerman and Marley 2001's column for the mean cloud. That column is the cloud a fresh updraft holds (supply-limited), and it grows with the gas: everything that condenses above the base is counted.

## The fix

Ge et al. 2024 (Planetary Science Journal, doi 10.3847/psj/ad0ed3, section 2.1, read in full): in a steady state the condensate made equals the precipitation leaving the cloud, and the latent heat that precipitation carries down cannot exceed the planet's own heat flux (sunlight stabilises a giant's upper air rather than driving cloud). With the cloud turning into snow or rain on the autoconversion time τ_c→p, the mean column is at most F τ_c→p / L. They confirm it with a cloud-resolving model of Neptune and note that equilibrium cloud models overstate the mean cloud by orders of magnitude because they describe fresh clouds in storms.

- New block `sse.weather.cloud_held`: W = min(W_supply, F τ_c→p / L), τ = 3W / (2 ρ_p r_eff). The autoconversion time is an editable setting, 10⁴ s, as Ge et al. take it from Carlson et al. 1987 and Palotai et al. 2022.
- Latent heat per deck from the sheet: a vapour's `latent_sublimation` or `latent_vaporisation` (ice or liquid), else its curve's own slope; a pair's reaction enthalpy from the fit's slope, ΔH = B ln 10 R (NH4SH: about 90 kJ/mol).
- `Deck.column_kg_m2` and `optical_depth` are now the kept mean. `supply_column_kg_m2` and `supply_optical_depth` keep the updraft cloud, for storms later.

## Results (weather fixtures)

| World | Internal heat, W/m² | Top deck | Optical depth before | Now |
|---|---|---|---|---|
| Jupiter | 5.4 | ammonia ice | 66 | 2.1 |
| Saturn | 2.0 | ammonia ice | 221 | 0.66 |
| Uranus | 0.04 | methane ice | 95,757 | 0.14 |
| Neptune | 0.43 | methane ice | 43,033 | 1.2 |

Toledo et al. 2025's microphysical model (A&A, doi 10.1051/0004-6361/202452521, abstract read) gives methane cloud opacities of about 0.19 for Uranus and 0.35 for Neptune. Methane from 0.5% to 8% at 76 K now moves the deck down from 0.84 to 2.0 bar while its optical depth stays near 0.14 to 0.15: more methane means more methane gas above the cloud, which is what turns the planet bluer.

## Depends on

The giants' own heat. On main today `Conditions.internal_flux_w_m2` is 0 for Sol and grown giants (only the weather fixtures carry it), so those giants keep no cloud on average until GH1 ("Build the giant gallery sweep rows") lands measured heat for Sol and a cooling law for grown giants. That is the honest answer of the physics to a giant with no heat of its own, not a floor or cap.

## Tests

- `ice_giants_keep_a_thin_methane_veil_set_by_their_own_heat`: absolute bounds (Uranus 0.03 to 1, Neptune 0.1 to 3, Uranus thinner), the updraft column alone above 1000, the methane sweep not thickening the veil, and no cloud with no internal heat. Seen red with the kept column swapped back for the updraft one.
- `the_cloud_held_answers_the_air` now checks that doubling ammonia doubles the updraft column but not the kept one, and Jupiter's kept ammonia is 0.01 to 0.1 kg/m².

## Goldens

`tests/golden/weather-giants.json` and `tests/golden/weather.json` re-blessed on purpose (kept cloud now heat-limited); new reach line `tests/golden/reach/G/sse.weather.cloud_held.txt`. Core `contract.jsonl` unchanged.

## Not seen

The cloud machine draws True blank; the Giant lab's methane row needs re-shooting after GH1 so the lab's giants carry their heat.
