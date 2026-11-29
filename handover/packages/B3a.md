# B3a: white dwarf surfaces (star census B3, the white dwarf half of ND1)

Thread "Build white dwarfs and pulsars", 29 Nov 2026. Status row: `handover/status/star-census.md`.

## What it does

A white dwarf now has atmosphere facts at any date of its cooling, worked from its own history, and its D type is read off those facts. Facts only: no colour is worked out, so the coloured white dwarf showcase (Hollands et al. 2026) stays Orac's to build from them (new-physics demo 2.3, "B3 must build the atmosphere facts and stop there").

- **Hydrogen layer.** `sse.remnant.hydrogen_layer`: the most hydrogen residual burning leaves, 1e-4 of a 0.6 solar mass white dwarf, about 3 dex less per solar mass heavier. The phase of the last thermal pulse when the star leaves the giant branch is drawn from the seed (stream `time.wd.last_pulse.v1`, keyed by the star's address). Leaving in the last fifth of the cycle brings a final flash on the way down; the later, the less hydrogen, down to 1e-17. That one draw is the cause of the hydrogen-poor fifth.
- **Gas on top.** Hydrogen shows on top unless thinner than what the star's own stirring has reached by its temperature (float-up when very hot, convective dilution near 20000 to 30000 K, convective mixing below 12000 K): settings table `surface_needs_log_q` (fudge F-WD1). Below 30000 K the table only rises as the star cools, so a layer once mixed stays mixed.
- **Metals.** With a `belt`, rubble rains from the pollution event's own date (nebula plus `pollution_delay_myr`) at `sse.remnant.debris_supply` (a percent of the belt over a 1 Gyr e-folding), as CI chondrite from the data sheet; each element's steady share is `sse.remnant.settled_trace` (rate times sinking time over mixed mass, Koester 2009) with the mixed mass and sinking time from a table by gas and temperature (fudge F-WD2).
- **Carbon.** A helium surface below 12000 K dredges carbon: `sse.remnant.carbon_dredge`.
- **Where the light leaves.** `sse.remnant.photosphere`: P = 2g/(3 kappa) at optical depth 2/3, density from the ideal gas law, mean opacity from an order-of-magnitude table.
- **Class.** `spectral::white_dwarf_class` (Sion et al. 1983): DA, DB, DO, DQ, DZ, DC with extra letters (DAZ, DBZ, DQZ). The old `classify` still says DX for a white dwarf on a star row; B3e moves the row onto these facts through the core lane.
- **Op** `read_white_dwarf {mass_msun, z?, ages_myr (1 to 64), address, belt? {mass_me, onset_myr?}, seed?}` answers `white_dwarf_read` with the lineage, hydrogen share, and per age the gas on top, traces (rubble, core carbon, mixed hydrogen), photosphere pressure and density, rubble rate and class.

## Where

`packs/base-physics/formulas/remnant.json` (five blocks), `crates/sse-atoms/src/remnant.rs` (the sheet rows used; no Rust copies of the blocks: the reader runs them through `sse_physics::run`, so an edit to a block reaches it, Alex's 29 Nov ruling that no new block ships with a Rust copy), `crates/sse-time/src/white_dwarf.rs` (the reader and `WhiteDwarfSettings`, shipped in `packs/base-time` `time.white_dwarf`; `shipped_pack_matches_the_defaults` holds pack and default together), `crates/sse-formation/src/spectral.rs` (`white_dwarf_class`), the kernel op in `protocol.rs`, `lib.rs`, `systems.rs`.

## Goldens

- New area `remnants` (`tests/contract/areas/remnants.json`): a usual 2 solar mass star cooling from DA 3.5 at 15000 K to DC 10 at 3700 K; a 3 solar mass star fed by a 0.05 Earth-mass belt, DAZ 3 at 17000 K (log Ca/H -7.5) fading as the supply fades; two refusals.
- Five reach files under `tests/golden/reach/G/`.
- `tests/golden/time.json`: the base-time pack's manifest and chronicle head move because the pack gained `time.white_dwarf`; the run digest is unchanged (no physics moved).
- No core line moved (`tests/golden/contract.jsonl` unchanged), so the core lane was not needed.

## Checks the tests make

Absolute: 1e-4 at 0.6 solar masses and 1e-7 at 1.6; the photosphere's pressure is g times the column above optical depth 2/3; the calcium share read back equals rate times sinking time over mixed mass from the table. Shape: four in five usual stars stay hydrogen on top and cool to DC; between 12 and 28 percent of 200 draws are late pulses and some show helium; a very hydrogen-poor star is DQ between 11000 and 5500 K and gains Z when fed; a cool helium photosphere is denser than 1 kg/m3; the same seed and address give the same star, another seed another.

## Unverified (paper search out until 1 Dec 2026)

Every figure in the five blocks and the settings, listed in the status file's last section. Seventeen papers added to `handover/citations/papers/` as unchecked.
