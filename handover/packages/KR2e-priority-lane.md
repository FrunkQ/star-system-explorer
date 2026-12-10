# KR2e: the kernel queue's priority lane

Track KR (kept results), thread "Build the one kept-results store", 8 Dec 2026. Brought forward from after KR2c's second
part at the coordinator's ask: `tests/ui/editing.e2e.mjs:141` (the held-value pause not shown in 20 s) had gone red on
unrelated PRs (1061, 1093). The flaky-tests thread traced it to the one kernel worker taking asks first in, first out:
a held value's answer (open a scratch branch, set the value, read the system on it, discard it) queued behind every
background read the Solar System had asked for, and on a slow runner those passed 20 s.

## What it does

- The session's queue (`#serial`, `#picture`) is now three lanes, taken in order whenever the kernel is free: asks a
  person is waiting on, every other ask in its turn, then picture reads. Each lane keeps its own order, so nothing that
  relied on order changes; picture reads still go behind everything, as before.
- `session.urgently(f)` (on `ViewSession`, optional): the asks `f` makes go in the first lane. Between them the kernel
  waits up to `URGENT_HOLD_MS` (50 ms) for the next one before taking other work, so a background read never slips in
  between a scratch branch's steps. The running ask is never interrupted: the longest wait is the one ask already
  running.
- `resolveWith` (the held value's exact answer, reach.ts) runs through `urgently`.
- Asks made by other code while an urgent run is open also go in the first lane (the session cannot tell callers apart
  across an `await`). They still keep their order there; the cost is only that they too jump the queue.

## Checks

- `packages/ui-contract/test/urgent-lane.test.ts`: with one background read held in the kernel and two more queued,
  the held value's five asks run between the first and the second, back to back. Seen red with `resolveWith` calling
  the scratch resolve directly (the asks ran after all three reads), green with the lane. A second test: order holds
  with no urgent run.
- `picture-queue.test.ts` and `sky-behind.test.ts` (pictures behind everything) still pass; svelte-check clean.
- No kernel change, no golden moved.

## Not done

Writes (edits, undo) stay in their turn: moving them ahead of queued reads would change what those reads see. Other
interactive reads (a click's card) can use `urgently` when a trace shows them waiting.
