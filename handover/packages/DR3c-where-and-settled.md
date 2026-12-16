# DR3c: `where()` and `settled()` on the door

Thread "Build settled and where on the drive door" (16 Dec 2026), the fresh successor of "Build the screen command
door". Design: `handover/design/SSE4-drive-api-design.md` sections 4.2 and 4.5. Asked for by Alex on 16 Dec 2026 as the
first of five spring-clean steps ("Start `settled()` now, so agents can run browser tests?": yes). Everything it waited
on had merged: the view port (PR 1059), kept results' stamp and ask count (KR2c), the time pipeline (PR 1027).

## What it built

- **`doorSettled(kernel, level, o)`** (`ui-contract/src/door-settled.ts`): one answer to "is it done". In rounds: a frame
  drawn (the command's changes landed, views mounted); every kernel ask queued before now answered; the view in front's
  own `port.settled(level)` ("rough", "proper", "rest", as view-port.ts defines them); a frame; the asks that picture
  made answered too; settled if the same view is still in front. Past its time (default 60 s) it never hangs or
  throws: it answers `{ settled: false, waiting: "kernel" | "picture", why }`.
- **The session's `drained()` and `behind`** (session.ts): every foreground ask is numbered, and `drained()` resolves
  once all asks open when it was called have answered. Waiting for the count to reach nought did not work: with the
  Solar System's clock running, the Body page asks `read_matter`, `weather` and `read_world_stack` many times a second,
  so the door was never quiet (found on the first browser run of stand-over). Background reads (world pictures drawn
  ahead of need, the sky behind everything) are counted apart in `behind`, not in `asking`: a background picture read
  was always open in the fixture campaign. A view that waits on its own pictures says so through its port.
- **`hasCamera()` on the port**: true, false (the view shows no camera now) or null (one is coming). `portHost` says
  false once a view attaches null, and its `settled` and `drawn` then answer at once (an `aim` still waits for a
  camera). The System chart, Galaxy chart and web map attach null while drawn flat, so a flat chart is settled once
  the kernel is; before, a settle asked of a flat chart waited for ever.
- **In the page**: `sse.where()` (the view record `go` takes, the screen and desk, the door's stamp, asks in flight and
  background reads)
  and `sse.settled(level, { timeout_ms })`, beside `sse.drive` and `sse.commands`.
- **Tests**: `settled(page, level)` and `where(page)` in `tests/ui/harness.mjs`; `settled` throws with what it still
  waited on. Three fixed sleeps became `settled`: in-space (after Look at Tarn, "rest"), stand-over (after the Moon's
  page, "proper"; before the shot, "rest"). No press, budget or limit changed.
- Unit test `packages/ui-contract/test/door-settled.test.ts`: kernel then picture; past the time says why; a flat
  view; a picture that asks the kernel again; a clock that keeps asking. Seen red three times: with `portHost` not
  answering waiters on attach(null) (the flat test fails), with settled answering without the second kernel check (the
  re-ask test fails), and with `drained` ignored (the running-clock test fails).
- Browser runs here (chromium, headless WebGL2): in-space and stand-over pass with the sleeps replaced.

## Not in it

- `settled` is not a screen command (no row in the table): it reads, changes nothing, and is the door's own.
- Saves written on a timer (the bookmark test's 2.5 s wait before a reload) are not "settled": a kept-to-disk signal
  would be a separate small change.
- The other 200-odd fixed sleeps stay until their owners touch those tests; convert one when it flakes.
