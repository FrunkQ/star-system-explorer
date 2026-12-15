# GP1 and GP2: one starting table for star pairs, one remnant rule (13 Dec 2026)

Track GP, general star pairs (status `handover/status/star-pairs-general.md`). Thread "Build general star pairs
from packs", from the Gaia check (thread "Check black hole numbers against Gaia", Alex's papers arXiv 2612.11142,
2612.11420, 2612.05617). Alex, 13 Dec: "we wnt general systems - not point fixes"; yes to all four steps in order.

## What was there (main 84fd2440)
- The galaxy fill gave every primary the same companion spread (mass ratio flat 0.1 to 1, log a normal 1.7 ± 1.5 au,
  Raghavan and Duchêne and Kraus rates), held in base-cosmology `stars` as single numbers. Formation had its own Rust
  copy of the same rules (`sse-formation/src/stars.rs` `companion_orbit`).
- Two remnant rules disagreed: the galaxy map made black holes from 20 solar masses (Kalirai 2008 white dwarfs,
  neutron stars a fixed 1.4, black holes 0.3 of the star); the life line from 25 (Cummings 2018, black holes 0.25).
  Neither read metallicity. `sse-time` pair stripping, sky deaths and nebula counts each took one or the other.

## What changed
- GP1 `packs/base-cosmology/pack.json` `stars.pairs`: one table by primary mass (Moe and Di Stefano 2017 table 13;
  Clark et al. 2026 for M dwarfs): companions per decade of period at log P 1, 3, 5, 7; how many companions; the
  mass ratio's two slopes and twin excess; eccentricity's slope; circular below 2 days; periastron Roche fill at most
  70%; a hierarchical outer orbit at least 3.5 times the inner apastron. `crates/sse-cosmos/src/pairs.rs` reads it
  (no Rust copy: its `Default` is the shipped pack's row) and draws companions for both the galaxy fill
  (`stars.rs` `complete`) and formation (`form_stars`; `draw_shared` splits a fixed system mass exactly).
  Formation's `multiplicity_fraction`, `period_days` and `semi_major_axis_au` read the same table; `companion_orbit`
  is gone. A companion now carries its eccentricity (`Companion.e`, `CompanionPin.e`).
- GP2 three blocks in `packs/base-physics/formulas/remnant.json`: `sse.remnant.core_at_death` (Hurley, Pols and Tout
  2000 eq. 66 with metallicity), `sse.remnant.white_dwarf_mass` (Cummings 2018, moved from Rust) and
  `sse.remnant.from_core` (Fryer et al. 2012 delayed engine from the carbon-oxygen core; neutron star or black hole by
  the remnant's own mass). `crates/sse-cosmos/src/death.rs` is the one door: `lone`, `remnant` (with a bare core for a
  stripped star), `collapse_min_msun` and `black_hole_min_msun` (worked out from the blocks, kept per physics).
  Callers: the life line (`lifeline.rs`), the galaxy fill and patch glows (`stars.rs`, `patch.rs`), sky deaths and
  nebulae (`sky_deaths.rs`, `sky_nebulae.rs`), the Make-a-star walls (`describe.rs`) and pair stripping
  (`sse-time/src/pair.rs` `strip`). Removed: `wd_a`, `wd_b`, `ns_min_msun`, `bh_min_msun`, `ns_mass_msun`, `bh_share`,
  `cc_sn_min_mass`, `M_UP_WD`, `M_BH`.
- At solar metals a lone star collapses from about 8.2 solar masses and leaves a black hole from about 20; a 15 solar
  mass star leaves a 1.67 neutron star, a 30 a 20.6 black hole (no winds yet: F-GP3).

## Gaia probe (`sse-cosmos` g5_tests `black_hole_partners_probe`, ignored; release, 100 pc round the Sun)
| | black hole systems | partners: black hole / neutron star / white dwarf / main sequence / giant | Sun-like partner at 0.5 to 10 au |
|---|---|---|---|
| main 84fd2440 | 743 of 380,405 | 694 / 347 / 121 / 1 / 1 | 0 |
| this package | 947 of 380,404 | 314 / 366 / 661 / 185 / 7 | 22 |
Orbits are still those at birth: pairs are not yet aged through mass transfer, common envelopes and kicks (GP3), so
these partners are where the starting table put them. The scoreboard row against Gaia comes with GP3.

## Fudges and citations
F-GP1 (M dwarf row stand-ins), F-GP2 (companions below q 0.1), F-GP3 (no massive-star winds, electron-capture band
closed); F-S3, F-S4, F-S12 and F-S18 closed. Five rows in `docs/citations/stars.md`; papers `moe2017`, `clark2026`,
`fryer2012` added to the list.

## Goldens (moved on purpose)
Every system with a companion draws it from the new table and every star past its life takes the new remnant:
core contract `tests/golden/contract.jsonl`, the cosmos, formation, star-class, stars and Traveller goldens, the
solar patch fixture and the area goldens (engine, grand-zoom, kernel, pairs, place-chain, remnants, small-bodies,
world-stack). New reach goldens for the three blocks.

## Tests
- `sse-cosmos/src/pairs_tests.rs`: the pack table reads and checks; shares by mass (Sun-like 0.40, O-type 0.94,
  M dwarf 0.23); 30 solar-mass primaries get Sun-like partners (absolute: more than 400 in 20,000; the old rule gave
  none, seen red); periods have each mass's shape; orbits born detached and hierarchical; a shared core mass is kept.
- Re-found fixtures: `sse-kernel` small_tests' ringed giant is now seed kernel-form-132. `sse-surface`
  `grown_giants_carry_their_own_heat` now runs with the physics in force as a kernel call does (outside a call there
  is no starlight, so a warm world showed no own heat). Neutron star tests read the remnant's mass instead of 1.4.
