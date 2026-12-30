# DL1: the slingshot search does no work twice

Outside contribution, 27 Dec 2026. Speed only, on the CPU: every course, refusal and number is the same to the bit. No golden moves, no epoch.

## What changed
- **Bisections stop once settled** (`sse-nav/src/kepler.rs`, `settled`): `lambert` ran 200 steps and `powered_pass` 80. Once the midpoint is one of the interval's own ends, no later step can move it, so both stop there. Lambert's typical solve takes 54 steps. Every caller of `lambert` gains: routes, voyages, flight plans and flight logs.
- **The first leg is solved once** (`courses.rs`, `flybys`): it depends only on the departure and the first flight time, and was solved again for each of the ten second flight times.
- **A point that cannot win is given up early**: the cost is three burns, none below nought, so once the departure burn and the least possible arrival burn (no excess speed), or the two real burns, cost as much as the best so far, the rest is not worked out. A later point of equal cost never replaced the first, and still does not.

Not done: searching the third worlds in parallel. The browser kernel has one thread, and what is left is about 0.1 s.

## Why stopping early is exact
Let mid = 0.5 (lo + hi), and say it equals lo or hi. The step then sets one end to mid. Either that end was mid already and nothing changes, or both ends become mid and 0.5 (mid + mid) = mid. By induction every later midpoint is mid. `lambert` reads only the midpoint. `powered_pass` reads the low end, and has tested both first ends before it starts, so an end equal to mid gets the same verdict again and stays where it is. The test compares bits, so a signed zero cannot pass for its opposite; an interval closing on nought itself never settles and runs every step, as before.

The early giving up is exact in floating point too: rounded addition and the correctly rounded square root never reverse an order, so a sum with a burn left out, or with a smaller one in its place, is never more than the full cost.

## Evidence
- `settled_tests.rs`: 20,000 bisections over both callers' spans, with the root inside, at an end, outside, at nought and not a number, stopped and run in full: same bits.
- Old crate against new, outside the repo: 120,000 `lambert` calls (30,085 with no solution; near-opposite, in-line, near-parabolic, tiny, huge, zero and negative times): 0 differ in any bit. 1,000 generated plans with the search on (systems, ships, windows, drifting starts and airless points varied; a window of 0 makes every departure tie): 1,900 slingshots and 1,333 refusals, 0 plans differ as JSON.
- Old kernel against new in WASM: the five calls below answer with the same text.

## Timings
Apple M1 Pro, 16 GB, macOS, Node 26, optimised WASM kernel, best of 4 (`plan_voyage` best of 3), on main 5f9c01f13.

| Call | Before | After |
|---|---|---|
| `plan_route` with `dials` (the flight computer), Earth to Mars | 653 ms | 94 ms |
| the same, Earth to Jupiter | 635 ms | 85 ms |
| the same, Earth to Saturn | 629 ms | 88 ms |
| `plan_route`, Earth to Mars, no search | 19 ms | 11 ms |
| `plan_voyage`, Mars to the Main Belt | 139 ms | 76 ms |

Before the change the search was 97% of a plan that asked for it (native).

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
