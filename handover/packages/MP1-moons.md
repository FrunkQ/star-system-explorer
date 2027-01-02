# MP1, MP2: every moon in its right place

Alex, 1 Jan 2027: "Ensure we build physics chains that are editable for when these features appear, have their characteristics."

## MP1 The plane a moon goes round in
- Before: a moon's inclination was read against the system's plane, so Uranus's moons went round flat while Uranus lay on its side.
- Blocks `sse.plane.bulge` (J2 from spin and flattening) and `sse.plane.moon_tilt` (the Laplace plane: the planet's bulge and inner moons pull one way, the star the other), flow `sse.base.moon-plane`, starts at `world.resolved`, publishes `plane.tilt`. Written by `scripts/build-plane-blocks.py`.
- `crates/sse-kernel/src/orbits/planes.rs` puts every orbit round something that has one on that plane, outermost first, so a moon's moon follows its moon. A body round a star still reads the system's plane.
- Typed elements, `rehost`, the convention converter and the shade (closes SH1b) all use the same pole.
- `orbit.inclination` and the node now mean "to the plane its orbit keeps to". Sol's sheet prints inclinations to the equator, the same plane for all but Iapetus, whose 8.4 degrees is from the fitted orbit.
- J2 on record for all eight planets (NSSDCA).

## MP2 Real places by date
- `packs/base-sol/motion/moons.json`: a turning, swaying ellipse for each of 31 moons, fitted to JPL's satellite ephemerides by `scripts/build-sol-moons.py`. Read by `sse_time::moons`.
- Inside the span the place is labelled measured. Past it the same orbit runs on, labelled plausible.

| Moons | Span | Farthest from Horizons |
|---|---|---|
| Phobos | 1950 to 2050 | under 0.25 degrees |
| Deimos, Jupiter's four, Uranus's five, Triton | 1900 to 2100 | under 0.25 |
| Saturn's main moons | 1950 to 2050 | under 0.25 |
| Atlas, Prometheus, Pandora, Janus, Epimetheus | 1950 to 2050 | under 5 (they jostle each other) |
| Pan, Daphnis | 1990 to 2015 | Pan under 0.25, Daphnis under 5 |
| Pluto's five | 1965 to 2050 | under 0.25, Kerberos under 0.5 |

Gate: `orbits/planes_tests.rs`, against Horizons' own places in `tests/fixtures/sol/moons-horizons.json`.

## Which way they face
A tidally locked moon keeps its face to its measured orbit. Reading it off the published (IAU) turning instead was tried and dropped: that is a straight line, 0.4 degrees off Io's orbit in every year and 17 degrees off Phobos's by 2090. So `faces_tests.rs` is unchanged, Io's 0.6 degrees included (fudge MP-face-middle).

## What moved
- `tests/golden/areas/place-chain.jsonl`: Earth by about 20 km, from the plane its Moon keeps to (epoch file added). `contract.jsonl` did not move.
- Two For All Mankind flights, re-aimed at Titan's real place.

## The views
`packages/ui-contract/src/orbit-way.ts` is the one rule for which way a body is from what it goes round. The 3D charts, the window from a moon and the ruler use it; the camera's centre can stand off the plane.

Fudges: `docs/fudges/0825-moon-planes-mp.md`.

## MP3 A moon's seasons
The climate took a flat 20 degrees for a moon with no tilt on record, and read our Moon's 6.7 degrees (to its own orbit) as if it were to the Sun. `orbits::seasons` now gives every moon its tilt to its planet's orbit, from its published pole where it has one and else from its orbit: the Moon 1.5, Jupiter's four about 3, Titan and Enceladus 26.7, Uranus's five about 98, Charon about 120. It works in every system, with the plane block's answer inside it. Pluto's four small moons carry their own days and tilts from New Horizons. Gate: `a_moons_seasons_are_its_planets`. Fudge MP-upright.
The story finder's Sol list gains Pluto's small moons from these facts: Nix turns backwards (131), Styx, Kerberos and Hydra lie on their sides (83, 96, 118). `story.test.ts` lists them and picks Venus by name.
