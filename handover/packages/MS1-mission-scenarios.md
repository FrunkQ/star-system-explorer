# MS1: mission scenarios, read only

A pack carries a plan as `provides.other.scenarios` (`sse.scenario/1`): words, two worlds and step ids. `packages/ui-contract/src/scenario.ts` counts everything else from the pack's launch rows, logs and crews. The screen is `packages/shell/src/scenarios/`; it is on the system's list only while a pack carries a scenario. The Starship to Mars pack brings two, written in `scripts/starship-to-mars/scenarios.json`, and its front page offer opens them.

## Checks

- `packages/ui-contract/test/scenario.test.ts`: a made-up pack with each trap beside its rule, seen red with four of the rules taken out; the Starship plans at 193 and 334 launches, 14,220 and 32,443 t poured, against totals its own script works out.
- `tests/ui/scenarios.e2e.mjs`: front page offer, figures, distance curve, a press on a date, and a phone's width.

## Traps

- A log's `launch` events count a ship and its booster: count the launch rows.
- The campaign holds the Solar System under an address of its own, never the pack's `u:sol/sys:sun`: find a world with `worldHere`.
- A front page offer with more than six `how` lines is left out without a word. The Starship pack had eight.
- Ids in a store pack sit in its own namespace (`fan.`).

## Owed

- The players' ledger went from 20 stills to 21 for this screen, on Alex's yes (28 Dec 2026, card cmsg_01GfHXPYo5jriztTyorb19BHHkVprWGEysBNs113YdPyDy). Draw it live for players once its figures can be changed.
- Dark theme not looked at on this screen.
