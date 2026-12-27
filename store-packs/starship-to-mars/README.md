# Starship to Mars: the timeline (unofficial)

Free (Alex, 27 Dec 2026; ruling row `handover/decisions/0020-rulings-during-the-build/2026-12-27-starship-to-mars-pack.md`). **Not** built into SSE4. Alex publishes it himself. Not affiliated with or endorsed by SpaceX or NASA; no logo, photograph, video or drawing of theirs is used.

SpaceX's published plan for Mars, flown as a dated schedule on the real Solar System. Set the clock anywhere from May 2026 to November 2035 and each ship, tanker, depot, booster and base is where the schedule has it.

- Everything is written by `python3 scripts/starship-to-mars/build_timeline.py` (`--check` in `scripts/check.sh`, `--facts` prints the totals). Never edit it by hand.
- **Needs** `sse.base-sol` and `fan.starship-to-mars-craft`.
- **Marks**: *recorded* was flown (flights 12 to 16, 2026). *Planned* was announced (the propellant transfer in early 2027). *Estimated* is our own guess, which is every day after that.

## What it shows, in story order

1. **2026**: the third Starship flies, reaches orbit and is caught.
2. **March 2027**: one ship fills another in orbit for the first time (announced for early 2027; the day is ours).
3. **August to December 2028**: from Texas and Florida, thirty tanker flights fill three depots. Six tankers go up, come home belly first and go up again.
4. **8 to 12 December 2028**: five ships leave for Mars, 100 t of machines each and nobody aboard. **July 2029**: they land, 220 days later.
5. **August 2029**: a fuel works starts on buried ice.
6. **October 2030 to February 2031**: twelve pads in Louisiana, 119 tanker flights, twenty ships. **August 2031**: the first twelve people land.
7. **January 2033**: the first ship comes home, on fuel made from Mars's air and ice. **September 2033**: it lands in Louisiana.
8. **Spring 2033**: forty-eight people take the quick road (178 days) and twenty cargo ships the slow one (about 274).
9. **May to November 2035**: our own Mars-only ship goes back to Earth orbit, beside what the published ship would need.

## Is it possible? What the sums say

| Question | Answer here | From |
|---|---|---|
| Propellant in orbit for one ship with 100 t | about 555 t, five to six tankers of 100 t | the craft pack's weights, and the push each course needs |
| Can it stop at Mars? | Yes, at 6.3 to 7.6 km/s, if it steers by rolling; at a fixed tilt it crashes or skips away | the app's own landing |
| Propellant to land 100 t | about 54 t, lit about 2.5 km up, at 3 to 4 g | the same |
| Propellant to come straight home with 20 t | about 770 t for the published ship, 670 t for our Mars-only one | the push off Mars, one stage |
| Making 770 t on Mars | about 170 t of methane and 375 t of ice; about 1,000 kW running for 400 days, or 400 kW for 1,000 | NASA's 2024 study, scaled |
| From the Sun instead | about 34,000 m² of panels on an average day at 40° north, nothing at night, and a dust storm can take nine tenths of it for weeks | Opportunity's and InSight's own readings |

## Where it differs from what SpaceX has said

- **Later.** Five ships in the first window, about twenty in the second and a hundred in the third are numbers SpaceX has given for earlier years. We fly five and twenty one window later, and twenty where it says a hundred.
- **Depots.** To send twenty ships in under a fortnight takes seven depots, because one holds enough for only two or three ships.
- **Pads.** At a hundred ships a window, twelve pads would each fly every day or so for two months. SpaceX's own page says more than ten launches a day.
- **The first crew home** waits until January 2033. The chance in November 2030 is too soon for the fuel.

## Not here

- The Moon. Artemis comes before Mars in SpaceX's own order; this pack tells only the Mars story.
- Real people. The crews are seats, not names.
- Money. Every flight keeps its days, tonnes, propellant and where that came from (`stop` and `burn` events in each log), so that a later economics engine can read them.
- Pressing a button to move propellant between two docked ships. The schedule books each transfer at one instant; the app is gaining the button separately.
