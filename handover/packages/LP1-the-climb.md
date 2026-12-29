# LP1: a rocket's climb, from its own numbers

Alex, 27 Dec 2026: "maybe even add a launch pad so we can see a takeoff video". The film needs a real climb under it, so
the climb comes first: how a rocket leaves any world's pad, worked out from its weight, engines and shape.

## What was built

- **Nine blocks of physics**, family `launch` (`packs/base-physics/formulas/launch.json`, written by
  `scripts/build-launch-blocks.py`): thrust in air, the air's push, drag and the shape of the nose, the speed of sound,
  the climb's own rates, the steering to orbit, what orbit was reached, and how wide the jet spreads. Each can be opened,
  read and changed like any other.
- **The flight** (`crates/sse-nav/src/ascent.rs`): lights the engines, holds until they push, clears the tower, tips over,
  follows its own path through the thick air, drops each stage when it is dry, and steers the last ones to orbit. The tip
  is searched for, never typed in. Strap-ons, engines cut early for the crew's sake, and parts let go on the way
  (`sheds`) are the rocket's own facts.
- **Op `plan_ascent`** (`crates/sse-kernel/src/ascent.rs`): the rocket, the world and the place in; the verdict, the
  telemetry, the events and each dropped stage's way down out. It reads the same air and ground the landing does, so it
  works at any world.
- **A rocket that cannot lift off does not.** It lights, holds and says how much of its own weight it pushes. One that
  runs dry falls back, and says how far it got.

## Against Apollo 11

`tests/launch/apollo-11.json` holds the rocket and the flight from NASA's own Saturn V flight evaluation report.
Nothing was tuned to it. Orbit is reached 691 s after lift-off (699 s flown), and the first stage is let go within two
seconds of the real one. Two honest differences, both with the same cause: our path is the cheapest one in propellant, and
the real one was flown a little steeper for reasons of its own. The hardest wind is 13% above the flown one, and the
spent first stage falls 5% farther downrange.

Most packs quote a first stage only on the ground. Its thrust with no air follows from the size of its nozzle's mouth: the
F-1's comes within 2% of the figure in the report.

## Fudges

Four rows, `docs/fudges/0340-real-spaceflight-track-rs-tests-fixtures-flightlog/LP1-*.md`: a ship's length when nobody
gave one, the climb's working settings, the jet's gas, and how a spent stage tumbles.

## Checks

- `scripts/audit-matter.py` lists `orbit_density` in base-nav as a navigation setting, beside the landing's `top_density`:
  it says how thin the air must be before a rocket may coast, not what anything is made of.
- New contract cases are in `tests/contract/areas/launch.json`; the core golden file did not move.

## A stage that flies home

- A stage may give `keep_kg`: propellant it doesn't burn on the way up. It lets go with that much aboard, and the climb
  is planned with what is left.
- Each stage let go says how it was moving, `let_go`: height, distance, its two speeds over the ground, where its nose points,
  its mass and how much of that is propellant. A flight home (`hop.rs`, another thread's) starts from there.
- Its `track` is still the fall with no engine lit.
- Not done: no screen or build sets `keep_kg` yet, nothing works out how much a flight home needs, and the next stage
  can't light before the one below lets go, as Starship's does.

## Next

LP2 the launch pad, LP3 the takeoff film.
