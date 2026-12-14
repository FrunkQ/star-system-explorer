# TL5: a travelogue dropped on the channel (14 Dec 2026)

Thread "Build postcards that arrive by Grand Zoom". Design `handover/design/SSE4-travelogues-design.md` section 6.

## What was built
- A Show step of a travelogue sends its way of arriving (`ShownPlace.travel`, from `travelOnScreens`: a zoom in from a level; from another card or along a route go as the card alone until TL2 and TL3). `ShownPlace.play` is the GM's Play by number.
- A players' screen tells the GM's machine how ready it is: `{ t: "ready", screen, key, state }` to the GM only (`PlayerReplica.ready`, `GmHost.onReady`); `key` is `travelKey` (place and way, not words or Play), so a word about an older send counts for nothing.
- The Switchboard shows the travelogue waiting for Play with a light per screen (`readyLights`, `readyWords`) and one Play (`playTravel`: every waiting travelogue on the board, once); the door has `travel_play`.
- Players' screens: the journey player waits at its start ("Waiting for the game master"), reports its readiness, and goes on Play (stops move on after 2 s); a screen joining after Play starts on what it has. It draws the levels a screen draws (the web, the galaxies nearby, our galaxy) from the card's own level, then fades onto the place. A send with no such level above the place (from the system, or from our galaxy itself) waits under a cover with the card's name, says it is ready at once, and fades onto the place on Play.
- The read: a players' seat may read the universe's galaxies (session.ts `homeGalaxy`, `haloCell`, `galaxyChart`, `webSlice` and the web's other reads) only while it plays a travelogue it was sent (`grantJourney`, as a landing's `grantLanding`). Alex, 14 Dec 2026 01:03 UTC: "Yes, for the sent journey only".
- The journey player now starts where the way in says on any screen (it started at the web unless the chart room's levels were on).

## Checks
- `packages/ui-contract/test/travelogue.test.ts` (6 more): the Show step, the screen's levels, the key, the lights, Play, the wire. Seen red with the Show step dropping the travel part.
- `tests/ui/travelogue-play.e2e.mjs` (CI line added): GM and one screen, a card arriving from the galaxies nearby; the screen waits at its start, its light turns ready, Play zooms it from the galaxies nearby (not the web) onto the place, once. Seen red with Play changing nothing.

## Known gaps
- The system and world levels on players' screens need a players' room (their System 3D with a port); not started.
- Go on at a stop is not shared yet: screens move on after 2 s at each stop.
- Sealed seats show the place at once and have no light.
