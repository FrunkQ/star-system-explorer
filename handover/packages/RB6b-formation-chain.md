# RB6b and RB6c: slow orbit changes are blocks, and formation is a chain

Follows `RB6a-formation-laws.md`. No answer moves: `contract.jsonl` and every area golden are bit for bit the same. New files only: a reach golden for each new block.

## Slow orbit changes (RB6b)

`crates/sse-formation/src/secular.rs`, 18 owed lines, all paid (Rust laws 866 to 848):

- **7 formula blocks** (`sse.secular.`): stretch and tilt as Poincare's amplitudes and back, a world's weight in the modes, one neighbour's pull on another, and the time two rhythms take to line up.
- **7 code blocks** for the long sums and matrices (the Laplace coefficient, a ring's pull on a stretched or tilted orbit, a world's own rates, the modes, the step forward, how far an orbit can reach). Their working is Rust; what they take and give is on show and anyone may wire them.
- Marked `// plumbing:`: reading a table, the matrix solver, splitting a size and a direction in two.
- The fourth-order series the tests compare with moved into the test file.

## Formation as a chain (RB6c)

- `pipeline::run` and `FormationHistory::form` are now one function for each stage. The engine calls them directly, so it costs nothing; each is also a code block (`crates/sse-formation/src/stages.rs`, `sse.formation.`): inheritance, stars, disc, growth, upheaval, leftovers, hand on, early life, heat, gather, read system. Classic Accrete is one more block, to wire in place of growth to leftovers.
- The flow `sse.base.system-formation` (new pack `packs/base-formation`, in the app's opening stack) wires them in the engine's order and gives seven numbers: stars, worlds, giants, moons, worlds thrown out, the heaviest world and the widest orbit. Ask it with `world: {system}` for any generated system; it runs from what that system was formed from. An authored system was not formed, and it says so.
- The engine's row in `starts::ENGINES` names the blocks.
- Records pass between the stages whole (see Kernel size).
- `sse_flow::code` is the one helper for code blocks (a stage, its ports, reading and writing records). The climate's stages use it too; the next engine's should.

Tests, `sse-formation/src/stages_tests.rs`: the flow gives the engine's whole record bit for bit, for a lone star and a pair with two discs; the classic block does too; the engine's row matches the flow; Jupiter and Saturn's great rhythm. `sse-kernel` `code_blocks_tests.rs`: the kernel runs the flow for a system it made and counts the same worlds.

## Not done

- An edited chain (a stage taken out, or Accrete wired in) shows its own numbers but does not make the app's systems: the engine calls its functions, not the flow. The same holds for the climate.
- Under a changed constant the code blocks report that they cannot follow, as the climate's do.

## Speed

Timed in the browser engine as in RB6a, two rounds each in turn, every answer the same bits. Middle times in milliseconds, before all of RB6 and with RB6b and c (measured before records were handed on whole, which only the chain does):

| What it makes | Before | After |
|---|---|---|
| Star systems with their discs | 594 | 581 |
| Whole systems, all stages | 634 | 566 |
| The violent years | 1,900 | 1,547 |

The machine's swing is about 15 per cent, so this is level.

## Kernel size

The first version added 0.83 MiB to the browser kernel (22.61 to 23.44; the limit is 25). All of it was a reader and a writer for each of formation's records, since the climate's pattern turns a record into flow values and back at every block. `Val::held` hands a record on whole instead: the block that made it and the next one share it in memory, and only the engine's own blocks can open it. The kernel is then 22.78 MiB, 0.07 over RB6a's 22.71. A block that others should read into (`sse.formation.read_system`) gives numbers. Use `held` for an engine's own records, `from_serde` only where a person may wire a field.
