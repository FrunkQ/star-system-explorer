# BC2: formulas compiled when they load (equation blocks audit, ruling 3)

Thread "Check equation blocks are truly editable", 29 Nov 2026. Design: `design/SSE4-equation-block-design.md` 8B (the
fallback). Ruling: `decisions/0020-rulings-during-the-build/2026-11-29-equation-blocks.md`, question 3.

## What it does

`sse_formula::compiled` turns each checked formula into a tree of closures when it loads (`Parsed::compiled`).
`run_numbers` (the physics blocks' path) and `run` (the Equation block's) use it; `walk_numbers` keeps the walk down
the parsed steps, which is what the compiled form is held to. Each step calls the same `sse_formula::number` in the
same order, so results are the same bits and refusals the same words; a choice works out only the side it takes,
an `and` or `or` stops when its answer is known, and a line is worked out once and only when needed. Which inputs
were read is kept as one bit each, and only turned into a list when the Equation block asks for it. A formula with
more than 64 lines or inputs (none today) runs by the walk.

## Speed

All 222 base formulas at their first worked example, 2000 times each, release build on the cloud container: the walk
571 ns a call, compiled 331 ns (1.7 times faster). Measured with a throwaway test that was not committed (no wall
clock in the repo). Most of what is left is the `Result` and the outputs `Vec` per call.

## Checks

- `sse-atoms` `compiled_matches_the_walk`: every base formula compiles, and over more than 5000 cases (worked
  examples, each input scaled by powers of ten, signs flipped, zeros) the compiled form and the walk give the same
  bits or the same refusal. Absolute count, not a ratio.
- `sse-formula` `compiled_guards_like_the_walk`: `if x > 0 and ln(x) > 1 then ln(x) else 0` at x = -1 gives 0, not
  a refusal.
- Seen red: with subtraction compiled as addition the base formulas refuse to load (their worked examples fail); with
  `and` working out both sides, the guard test fails.

No golden changed: the bits are the same.
