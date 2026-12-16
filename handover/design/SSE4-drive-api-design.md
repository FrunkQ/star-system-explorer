# SSE4: one API to drive the app (track DR)

State: DIRECTION ACCEPTED by Alex, 7 Dec 2026 14:15 UTC (cmsg_01GfHXPYo5jriztTyorb19BHVv7zfcTpNBurtU8UHhfnZn):
"the archectecture reads well but really needs to be put in place - the questions on the unification and
abstraction layer make sense". Taken as yes to question 1 (go ahead in stages behind the unification work).
Questions 2 to 10 are leaning yes but not settled: nothing is built that only one of them decides. DR1 and
DR4 are being built (section 7). Design thread "Design one API to drive the app" (Fable).
Code read at main `31bedca7`, with PR 1052 (permission check) and PR 1048 (binary lane) read beside it.
Rides into the repo (`handover/design/`) with the first code for it.

Alex's ask, 7 Dec: "be able to run anything within this software using direct calls, using effectively an
internal API that the tests can hook into and run chains", one system for tests, the camera operator, tutorials,
Orac and Tars, and other software, "alongside the physics chains". Then: "a significant re-architecting
exercise, so do it with care... it could simplify a lot of the existing code"; "mostly efficient interfaces,
maybe at multiple levels for performance"; "granular to a sensible level"; "this will become Orac's programming
interface and a documented API"; "this only makes sense if all our old unification and code tidy up has
happened".

The eight read reports behind every number here are in project files, `sse4/audits/drive-api-reads/`
(shell-verbs, views-and-camera, tests-and-film, kernel-ops, session-doors-callers, script-like-formats,
middle-layer, designs-and-rulings). Numbers are counts from the source or estimates from reading; no change was
tried, so every "lines removed" figure is an estimate.

---

## 1. The idea in one line

Everything a person, a test, a film, a tutorial, an agent or another program can make SSE4 do is one named
command in one table, run through one door that checks who is asking; a script is a list of those commands.

## 2. The answer

Yes, build it. Half of it already exists, and the half that is missing is exactly the half that is making the
tests, the film scripts and the Grand Zoom hard.

- **The kernel half exists.** Since 6 Dec every kernel op is declared once (189 ops: 124 reads, 65 writes). It
  is typed, it lists itself, and the contract tests already run JSON lists of ops against it (666 requests in
  26 files). That is a script format in all but name.
- **The screen half does not exist.** The shell has 139 things a person can do and no list of them. Over 20
  have no function at all (the button sets state where it stands). No command says when it has finished. So
  107 browser tests (16,243 lines), 29 trailer shots, the ladder shooter and the new Grand Zoom recorder all
  steer by clicking and then guessing when the picture is done: 209 fixed sleeps, and a regex over visible
  words to decide "drawn".
- **The app has grown about 14 small command lists**, each for one feature: kernel ops, intents (14 kinds),
  shared writes (a hand list of 27), object actions (17), start sheet actions (42 lines over 8 kinds), walk
  steps, Playbook steps (4), Orac's targets (18), room messages (13), trigger effects (9), trailer shots,
  ladder rungs, place links, keyboard keys (declared in 3 places). "Go to this place looking like this" alone
  has nine forms.

What I recommend is not a new system beside these. It is making the kernel's table the one table, giving the
shell its half of it, and retiring the other lists into it.

## 3. What must be true before it (Alex's sequencing)

The API is a thin thing on top of the unification work. It should not start as a way round work not finished.

