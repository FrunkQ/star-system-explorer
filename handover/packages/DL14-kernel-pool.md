# DL14 (experiment): a pool of kernels behind one

Outside contribution, 31 Dec 2026. Kept-results design 3.7 (KR4). An experiment to decide on, not a finished package. No golden, limit or test loosened. True view: its worlds and sky arrive sooner, with the same numbers.

## How it works
- **The master** is the picture kernel (DL13). The first kernel, which answers clicks and edits, is as it was. The master holds the universe and the one kept-results store. Where a read would work out something slow that it does not keep, it writes the stage's whole record down as a job; the half-made answer is thrown away. When the jobs are in, it runs the read again and finds them kept.
- **Workers** are the same build with the same physics and no universe. They start when there is work and close after 30 s with none. A desktop that has a picture kernel today (8 GB reported, not a phone or tablet) gets up to four of them, by its cores; every other device is as before. `?kernels=n` sets the number of kernels in all, for trials: 1 alone, 2 with the picture kernel, more with workers.
- **Jobs:** a world's envelope, a ground tile, one part of the stars, glow, galaxies or nebulae.
- **What runs beside what** (`Queue::next`). A job exists only once its record can be written: no tile before every world's envelope is in. A tile also needs its world's atlas, which stays on the kernel that made it; the other tiles wait for that kernel unless enough wait to be worth making it twice.
- **Writes** still go to the first kernel and then the master, in one order, and no read starts before the writes asked ahead of it. A write doesn't wait for reads already with workers. A read that is waiting then is answered for the changed world, as a picture still queued behind an edit already is.

## When a kernel stops
Most will stop for want of memory, so nothing is tried again on another worker. Built on DL13's hand-back (PR 1549).
- **A worker** (a trap, an uncaught error, an exit in Node): it says `crashed`, is closed so its memory comes back, and is not replaced. Its job goes back to the picture kernel, which does that one job itself; the other jobs stay with the workers left. With none left the picture kernel works alone, as today. A browser sends no event for a worker that ends without an error, so that case would not be seen; no cause for it is known short of the whole tab ending.
- **The picture kernel**, in an ask or while it files a worker's result: every ask waiting on it fails, its worker says `crashed`, and the first kernel answers what was left (`#oneKernel`). Ending its worker ends the pool's workers too.
- **The whole tab** running out of memory is beyond this. The pool's own share is the 0.6 to 0.9 GB below; only desktops that report 8 GB have it.
- Tests: the scenarios below.

## Why the answers cannot differ
- A result is filed only if the worker, from the record it received, works out the very key the master asked for: same build, physics, constants and record. Anything else is refused and the master works that job out itself.
- A key covers only what a record writes down, and some fields are laid on and never written: a star's `afar`, `drawn` and `pushed`. So a record is sent only if it comes back from the wire the same in every field (`crosses`), and a worker checks its result the same way. Found by running `afar_tests` through the pool: before this check a star in a closed shell was drawn bare.
- The master files results by key, so neither the order they come in nor the number of workers reaches an answer.
- Notes of which flow last ran for a world (`flow_starts`) are made as a side effect, so each job brings its own back. Without that a pool would have reported less than one kernel does.
- Known limit: two reads at different dates in flight together may note those dates in the other order. Only `flow_starts` shows it.

## Changed on the way
- **Dates cross in seconds.** The job records hold `at_s`. An atlas's date lies on its thousand-year grain, so it goes to whole seconds and back as the same double (tested on 200,000 dates). `sky_from_here` and `sky_glow` now work out a missing date themselves, in one place.
- **One list of a tile's channels** (`Tile::channels`) in place of the three there would have been: its weight in the store, its packing, and its way back from a worker.
- `audit-old-shapes.py`: 3,273 sites to 3,262, ledger shrunk.

## Evidence
**Scenarios, each compared with one kernel's answers:**

| Where | What |
|---|---|
| `pool_tests.rs` | jobs finished in random order, lost, refused and re-asked between edits (four seeds); a store too small to keep anything; one job shared by two asks, done once and lost to both; a star in a closed shell |
| `pool.test.ts`, real workers | two of three killed in the middle of jobs; a master that stops while filing a result; new physics loaded while reads wait on workers; an idle pool closing and starting again |
| `picture-kernel.test.ts` | a pooled picture kernel stopped with two worlds in hand |
| `kernels.e2e.mjs`, the built app (new, in CI group 1) | 1, 2, 3 and 6 kernels, before and after an edit; 3 with the one worker stopped |

