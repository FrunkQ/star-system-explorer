# TV20 (kernel side): `places_for`, the place picker's list

Thread "Build flight planning in the kernel", 1 Dec 2026. Scope: the op of TV20 in `design/SSE4-ship-flight-design.md` (section 8D, package table section 11). The picker screens are "Build the flight computer screens". Track status: `status/ship-flight.md`.

## What changed
- **`sse_nav::places::places_for`** (`crates/sse-nav/src/places.rs`): the places of one world for a ship from where it is, every kind listed whether reachable or not, each with its kind, name, target (the world, an orbit radius, an L-point, a construct's or site's id), default aim, figures and the verdict (`yes`, `cost` or `no`, words, the way out, and the crew's dose on the way where the trip is flown, so the op follows the physics stack's belts).
  - Orbits: low (the planner's own parking orbit, as TV2 arrives in), synchronous (from the world's day; "no synchronous orbit: Venus turns too slowly (it turns backwards)..." where it would lie beyond the world's hold, or below the lowest safe orbit; "not known" where the chart gives no day), high (half the Hill radius, where prograde orbits stay bound). The verdict is `can_fly` holding at the world, then the Hohmann climb about the world from the parking orbit against the Δv left.
  - L1 to L5 of the world and its star, with distances; L4 and L5 "do not hold" below the Routh mass ratio. L1 and L2 are priced as the climb to the edge of the world's hold, L3 to L5 as the trip to the world's orbit; holding and the step along the orbit are said as not priced yet.
  - Constructs and sites the asking seat knows of (handed in as `known` from the record by the screen): a construct is docked at, priced to its orbit radius; a site is landed at.
  - The ground (gravity in g; `can_fly` landing), or on a giant "no ground: ... dive into it instead" and a dive, priced as a pass for now.
  - A point in space beside the world, priced as reaching low orbit; the fuel for holding it is said as not priced yet.
  - Already at the world, the orbits are "already here", with the climb priced against the ship's own Δv.
- **Sidereal day on NAV bodies** (`day_s`, negative for a backwards turn): the Sol fixture's from the NASA planetary fact sheets; an adopted system's from the record's `body.rotation_period`.
- **Rules as data** in `packs/base-nav` (`computer.places`): `high_hill_share` 0.5 (Hamilton and Burns 1991), `l45_mass_ratio` 24.96 (Routh; Murray and Dermott 1999).
- **Kernel op `places_for`** `{ship, from, body, known?, cargo_t?, depart_s?, fixture|nav|system, at_s?}` -> `places_found`; declared in `packs/base-time` (`flight.plan`) and `perf-chunks.json`; `session.placesFor` in ui-contract. The kernel's source resolution for `can_fly` and `places_for` is one helper (`Kernel::with_nav_source`).

## Evidence
`places_tests.rs`: Mars has its orbits (areostationary radius within 200 km of 20,428 km), five L-points, 0.38 g ground and no dive; Venus has no synchronous orbit and says why; Jupiter has no ground but a dive, and a synchronous orbit near 160,000 km; known constructs and sites carry dock and land; at Mars already, orbits are "already here" and a dry ship cannot climb; a dry ship from Earth gets no on every Neptune place, with words. `flying_tests.rs` through the API: every kind present with words, a construct's aim is dock, an unknown world is an error.

## Goldens
Area `flying` gains three `places_for` cases; `tests/golden/time.json` only its manifest hash (re-blessed on purpose: `packs/base-time` lists the op). The Sol NAV fixture gains `day_s`; no other golden moves.

## Left for later
L-point holding and the step along the orbit, the point-in-space holding rate, and the dive's own course (deepest the hull stands, stay, climb out) are not priced yet and say so; a chosen orbit (height, tilt, shape) and any ground point by longitude and latitude are the screen's to set on the target; moons as places wait on NAV knowing moons.
