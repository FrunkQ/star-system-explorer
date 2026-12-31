# TL6, TL7: the Missions set, and route cards sent outside (15 Dec 2026)

Thread "Build postcards that carry routes and flights". On top of TL2 and TL3 (PR 1186). Design
`design/SSE4-travelogues-design.md` sections 4 and 7 (accepted by Alex 13 Dec 2026).

## What was built
- TL6, the Missions set. The History of spaceflight pack (`store-packs/sol-today/pack.json`) carries one postcard set,
  `sse.sol-today.missions` "Missions": one card per showcase log (a file at the top of `logs/`) with at least three
  events, in launch order. Each card's route points at the craft's whole log, from its first event to its last; it
  arrives "Along the route", stopping at each event, Stately, captions on. Nothing of the flight is in the card.
- A set kept for the pack's own world (`PostcardSet.here`, the Sun's address as the pack's logs write it,
  `u:sol/sys:sun`): its cards' world is "here", and `placeSet` puts them into the campaign that holds the pack, exactly
  as the pack's logs are held: scope and camera into the campaign's Sol, date from the route's start as the star's age.
  The shell does it where the chart holds the history pack's logs (`App.svelte`, `setsHere` in
  `postcards/sets.svelte.ts`); a pack opened from a `?spaceflight=` folder adds its sets too. Until a campaign's Sol
  has been open, the cards are not reachable.
- `scripts/build-missions-set.mjs` makes the set in the built shell, the way a GM makes one: the pack as a
  `?spaceflight=` folder, Roll call to the log's middle event, the craft followed on the Sun's chart (a flight that
  only names the Earth and its Moon is framed on the Earth instead, by the camera's Frame), Chart 3D, the shutter,
  Send, Save file; then written into the pack. `--only=<construct>` remakes one card; `--check` says whether every
  log worth riding has its card, stamp and route. About 3 minutes a card. Run after `scripts/build-shell.sh`.
- TL7, sending outside. `packForSending` asks the kernel for the route's log (`flight_log`): the campaign's own flight
  goes as a clip of its one log beside the world clip (`PostcardWorld` clip `flight`, `FlightClip`, under 100 KB,
  read leniently by `flightClipFrom`); a flight not in the record is a pack's, and the pack holding the chart's logs is
  named as needed (on the stack, or the `?spaceflight=` folder's); a route that is neither cannot go, and Send says why
  (`routeForSending`). What goes with it says so. A sent card's back lists the events from the flight it carries
  (`flightEvents`), with no kernel to ask.

## Checks
- `ui:test`: the shipped Missions set reads, every card has a stamp, is kept for the pack's Sol and arrives along its
  route; `placeSet` puts scope, camera and date into a campaign's Sol and leaves the pack's set unchanged
  (`postcard.test.ts`); `routeForSending` for the campaign's own flight, a pack's, another ship's log, neither, and
  the size cap (`ride.test.ts`, seen red with the ship check removed).
- `ride.e2e.mjs` (in CI) gains: the card sent outside names sse.sol-today for its route and carries no log; the
  Missions row on the wall, each tile with its stamp; Voyager 2's card is a travelogue reachable here, and Go there
  starts its ride.
- `node scripts/build-missions-set.mjs --check`, now in `scripts/check.sh`.

## Fudges and what is left
- TL6-F1 (CLOSED 31 Dec 2026, PC10: a card's front is its whole route with its craft): a card's front is the system as Chart 3D draws it (or the Earth and Moon), not the craft's track: the still
  tier draws no ships yet, so "the flight chart framed on the whole route" waits for ships in stills. The route itself
  is whole; only the picture is not framed on it.
- A received card (a visit) cannot be ridden: Go there is offered only for a place in this campaign, for any visiting
  card. Riding a carried flight needs "Keep this system" to hold that flight too (address mapping from the origin).
- Dawn and Curiosity were not drawn apart from their worlds on the Sun's chart at the date the script shot them (a
  launch, a landing), so their cards keep the chart's own framing of the system. Vesta is not in the Solar System
  sheet, so the chart has no Vesta for Dawn's stretch there.
- Alex uploads the pack (version bump to 0.5.0 with this set).
