# PL1: the plasma ledger's supply side, and the belt kept below its limit

Thread "Build the plasma ledger for moons", 1 Dec 2026. Design: `design/SSE4-magnetospheric-plasma-design.md` sections 4.1 to 4.4, and 4.8 for the belt (shaped with the design thread on 1 Dec, recorded here for it to fold in). Moves field outputs, so core lane.

## What was added

- **Four formula blocks** in `packs/base-physics/formulas/plasma.json` (mirrored for the field read in `crates/sse-atoms/src/plasma.rs`, checked bit for bit by `plasma_mirrors_match_their_blocks`):
  - `sse.plasma.pickup`: v = |2π a / P − √(GM/a)|, E = ½ m v². Io 56.8 km/s, Enceladus 26.4 km/s (Delamere et al. 2007: 57 and 26).
  - `sse.plasma.ionised_share` and `sse.plasma.gas_lifetime`: cited rows against pickup energy between two anchors, held flat outside (fudge rows PL-ionised-share, PL-gas-lifetime).
  - `sse.plasma.disc`: M = Ṁ τ, E = ½ M v², τ 40 days (PL-transport).
- **The ledger** (`crates/sse-field/src/plasma.rs`): every body with a field, a spin and a mass gets one; each moon inside the field with gas gives a source. `FieldRead.plasma` carries the sources, the plasma rate, disc mass, rotation energy and neutral mass. The aurora and the belts read the ledger's rate instead of a typed one.
- **Jupiter's typed 1000 kg/s is gone** from `sol-field.json`; it is now the test. Io's gas supply (1250 kg/s, the middle of Bagenal and Delamere's 600 to 2600) and Enceladus's (200 kg/s, Hansen et al. 2006) are typed instead, with ion masses 22 and 17 u, until design 4.1a works the supply out (PL-moon-supply).
- **"Spun" is a state:** a belt is spun when the ledger has moon sources, not when a rate is above zero (so Earth will not flip when its own air and the wind's leak join the ledger). A typed rate still stands in where no ledger was worked out (old tests).
- **The spun belt is fed from the moon that loads the most plasma** (Enceladus at Saturn), not the innermost moon.
- **The belt kept below its limit** (design 4.8), per distance and per energy from 10 keV to 100 MeV (`BeltShell.fill`, `BeltDose.fill`, `Belts.fill_grid_kev`):
  - Moons are gates the inward-diffusing electrons cross: transmission exp(−t_cross / t_sweep), t_cross = (2(R_moon + gyroradius) / R_p)² / (D0 L³), t_sweep = 2π / |Ω_spin − Ω_moon − ω_drift(E)|. Shells inward of a moon take its share; the moon's own orbit takes the square root.
  - The moons' neutral gas slows electrons (Coulomb loss): fill × 1 / (1 + rate × the ledger's transport time); the gas spread over a ring a quarter of the orbit wide (PL-gas-ring).
  - D0 is a per-planet data row: Jupiter 1.3e-9 per second (de Pater and Goertz 1994). Saturn has none (PL-radial-diffusion).
- `energy_bands` (PL0) now reads each orbit's normalisation and fill from the read itself.

## Results (Solar System fixture)

| | Kernel | Measured | Ratio |
|---|---|---|---|
| Jupiter plasma rate | 525 kg/s | about 1000 (Bagenal and Dols 2020) | 1.9 low |
| Jupiter disc | 1.8 Mt | 1.5 Mt | 1.2 high |
| Jupiter rotation energy | 5.0e18 J | 7.5e18 J | 1.5 low |
| Jupiter neutral gas | 7.0e7 kg | 7e7 kg | 1.0 (the row is anchored on it) |
| Saturn disc | 1.9e8 kg | 8.3e7 kg | 2.2 high |
| Saturn rotation energy | 1.4e17 J | 8e16 J | 1.8 high |
| Saturn neutral gas | 1.0e9 kg | 1e9 kg | 1.0 (the row is anchored on it) |

All inside Alex's factor of three. The shares and lifetimes are anchored on these same two systems, so this checks the chain (pickup from spin and orbit, transport, rotation), not the rows themselves.

Belt energy onto moons (keV/cm²/s, all incident electrons):

| Moon | PL0 | PL1 | Measured |
|---|---|---|---|
| Europa | 1.44e10 | 1.36e10 | 6.2e10 (4.5 short) |
| Ganymede | 3.6e9 | 3.5e9 | 3.4e9 polar cap |
| Mimas | 1.5e8 | 1.16e10 | 1.55e9 (Cooper 2010, abstract): 7.5 over |

## Honest faults

- **Saturn's inner moons are about 7.5 times over** Cooper 2010's figure, and over Nordheim et al. 2017's (no electrons above about 10 MeV at Mimas). Before PL1 Saturn had no plasma (typed 0) and its wind-fed spectrum happened to land 10 times short. With a disc it takes the spun spectrum and the belt sits at 0.6 of the Kennel-Petschek limit, where Mauk and Fox 2010 put real Saturn 20 times below. Tried and rejected:
  - one refill time for both planets (the ledger's 40 days, moon sweeping on a mixed shell): Saturn 3.2 over, but Europa 10.5 short;
  - the moon gate with Randall 1994's D0 (2e-12 Rs²/s): Saturn about a million times low, because low-energy electrons corotate past each moon every 20 hours against a 9-day crossing. Cassini sees a 110 to 365 keV belt near Mimas (Carbary et al. 2009), and Randall himself finds moon absorption negligible.
  Roussos et al. 2007 (abstract) say why: filtering starts only at Dione, and electrons escape on drift shells offset far more than the moons' own size by a noon-to-midnight electric field. The mend is a gate whose width is that offset; it needs the field's cause, so it is a PL2 design item.
- Coulomb loss in the neutral gas is negligible at the ledger's transport time (about 1100 molecules per cm³ at Enceladus gives a 17-year loss time at 1 MeV). It is kept because it is the right term once refill is slow.
- Electron drift is taken against the spin (a field along the spin axis, as at Jupiter and Saturn). A field reversed against the spin (Earth) would drift the other way; no reversed planet has gas-giving moons in a belt yet.
- The planet's own upper air and the star's wind leak are not in the ledger yet (design 4.1); Earth gets no disc.
- Generated systems pass no moons to the field read (`crates/sse-kernel/src/fields.rs`), so they get no disc yet: the generated surface path has no regular moons.

## Checks

- `plasma_mirrors_match_their_blocks` (sse-atoms): seen red with the Rust share changed by 0.01.
- `pl1_plasma_ledger_from_moons` (sse-field): the table above, absolute bars.
- `moons_gate_the_belt_by_diffusion` (sse-field): Europa keeps over nine tenths at Jupiter's D0; a hundred times slower diffusion halves the belt inward of the moons; no row, no gate. Seen red with the gate switched off.
