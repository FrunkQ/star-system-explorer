# FU1: how much fuel to load

Alex, 1 Jan 2027: "one started heavier and was lugging fuel. there is a balance point. perhaps we can graph it", "should
perhaps be in all mission planning for leaving surfaces", and "a part of journey planning and fuelling".

## What was built

- **The sweep** (`crates/sse-nav/src/fuelling.rs`, settings `nav.fuelling`): the same launch or landing planned again at a
  range of loads, 15 to begin with, then the gaps beside each named load halved. About 25 flights, nothing random. It names
  the lightest load that gets there (`least`), the lightest that also leaves the reserve (`fill`, the one to take; reserve
  from `nav.hop.reserve`, or `leave_kg` for the next burn), the one that leaves most (`most_left`) and the heaviest.
- **Asked through the flights it weighs**: `plan_ascent` and `plan_descent` take `loads` and answer with `fuelling` in place
  of the flight, so world, site, air and craft are the same by construction. With `flights` it stops early and is given
  `flown` to go on, so a screen draws the curve as it comes and the page's other reads are not held up.
- **A landing is flown at full push and at half**, the better kept: a light craft on all its engines is too strong to set
  down gently. The load's row says when its engines were held back.
- **The graph** (`chart-grammar` `FuelLoads`, sums of where things go in `ui-contract` `fuelling.ts`): on Land, on Take off,
  and in Voyages beside each powered landing and take-off where the voyage ends, with what the ship would arrive with.

## What it costs

In the browser, on a busy four-core cloud machine: a landing 8 to 20 s for its whole curve, a climb 1 to 2.5 minutes (each
load is hundreds of trial climbs). So a landing draws by itself in Voyages and a climb is flown when asked for. No random
draws are needed: one load has one answer.

First answers, Mars crew ship, with the warm high air: Hellas needs 28 t at least and 32 t with its reserve; past about
1,440 t it is too heavy for the air to slow it, its engines brake it all the way from orbit, and it has less left. Near
the top of Olympus Mons it needs about 195 t.

A craft is flown at every load as the Land screen flies it: only the capsule where the rest is left behind, its engines
with what push this air leaves them, and its last burn late and hard where that is asked.

## Who owns what

The flights are the landing thread's. Whether a ship can fill up at a place, and with how much, is "Show where resources and
fuel are": its answer goes in as `most_kg`. Until then Voyages weighs full tanks.

## Known gaps

- Voyages names no landing site, so it is flown at the equator.
- A craft's stated landing figures are used only where its parts do not say enough, so the graph can start from another
  load than the Land screen's flight.