| Needed first | Why the API needs it | State |
|---|---|---|
| Permission check, PR 1052 | The door's "may this caller do this" must be that check, not a new one | in checks |
| Time pipeline, PR 1027 | Every time command needs one date type; three are on the wire today, and the Rust and TypeScript intent code date a mid-year edit to different seconds | building |
| Collapse engine, PR 1009 | Commands name things by address | in checks |
| Op table follow-ups (unowned, folded in here as DR1) | The table must describe itself fully: descriptions, argument names, typed arguments, the write list | not started |
| World stage camera (unowned) | Only 2 of about 20 cameras take or report a camera pose. The stage has no camera, its `bindCam` has no caller, and System 3D still has its own drag code | **gap, needs an owner** |
| Kept results KR2c plus a state stamp on answers (partly owned) | About 25 TypeScript caches hold kernel answers; 2 know the state they were read from. "Is it ready" and "is it stale" must be one answer from the door | **gap** |
| One intent system (unowned) | There are two: the TypeScript one in use and a kernel one with no TypeScript caller. A third would be the worst outcome | **gap, needs a decision (builder's, not Alex's)** |
| An address type in TypeScript (review row 7, unowned) | 54 hand-built key strings | **gap** |

Recommendations on the gaps, and what the builders agreed on 7 Dec:

- **World stage camera**: taken by "Give every 3D view one camera port" (the world stage thread, step E). Agreed
  port: `pose()`, `aim(pose, travel)` resolving on arrival or refusing with a reason, `settled(level)` for the
  view's own part only, `still()`, `onpose()`, reached per view with "the one in front" as the default. It
  replaces the journey port and the workspace ask fields.
- **Stale caches**: taken by "Build the one kept-results store" as KR2c. Agreed: a stamp on every answer;
  scopes `system`, `clock`, `sky`, `flights`, `stack`, `record`, `known`, `branches`, `jobs`, `session`, each
  able to carry a subject; `touches` and `depends` columns in the op table; the session exposes the count of
  asks in flight for `settled`.
- **Two intent systems**: keep one, in the kernel. An intent is a command sent through the logged door and
  judged there (allow, ask the GM, refuse); the TypeScript `decide()` and `intentToRequest` go. With no V4
  compatibility there is no old log to keep reading. The permission thread agrees and will take it with the
  write door thread, after PR 1052. It also found and fixed in PR 1052 the seat takeover this read turned up.
- **An address type in TypeScript**: with "Build the one collapse engine" once PR 1009 merges, generated from
  the Rust type so there is one parser.
- The op table's `gm` flag equals `needs = gm` for every op but one wrongly marked; drop `gm` for `needs`.

Not blocking: unused engines (1029), settings door, ground atlas (1039), lighting (1019), station sums (1057),
field draw, rocky clouds.

## 4. The shape

Four parts. Each is one thing, used by everybody.

### 4.1 One table of commands

One row per command. The kernel's rows are the op table as it is, with more columns. The shell's rows are new
(a table in `ui-contract`, same row shape). Nobody keeps a list by hand again.

A row carries:

| Column | What it is | Exists today? |
|---|---|---|
| name | `set_campaign_now`, `go`, `view` | kernel yes; shell no |
| words | one sentence a GM would understand | kernel: the doc comment, exported nowhere; 15 ops have none |
| arguments | names, types, units, ranges, defaults | kernel: 818 arguments, 126 of them untyped JSON across 80 ops; argument names are dropped from `hello` |
| answers | the answer's shape | 138 of 174 generated answer types are `unknown` |
| cost | trivial, light, medium, heavy | yes |
| reads or writes | | yes |
| needs | what the caller must hold (PR 1052) | in PR 1052 |
| touches / depends | what a write makes stale, what a read depends on | no: this is the 37 hand-bumped `revision` counters |
| side | kernel or screen | new |
| stability | settled, settling, internal | no (the outside-models design asked for it) |

From the table, generated and never typed by hand: the TypeScript types, the write list (`writes.ts` says in
its own comment that the table was meant to replace it), Orac's and Tars's tool definitions, the keyboard map
and the Help key list, and **the reference documentation**. That last one is the "documented API": a `describe`
command returns the table as data, and a page of the app's Help prints it. What Orac is told it can do and what
the manual says are the same file by construction.

