# MS4: "Fly it", a plan's ships on the map

"Fly it on the map" on Mission scenarios puts the plan in front, with the figures as they stand, on the map. "See them leave" goes there on the day after the first ship leaves. "Take them off" brings the pack's own flights back. Commands: `scenario_fly` and `scenario_unfly`. The Moon plan flies too: six stores, 65 tanker flights, the lander, and Orion, which goes along with it and brings the crew home.

- The flights are written by `packages/ui-contract/src/scenario-flights.ts`, from op `fleet_plan` asked with `days: true` (which day each tanker flies, to which store; which ship is filled where).
- They go in the campaign as a small pack of its own, `campaign.flies-<pack>-<scenario>`, holding ordinary logs, crews and launch rows. So it is saved with the campaign, players' screens read it, and flying again replaces it.
- `provides.other.flies` names the pack and plan it stands in for, the figures it was flown with, and what of the source's it leaves out. `withFlown(packs)` gives readers one pack with those flights in place of its own. Roll call, the chart and the ground read through it. A new reader of a pack's logs should too.
- Where ships start, wait and land is each step's `flying` record in the pack, written by `scripts/starship-to-mars/build_timeline.py`.

## Joining main (29 Dec, after PR 1439)

- Starship to Mars is written again from both sides: one Starship V3 from `sse.spaceflight-parts`, dates from March 2027. The V3's exhaust is a little faster, so the first plan pours 14,203 t (was 14,220) and the growing base 32,424 t (was 32,443). Launches are the same: 193 and 334.
- `scenario_open` opens the screen on one plan, by its id or `pack/id`; the plan buttons go through it, and a pack's own page can (track PP).
- The body card needs no `withFlown`: a flown plan's pack has its own index, catalogue and models.

## Checks

- `packages/ui-contract/test/scenario-flights.test.ts`, with a real kernel: for all three plans, and with changed figures, the count over the written logs gives the plan's own launches, tankers, stores, people and tonnes, step by step; the kernel holds every log; on the real Solar System each ship is on its course halfway across.
- `fleet_tests.rs`: the flights by day are the totals told apart, and no store pours before it is fed.
- `tests/ui/scenarios.e2e.mjs`: fly a changed plan, find its ships on the chart, put it back; the same for the Moon.

## Two older faults, fixed here

- A jump that changed the screen and the date together lost the date. The ruler that goes away stops the clock from its teardown, where Svelte reads values from before the change, and `setRate` wrote the whole clock back. It now writes only the rate (`workspace.svelte.ts`).
- Ships could stay off the chart after a jump in date. When one round of logs landed, the next was chosen for the date it was asked at, not the date in view (`ships-feed.svelte.ts`).

## Traps

- A `burn` in a log needs `dv_m_s`, or the kernel skips the whole log.
- `Place.screen` is the shell's short name ("system"), not the instrument's id.
- A browser check that a ship is "named on the page" passes on the plan's own screen: look for `[data-ship]` and that the plan has gone.

## Owed

- Boosters and the stacked rocket are not drawn for a flown plan: the ship, tanker or store starts on its own. Launch counts are right.
- The Moon's landing place, near Mons Mouton, is ours, and a flown landing is not flown again for a new load (as in MS2).
- Flying two plans of one pack at once shows both, and their pads are shared.
- Making your own plan, by hand or with Orac, and changing the window or road.
