# HP3: there and back, drawn

Alex, 28 Dec 2026, on the picture of one hop: "that last diagram the hop ui in diagram view shwing boost burns", "and fuel
usage - nice... and getting back?! always an option", "and cargo chnages".

## What it does

- **The Hop panel draws each trip** from the side, to one scale both ways: thick where the engines burn, dotted where it
  coasts, with the moments they stop and start. A pointer over it reads that moment (time, height, speed, push, mass).
- **A bar for the tanks**: burned going, burned coming back, left at the end, and the room over it.
- **Getting back is always answered**: with no place chosen, how far it could go and still get back; with one, whether it
  gets back, on what the trip out leaves, and if not how much more to put in.
- **Cargo each way** has its own figure. The trip out leaves its load there and takes the other aboard.
- **Go and come back** puts both trips in the flight log at once, with a stay between them.

## How

- `sse-nav/src/hop.rs`: `fill_both` (what to put in for both, the reserve kept at the end of the second) and `reach_both`.
  The cheapest slopes are looked for once and again near the answer, and the search between flies by slopes already chosen.
- `plan_hop` takes `back_cargo_kg` and then answers with `back`, `fill_back` or `reach_back`. The way back is flown over the
  same ground the other way about, on the ground's own turning, and is judged at the place it left.
- The panel asks for the way out first and shows it while the way back is worked out.
- `ui-contract/src/hop-picture.ts` places the lines (every figure is the kernel's); `voyage/src/HopPicture.svelte` draws them.

## The wait

A strong ship 418 km over Mars, 20 t going: the two asks took 48 s in the engine file on the test machine, and take 4.5 s.
A small lander on the Moon: 15 s, and 1.7 s.

| What it was | What was done |
|---|---|
| The 240 heights on the way each gathered their tile afresh (15 s of a trip's 20), and so did a site's 33 | `Atlas::heights`, the reader made for paths; the same heights to the bit, and landing checks gain it too (`site.rs`) |
| Every search for a burn began with one of hours | It begins with one that would leave the world, and is only longer where that falls short |
| Every slope's burn was searched for from nothing | It begins beside the last burn that did |
| Ten looks closing in on the best slope | The top of the curve through the best three, twice |
| Each new load, and the way back, looked at every slope | They begin at the slope of the trip already worked out |
| Asked how far, a ship that can go anywhere tried every slope | One slope that reaches the far side and stops is enough |

Fuel figures moved by less than 0.2%, some up and some down: the search stops at another point of a
flat top.

## Not built

- Trips on a timetable, again and again.
- Fuel put in at the far end. A place with its own tanks is a hop there and, once filled, a hop back.
