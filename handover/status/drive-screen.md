# Status: the screen half of the drive API (DR3)

Owner thread: "Build the screen command door" (Opus, opened 7 Dec 2026; finished), then "Build settled and where on the drive door" (16 Dec 2026, DR3c). Covers: DR3a (the screen's command table and
one door) and DR3b (one view record and `go`), from `handover/design/SSE4-drive-api-design.md` section 7. The kernel
half (DR1, DR2) is the op table thread's; DR4 (the view port) is the world stage thread's.

Only the owner thread edits this file. One row per package, updated in the same pull request as the package. Logs are
in `handover/packages/`.

| Package | State | Log |
|---|---|---|
| DR3a the screen's command table and door | built: `ui-contract/src/screen-commands.ts` (73 commands, keys, why-nots, `run` on `ScreenSeat`); `drive` in App.svelte; every key, More entry, object menu item, start sheet line, place line and rail press, tool, bookmark, walk place and wall event runs through it; no behaviour change | packages/DR3a-screen-command-door.md |
| DR3b one view record and `go` | built: `ViewRecord` and `sse.bookmark/2` (system by full address, instrument by screen document id, region, landing site); one `go` (place links, bookmarks, postcards, walks); refusals in words; "." is the menu's Frame; the construct tool round the selected world; `sse.drive` in the page, every command unsettled; three tests start through the door | packages/DR3b-one-view-record.md |
| DR3c `where()` and `settled()` | built (16 Dec, thread "Build settled and where on the drive door"): `doorSettled` in `ui-contract/src/door-settled.ts` (kernel quiet, then the front view's port at the level, then quiet again; past its time says what it waits on); `hasCamera()` on the port, flat charts say none; `sse.where()` and `sse.settled(level)` in the page; `settled`/`where` in tests/ui/harness.mjs; three sleeps converted (in-space, stand-over) | packages/DR3c-where-and-settled.md |

The door's check (8 Dec): `tests/ui/door-triggers.test.ts` lists every App.svelte handler that does not call `drive(`; a
new one fails until it is a table row or is added to the list on purpose. The rule is in START-HERE's standing rulings.

Left for later packages (not this thread's yet): the clock
commands and a chainable open (DR3d, after PR 1027), the caller check (after PR 1052), scripts on screen (DR6).
