# BX2: deaths in a pair as jumps (part 1, pairs)

Thread "Draw binary mass transfer and flares" (27 Nov 2026), track BX (`handover/status/binaries.md`). Alex's ruling 5: a star's death is a jump (instant mass loss and a kick, Blaauw 1961), not the a·M rule. Part 1 does this for two stars aged together (`sse-time/src/pair.rs`). Part 2 does it for a lone star's planets (`epoch.rs`). Part 2 moves the core golden, so it needs a lane turn.

## Kernel

New formula block `sse.orbit.kick_jump` (`formulas/orbit.json`). It is Brandt and Podsiadlowski 1995: the orbit just after one of two bodies loses mass at once and is kicked, found from the new relative speed at the same place. Its Rust copy is `sse_atoms::binary::kick_jump`, held to the block by `kick_jump_block_matches_its_sum`. That test also checks Blaauw's closed form absolutely: a' = a Ma/(2Ma − Mb), e = (Mb − Ma)/Ma; losing more than half unbinds the pair, and a backward kick can keep it bound. New kinds: `binary.total_mass`, `binary.kick_velocity`, `orbit.distance`, `orbit.velocity` (atom count 188).

`crates/sse-time/src/pair.rs`:

- **Ending the step at the collapse.** A star whose line ends in a neutron star or black hole ends its step at the moment of collapse. Its mass drops at once to the remnant's, and the ejecta count in `lost_msun`. Its age is clamped to its line's end from then (`collapsed`), so winds never run backwards.
- **The kick.** Three normal draws times 265 km/s for a neutron star (Hobbs et al. 2005). For a black hole, that times 1.4 over the remnant's mass. The draws come from the new `seed` argument, keyed by the star's address (stream `time.pair.kick.v1`).
- **Where on the orbit.** The point of collapse is drawn uniformly in time (mean anomaly), so eccentric orbits are handled. So is the direction of the line between the two in the plane.
- **The pair's new orbit.** The pair either jumps to a new orbit or comes apart. A `supernova` event gives the masses, the kick, and the orbit before and after (or the speed apart). Comes apart: an `unbound` event, and rows carry `apart: true`. Each star then ages alone.
- **Planets.** Each planet round the dying star feels the same loss and the same kick vector (with the opposite sign), at its own drawn place. It is kept on a new eccentric orbit (`eccentricity` on `PlanetFate`) or set loose (`fate: "unbound"`). Engulfment now uses the periastron.
- **Stripped massive donors.** A massive donor stripped of its envelope no longer becomes a white dwarf. It is a helium star of its core's mass (HPT00 eqs. 77 and 78; Wolf-Rayet phase) until its line's end, then it collapses. The "stripped" event says which.
- **The core of a star bound to collapse.** Past its main sequence, that core is the helium star as bright as it (HPT00 eq. 77 inverted). Before this, the sketch gave a 12 solar mass star a 0.9 solar mass core.
- **Kernel op.** `AgePair` takes an optional `seed` (default "sse4").

## What it does now

| Pair | Story |
|---|---|
| 10 + 9 at 500 au, no kick | At 26.9 Myr the 10 collapses to a 1.4 neutron star. The orbit jumps to 2889 au, e 0.83 (Blaauw exactly). Its planet at 20 au is set loose. At 32.7 Myr the 9 collapses and the orbit goes to 3897 au, e 0.36. |
| 10 + 9 at 500 au, seed "sse4" | A 520 km/s kick unbinds them at 521 km/s. |
| 12 + 8 at 1 au | Stable transfer at 17.9 Myr strips the 12 to a 5.1 helium star. It collapses at 19.7 Myr. The seed decides whether the pair holds; over 24 seeds, some hold on eccentric orbits and some part. |
| 40 + 30 at 2 au | The 40 is stripped to a 22 helium star and collapses to a 10 black hole (73 km/s kick). The pair holds at 8.7 au, e 0.71. The 48 solar mass accretor collapses at 7.3 Myr and unbinds them. |

