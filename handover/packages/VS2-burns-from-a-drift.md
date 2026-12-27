# VS2: stop, turn and accelerate away

Status: built 27 Dec 2026, thread "Plan voyages between placed systems", from Alex's "ithought we could abandon journey and maintain delta-v and drift" and the closing shot of the Hail Mary film ("stop, turn and accelerate away"). Follows VS1, which left steady burns from a drift unsolved.

## What changed

**Seven blocks** (`packs/base-physics/formulas/flight.json`), all editable: `sse.flight.two_burns` (the two steady pushes that take a moving ship to a moving place by a date), `under_push`, `burn_and_brake`, `near_light_push` (speed, way and the crew's clock under a steady push, near light's speed), `turnover_speed`, `fuelled_turnover` and `push_fuel`.

**Inside a system.** A torch course may leave a drift: a first burn against the drift and towards the world, a coast if the push allows one, and a burn that meets the world at its speed. `burns.rs` finds the soonest arrival for the ship's push, or the push a date needs. The solved course is a new kind, `two_burns`. The computer names each burn for what it does.

**Between the stars.** `plan_voyage` takes a `drift`. A ship already on the line to its star carries on from the speed it has; any other stops, turns and goes. The leg keeps what it left (`leaves`), so its place, speed and burns on any date are worked out from the leg alone. Both clocks run through the stop.

**Fuel burned stays burned.** `change_flight` takes the ship, and a cancel keeps the propellant its burns have used so far, by the rocket law. The reply says what is left. Without a ship it gives all of it back, as before.

**On the screens.** Hard burn flies from a drift in Voyages. Between stars charts from the drift, draws the bend where the ship turns, and flies it.

## Checks
- `burns_tests.rs`, `star_burns_tests.rs`: burns that meet a moving place, the soonest arrival, carrying on and stopping, both clocks.
- `flying_tests.rs`: `a_broken_off_burn_keeps_what_it_used_and_a_new_one_leaves_from_the_drift` and `a_ship_adrift_between_the_stars_plans_its_way_back`.
- `flight.e2e.mjs`: a hard burn flown from a drift inside a system, and a course charted and flown from a drift between the stars.
- Golden: six new cases in `areas/flying.jsonl`.

## Left honest
- The star's pull is left out during the burns (F-VS2-two-burns), and a drift nearly on its line is flown along it (F-VS2-on-its-line).
- A slow spiral from a drift is refused: it starts from a circle round the star.
- A star drive or a jump from a drift between the stars always stops first: the finder does not yet go in at the speed the ship has.
- The stars' own motion is not followed.

## Next
A pack's own stars as ends at their measured distances.
