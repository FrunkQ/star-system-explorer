# NAV one ephemeris: flights fly by the worlds the chart draws

Thread "Build postcards that carry routes and flights" (14 Dec 2026), found while building TL3 (the ride): the chart
drew Voyager 2 about 100° from Jupiter at its fly-by.

## Cause

The chart places bodies with `orbits::orbits_at`, which honours a body's motion model (RW17: the real Sol's planets
follow VSOP87A) and a dated phase at its own epoch (`orbit.epoch_from_present`). NAV (`nav::from_system` through
`adopt::spec_from_facts`) read the raw facts: a planet on a motion model has no elements written, so NAV put it at mean
longitude 0 at J2000, and a dated phase was taken as if at the system's present. Every Lambert leg in a flight log was
solved against those wrong planets, so a craft "arrived" where no planet was. The chart's projection was right.

## Fix (kernel and sse-nav; no special case)

- `nav::one_ephemeris` (sse-kernel `nav.rs`): NAV's elements for each planet are the osculating elements of where
  `orbits_at` puts it at NAV's reference time and how it moves there (a central difference over 60 s). A plain orbit is
  then exactly the chart's two-body orbit.
- A body on a motion model also carries it (`NavBody.motion`, `{ model, anchor_s }`), and `NavSystem::at_date` reads the
  same series at every date as the chart does: inside the span the series, outside it a two-body orbit from the span's
  edge (the chart's `Measured` hand-over). Elements alone are not enough: two-body drift from osculating elements over
  the decade of Voyager's flight left it 0.32 AU from Saturn.
- The built-in series list and its reader moved from the kernel (`scenario.rs` `MOTION_TABLES`, `motion::models`) to
  `sse_time::series::BUILT_IN` / `models()` / `model()`, so the chart and NAV read the one table; the kernel's `motion`
  functions call it. `orbits::anchor_of` is `pub(crate)` for NAV.

## Checks

- New `nav_ephemeris_tests::a_pack_flights_fly_by_lands_at_the_planet_the_chart_draws`: holds the History of spaceflight
  pack's Voyager 2 log in the real Sol and, at each fly-by second, compares `ships_at` with `orbits_at`. Asserts under
  0.005 AU. Measured: Jupiter 0.000001 AU, Saturn 0.000002, Uranus 0.0000002, Neptune 0.0011 (the leg ends at its aim
  point). Red on main (Jupiter 3.06 AU, Saturn 8.4, Uranus 11.9) and red with elements alone (Saturn 0.32 AU).
- `scripts/check.sh`: green apart from the goldens below.

## Goldens (on purpose)

- `tests/golden/contract.jsonl`: one line, the `route_planned` answer for a generated system (response 169): its worlds
  now start where the chart draws them (their seeded phase at the present), so the planned course and burns change.
- `tests/golden/areas/flying.jsonl`: five lines, flight answers in the generated `u:fly` system, for the same reason.

## The History of spaceflight pack

No change and no re-solve needed: every Lambert leg in the pack's 48 logs stores only its target and `arrive_s` (or is a
"planned" leg in words), and the kernel solves the legs when it holds a log, so they pick up the right planets by
themselves. Parking orbits are elements about their world and are unchanged. Nothing in the pack keeps a solved figure.
