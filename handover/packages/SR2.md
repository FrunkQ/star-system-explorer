# SR2: Reach it and "Could be" read one result, not the whole system

Track KR (speed). Built 7 Dec 2026 by the thread "Speed up weather and system reads", from a finding of "Fix the small
faults batch": the editing screen's "Could be: locked" took about 31 s to work out.

## Why it was slow

"Could be" runs Reach it on a scratch what-if branch: for each handle the record names (orbit, then mass), the two
ends, up to a 7-point scan and up to 12 halvings, so up to about 42 tries. Every try was a whole `resolved_system` of
the branch (7 MB of JSON before SR1, 320 kB after), and the kernel worked out the edited world's heat history each time
(about 250 ms of the 300 ms a try), although "locked" never reads it.

## What changed

- **New op `body_result {system, body, key, branch?}`** (op table, `reads`, light): one world's value at a surface
  record key (`locked`, `core.dynamo_now`, `t_surface_now_k`), exactly what `resolved_system` gives there, working out
  only what the key needs:
  - a key the heat history never changes (`sse_surface::BEFORE_HISTORY`: address, label, reference radius, gravity,
    locked, surface temperature now) reads the envelope before the history (`sse_surface::envelope_before`; the
    envelope's first pass, now one function `before_history` that `envelope_fresh` continues from, so it cannot drift);
  - another envelope key (`sse_surface::ENVELOPE_FIELDS`) reads the kept envelope;
  - any other key of the record (radiation, plumes, ground and the rest added beside the envelope) reads the whole
    system as before.
- `Kernel::on_system_line` holds the "main line or a branch read as main, with the formation run" preparation that
  `resolved_system` and `body_result` share.
- **Reach it** takes `key` (one result per try through `Session.bodyResult`) or, as before, `read` (from a whole
  resolve). "Could be" and the Reach panel's flips and figures now pass `key`.

## Times (Node, a fresh kernel each, Mars in the catalogued Sol, both handles of the record)

| | Whole system each try | One result each try |
|---|---|---|
| Could be: locked (14 + 9 tries) | 4.02 s | 0.12 s |
| Could be: have a field (15 + 9 tries) | 4.68 s | 1.09 s |

The browser adds the worker round trips and, before SR1, 7 MB of JSON a try; that is where 31 s came from.

## Proof that no answer moved

- `body_result_tests.rs`: every key of `KEYS` (before the history, from it, after it, beside the envelope, missing) on
  every world of Sol equals the `resolved_system` record's value, on the main line and on a what-if branch with Mars
  and the Moon moved; and every record key is either an envelope field or one of the eight added beside it.
- `reach.test.ts`: four searches (surface temperature, dynamo, locked by orbit, unlocked by mass) give identical value,
  result and tries reading one result as reading the whole system.
- No golden moved except the two new `body_result` cases appended to `tests/contract/areas/kernel.json`.