### 4.2 One door

```
drive(caller, command, arguments) -> done { answer, stamp } | refused { why, argument, kind } | asked
```

- **Every trigger calls it.** A button, a key, a menu item, a place link, a start sheet line, a walk step, a
  script step, an agent, a player's request, another program. The button is not a second path: it calls the
  same command the script calls. That is what removes the duplicates and what makes a test of the command a
  test of the button's effect.
- **The caller is a seat** (PR 1052's, given by the session, never claimed by the request), optionally
  **narrowed**: acting for whom, which commands, a cost ceiling, a call budget, try-only. A narrowed caller can
  only have less than its seat. This is the one extension PR 1052 needs; it has no way today to say "Orac,
  acting for the GM, reads only".
- **One judge, three answers**: allow, ask the GM, refuse. Today "ask the GM" exists only for intents and
  allow/refuse only for ops; they become one function.
- **It says when it is done.** Every answer carries a stamp of the state it was read from, and the door has one
  `settled(level)`: the kernel has answered, the picture is proper (not the stand-in), the camera is at rest.
  The app already knows this in places (`settle.ts`, the journey's "are you ready"); only the journey player
  asks. This one signal replaces the sleeps and the screen-scraping.
- **It refuses in a form a script can use.** Today an error is two free strings, 169 distinct codes; shell
  commands report by setting a note for the person to read (`clipNote` is assigned 28 times). An answer names
  the step, the argument and one of about six kinds of failure.

### 4.3 Three grains, so it is fast

Alex: "ask for a planet and ask for a system (will call the planet lots of times)". The rule:

> A coarse command is composed from the fine ones **inside the kernel**, in one crossing, sharing kept
> results. A caller never loops a fine command across the boundary.

| Grain | Example | How it stays fast |
|---|---|---|
| **One thing** | a planet, one block's value, one date said in words | trivial or light; answers kept and stamped |
| **A set** | a system (asks the planet many times inside), a scene, a sky | one crossing; `want: [...]` picks the slices so one resolve serves several reads; big payloads on the binary lane |
| **A chain** | "open, set the date, find a star, grow a system, read its worlds" | one crossing for all kernel steps; runs as a job with progress and cancel; cost is the sum, known before it runs |

What this fixes that is slow today: the "aboard" screen asks 1 + N times; matter, known-to and names loop per
body; the session asks a `state_hash` before every ground read. Each becomes a list-valued argument or a set.

"Granular to a sensible level" means: **a command is the size of something a person would say.** "Go to Mars",
"show it in True", "set the date", "land here". Not "set camera x". The count should go down, not up: 189
kernel ops become about 150 by merging look-alikes (15 families found, section 6.3), and the shell's 139
doings become about 40 commands with arguments.

### 4.4 Nouns stay nouns: one "view record", one `go`

The coordinator asked whether the API and the postcard should be one thing. **No: the postcard is the noun and
the API's `go` takes it.** A bookmark already records place, date, instrument, view style, selection and camera.
Make it the one record of "where and how", and every one of the nine forms becomes a way of writing it:

| Today | Becomes |
|---|---|
| Place link `#chart/...` | the view record as a link |
| Bookmark, Postcard | the view record, kept (a postcard also carries the world) |
| `Shown` (a send to players) | `show(to, record, freedom)`: the what-players-see proposal already says "a send is a postcard" |
| Walk step `place`, tour stop, start sheet "opens", ladder rung | a view record |
| Approach ("way in") | the optional second argument of `go`: cut, or travel there |

Two faults this fixes: a bookmark cannot cross systems today (it does not hold the system), and opening one on
any view but two silently loses its camera.

### 4.5 One port on every view

Today a view is `mount()` returning `update` and `dispose`, nothing else. Commands reach views by five
improvised routes (parameters, 7 "ask" fields on the workspace with counters, props, DOM events, a property on
the DOM node). The journey's port is declared and has no implementer. Add one optional port to every view:

```
pose()                 what the camera is
aim(pose, over_s)      put the camera here, at once or travelling
settled(level)         rough picture in / proper picture in / camera at rest
still(size)            draw one frame off screen
controls() / set(id)   the view's own switches, by name
```

This is the same work the Grand Zoom needs for its missing rungs (7 declared, 2 drawn), the same work that
makes bookmarks restore everywhere, and the one-lens design's `still`. About 75 kinds of local switch in the
camera views have no name today (17 in System 3D); they get names here, which is work, not a saving.

### 4.6 Scripts: a list, nothing more

```json
{ "schema": "sse.script/1", "title": "From nothing to a world", "steps": [
  { "do": "open_universe", "with": { "seed": "demo-1" } },
  { "do": "set_campaign_now", "with": { "at": "+4 Gyr" } },
  { "do": "find_star", "with": { "like": "G dwarf", "near_kpc": 8, "limit": 1 }, "as": "star" },
  { "do": "adopt", "with": { "formation": { "from_star": "$star.stars[0].address" } }, "as": "sys" },
  { "do": "go", "with": { "to": { "system": "$sys.system" }, "way_in": "zoom" }, "wait": "proper" },
  { "do": "go", "with": { "to": { "world": "$sys.star" } , "over_s": 8 } },
  { "do": "view", "with": { "style": "true" }, "wait": "proper" }
] }
```

That is Alex's own example. Rules:

- **A straight list with names for earlier answers.** No loops, no ifs. Choosing lives in commands
  (`find_star`), repeating lives in list arguments, reacting lives in triggers and programs, which already
  exist and already have their limits proved. The moment a script has `while`, there is a programming language
  inside a deterministic kernel.
- **It is the contract tests' format**, extended: a JSON list of `{op, ...}` with `$` references. The 666
  contract requests are already scripts.
- **Kernel steps run in the kernel, as one chain**: on a copy of the universe, all or nothing, then kept as
  one logged entry that cites what it changed. So a chain is undoable as one, explained in the log, saved, and
  shared to players by the path writes already take. The pattern is in the code twice already (`time.request`,
  `adopt.formation`), and `preview_tree` already does the copy-run-restore for five ops.
- **Screen steps run in the shell**, on the campaign's picture clock, with waits and durations. Pauses and
  timing never enter the kernel.
- **A physics chain is not a script, and they should not merge.** A flow works out a value: pure, no order, in
  the state hash. A script does things in order. They share the table, the "say what is wrong in words" check
  and the way Orac drafts one. A script step can ask a flow for a value (`derive`). This is Alex's "alongside".

### 4.7 Who uses it, and what each is allowed

| Caller | Runs as | May |
|---|---|---|
| A person's press, key, menu, link | their seat | what the seat may |
| A test | the GM seat, in a fresh page | everything; reads `where()` and waits on `settled()` |
| Film, ladder, Grand Zoom | the GM seat | screen commands with durations; frame-exact capture needs the picture clock to be steppable, which is its own work |
| A tutorial (walk) | the person's seat | point at a control ("Your turn"), or do the step ("Show me"); the person can always take over |
| Tars | the person's seat, narrowed | reads and screen commands only: go there, show this, open that page |
| Orac | the GM's seat, narrowed | reads, screen commands, and **try-only chains**: it runs a chain on the copy and the GM sees the result and accepts once. This keeps the standing rule "Orac cannot mutate anything directly" |
| A player | their seat | as PR 1052 says; a request is the same command, answered "asked" |
| Another program | banked (section 8, question 8) | nothing until Alex says; then a narrowed seat, reads first |

Orac making physics blocks through this needs two things that are missing whoever the caller is: adding and
rewiring nodes in a flow (the flow editor edits parameters only today) and a form for one block. Once those
are commands (`draft_block`, `wire_flow`), Orac has them the day they exist, with no Orac-specific code.

## 5. What a postcard cannot restore today (the gap list for the view record)

Desk, depth, the See-as lens, the campaign's now (as against the view's date), look-ahead, what-if, any open
panel, play or pause, the Journey's position. Proposal: the view record gains the system and the lens;
desk and depth stay the person's own working mode, set by their own commands, not carried by a postcard.

## 6. What it simplifies

Estimates from reading. The larger gain is not lines: it is 14 vocabularies becoming one, and capabilities
that today exist only while a screen is open becoming callable by anything.

### 6.1 The shell and the middle

| What | Today | After | Est. lines out |
|---|---|---|---|
| App.svelte dispatch | `runAction` if-chain for 17 ids, `fromStart` (9 shapes), `openOpened` (5), `goBelow` (7 string prefixes); `ws.screen =` written at 15 places, `railScale =` at 9 | rows with a `run` | 250 to 350 |
| Side channels | 8 DOM events, 7 ask fields, 5 "do it again" counters, 6 commands sent by clicking a DOM node from code | the door and the view port | (in the above) |
| Keys | declared in 3 places; 3 keydown listeners live at once | the table's `key` column | small |
| "Where and how" | 9 forms, `goPlace` and `goBookmark` never meet | one record, one `go` | about 360 |
| `session.ts` (1,835 lines) | 79 of 126 methods are 1:1 wrappers; 94 copies of the error unwrap; 56 hand "GM only" guards; a 310-line interface restating every method | typed `ask` from the table, once answers have shapes | 580 to 750 |
| Reader interfaces | 31 hand-cut slices of the session, with casts | the generated type | 150 to 200 |
| Caches | about 25, 2 state-aware; `revision` bumped at 37 places and read at 52; three copies of a world's surface | answers stamped at the door; `touches` per command | 300 to 450 |
| Chains written as code | about 50 (2,290 lines); 23 work only while their screen is open; 7 exist two or three times ("grow a system from this star" is in three files) | named commands | move 1,000, remove 250 to 350 |
| Agents | what Orac can do is restated by hand in 5 places | generated from the table | the restatements |

Capabilities trapped in a screen today, which no script or agent could reach: "what it is like to stand here"
(the Land screen), multi-stop voyages, the ship broker, the weather map, twenty more.

### 6.2 Tests and film

| What | Today | After |
|---|---|---|
| Getting to the start | 74 of 107 files press their way to where the test begins; 5 copies of "open the Solar System" | `drive` calls. Est. 2,300 to 2,800 of 4,347 steering and waiting lines |
| Waiting | 209 fixed sleeps, 1,049 hand timeouts up to 900 s; 8 of 18 recorded CI failures were steering or waiting faults, not product faults | `settled()` |
| Film rig | the ladder patches the kernel worker's `postMessage` to ask a question; the Grand Zoom recorder copies about 150 lines of it | the door. Est. 550 lines |
| **Unchanged** | 26 files test that the real control works when pressed; `walk.e2e.mjs` counts real presses against a budget | **stay exactly as they are** |

A press budget measures how many presses a person needs. An API must never answer that question, and this
design does not touch it. Using the door to reach a start state loosens nothing; replacing a press test would,
and is Alex's call (question 5).

### 6.3 The kernel

Ranked by safety. The first four move no golden line.

| # | What | Est. lines | Golden? |
|---|---|---|---|
| 1 | **The table describes itself**: descriptions and argument names in `hello`, the write list generated (27 hand-listed against 65 in the table) | adds a little | no |
| 2 | **Shared resolvers, no wire change**: "which world" (copied 5 times), "make sure this system has formed" (24 sites; 2 ops forget, so their answers depend on call order), nav source (5), sheet pick (4), event builder (11) | 450 out | no |
| 3 | **Typed arguments** for the 126 untyped ones: one parse and one refusal at the door instead of 115 hand parses, 101 address parses, 80 finiteness checks. This is the same work as the documentation | 300 to 500 out | error wording only |
| 4 | **Errors that name the step and argument** (additive fields) | few | no |
| 5 | **One chain, one try-only copy**: `preview_tree`, `expects`, `class_sample`, the sweep job, `reference_tiles`, the `apply`, `dry_run` and `check_only` flags on four ops. Fixes 5 known faults, among them writes that stop half way with events already kept, and nested steps that read constants at the wrong date | 400 to 600 out | a few, on purpose |
| 6 | **Merge look-alike ops** (15 families): five surface reads, five slices of one flight log, 17 ops each restating the nav source, branch as a context of any call instead of twin ops, four "who knows" writes | about 800 out, plus the matching session methods | yes, many: last, through the core golden queue |
| 7 | **One action vocabulary inside the kernel**: 9 trigger effects and 7 built-in intents re-implement ops; the intent translation exists in Rust and TypeScript and the two disagree | about 320 out | must be byte-equal |

Also for the lane (coordinator's note): weather, sky and the core's heat steps should use the binary lane. It
is independent speed work and fits the "a set, one crossing" grain; any time.

Rough total: 6,000 to 8,000 lines out across kernel, shell and tests, against perhaps 2,000 to 3,000 new (the
table columns and generators, the door, the view port on about 20 views, the chain job, the script player).

### 6.4 What does not get simpler (honestly)

- The view port is new work on about 20 cameras. System 3D alone is 2,430 lines with four move modes.
- **All view motion runs on the wall clock today.** Frame-exact film needs a steppable picture clock across
  about 15 stage owners. A driving API does not fix that by existing.
- Five commands end in a page reload (open a campaign file, the fresh starts), and opening Sol sets the date
  from the device clock. They must be made chainable before a script can pass through them.
- Full screen and the clipboard need a real gesture; no API changes that.
- The 1,285 lines of Orac's target forms and checks stay: they are the validation, not the vocabulary.
- A general door is a bigger target. Each chain step is checked on its own, never the chain once; at least 20
  GM-only reads have no audience filter today, which matters the day anything outside can call.

## 7. Stages

Each is a builder package (Opus). DR1 can start now; the rest wait on section 3.

| Stage | What | Waits on |
|---|---|---|
| **DR1 The table tells all** | Section 6.3 rows 1, 2 and 4; a shape for every answer; `describe`; the generated reference page. No golden moves. With the op table builder | nothing: **first slice** |
| DR2 Typed arguments and `touches` | 6.3 row 3; `touches`/`depends`; stamps on answers | DR1; kept results KR2c |
| DR3 The shell's table and the door | About 40 screen commands with `run` and why-not; buttons, keys, menus, links, start sheet call `drive`; the one view record and `go`; `where()` and `settled()`; `sse.drive` in the page | 1052, 1027 |
| DR4 The view port | Body and System 3D first, the off-screen postcard code rewritten on it as the proof (it polls the DOM every 50 ms today); then Galaxy 3D, the web, galaxies nearby, the ground | world stage camera; **the Grand Zoom thread's need** |
| DR5 Chains in the kernel | `run_chain` as a job on a copy; references; one logged entry; `find_star`; one-step open; 6.3 row 5 | DR2, 1009 |
| DR6 Scripts on screen | `sse.script/1` player; walks gain `do`; trailer shots, ladder rungs and the Grand Zoom become scripts; tests reach their start through the door | DR3, DR4 |
| DR7 The thin session | wrappers to typed `ask`; reader interfaces; caches on stamps; view-trapped chains lifted | DR2, DR3 |
| DR8 Agents on the table | tools generated; narrowed callers; Tars and Orac drive the screen; try-only chains with one accept; then block and flow commands | DR5, DR6; the block creator |
| DR9 Merges and one vocabulary | 6.3 rows 6 and 7 | the core golden queue |
| DR10 The outside door | banked | Alex |

**First slice in full (DR1), for a builder starting today.** In `crates/sse-op-table` and `protocol.rs`: carry
each variant's doc comment and argument names and types into `Request::TABLE` and out through `hello` (a new
`describe` op if `hello` grows too large); fail the build on an op with no description (15 today). Generate
`writes.ts`'s lists from the table's `writes` and a new `door: shared | local | opening` column, and delete
the hand list. Add optional `op`, `arg`, `kind` to `Response::Error`. Extract the five shared resolvers.
Generate `handover/reference/commands.md` from the table in the same test that writes `ops.ts`. Gates, each
seen red first: every op has words; the generated write list equals today's hand list plus a reviewed
difference; every contract golden line byte-equal.

**DR1 as being built (op table thread, 7 Dec, branch `claude/op-table-drive-1796647814`, log
`handover/packages/DR1-op-table-columns.md`).** Each row, `hello` and `ops.ts` carry doc, door, `writes_when`
and args (name, type, optional, doc); the build fails on an op with no doc; `writes.ts` is generated (38 writes
were in no list before); the reference is generated at `packages/contracts/src/generated/commands.md`. Two
agreed changes to this note: `op`, `arg` and `kind` on errors move to DR2 with typed arguments, because filling
`op` on every error would move every error line in the goldens; and `gm` against `needs` is settled between the
op table and permission threads before typed arguments land.

**DR3a as built (screen thread "Build the screen command door", 7 Dec, log `handover/packages/DR3a-screen-command-door.md`).**
One table, `ui-contract/src/screen-commands.ts`: 73 screen commands (56 of the screen's own, plus the object menu's 17
actions as `object.<id>`), each with words, typed arguments, keys, why-not and `run`. `run` is written against
`ScreenSeat`, the shell's small set of moves (go to a screen, select, frame, choose a desk...), which App.svelte
implements once. One door, `driveCommand(seat, id, args, caller)`, returns `done` or `refused { why, arg }`; it starts the
run in the same tick, so a press through the door is no slower. Keys come from the table's `keys` column; the object
menu's `runAction` if-chain is gone (`OBJECT_ACTIONS` rows gained `run`); start sheet lines become command steps
(`startSteps` in `start.ts`); the place line, rail, tools, More, Bookmarks, walks, the wall's events and the view
context's `showSystem` and `describe` all call `drive`. The caller is the GM's own seat until PR 1052's check joins.
Not yet: the clock commands (DR3d), the five doors that reload the page, the browser's own copy, cut and paste events,
Help's hand-written key list, and any hook outside the app (question 9).

**DR3b as built (same thread, 8 Dec, log `handover/packages/DR3b-one-view-record.md`).** The record of where and how is
`ViewRecord` in `bookmark.ts`; a bookmark (`sse.bookmark/2`) is one, kept. `scope` is the system's full address (the
universe is its first part), so a bookmark of another system of the campaign opens that system; another universe's is
refused in words. The instrument is kept as the screen document's own id (`sse.workspace.gm.body`), not the shell's
key, and the shell finds the screen (launch review 3.11); the record also keeps the region above a system (`above`)
and a landing site. One `go(record)` in App.svelte; `goPlace` is now `go(placeRecord(p))`, so a place link is a way of
writing the record and `ctx.goPlace` is unchanged for views. `go` refuses before anything moves: a system not in the
campaign, another universe, an instrument this version lacks. The table's `bookmark` command is now `go`. "." is the
object menu's Frame on the selection (flat chart to 3D first), and every `object.*` command takes the selection when
the address is left out and refuses what the menu would not offer. "Put a ship or station here" goes round the world
selected, else the star, decided once in the table (`constructHost`). `sse.drive(command, args)` and `sse.commands()`
are in the page as the person's own seat; every command is `unsettled` (the stability column). Tests reach a start
through `drive()` in `tests/ui/harness.mjs` (playbook, delivery, galaxy3d; each seen to fail with the door not asked). The camera still goes by
`workspace.aim`, which each view hands to its own port; calling the mounted view's port from `go` waits for DR3c.

