# BX6: planets round companion stars (4 Dec 2026)

Thread "Grow planets round companion stars". Design: `handover/design/SSE4-planets-in-multiples-design.md` (Alex's
rulings 2, 3 and 4 of 26 Nov 2026 in `status/binaries.md`). Owner thread of track BX's status file is "Draw binary
mass transfer and flares"; this log is BX6's record.

## What changed
- `sse-formation`: new `multiple.rs` (one recursive mechanism: the system's one disc shared down its pairs; a disc
  per star cut by every pair above it; a disc round a pair where gas lies outside its cavity; lasting ranges from the
  Holman and Wiegert blocks). `disc_params` is now the lone star's case only (its companion argument is gone; the
  fixed 2 AU line is gone). `FormationHistory.discs` lists every disc of a multiple (empty for a lone star, left out
  of the record, so lone stars' hashes are unchanged). `pipeline::run` runs growth, the violent phase and the
  leftovers on every disc (`SystemRun.others`), throws out worlds and belts where orbits do not last
  (`Upheaval::clear_unstable`, ledgers closed) and cuts clouds (`Leftovers::trim_clouds`, a new
  `solid_scattered` budget line, left out when zero). `SystemRun::host_index` and `leftovers_of` find a world's star
  and its spins.
- `sse-time`: `spec_from_run` takes the primary's worlds only; `companion_planets` gives the rest (`planet_spec`
  shared).
- `sse-surface` `bodies_of`: each world under its own star's light, every other star's added.
- `sse-kernel` `adopt.rs`: companion worlds written round their star; the facts path lights a world by its own star
  (and a moon by its planet's); clouds of every disc in `resolved_system`, a companion's carrying `host`.
- `ui-contract` `make.ts`: the preview draws each world round its own star; clouds hang on `host`.

## Fields added on widely built structs
`FormationHistory.discs`, `SystemRun.others`, `LeftoverBudget.solid_scattered` (all serde-default). Only
`FormationHistory::form` and `pipeline::run` construct them.

## Goldens
- `tests/golden/formation.json`: only the multiple systems' hashes and event counts move (each extra disc adds a
  formed and a cleared event).
- Core contract (`tests/golden/contract.jsonl`) and area goldens: every multiple system's worlds change; blessed
  after merging main (core lane).

## Tests (the formation trim and the companion light tests were seen red with their fix removed; the rest test new behaviour that main cannot show)
- `sse-formation/src/multiple_tests.rs`: lone star unchanged; a wide pair grows round both stars, each cut by the
  other, worlds inside their lasting edge, budgets closed; a close pair's main disc is round both and its worlds lie
  outside the nearest lasting orbit; a triple shares exactly its gas down the tree; the cut and the Holman and
  Wiegert limits by hand; drawn multiples of the G0 patch grow companion worlds.
- `sse-kernel/src/companion_worlds_tests.rs`: adopted, a companion's worlds are written round it and lit by it.
- `ui-contract/test/adopt.test.ts`: preview and read-back both hang the companion's worlds on it. `replay.test.ts` now compares the replay (the main disc) with the main disc's worlds.
- Updated to the design: `sse-kernel` `classify_preview` test reads a star as a body whose own segment is a star (a companion's worlds live under it).

## Browser tests
`replay.e2e`, `adopt.e2e` and `formation.e2e` count the main disc's worlds (`data-main-worlds`): the replay, the
chart's primary frame and the formation tracks show the main disc; the chart draws the companion's worlds in its
own frame (checked in headless Chromium). Make a system now says "and its companion (N round the companion)".

## Not done (BX6b)
Ageing companion worlds with their star; small bodies of other discs; quadruple draws; discs that feel each other.
