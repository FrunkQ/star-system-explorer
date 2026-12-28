# DL3: the slow drift of orbits does no sum twice

Outside contribution, 28 Dec 2026. Speed only, on the CPU: every grown system and number is the same to the bit. No golden moves, no epoch.

## What changed
All in `sse-formation/src/secular.rs`, where the slow (secular) change of a system's orbits is built.

- **Two Laplace coefficients are summed together** (`laplace` now takes two turns j): both sums run over the same 1,024 points and took the same power at each. The block `sse.secular.laplace_coefficient` still answers with one.
- **Each pair is asked once**: the coefficients read only the ratio of the two orbits, the same from either side. The ratio comes from a block that can be edited, so the first answer is used again only where the ratio is the same to the bit.
- **`jacobi` stops at a sweep that changes no bit**, where it always ran 60. A sweep reads only what the last one left, so once one changes nothing, no later one can.

No store of kept answers was added: `sse-kept` is the one cache, and this needs none.

## Evidence
- `secular_once_tests.rs`: 306 orbit ratios (0, 1 and the near-touching among them), the two together against each apart: same bits. 400 matrices of 1 to 9 worlds, stopped against all 60 sweeps: same bits.
- Old crate against new in separate processes, outside the repo: the upheaval golden, 1,500 random systems through `Secular::new` and `Secular::linear`, and the 315 systems of the solar patch grown whole: 12.3 MB of output, the same to the byte.

## Timings
Apple M1 Pro, 16 GB, macOS, native release build, quiet machine. This change alone, on main 381906365.

| | Before | After |
|---|---|---|
| the upheaval golden's run | 1,385 ms | 415 ms |
| growing 315 systems, processor time | 40.7 s | 14.0 s |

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
