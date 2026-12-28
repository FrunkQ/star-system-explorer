# DL8: the quick estimate's galaxies grown without what it does not read

Outside contribution, 28 Dec 2026. Speed only, on the CPU: every estimate is the same to the bit. No golden moves, no epoch.

## What changed
The first look at the web's galaxies grows 1,232 sample galaxies for the quick estimate (GW2). Each one worked out the same table of dates again, and ended with a rotation curve, a shape and its arms' history, which the estimate never reads.

- `galaxy.rs`: `evolve_feeding` is now two steps: `grow`, a galaxy's life step by step, and what is read off how it ended. The steps themselves are untouched.
- `estimate.rs`: calls `grow` alone, with one table of dates for them all.
- `rust-laws.txt`: `evolve_feeding`'s line is now `grow`'s, where its maths went. The count is the same.

## Evidence
- Old crate against new on main 381906365, outside the repo: a 100 Mpc cube at four times and a grid of 33,000 estimates, 16.4 MB of text, the same to the byte.
- The suite's galaxy tests go through both steps, unchanged.

## Timings
Apple M1 Pro, 16 GB, macOS, native release build, quiet machine. This change alone, on main 381906365.

| | Before | After |
|---|---|---|
| the estimate's table | 6.4 s | 5.2 s |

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