## Checks

`cargo test -p sse-time pair_tests`, new tests:

- `a_death_without_a_kick_jumps_as_blaauw_said`: absolute Blaauw separation and eccentricity to 1e-9; 8.6 solar masses lost; the dying star's planet is unbound at the collapse; the partner's planet is untouched (20 au, e 0). Seen red with the jump replaced by the a·M rule: separation 913 au, e 0.
- `a_stripped_star_explodes_and_the_kick_decides`: stripped, then a supernova; a Wolf-Rayet star under 2 R☉ and over 30,000 K in between; the same seed gives the same line; across 24 seeds, both outcomes happen.

The BX1 and BX3 tests are unchanged and pass. Area `pairs` re-blessed; no core line moved.

## Part 2: lone stars (29 Nov 2026)

`crates/sse-time/src/epoch.rs`, the lone star's ageing stepper:

- **A collapse is a jump.** In the step that ends at a neutron star's or black hole's birth, the orbits are no longer widened by the a·M rule. `Ageing::collapse` drops the mass at once, kicks the remnant (the pair stepper's Maxwellian, `kick_sigma_kms` and `kick_reference_msun` now in `packs/base-time` with their sources) and, for each planet, draws its place on its orbit and lays the kick in its plane (`sse.orbit.kick_jump`). It is kept on its new orbit or set loose.
- **Every other death is slow.** A planetary nebula takes thousands of orbits, so a white dwarf's planets still widen as a·M stays constant (Jeans 1924). Nothing changes for the Sun.
- **Events.** A `supernova` event (mass before, remnant, kick) replaces the generic phase line. Each planet set loose gets an `unbound` event with its speed away. Snapshots mark it `unbound: true`, and the stepper stops evolving it.
- **The seed.** `SystemSpec` gains an optional `seed`: a generated system carries its manifest's, others use "sse4". Draws come from stream `time.lone.kick.v1`, keyed by each body's address.
- Shared helpers in `pair.rs` (`place`, `kick_on`, `draws_on`, `collapses`, `msun_kg`) are now crate-visible.

What it does: any lone star of 9 to 60 solar masses loses more than half its mass at once, so every planet is set loose even without a kick (Jupiter moved to 104 au round a 12 solar mass star leaves at 8.9 km/s). With the kick, it leaves faster.

Checks (`cargo test -p sse-time lone_death`):

- `a_lone_collapse_without_a_kick_sets_its_planets_loose_as_blaauw_said`: the speed away against v² = G(M_before − 2 M_rem)/a to a thousandth (absolute); seen red with the jump replaced by the a·M rule.
- `a_kicked_black_hole_draws_its_kick_from_the_seed`: the same seed gives the same death; another seed gives another kick.
- `a_white_dwarf_still_widens_its_orbits_slowly`: a·M is kept exactly, and nothing is kicked.

Goldens. The core golden `tests/golden/contract.jsonl` moved only by the new `seed` field in one resolved system's echoed spec (`u:kestrel/sys:40`, "seed": "kernel-form-6"). No event or orbit in any golden case moved: none of them holds a star that collapses. `tests/golden/time.json` and `time-generated.json` moved only in their manifest digests, because the time pack gained the two kick settings; their events are unchanged.

Fudge row: `docs/fudges/0300-.../sse-time-epoch-rs-lone-deaths-bx2-kicks.md`. A lone massive star still keeps its birth mass to the collapse (its winds are not yet taken off), so more is lost at once than a real star loses.

## Not done

- A death inside a pair acting as one body one level up is still slow loss to the outer orbit.
- Kick spreads by channel (electron-capture and ultra-stripped supernovae kick less); the blast's push on the companion; planets out of the pair's plane.
- Helium star winds and evolution beyond the zero-age helium main sequence; a lone star's core is still the sketch.
- What the remnant does with gas it is given (BX4).
