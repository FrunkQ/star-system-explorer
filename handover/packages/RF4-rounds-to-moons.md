# RF4: rounds that stop at moons

Thread "Show where resources and fuel are", 1 Jan 2027. Plan: https://claude.ai/artifact/HhL1zQ5SAWMcsRXd64i6NF; the coordinator said go at 20:21 UTC, all three steps.

## Asked for

Alex, 1 Jan 2027, 19:16 UTC: "Will ships just plot their supply runs now and do their job refuelling as needed?" They could, but only between planets, and most fuel is on moons.

## Built

- **Plan.** A trip may start or end at a moon: planet to its moon, moon to moon, moon to any other planet or its moons. It coasts, burns all the way (torch) or spirals, as between planets.
  `crates/sse-nav/src/moons.rs` has the paths, `moonlegs.rs` the choice of day. Moons are kept apart from `bodies` (`NavSystem.near`), so trips between planets are planned exactly as before; no planner golden changed.
- **Fly.** The flown flight uses the same paths, so a ship burns what it was told it would. It is drawn going round the planet, in the right place beside the moon, and stays in orbit round the moon it reached.
- **Use.** A stop at a moon refuels and resupplies out of that moon. The planner looks at up to four moons on the way when a tank will not last.
  Orders on a ship's card list each world and then its moons; the voyage map lets a moon be picked. A moon's Lagrange points and high orbit are measured against its planet.
- **A shortlist** (Alex, 21:13 UTC: "Why would it consider another planet and moon if it has the resources it needs in suitable quantities and is close by. So a shortlist of no more than half a dozen?").
  When a tank will not last, the planner tries at most six places that can fill it, at most two round any one planet: the least out of the way first, then the nearest, then the easiest to climb away from.
  Before, it weighed every planet and belt on every leg. Moons are tried only if the planets on the list will not do. The ship's card names the nearest six and keeps the rest a press away.
- **Laws.** Three new blocks, editable: `sse.flight.speed_for_way_out`, `sse.flight.rise_from_low_point`, `sse.flight.clear_of_planet`.

## Checked against

- Earth to the Moon in three days: burns of 2.9 to 3.1 km/s and 0.8 to 1.1 km/s, as Apollo's were.
- Europa to Ganymede: within 3% of the textbook sum for two circles.
- Eleven trips flown burn within 1% of their plan and end within 1 m of the moon's parking orbit. Spirals Titan to Iapetus, Moon to Earth, Uranus to Titania and Moon to Mars fly.
- Tests: `crates/sse-nav/src/moons_tests.rs` (six), kernel `a_round_stops_at_moons_and_fills_up_at_one`, browser `tests/ui/resources.e2e.mjs` (Jupiter, fill up at Europa, Titan, and round again).

## Left, known

- One pull at a time, with small gaps closed in a straight line (fudge row RF4-moon-paths): Earth to the Moon flies 1% under its plan.
- No swinging past one moon to reach another, no landing on a moon, and nothing chooses its own stops (4.1).
- A moon's moon counts as its planet's.
- A coasting trip from a planet to its moon that is given longer than the slowest direct path has no answer.
- A measured moon's place is read from a date held in a double, counted from 2000. Billions of years off, a step of one second is lost, so its speed reads zero and no trip to it is found.
- A seat that reads only the chart's numbers gets planets only.
- Climbing down to a giant's air and back is not priced here. The floating stations thread does that from the parking orbit down.

Pictures: `sse4/handover-screens/RF4-screens/`.