**Whole suites:**
- Changed crates, one kernel: 1,361 pass, 0 fail.
- The kernel's suite with every read through a pool of two (`SSE_POOL=2`): 959 pass, 3 fail: `a_quick_survey_and_a_full_one_share_the_envelope`, `a_step_inside_the_grain_keeps_every_worlds_atlas` and `every_reader_reads_one_atlas_per_world`. They count work done in the kernel's own store, which is what a pool moves elsewhere. CI runs them on one kernel, where they pass.
- Contract and worker tests: 19 pass plain, 19 pooled. Interface tests: 3,363 of 3,363 plain and pooled. No golden changed.
- The 168 other browser tests (all but `listen`, which asks for the microphone), on the graphics card: 138 passed at once. Of the 30 others 11 had been started wrongly and pass, 15 pass as CI runs them (software drawing), and one showed the fault below. Of those 15, six still fail on the graphics card, on plain main too: `placed-secret`, `postcard-press`, `run-through`, `stepper`, `system3d` and `weather-light`. `making` and `stand-over` fail on plain main on this Mac too, and so does `star-gallery` with its graphics card.
- **Found by `between-stars`, and fixed:** a sky that someone waits for is read in turn with clicks, and the pool's first version asked for its eight parts at once, so a click waited for all eight (up to about 4 s) where main makes it wait for one. Parts are now asked together only behind clicks. `sky-behind.test.ts` holds it.

## Timings
Apple M1 Pro (10 cores), 16 GB, macOS.

| Kernel alone, native | One | 2 workers | 4 | 7 |
|---|---|---|---|---|
| Open the Solar System | 0.71 s | 0.50 | 0.35 | 0.38 |
| Earth's globe | 2.57 s | 1.97 | 1.92 | 1.91 |
| All 38 worlds' globes | 33.7 s | 19.4 | 11.1 | 8.0 |
| Stars to 5.5, 8 parts | 33.2 s | 20.1 | 11.5 | 10.4 |
| The glow, 8 parts | 41.4 s | 24.1 | 14.8 | 13.5 |

The table above was taken before the join to main of 31 Dec (DL13 in it). The app, after it: Chromium on the graphics card, the Solar System open, runs taken in turn, other programs running.

| The app | Two kernels, as main | With four workers |
|---|---|---|
| The sky's 50 parts | 7, 9 and 8 in after 110 s | all in at 80 s; 42 in at 80 s; all in at 89 s |
| 72nd world picture read in | 70, 76, 71 s | 52, 55, 56 s |
| 100th | 84, 88, 83 s | 61, 69, 68 s |
| Tenth, while Mars is edited every 3 s | 9.3 to 9.4 s | 10.1, 10.7 s |
| World pictures in those 34 s | 34 to 40 | 42, 43 |
| Longest wait for an edit | 0.10 to 0.27 s | 0.28, 0.31 s |
| Page memory, most seen | 1.4, 1.5, 3.2 GB | 2.2, 2.4, 3.8 GB |

- The third figure of a row was taken on the last code, on a quieter machine. Why both sides then held more memory was not looked into.
- Sky reads never fill every worker: one place is kept for a world. Without that the sky was in at 63 and 71 s, but the 30th world came about 6 s later than on two kernels.
- Landing on Mars, from the press to the ground (software drawing, in turn): 5.6, 5.8 s on main, 4.8, 5.4 s with the pool.
- **A window hidden behind another:** macOS gives its page only the slow cores. The same landing then took 41 and 45 s on main and 41 to 63 s in seven runs with the pool, as more threads share those cores.
- The first edit after the orbit's strip opens can wait about a second for the first step of its sweep, on the first kernel. Main has that too.

## Left alone, and why
- A system opened with no worker running gains nothing: starting one costs what it saves (1.05 s alone, 1.16 s with four, in Node).
- One globe gains little: its atlas is one job.
- A campaign with a structure round a pinned star reads its skies on the picture kernel alone, as today. Send what is laid on if that proves slow.
- Not split further: the atlas itself, and the density of stellar remains behind the first star read of a place (2 to 5 s).
- The kernel file is 23.06 MiB, 1.94 under the limit. The pool was 0.50 MiB of it before the join.

## Joined to main, 1 Jan 2027
- Alex chose to merge it switched on, as sent (up to four workers on a desktop that reports 8 GB).
- Two mends for main's memory fix (MEM1): `Store::file` files a worker's result with its stage's `HANDED_OVER`, so a tile from a worker leaves the store before an atlas does, as one worked out at home; `AtlasAsk::epoch_gyr()` stays gone.
- Measured after MEM1 in Node on a 4-core cloud machine, one run each, every answer the same: the grounds of all 38 worlds of the Solar System took 84 s on one kernel and 56, 41 and 37 s with 2, 3 and 4 workers. The whole process peaked at 1.1 GB and 1.8, 2.1 and 2.4 GB. Not measured since MEM1 in a browser.
- Next: `WantLoader` reads one thing at a time, so it never fills the pool; a job can't be dropped or moved up; `scene_node` is not a job.
