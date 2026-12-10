# RO2: ships that wake on the campaign clock, and the route program

Thread "Build an Expanse fan pack", 9 Dec 2026. Design: `design/SSE4-ships-by-role-design.md` sections 4.4 and 4.5. Builds on RO1 (`packages/RO1-fly.md`), in the same PR.

## What changed
- **Wakes.** A running program keeps one value, its wake: a `programs.wake` record event `{program, wake_s}` (null sleeps), folded into `programs` as `running[].wake_s`. A program that has a state acting `fly` runs on the clock and is due at once when attached; any other program is stepped by `programs_step` as before.
- **Moving the campaign's now runs what is due** (one fold of the record per move: a queue of due programs by wake and address; a tick changes only its own program). `set_campaign_now` forwards (or the first now) takes every program with a wake at or before the new now, earliest first, ties by address, and ticks each at its own wake second; a tick that wakes again inside the span is taken in turn. Back in time runs nothing. At most the stack's `tick_budget` (default 4096) ticks per move; `left` says what is still due, and another move to the same now carries on. The answer gains `ran` (each tick's line with `at_s`), `left` and `record_hash`, all absent when nothing ran, so a clock move with no programs answers as before.
- **The `fly` act.** A program state's act may be `fly`: the kernel flies the object's standing orders itself (no intent is sent): the next `orders.horizon` of `orders.stops` from where the last one left it (a loop starts at its last stop; `once` starts at `orders.home`), leaving at the wake second, written by `program.<id>`; `orders.stops_made` counts them; the program wakes when the last stop it planned has been held. Orders that cannot be flown are refused in the tick's line and the program sleeps (wake null) until the GM changes them. Orders done (`once`, all made) sleep. A `fixture` in the act's payload flies on a toy fixture; otherwise the ship's own system (the nearest `sys:` above it).
- **The ship from its construct.** `fly` without `ship` reads the construct: `construct.design` `{design}` is summed as `ship_sums` sums it (its `record`), else `construct.nav_ship` names a nav ship template.
- **`fly` judges the legs it commits.** `can_fly` gains `direct` (each stop one leg straight there, no refuelling stops between: the in-system finder searches only the two ends) and `window_days` (a stop waits no longer than this for its window). `fly` asks with `direct` and its `max_leg_days`, and plans each leg with `plan_route` over the same window. Before, `can_fly` searched every refuelling route though `fly` then flew straight; the judgement now matches what is flown, and a two-stop tick fell from about 390 ms to about 106 ms (unoptimised test build, toy Sol).
- **`fly` takes `depart_s` in whole seconds** (a date, as `Instant`), passed to the planner through `Instant::since`.
- **Sensing is scoped:** a program with no state that picks builds no scene, and a state with no way out reads no subject to weigh transitions.
- **The limit is 256** (`programs.limit`, a pack number already; sleeping programs cost nothing). New pack number `programs.tick_budget`.
- **Pack `sse.base-ship-roles`** (requires base-manifest): program `route`, one state that flies the next of my stops. Not on the base stack; shipped with the app's samples for a GM or a world pack to add. Its intents check skips `fly` (the kernel's own act).
- Writers: `orders.stops_made` and `fuel.propellant_t` take `program.*`.
- `fly` added to `perf-chunks.json`'s record chunk.

## Evidence
`wake_tests.rs`: a route flies two stops when the clock first moves, sleeps a second later, flies round its loop for a year in time order, and does nothing when the clock goes back; the three ways (a day at a time with every ship read between, a fortnight at a time unread, one jump) give the same record head, seen red with each tick run at the move's now instead of its own wake second; the ship comes from the construct, and orders that cannot be flown are refused with the reason and sleep. `fly_tests.rs`' two record comparisons read the record head itself (they compared two errors before, so they could not fail).

## Bench row
Release build, this cloud machine, toy Sol, torch patrols on two-stop loops (`fastest`, 30-day leg limit, horizon 2), one move of the clock over a year (`wake_tests::bench_a_fleet_for_a_year`, ignored; run by hand):

| Ships | Ticks in the year | Time | Per tick |
|---|---|---|---|
| 10 | 209 | 21.6 s | 103 ms |
| 100 | 2,139 | 274 s | 128 ms |
| 200 | not run to the end (about twice the 100 row: the cost is per tick) | | |

A tick is one direct `can_fly` and one `plan_route` per stop, then `commit_flight`. Play a few days at a time is quick (a week with 100 ships is about 40 ticks, about 5 s); a year in one jump with 100 ships is minutes, which the tick budget and `left` cut into pieces. The cost is the planner's whole candidate search for every leg; a route that has flown a loop could reuse its own courses shifted in time, or a torch leg could be solved alone. That is speed work for RO6 or the slow-work thread, not done here.

## Goldens
Core and areas unchanged by RO2 (a clock move with nothing due answers as before).

## Found
- Program ids may not carry a dot, so a non-`sse` pack cannot name its programs under its maker segment as the pack contract asks of other entries. Left for the settings door thread.

## Left for later
- The seat check for a player's `fly` (the op stays `gm`; told the permission thread). Shared sensing for programs with the same audience, and the dialog's progress when a move passes the budget, come with the first ship role that picks (RO4).
- The design's overlap (waking with one committed stop left) is simplified to waking when the last planned stop has been held; the chart shows one to `horizon` stops ahead of the ship except at the wake second itself.
- A bench scenario on `/harness/` (PF2) when the shell drives fleets; the row above is the kernel alone.
