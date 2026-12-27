# VS2: stop, turn and accelerate away

Status: built 27 Dec 2026, thread "Plan voyages between placed systems", from Alex's "ithought we could abandon journey and maintain delta-v and drift" and the closing shot of the Hail Mary film ("stop, turn and accelerate away"). Follows VS1, which left steady burns from a drift unsolved.

## What changed

**Seven blocks** (`packs/base-physics/formulas/flight.json`), all editable: `sse.flight.two_burns` (the two steady pushes that take a moving ship to a moving place by a date), `under_push`, `burn_and_brake`, `near_light_push` (speed, way and the crew's clock under a steady push, near light's speed), `turnover_speed`, `fuelled_turnover` and `push_fuel`.

**Inside a system.** A torch course may leave a drift: a first burn against the drift and towards the world, a coast if the push allows one, and a burn that meets the world at its speed. `burns.rs` finds the soonest arrival for the ship's push, or the push a date needs. The solved course is a new kind, `two_burns`. The computer names each burn for what it does.

**From a world too.** Every torch flight is now this one course. Before, a torch leaving a world started at rest against the star, so the world slid away from the ship at tens of kilometres a second as it left (found by "Show ship engines burning in space"). It now starts with its world's speed and meets the next world at that world's speed. The old straight course (`torch`, `torch_shape`, `torch_profile`) is gone.

**Between the stars.** `plan_voyage` takes a `drift`. A ship already on the line to its star carries on from the speed it has; any other stops, turns and goes. The leg keeps what it left (`leaves`), so its place, speed and burns on any date are worked out from the leg alone. Both clocks run through the stop. A ship that carries on may brake with its reserve when it must, and the leg says how much.

**Fuel burned stays burned.** `change_flight` takes the ship, and a cancel keeps the propellant its burns have used so far, by the rocket law. The reply says what is left. Without a ship it gives all of it back, as before.

**On the screens.** Hard burn flies from a drift in Voyages. Between stars charts from the drift, draws the bend where the ship turns, and flies it.

## Checks
- `burns_tests.rs`, `star_burns_tests.rs`: burns that meet a moving place, the soonest arrival, carrying on and stopping, both clocks.
- `flying_tests.rs`: `a_broken_off_burn_keeps_what_it_used_and_a_new_one_leaves_from_the_drift` and `a_ship_adrift_between_the_stars_plans_its_way_back`.
- `flight.e2e.mjs`: a hard burn flown from a drift inside a system, and a course charted and flown from a drift between the stars.
- `flightplan_tests.rs`: `a_torch_flight_leaves_and_arrives_with_its_worlds`.
- Golden: six new cases in `areas/flying.jsonl`, and the torch flights already there move (the new start and end). Core does not move.
- Seen red: home not found for a ship some cells away, the reserve, and the world's speed at each end.

## Left honest
- The star's pull is left out during the burns (F-VS2-two-burns), and a drift nearly on its line is flown along it (F-VS2-on-its-line).
- The planner prices a torch from a world with its older sum (a straight run, then matching speeds); the flight itself is the two burns. They agree on the date and nearly on the speed spent. One sum for both moves a core golden, so it waits for a turn in that lane.
- The parking orbits' own speeds, and the climb out of each world's pull, are priced and not flown (F-TV2-torch-ends).
- A slow spiral from a drift is refused: it starts from a circle round the star.
- A star drive or a jump from a drift between the stars always stops first: the finder does not yet go in at the speed the ship has.
- The stars' own motion is not followed.

## Next
A pack's own stars as ends at their measured distances.

## Joined with the ship work (27 Dec 2026)

- `push.rs` reads two burns through `flightplan::burns_of` and `TwoBurns::push_at`, so the engine flame and the flight computer's stage follow them.
- A flight that burns the whole way turns over at its middle and is braking from that second. Before, the one second between the two burns read as a coast, and three tests asked at just that second. They now say what the flight does, and a flight with push to spare checks the coast.
- The words: the first burn is "under thrust", the second "braking". They had gone by the speed round the star, so a ship ten minutes out of Earth, leaving against Earth's own motion, was said to brake.