**DR3c as built (16 Dec 2026).** `doorSettled` in `ui-contract/src/door-settled.ts`: a frame, the kernel quiet (the
session's ask count, KR2c), the front view's `port.settled(level)`, a frame, and quiet again with the same view in front;
past its time it answers what it still waits on, never hangs. A port says `hasCamera()` (a chart drawn flat attaches null
and is settled once the kernel is). `sse.where()` (the view record, screen, desk, stamp) and `sse.settled(level)` are in
the page beside `sse.drive`; tests use `settled(page, level)` from `tests/ui/harness.mjs` in place of fixed sleeps.
Log `handover/packages/DR3c-where-and-settled.md`.

**DR4 as being built (world stage thread, 7 Dec, PR 1059, in CI).** `ViewPort` in
`ui-contract/src/view-port.ts` on `ViewHandle.port`: settled levels, `aim` refusing in words, per-view ports
with two live at once. On System 3D, Galaxy 3D, Web 3D and the Body globe. `JourneyPort` is removed and
`photograph-view.ts` is rewritten on the port. Left for its step E2: `controls()` and `set(id, value)`,
`frameAsk` on the port, and the cameras that are not orbits (ships, station, builder, Land, way down, black
hole). The shell still keeps `workspace.camera` and sets `workspace.aim`, both now through the ports; DR3
removes those.

## 8. Questions for Alex

1. **Go ahead with this as the direction**: one table, one door, scripts as lists, built in the stages above
   behind the unification work? Recommended: yes.
2. **Agents may move the screen.** Tars and Orac may go to a place, change the view and open a page on the
   user's own screen. Anything that changes the universe stays a draft: Orac runs it on a copy and the GM
   accepts once. Recommended: yes. (This widens Tars from "read-only" to "reads and shows".)
3. **Scripts have order and timing; the Playbook does not.** Films, tours and tutorials are ordered and timed.
   The Playbook keeps "no Next and no script". No loops or ifs in any script. Recommended: yes.
4. **A tutorial may do the step as well as point at it** ("Show me" beside "Your turn"), step by step, and the
   person can take over at any moment. Recommended: yes.
5. **Tests**: use the door only to reach the start state (74 files); the 26 files that test a real control and
   the press budget stay exactly as they are; no CI limit changes. Recommended: yes.
6. **"Age the galaxy 4 billion years" means moving the one campaign clock**, so every system ages with it.
   Galaxy reads stop at the cosmology's present today, so "4 Gyr into the future" is not modelled at galaxy
   scale. Recommended: one clock; lifting that stop is later work for the time thread.
7. **Renaming ops** (15 families merged, about 800 lines out) moves many golden lines on purpose. Recommended:
   yes, last, one family at a time through the core golden queue.
8. **Other software**: you banked the published module and `sse talk` ("find a proper use case first").
   Recommended: stay banked; this design keeps a place for it as the last stage, reads only at first.
9. **The door is in the shipped page**, so `sse.drive(...)` works in the browser console for the person at the
   keyboard, with their own seat and no more. It makes the documented API real and bug reports repeatable.
   Recommended: yes.
10. **The word.** "Action" has eight meanings in the record. Recommended: "command" in everything people read
    (the Command reference), one table called the command table.

## 9. Rulings this design keeps

"No Next and no script" on the Playbook; "Orac cannot mutate anything directly"; no LLM in a deterministic
path; players never hand-pilot; the camera is "a camera, never piloting"; knowledge never travels with a send;
presentation never in a hash; every on-screen motion on the campaign's clock; "always a picture, no click";
loosening a test or a press budget is Alex's; no V4 backward compatibility; one general mechanism over
specials; "always do a major refactor to fix core capability than work around it".
