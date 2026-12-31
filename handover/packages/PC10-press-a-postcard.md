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
  "beautiful!" of them (31 Dec 01:07), so the whole History set is in that look (sol-today 0.8.6).

### A flight that stays by one world
- `route-near.ts` reads it round that world: the log's own orbits through the kernel's clockwork (`orbitsAt`), a moon
  called at as where the moon is, courses as their recorded track less the world's place. `homeOf` says which world, or
  none. One that turns out to go farther than `NEAR_M` is drawn round the Sun instead.
- A world over a tenth of the picture is drawn at its true size with the route passing behind and before it, seen from
  the map's own eye; a small one is drawn larger, as on the other cards.
- The side chosen is the day side with most of the route in front. The craft is lit from the same side.
- The climb to orbit and the fall from it are not drawn: "Launched" stands where the orbit begins and "Landed" where it
  ends, with those dates, not over the launch pad or the runway.
- Juno, Dawn and Webb have their own models (spaceflight-parts). A flight's log can name what it is drawn as in
  `craft-designs.json` by its own id: Falcon 9 flight 20 is the rocket ("rocket:"), Apollo 11 the whole craft.
- `FLOWN_BY` is 2026: Starship V3 has flown, so our made-up lamps are off it.
- Webb's log stopped 13 hours out. `scripts/spaceflight/webb_transfer.py` works out its month to L2 under the Earth and
  the Sun together, through Horizons' places for 26 Dec, 1 Jan and 1 Feb. The size and time of MCC-2 are from memory.
- Dawn's log had no stop at Vesta or Ceres, so its card ended at Mars; the arrivals and the leaving are in it now. Our
  Solar System has no Vesta: the picture draws a dot, and between arriving and leaving it a plain turn round the Sun
  (`roundTo`), not a recorded track.
- A small picture of one world keeps the giants' faces as they were read (`faces_as_read`): drawn for its own date, the
  view threw every giant's face away for the next, and Saturn came out grey and ringless about half the time.
- The lunar module's steerable dish is on its right shoulder, and the probes are under every foot but the ladder's.
- The set's faces: `node scripts/build-missions-set.mjs --faces` (needs the built shell), about ten minutes.

## A picture picked along the way
- While a card's route is ridden, **Use as its picture** makes the view in front the card's front and where a press on
  it opens (`picked` on the card; the command `postcard_picture`). Name, route and ride stay. The ride waits there.
- Of a pack's card, the campaign keeps its own copy; the pack's is left alone.
- The card's back says which front it has, and can go back to the whole route. "Go there" still plays the journey.
- A card that zooms in from a level has no route to pick along: it opens where the zoom ends, as before.

## Also mended
- In the Shipyard a craft pressed before the first ship's record came was replaced by it (seen on a loaded machine;
  `ShipBuilder` now remembers what it began with).

## Checks
- `tests/ui/postcard-arrive.test.ts` (rules), `tests/ui/postcard-press.e2e.mjs` (`--pack`, `--cards a,b`, `--all`): each
  card's place, instrument, date, ship and camera, one Undo, and the pack's page.

- `tests/ui/postcard-route.test.ts` (which world, day side, what is hidden, a picked picture), `tests/ui/ride.e2e.mjs`
  (picking one on the ride, pressing it, the whole route again).

## Not done
- Cards of one moment that carry their own flight, and a campaign's own ships that stay by one world (only a pack's log
  gives its orbits to the picture so far).
- Dates on a route picture are Gregorian, not the campaign's calendar.
