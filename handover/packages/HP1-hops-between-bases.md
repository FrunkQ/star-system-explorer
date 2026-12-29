# HP1: old landers hop between bases

Alex, 27 Dec 2026: "hoppers" like in For All Mankind; "landers"; "old ships repurposed as cargo transport on lower fule
levels i assume". So a craft standing on a world can go up, over and down at another place there, and the app says how far
it could go on what is aboard and what to put in for a trip.

## What was built

- **The flight** (`crates/sse-nav/src/hop.rs`): one burn, a coast, a braking burn to 50 m over the place, and the landing.
  It is flown with the climb's blocks and air and set down by the landing's own code; there is no new law of physics. The
  slope and length of the burn are searched for, for the least propellant. It answers three questions: `hop` (fly there),
  `reach` (how far on what is aboard) and `fill` (what to put in, with a tenth kept back).
- **Any start.** Left out, it stands on the ground. Given a height and speeds, it is already flying: a dropped booster on
  its way home is the same hop, with its own engines for the burn. The takeoff thread's `let_go` has the same fields.
- **Op `plan_hop`** (`crates/sse-kernel/src/hop.rs`): reads both places and 240 heights between them from the world's one
  height map. Where high ground is in the way it goes over more steeply, just enough to clear it. The answer names no base
  and no hazard on the record: places go in and come out as numbers.
- **In the flight log**: a new piece, `hop`, with the path it flies. `commit_flight` takes the leg `plan_hop` hands back;
  the ship then stands at the second place, with its tanks as the hop left them. Cancelling one that is already up drops
  only what was planned after it: it comes down, and what it burned stays burned.
- **Hop panel** in Voyages, for the party's ship when it stands on a world's ground: pick a place, add cargo, read the
  fuel, hop.

## How far an old lander goes

An Apollo-style lander (15.2 t full, 8.2 t of it propellant) on the Moon, one way, a tenth of its load kept back:

| Aboard | Empty | With 2 t of cargo |
|---|---|---|
| Full | 498 km | 309 km |
| Half | 180 km | 110 km |
| Quarter | 56 km | 33 km |

## Checks

- A 100 km Moon hop and one a quarter of the way round are held against the least speed there is, worked out by hand.
- What it says to put in is flown again: it lands with its tenth left.
- Mars air, Earth air, hops with and against the ground's turning, a booster flying back, and those that cannot be done.

## Fudges

`docs/fudges/0340-real-spaceflight-track-rs-tests-fixtures-flightlog/HP1-*.md`: the hop's working settings, and the turning
ground's sideways part.

## Next

- Hops for craft other than the party's ship, and a hop back and forth on a timetable.
- A booster's flight home is HP2, `HP2-a-booster-comes-home.md`.
