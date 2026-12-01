# B3c part 1: neutron stars and radio pulsars (star census B3, MF11 part 1)

Thread "Build white dwarfs and pulsars", 29 Nov 2026. Status row: `handover/status/star-census.md`.

## What it does

A star whose life line ends as a neutron star now has a spin and field at any date after its collapse, and the reader says whether it still shines as a radio pulsar.

- **Size.** Radius from the settings (12.4 km, NICER near 1.4 solar masses); moment of inertia from compactness, `sse.remnant.neutron_star_inertia` (Lattimer and Schutz 2005), about 1.7e38 kg m2.
- **Birth.** Spin period and field drawn from the seed (stream `time.ns.birth.v1`, keyed by the address) from the fitted birth distributions of Faucher-Giguère and Kaspi 2006 (fudge F-NS1).
- **Spin-down.** `sse.remnant.dipole_spindown`: P(t) = sqrt(P0² + 2 P Pdot t) with the field held, giving P, Pdot, spin-down power, characteristic age and light cylinder.
- **Death.** `sse.remnant.death_line` (Chen and Ruderman 1993): below B/P² = 1.7e7 T s^-2 the radio beam is off.
- **Op** `read_neutron_star {mass_msun, z?, ages_myr (1 to 64), address, seed?}` answers `neutron_star_read`.

All three blocks run through the physics in force (`sse_physics::run`); no Rust copies. Settings in `packs/base-time` `time.neutron_star`; `shipped_pack_matches_the_defaults` holds pack and default together.

## Goldens

Two cases appended to area `remnants`; three reach files; `tests/golden/time.json` manifest and head move (base-time gained `time.neutron_star`; run digest unchanged). No core line moves.

## Checks the tests make

Absolute: P Pdot is the same at every age; spin-down power is 4π² I Pdot / P³; once P is ten times its birth value the characteristic age is the true age within 5 percent; the usual inferred field 3.2e19 √(P Pdot) G comes back within a factor of 2 of the field given (MF11's Crab-like check); I between 1.2e38 and 2.2e38 kg m2. Population: over 200 draws more than 80 percent are radio pulsars at 0.1 Myr and fewer than 10 percent at 1 Gyr; the mean log field is the setting's.

## Left for later

Field decay and magnetars, glitches (B3c part 2); spin-up by a companion (B3d); whether a beam sweeps an observer (XO10); the facts on the star's row (B3e). Every figure is unverified until the paper search returns (1 Dec 2026).
