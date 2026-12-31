# PC10: press a postcard and you are there; a mission's card shows its route

Thread "Make mission postcards show the journey". Alex, 31 Dec 2026:
- 00:22 "when you have a postcard, you can click on it to go to that event, that time, showing that thing from that perspective?"
- 00:26 "it's the one you have loaded, not the one direct from the store, because that has too many steps involved. But any you have in your SC4, you should be able to click on to go to that point in time."
- 00:27 "Then we ought to fast track this by clicking on the postcard picture."
- 30 Dec 23:54, of the History cards: "can this either show the oute or the vehicle completing it - maybe combined on the image so it is informative. and frame the starmap to the action."

## Pressing
- On the wall and on a pack's first page the **picture goes there**; the name under it still opens the card. One event
  (`GO_POSTCARD_EVENT`, `postcards/visits.svelte.ts`), one place that answers it (`goPostcardTo` in `App.svelte`), and
  the rules in `postcards/arrive.ts`.
- **The system is opened first** where the campaign never has: Sol, a starter, or a pack's own (`howToOpen`). Every
  campaign is its own universe, so a pack's card is re-rooted onto this one. The History set waits for Sol.
- **What the card shows and the campaign lacks** (ships in a clip, a pack's group on the ground) is asked about once:
  put it there, go without it, or stay. Put there, it is one Undo. Never unasked.
- A second card of the same pack takes the first card's ships away with it, so the Hail Mary is not in two places.
- On the ground the view stands back from the thing the card is named for, by how big its design is, looking at its
  middle; one hidden among crags is seen from the side they leave open.
- The base set's three cards name the sample's own Sol (`sys:@sn-sol`), which is read as this campaign's.
- The answer to what is lacking is a command (`postcard_lacks`).
- A camera beside a ship is asked for again until the view has the ship, and no longer once somebody touches the view.
- A card of a design on the Shipyard's stage opens that design, a pack's own included, with the card's camera
  (`BuilderScreen` never read `workspace.aim` before).

## The route picture
- `postcards/route-frame.ts` and `route-picture.ts`: the flight's drawn path, framed to it, its stops with their faces
  and dates, and the craft (`renderer/photograph-craft.ts`). `still.ts` picks it for a card that has a route.
- Cassini and Curiosity have their own models (spaceflight-parts).
- Three samples went to Alex (`sse4/handover-screens/PC10-screens/route-cards/`). He said
  "beautiful!" of them (31 Dec 01:07), so the History set is redone in that look next, in sol-today 0.8.6.

## Also mended
- In the Shipyard a craft pressed before the first ship's record came was replaced by it (seen on a loaded machine;
  `ShipBuilder` now remembers what it began with).

## Checks
- `tests/ui/postcard-arrive.test.ts` (rules), `tests/ui/postcard-press.e2e.mjs` (`--pack`, `--cards a,b`, `--all`): each
  card's place, instrument, date, ship and camera, one Undo, and the pack's page.

## Not done
- Flights that never leave one world (Apollo 11, STS-1, Falcon 9, Starship, JWST) and cards of one moment.
- Dates on a route picture are Gregorian, not the campaign's calendar.
- A travelogue card's face and arrival picked from its journey (Alex 00:31).
