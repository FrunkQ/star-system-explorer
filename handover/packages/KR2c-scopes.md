# KR2c (second part): what each write touches, and the screens' revision from it

Track KR (kept results), thread "Build the one kept-results store", 8 Dec 2026. Built on the op table thread's PR
1062 (DR1: `door`, `writes_when`, descriptions and arguments on every op). Agreed with "Design one API to drive the
app" (drive API design 4.1, 4.2): scopes `system`, `clock`, `sky`, `flights`, `stack`, `record`, `known`, `branches`,
`jobs`, `session`.

## What it does

- **`touches` on every write.** `#[op(..., writes, door = "shared", touches = "system record")]`. The derive
  (`sse-op-table`) refuses a write without it, a read with it, a name outside the ten scopes, or a name twice. It goes
  into `OpDef::touches`, `hello`'s `OpInfo.touches`, `commands.md` and the generated `ops.ts` (`touchesOf(op)`, the
  `Scope` type, `ALL_SCOPES`). All 65 writes declare it; an op the UI's build does not know touches every scope.
- **Per-scope eras in the session.** Each write moves the eras of the scopes it touches (`stamp(scope)`), and
  `watch(listener, scopes?)` hears only writes touching one of `scopes`, with the scopes touched.
- **The screens' revision from the door.** App watches `system sky stack known` and moves `workspace.revision` once a
  write touching them lands (the first at once, then at most one a quarter second, so a run of writes such as rolling
  every world of a sector redraws a few times, not once a write). A clock step, a held flight, a branch or a job moves
  no revision: each has its own follow (`ws.time`, the ships feed, the what-if panel, the job's progress).
- **24 hand bumps removed** where they followed a write the watch now covers: body card and Aboard and Constructs
  known (set and undo), construct add, design, facts and retire, ship build kept, the ship builder's design, pictures,
  Orac's reveals, your systems (grow, place, link, unlink), sector import and rolls, world sheet rolls, App's adopted.
- **The kernel store's budget by device** (kept-results design 3.5): the worker sets it from `navigator.deviceMemory`
  through the wasm `Kernel::set_budget`: 48 MB at 2 GB or less, 128 MB below 8 GB or unknown, 384 MB at 8 GB (the
  most Chromium reports). Nothing set it before, so every device ran at 128 MB, and a zoom across six or seven worlds
  pushed out the first (the ground atlas thread measured Earth, Mars and the Moon at 74 MB).

- **An edit refreshes the screens once.** `noteApplied` no longer bumps the revision: the edit's write already moved
  the system stamp and App's watch bumped it, so every screen read twice.
- **Stage `climate.orbit_track`** (`ice_ages.rs`): a world's orbit wobble from its siblings (T1 secular theory),
  kept under a record of exactly what it reads (forcing settings, seed, star, each sibling's address, mass and orbit,
  which one is the world, the window's start). It was worked out afresh on every ask: about 70 ms a moon of Jupiter,
  so the picture key on the system read cost over a second on every edit. Natively, release, Sol, a system read after
  a radius edit with picture keys: 1.2 s the first time in a session, then 83 ms (62 ms without picture keys). The
  atlas builds read the same stage.
- **The picture key no longer hashes the world's raw facts** (time pipeline thread, 8 Dec): they age every second (a
  meteoroid flux moves at its last digit in a day), so every clock step would redraw every world. The key is the
  atlas's key (every fact the ground reads, at its grain) and the surface record. The test now steps the clock twice:
  the first step only sets where the campaign starts.

## Kept, on purpose

The bumps left are not after a write the watch covers: the what-if branch edits in `edit.ts` (they touch only
`branches`), the campaign's date (`clock`, kept out of the revision),
choosing a system, the Solar System sheet read, the table port's change, the physics bench, the roll call's own
counter and the test workspace.

## Checks

- `scoped-stamp.test.ts`: the op table's touches for a clock step, an edit and a read; a clock step moves the clock's
  stamp and not the system's, the screens' watcher hears nothing of it and hears an edit once. Seen red with every
  write touching every scope.
- `packages/kernel-client/test/budget.test.ts`: the three budgets and the unknown device.
- The op table tests regenerate `ops.ts` and `commands.md`; svelte-check clean; no golden moved.
