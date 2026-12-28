# MS2 and MS3: changing a plan's figures, and the Moon

On the Mission scenarios screen each figure is a slider with its mark, where it comes from, and what a quarter less or more does to the launches. Moving one works the plan out again. The pack is not changed, nothing is saved, and "Put it all back" returns to the pack's own flights. The same is open to agents as the commands `scenario_set` and `scenario_reset`. Design: `design/SSE4-mission-scenarios-design.md`.

- The sums: op `fleet_plan`, `crates/sse-nav/src/fleet.rs`. One new block, `sse.ship.boiled_away`.
- The plan a step was made from is written by `scripts/starship-to-mars/build_timeline.py`; the figures by hand in `scenarios.json`.
- The Moon (`fan.first-base-on-the-moon`): a trial landing, two people, three ships of machines, then four people. 79 launches, 65 of them tankers. The lander is filled in Earth orbit and pushes Orion to the Moon, as in NASA's plan of October 2026. Orion's own rocket is counted as a launch.

## Checks

- `fleet_tests.rs` in sse-nav, and `the_figures_give_the_flights_back` in the kernel: the op gives back the pack's 193 and 334 launches, every tanker and store, and fuel within 2 t.
- `packages/ui-contract/test/scenario.test.ts` and `tests/ui/scenarios.e2e.mjs`: moving a slider, the command door, putting it back, the Moon plan, phone and dark theme.

## Traps

- More fuel from each tanker does not always mean as few tankers as division gives: a store that would run over is left short, or another is added.
- A figure's value is read from the first place in `moves`. A new place that should not keep its ratio needs a figure of its own.
- A day is `sse_core::sheet::DAY` and `constant("day")`; `audit-matter.py --closed` refuses a typed 86400, even in a block's examples.

## Owed

- Landing fuel for another load is scaled by weight from the 100 t landing, and the screen says so. It is not flown again.
- Changing the window or the road (MS4 with NAV, which counts a braking burn at Mars).
- The Moon lander's weight is the craft pack's guess.
