# SSE4: travelogues, postcards that carry a journey or a route (track TL)

Status: **ACCEPTED by Alex, 13 Dec 2026 17:47 UTC** ("yes to your queries", cmsg_01GfHXPYo5jriztTyorb19BH4WP47QmboPoA3L5PSgPgoh: all nine questions in section 9 as recommended). Proposed 11 Dec 2026. TL1, TL4 and the Grand Zoom's GZ3 (system and world levels) built 13 Dec 2026 by the thread "Build postcards that arrive by Grand Zoom" (`status/travelogues.md`). TL5 built 14 Dec; TL2 and TL3 built 14 Dec by the thread "Build postcards that carry routes and flights". Read from main at `80b900b6` and PR 1151's branch. TL is a code only, never shown in the product.

Alex's words, 11 Dec 2026:

- 00:47: "there's only one sort of picture function... that is always a postcard. Postcards can be used as links within program for framing player views, or they can be sent to anyone else... Everything is just a postcard."
- 00:58: "camera controls should be everywhere as they are the means to bookmark".
- 01:25: "Do we make 'The Grand Zoom' a special type of postcard? One that contains its own animation instructions from x to y and stops/hud... things we may wish to show players that can effectively be dropped on the channel screen to immediately change what a player can see."
- 01:26: "could we have postcards for routes then... all our history of spaceflight routing information INSIDE the card of its flightpath chart? Elegant way of tying a dynamic UI element into a single system. the best parts are less parts".
- 01:27: "These are travelogues :)"

