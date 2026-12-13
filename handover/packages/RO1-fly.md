# RO1: standing orders, the `fly` command and tardiness

Thread "Build an Expanse fan pack", 9 Dec 2026. Design: `design/SSE4-ships-by-role-design.md` sections 4.1 to 4.3, 4.13 (accepted by Alex 9 Dec, questions 1 to 9).

## What changed
- **Standing orders are kept values** (base-manifest kinds, one kind per field, no object shape): `orders.ship_role` (text), `orders.stops` (list), `orders.repeat` (loop/once), `orders.horizon` (1 to 8 legs planned ahead), `orders.drive` (fastest/balanced/thrifty), `orders.max_leg_days`, `orders.avoid` (list), `orders.home` (ref), `orders.stops_made` (counter). `ship.owner` is a kept ref to the actor who owns the ship.
- **`ship.discipline` moved from Traveller to base-manifest** (number 0 to 1). Its writers are `gm` and `template.*`. Kept-value writers may now name a family with `.*`, which matches only at a dot (`sse_record::writer_matches`), so `template.*` covers `template.traveller` and not `templatex`. Traveller now `requires` base-manifest; stacks that load Traveller carry it (test stacks updated).
- **Op `fly`** `{construct, ship, from, stops: [{to, aim, hold_days?}], drive?, max_leg_days?, depart_s, accel_g?, writer?, at_s, fixture|nav|system}`: in one step it asks `can_fly` for the whole itinerary, then `plan_route` leg by leg (the recommended candidate for the drive: fastest, balanced, or save-fuel for thrifty) from the moment the ship leaves the previous stop, and commits the legs through `commit_flight`, the one flight door. A no flies nothing and answers `cannot_fly` with what would make it pass. A leg longer than `max_leg_days` is refused. Answer `flown {flight, verdict, holds, slack, slack_from, record_hash}`. GM only in RO1 (`gm` on the op): finding a player's ship from their construct is the seam RO2 opens with the permission thread.
- **Tardiness** (SSE3's owner-based slack): slack = 1 − discipline, read from the ship, then its owner, then 0.5. Each hold is stretched by `hold × slack × u`, u a keyed draw (`orders.slack.v1`, address = construct, index = stop), at most `MAX_SLACK` = 1 (double). Only stopped time stretches; a fly-past has no hold. The same campaign replays the same lateness.
- `fly` is declared in base-time's `flight.plan` ops (the time ledger).

## Evidence
`fly_tests.rs`: the gate (one call equals can_fly + plan_route + commit_flight, each leg leaving when the last hold ends; seen red with legs leaving at the arrival instead); slack stretches only holds, never a fly-past, and replays exactly; discipline comes from the ship, then its owner (`add_actor` + `ship.owner`); a no commits nothing and says why. `sse-record` test: a family writer matches only its own family.

## Goldens
Core unchanged. Area `flying`: one `fly` case. `time.json`: only the manifest hash moved (base-time lists `fly`). `traveller-codes.json`: only Traveller's pack hash moved (discipline left its record, `requires` added); no code changed.

## Left for later
- RO2: waking ships when the campaign's now moves (`program.wake_s`), the route program in base-ship-roles, the construct-to-ship resolver, the three-ways check, the bench row.
- A stop's aim is passed to `can_fly` and `plan_route`; the hold itself is a wait on the leg, there is no separate "hold" piece.
- Stop fields `pick`, `do`, `what`, `amount_t` are refused "not built yet (RO4)".
