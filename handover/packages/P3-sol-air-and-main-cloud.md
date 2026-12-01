# P3 (Sol part) and the main cloud

Built 1 Dec 2026 on top of P1b (`P1b-clouds-kept-by-heat.md`). Lands as one change with the colour thread's Mie optics and red fit, after giants' own heat (GH1).

## Sol giants' deep air

`scripts/build-base-sol.py` `DEEP`: the decks are found searching up from deep air, so a gas that condenses above 1 bar needs its deep share, not the NSSDCA 1 bar one. Each row has its own source and is marked unverified.

| World | Gas | Deep share | Source |
|---|---|---|---|
| Jupiter | H2S | 8.0e-5 (H2S/H2 8.9e-5 × 0.898) | Wong et al. 2004 |
| Jupiter | NH3 | 5.96e-4 (NH3/H2 6.64e-4 × 0.898) | Wong et al. 2004 |
| Jupiter | H2O | 2.5e-3 | Li et al. 2020 (Juno MWR) |
| Saturn | H2S | 3.0e-4 (10 × solar 3.1e-5, × H2) | Briggs and Sackett 1989; solar from Niemann et al. 1998 |
| Saturn | NH3 | 5e-4 (4 to 6e-4 near 25 bar) | Briggs and Sackett 1989 |

Saturn's ammonia had to go deep too: with 300 ppm H2S over the 125 ppm 1 bar ammonia, the pair deck took all the ammonia and froze H2S on top.

## The main cloud (Alex's choice: measured layer on all like giants)

Retrievals see an optically thick cloud at 1.4 ± 0.3 bar on Jupiter (Braude et al. 2020; Alexander et al. 2026) and 2 to 3 bar on Saturn (Irwin et al. 2025) that no condensation model here makes. It is now a cited table, `weather_giants.clouds.main_layer`, drawn by the block `sse.weather.cloud_layer_seen` (W = ρ_c f H, τ = 3W / (2 ρ_p r)).

- Placed where the air reaches 183 K, Jupiter's temperature at 1.4 bar, so Saturn's falls at 2 to 3 bar by itself.
- State, not names: 1 bar temperature 134 to 166 K, deep NH3 ≥ 5e-4, H2S ≥ 8e-5. Less gas thins it in proportion; past the temperature range it fades to nothing over 20 K. `reach: catalogued` would limit it to airs from a world's own record (one word).
- Jupiter's layer: Braude et al.'s solution whole (1.7e-6 kg/m³ of 1 µm ammonia-ice-density particles), τ about 60 at full strength, cover 1 everywhere (global, base invariant across zones and belts; zones take more of the depth), condensate "main cloud" (the sheet has no row, so the colour sum draws it white with a note). Seen from space it is in effect the floor; the decks below stay as facts for dives.
- `Deck.observed` marks it; `Conditions.air_on_record` carries whether the air came from the world's record (for the catalogued reach).
- Fudge row `docs/fudges/0400-.../P3-main-cloud.md` (unexplained), decision `2026-12-01-main-cloud-reach.md`.

Tests: `the_main_cloud_sits_where_retrievals_see_it_and_reach_is_one_switch` (Jupiter 1.1 to 1.7 bar, τ 20 to 200; Saturn 2 to 3.5 bar; none on Uranus; half the sulphide gives half the cloud; 10 K past the range thinner, 21 K past none; the reach switch), `deck_bases_sit_where_their_vapour_saturates` now expects the layer between NH4SH and ammonia ice.

## Goldens

`tests/golden/weather-giants.json` re-blessed (the Jupiter fixture gains the layer); kernel goldens as listed in the commit.
