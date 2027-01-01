# DL16: how much runs at once follows the machine

Outside contribution, 1 Jan 2027, on top of DL14. Only how soon pictures are there changes. No Rust, no fact, no golden. True view: a close world is drawn less finely only where the person says the graphics card has under 1.5 GB.

## The rule (`packages/ui-contract/src/at-once.ts`)
- **Kernels:** one under 8 GB, on one core, on a phone, or where the browser does not say. Else two (DL13), and workers for the second: at most the cores less three, at most what keeps the page within a quarter of the machine's memory (2.2 GB the page, 0.3 GB a worker), at most four, as six filled the sky no sooner (DL14). Before, it went by cores alone from 8 GB up.
- **Graphics card:** 24 pixels of heavy work a thread in one draw; one background picture at a time for every 512 threads and every 1 GB, three at most (a giant's folds, its traced still, the sky's strands); a quarter of its memory for baked worlds. Not measured yet and nothing entered: as before.
- **The sky's strands** (DL4) were one draw a part whatever the card. They are now drawn a few rows at a time where the card is small, and added in the same order.
- **Browser tests** (`tests/ui/lanes.mjs`): a lane for every four cores and 4 GB. A test starts beside another only while the memory free has averaged 2 GB over the last five minutes. `--lanes` overrides both.

## What can and cannot be read
| | In the page | In Node (the test runner) |
|---|---|---|
| Cores | `navigator.hardwareConcurrency` | yes |
| Memory in all | `navigator.deviceMemory`: a power of two; 16 on this Mac in Chromium 153. Not in Firefox or Safari | yes |
| Memory free now, or lately | no | `process.availableMemory()`, sampled every 10 s from the start of the run |
| Graphics threads | no. Worked out from the speed probe's march: 2,089 here, against the M1 Pro's 2,048 | not used |
| Graphics memory | no | not used |

So in the page free memory is left out, and the card's memory counts only when entered. Browsers that still report 8 GB at most get two kernels on any machine; the setting overrides that.

## Settings
More › Performance, "At once": kernels (from the next time the page opens), graphics threads, graphics memory. Auto by default, kept on the device. `?kernels=n` still wins. A players' page has one kernel and only the graphics settings.

## Measured
Apple M1 Pro (10 cores, 16 GB, 2,048 graphics threads), macOS, Chromium 153 on the graphics card, other programs running. One run each.

**The page told it is on a smaller machine** (this one at 100, 75, 50, 25, 10 and 5%; never under one core, or the 2 GB one kernel's page needs, so 5% is the same as 10%). The Solar System for 60 s. The cores themselves were still all there:

| Told | Kernels | 30th world picture | Pictures in 60 s | Sky parts | Peak memory | Share of its memory |
|---|---|---|---|---|---|---|
| 10 cores, 16 GB | 6 | 31 s | 70 | 41 | 3.26 GB | 20% |
| 7 cores, 12 GB | 4 | 31 s | 44 | 25 | 2.57 GB | 21% |
| 5 cores, 8 GB | 2 | 34 s | 61 | 7 | 2.29 GB | 28% |
| the same by the old rule | 4 | 31 s | 79 | 6 | 2.70 GB | 33% |
| 2 cores, 4 GB | 1 | 44 s | 43 | 11 | 1.92 GB | 47% |
| 1 core, 2 GB | 1 | 34 s | 48 | 7 | 1.96 GB | 96% |

Pictures and sky parts share the workers, in an order that varies from run to run. A browser would say 8 or 16 GB for 12. At 2 GB even one kernel's page nearly fills the machine: this rule cannot help there.

**Really on two slow cores** (`taskpolicy -b`), 16 GB, 75 s: six kernels did no more than two (6 pictures and 1 sky part each), took 1.69 GB against 1.18, and held another request up to 14.6 s against 10.0. One kernel: 4 pictures, 2 sky parts, 0.99 GB, 14.1 s.

**The strands of the sky** (the kernel's own tables, universe `g3`, from the Sun's place, WebGPU). The sums are the same to the last digit at every size, on WebGPU and WebGL2. The last two columns are worked out, not measured: this card's time for a draw, over the card's share.

| Card | Draws a part | Whole map here | Longest draw on such a card | Drawn whole, as before |
|---|---|---|---|---|
| 100% | 1 | 0.48 s | 60 ms | 60 ms |
| 75% | 1 | 0.48 s | 80 ms | 80 ms |
| 50% | 2 | 0.51 s | 63 ms | 120 ms |
| 25% | 3 | 0.62 s | 104 ms | 240 ms |
| 10% | 8 | 0.66 s | 103 ms | 600 ms |
| 5% | 16 | 0.92 s | 144 ms | 1,190 ms |

The measured draw includes reading it back, a few milliseconds that do not grow on a smaller card, so the smallest cards' figures are too high.

**Graphics memory entered:** 16, 12, 8, 4, 1.6 and 0.8 GB give 3, 3, 3, 3, 1 and 1 background pictures at once. With Earth filling the view, entering 0.8 GB saved nothing (0.87 GB against 0.86): a world is baked at 100 MB there, and only the finest, 400 MB, is over the limit.

One browser test with all it starts held 1.2 GB (`perf`) to 4.6 GB (`globe`).

## Checks
On `f998e10bd` (DL14 with main 977744ed3 joined), macOS: `scripts/check.sh`'s steps: clippy clean, 3,247 Rust tests pass, none fail, 40 ignored; only `build-shade-blocks.py`, `build-float-blocks.py` and `build-galaxy-light-blocks.py --check` fail, as on plain main on this Mac. `ui:check` clean, 3,504 interface tests and the kernel client's 19 pass. Browser tests on the graphics card, all pass: `kernels`, `perf`, `strand-light` (also with software drawing), `stirred-folds`, `stirred-gpu`, `ladder-gpu`, `globe`, `body-pictures`, `between-stars`, `ground-built`, `hold-grounds`, `journey`, `players-ships`, `earth-spin`. The other browser tests were not run.

## Not done
- Players' own pages still run one kernel, and the Rust tests (`sse-each`) and `contract.test.ts` still go by cores alone: they hold little.
- The processor's load: Chromium's Compute Pressure tells a page of it, not of memory.
