# BX5: the flow between two stars at a date

Track BX (binaries). The flow that BX8 will draw: for any pair at any age, the
stream from the inner Lagrange point, where it would settle into a ring, the
disc (or the fed star's surface) it strikes, and the hot spot there.

## Kernel blocks

- `sse.orbit.circularisation_radius` (`formulas/orbit.json`): R_circ = a (1 + q)(b₁/a)⁴ (Frank, King and Raine 2002, eq. 4.20), q the donor's mass over the fed star's, b₁ the distance from the fed star to L1. Exact under its assumption that the gas keeps the spin it had at L1.
- `sse.feed.hot_spot` (`formulas/feed.json`): L = ½ Ṁ Δv², the stream's kinetic energy against what it strikes (Frank, King and Raine section 5.8; Smak 1970).
- Rust mirrors in `sse_atoms::binary` (`circularisation_radius`, `hot_spot`), held to their blocks by tests.

## The stream (`crates/sse-time/src/flow.rs`)

- L1 is found exactly, by bisection of the force along the line of centres. Checked against Plavec and Kratochvil's fit (b₁/a = 0.500 − 0.227 log q) to 3 percent for q from 0.1 to 3.
- The stream is Lubow and Shu's lowest-order path: gas released at rest a hair inside L1, stepped in the frame turning with the orbit (fourth-order Runge-Kutta, the step shrinking near the fed star). Its closest approach matches Lubow and Shu's fit (0.0488 q^−0.464) to 3 percent for q from 0.1 to 1. That test went red with the Coriolis term halved.
- It ends at the disc's rim ("disc"), at the fed star's surface ("star", when the ring would lie inside the star, as in short-period Algols), or swings on to form a ring ("ring").
- The path comes back as 48 points evenly spaced along it, in au, in a frame with the fed star at the origin, the donor along +x and the orbit turning towards +y.

## The op `pair_flow`

`{node, age_myr, z?, seed?}` ages the line to the date and reads its last row at or before it. For each pair in the tree it returns the lobe fills, the separation, the period and L1's distance from `a`. Where one star is passing gas it also returns the stream:

- `points_au`, `closest_au`, `circularisation_au`, `ends` and the `mass_ratio`;
- the disc from the feed (XO2, `sse_light::feed::describe` with a companion source): its inner edge and what sets it, its outer edge (Paczyński), its hottest and rim temperatures (Shakura and Sunyaev), its light, flows and Eddington share;
- the hot spot: where, how fast and how bright;
- the fed star's accretion (BX4).

The response type is `pair_flowed`, with `flows: {age_myr, flows, blocks, stand_ins, references}`. Its pace is declared in `packs/base-time` as process `pair.flow`, driven by `orbit.kepler`, because the pattern is steady in the turning frame.

## What it gives

- A 3 + 1.5 solar mass pair at 0.08 au (an Algol): at first contact (q about 1.7 to 1.1) the ring is at about the fed star's radius, so the stream sometimes strikes the star directly. Once the ratio reverses, a disc forms. At 382 Myr the stream strikes a disc of rim 0.14 au at 85 km/s, with a hot spot of 1.8e26 W.
- A white dwarf fed by a 2.2 solar mass subgiant (893.6 Myr): the disc runs from the white dwarf's surface to 0.0064 au, its hottest ring is at 133,000 K, and the stream strikes the rim at 290 km/s.

## Checks

- `flow_tests.rs` (sse-time): L1 against the fit; the closest approach against Lubow and Shu (absolute); a big star stops the stream at its surface and a disc at its rim.
- `pair_flow_tests.rs` (sse-kernel): an Algol streams from the L1 the line puts between its stars (the two distances add up to the separation), ends at the rim, and glows with ½ Ṁ v². A white dwarf is fed through a disc whose inner edge is its surface. A negative age is refused.
- Area `pairs` gains two `pair_flow` lines; no old line moved. `time.json` moves only in its manifest digest (the new declaration). The core golden did not move. There are two new reach files.

## Stand-ins (fudge row `sse-time-flow-rs-the-stream-bx5.md`)

- The orbit is taken as circular.
- The stream has no width and is released at rest.
- The disc sits at its tidal edge.
- A struck star is taken as not spinning.
- The hot spot is given all of the stream's kinetic energy.
- A white dwarf's disc takes its thin, hot and thick shares from the feed's Eddington-share scale, which was made for black holes. At 2e-7 solar masses a year it comes out 37 percent thin and 63 percent hot. BX8 should not draw a white dwarf's inner disc as a hot flow until that has its own physics (dwarf-nova states).

## Not done

- The stream's width and temperature, and the hot spot's temperature (which need its size).
- Eccentric orbits.
- Pictures (BX8).
