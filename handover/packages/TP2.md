# TP2: one time axis, one zero (track TP), with TP3c and TP11 part 2

Owner: thread "Finish the time pipeline" (Opus, 6 Dec 2026). Design: `handover/design/SSE4-time-scales-design.md` sections 4, 5 and 9, and Alex's ruling 12A.1 ("now is now"); status `handover/status/time-scales.md`. Built as one change because the axis, the screens' clock and the date a system is read at cannot move separately without mixing axes for a while (TP3b's "move by the span" was that bridge, and it is gone).

## What it makes work on screen

- Play's clock on the Solar System no longer reads "Year 1, day 1". The clock, the ruler and every calendar count on one axis, so the calendar starts where the real sky says (1 Jan 2000 12:00 TT is J2000.0, the universe's present).
- "Campaign now" survives a reload. A saved clock is read back as universe seconds and the kernel is told that date; it no longer falls back to 1 Jan 2000.
- Moving the time in view on an adopted system (the Solar System, an adopted world) now changes the physics, not just the orbits: the system is read back at the date in view (TP11 part 2). The ruler's "Look ahead to" detour and its "ages not" note are gone.
- Pluto at the right date shows its thin nitrogen frost, drawn as bright as the kernel says.

## The axis

- One zero: `present_s` = 435,494,880,000,000,000 s from the origin (base-cosmology), exact in a double (a multiple of 64) and equal to J2000.0 TT for the real Sun. Every date in the kernel is whole seconds from the origin.
- Kernel (`crates/sse-kernel/src/clock.rs`): the campaign's now is a date, `present_s` until a GM sets one. A system ages by its base age plus `campaign_now - present_s`, subtracted in integers. `campaign_span_s` ("the first setting is the present") and T2's `system.now_year` are deleted. Galaxy lines read at a date through `galaxy_myr` (a span from the present).
- `SystemSpec.birth_s` (whole seconds, accepted as digits, fractions refused by `sse_core::time::whole_seconds`) replaces `birth_year` and `now_year`. `Instant::from_digits` and `Instant::at_age_myr` in `sse-core`.
- Sol moved onto `present_s`: `scripts/build-base-sol.py` reads it from base-cosmology; the Sol today pack's logs, crews and memorials are rebuilt relative to the anchor (`provides.other.dates.count_from: "present"`), so the pack must be uploaded again (0.3.0).

## The screens

- `ui-contract/src/present.ts`: `PRESENT_S` (read from the pack, not typed), `sincePresent` and `fromPresent`. Convention: a `bigint` is a universe second; a plain number of seconds counts from the present (a double holds that to the microsecond near today); years are a star's age (date minus `birth_s`).
- The session clock `sse.clock/1` holds universe seconds. Switching systems changes only `ws.birth_s`; nothing is re-anchored (`reanchor`, `shiftCampaign`, `campaignWrites` deleted). `tellKernel` writes `set_campaign_now` only when the kernel's date differs.
- The flight door: flight ops (`FLIGHT_OPS`) take dates counted from the present at the screen and absolute at the kernel. `flightRequestOut` adds the present to date keys, `flightReplyIn` takes it away, and replies are decoded exactly (`decodeExact` in `json.ts`, long integers to `BigInt`) so no date is rounded to 64 s on the way. The kernel stays absolute everywhere.
- `campaignNow()` answers `{at_s: bigint, set}`; `resolvedSystem(system, at_s?)` takes a bigint date (sent as digits).
- `sky-clock.ts`: `seenSecond`, `epochSecond`, `nowFromPresent`, `seenFromPresent`, `lookAtSecond`; `drawnSecond` and `screenYears` deleted. Calendars (`defaultCalendarAt`, `fromPackCalendar`) take the epoch as a universe second and the star's birth.
- Views moved: App, Route, Window, Stars, InSystem, ShipBuilder, FlightFollower, RollCall and its feed, Box, Constructs, AddConstruct, Body, True air, RulerView, LookAhead, the ships feed (refuses a pack whose dates do not count from the present, with a note).
- `scripts/build-shell.sh` no longer copies base-cosmology beside the shell: the present comes from the bundled pack.

## Found by the flight checks once dates were exact

