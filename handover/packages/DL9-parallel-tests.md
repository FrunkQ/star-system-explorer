# DL9: long tests share the cores

Outside contribution, 30 Dec 2026. Tests only: no shipped code, no golden, no limit and no time-out changes.

## What changed
`cargo test` runs its test programs one after another, and inside each one a test has one core. A test that grows 1,000 systems in a loop therefore held up everything after it while the other cores stood idle.

- **`crates/sse-each`** (new, a dev-dependency only, no dependencies of its own): `each(items, f)` works out a loop's independent items on every core and gives the answers back in the items' order, whichever core finishes first. `RUST_TEST_THREADS` limits it, as it does the tests; 1 is one after another. A failure keeps its message.
- **Formation, cosmos, small bodies, weather, kernel:** the long loops over independent systems, seeds, areas or universes use it. Where a loop carries counts, only the growing is shared out; the checks stay in the loop, in order.
- **Kernel:** six tests each ran the same 380 contract requests. They now read one run.
- **Atoms:** the tests' helper rebuilt the whole registry on every call (8,100 times in one test). It is now built once.
- **`npm test`:** the contract areas run on several workers.
- **`npm run ui:e2e`:** one browser test at a time for every four cores, so still one on a 4-core machine. `--lanes n` sets it. What a test says is shown whole when it ends.

## Left alone, and why
- Tests that check the order of looking, and tests that put a run of questions to one kernel: the order is the test.
- `pins_claim_their_share_of_the_budget`: the galaxy's reader cannot be shared between threads.
- Life and time: tried and taken out. Those programs already kept the cores busy and got no faster.
- `ui:test`: Node already runs its files side by side.
- The kernel's tests are held up by the amount of work, not by one long test, so sharing out loops gains little there.

## Evidence
- Every Rust test on main is here under the same name with the same verdict (3,066 with the ignored ones), plus two for `sse-each`.
- Formation, cosmos, small bodies, weather, kernel and atoms, main against this branch with `--show-output`: every line the tests print is the same.
- One changed character in a golden (`areas/formation.jsonl`) still fails the same test, naming the area and the response.
- With `RUST_TEST_THREADS=1` a shared loop keeps to one core.

## Timings
Apple M1 Pro (10 cores), 16 GB, macOS, on mains power, main e88eba29b.

| | Main | This branch |
|---|---|---|
| Formation tests | 591 s | 234 s |
| Cosmos tests | 223 s | 105 s |
| Weather tests | 152 s | 79 s |
| Small-body tests | 129 s | 25 s |
| Atoms tests | 76 s | 1 s |
| Kernel tests | 673 s | 629 s |
| `npm test` | 170 s | 91 s |
| 24 browser tests, one at a time and two | 844 s | 451 s |

The whole Rust suite takes 25 minutes on this branch, about 13 less than main by the figures above.

Three browser tests at once took 337 s, but `adopt` and `agents` then missed their 20 s to start. That is why it is one for every four cores.

## Checks
On this branch, macOS:
- `cargo fmt --check` and clippy pass. `cargo test --workspace`: 3,032 passed, 36 ignored.
- The script checks in `scripts/check.sh` pass but two: `build-galaxy-light-blocks.py --check` and `build-shade-blocks.py --check` fail on this Mac on plain main too.
- Typecheck, `ui:check`, `npm test` (10) and `ui:test` (3,005) pass. The harness in Node and Chromium: 380 of 380 answers identical to native.
- Browser tests in Chromium, True off, two at a time: 128 of 131. `stand-over` and `view-controls` time out on plain main on this Mac too. `foam` timed out while `for-all-mankind` compiled the `sse` tool, which was not built yet; it passes by itself and two at a time with the tool built. `listen` was not run: it asks for the microphone.
- Walks: all pass on desktop and phone in one run. `jungle-drop` is unsteady on this Mac: of four runs of the same build it stopped at its step "land" in two. It did the same on an earlier plain main. This branch does not touch the walks.

## For later
- `for-all-mankind` compiles the `sse` tool if it is missing. Building it first keeps that out of the way of a test running beside it.
