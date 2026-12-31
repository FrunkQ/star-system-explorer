# Starship to Mars: the timeline (unofficial)

Free (Alex, 27 Dec 2026; ruling row `handover/decisions/0020-rulings-during-the-build/2026-12-27-starship-to-mars-pack.md`). **Not** built into SSE4. Alex publishes it himself. Not affiliated with or endorsed by SpaceX or NASA; no logo, photograph, video or drawing of theirs is used.

SpaceX's published plan for Mars, flown as a dated schedule on the real Solar System. Set the clock anywhere from March 2027 to November 2035 and each ship, tanker, depot, booster and base is where the schedule has it.

- Everything is written by `python3 scripts/starship-to-mars/build_timeline.py` (`--check` in `scripts/check.sh`, `--facts` prints the totals). Never edit it by hand.
- **Needs** `sse.base-sol`, `sse.spaceflight-parts` (the third Starship as it flew) and `fan.starship-to-mars-craft`. **Goes well with** `sse.space-centres`, which draws the pads that stand today in Texas and Florida, and `sse.sol-today` (History of spaceflight), which has the real flights of 2026.
- **Journeys** (`postcards.json`): four of the flights as postcards that ride their route. Each points at its flight log and copies nothing. Written by `node scripts/build-missions-set.mjs --pack=starship-to-mars`, which lists them.
- **Marks**: *planned* was announced (the propellant transfer in early 2027). *Estimated* is our own guess, which is every day after that.

## What it shows, in story order

1. **March 2027**: one ship fills another in orbit for the first time (announced for early 2027; the day is ours).
2. **August to December 2028**: from Texas and Florida, 33 tanker flights fill three depots. Six tankers go up, come home belly first and go up again.
3. **8 to 12 December 2028**: five ships leave for Mars, 100 t of machines each and nobody aboard, on legs. **July 2029**: they land, 220 days later.
4. **August 2029**: a fuel works starts on buried ice.
5. **October 2030 to February 2031**: twelve pads in Louisiana, 125 tanker flights, twenty ships. **August 2031**: the first twelve people land.
6. **January 2033**: the first ship comes home, on fuel made from Mars's air and ice. **September 2033**: it lands in Louisiana.
7. **Spring 2033**: forty-eight people take the quick road (178 days) and twenty cargo ships the slow one (about 274). Nineteen of them are the fourth Starship, with 200 t each: 98 tanker flights fill the lot, because its tankers bring 200 t at a time.
8. **May to November 2035**: our own Mars-only ship goes back to Earth orbit, beside what the published ship would need.

## Is it possible? What the sums say

| Question | Answer here | From |
|---|---|---|
| Propellant in orbit for one ship with 100 t | about 570 t, six tankers of 100 t | the craft pack's weights, and the push each course needs |
| Can it stop at Mars? | Yes, at 6.3 to 7.6 km/s, if it steers by rolling; at a fixed tilt it crashes or skips away | the app's own landing |
| Propellant to land 100 t | about 55 t, lit about 2.5 km up, at 3 to 4 g; 1 t of it is for the legs | the same |
| Propellant to come straight home with 20 t | about 800 t for the published ship on legs, 675 t for our Mars-only one, 900 t for V4 | the push off Mars, one stage |
| Making 800 t on Mars | about 173 t of methane and 390 t of ice; about 1,040 kW running for 400 days, or 415 kW for 1,000 | NASA's 2024 study, scaled |
| From the Sun instead | about 35,000 m² of panels on an average day at 40° north, nothing at night, and a dust storm can take nine tenths of it for weeks | Opportunity's and InSight's own readings |
| Does the plan still close with legs? | Yes. Six legs weigh 5.6 t, which adds about 15 t in orbit going out and 25 t made on Mars for the way home; both fit easily in a 1,600 t tank | NASA's rule for landing gear |
| Why wrap the depots? | Wrapped, all of them lose about 1,600 t over the four campaigns: 14 tankers' worth out of 266 flights. In bare steel one depot would boil off about 35 t a day, and its tankers bring at most 22, so it would never fill | the sum below |
| What does the bigger Starship (V4) do? | A ship with 200 t for Mars takes about 890 t: four to five of its own tankers. That is about 25 tanker flights for each 1,000 t landed, against about 65 with the third | SpaceX's table of versions; its empty weight is our guess |
| Can V4 land 200 t? | Not on its three thick-air engines: they are too weak for the weight, and it hits at 78 m/s. On six of its nine engines it lands on about 94 t | the app's own landing |

**The depot sum.** 0.1% a day, wrapped, is the published figure for a simple insulated depot in orbit (NASA and ULA give under 0.1%, and under 0.05% for a better one). For bare steel: 1,000 m² of wall takes in 35% of the sunlight that falls on it and 19% of the Earth's warmth, about 110 kW in all, and a kilogram of the mixture takes 278 kJ to boil. It is an estimate of ours; the app does not yet work boil-off out for itself.

## Adding it up

Each launch in `catalogue.json` says what it was for (`purpose`: tanker, store, cargo, crew or test), its step of the plan (`step`) and the craft it sent up (`construct`). Every `stop` in a log carries the same step in `journey_id`, with `home-2033` and `home-2035` for the two trips back. What boils away in a depot is a `vent` stop just before each ship draws on it. Count launches from the catalogue, because a ship and its booster each log one, and count only one side of each transfer.

## Trying other figures

Mission scenarios (in the app's list for the Solar System) opens on these plans. Each step carries the figures it was worked out from: weights, exhaust, pushes, what a tanker brings, what boils away. Move one and the app works the launches out again; the pack is not changed. The Moon plan's pushes are round figures from Whitley and Martinez 2016 (https://ntrs.nasa.gov/citations/20150019648), and its first landings follow NASA's page of October 2026 (https://www.nasa.gov/missions/artemis/nasa-partners-accelerate-lander-development-for-2028-moon-missions/). What follows them is our guess.

## Where it differs from what SpaceX has said

- **Legs.** A SpaceX spokesman has said the very first ships may land with none, on the skirt. We give every one legs.
- **V4 on the third trip.** SpaceX has announced the ship but no date for it.

- **Later.** Five ships in the first window, about twenty in the second and a hundred in the third are numbers SpaceX has given for earlier years. We fly five and twenty one window later, and twenty where it says a hundred.
- **Depots.** To send twenty ships in under a fortnight takes seven depots, or ten bigger ones for V4, because one holds enough for only two or three ships.
- **Pads.** At a hundred ships a window, twelve pads would each fly every day or so for two months. SpaceX's own page says more than ten launches a day.
- **The first crew home** waits until January 2033. The chance in November 2030 is too soon for the fuel.

## Not here

- Flights to the Moon until you fly them. "A first base on the Moon" is a plan on the Mission scenarios screen: press "Fly it on the map" there and its ships go. Any plan whose figures you have changed can be flown the same way.
- Real people. The crews are seats, not names.
- Money. Every flight keeps its days, tonnes, propellant and where that came from (`stop` and `burn` events in each log), so that a later economics engine can read them.
- Pressing a button to move propellant between two docked ships. The schedule books each transfer at one instant; the app is gaining the button separately.
