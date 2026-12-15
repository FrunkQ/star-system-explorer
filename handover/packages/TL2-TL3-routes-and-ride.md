# TL2, TL3: postcards that carry a route, and the ride (14 Dec 2026)

Thread "Build postcards that carry routes and flights". Off main 21596533. Design `design/SSE4-travelogues-design.md`
(accepted by Alex 13 Dec 2026, all nine questions yes).

## What was built
- TL2, the route on the card. The shutter (and every other taker of a postcard) fills `ViewRecord.route` by itself
  from what is in front (`App.svelte` `routeNow`): the ship selected, over its track as the chart draws it
  (`routeHere`, from the ships feed's tracks; the kernel's `flight_track` span, so "the voyage around the date"); on
  Voyages, the party's ship while it flies a committed flight. Route dates are seconds from the universe's present,
  the flight door's axis (`RouteRef` comment corrected: TL1 said "the campaign's axis"). A route's card is named for
  its ship. Voyages (`VOYAGES_INSTRUMENT`) joins `STILL_INSTRUMENTS`: like the galaxy charts, its front is the kept
  picture until it has a still, and a card of it without a camera stays a card, not a postcard.
- The card's back gains a Route row: the ship, its dates and its events, each with its date and source mark, read
  from the kernel's `flight_track` when the back is turned to. Nothing from the log is copied into the card
  (question 3). A pack's log is held only around the date shown, so a card turned over far from its dates says the
  log is read when the place is open at them.
- TL3, the ride. `ride.ts` lays a ride out as a pure function of ride time (`ridePlan`, `rideAt`): waypoints are the
  route's start, each event second inside it (events at one second are one stop) and its end; with Stops "At each
  event" every waypoint but the end is a rest, with "One smooth ride" only the start. Each run between waypoints takes
  the pace's seconds (`RIDE_RUN_S` brisk 2, stately 4, slow 8) times `runScale` of its length in dates (an hour 0.5,
  a year about 1.5, never past 2.5); a pace in seconds scales them to fill it; reduced motion jumps the date at each
  run's middle. Go on and Back up are the journey's own `journeyHold` and `stopBefore` (their plan type widened to
  `Rests`). `Ride.svelte` plays it over the chart room: a line with the route's events as ticks, the date, Back up,
  Ride / Go on / Again, Leave; at a stop the caption is the event's own words and source mark ("Flew by Jupiter
  (recorded)"). It puts the date on the screen's ruler only (`lookAt`), never the campaign's now.
- Arrive by: "Along the route" offers its Stops dial as "At each event" / "One smooth ride". A card that zooms in or
  starts at another card and shows a route gets "Then ride the route" (`withAlong`); the ride starts when the zoom
  ends by itself (the journey's `onclose(true)`), never after Leave.

## Checks
- `packages/ui-contract/test/ride.test.ts` (9): seen red with the route left off `makeCard` (before the float-dates
  ratchet moved that check out of the unit test: a test may not write `now_yr`) and with rests only at the start.
- `tests/ui/ride.e2e.mjs` (CI line added): Voyager 2 in 1985 from the history pack, followed on Chart 3D, shutter;
  the back lists 6 events; Along the route; Go there rides to Jupiter's fly-by, the ruler's date moves and the
  campaign's now does not. Seen red with the route left off the whereabouts.
- `tests/ui/door-triggers.test.ts`: the journey's close and the ride's close listed as local handlers.
- `travelogue.e2e.mjs` still green (the journey's close changed shape).

## Found, not fixed here
- On the chart, Voyager 2 at its Jupiter fly-by date (9 July 1979) is drawn about 100 degrees round from Jupiter,
  though the kernel's figures put it at Jupiter's distance; the same on Chart 2D and 3D, and before this change. The
  pack's Horizons track and the Sol planets' places disagree in angle; not checked whether it is the planets' epoch,
  the pack's frame or the chart. A ride makes it plain to see.

## Left
- A course still being planned (question 9: the flight computer's inputs, solved again on opening) is not kept: a
  route pointer today is a flown or committed flight only.
- Players' screens get a riding card as the card alone (`travelOnScreens`); the ride on players' screens waits for
  them to draw ships.
- TL6 (the Missions set) and TL7 (sending outside: the one-flight clip) are the next PR.
