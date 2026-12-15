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

## Historic craft on the chart (Alex, 15 Dec 2026)

Alex chose Zond-3 and Mariner 2 from the History of spaceflight pack: Zond-3 drew no track, Mariner 2's track stopped at
Venus with its mark floating on an undrawn orbit, and both cards read "In orbit around u:kestrel/sys:sol".

- Cause of the tracks: the last piece of a log is open-ended (an orbit round the Sun with no `to_s`), and the track
  ended every piece at its own start, so it was never drawn. `FlightLog::drawn_end` now ends an open piece at the
  date read; `lap_s` draws a closed orbit round the star for one lap at most, the flown part behind the craft first and
  the plan ahead filling the lap out (Alex: "at least one full loop to it makes the connection").
- Cause of the name: `name_of` knew the star only as "star"; one `is_star` rule now serves placing and naming, and
  NAV carries the star's own name (`star_name`, "Sun" where the system is "Sol").
- The card promises a track only where one is drawn, and shows the craft's mission from the pack (ui-contract
  `missionOf`: the log index, the GCAT catalogue row, a showcase craft's own record).
- Check: `sol_today_logs::every_track_reaches_the_craft_on_the_date_read` reads every pack log in 2026; for each craft
  circling the Sun the flown track ends at its mark (under 1 km) and its orbit is one lap. Red with either fix removed.
- Left: GCAT orbits give shape and tilt but not orientation, so a log's later orbit may not start where the earlier
  piece ended; the track shows that as a gap. Craft looks (a Shipyard model for every craft) go to their own thread.
- Venera-2 in July 1971 (Alex, 15 Dec): a craft a lap or more into its orbit round the star is drawn on that orbit
  alone (`track_span` takes the ephemeris for the lap), not the transfer it flew years before; check
  `a_craft_long_on_its_orbit_draws_that_orbit_not_its_old_transfer`, red with the rule removed.
- End of mission: a log `stop` of type `end_of_mission` marks the craft ended (`FlightLog::ended_by`); `ships_at` says
  `ended`, the chart greys the mark and track, the card says "Mission: over, drifting". The pack carries no such
  dates yet (GCAT gives none for craft left in space); they wait on a Wikidata fetch.
- End-of-mission dates: `scripts/spaceflight/add_mission_ends.py` (re-runnable, `--check` in scripts/check.sh) adds
  one `end_of_mission` stop to 52 History of spaceflight logs from `wikidata_mission_ends.csv` (Wikidata P793
  significant events, CC0, fetched 15 Dec 2026 on Alex's PC: the earliest termination, retirement, decommissioning
  or destruction, else the last loss of signal). 23 more were left out because the log already ends (landed or gone)
  or the craft has no log. Venera-2 ends 4 Mar 1966. The pack version is bumped with this PR, and Alex uploads it.

## Model on the card, and the chosen craft's track (15 Dec, late)

- The card opens the craft's Shipyard model once per design (keyed by design and part count). Keying it by the build
  object re-opened it on every tick, which ran Chromium out of WebGL contexts: the room drew with no model in it.
- `ships-feed.svelte.ts`: when a later round of held logs landed it redrew with `followed: null`, so a chosen pack
  craft lost its track (more than 12 travelling: only the followed one is drawn). It now redraws the last view asked
  for. Gate: `tests/ui/historic-craft.e2e.mjs` waited 90 s for Venera-2's track without the fix; passes with it.
