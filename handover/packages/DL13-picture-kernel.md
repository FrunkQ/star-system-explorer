# DL13: a picture kernel on desktop

Outside contribution, 30 Dec 2026. World-pictures design, section 3 option 5 and question 3 ("Yes. A picture kernel on desktop"); one of WP5's three parts. Interface code only: no Rust, no golden, no limit changes.

## What changed
One kernel answered everything, one ask at a time, so an edit waited for whatever world was being drawn. On a desktop the GM's app now starts a second kernel holding the same universe. It answers the picture and backdrop lanes; the first answers everything else.

- **Every write runs on both**, in the order the first kernel ran them (`#writeBoth`). A picture read waits for every write asked before it, so it sees what it would have seen on one kernel.
- **Reads run on one.** The op table's own test (`op_table_tests.rs`) already holds that a read changes nothing a later call can see. A stepped job stays on the first kernel alone.
- **A check on every write:** both kernels must give the same answer (type, error, event, branch, state, stack and head hashes). If they ever differ, it is logged to the console and the first kernel answers everything from then on, as today.
- **The backdrop** still waits until every other lane has been quiet for a moment, on either kernel.
- **Where:** the GM's app, when the browser reports 8 GB of memory or more and it is not a phone or tablet.

## Left alone, and why
- Phones: one kernel, as ruled. Firefox and Safari do not say how much memory there is, so they keep one too.
- Players' screens and visited postcards: they ask for few pictures.
- More than two kernels: tried on 28 Dec; the third added memory and drew worlds sooner, but the edit wait was already gone with two.
- WP5's other parts (packed tiles, no whole-system resolve per ask), and KR4's workers with no universe, which would need less memory.
- The performance readout shows the memory of the kernel that answered last, as it already does with trials.

## Evidence
- `picture-kernel.test.ts`: an edit is carried out while Earth's ground is held in the picture kernel; every write reaches both in one order; Earth's ground after two edits is byte for byte the one a single kernel gives, and so is the state hash. A picture kernel that answers a write differently is asked nothing more.
- Forced on for every interface test that uses a kernel (119 files, a local-only patch, on main 95f7d9570): the two kernels never answered a write differently. 486 pass and 7 fail, all 7 because they count the reads reaching the first kernel, and pictures no longer go there.
- On main 5e2a6c729: `ui:check` clean, `npm test` 11 and `ui:test` 3,223 pass, `check.sh` 3,151 Rust tests pass, goldens untouched. Its two block scripts, `build-shade-blocks.py --check` and `build-galaxy-light-blocks.py --check`, fail on this Mac, as they do on plain main.
- Browser tests, with the picture kernel running in the GM's app: 141 of 146 pass, and `journey` passes on the real graphics card. `foam` and `party` timed out with others running and pass alone. `making`, `stand-over` and `ladder-gpu` (its launch step) fail the same way on plain main (95f7d9570) on this Mac. `listen` was not run: it asks for the microphone.
- Test helper: `kernelAsk` (`tests/ui/nav.mjs`) sent a script's ask to the page's newest kernel, which may now be the picture kernel. It sends a write to every kernel, as the app does, and a read to the first.

## Timings
Apple M1 Pro (10 cores), 16 GB, macOS, Chromium on the real graphics card, other work running on the machine. The Solar System opened, then Mars's orbit changed, undone and redone every 3 s for 34 s while the worlds draw in the background. Three runs each, taken in turn.

| | Main | This branch |
|---|---|---|
| Longest wait for an edit | 1.44, 1.15, 1.48 s | 0.29, 0.31, 0.29 s |
| Ground reads answered in the run | 14, 13, 9 | 55, 44, 52 |
| Tenth ground read answered, from page load | 41.6 s, 42.3 s, never | 11.0, 8.7, 9.4 s |
| App open with the Solar System | 3.4, 3.6, 3.3 s | 4.3, 3.4, 3.5 s |
| Kernel memory at the end | 293, 326, 293 MB | 619, 630, 660 MB |
| Typical (median) edit | 44, 119, 77 ms | 79, 86, 106 ms |

## Joined to main, 31 Dec 2026
Changed on the way in:
- **If the picture kernel stops** (runs out of memory, say), the app falls back to one kernel. Before, the worker never answered, so worlds stopped drawing for good and nothing said why. The worker now tells the page (`crashed`, `KernelClient.onCrash`); the session asks the first kernel for what was left, ends the worker and says so in the console. `picture-kernel.test.ts` (stopped in a read, and in a write) and `kernel-client/test/crash.test.ts`. A first kernel that stops is as before.
- **`?kernels=2` on the address** starts the picture kernel on any device, and `?kernels=1` keeps one, to try it on a phone. Without it the rule is unchanged: desktops that report 8 GB.
- The performance readout's memory is that of every kernel on the page, not of whichever answered last.
- A player's copy still goes ahead of the queue (`#ahead`, new on main).

Checked again here: 120 test files with the picture kernel forced on, no write answered differently (7 fail, all counting reads on the first kernel; one more was cut off at its close, once, and passed 25 times after). A stand-in pair of kernels under 13,000 random asks: every write in one order, no read missing a write asked before it, nothing stuck; the same run goes red with the wait for writes taken out.

Cloud machine (4 cores, software drawing), the Solar System open for 50 s, one run each: what a press would wait, median 159 to 4 ms and longest 4.2 to 1.2 s; kernel memory 436 to 624 MB.