Read with: `SSE4-postcards-design.md` (the card, the world's three cases), `SSE4-grand-zoom-design.md` (the way in, section 5), `SSE4-ship-flight-design.md` (flight logs, tracks, the flight film), `SSE4-what-players-see-design.md` (a send is a postcard record; the freedom dial), the camera bar mock-up.

## 1. The short answer

1. **Not a special type.** A travelogue is an ordinary postcard with one extra, optional part: how to travel. It saves, links, drops, sends and reopens like any other card. Take the part off and the card is the still it ends on. **Changed 31 Dec 2026 (Alex, 00:31):** on a journey along a route the maker can pick any picture from it, which becomes the card's front and where a press on it arrives; with none picked its front is the whole route (`handover/packages/PC10-press-a-postcard.md`).
2. **Most of it already exists and is already agreed.** The Grand Zoom's instructions are a small record today (`sse.approach/1`: where it starts, stops, HUD, words, pace). The accepted Grand Zoom design already says a postcard may carry one ("Arrive by zooming in", GZ10, not started). This note finishes that thought and adds routes to it.
3. **Two small additions make the whole thing.** The card says *what* route it shows (a pointer to a ship's flight). The travel part gains "along the route" beside "zoom in from". One record, one player, the same stops, HUD, words and pace dials for both.
4. **The route's facts live once, in the ship's flight log.** The card points at the log. From the user's seat the routing is "inside the card" (its back lists the legs, burns, dates and sources, and its front draws the track), but nothing is copied while the card is in its campaign or in the pack that owns the log.
5. **The history of spaceflight becomes a set of cards in the Sol today pack**, one per mission, each pointing at that pack's own log. The postcard wall is then the mission browser. No new screen.
6. **Dropped on a channel it plays**, after each player's screen says it is ready. The GM sees the ready lights and presses Play once.

## 2. What is there today (checked in the code)

| Piece | Where | State |
|---|---|---|
| The record of where and how | `ui-contract/src/bookmark.ts` (`ViewRecord`, `Bookmark`, `sse.bookmark/2`): system, scale, world, instrument, date, view choice, selection, camera, stamp | Built. PR 1151 (open) removes "bookmark" from every screen; renaming the code record to the postcard is the package after it |
| The card that travels | `postcard.ts` (`sse.postcard/1`): the record plus its world (`address`, `clip` or `here`), packs needed, credit, stamp, message. At most 512 KB | Built. PR 1151 also writes it inside the saved PNG |
| How a place is arrived at | `approach.ts` (`sse.approach/1`): from, stops, go on, HUD, words, style, pace, ends. Kept beside the record, never inside it ("bookmarks define what") | Built |
| The journey player | `journey.ts`, `journey-play.ts`, shell `journey/`: a pure function of journey time, so it pauses, steps back and films frame by frame | Built for the upper levels; opened by the command `journey` (PR 1087). Lower ports and stops in full (GZ3, GZ9) not finished |
| Offering it on cards and to players | Grand Zoom design 5.1 and GZ10 | Accepted 25 Nov, **not started** |
| A ship's route | The kernel's flight log per ship: dated pieces and events, each with a source mark. `flight_track` gives the drawn track; `commit_flight` writes the campaign's own | Built (TV1 to TV10, FL1) |
| Real missions | `store-packs/sol-today/logs/`: one log per craft (Apollo 11 is 7.5 KB, Cassini 14 KB), held beside the campaign's record by `hold_flights` | Built |
| Sets of cards in a pack | `sse.postcards/1`, read by the wall | Built |
| What a channel is sent | `seat.ts` `ShownPlace`: the whole view record, the freedom dial, perhaps a photograph | Built (PR 1121). No way in travels with it yet |

Two gaps this design leans on, said plainly:

- The Voyages chart is not yet a screen a postcard can be taken of (`STILL_INSTRUMENTS` leaves it out). The camera bar build puts the shutter on every chart; this needs the flight chart to be among them.
- Players' screens have no True view yet and draw far fewer instruments than the GM's. A travelogue plays for players only on the views their side can draw; otherwise it falls back as in section 6.

## 3. The record

One optional part on the card, and one optional pointer in the record. Names are for the builder; nothing here shows on screen.

```jsonc
{ "schema": "sse.postcard/…",
  "view": {                                   // today's ViewRecord: where and how, the still the card ends on
    "scope": "u:…/sys:sol", "instrument": "sse.workspace.gm.voyages", "at_yr": …, "view": { … }, "pose": { … },
    "selected": "apollo-11",
    "route": { "ship": "apollo-11", "from_s": 62153919159, "to_s": … }   // NEW: which flight it shows
  },
  "travel": {                                 // NEW on the card: today's approach record, two keys wider
    "from": "web" | "here" | { "card": "<id>" },   // a rung, where the viewer is, or another card ("from x to y")
    "along": true,                                  // ride the route in view.route over its dates
    "stops": "each" | "none" | [ … ], "go_on": "press" | { "after_s": 4 },
    "hud": "at_stops" | "always" | "never", "words": "captions" | "names" | "none",
    "pace": "brisk" | "stately" | "slow" | { "total_s": 60 }, "ends": "camera" | "landing"
  },
  "world": { … } }
```

Rules:

1. **What stays what, how stays how.** The route pointer is part of *what the card shows*, so a still card of a flight chart draws the same track with no travel part at all. The travel part only says how to get there and whether to ride.
2. **A route is a pointer or an ask, never solved numbers.** Flown or committed flights point at the log (ship, dates). A course still being planned holds the flight computer's inputs (ship, from, to, departure, course family, the three dials) and is solved again on opening; the kernel is deterministic, so it is the same course. This is also the likely fix for the known fault "Route can't keep a voyage": keeping a course is taking a postcard of it. (Likely, not checked against that fault's cause.)
3. **Stops on a route are the log's own events** (launch, burn, split, fly-by, arrival). "Each" means each of those; nobody authors them twice. Captions at a stop are the event's own words and source mark.
4. **One player.** A zoom moves the picture's width through journey time; a ride moves the date through journey time along the track. Both are the same pure function, so both pause, step back, obey Go on, and film frame by frame. A zoom then a ride ("down to Earth, July 1969, then follow Apollo 11") is one journey: zoom first, ride second.
5. **A ride never moves the campaign's clock.** It sweeps the ruler's date on that screen only, the way a card's date already differs from the campaign's now.
6. **Longer shows are a set of cards played in order**, not a bigger card. Sets and the Playbook already do this. No script goes inside a card.
7. **Light by rule.** The travel part is under 300 bytes; the route pointer under 150. Presentation only: never read by physics, never in the state hash.

## 4. Where the route's facts live (the plain answer)

| The card is | The route travels as | Copies made |
|---|---|---|
| in the campaign that flew the route | the pointer | none |
| in a pack that owns the log (Sol today) | the pointer, and the pack is named as needed | none; a receiver without the pack is offered it, as cards already do for packs |
| sent outside, and the route is the campaign's own | a clip of that one flight's log pieces, beside the world clip the card already carries | one, made at sending, as the world clip already is |

This keeps "data is defined once" (the log is the only home), "metadata stays light" (a pointer inside; one flight's pieces, a few kilobytes, only when it leaves), and the 1 Dec rule on hand-tuned worlds (Send is offered when the card can pack what it needs; otherwise it says why and offers the save). A sent copy is a snapshot by nature, and the card's back says when it was taken.

What this is not: the whole history of spaceflight inside one card. Forty-eight logs are 5.6 MB today. Each mission's card points at its own log; the set of cards is the history.

## 5. Taking one: the shutter

One shutter, one act, on every view. No mode switch.

| In front | The shutter takes |
|---|---|
| Any view | A postcard, as now |
| A flight chart or any view with a ship's route selected | The same postcard, with the route pointer filled in by itself. Its back offers **Ride this route** |
| A journey playing or just finished | The postcard of where it ended, with the travel part that got it there |
| Any card afterwards | On its back, one row: **Arrive by** Cut, Zoom in from (a level), From another card, Along the route. Then the four dials already designed: Stops, HUD, Words, Pace |

Which HUD elements show is the card's own view choice (the camera bar's HUD list). When the HUD shows during travel is the travel part's dial. A card with a travel part wears a small play mark, and the wall can filter to them.

## 6. Dropped on a channel

1. The drop sends the card as today's send, with its travel part.
2. Each screen shows the card's stamp at once with one line of progress, and works out the levels or the track it needs. Cold, the Grand Zoom needed 16 to 22 seconds for its upper levels when last timed (7 Dec, RTX 4070); kept results will shorten a second showing.
3. Each screen reports ready. The Switchboard card shows a light per screen and a **Play** button. Play starts every screen of the channel together; Go on at a stop moves them together, as the Grand Zoom design already has it.
4. A screen that is not ready when Play is pressed does not hold the table: it fades to each stop as the others reach it (the reduced-motion form) and joins properly when it can.
5. Freedom during play is Watch. At the end the card's own freedom applies.
6. Knowledge is the role's, as for any send: a journey never starts above the level the role knows, and a ship or leg the role does not know is not drawn.

## 7. The history of spaceflight

The Sol today pack gains one set, "Missions", one card per craft with a log worth riding: the flight chart framed on the whole route, the route pointer, "along the route", stops at each event. Opening Apollo 11's card and pressing play rides it from launch to splashdown with its real dates and source marks. The pack's 79 placeholder stretches (RS3b) draw as stated joins, as they do on the chart today.

## 8. Packages

| Package | What | Needs |
|---|---|---|
| TL1 | The contract: travel part on the card, route pointer in the record, "from another card", checks and size limits | PR 1151 merged; best done with the Bookmark to postcard rename |
| TL2 | Flight chart as a postcard screen; shutter fills the route pointer; card back draws legs and events from the log | Camera bar build |
| TL3 | The ride: the player sweeping the date along a track, stops from events | TL1, TL2 |
| TL4 | "Arrive by" row on the card back (this is GZ10's card half) | TL1 |
| TL5 | Channel drop: ready lights, Play, the late-screen fallback (GZ10's players' half) | TL1, PV send |
| TL6 | Sol today "Missions" set | TL3 |
| TL7 | Sending outside: the one-flight clip, the Send rule | TL1 |

No kernel change is expected and no golden moves: the kernel's `flight_track` and flight log are read as they are.

## 9. Questions for Alex

All nine answered yes by Alex, 13 Dec 2026. The same day he asked for the spaceflight history to be its own pack that requires the Solar System pack (today it is `sse.sol-today`, already separate from the built-in `sse.base-sol`, with no requirement declared); that split is with the coordinator, and the "Missions" set of section 7 goes in whatever that pack is then called.

1. **Not a special type: a postcard with an optional travel part.** Recommend yes.
2. **On screen the word is "Travelogue"** for a postcard that travels (a play mark on the card, a filter on the wall); everything is still a postcard. Recommend yes.
3. **The route's facts stay in the flight log; the card points at them.** A copy of one flight goes in the card only when it is sent outside its campaign or pack. Recommend yes. The other way (always copy the route into the card) makes two homes for the same facts and grows every card.
4. **The history of spaceflight is a "Missions" set in the Sol today pack**, one card per mission, not one card holding everything. Recommend yes.
5. **A dropped travelogue waits for ready lights and one Play press**, rather than starting by itself on each screen as it becomes ready. Recommend yes; add "play when ready" as a tick on the card later if you want hands-off wall screens.
6. **A late screen joins by fades rather than holding the table.** Recommend yes.
7. **A ride sweeps only that screen's date, never the campaign clock.** Recommend yes.
8. **Longer shows are sets of cards in order, never a script inside a card.** Recommend yes.
9. **A course being planned is kept as the flight computer's inputs and solved again on opening.** Recommend yes.
