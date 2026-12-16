# RB0 and RB1: the Rust-laws ledger, held laws, and the repeat box

Track RB (`handover/status/physics-debt.md`). Design `handover/design/SSE4-physics-debt-and-repeat-blocks.md`,
accepted by Alex 15 Dec 2026 23:18 UTC ("Yes to all five recs"). Built on main `c3a035d3`.

## Why

The 15 Dec sweep found that about 59 Rust functions doing physics outside any block had been added since 7 Dec, while
only 15 blocks were added. The cause is that a block holds one formula and cannot loop. So every law that sits in a loop
over a map, a march or a settle was written in Rust, with only its numbers put in a pack. Nothing stopped that.

## RB0: the gate and held laws

- `scripts/audit-rust-laws.py` (tests `scripts/test-audit-rust-laws.py`, seen red on a new law, a grown ledger and a
  second law in a file) lists every non-test Rust function that calls `sse_core::math` (exp, ln, pow, sqrt, sin and the
  rest) and runs no block. Ledger `handover/packages/rust-laws.txt`: **1,073** today. Per file the count may not grow. A
  rename inside a file is accepted (`--shrink` records it). It runs in `scripts/check.sh` and in the CI ledgers job.
  Not scanned: tests, and sse-core, sse-formula, sse-flow and sse-logic (the block machinery and the pinned maths).
  Plumbing is marked `// plumbing: <why>` in the doc comment or the body. An **owed** line
  (`path::function owed RB2 2026-12-15`) may be new against the base: the coordinator grants it, only for named
  functions on a branch that predates the gate. The first is the east-west climate branch's map-wide sums, owed to RB2.
- `sse_physics::law(id)` returns a `Law`, a block held for a loop: `run1`, `run_into`, `run_vec`. It is the block in
  force (its settings, a GM's working). `Atom::eval_into` is new, with a default that calls `eval`. Formula blocks
  override it to run with no allocation (`Compiled::run_into`, `Parsed::run_numbers_into`). `InForce` keeps its
  settings as a list, so it no longer makes one per call.
- `law_tests`: every number block in the library gives the same bits as the door at six spreads of inputs (more than
  500 runs compared), refusals match, and an edit in force reaches a held law. Seen red with one output nudged by 1e-15.
- Speed (release, `sse.climate.equilibrium_temperature`, 2 million calls): Rust 38 ns, held law 119 ns, door by name
  180 ns (204 before). The design's soft target is 2 times hand-written Rust in a loop, and we are at about 3. The rest
  is the closures' `Result` per step, zeroing the memo, and the sheet constant read per call. That is for later, and
  never gated.

## RB1: the repeat box

`crates/sse-physics/src/repeat.rs`. A `RepeatDoc` names a law (any number block) and gives a feed for each of its
inputs, by port name. The feeds are `each` (a field at this cell), `whole`, `carried` (an output at the previous step
of a march, with a `start`), `neighbours` (a weighted sum over a named rule), `gather` (sum, mean, min or max of a
field over the cell's set, at the start of each round) and `seed` (a uniform number from the seed, round, cell and
feed number). `outputs` maps law outputs to fields. `over` is `cells` (the grid's visiting order) or
`{ "march": order }` (each path step by step). `until` makes it a settle (watched field, tolerance, most rounds), and
the `Outcome` says whether it settled. Fields read and written update in place in visiting order (Gauss-Seidel).

- The plumbing supplies a `Grid` (cells, visit, neighbour rules with weights, march orders, sets) and `Fields`
  (fields, wholes, seed). Every name is checked before running. A law that takes lists is refused.
- The documents live under the new `provides.other` key `repeats` (`pack-contents.json`: by id, physics, read by the
  kernel, no floor until RB2 ships the first). They are read through the settings door (`Repeats`, in the kernel's
  `settings_door::READS`, so a pack whose repeats do not read is refused by name). `sse_physics::repeat(id)` gives the
  one in force.
- `repeat_tests` use a test pack of three formula laws on top of base-physics:
  - a settle gives the bits and the round count of a hand-written Gauss-Seidel sweep;
  - running out of rounds says so;
  - a march over two paths gives the hand march's bits;
  - each gather op matches a hand gather bit for bit;
  - seeds repeat for a seed and differ for another;
  - an edit to the law (a different formula in its pack) reaches every cell;
  - refusals name what does not fit;
  - a later pack's repeat replaces an earlier one by id.
  Seen red with the neighbour sum, the mean and the march start each nudged (4 of 7 tests failed).

## Not done here

- No physics moves yet. RB2 (climate) waits for the east-west climate PR, which owns `sse-climate` tonight. RB2 also
  gives the `repeats` key its floor in base-physics.
- The load check parses repeats. It does not yet check each one against its law in force, so that check happens when
  the repeat is built at run time.
- The block editor does not show repeat boxes yet. A GM edits the law inside today; the loop's document is pack data.

## Recipe for a builder

1. Write the local law as a formula block in `packs/base-physics/formulas/<family>.json` (regenerate pack.json as
   BE3 says).
2. For one call, use `sse_physics::run`. For many, hold it with `sse_physics::law(id)` at the top of the stage.
3. For a loop over a map, path or time, write a repeat document under `repeats` in the pack. Build the `Grid` and
   `Fields` in Rust (that is plumbing), then `sse_physics::repeat(id)?.run(&grid, &mut fields)`.
4. Run `python3 scripts/audit-rust-laws.py --shrink` when a law leaves Rust.
