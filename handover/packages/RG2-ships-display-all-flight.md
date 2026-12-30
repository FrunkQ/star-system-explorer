# RG2: the ship's display, from the pad to the stars

30 Dec 2026. Alex's words, on the landing display (RG1): "beautiful. and this can be gereated for any flight... kept onscreen
the whole time. i wanna try a multiscreen setup" and "and deep space".

## What was built

- **One frame for every part of a flight** (`packages/views/ship-display`). `ShipFrame.svelte` draws it; each part fills in the
  same `DisplayFrame` (`frame.ts`): two tapes, bars, the clock, what comes next, what is wrong. So nothing jumps about when
  one part gives way to the next. `climb.ts` and `cruise.ts` hold the sums, and know no world and no craft by name.
- **The way up**: the speed still needed for orbit, the pitch, the stage's fuel, the next event and the time to orbit, with
  diamonds on the kernel's own path.
- **Round a world, and between worlds**: the real course and worlds, the next burn, the fuel the flight needs against what is aboard.
- **Between the stars**: both clocks, the share of light's speed, how long word takes to get home. A jump shows no place on the
  way, because the course has none.
- **The kernel gives the figures**: `flight_figures` gained `burns`, `star` and `round`. The star leg's come from
  `sse_nav::flightplan::star_course`, by the same relativistic blocks the flight itself uses.
- **A players' screen of its own**, "Ship's display (stays on all flight)" (`players.ship.screen.json`). A screen opened on it
  keeps it whatever view the game master sends. Only a landing or a takeoff takes it over, and there it holds the ship's own
  screen (`landing_view` "screen"), so it is still the same display.
- **"Ship's screen" in the takeoff's views**: that one shot runs to orbit, where the film stops soon after staging. A held
  screen goes on to orbit by itself once the film is over.

- **Its colours are the campaign's** (TB1, `oldScreens`): `ShipFrame` reads them itself, so no caller hands them on. On a vector
  tube there is no raster and the diamonds' corners glow (`Tube.points`).

## Rules that are easy to break

- What a screen says of a place is what its audience knows: `chartedOnly` gives "Uncharted" for a target not on their charts.
  A new field in `FlightFiguresRead` that names a place has to go through it.
- Times to the next step and to arrival are both by the crew's clock between the stars, or they can't be compared.
- `SeatFlight` asks one thing at a time and only when the date, the ship or what is known changed. A message from the game
  master is not a reason to ask (P3D1's trap).
- The takeoff's views have clocks of different lengths. Change view with `Takeoff.choose`, which keeps the moment, never by
  setting `camera`.
- A warning comes from the moment's figures, never from how the flight is known to end.
- `speedWords` from the contract's index takes a share of light, not metres a second.

## Goldens

`areas/flying.jsonl`, two replies (`flight_figures`): each gained `burns`. Nothing else in them moved.

## On each player's own copy of the campaign (joined to SV8, 30 Dec)

A players' screen works a flight out from its own copy, which holds a world's orbit only where the audience has been shown
it. Bound for a world they can name but have no orbit for (Mars, before anyone scans it), three things were wrong:

- The copy sent the course as planned, which their kernel can't solve: 2.5 days of 264. Mended in SV8 (PR 1491), found here:
  it goes as its numbers.
- `track` dropped the last stretch when the piece after it had no place here (the orbit round Mars), for want of its one last
  point. The stretch's own end stands there now. `a_voyage_to_a_world_with_no_orbit_told_is_followed_to_its_end`.
- `flight_figures` gave no `target` where there was no orbit to measure against. It is named now, with no speed or range.

So their own ship's way is drawn whole, to "MARS ON ARRIVAL", with no speed or distance tapes, and the tanks' share reads
"OVER 52%", because the burn at the far end needs Mars's pull. Told of Mars, the same screen fills in by itself
(`ship-display.e2e`). `FlightBurn.dv_m_s` and `length_s` can be null.

A path that is known only in part still says so: `wayOf` gives `whole`, its end reads "CHART ENDS HERE", and a ship past it
reads "COURSE NOT ON THE CHARTS" (unit test only; not looked at in a browser).
