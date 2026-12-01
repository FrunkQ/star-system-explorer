# TX3: the system's dust

Proven core, 1 Dec 2026. Shrinking worlds and thin air design (`handover/design/SSE4-shrinking-worlds-and-thin-air-design.md`) section 7: one system fact, the meteoroid flux and speed by distance from the star, from the small-bodies facts, checked by Earth's measured dust infall within a factor of a few.

## What it does

- **Sources** (`sse_small::dust`). Every belt grinds itself down: the size whose breaking time equals the system's age sets how much mass passes into dust each second (`sse_small::dust::grinding_loss`; Dohnanyi 1969, Wyatt et al. 2007, Benz and Asphaug 1999's disruption energies for rock and ice). A scattered reservoir hands comets inward only where a planet heavy enough to fling bodies (Safronov number at least 1) sits inside it; a third become comets (Levison and Duncan 1997), and their rock and carbon become dust between the inner edge and where water ice wakes. No such planet, no comets, and the reason is said.
- **The march inward.** All of it spirals in under Poynting-Robertson drag (one grain size, 100 µm radius), rounding off its orbits as it goes (Wyatt and Whipple 1950), and grinds itself down on the way: a grain is broken by any grain above X_c of its size, not only its own kind, at the local encounter speed (Wyatt 2005; Wyatt et al. 2007). What is left at each distance is the profile: mass on a dead world's ground each second, the encounter speed, space density, optical depth and each source's share.
- **The fact.** `resolved_system` gains `dust` (`{grain_radius_m, beta, sources, profile, why, refs}`) and each world `body.meteoroid_mass_flux` (kg m⁻² s⁻¹) and `body.meteoroid_speed` (m/s), focused by its own gravity, at its distance from the star (a moon at its planet's). Facts on record win.
- **Where the inputs come from.** A formation system: the clouds its formation left (F5 leftovers), each one's density and rock share from its condensed makeup. The catalogued Solar System (`.../sys:sol`): the measured reservoirs in `packs/base-small-bodies` `small_bodies.dust.sol` (main belt, Kuiper belt, scattered disc), their bodies' density from their rock share by the same rule (the sheet's formation rock and water, less the collisions block's porosity). The grains' density is a new sheet row, `interplanetary-dust` (2200 kg/m³, Carrillo-Sánchez et al. 2016; `scripts/dust_rows.py`). Any other catalogued system has no reservoirs on record, so no dust fact.
- **Blocks.** Eight Equations in `packs/base-physics/formulas/dust.json` (written by `scripts/build-dust-blocks.py`): radiation beta, drift surface density, collision boost, collision survival, disruption threshold, encounter speed, impact flux, comet feed. The march runs them through the physics in force (`sse_physics::block`, fetched once per march), so an edit to a formula reaches the answer; there is no Rust copy (block copies ruling, 29 Nov). Their numbers (radiation pressure efficiency, size index, Benz and Asphaug's fits in SI, the comet share) arrive on ports from `small_bodies.dust`, so nothing is typed twice. The two answers that need a search (a belt's grinding size, a grain's eccentricity as drag shrinks its orbit) stay Rust in `sse_small::dust`.

## Results (catalogued Solar System)

| | Worked out | Measured |
|---|---|---|
| Earth's infall | 36.5 t/day | 43 ± 14 t/day (Carrillo-Sánchez et al. 2016); 40 ± 20 thousand t/yr (Love and Brownlee 1993) |
| Comets' share at 1 AU | nearly all | 80 ± 17 per cent (Carrillo-Sánchez et al. 2016) |
| Entry speed at Earth | 21.6 km/s | most Jupiter-family grains below 15 km/s (Nesvorný et al. 2011) |
| Main belt grinding | 157 kg/s | |
| Comet feed | about 3e5 kg/s before the march | 1e4 to 1e5 kg/s supply (Nesvorný et al. 2011); high, see caveats |
| Unfocused flux at Saturn | about 1.5e-17 kg m⁻² s⁻¹ (scratch run) | 6.9e-17 to 2.7e-16 (Kempf et al. 2023); reported, not gated |

## Checks

- `sse-small` `dust_tests`: Earth within a factor of three of 43 t/day (absolute floor 1 t/day), entry speed between escape speed and 25 km/s, comets give most of it; no flinging planet, no comets, said in `why`; a brighter star pushes grains harder in proportion; no dust numbers, no fact. Seen red: with the collision boost off Earth gets 1484 t/day; with no comet kinds the comet-share assertion fails.
- `sse-kernel` `dust_tests`: the Solar System read as the app reads it carries `dust`, Earth's infall is in range, the Moon gets less than Earth (weaker focusing), and a typed infall wins. Seen red with the Solar System's address check removed.
- `sse-small` `the_blocks_say_what_their_sources_say`, through the shipped blocks: β = 0.0023 for a 100 µm rock grain (Burns et al. 1979 eq. 19), basalt weakest at a few hundred J/kg for a body a few hundred metres across; a slow grain is broken only by its own kind. Each block's worked examples run when the pack loads.

## Caveats (recorded, not fixed)

- Earth sits near the collision-limited ceiling: the inner stream grinds itself down whatever feeds it, so Earth's number is only weakly sensitive to how much the sources make. The check is honest but not sharp.
- The comet feed (about 3e5 kg/s) is above Nesvorný et al.'s 1e4 to 1e5 kg/s, and comets give nearly all of Earth's dust against a measured 80 per cent: the scattered disc's bodies take the sheet's rock-and-ice density (1350 kg/m³), and giants do not yet fling drifting dust out (F-TX3-no-ejection). The collision ceiling hides it at Earth.
- Entry speed is high (21.6 against under 15 km/s): Öpik's average with the grain's orbit the size of the circle it crosses, at one grain size.
- Fudge rows F-TX3-one-grain, F-TX3-no-ejection (giants neither trap nor fling drifting dust), F-TX3-scattered-decay, F-TX3-release, F-TX3-no-oort, F-TX3-sol-only, F-TX3-refractory (`docs/fudges/0720-small-bodies-track-sb/`).
- Possible fault found on the way (not this package's): `fields.rs` picks the Solar System's measured fields by `spec.name == "sol"`, but a catalogued system's spec is named by its address (`u:.../sys:sol`), so that branch may never fire. Told to the coordinator.

## Golden

Re-blessed on purpose: the base-physics pack gains eight blocks and the sheet one mixture row, so their pack files and eight reach lines (`tests/golden/reach/G/sse.dust.*`) are new. The core contract golden (`tests/golden/contract.jsonl`) did not move: its one `resolved_system` case is not the Solar System and has no dust-making formation leftovers on record. `packages/contracts/src/generated/Response.ts` gains the optional `dust`.

## Next

Consumers (TX1 rock shrinking and TX4 thin air are not this package's): SW1's micrometeorite share and IG1's dark lag infall can read `body.meteoroid_mass_flux` instead of one number everywhere. Giants' ejection of drifting dust (Moro-Martín and Malhotra 2003) would close the largest fudge.