- The door converted every nested `at_s`, but inside a course `at_s` also counts from the departure (burns, hazards, a slingshot's pass). A logged course went back with its burns 13.8 billion years out. Now `at_s`, `from_s` and `to_s` are dates only at the top of a request, its `piece` and its `event`; `epoch_s`, `depart_s`, `arrive_s`, `planned_at_s`, `leaves_s`, `by_s` and kin are dates anywhere (`packages/ui-contract/test/present.test.ts`, seen red on the old rule).
- "Skip to arrival" now lands on the arrival second itself, where the next leg starts. A leg to a belt cannot be solved (an older fault: "belt:... is not in this system"; it passed before only because the clock landed a few seconds early). Such an uncharted leg now places the craft at its starting place until it leaves (`flightlog::planned_departure`, shared with `solve_leg`; test `an_unsolved_leg_is_at_its_start_until_it_leaves`), and the Flight HUD names its leaving burn with no size (`an_uncharted_leg_still_shows_its_leaving_burn_without_a_size`). On its way it is still not drawn: nothing is made up.
- Cancel on a leg's leaving second (the GM flies at the campaign's now and cancels before the clock moves; about one CI run in four): nothing of the leg is flown yet, and a torch starts at rest, so there was no path to drift on ("the plan ahead is dropped"). Now `cancel_outcome` cancels on the log as it stood before that piece, or, when the piece is the log's first (after a put back), "does not leave: stays at" the flight's depart stop; the screens' `flightNow` calls that second "waiting", not "flying", and its words say "Leaving ... now for ...: arrives in ..." (a jump flown at the campaign's now reads as going, not as waiting 0 seconds). Tests `cancelling_on_a_legs_first_second_cancels_the_piece_before_it`, `cancelling_on_the_first_second_of_a_log_stays_where_it_leaves_from` and the leaving-second line in `flight.test.ts`, each seen red without its fix.
- After the one intent system (PR 1105) record writes travel as `send_intent` with a `write` intent, so a flight write no longer crossed the flight door: its dates reached the kernel as seconds from the present read as universe seconds (a flight near the Big Bang). `flightIntentOut` (`present.ts`) converts a carried flight write's ask and date at the same door; the logged intent stays in the screen's terms, so replay is unchanged. Seen in `party.test.ts` (two tests) and `by-hand.test.ts`; door test in `present.test.ts`.
- The clock's write to the kernel had dropped main's baseline rule in the one-axis rewrite (it wrote whenever the screen's clock and the kernel's differed). A clock put back from a kept save is the baseline again (`keptClock` in `App.svelte`): reopening writes nothing. No check was seen red for this (Chromium's saves check passes either way), so none was added. Separately, `saves.e2e.mjs:79` (Firefox, a file opened in a second browser) fails now and then on main too (9 Dec, run on main) and on other branches.
- Left for the navigation owner: legs to and from a belt are never charted.

## Pluto's frost (found by PQ3 at the right date)

At J2000 Pluto has thin nitrogen frost, which the old date (13.8 Gyr off) hid. Two faults showed:
- Kernel (`sse-surface` `cover.rs`, `atlas.rs`): the top-layer and weathering passes overwrote the snow-mixed albedo, and partial frost mixed toward a value that did not match fully hidden ground. Now the passes work on the bare ground's albedo and the lying frost is mixed in last, toward the clean frost's albedo (`SampleLayer::with_snow`).
- Screens (`ui-contract` `globe.ts`): partial frost mixed sRGB numbers, which draws thin frost darker than its albedo. A share of cover adds light, so it now mixes in linear light. `ground-date.test.ts` asserts halfway in light (same tolerance in light units).
Result: Pluto drawn 0.363 against the kernel's 0.389 (within PQ3's 10%).

## Ledger

`crates/sse-core/tests/float_dates.rs` now also counts dates kept as doubles in fields and arguments (`depart_s: f64` and kin), years worked out from the origin, and the old anchors `birth_year` and `now_year` (also in `tests/ui/float-dates.test.ts`). The new Rust lines in `TP1-float-dates.txt` are existing debt the old counter could not see: checked by running the widened counter on main, where every line is equal or higher. This change only lowers counts (App.svelte 38 to 29; RollCall, feed, route, Box, Route and Window to none; adopt.rs, life, branch, epoch, generated and the kernel's tests to none).

## Goldens

Core golden (`tests/golden/contract.jsonl`) and the `time`, `time-generated`, `flying` and `small-bodies` goldens move on purpose: every date and every system age now counts from `present_s` instead of a system's own first clock setting, and Sol's anchor moved from 63,115,200,000 s to `present_s`. Re-blessed after the collapse engine (R0) merged, one core golden change at a time.

Area golden `place-chain` moves too (after the op table merged): a chain asked with no date and no campaign clock set reads at the universe's present, not the origin, so its `at_s` is `present_s` and the system's reach is measured at that date. `known_to` with no time reads the later of the latest event and the present.

## Campaign calendars (in this PR)

For V3 imports and the GM: op `set_calendars {calendars, shown?}` (a shared write) keeps the campaign's own calendars on the universe root (`time.campaign_calendars`, field `campaign.calendars`, one JSON text); `calendar` answers the campaign's shown calendar ahead of any pack's, with `source: "campaign"`, the list and `shown`. An empty list clears them. Same shape and check as a pack calendar (`epoch_s` whole seconds from the present), plus `ratio {units_per_year, digits}` for a calendar that counts a number (V3's RATIO_LINEAR, a stardate), written by the `{value}` token in both date formatters. The shell reads it again when the record changes, and a campaign's calendar wins over a real-sky system's own.

V3 time to universe seconds (for the importer): `universeSecondOf(Date.parse(anchor.utc), PRESENT_S) + (v3_s - anchor.master_t)`, with V3's shipped anchor (master_t 435084631200000000 at 1970-01-01T00:00:00Z) when a save carries none.

## Left (next PRs)

From the launch lock-in review (`sse4/audits/what-locks-in-at-launch-2026-12-07.md` section 4, 7 Dec). Done here: the session clock's tag is `sse.clock/2` (its seconds are now universe seconds; a `/1` save is refused, not misread). Owned by track TP, next PR, before launch:
- `at_yr` on intents' record writes, `sse.bookmark/1`, `sse.postcard/1` and the players' manifest `clock_yr`: doubles of years, to whole seconds (with a tag bump each).
- Stored non-SI date facts: `star.birth_gyr`, `system.age_shift_myr`; the calendar's `epoch_year` default (0 in Rust, 1 in TS) made one.
- Replies other than the flight ops and `campaign_now` still go through plain `JSON.parse`, so a universe second in them rounds past 2^53: decode every date exact.
- The flight door's op list and date-name sets give way to a date type on the op table's argument column (with "Build one op table at the kernel door", DR1 and DR2).

- Intents still date record writes by `at_yr` (star age in years times a year). Move them to `at_s` (about 115 places).
- A look-ahead snapshot carries each world's temperature and surface, not only its orbit (rest of TP11 part 2).
- TP5 path-free ageing; nav times as `Instant` (the planner still answers `depart_s`/`arrive_s` as JSON doubles, read with `as_f64` in `ops/fly.rs`, which the float-date scanner does not see; and `api_seconds` there); TP9 checked conversions and deep time; then TP6 and TP8.
