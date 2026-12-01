# TV1, TV3, TV5: ships on the chart, flying on the campaign clock

Thread "Show ships flying on the chart", 29 Nov 2026. Scope: step 1 of `design/SSE4-ship-flight-design.md` (question 8, accepted 29 Nov). Track status: `status/ship-flight.md`.

## What changed
- **TV1, a place on every piece** (`crates/sse-nav/src/flightplan.rs`, `flightlog.rs`). Three new solved course kinds keep the numbers that give the ship's place at any second, written once when the plan is made: `coast` (orbit elements round the star, Lambert in the departure world's plane, a Hohmann ellipse within 3° of a half turn, end gaps closed by a straight offset so both ends meet to 1 m), `torch` (a straight line, accelerating to halfway then braking, with turnover), `spiral` (Edelbaum's constant-thrust spiral, sweep rounded to land on the far world). Between stars gains `progress`. A planned leg is solved into a parking-orbit wait (`nav.parking_radii`, 1.1 radii in base-nav) and the flight. Logs written before this are solved on reading, held in memory, never written back. Old Lambert arcs still read as before (to 1 km), so no golden moves.
- **New ops** (`sse-kernel`): `solve_flight` (a planned leg into its pieces, with notes for legs that cannot be drawn), `flight_track` (a ship's track for drawing: the current voyage and the one before, ink behind the date, pencil ahead, "not recorded" dashed joins for stretches the log names but gives no path, marks at burns, turnovers, flybys and stops, ticks at even time steps; leaving a parking orbit is marked as a burn where the ship was; an orbit round the star counts as a cruise and is drawn), `ships_at` (every ship in a system at a date: the campaign's own, each placed by one closed-form read; a pack's craft at a world gathered as a count), `hold_flights` (a pack's flight logs held beside the record, in memory, never hashed, optionally for one system only). Declared under a new `flight.plan` process in `packs/base-time`.
- **TV3, what players see**: `ships_at` for a players' audience lists only ships their scene shows, plus published (pack) history.
- **TV5, drawing** (`packages/views/system-chart/src/ShipsLayer.svelte`, `System3D.svelte`, `packages/shell/src/chart/ships-feed.svelte.ts`). Chart 2D draws each ship as an arrowhead pointing the way it goes, its track in ink and pencil, ticks, and marks named on hover; clicking selects it. Chart 3D draws the same in all three paths (True, plain GPU, canvas) with pins. The shell asks `ships_at` one date at a time (only the latest waits) and each track once per voyage. With the spaceflight history pack in the stack and the Solar System shown, the logs flying within 60 days of the date are fetched from the pack's `logs/index.json` in rounds of 48 and held. Voyages now writes solved pieces when a party flies.

## Evidence
- `flightplan_tests.rs` (9): a planned coast meets both worlds to 1 m; a half turn stays in the plane; a torch flight is halfway at mid-time, near still at its ends, with a turnover mark; a spiral widens steadily and meets Mars; recorded arcs keep their places to 1 km; reads are the same forwards, backwards and jumped; star progress; track pens and the dashed join; lenient world names.
- `sol_today_logs.rs`: at least 90 % of the pack's Lambert arcs solve; Voyager 2 passes within 1,000 km of each giant at each flyby; its track is four ink runs with four flyby marks.
- `flying_tests.rs` (5, through the API): solve, write, place mid-flight (matches `flight_log` `where_at`); a legacy leg is solved on reading; reading ships forwards and back leaves the record hash equal to a kernel that never looked; the pack's held logs place Voyager 2 between Saturn and Uranus in 1985; players see public history and none of the GM's ships.
- `packages/ui-contract/test/ships.test.ts` (6): splitting at the date, which tracks to ask for, which logs to read.
- Red check: with the coast end offsets zeroed, 3 flightplan tests fail.
- Honest limit: the "reading never moves the record" gate checks the record hash only; the full seen-or-unseen check (two runs, one never watched, compared at every mark) is TV8's.

## Goldens and gates
`tests/golden/contract.jsonl` unchanged: the core cases hold orbit pieces only, which read as before. `tests/golden/time.json` re-blessed on purpose: only its manifest hash moves, because `packs/base-time` gains the `flight.plan` process (the run digest and every event are unchanged). New area `tests/contract/areas/flying.json` (golden `tests/golden/areas/flying.jsonl`), area-only: solve, write, place and track a ship on the NAV fixture, the held-logs round trip, and the same on an authored system. The reach gate: `solve_flight`, `ships_at` and `flight_track` follow the nudged physics through the parking rule (a parked ship's place, the departure burn mark); `hold_flights` reads no physics and has a `quiet` line in `ER-reach-ledger.txt`, as CM1's record ops did. Honest note: positions otherwise share `sse-nav`'s own constant G, the side door `flight_log` is already listed `still` for.

## Fudge rows
F-TV1-two-body (accepted question 5), F-TV1-end-gaps, F-TV1-torch-straight, F-TV1-spiral-sweep, F-TV1-moons-at-planet.

## Left for later
TV2 real ends (launch, capture and landing at the ends of a leg), TV6 the Flight HUD, the flight film (mock-up first), the history pack's 79 placeholder stretches (RS3b) which draw as dashed joins.

## Follow-up (after PR 768)
- A ship chosen on the chart opens its card (`BodyCard.svelte`): what `ships_at` says of it in words, its distance from the star and speed said by the units engine, the share of the way flown, and whose log it is.
- Words name worlds by name, not address (`Ephemeris::name_of`): "in orbit around Sol", "on its way to Uranus". Only the `flying` area golden moves.
- `tests/ui/ships.e2e.mjs` runs in CI (its own line, coordinator 29 Nov) and in `npm run ui:e2e`.
