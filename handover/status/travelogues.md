# Track TL: travelogues (postcards that carry a journey or a route)

Owner thread: "Build postcards that arrive by Grand Zoom" (Opus, 13 Dec 2026). Design `handover/design/SSE4-travelogues-design.md`, ACCEPTED by Alex 13 Dec 2026 17:47 UTC. Alex's first use (13 Dec 17:44): a GM's site postcard as the end of a Grand Zoom, from the system or from far up, tweaked quickly, to establish where the players are.

| Package | State | Where |
|---|---|---|
| TL1 the contract: travel part on the card (`Bookmark.travel`, `sse.approach/1` widened: `from` may be `{ card }`, `along`), route pointer in the view record (`ViewRecord.route`), size limits, lenient reads | **built** 13 Dec | `ui-contract/src/approach.ts`, `bookmark.ts`, `travelogue.ts`; log `packages/TL1-TL4-GZ3-arrive-by.md` |
| TL4 "Arrive by" on the card's back with the four dials; "Go there" plays it; the `travel` door command | **built** 13 Dec | `shell/src/postcards/Card.svelte`, `Wall.svelte`, `App.svelte` `travel()` |
| GZ3 (Grand Zoom) the lower levels: system on System 3D in True at Real scale aimed at the card's world, then the card's own screen; dip between screens (fudge GZ-F1b) | **built** for system and world cards 13 Dec; a site card on the Land screen keeps no camera, so its journey ends with the dip onto the Land screen as kept | `shell/src/journey/Journey.svelte` (room), `App.svelte` `cardRoom` |
| TL5 drop on the channel: a Show step sends the card's way of arriving; each screen says how ready it is (`ready` on the wire); the Switchboard shows a light per screen and one Play (door `travel_play`); screens wait at the start and go together on Play, once | **built** 14 Dec. Players' screens zoom through the levels they draw (the web, the galaxies nearby, our galaxy) with the galaxies readable for the sent journey only (session.ts `grantJourney`; Alex 14 Dec 01:03 UTC "Yes, for the sent journey only"), then fade onto the place; from the system, or from our galaxy itself, they fade in. Sealed seats show the place and no light | `ui-contract/src/travelogue.ts` (channel part), `seat.ts`, `p2p.ts`, `session.ts`, `shell/src/run/Switchboard.svelte`, `share.svelte.ts`, `Players.svelte`; log `packages/TL5-channel-drop.md` |
| TL2, TL3, TL6, TL7 routes, the ride, the Missions set (spaceflight history pack), sending outside | not started | |

Not done here: the Bookmark to postcard rename in the code (about 700 names across the shell; its own PR, so concurrent streams are not broken by it).
