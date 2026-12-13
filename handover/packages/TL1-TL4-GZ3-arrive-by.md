# TL1, TL4, GZ3: postcards that arrive by Grand Zoom (13 Dec 2026)

Thread "Build postcards that arrive by Grand Zoom". Off main 84fd2440.

## What was built
- TL1: `Bookmark.travel` (an `Approach`, under `TRAVEL_MOST_BYTES`), `ViewRecord.route` (`RouteRef { ship, from_s?, to_s? }`, under `ROUTE_MOST_BYTES`), `withTravel`, `travelFrom`, `routeFrom`; `Approach.from` may be `{ card: id }` and `along: true` (link form `from=card:<id>`, `along=1`). A plan never starts from a card: the shell opens that card first and plans from its rung. `along` is noted as held (rides arrive with TL2/TL3).
- TL4: `travelogue.ts` (cardRung, zoomFroms, arriveByOf, travelFor, dialsOf, withDial, travelLine, cardEnd). The card's back has an "Arrive by" row and the dials (Stops, HUD, Words, Pace; one smooth zoom turns HUD and words off). A travelogue shows "▶ Travelogue" and "▶ Go there". The door gains `travel { to }`; the wall's go event runs through it.
- GZ3: `JourneyRoom` (journey-play.ts) and `cardRoom` (App.svelte): the journey's system and world levels are the chart room's own screens behind the transparent player; `ViewPort.where(address)` (System 3D) gives a body's drawn place so the system level aims at the card's world. A level on another screen opens when the journey reaches its seam (it never holds the start); the change of screen dips through the page ground (`ROOM_DIP_S`, fudge GZ-F1b). The journey ends on the card exactly (`go(card)`).

## Checks
- `packages/ui-contract/test/travelogue.test.ts` (10 tests); seen red with `updateBookmark` dropping the travel part.
- `tests/ui/travelogue.e2e.mjs` (CI line added): Earth Globe card, Arrive by Zoom in from the system, Go there, rooms `system` then `card`, ends on the world. Seen red with the room taken off the player.
- Screens: project files `sse4/handover-screens/TL-screens/`.

## Known gaps
- System 3D about the star cannot come nearer the world than its camera limit and the Globe opens at its own widest framing: the stretch between is passed in the dip (GZ-F1b). Fixed by the one world stage.
- A Land-screen card keeps no camera (the Surface view does not set one): its journey ends by the dip onto the Land screen as kept.
- No kernel change, no golden moved.
