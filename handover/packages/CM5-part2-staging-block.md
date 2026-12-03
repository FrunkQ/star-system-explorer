# CM5 part 2: the staging sum, run from a block

Track CM. Design: `handover/design/SSE4-compound-ships-design.md` section 6.5 and 13. Built 29 Nov 2026 by the thread "Build the 3D ship builder from the mock-up", after CM5 part 1. Coordinator's call (29 Nov 22:15): a cited Equation block in base-physics, with the kernel read running the block itself rather than a Rust copy (Alex's ruling in `handover/status/equation-blocks-audit-2026-11-29.md`); the core lane was given to this thread for it.

## The block

`sse.ship.stage_dv` in `packs/base-physics/formulas/ship.json` (family `sse.ship`): Δv = v_e ln(m0 / m1), one stage's burn, cited to Sutton and Biblarz 2017 sections 4.1 and 4.7. Inputs exhaust speed, the whole stack's mass when the stage lights and when its propellant is spent (new kinds `ship.start_mass`, `ship.burnout_mass`, `ship.delta_v`); no mass to burn gives 0. Two worked examples run on load (4200 m/s halving the mass: 2911.218 m/s; nothing burned: 0).

## The read

`staging_dv {stages, payload?, payload_kg?, at_s}` (`crates/sse-kernel/src/budgets.rs`). Stages are given in the order they burn, each a `construct` (its whole `construct.mass_kg` and kept `fuel.propellant_t` at that second, so CM3 and CM5 part 1 feed it) or `dry_kg` and `propellant_kg`, with `exhaust_m_s` and `drops` (default true). Stage k lights with everything still aboard, burns its propellant through `sse_physics::run("sse.ship.stage_dv", ..)`, and its dry mass is dropped when it drops; the answer is each stage's Δv, its masses at lighting and burnout and what it dropped, and the sum. The summing and dropping are bookkeeping; the physics is the block, so an edit to the block (ER3) reaches it with no Rust copy to hold equal.

## Checks

- `a_stack_drops_each_stage_as_it_empties`: three stages of round numbers and a 45 t payload; masses at each lighting and burnout to the kilogram, each Δv and the sum (12,744.95 m/s) to 1 part in 10¹²; carrying the empties instead gives over 2 km/s less. Seen red with dropping off.
- `a_stage_can_be_a_construct_read_at_its_date`: the tanker read from the universe and the record (42 t at lighting, 37 t at burnout), and a construct with no kept level refused, naming the fix.

## Not yet

- Parallel staging (boosters burning beside a core, design 6.5's mass-flow-weighted exhaust): a second block, CM5 part 3.
- `ShipNav::dv_m_s` (sse-nav) is still the rocket equation in Rust, from before this ruling; moving it onto the block moves the route planner's goldens, so it is its own change.
- The sequence (CM6) will call `staging_dv` per step and write each step to the flight log, as agreed with the ship flight thread.

## Goldens

- `tests/golden/reach/G/sse.ship.stage_dv.txt`: one new `follows` line (the block reads no constant). `packs/base-physics/pack.json` regenerated (`SSE_BLESS=1 cargo test -p sse-atoms`). `contract.jsonl` does not move: the contract runs on the frozen fixture.
- `tests/golden/time.json`: the manifest hash alone, for `staging_dv` declared in `packs/base-time` (TP4).
- Area `compound-budgets`: two new lines.
- Reach ledger (`handover/packages/ER-reach-ledger.txt`): `quiet staging_dv`. It runs only `sse.ship.stage_dv`, which reads no constant, so nudging every physics number cannot move it; the block itself is listed as `follows` with no reads.
