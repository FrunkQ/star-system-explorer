# TL5: a travelogue dropped on the channel (14 Dec 2026)

Thread "Build postcards that arrive by Grand Zoom". Design `handover/design/SSE4-travelogues-design.md` section 6.

## What was built
- A Show step of a travelogue sends its way of arriving (`ShownPlace.travel`, from `travelOnScreens`: a zoom in from a level; from another card or along a route go as the card alone until TL2 and TL3). `ShownPlace.play` is the GM's Play by number.
- A players' screen tells the GM's machine how ready it is: `{ t: "ready", screen, key, state }` to the GM only (`PlayerReplica.ready`, `GmHost.onReady`); `key` is `travelKey` (place and way, not words or Play), so a word about an older send counts for nothing.
- The Switchboard shows the travelogue waiting for Play with a light per screen (`readyLights`, `readyWords`) and one Play (`playTravel`: every waiting travelogue on the board, once); the door has `travel_play`.
- Players' screens: a screen that may read the upper levels mounts the journey player, which waits at its start, reports its readiness, and goes on Play (stops move on after 2 s); a screen joining after Play starts on what it has. A screen that may not waits under a cover with the card's name, says it is ready at once, and fades onto the place on Play.

## Checks
- `packages/ui-contract/test/travelogue.test.ts` (6 more): the Show step, the screen's levels, the key, the lights, Play, the wire. Seen red with the Show step dropping the travel part.
- `tests/ui/travelogue-play.e2e.mjs` (CI line added): GM and one screen; cover, light ready, Play, the place, once. Seen red with Play changing nothing.

## Known gaps
- A players' seat may not read the universe's galaxies (session.ts `homeGalaxy`, `haloCell`, `galaxyChart` are GM-only), so today every players' screen fades in: no zoom on the table yet. Asked Alex (14 Dec): a grant for the sent journey only, as a landing's (`grantLanding`).
- The system and world levels on players' screens need a players' room (their System 3D with a port); not started.
- Go on at a stop is not shared yet: screens move on after 2 s at each stop.
- Sealed seats show the place at once and have no light.
