# DL7: the web's noise looked up once for places side by side

Outside contribution, 28 Dec 2026. Speed only, on the CPU: every value is the same to the bit. No golden moves, no epoch.

## What changed
A place in the web is read from the 64 lattice values round it, in each octave. They were kept in a map and looked up one by one: 2,045 of 2,096 profile samples in `Web::octave` were its own lookups and sums, and 17 the noise itself. The tide at a halo reads nineteen places a fraction of a cell apart, nearly always in the same lattice cells.

`web::Cache` now remembers the last cell's 64 values in each octave. Another place in the same cell uses them as they are. The sums run in the same order.

## Evidence
- `a_remembered_cell_reads_the_same` (`g1_tests.rs`): 200 places near and far, in and across cells, each read at two depths: the same as with nothing remembered.
- Old crate against new on main 381906365, outside the repo: a 100 Mpc cube at four times and a grid of 33,000 estimates, 16.4 MB of text, the same to the byte.

## Timings
Apple M1 Pro, 16 GB, macOS, native release build, quiet machine. This change alone, on main 381906365.

| 100 Mpc cube | Before | After |
|---|---|---|
| finding its galaxies | 13.8 s | 10.2 s |

## Checks
On main 5f9c01f13, macOS, with DL1 and DL3 to DL8 together (DL2 was dropped: main now does the same):
- `cargo fmt --check`, clippy and `cargo test --workspace` pass (2,911 passed, 33 ignored).
- 58 of the 60 script checks run from `scripts/check.sh` pass. `build-galaxy-light-blocks.py --check` and `build-shade-blocks.py --check` fail on this Mac on plain main too.
- The harness in Node and Chromium 153: 380 of 380 answers identical to native. The kernel is 22.18 MiB.
- Main's browser kernel against the joined one: five flight plans, the sky's whole glow map from two places and eight asks of a 100 Mpc cube answer with the same text.
- Typecheck, `ui:check`, `npm test` (10) and `ui:test` (2,876) pass.
- 126 of 128 browser tests pass in Chromium with True off. `stand-over` and `view-controls` time out, and do the same on plain main on this Mac. `listen` was not run: it asks for the microphone.
- Every shipped walk passes but jungle-drop, which stops at its step "land" on plain main too.
- By itself on that main, this change compiles; its own full run is CI's.
