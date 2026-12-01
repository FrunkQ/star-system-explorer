# CM16 part 1: the ship broker ("Build it for me")

Package id: CM16 in the compound ships design (section 13, "Build it for me"). This is its first part; any-angle parts, superstructure and shells come later.
Track CM (compound ships), builder thread. Alex, 29 Nov 2026: 02:04 (the spec as a plain sentence, the same questions starting "I want to build a ship"), 02:06 (free building stays: the sentence is skippable), 02:07 (a ship broker designs it for you, and you name it), 02:17 to 02:18 (feasibility from physics: a million-tonne hauler can't land, and kilometres of radiators make most ships unable to land), 02:26 (he approved the draft: a stock broker name the GM can rename, and the broker only on "Build it for me").

## What it does

- **Build it for me** (builder header, offered when the chart has a system with two or more planets) opens the broker's card. The broker is "Halvard Yards" by default. The name is an input the GM can change, kept per device.
- **The sentence:** "I need a ship that carries [t] of [what] and [n] crew from [place] to [place] [and back], with [year] parts." Places are the chart's planets, from `navFromScene`, the same list the Route screen uses.
- **The choices:** loaded which way (out, back, both), one trip or fly her again, same fuel or refuel there, fast or cheap.
- **Three buttons:**
  - **Draw her up** builds the ship.
  - **I'll build her myself** runs the same sums and sets them as the budgets on a blank build. The plan picker shows "The broker's plan".
  - **Just let me build** closes the card.
- **After drawing up**, the card says what she is: dry mass, propellant, engines, cargo room. It gives each leg's push and days with the planner's course name, then the physics' landing and take-off verdict at both ends (`ship_at_world`). It closes by asking "What will you call her?".
- **When the job can't be done**, the card says why in words and offers one-press ways out: refuel at the far end, use a later year's parts, take the cheap way, carry half as much. It never refuses a build, and free building is untouched.

## The sums (renderer `ship-broker.ts`)

1. **The drive.** The best engine flown by the year with thrust, exhaust speed, dry mass and a fuel the sheet can store all known (`brokerDrives`). The fuel comes from matching the engine's propellants to a `fuel-*` mixture on the master data sheet. Today that means the J-2 from 1967 and the SSME from 1981. Engines whose fuels have no mixture (RP-1, hypergolics) or no mass wait for those rows.
2. **The push per leg.** From the kernel's `plan_route`, asked with a probe ship: the drive's own exhaust and start push, with tanks too big to matter, so every course is listed. Cheap takes the fuel-saving order and fast takes the balanced order. The reserve is the planner's own, read back from the plan.
3. **The propellant.** The rocket equation worked backwards over the legs, with the cargo aboard on the legs it rides (`legsPropellant`). With refuelling, the tanks hold only the heaviest leg's load.
4. **The ship.** Drawn as parts, nose first: a docking port, a crew capsule or habitat sized by the base-ships crew rule, a spine with cargo pods in rings of four sized by the stowage rule, tanks in a line, and engines (one on the axis, the rest round the last tank's stern).
5. **The sizing loop.** The ship is drawn and weighed by the builder's own ledger: cited engine masses, tank walls from the kernel's thin-wall flow, kind rows, and the truss rule at the year's alloy. The tanks and engines are then resized until the ledger stops moving (0.2%).
6. **When it can't be done.**
   - If more engines are needed than fit round the stern (geometry: one on the axis plus a ring at the tank's radius), the broker says so.
   - If the propellant passes `runaway_ratio` times her mass, the sums are called runaway.
   - Either way, the ways out are offered.

The broker's own choices are pack data (`palette.broker` in `scripts/build-base-parts.py`): the start push by pace (0.1 g and 0.3 g), tank fineness 3, runaway ratio 50. They are said in words and kept in the fudge register as F-CM16-broker-choices.

## Honest limits, said in the card

- Travel on the clock (CM6) is not built, so the legs are the planner's courses, not a flight.
- A one-trip ship would drop her empty tanks, but staging (CM5) is not built, so she is drawn as one piece.
- Fit-out (legs, shields, dishes, power) is the GM's, on the builder. A drawn-up ship has none, so the landing verdict usually says she waits in orbit.
- Asteroid belts are not places yet. `navFromScene` lists planets only, so Alex's ice miner to the belt can't be asked until NAV flies to belts.
- The ship flight design proposes `can_fly` (TV14) as the one verdict op. When it lands, the broker should ask it in place of `plan_route` plus `ship_at_world`, so the builder and the flight never disagree.

## Checks

- `packages/renderer/test/ship-broker.test.ts` (5 tests):
  - the rocket equation over two legs, against a hand sum;
  - the drive by year (none before 1967, the J-2 in 1975, the SSME in 1990);
  - a drawn-up ship whose tanks match its own ledger's need within 0.5%, every part massed;
  - runaway sums offer ways out;
  - a 100,000 t hauler on 1975 engines needs more than fit (12).
  - Seen red: the ledger test caught a real unit bug (tonnes against kg/m3), and the hauler test goes red with the fit check removed.
- `tests/ui/ship-builder.e2e.mjs`:
  - Earth to Mars and back, 20 t and 3 crew, 1975: the broker draws a J-2 ship, every part has a mass, and the landing verdict appears.
  - At 100,000 t it says no and offers ways out.
  - "I'll build her myself" shows the tank budget.
- Pictures: `sse4/handover-screens/CM16-screens/`.
