# DR3a: the screen's command table and one door

Thread "Build the screen command door" (7 Dec 2026). Design: `handover/design/SSE4-drive-api-design.md` sections 4.1,
4.2 and 7 (direction accepted by Alex 7 Dec 14:15 UTC; questions 2 to 10 open, so nothing here depends on one of them).
Facts it was built from: project files `sse4/audits/drive-api-reads/shell-verbs.md` (139 verbs, file and line).

## What it built

- **One table**, `packages/ui-contract/src/screen-commands.ts`: 72 commands. 55 are the screen's own (place and
  navigation, desk, depth, lens and look, doors and dialogs that stay in the page, changes, bookmarks and postcards);
  17 are the object menu's actions as `object.<id>` with one argument, the object. Each row has an id, one sentence of
  words, typed arguments (address, text, number, boolean, a place, a bookmark, or a choice of words), the keys that
  run it, why it cannot run now, and `run`.
- **`run` is written against `ScreenSeat`**: the small set of moves the shell offers (go to a screen, to a world, to a
  scale, select, frame, a camera move, choose a desk, open a dialog...). App.svelte implements the seat once, from the
  functions it already had; the table composes it. `SeatState` gives the why-nots what they read (desk, selection,
  scale, filled, clip armed, the object menu's state per object).
- **One door**, `driveCommand(seat, id, args, caller)`, used in App.svelte as `drive(id, args)`. It checks the
  arguments (refusing an unknown or missing one, or a wrong type, naming it), then the why-not, then runs. It answers
  `done` or `refused { why, arg }`; a run that finds it cannot go on may return why in words (Make a postcard does).
  The caller is the GM's own seat (`GM_CALLER`) until PR 1052's check joins.
- **`OBJECT_ACTIONS` rows gained `run`** (actions.ts): the 17-id if-chain `runAction` is gone; the menu's pick is
  `drive("object.<id>", { address })`, which selects the object first as the menu did.
- **Start sheet lines are commands**: `startSteps` (start.ts) turns a line's `opens` into command steps; `fromStart`
  keeps its desk and system prelude and then drives the steps. Carry on keeps waiting for the campaign
  (`pendingPlace`), and the effect that goes there drives `place`.
- **Every trigger in App.svelte drives**: the key handler (now a lookup of the table's `keys` column), More's entries,
  the bar's Ask, desk and depth switches, the See as menu, the place line (go to a place, go to, scale, switch system,
  frame step, pick, postcards picker), the rail (back, screen, world, system, galaxy, Workshop), the tools column,
  Bookmarks (go, make a postcard), the walk's place, What if and Look ahead's Keep on Edit, Help's three doors, Make a
  system's adoption, the wall's Go there, Keep this system and Take a postcard events, the galaxies' "chart this"
  event, a `?walk=` address, and the view context's `showSystem` and `describe`.

## Gates

- No behaviour change. A unit test pins the key map as App.svelte held it by hand (22 keys, each to the same command
  and arguments) and that no other key is caught.
- `npm run ui:test`: 1,657 pass, 0 fail (14 new in `packages/ui-contract/test/screen-commands.test.ts`: unique ids and
  keys, the old key map, the menu's printed keys are table keys, every object action is a command, refusals in words,
  the run starts in the same tick, object commands select first and keep the menu's why-not, Escape's four steps, a
  refusal found while running, start lines as steps, the table as data).
- `svelte-check` clean.
- Browser tests, run locally before the PR (the whole suite runs in CI): shell, object-menu, walk (the press budget,
  untouched), start, walks, guide, bookmarks, postcards, place, picker, desk-memory, stepper, free-camera, clip,
  whatif, campaign, lenses, themes, make, agents, journey, editing, perf, orac, minerva. No test file was changed and
  none uses the door.
- Speed: `driveCommand` costs about 0.3 µs a call in Node (200,000 calls each of `desk`, `frame`, `object.frame` on a
  stand-in seat); the run starts synchronously, so a press does its work in the same tick as before.

## Faults found and kept as they were (no behaviour change in this package)

- The tools column's "Put a ship or station here" passed its click event as the place, so it always puts it round the
  star whatever is selected; the door keeps that (`ROUND_THE_STAR`) while the object menu's item puts it at the object.
- The key `.` frames only in a 3D view (it asks the view in front), while the menu's Frame turns a flat chart to 3D
  first: two commands, `frame` and `camera`, as before. Making the key agree is a behaviour change for later.
- Two small unifications that change nothing a person sees: Ctrl+O now also clears an unanswered "Start fresh…"
  confirmation, as More's Open a file did; a start line's "bring" clears an earlier offered file, as More's Campaign did.

## Left out on purpose

The clock commands (DR3d, after PR 1027); the five doors that reload the page; the browser's own copy, cut and paste
events (they write the event's clipboard data, so they stay on `oncopy`, `oncut`, `onpaste`; the table lists their keys
for Help and the menu); Help's Keyboard page (still written by hand; it lists keys that are not commands, such as Tab
and the arrows); the views' own controls; any hook outside the app (design question 9).
