# Y5r: the sky read no slower for a galaxy that has torn up many dwarfs (25 Dec 2026)

Thread "Build vegetation". The PC GPU check went red on main at 8624a0d: `postcards.e2e.mjs:249`, a base set postcard not
drawn within 90 s, twice, and again on PR 1332. The run ended at 13:49 UTC, before the PC began filming at about 13:50,
so load was not the cause.

## Cause

A postcard is drawn once its whole sky is read. GH2b (PR 1323) made dwarf galaxies lose their stars as fast as simulated,
so far more of them are streams: the test universe's home galaxy has 155 strands of 8,194 beads, and a point near the Sun
read about 7,000 of them and added up about 2,750. The PC had not finished a check on main since eb42db4 (24 Dec), so it showed
only now. No kernel between the two was timed, so GH2b is named by its effect and its log, not by a bisect.

## Fix

- **The glow leaves out streams too faint to see** (`sse-sky/src/glow.rs`, `leave_out`). The faintest beads are skipped as
  long as all of them together could not add a hundredth of the light already on that sight line, shared over its steps:
  a bound, whatever the galaxy. Measured, no pixel moves by more than 0.0002 magnitudes on the postcard's sky.
- **The star counts keep what they read** (`Cache::kept` in `sse-cosmos/src/remains.rs`, `remains_kept` in the kernel's
  `cosmos.rs`). A sky is asked for in steps and eighths, and each worked the same points out again. The shapes and
  readings are now kept for the last two galaxies, by the galaxy, the physics in force and the stars' settings. The
  same bits come back.

## Measured (cloud container, wasm kernel)

| | eb42db4, last green on the PC | main 8624a0d | with this |
|---|---|---|---|
| Glow, 8 parts, universe g3 | 5.5 s | 19.6 s | not timed again after the last change (4.3 s with a tenth of the allowance) |
| The postcard's sky reads (Kestrel), replayed in Node | 45.9 s | not replayed | 48.4 s |
| The postcard, press to drawn, in Chromium | 52 s | 96 s | 55 s |

`postcards.e2e.mjs` fails at line 249 on the build without the fix and passes with it, on the software GPU. Every other
answer the postcard asks for is the same to the byte but for the generator's epoch number. Not seen yet on the PC.

The nebulae (20 s) and the brightest stars' first step (8 s) are now the longest reads.

## Goldens

One line of `tests/golden/contract.jsonl` moved, the glow of the sky (`sky_glowed`): brightness by at most 0.025%, 0.0003
magnitudes. Epoch file `2026-12-25-faint-streams-left-out-of-the-glow.md`.
