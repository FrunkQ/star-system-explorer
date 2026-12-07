# FL1: one flight door, one now

Status: built 7 Dec 2026, thread "Make flights one planner and one clock" (architecture review row 16, Alex's "Yes to these" 6 Dec 23:32). Branch `claude/project-thread-jlz4ln`.

The review found four route planners, three ways to commit a flight and three values of "now" for the flight screens, and the known symptom "Route can't keep a voyage". The kernel already had one planner core (`plan_voyage` calls `sse_nav::plan` per leg; `plan_route` is the same solver), so the duplicates were in the screens.

## What changed

**One way to commit (kernel).** `commit_flight` is the only way a flight goes on the clock, in a system or between the stars:
- A leg is either a planned course inside a system (solved with the ship's push) or a between-stars leg (jump or real flight, kept as it was planned). With no system (`flight_nav_or_none`), only between-stars legs are accepted; a course is refused in words.
- Per leg it writes a depart stop, the pieces and an arrive stop, and keeps each tank's level (`leg.tanks`, kept kind to tonnes) as a dated kept value at the arrival, caused by that arrive stop. So fuel comes off when the clock passes the arrival, never at the press, and every machine that replays the commit gets the same record (players run `commit_flight` from the log; nothing in the screens writes fuel any more).
- The reply carries `legs: [{from, to, from_s, leave_s, to_s, course, tanks}]`; the screens build their flight from it (`flightOf`).
- `change_flight` (cancel, put back, move) and a replacing commit take back fuel never burned: the kept sets caused by the withdrawn plan are found by their causes, and at each such date the level is set back to what the record holds without them. The record has no withdrawal for kept values, so this is a dated correction with reason "… : not burned".
- `flight_now` says "arrived" at the last arrive stop after the last piece (a between-stars flight has no parked orbit after it).

**One way to commit (screens).** `flyParty` (ui-contract `flight.ts`) is the one door every screen uses: Voyages in a system (an itinerary or a computer course), Voyages between stars, and the GM's moves. `voyageLegs` turns a plan into legs; `legOfCourse` turns one computer course into a leg. Gone: the TS log writers (`voyageLogEntries`, `writeLog`), the TS fuel writers (`voyageFuelWrites`, `fuelDue`), the TS cancel (`cancelWrites`, `cancelWords`), and the follower's fuel writes. `FlightFollower` only reads `flight_now` and moves `party.at`.

**One now.** `flightClock(ws)` (and `campaignSecond(ws)` for record reads) in `flight.ts` is the only "now" the flight screens read. When the time pipeline (PR 1027) merges, only these two bodies change (it agreed this).

**Route folded into Voyages.** Route was a fourth planner screen over the same `plan_route`. Its unique parts (the big chart in the star's frame, burns, dated hazards, figure strip, aerobraking, why) are now a course's "In full" in the flight computer (`CourseDetail.svelte`), where the course can also be flown. `packages/views/route` and `route.gm.json` are deleted; the world-scale rail entry is "Voyage to here" on Voyages (a world picked with the party's ship in the system is the destination); the "Plan a trip" start line and walk open Voyages; Explore's Route section is gone (Explore's screen offered only galaxy, cluster and foam already). `tests/ui/route.e2e.mjs` keeps its name and CI line and now checks a course in full on Voyages.

**Ships park on arrival in the app.** The parking rule (`parking_radii`) was read from the top pack's nav block alone, while the planner reads the nav settings through `nav::nav_settings()`, which falls back to the built-in base-nav. The app's stack carries no base-nav, so every solved leg ended on its coast with no parking orbit and no capture burn (the Flight HUD showed nothing ahead; main hid it by writing an assumed 300 km orbit from the screen). `parking_radii` now goes through the one reader. Seen: the flight browser test's HUD check fails without it.

**Between the stars on the clock.** A voyage between the stars used to move the party to the star at the press and draw the fuel at once. It is now a flight like any other: under way until the campaign's clock reaches its arrival (Voyages says so, with "Skip to arrival"), then the ship is at the star and the tanks show what the jump left. `flight_now` reads the arrival second itself as arrived (a leg between the stars keeps no orbit after it).

**One wording for spans.** `span.ts` (`spanWords`, `daySpanWords`, `whenWords`) replaces seven formatters (`courseSpan`, `leavesWords`, `daysWords`, `delayWords`, `fromNowWords`, `voyageSpan`, the flight's own), which said 800 days as "2.2 years" on one screen and "800 days" on the next.

## Checks
- Kernel (`flying_tests.rs`, block "FL1: one way to commit"): a committed flight keeps each arrival's fuel on the clock; cancel, put back and a replacing plan take back the fuel never burned; a flight between the stars commits through the same door, is between stars mid-way, arrives, and a course with no system is refused. Seen red with the kept writes off and with the take-back off.
- ui-contract: `flight.test.ts` (legs, the reply, where the ship is, one now), `span.test.ts`; `party.test.ts` ports the log and fuel tests to `commit_flight` (a player cannot commit).
- Browser (all run locally): `route.e2e.mjs` (course in full), flight (cancel now says the kernel's words, "… round the star (High risk)"), party (the jump is skipped to its arrival before the players see the star), computer, voyage, run-through, start, and the "Plan a trip" walk on desktop and phone (its steps: open Voyages, pick a ship, choose what to keep smallest).

Golden changes (on purpose): the flying area golden only (`tests/golden/areas/flying.jsonl`), because `commit_flight` now answers `legs` and `kept`. The core `contract.jsonl` does not move.

## Left honest
- The CM5 burn-event tank draws (`budgets.rs` `check_burn`/`take_burn`) are a second fuel path. They need set levels in date order and cannot express a refuel, so they were not merged into the arrival levels here. Owner: whoever next touches ship fuel.
- Belt legs are never solved into pieces (the time pipeline thread noticed); a belt goal still plans in the itinerary finder only.
- Dates: on main the flight ops' axis is universe seconds; PR 1027 moves the door to seconds from the present. `commit_flight`'s `legs[].from_s/leave_s/to_s` are dates and must be converted by its door (key `legs` is not in its DATED_PARTS); told that thread.
