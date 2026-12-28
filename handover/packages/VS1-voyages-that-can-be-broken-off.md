# VS1: a voyage can be broken off, and flown on from there

Status: built 27 Dec 2026, thread "Plan voyages between placed systems", from Alex's "ithought we could abandon journey and maintain delta-v and drift" and the gap the Hail Mary film found. All slower than light. Later parts are listed under Next.

## What changed

**A flight between the stars has a place.** A `flight` leg of a voyage says where its ends are (`from_pc`, `to_pc`, the star map's frame, the names FL2 gave a V3 journey's ends). `flight_now` then gives `at_pc` and the new `v_km_s` on every date: the share flown and the speed come from the one relativistic closed form the planner prices the leg with (`flightplan::star_progress`), laid along the line between the ends. A jump has neither: its rule gives it no place between its ends.

**Cancelling one leaves it drifting.** Before, a cancelled flight between the stars flew on and arrived. Now it gets FL2's `adrift` piece, at the place and the speed it had. This closes FL2's first "left honest" line, and Between stars drawing the ship closes the second.

**A course can leave a drift.** In a system, a leg's `from` may be `{r_m, v_m_s}`, the shape `plan_route` already took: where the craft is and how it moves at the leg's start. Any wait is spent on the drift, and the coast is laid in the plane of the star and both ends, as the planner's Lambert solver lays it. The flight has no place it leaves, so its `from` is empty.

**On the screens.** Voyages charts from the drift by itself after a cancel under way, and flies the coasting course picked. Between stars draws the ship where it is with its speed, and offers Cancel. Both screens cancel through one function (`cancelFlying`).

## Checks
- `flying_tests.rs`: `a_flight_between_the_stars_cancelled_part_way_drifts_at_the_speed_it_had` (half way at the middle and at peak speed; its speed is how fast its place moves; 1,000 days after the old arrival it is still going) and `a_course_flown_from_a_drift_leaves_the_drift_and_arrives`. A survey on main (783836d) saw both faults: the cancelled ship still between the stars with its old arrival, and a leg from a drift left unsolved ("the leg names no place it leaves").
- `voyage.rs`: a flight leg's ends lie as far apart as the leg is long.
- `flight.e2e.mjs`: a real cancel under way (the old walk cancelled on the leaving second, so it never drifted), a course flown from the drift, and an antimatter ship cancelled between the stars.
- Golden: `areas/flying.jsonl` gains five cases; core does not move.

## Left honest
- A steady burn (hard burn, spiral) from a drift is not worked out: the kernel says so and leaves the leg unsolved, and Voyages will not commit one. The flight computer still lists them.
- Between the stars no new course can be charted from a drift yet.
- A cancelled flight gives back all its fuel, the part burned before the cancel too (FL1's rule, unchanged).
- The stars' own motion is not followed: the ends are where the star map has them.

## Next
Burns from any drift (stop, turn, accelerate away) as blocks, with the fuel burned kept; a pack's own stars as ends at their measured distances; then faster than light, as Alex settled it on 27 Dec (the universe owns the rule).
