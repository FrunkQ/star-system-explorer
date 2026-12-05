# CM5 part 3: parallel staging (boosters beside a core)

Track CM. Design: `handover/design/SSE4-compound-ships-design.md` section 6.5 ("Parallel staging... the same sum with a blended exhaust speed over the engines firing in that burn, weighted by mass flow"). Built 4 Dec 2026 by the thread "Build the Flight HUD" (with TV6 and TV16 part 2), after CM5 part 2. Track status: `status/compound-ships.md`.

## The block

`sse.ship.blended_exhaust` in `packs/base-physics/formulas/ship.json`: v_e = (F_a + F_b) / (F_a / v_a + F_b / v_b), the total thrust over the total mass flow of two groups of engines firing together, cited to Sutton and Biblarz 2017 section 4.7. With one group off it is the other's own exhaust speed. More engines fold in one at a time (the kernel calls it once per engine). Two worked examples run on load (2666.67 m/s for 1 MN at 4000 m/s beside 1 MN at 2000 m/s; one group off). No new kinds (`ship.thrust`, `ship.exhaust_speed`).

## The read

`staging_dv` stages may carry `beside`: boosters (each a construct, or `dry_kg` and `propellant_kg`) that light with the stage, with `thrust_n` on the stage and every booster. The burn is cut into phases, each until the next engine empties: its exhaust speed from the blend block over the engines still firing, its Δv from `sse.ship.stage_dv`, and an emptied booster dropped before the next phase (unless `drops: false`). The core drops after its own burnout. The stage's row lists its `phases` (seconds, engines firing, exhaust speed, masses, Δv, dropped) and names `blend_block`. Engines side by side without a thrust, or with no exhaust speed, are refused, naming the fix. A booster with boosters of its own is refused. Stages with no `beside` are worked exactly as before.

## Checks

`boosters_burn_beside_the_core_and_drop_when_empty`: a 2 MN core and two 3 MN boosters worked by hand: the first phase's length (the boosters' propellant over their flow), its blended exhaust, the masses at each phase to 1 part in 10¹², the boosters' 20 t dropped, the core alone after, and the sum. Keeping the empty boosters to the end costs over 100 m/s. No thrust is refused. Area `compound-budgets` gains the same case through the API.

## Goldens

Area `compound-budgets`: one new line. Reach: `tests/golden/reach/G/sse.ship.blended_exhaust.txt` (follows, reads nothing). `contract.jsonl` and `time.json` do not move (no new op). Reach ledger: `staging_dv` stays `quiet`: both of its blocks read no constant. `packages/contracts/src/generated/Request.ts`: `thrust_n` and `beside` on a stage.

## Not yet

- Crossfeed (boosters feeding the core's engines) and throttled engines: each engine burns at its full flow here.
- `ShipNav::dv_m_s` (sse-nav) is still the rocket equation in Rust (from CM5 part 2's list); moving it moves the route planner's goldens.
- The sequence (CM6) will call `staging_dv` per step.
