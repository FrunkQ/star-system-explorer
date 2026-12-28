# DL6: the date a galaxy falls in, without integrals whose answer is known

Outside contribution, 28 Dec 2026. Speed only, on the CPU: every date is the same to the bit. No golden moves, no epoch.

## What changed
`Cosmology::scale_of_time` finds how big the universe was at a date by halving a range 80 times, and works a 1,024-point integral at each. Every halo with a bigger neighbour asks it, and it was a quarter of the work of finding the web's galaxies.

Time only runs forward, so the integral is not needed where the answer is plain. The closed form (no radiation), corrected by what it misses, finds two places 2 parts in 10^11 apart, one checked to be before the date and one after. Outside them each halving is known; inside, it is worked as before. It stops when halving can no longer move either end. A date where that cannot be shown (before the first instants, no dark energy) takes the old road whole.

The gap is far wider than the integral's rounding, so no step is ever taken the other way.

## Evidence
- `the_scale_of_a_date_is_the_plain_bisections` (`g1_tests.rs`): 406 dates from a billionth of a Gyr to 10^6 Gyr, some out of range, in the standard cosmology and one with changing dark energy, against the plain 80 steps: same bits.
- Old crate against new on main 381906365, outside the repo: a 100 Mpc cube at four times and a grid of 33,000 estimates, 16.4 MB of text, the same to the byte.

## Timings
Apple M1 Pro, 16 GB, macOS, native release build, quiet machine. This change alone, on main 381906365.

| 100 Mpc cube | Before | After |
|---|---|---|
| finding its galaxies | 13.8 s | 9.9 s |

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
