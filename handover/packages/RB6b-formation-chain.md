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
- `sse_flow::code` is the one helper for code blocks (a stage, its ports, reading and writing records). The climate's stages use it too; the next engine's should.

Tests, `sse-formation/src/stages_tests.rs`: the flow gives the engine's whole record bit for bit, for a lone star and a pair with two discs; the classic block does too; the engine's row matches the flow; Jupiter and Saturn's great rhythm. `sse-kernel` `code_blocks_tests.rs`: the kernel runs the flow for a system it made and counts the same worlds.

## Not done

- An edited chain (a stage taken out, or Accrete wired in) shows its own numbers but does not make the app's systems: the engine calls its functions, not the flow. The same holds for the climate.
- Under a changed constant the code blocks report that they cannot follow, as the climate's do.

## Speed

SPEED
