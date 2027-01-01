# Fudges: the planes moons keep to (MP)

| # | Where | Instead of the physics | Why | Real physics to replace it | Status |
|---|---|---|---|---|---|
| MP-still-node | `crates/sse-kernel/src/orbits/planes.rs` | A moon with no measured motion keeps one tilted ellipse: its node does not turn round the pole of the plane it keeps to | The turning takes years to thousands of years and needs its own rate per moon; the plane itself is the worked one. The 31 Solar System moons with a measured orbit do turn | The node and closest-point rates from J2, the star and the other moons (Murray and Dermott 1999, chapter 6), as a block beside `sse.plane.moon_tilt` | Open |
| MP-moment | `crates/sse-kernel/src/orbits/planes.rs` `j2_of` | A solid world with no moment factor and no J2 on record bulges as a uniform ball (0.4) | It is what the tides' lock takes; a real core makes it about 0.33, so its bulge and its moons' Laplace radius come out a little large | The moment factor from the world's own layers | Open |
| MP-mean-moons | `packs/base-physics/formulas/plane.json` `sse.plane.moon_tilt` | Inner moons count as rings lying in the planet's equator | They do, to a degree or two, for every regular moon system | Each inner moon's own plane, solved together | Open |
