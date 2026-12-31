# TL8: a postcard that flies its landing, and journeys in the packs

Thread "Put journeys in packs as travelogues". Alex, 31 Dec 2026 12:08: "we have journeys in ABH (the landing drop) are
[they] NOT in [the] save file as a travelogue postcard - how does a user recreate? same with other packs (PHM) which have
[journeys]".

What was found: a landing's card kept its site, hour and craft but nothing flew it; Another Bug Hunt and Hail Mary held
stills only; For All Mankind and Starship to Mars held flights and no postcards. Only the History of spaceflight had rides.

## A landing on a card
- `travel.ends: "landing"` was in `sse.approach/1` from the start and nothing played it. "Arrive by" on a card of a landing
  site now has "Fly the landing"; one that zooms in or starts at another card can end with it ("Then fly the landing").
- It is played where every landing is: `go(to, true)` marks `workspace.landing_site.fly`, and the Land screen starts the
  descent once the hour is set, what stands there is read and the way down is planned. No way down: the page stays and
  says why. The descent is the kernel's own each time; the card keeps no copy of it.
- A postcard taken on the way down is one that flies its landing.
- Nothing waits for its end yet: `travel` answers when the flight is started. Players' screens get the card as a cut.

## A pack's landing in anybody's campaign
- The ground is this campaign's own, so a pack's landing comes down on the thing its set is measured from (its first, the
  pad), wherever that was put, and a set that asks for a storm is landed at with the climate's own next storm overhead
  (`stormOverhead`, up to 240 days on). With none in reach it is the card's own date.
- Another Bug Hunt 0.2.5: "The landing drop". Its front is the film's own instrument picture over the pad. The how-to
  now says Go to Samsa, how to play the drop and how to keep a landing of your own.

## Journeys from the packs' own flights
- `scripts/build-missions-set.mjs --pack=for-all-mankind` (six) and `--pack=starship-to-mars` (four). The flights are
  listed in the script, each pointing at the pack's log; `postcards.json` beside the pack is read by its build script.
  For All Mankind 0.1.4, Starship to Mars 0.1.2.

## Owed
- Hail Mary's voyages, after PR 1535 (the same pack file). A route card is kept to one system, so the way between the
  stars needs looking at first.
- An hour set by the slider, not one of the four quick ones, is not kept on a landing's card (as before).
- True on the PC's graphics card.

## TL9: the Hail Mary's voyages (pack 0.2.8)
- Five of her postcards ride: out to Tau Ceti (13.1 years at home, 3.9 aboard), the Blip-A coming over (96 minutes), the
  parting, the beetles leaving, and the stop, turn and flight to 40 Eridani (13.3 years, 5.2 aboard). The rides are read
  from the logs the cards already carry: `scripts/build-hail-mary-postcards.mjs --rides` writes them without taking a
  picture again, and `--check` says when one is old.
- `flight_track` now marks a leg between the stars (`star_marks`, `sse-nav/src/flightplan.rs`): setting out, a stop before
  it turns, a long coast begun, turning round to brake, arriving, each with its speed and both clocks. The card of a ship
  out there says how fast she goes.
- A ride stops the sky from filling in while the date runs (`workspace.rides`): the kernel answers one ask at a time, and
  a part of the sky (2 to 3 s in a software browser) held back every date's ship, so she never seemed to turn.
- A ride of a ship put down from a pack's postcard follows the ship put down (`aboutShip` moved the camera and not the
  route). A ride's end says what the log says of it.
- Not done: a ride of the star map itself, the ship crossing from star to star; the flight home stops where she called it
  off, so only its last minutes ride. Not looked at on a real graphics card.
- Golden: `tests/golden/areas/flying.jsonl` moves on purpose. `flight_now` gives a ship's next mark, and for one between
  the stars that is now its next change of engines, not only its arrival, as it already was inside a system. The generator epoch rises for it, as the rule asks, though no generated world moves.
