# DL5: the web's galaxies found once for every time step

Outside contribution, 28 Dec 2026. Speed only, on the CPU: every galaxy is the same to the bit. No golden moves, no epoch.

## What changed
Moving the cosmic web through time read a new cube at each step, and each read found every halo in it again. The haloes do not depend on the time: only their mass then, and how far they have moved, do. That was 19 parts in 20 of the work.

- `web_light.rs`: `cube_haloes` finds a cube's haloes; `cube_galaxies` weighs, moves and lights them at a time.
- `cosmos.rs`: stage `web.cube_haloes` in the one kept-results store (`sse-kept`). Its record is the cosmology, the web's and the haloes' settings, the seed, the universe, the smallest halo wanted and the cube: facts, no address, and not the time. The galaxies on the fine strands use the same ones when they ask for the same cube.

A 100 Mpc cube's 19,000 haloes weigh about 25 MB in the store, which drops the least used first as always.

## Evidence
- `a_cube_of_strands_comes_on_the_lane` (`gz15_tests.rs`) now reads one cube at two times and both ways of moving it: found once, used twice, and the tests' store works each reuse out again and compares.
- Old crate against new on main 381906365, outside the repo: a 100 Mpc cube at four times and a grid of 33,000 estimates, 16.4 MB of text, the same to the byte.

## Timings
Apple M1 Pro, 16 GB, macOS, native release build, quiet machine. This change alone, on main 381906365.

| 100 Mpc cube | Before | After |
|---|---|---|
| its galaxies at another time | 13.8 s | 0.3 to 0.5 s |
| the first time | 13.8 s | 13.6 s |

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

## Joined to main, 30 Dec 2026 (by Alex's project, after review)
PR 1443 had changed the same loop in `web_light.rs`. The join keeps both: `cube_haloes` finds its cells through one cache (`cell_above_with`), and `cube_galaxies` works out each mass's estimate as it is first read (`Estimates::work_out`). Old kernel against new on main d08caade, natively: a 100 Mpc cube at three dates and on the strands at two answers with the same text; another date took about 4 s before and 0.1 s after (x86-64 Linux).
