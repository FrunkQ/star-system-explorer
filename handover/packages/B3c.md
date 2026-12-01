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

Field decay and magnetars (B3c part 2b); glitches came in part 2a, below; spin-up by a companion (B3d); whether a beam sweeps an observer (XO10); the facts on the star's row (B3e). Every figure is unverified until the paper search returns (1 Dec 2026).

# B3c part 2a: pulsar glitches (exotic objects 4.3)

Thread "Build white dwarfs and pulsars", 1 Dec 2026.

## What it does

`read_neutron_star` takes an optional `glitches {from_myr, years}` (at most 1000 years) and lists each glitch in that window as a dated jump in spin: `at` (a date as an age from the star's birth), `at_myr` for display, and `step` (Δν/ν). The window also says the rate a year at its start, the mean jump, and the share of each jump that heals back and over how many days.

- **Rate.** `sse.pulsar.glitch`: over time glitches give back a share G_s of the spin the pulsar loses (1.4 percent, Link, Epstein and Lattimer 1999: the crust superfluid's share of the moment of inertia), so the rate is G_s Ṗ / (P ⟨Δν/ν⟩). It falls with the spin-down, so a young pulsar glitches every few years and one 100 Myr old about once in ten thousand years. Vela comes out at one jump about every 3 years of about 2e-6, the exotic objects fixture.
- **Sizes and healing.** One log-normal (log10 Δν/ν = -6.0 ± 0.5) and a tenth healing over 30 days, settings in `time.neutron_star` (fudge F-NS2: the Crab's small frequent glitches are missing).
- **Dates.** Drawn per bin of 2^25 s (about a year) counted from the star's birth (stream `time.ns.glitch.v1`), the rate taken at the bin's middle from the blocks, so a glitch has the same date whatever window is asked. Dates are whole-second `Instant`s (TP1).

The block runs through the physics in force; no Rust copy. Showing glitches on the spin trace and the activity event list is XO10's.

## Goldens

Two cases appended to area `remnants` (a 1000-year window for the seed "pulsar" star, and a refusal); the existing neutron star line moves only by its notes and block list. One reach file (`sse.pulsar.glitch`); `tests/golden/time.json` manifest and head (base-time gained three settings; run digest unchanged). No core line moves.

## Checks the tests make

Absolute: Vela's P and Ṗ give a glitch every 2 to 5 years with a mean jump between 1e-6 and 3e-6. A young pulsar's count over 300 years is within five Poisson spreads of the rate; an old one expects fewer than 0.5 in 300 years; every glitch in a short window appears with the same date in a long window that holds it; nonsense windows are refused.
