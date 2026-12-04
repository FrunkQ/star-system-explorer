# B3d: recycled pulsars (star census B3, MF11 part 2)

Thread "Build white dwarfs and pulsars", 1 Dec 2026. Status row: `handover/status/star-census.md`.

## What it does

A neutron star fed by its partner in an aged pair is now spun up by the gas it keeps and its field buried, so a low-mass X-ray binary ends as a millisecond pulsar.

- **Where the gas is stopped.** `sse.remnant.magnetosphere` (Ghosh and Lamb 1979): r_m = max(R, ξ (μ⁴ / 2GMṀ²)^(1/7)) with ξ = 0.5, and the equilibrium period at which the field co-rotates with the disc's edge (the spin-up line). A field too weak to hold the gas off lets the disc reach the surface, so no spin passes the orbit at the surface (about 0.5 ms).
- **Spin-up.** `sse.remnant.accretion_spin_up`: the spin's angular momentum grows by the swallowed mass times √(G M r_m) until the equilibrium period.
- **Field burial.** `sse.remnant.field_burial` (Shibazaki et al. 1989): B = B₀ / (1 + ΔM / 1e-4 solar masses).
- **The join (pair.rs, BX track; go-ahead from the coordinator on 1 Dec as no thread owns it now).** A pair `Star` carries `recycle` (spin, field when feeding began, mass swallowed). The first time a neutron star is fed it starts from its own birth and spin-down (`neutron_star::birth` and `Spinner::at`, the same draws as `read_neutron_star`); each step of the feed runs the three blocks on what it keeps. The X-ray rows' `accretion` gains `spin_period_s`, `equilibrium_period_s` and `field_t`, and the X-ray binary event's numbers and words say how it is spun up. `PairSettings` gains `neutron_star` (not serialised); the kernel passes the base-time pack's `time.neutron_star`, so there is one source.

A 15 plus 1.5 solar mass pair at 4 au (address sys:10) goes through a common envelope and a supernova, and the 1.5 then feeds the neutron star: it ends near 2 ms with a field near 1e9 G, as the recycled pulsars do.

The blocks run through the physics in force; no Rust copies.

## Goldens

One `age_pair` case appended to area `remnants`; three reach files. No other area line moved (no existing pair case feeds a neutron star). No core line moves; the time golden is unchanged.

## Checks the tests make

`a_fed_neutron_star_is_recycled_to_milliseconds`: the fed spin falls from its start to between 0.5 and 30 ms; the field ends between 1e7 and 1e10 G; no row spins faster than the orbit at the surface; the X-ray binary event carries the spin and says so. The blocks' own examples check the spin-up line (1e8 G at 1e-10 solar masses a year gives about 1.9 ms) and the surface floor.

## Found on the way

In the pair stepper, low-mass companions to 12 to 15 solar mass stars mostly merge or come unbound; a fed neutron star needed a scan over kick draws to find (several of 30 addresses at 2 to 4 au). Two pairs in that scan hit the 400000-step limit while feeding; the cause (a brown dwarf donor counted as having no envelope) is fixed in `handover/packages/BX-reach-steps.md`.

## Left for later

The propeller slowing when the feed slackens, dipole slowing between and after feeds, and the recycled pulsar's spin on the pair's rows once the feed ends (fudge F-NS4); B3e puts these facts on the star's row.
