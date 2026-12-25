# START HERE

Last updated: 24 Nov 2026 (handover to a new Claude account). Live site v4.starsystemx.com; `main` is the default branch.

## New to this project? Read this section first

**Final state at the old account's close (25 Nov 2026, about 23:00 UTC): `handover/FINAL-HANDOVER-2026-11-25.md`** lists open PRs, thread reports, questions for Alex, unstarted work and everything kept outside the repo.

On 25 Nov 2026 Alex (GitHub `FrunkQ`, the owner) moves SSE4 to a new Claude account. The old account's
window closes at **7 pm London time on 25 Nov 2026** (19:00 UTC; Alex, 01:31 UTC 25 Nov); work still open then
is picked up from this repo. The old account's project chat,
threads and project memory do not come with it. **Everything a new Claude needs is in this repo**, mainly in `handover/`.
Read in this order:

1. `/CLAUDE.md` (repo rules), then the rest of this page.
2. `handover/memory/MEMORY.md`: the old project memory index, copied in full on 24 Nov 2026. The other files in
   `handover/memory/` are the detail memories it points to (one subject each). Treat them as dated notes: check
   anything that names a file, PR or function against main before relying on it.
3. `handover/handover-2026-11-24.md`: work streams, per-track status checked against main and open PRs, the golden
   lane queue, open questions for Alex, known caveats.
4. Your track's file in `handover/status/`, then the log of its last package in `handover/packages/`.

### What SSE4 is (one paragraph)
Star System Explorer 4: a total rewrite of Alex's Star System Explorer (V3 is live at starsystemx.com and is the one
for real use; SSE4 is ALPHA at v4.starsystemx.com). A procedural, deterministic universe from Big Bang to heat death
whose physics is real, visible and editable as cited node flows ("lean into the physics, never fake it"). An RPG and
storytelling toolkit first, astrophysics education second. Kernel in Rust (compiled to wasm), UI in TypeScript and
Svelte 5. Apache-2.0. Agents (Orac designer, Minerva storytelling, Tars support) are bring-your-own-key; keys never
leave the browser.

### How Alex wants work done (standing rules)
- **Design and mockups on Fable** (limited weekly allowance; never used for code). **Coding on Opus.**
- **One builder thread per screen section** (chart room, object selector and menus, Run desk and players' side,
  planet and star editing, ...) so contexts stay small and threads do not collide. `shell/src/` is split into section
  folders for this.
- **PRs into `main` merge when their checks pass** ("main is entirely yours"): an agent merges its own PR once every
  check is green on the head it checked, never red, and there is no merge queue (26 Nov). Every merge deploys the live site.
- **The PC GPU check: True is tested on Alex's PC only** (Alex, 22 Dec 2026: "Only test true locally. Use other modes for
  online testing h and cue the local ones for later"; first set up 15 Dec). Cloud jobs run with `SSE_TRUE=off`: they open
  in Chart, skip every part inside `if (TRUE)`, and fail if True is shown anyway (`tests/ui/true.mjs`). AC-ProArt runs the
  tests in `tests/ui/pc-true.json` whole on its RTX 4070, looking every 15 minutes, and posts the commit status
  **"PC GPU"**: on each push to a pull request from this repo, merged with main, and on main's newest commit.
  - **A pull request merges on its cloud checks alone; it does not wait for "PC GPU"** (Alex, 22 Dec 2026, "Yes, merge and
    test True later"). If "PC GPU" is already red on the head, fix it first: never merge red. A change to how True draws
    should still wait for it when the PC is awake.
  - **A red "PC GPU" on `main` is fixed at once by whoever merged last**, as a red macOS run is; any thread that sees it
    says so to the coordinator. A release needs it green on the released commit (`release.yml`).
  - The PC asleep or busy: nothing to do. The queue is the commits with no result, and it waits. There is no cloud run of
    True to fall back on.
  - A new test that needs True: put that part inside `if (TRUE)`, or call `trueOnly()` first if it is about True from end
    to end, and name it in `tests/ui/pc-true.json`; `tests/ui/pc-true.test.ts` checks the lists agree.
  - A red "PC GPU" names the tests that failed, each already tried twice. The logs are on the PC in
    `C:\Development\sse4-local\runs`.
  - On the PC: `C:\Development\star-system-explorer` follows `main` by itself (fast-forward only; local work is left
    alone). Test work that is not pushed with `node C:\Development\sse4-local\check.mjs --here [--only a,b]`. Never edit
    `sse4-local\pr-checkout`: the checks switch it about. The repo is public, so no self-hosted GitHub runner on the PC.
- **The macOS Rust check runs after merge, not on pull requests** (Alex, 1 Dec 19:56 UTC, "Run the Mac check after
  merge"): a PR merges on Linux and Windows green; `rust (macos-latest)` runs on `main` after each merge and nightly.
  **A red macOS run on `main` is fixed at once by whoever merged last**: after merging, check the `ci` run on `main`
  (Actions tab, or `gh api "repos/FrunkQ/star-system-explorer/actions/runs?branch=main&per_page=5"`), and any thread that
  sees `main` red on macOS says so to the coordinator.
- **Fewer, larger PRs** (Alex, 1 Dec 21:16 UTC: "less PRs and they are slow"): each CI run takes one to two hours, so
  batch related work into one PR rather than many small ones, and let documents-only changes ride with the work they
  describe where possible.
- **Documents are never their own PR** (Alex, 2 Dec 00:24 UTC: "documents being PRs - nah - just bundle them with the
  first associated code - less PRs - less hassle"): a design, scope note or status write-up rides in the first PR
  that carries code for it. A design with no code yet waits on its branch or in project files until then.
- **No V4 backward compatibility** (Alex, 2 Dec 00:13 UTC: "v3 is our only backward compatibility issue and that will
  just be an importer... there is no v4 backward compat"): no migration code or shims to keep older V4 universes,
  campaigns or pack versions loading. The V3 importer is the only compatibility work.
- **The kernel stays under 25 MiB** (2 Dec): Cloudflare serves no single file over 25 MiB, and a bigger kernel builds
  green but never deploys (27 Nov to 2 Dec). `scripts/check-kernel-size.sh` runs in every kernel build: it warns from
  23 MiB and fails above 25 MiB. Large data belongs in fetched pack files, not compiled into the kernel. Shipped code
  reads a built-in pack or fixture only through `sse_builtin::text("packs/...")`, never its own `include_str!`, so each
  file is stored once (BP1, 3 Dec; a test in `sse-builtin` enforces it; `handover/packages/BP1-built-in-packs-outside-the-kernel.md`).
  The browser kernel compiles none in: list a new built-in file in `crates/sse-builtin/files.txt` and the build hands it
  over as a content-hashed file (`scripts/build-builtin.mjs`); anything loading the wasm directly calls
  `provide_builtin` first (`packages/kernel-client/src/builtin.ts`).
  The kernel is code, not data (16 Dec: 21.9 MiB code, 1.1 MiB data; serde is 39% of the code): measured trims and the
  ranked list in `handover/audits/kernel-trim-2026-12-16.md` (KS1). A request is read one way (`Request::from_json_value`,
  generated by the op table; never put `Deserialize` back on `Request`), and slow-path crates are built for size
  (`Cargo.toml`, `profile.wasm-release.package.*`). Dates in years and body structs in Rust may only shrink
  (`scripts/audit-old-shapes.py`, ledger `handover/packages/KS-old-shapes.txt`). Read a body's rows through the one body view,
  `sse_core::body` (`host_of`, `is_star`, `Bodies::star_of`/`year_of`), never a private host or star rule (track BV,
  `handover/status/body-view.md`).
  The start-up built-in files travel as four content-hashed bundles (physics, Sol, reference and atlas, the rest;
  `scripts/build-builtin.mjs`); the size check warns from 21.5 MiB (Alex 17 Dec).
- **Never append a test at the end of a shared test file** (coordinator, 1 Dec): put it next to the tests it belongs
  with, or in its own new file or module where the crate allows. On 1 Dec four green PRs fell into conflict because each
  added its test at the very end of `crates/sse-kernel/src/sol_tests.rs`.
- **Say when a PR adds or changes a field on a widely built struct** such as the kernel's `Resolved` (coordinator, 1 Dec):
  name it in the PR description, and after merging confirm `main` still builds. A text-clean merge on 1 Dec broke another
  PR's build that constructed `Resolved` by hand.
- **CI workflow or merge-check edits need Alex's own yes**, except a thread adding its own test line to `ci.yml`.
  Agents may add tests, and update a test to follow a design Alex accepted; loosening a limit, a press budget or a
  check still goes to Alex first (26 Nov). On the Explorers site (repo `FrunkQ/starsystemx-creator-hub`) storage
  changes no longer need a separate yes ("explorers is ours", 26 Nov); anything that could alter or delete what people
  have already published there still does. The converter (`FrunkQ/starsystem-convert`) merges when green.
- **Golden changes by area** (`tests/golden/` hashes change only on purpose, reason in the package log): see the golden lane rule below. PRs in different areas may merge in parallel; within one area, or for the shared core, one at a time.
- **No temporary files in the repo**: screenshots and working artefacts go to project files
  (`sse4/handover-screens/<PKG>-screens/`), never committed. **No history rewrites** (old screenshots stay in history).
- **Questions as one numbered list**, each with Claude's own recommendation; Alex answers like "yes to 1, 2 and 4".
  At most one list a day unless something cannot be undone or blocks a stage. No release-date pressure.
- One work package at a time; its checks (`scripts/check.sh`) pass before the next starts. Commits as
  `FrunkQ <frunk@frunk.net>`.
- One general mechanism over specials; don't copy V3, do it better; "think wide". Physics over simplification where
  practical, every fudge in the register. Interface is "dynamic minimalism": common things a click away, rare things
  in menus with context, newcomer friendly; guide the user, never leave them alone.

### Where everything lives
| What | Where |
|---|---|
| Repo rules | `/CLAUDE.md`, `clippy.toml`, `scripts/check.sh` |
| Design notes (accepted unless marked) | `handover/design/SSE4-*.md`; start with `SSE4-build-plan.md` sections 1 and 2; authority `SSE4-design-handoff.md`; join-up order `SSE4-coming-together.md` |
| Rulings during the build | `handover/decisions.md`, plus the "Standing rulings" in `handover/memory/MEMORY.md` |
| Track status | `handover/status/<track>.md` (table below) |
| Package logs and evidence | `handover/packages/<PKG>.md` |
| Fudge register / citations | `docs/fudges.md` / `docs/citations.md`; the Consensus run-through of every cited paper and its master list `handover/citations/` (README there). The app's acknowledgements page is built from all of them at each build: `handover/packages/ACK1-acknowledgements-page.md` |
| Interface style, top-level UI | `handover/interface-style.md`, `handover/design/SSE4-top-level-ui-and-onboarding.md` |
| Old project memory | `handover/memory/` |
| Screenshots, mockups, trailer clips | Not in the repo. Alex's PC: `C:\Development\sse4-project-files\` (13 zips of the old project files `sse4/`, 24 Nov snapshot) |
| Alex's PC (AC-ProArt) | `C:\Development`: `sse4` checkout, `star-system-explorer-v2` (V3 source, code in `star-system-generator`), `sse4-real-saves` (real V3 saves), `sse4-trailer-gpu` (trailer clips) |
| Sister sites | Explorers `FrunkQ/starsystemx-creator-hub`; converter `FrunkQ/starsystem-convert` |


## Standing rulings of 24 Nov 2026 (afternoon and evening)

- **CI test lines, add only** (Alex 18:07 UTC: "yes - if it makes your job easier - do it!"): a builder may add lines to `.github/workflows/ci.yml` so its new tests run automatically. Never remove, skip or loosen a check. Confirmed as a standing rule on 25 Nov 02:00 UTC (Alex: "in future yes to 'any thread may add its own test line to ci.yml, nothing else'"): a thread may add only its own test line, with no need to ask. Every other CI workflow or merge-check edit still needs Alex's own yes. On 26 Nov Alex added: agents may add tests and update a test to follow an accepted design; loosening anything still goes to him.
- **Frozen physics for the golden** (Alex 18:07 UTC): the shared contract golden may run on a frozen copy of the base-physics pack, with the live pack's loading tested separately. The kernel thread builds this after the barycentre PR.
- **Golden lane (by area, 25 Nov, the coordinator's call on Alex's "split the golden by area"):** the contract golden is split.
  - **Areas.** New contract cases go in `tests/contract/areas/<area>.json`, never in `tests/contract/requests.json`. Each area file runs on a fresh kernel, starting with its own `load_stack` (`"$pack:base-physics"` and so on) and `open_universe`. Its golden is `tests/golden/areas/<area>.jsonl`. One area per owning thread; create the file if your area has none. Bless with `SSE_BLESS=1 cargo test -p sse-kernel contract`.
  - **Core.** `requests.json` (closed at 380 cases, `CORE_CASES` in `crates/sse-kernel/src/tests.rs`; kernel PR 536) and `tests/golden/contract.jsonl` are closed: the test `the_core_sequence_is_closed` fails on an appended case. Their lines still move when an op's output really changes (a physics change, a new field), and that is a core change: one at a time, in the coordinator's order.
  - **Parallel.** A PR that changes only its own area's golden (and its own crate's goldens, such as `nav.json`) may merge as soon as it is green, in parallel with other areas. After merging main it re-blesses; only its own area file should show in the diff. If core lines move too, it queues in the core lane.
  - **Frozen physics.** The contract runs on the frozen `tests/fixtures/packs/base-physics.json`, so editing the live `packs/base-physics` text does not move it. Formula blocks are compiled in, though, so a changed or new formula still moves the manifest and stack hashes in core.
  - **Masked lines.** The op lists (hello, unknown op) are masked and checked against `ops()`. The reach report's lists are one file per block in `tests/golden/reach/<constant>/<block>.txt` (27 Nov; before, one line per block in `contract-reach.txt`, where neighbouring new blocks conflicted). A new block is a new file: bless with `SSE_BLESS=1 cargo test -p sse-kernel contract_matches_golden`.
  - **Areas so far:** `kernel`, `small-bodies`. Map of areas to threads: `handover/packages/GS2-golden-split-part-two.md`.
- **Data sheet UI copy:** after any change to the data sheet or `scripts/build-ui-reference.py`, merge main, run `python3 scripts/build-ui-reference.py`, then `--check`, before merging.
- **"Call me if there is a stop"** (Alex): if a stage is blocked on him, ask him; don't wait silently.
- **Figures go through one door (ED1a, accepted; check lands with the editing thread's PR):** a screen never formats its own numbers. Use `packages/ui-contract/src/figures.ts` (`say`, `sayText`, `sayFact`, `sayNumber`, `roundTo`). `tests/ui/figures-ledger.test.ts` counts `toFixed`, `toPrecision` and `toLocaleString` per file under views, shell, chart-grammar, ui-contract and renderer against `tests/ui/figures-ledger.json`: a file's count may go down, never up, and a new file starts at zero. After removing calls, rewrite the ledger with `WRITE_LEDGER=1 node --test tests/ui/figures-ledger.test.ts`.
- **Every trigger goes through the command door (8 Dec 2026, from the drive API design Alex accepted 7 Dec):** a new button, key, menu item or start line in the GM shell is a row of `packages/ui-contract/src/screen-commands.ts` called as `drive(id, args)`, never a direct call; `tests/ui/door-triggers.test.ts` fails a new App.svelte handler that skips it. Going somewhere is one record and one `go` (bookmarks, place links, postcards). Tests may use the door (`drive()` in `tests/ui/harness.mjs`) only to reach their start, never for the press under test or the walk's budget. Ruling row: `decisions/0020-rulings-during-the-build/2026-12-08-one-door-for-triggers.md`.
- **Consensus for research** (Alex 18:47 UTC): the Consensus research connector is there for deep research; on the new account Claude has it directly, so use it yourself rather than writing briefs for Alex.
- Other rulings of the day (Composite band, Hazard map, seas, pulsar glitches, CoolProp only in scratch with his yes) are in `handover/memory/sse4-rulings-24nov-evening.md`.

## Standing rule: real physics, documented fudges (Alex, 19 Nov 2026)
In his words: "the physics is WAY more interesting than faking it. But understand a browser has limited capability. Fall on physics rather than simplification where practical. If we decide to "fudge" it is a known and documented fudge with a damn fine reason to exist."

- Every deliberate simplification, stand-in or tuned constant goes in `docs/fudges.md` (where it lives, why it exists, what real physics would replace it) in the same PR that adds it.
- Every reference, published relation or quoted constant goes in `docs/citations.md` with its check status (verified, corrected, unverified). Check a relation against its source before relying on it.
- **Master citation list (from PR 471, thread "Verify every cited paper"):** a new citation in a pack or in the code fails the checks until it is added to the master list with `python3 scripts/citations.py --add`. The list (about 1,475 papers, tiered, with statuses) and how papers are verified (with Consensus, which the new account has directly) are in `handover/citations/README.md`. Still also add the citation to `docs/citations.md` with its status.
- **Shared lists are one file per entry (27 Nov 2026), so unrelated PRs never conflict on them:** the master citation list is `handover/citations/papers/` (one file per paper; `--add` writes only new files), and the atom count in `sse-atoms` is derived from the declarations (adding an atom needs no number edited; `ATOM_FLOOR` drops only for a removal on purpose). A branch from before this that changed `handover/citations/master.jsonl`: take main's deletion and rerun `--add` (README there).

## Standing rule: physics in the chain blocks, each with a view (Alex, 19 Nov 2026)
In his words: "try and do everything in the physics chain blocks... other than Big Blocks. And have a UI element that makes sense to visualise".

- New physics goes into the editable, cited flows of small blocks (atoms and boxes) by default.
- "Big Blocks" (heavy engine or simulator blocks: the classifier, weather, geology, stellar evolution and the like) only for what truly cannot be expressed as a flow, and each says why in `docs/fudges.md`.
- Each block or Big Block has a UI element that makes sense to visualise what it does.
- Logic hidden in Rust that could be a flow is listed in `docs/fudges.md` (section "Candidates to move into flows") until it moves.

## Banked ideas (not accepted, nothing queued)

Design notes kept for the future. They are **not** rulings and no builder starts on them without Alex's own yes.

- `design/SSE4-outside-models-design.md` (track OM, banked 24 Nov 2026): a scientist's own model feeding a physics flow through recorded answers, and the kernel as a published module. Alex: "find a proper use case first". Revisit when a real use case appears.

## Where we are

Since 23 Nov 2026 the state of each track is its own small file in `handover/status/`, edited only by the thread that owns it (Alex's yes to question 5 of `design/SSE4-coming-together.md`). This page is the index and the standing rules. **Do not add package rows here.**

The order in which tracks are joined up into the app is the six stages of `design/SSE4-coming-together.md` (accepted 23 Nov): 1 test drive, 2 one system told in full, 3 one language underneath, 4 the galaxy has a past, 5 run a game, 6 show it. Its section 4 gives one lane to each change that touches many blocks; read it before a sweep or a pull request that changes golden hashes.

| Status file | Owner thread (24 Nov 2026, 18:15 UTC) | Covers |
|---|---|---|
| `status/kernel.md` | Build kernel resolve and rules | K, J, C, T1, T2, G, L, E, the kernel side of Y, TG, GH, DM2 to DM5, ND3, ND3b, ND6, ED kernel asks K1 to K17, the golden split |
| `status/kernel-handoffs.md` | Build galaxy arm fix and atmosphere advice | kernel packages handed off by the kernel thread: arm sign fix, GH3 leading arm, ATMOS, V3 bary nodes on import |
| `status/proven-core.md` | Build SSE4 proven core | P, F, S, SF, B, T3, S5, the source side of MF (MF1 to MF3, MF10), MP19, MP20, ND1 |
| `status/star-census.md` | Build white dwarfs and pulsars (from 29 Nov) | B3 stellar remnants (B3a to B3f), the white dwarf half of ND1, the remnant side of MF11; rows for the unowned B2, B4 to B6 |
| `status/chart-room.md` | Make the SSE4 test drive work end to end (was "Rebuild the chart room's top level") | U (not U6, U8), V (not V8, V9), N, the screen side of MP10, MF14b, ND5, ND7 |
| `status/navigation.md` | Build object selector and menus (now "Build look transitions for screens") | NV (selector part 2, object menu, find by tag, notes); AT15a screen delivery (how a screen arrives and leaves) |
| `status/run-desk.md` | Build Run desk playbook and players' side | the players' page, `shell/src/run/`, Bookmarks, Playbook and Switchboard (RD, PB) |
| `status/landing.md` | Build landing run-through (from the chart room) | LR: the landing run-through milestone, the whole journey as one browser check |
| `status/editing.md` | Build planet and star editing | ED (handles, strips, chart dragging, the units engine, pairs, the Solar System built through the UI) |
| `status/travel.md` | Build galaxy charts and travel screens (travel half) | V8, voyages, the flight log, fuel draw-down, travel panels, HW, RK5, RK3, RK12 |
| `status/galaxy.md` | Build galaxy charts and histories (split from travel) | U6, U8, V9 (not the 3D web cube), GH8, V3 gaps 17 and 39 |
| `status/cosmic-web.md` | Build cosmic web view | the web cube in 3D and True, light from haloes (V9w follow-ups) |
| `status/light.md` | Build light and nebulae | O, the light side of Y, MF6, MF7, MF9, ND2 |
| `status/weather.md` | Build shared climate and weather | W, seas (colour, waves, whitecaps) |
| `status/vegetation.md` | Build vegetation (25 Dec 2026) | VG: pigments, living cover, tint and canopy carpet, plant kinds, plants up close |
| `status/jungle-drop.md` | Build the jungle drop (25 Dec 2026) | CP, GC, WX, DM, TV: things built on the ground, landing decks, the storm, the film |
| `status/rocky-clouds.md` | Make rocky-world clouds by stirring | RC: rocky worlds' cloud carried round their storms by the giants' folds, kernel and GPU |
| `status/data-sheet.md` | Build the master matter data sheet | MP data waves, MP22, SOL, DM1, DM6, RK1, RK2, RK10, citation checks |
| `status/renderer.md` | Build photoreal renderer | R, the drawing side of Y5 and MF14a, V14 |
| `status/picture-clock.md` | "Run all animation off the clock" (opened 26 Nov 2026) | CLK: one clock for everything that moves on screen, the campaign's (seconds since its epoch, `ui-contract/src/picture-clock.ts`); still while stopped; rates from the physics; motions faster than the pictures named in the note; CLK is a code only |
| `status/quality-tiers.md` | Build quality tiers and speed probe (split from the renderer) | VP4, VP5: the `gpu-ultra` tier, the speed probe and placement by measured speed, heat watch, Quality choice, drawing bench rows; recipes and the governor on every True view; sharpen at rest |
| `status/detail-ladder.md` | Build detail ladder and world textures (split from the renderer) | VP6 the detail ladder, VP3 texture ladder and relief normals |
| `status/star-look.md` | Build star glow and flares | SG (glow past the edge, churn, lumpy giants, flares, ejections) |
| `status/aurora.md` | Build aurorae and night lights | the drawing side of VP-AU (aurora shells, curtains, ground view, bands, airglow drawn), VP12 (city lights, lightning), construct and drive lights; facts stay with the light thread (MF9 part 2) |
| `status/exotic-objects.md` | Build exotic stars and black holes (design: "Design exotic stars and black holes") | XO (light bending, discs, pulsars, stripped stars, Composite band, Hazard map, pulsating stars, ship clocks); XO is a code only, never shown in the product |
| `status/true-air.md` | Build giant bands, clouds and hazes | TA, third V3 audit R1 to R8, R2b part 2 |
| `status/true-surface.md` | Build plumes, frosts and hot glow (was "... and small bodies") | third V3 audit items 4, 5, 6, 10: plumes, coloured frosts, hot glow, small bodies and comets, lava tube openings |
| `status/small-bodies.md` | Build asteroids and rings up close (took small bodies from the plumes thread) | SB: belt and ring members resolved up close, notable bodies (a shattered world's core), small body kinds for the Add list, comets whole (takes VP-P3), VP-R1 to VP-R5 |
| `status/coorbital.md` | Add co-orbital asteroids as general physics | CO: Trojans at L4 and L5 for any world round any star (stability, width, capture in migrations, survival against neighbours) |
| `status/shade.md` | "Cool worlds that sit in shadow" (opened 28 Nov 2026) | SH: starlight taken by what passes between a world and its star (a planet's shadow on its moons, a moon's on its planet, rings on the winter hemisphere; megastructures later), read by the climate |
| `status/megastructures.md` | "Design megastructures and built things" (Fable, design only, 29 Nov 2026) | MG: megastructures, cities and terraforming gear as constructs carrying optional physics components, and the constraints that puts on light, shade, the chain, air and orbits now. ACCEPTED by Alex 29 Nov 2026 (design: `design/SSE4-megastructures-design.md`, rulings in its section 16A) |
| `status/shrinking-worlds-and-thin-air.md` | "Design Mercury's scarps and exosphere generally" (Fable, design only, 1 Dec 2026) | TX: a world's size change breaking its shell (scarps, rifts), surface-made thin air per gas (exospheres on to rock-vapour air), small magnetic bubbles under strong wind; accepted 1 Dec 2026, nothing built |
| `status/air-ages.md` | "Design air that ages" (Fable, design only, 1 Dec 2026) | AG: each world's air as an amount per gas with dated sources and losses, marched on the heat history's grid, so the air at any date follows from the world's physics; parity audit package P6. PROPOSED, not accepted (design: `design/SSE4-air-that-ages-design.md`, questions in its section 15) |
| `status/world-histories.md` | "Design hand-authored planet histories" (Fable, design only, 1 Dec 2026) | WH: writing a world's history by hand. A goal (a profile or a class, by a date, by someone), the gap per reading, a pack catalogue of tricks that are dated events, a fixed-rule planner that offers up to three routes and writes one as authored events, "never unless it formed differently" with ways out, and a class map. **Proposed, not accepted; nothing built.** Design `design/SSE4-world-histories-design.md` |
| `status/system-edit.md` | "Build the system edit screen" (Opus, 2 Dec 2026) | WH build side: the system edit screen (strip with the star's lines, compact key, New world, star page on an HR diagram, constructs placeholder) and kernel `star_zones` |
| `status/light-door.md` | "Build one shared light door" (opened 29 Nov 2026) | LD: one door for light at a place, per band, with slots for what is in the way and what is added; the standing rule "no new code works out starlight for itself" on a shrink-only ledger (`packages/LD-light-sites.txt`) |
| `status/material-library.md` | "Build one material and texture library" (8 Dec 2026) | YD9: one library of procedural textures (`sse.texture/1`) and GPU materials (`sse.material/1`) for every built thing; texturizer in the builder's Paint tab; design `design/SSE4-material-library.md` |
| `status/lenses.md` | "Unify the lens system" (Fable, design only, 29 Nov 2026) | LN: one lens (light, colours, exposure) as one record, list and control for every view; players' sensors as a filter; a photograph as the current view drawn again. ACCEPTED by Alex 30 Nov 2026 (design: `design/SSE4-one-lens-design.md`); builder thread "Build the one lens system" |
| `status/lights.md` | "Build lamps for caves and thick air" (Opus, 6 Dec 2026) | LT: one light system for all (Alex 6 Dec): a light is a small place hung off a bigger one (`<parent>/light:<id>`) with real numbers (lumens, beam, colour, spread); placed lights are deeds (`set_light`, `lights_in`), ship lights are light parts, the walker's lamp is the palette's hand lamp; one drawing path (`renderer/src/lights.ts`, `gpu-lights.ts`) on the ground and in the air (design: `design/SSE4-one-light-design.md`) |
| `status/camera-bar.md` | "Build the camera bar on every view" (Opus, 11 Dec 2026) | CB: one camera bar and round shutter at the foot of every view, every level, every style (True a camera with mode, dials, sensor and lens; Wireframe and 3D the lens and HUD list; a chart its shutter); the shutter keeps a postcard; the sensor panel with the whole spectrum; the HUD list; players' screens may leave parts off. ACCEPTED by Alex 11 Dec 2026. Design `design/SSE4-camera-bar-design.md` |
| `status/free-camera.md` | "Design the free camera for Explore" (Fable, design only, 30 Nov 2026); FC1 builder "Build one-press framing and navigation" | FC: one camera record for every view, Orbit, Look around and Fly, a lens separate from distance, the framing ladder, camera actions on the object menu, the picker in a tidied place line. ACCEPTED by Alex 30 Nov 2026. Design `design/SSE4-free-camera-design.md` |
| `status/world-pictures.md` | "Draw each world once and reuse it" (Fable, design only, 1 Dec 2026) | WP: one shared store of world pictures in memory for every screen, rough first then sharper by size on screen, a byte budget, one relief rule. ACCEPTED by Alex 1 Dec 2026. Design `design/SSE4-world-pictures-design.md` |
| `status/surface-timelapse.md` | Build surface time-lapse (R6 part 2 from the renderer) | R6 time-lapse, the drawing side of W-sea2 to W-sea4 |
| `status/settings-door.md` | "Build one settings door for packs" (Opus, 6 Dec 2026) | SD1 to SD6: one key table, three layering rules, the built-in packs as a declared floor, typed settings reads (`sse_physics::read`), so a loaded pack reaches every answer; ER6 given an owner |
| `status/chain-triggers.md` | "Build chain start points and triggers" (Opus, 23 Dec 2026) | CT: what starts each physics chain, a chain of one's own on a start point, threshold starts that may set a value, Redo this world |
| `status/physics-debt.md` | "Move hard-coded physics into editable blocks" (Opus, 15 Dec 2026) | RB0 to RB6: the Rust-laws ledger (may only shrink), held laws, the repeat box (a block run over a map, a march or a settle), then the laws written in Rust moved into blocks area by area |
| `status/push-to-store.md` | "Build the push to the store" (Opus, 9 Dec 2026); Explorers half "Fix the store's pack ownership gaps" | PS: one Publish to Explorers sheet from any pick (a ship, parts, a whole pack, a campaign): the goes list `crates/sse-pack/push-goes.json`, "refers to" rows and one walker (kernel `plan_push`), licences and `built_on`, Connect, stage and release, every step a screen command. Replaces SP8 and YD8, narrows SP7 to PS3, takes in SP11 |
| `status/parts-yard.md` | "Build the Yard's part and design formats" (Opus, 8 Dec 2026) | YD: the Yard, the ship builder in a maker mode for parts, sets and ships for the store; YD0 `sse.part/1` and `sse.design/1`, YD1 `check_part` and `check_set` (Real, Plausible, Fictional) |
| `status/wireframe.md` | "Build Wireframe looks for every level" (Opus, 6 Dec 2026) | WF1, WF2 (photoreal ladder V1, V2): one Wireframe module with four looks (Lines, Vector, Flat, Flat lit) cycled by pressing Wireframe, on every level |
| `status/names-and-life.md` | Build names gallery and life board | rest of NM6 (Classes, names gallery), U7 Life board |
| `status/naming.md` | no live owner (NM design done) | NM |
| `status/agents.md` | Build Orac, Minerva and Tars | A, ND4, ND5, ND9, SV7, AT11, AT16 |
| `status/traveller.md` | Build Traveller pack | X3, TG8, TG9, TG11, TG13, MP16 |
| `status/manifest.md` | Build ship manifest and crew roster | MC |
| `status/guided-walks.md` | "Build guided walks for the front page" (opened 29 Nov 2026) | GW: the guide system (walks as `sse.guide/1` data, the inked pointer and "Your turn"), the walks for the new ten front page options, the new front page and the Edit and Play desk names |
| `status/atomic-rockets.md` | Build ship flow and power views | RK13 Flow view and Power card, RK12 rings, RK10, RK3 ship sizing |
| `status/paper-spacecraft.md` | Build Paper spacecraft pack | RK6 (plan: Atomic Rockets plan section 6) |
| `status/citations.md` | Verify every cited paper | CR: the Consensus check of every cited paper, the master list in `handover/citations/` and its check |
| `status/paper-search-order.md` | any thread (shared list) | The order Consensus paper searches go in after each allowance reset: work in transit first, the reference run-through last |
| `status/spaceflight.md` | Build real spaceflight history pack | RS |
| `status/phase-unification.md` | "Check water-ammonia seas work" (10 Dec 2026) | PU: one substance door for every phase temperature (seas, ice, snow, interiors), mixtures, the Substances and Mixtures pages |
| `status/spaceflight-history.md` | none yet: to be opened as "Build roll call and In memory" (design: "Design spaceflight history view and memorial") | SH: Roll call (who was in space on any day), the count on the ruler, In memory, the real memorials where they are; accepted 25 Nov; SH is a code only, never shown in the product |
| `status/performance.md` | no live owner (thread finished) | PF |
| `status/one-engine.md` | "Build the one collapse engine" (opened 6 Dec 2026) | R: one engine turning anything statistical into a kept thing at every level (level rows in packs, one `Thing` record, `keep_thing`, one test harness); R0 the engine and stars, R1 to R7 per `audits/one-collapse-logic-2026-12-06.md` |
| `status/render-engine.md` | Threads building the one render engine (from 18 Dec 2026) | UR: one stage, one scene tree keyed by address, Light for every glow; UR1 to UR9 per `design/SSE4-one-render-engine-design.md` |
| `status/one-frame.md` | "Build one frame around every map" (Opus, 18 Dec 2026; design: "Design one render engine across all levels", `design/SSE4-one-render-engine-design.md` sections 14, 16, 17) | UF: one frame round the map at every level (tool rail, info panel, words and chips line, scale bar, time bar, level line); UF1 galaxy, UF2 web and galaxies nearby, UF3 world, UF4 ground, UF5 players and phone |
| `status/kept-results.md` | Assess speed for real-time pictures | KR: kept results and quick speed wins (the speed plan of 2 Dec 2026) |
| `status/ground-atlas.md` | Build one ground atlas per world | GA: each world's one ground atlas in the kept-results store, read by the globe, the survey, the ground character, caves, descents, landforms and the weather |
| `status/atlas.md` | Build star atlas and editions (design: "Design star atlas and reports") | AT: the Atlas view, editions, print, margin notes, letterhead and ASCII art, interface kits and the four starters; AT is a code only, never shown in the product |
| `status/postcards.md` | Build postcards and hold backdrops (design: "Design saved views and hold backdrops") | PC: postcards (a bookmark that can travel and is drawn live as a still, with the reasons on its back), grounds and quotes on hold screens. ACCEPTED by Alex 25 Nov 01:27 UTC; builder thread "Build postcards and hold backdrops" (Opus) owns PC1, PC3, PC4, PC6; PC is a code only |
| `status/from-here.md` | none yet: to be opened as "Build views and sounds from inside worlds" (design: "Design views and sounds from inside worlds") | FH: the standing view at any depth in any fluid (down through a gas giant), the "As lit" exposure, and the Aids (range markers, colour card, light meter, Listen). ACCEPTED by Alex 25 Nov 2026 12:15 UTC (rulings in the note's section 17A); FH is a code only |
| `status/grand-zoom.md` | none yet: proposed as "Build travel between places" (design: "Design the grand zoom") | GZ: a change of place travelled instead of cut (the "way in" beside a bookmark, postcard, Show step or link), the grand zoom from the cosmic web to a site, Galaxies nearby rebuilt as a Local Group view, a Local stars rung, the tie-up of every level to the one above (home as a web galaxy, a star slot for every system), a Motion layer on the HUD. ACCEPTED by Alex 25 Nov 2026 12:45 UTC with his changes in the note's section 14A (the tie-up and the Local Group first, a gazetteer kept with the campaign, the plain Run desk form); GZ is a code only |
| `status/travelogues.md` | "Build postcards that arrive by Grand Zoom" (Opus, 13 Dec 2026) | TL: travelogues, postcards that carry a journey or a route: the card's optional travel part ("Arrive by" on its back: Cut, Zoom in from a level, From another card, Along the route, with Stops, HUD, Words and Pace), the Grand Zoom's lower levels drawn by the chart room's own screens, the drop on the channel with ready lights and one Play, routes from the flight log. ACCEPTED by Alex 13 Dec 2026. Design `design/SSE4-travelogues-design.md` |
| `status/ship-flight.md` | "Design ships flying between places" (design, 29 Nov 2026); step 1 built by "Show ships flying on the chart" | TV: ships that fly on the clock with a position on every log piece, tracks and a flight HUD in every view style, itineraries, named courses with three dials, slingshots, crew g limits, spin gravity, the flight film, the verdict the ship builder asks. ACCEPTED 29 Nov; TV1, TV3, TV5 done (ships and tracks on the chart); TV2, TV10, TV14, TV15, TV16 search, TV20 done 1 Dec; TV6 Flight HUD done 4 Dec; TV is a code only |
| `status/historic-craft.md` | Build historic spacecraft in 3D (29 Nov 2026) | HC: every craft and rocket in the Sol today pack as a build of parts (family builds, automatic probe builds from the catalogue's shape phrase, every launcher from the catalogue's stage and engine tables), the ISS growing module by module on its dates; HC1 the joins it needs (side ports, nose to nose, many-sided bodies, wings) |
| `status/formation-screen.md` | Build the Formation screen | F10: the Formation screen ("How it formed"), the reading half: the chart, stage strip, time slice and Inherited panel (F10a), the world's story card and "How this was worked out" (F10b); kernel op `formation_record` |
| `status/heat-screen.md` | "Show a planet's heat flows over time" (Opus, opened 26 Nov 2026) | HV: Energy flow on the Body screen, the screen side of track HF (melt design C6 thermal line, tidal-orbit D4 later): a world's heat books from its core history as the Flow view, a slider along its life, words and honesty marks |
| `status/three-desks.md` | "Build the three desks" (Opus, opened 26 Nov 2026; design: "Design each display in three modes"). TM1 done 26 Nov, TM2 next | TM: what every display shows on each of the three desks (Explore, Build, Run; Alex's "Explore, Edit, Play"): the frame, the seven levels and every instrument, each with its state today; a desk as three answers (where a change goes, what time can do, how much is on screen). ACCEPTED by Alex 25 Nov 2026 13:30 UTC (yes to all 15; rulings in the note's section 13A; the names stay Explore, Build, Run); TM is a code only |
| `status/conserved-chain.md` | none yet for the build (design: "Design the conserved budget chain") | CC: one mechanism at every level so mass and the six element groups are carried from the web to a named crater (reservoir, split, stub, flow), looking never changes the universe and only deeds do, local sets with feeders, "What is interesting here". ACCEPTED by Alex 26 Nov 2026 14:52 UTC; the note's section 13 lists what is settled before any build and what holds until the star field changes; CC is a code only |
| `status/stellar-classes.md` | "Classify every star and remnant" (opened 26 Nov 2026) | STC: every star's and remnant's formal class (G2 V, K5 III, DX 4.5, NS, BH) read off the kernel's results, the atlas star scheme, shown wherever a star appears |
| `status/star-classes.md` | "Build a star class gallery" (Opus, opened 26 Nov 2026) | SC: every star class drawn live in True (Reference › Classes), the sizes switch, giants' large cells, the star picker in Make a system |
| `status/real-catalogues.md` | none yet for the build (design: "Design the real star catalogue import") | RW: catalogues of measured things (stars, galaxies, planets, small bodies) that claim seeded slots; the real Milky Way as a universe pack starting at Earth today; the importer (a star and a radius); every known Solar System body; populations as lists ranked by size and the Detail control that cuts them on every view; the Solar System as the yardstick for generated systems. Also small bodies as their own kind with a designer, and measured motion so eclipses fall on time. ACCEPTED by Alex 26 Nov 2026 18:08 UTC (rulings in the note's section 12A); RW is a code only |
| `status/ring-and-belt-editing.md` | none yet for the build (design: "Design ring and belt editing") | RB: editing rings and belts as one mechanism: one ring per world with its sub-rings as zones; five handles (Where, How much, Made of, Grains, Stir); structure picked from plausible alternatives and shaped by hand over the moons' marks; shaping keeps the mass; colour follows the material and the app says what a change would take. ACCEPTED by Alex 26 Nov 2026 18:12 UTC (yes to all 8; rulings in the note's section 11A); RB is a code only |
| `status/store-packs.md` | none yet for the build (design: "Design store packs") | SP: one way to make, find, stack, update and publish a pack: kind as a label read from contents, shelves the same, prerequisites fetched and checked from Explorers, one layering rule, pinned versions with offered updates, Make a pack and Publish from the app, V3 marked. ACCEPTED by Alex 27 Nov 2026 12:02 to 12:05 UTC (rulings in the note's section 13A); SP is a code only |
| `status/life-energy.md` | none yet for the build (design: "Design life's spread and population from energy") | LE: life from the energy it can get. A keep-alive test (with "alive, barely"), the energy ledger, where the energy goes by diet, one speed line per world, broad-brush spread in the deep-time history, and recovery by pace; people, tech and the detail are in the 4.1 bucket. ACCEPTED by Alex 26 Nov 2026 23:50 and 23:54 UTC (rulings in the note's section 0); LE is a code only |
| `status/edits-reach.md` | none yet for the build (design: "Design edits that reach everything") | ER: an edit to a block, the data sheet or a pack's numbers reaches every result that depends on it, or says where it could not: one object built from the stack ("the physics in force") as the only door compiled code reads physics through; the side doors shut by a check; a mark on every result that rests on an edit; saves and postcards carry the edits; the kernel bakes tables for the renderer. ACCEPTED by Alex 26 Nov 2026 18:18 UTC ("yes to all"; rulings in the note's section 13A); the remaining sites are a ledger changed as each area is come to; ER is a code only |
| `status/headline-blocks.md` | Move headline physics into editable blocks (from 8 Dec 2026) | BE6: the ten headline physics relations of the block editing design (9.3) converted to one block run everywhere, starting with a world's temperature; the kernel keeps that outlive a stack load and the stack-edit test (design 9.1 items 3 and 5) |
| `status/heat-flow.md` | Fix low heat flow in worlds (opened 26 Nov 2026) | HF: the heat a world makes and loses (thermal history under a lid, the heat loss surface readers use, each world's own tidal response) |
| `status/plasma.md` | Build the plasma ledger for moons (opened 1 Dec 2026) | PL: the plasma ledger per magnetosphere and the energy and material it brings onto moons; design `design/SSE4-magnetospheric-plasma-design.md`, ACCEPTED by Alex 1 Dec 2026 |
| `status/melt-and-heat.md` | "Design melting inside worlds" (Fable, design only, 26 Nov 2026); the build is the heat flow thread's | The design for HF4b and HF4c: one melt mechanism for any solid world, the lid as its own kept state, volcanism as the melt that leaves, tidal heat read from that state. ACCEPTED by Alex 26 Nov 2026 (design: `design/SSE4-melt-and-heat-design.md`, questions in its section 13) |
| `status/tidal-orbits.md` | "Design melting inside worlds" (Fable, design only, 26 Nov 2026); no builder yet | The design for HF6, the orbit side of tidal heat: the host's tide moves each moon, the moon's own tide rounds its orbit, and only moons held in step stay hot; marched with the heat. ACCEPTED by Alex 26 Nov 2026 (design: `design/SSE4-tidal-orbits-design.md`, questions in its section 10) |
| `status/time-scales.md` | none yet for the build (design: "Check how time scales fit together"); TP1 to TP9 released, TP1 first | TP: one time pipeline for every scale. Audit of 26 Nov 2026: whole-second universe time, life lines, time-binned streams and look-ahead branches are sound; the joining is not (four zero points, the app never sets the kernel's clock, absolute times in doubles tick every 32 s at a star's age, ageing in two legs differs from one, nothing finds short events at speed or decides when to slow down). Design: one axis with named anchors; floats hold only differences; three shapes of process (line, stream, march); follow, jump or window between scales; marks (`happenings`); one clock that paces play. ACCEPTED by Alex 26 Nov 2026 23:27 UTC ("i agree with all"; rulings in the note's section 12A: the Big Bang defined to the second, time not capped with a slower deep time after whole seconds run out, late events as marks after a break in the ruler, and every scale including galaxies runs to the end of time); TP is a code only |
| `status/picture-quality.md` | "Investigate why worlds look blobby" (Fable, the guide, 30 Nov 2026) | PQ: why in-system worlds do not match their photographs, each gap traced to physics, hand-off or renderer; the ordered plan PQ1 to PQ11 with the photo each is judged against; the guide reviews builders' results there |
| `status/flourish.md` | none yet for the build (design: "Design reusable visual flourishes") | FL: a stand-in picture while the clock, the camera or the place moves faster than the device can rebuild the proper one, settling onto the proper picture at rest; one schedule, one shader kit, one note clause, one register form. ACCEPTED by Alex 28 Nov 2026 13:23 UTC (section 10A); a warm-up for work known to be coming added as section 6A, all ten questions answered; build order in its section 8A; FL is a code only |
| `status/transients.md` | Flash supernovae on large maps (opened 29 Nov 2026) | TF: transient flashes on the large maps from real deterministic events (G6): bursts with jet axes and the cone rule against charted worlds, one nested supernova draw for maps and site histories, the region read, a stream per other galaxy, then the shared flash layer (after the variable star and mass transfer work), classical novae, Cepheids, recurrent novae. Rulings: decisions row 2026-11-29-transient-flashes |
| `status/giant-lab.md` | "Build the giant gallery sweep rows" (1 Dec 2026) | GL: the giant lab (SSE3 parity P4, row A7): giants made from a gas mix and one dial by the kernel (`lab_giants`), six sweep rows on Sizes beside Portraits, each drawn through the one True door and copyable with Copy air |
| `status/sky-backdrop.md` | "Build the shared starfield backdrop" (builder, from 2 Dec 2026; note by "Put the real starfield behind worlds") | The sky backdrop, the unbuilt half of Y5: one shared sky per place and date behind every True view (design `design/SSE4-sky-backdrop-design.md`, accepted 2 Dec). Y5b the sky store, Y5c stars behind the globe and stills, Y5d the band and galaxies as one dome picture (built, nebulae to come), Y5e press a star |
| `status/real-ground.md` | "Use real ground for Solar System worlds" (6 Dec 2026) | L7: real NASA heights and IAU names for Solar System worlds as kernel-loaded pack files, fill finer than the map, detail tiles |
| `status/world-stage.md` | "Build one world stage in the renderer" (Opus, opened 6 Dec 2026) | STG: one world stage every 3D view draws through (one world renderer, one frame loop, one camera controller, one 2D fallback, one still path); architecture review row 1; design `design/SSE4-world-stage-design.md` |
| `status/drive-screen.md` | "Build the screen command door" (Opus, opened 7 Dec 2026) | DR3a, DR3b: the screen's half of the drive API, one table of screen commands and one door (`drive`), one view record and `go`; design `design/SSE4-drive-api-design.md` |
| `status/way-down.md` | "Build the way down from orbit" (builder, from 6 Dec 2026; design by "Design the descent from orbit to ground") | Track DN, one continuous descent from orbit to the ground in every view (design `design/SSE4-way-down-design.md`, accepted 6 Dec): the stack of fact levels, aim ahead and the speed cap, one sky, decks, no cut, ship descents, 3D, Wireframe and Chart on the way down |
| `status/ocean-currents.md` | "Add ocean currents to the climate" (opened 6 Dec 2026) | OC: heat carried by a world's surface liquid: wind-driven gyres and their boundary currents from the climate's own wind and the coasts, the sea ice reading each place's current and seabed, warm and cold current lines for maps |
| `status/on-planet-navigation.md` | "Build on-planet navigation by map" (Opus, from 7 Dec 2026) | NAV: points of interest from the kernel's own labelled features, the map on the ground (world and around here) and the jump to a place or a point; measured hop times; places a GM marks by hand (NAV5) |
| `status/feedback.md` | "Build the report sheet and first pass" (Opus, from 16 Dec 2026; design by "Design a feedback and bug loop") | FB: the feedback and bug loop. Reports go to GitHub issue forms from Help's Report sheet; Tars's scheduled first pass reads, sorts, answers and fixes small bugs; daily and weekly digests, bins as milestones, away mode; design `design/SSE4-feedback-loop-design.md`, run rules `feedback/first-pass.md` |
| `status/across-tracks.md` | each row names its owners | umbrella rows for MF, Y, GH, ND, TG, the converter module |
| `status/fact-registry.md` | Build the fact name registry | FR: the fact table (`crates/sse-record/fact-table.json`), its lint and write gate, `facts.ts` |

Added after 18:15 UTC: "Verify every cited paper" (`status/citations.md`, PR 471; master citation list, daily Consensus batches), "Build quality tiers and speed probe" (`status/quality-tiers.md`, PR 470), "Build detail ladder and world textures" (`status/detail-ladder.md`, PR 467), "Build aurorae and night lights" (`status/aurora.md`, PR 469). Designs: "Design visual polish and flourishes" (accepted, note in `handover/design/`); the exotic objects note's section 15 adds pulsating stars (XO19) and clocks (XO20); outside models and the kernel as a module (track OM, PR 484) is banked, not accepted.

Design (Fable) threads take design questions for their notes: "Bring Atomic Rockets into SSE4" (RK), "Design exotic stars and black holes" (XO). Every status file named here is on main (25 Nov 11:30 UTC); `handover/status-on-open-prs.md` says which PR brought each. Threads marked "none yet" were asked to start a file.

A package that does not fit a file goes in its owner thread's file. A new track gets a new file and one line in the table above. Milestone M1 "Proven core" (K0 to K6) is complete.

**Since 19 Nov (Alex): `main` is the default branch.** New work branches from `main` and arrives as a pull request
into `main`; its checks pass before merge. The old track branches are kept, not deleted.

Each track keeps to its own crates and folders. Integration points are listed at the end of each package log. UI work stays in `packages/ui-contract`, `packages/skins`, `packages/chart-grammar`, `packages/views`, `packages/shell`, `tests/ui`; it does not touch `/crates`, and a missing kernel op is reported in the package log.

## Deployment
**Beta and production (Alex 7 Dec 2026).** Two Workers from one `wrangler.jsonc`, both Workers Builds with build
`npm run build` (scripts/build-site.sh, writes dist/):
- beta: Worker `star-system-explorer`, deploy `npx wrangler deploy`, production branch `main`; other branches get
  preview versions here. Serves https://v4.starsystemx.com until the cutover, then https://beta.starsystemx.com.
- production: Worker `star-system-explorer-production`, deploy `npx wrangler deploy --env production`, production
  branch `release`, no preview builds. Serves https://starsystemx.com from the cutover.
- The cutover (Alex 7 Dec: "V3 will move to legacy.starsystemx.com leaving the root and beta URLs for V4"): V3
  answers at legacy first; then the root and beta hostnames move to the two Workers; v4.starsystemx.com forwards
  with path and fragment, so old links still open. Thread "Split beta and production deploys" holds the steps.
Browsers keep storage per hostname and each Worker has its own rooms, so beta never opens a production save.
**Cutting a release** (only on Alex's word): tag a main commit whose ci run on main went green, `v4.0.0-alpha.N`
now and `v4.0.0` at launch (a GitHub release does the same). `.github/workflows/release.yml` refuses a tag off main
or without a green main run, else moves `release` to it; tagging an older release rolls production back. Each build
says what it is in `dist/build.json` and on the start sheet (scripts/build-stamp.mjs: channel, commit, tag). Links a
build makes (postcards) point at the site the page is on, never a hard-coded host. `ci.yml` only tests. Main checks only its latest head: a run on `main`
is never cancelled once started, but GitHub keeps one waiting run per concurrency group and drops the older waiting one
when a newer push arrives (13 of 17 `main` runs on 26 Nov were dropped this way; the comment in `ci.yml` saying runs on
`main` are never cancelled is wrong on this point). Left as it is on purpose (coordinator, 26 Nov 22:11 UTC): checking
every merged head would add about a dozen full runs a day to a queue that is already the bottleneck. Cloudflare
builds every merge to `main` (4 to 10 minutes each). When merges come faster than that, a waiting build can show as
Skipped, but the next build on `main` contains it, so the site catches up. Alex checked on 25 Nov 01:36 UTC and found
every build Ready; nothing needs changing in Cloudflare and no GitHub deploy workflow is wanted.
The site is the GM shell (chart room) at `/`, the players page at `/players.html` and the cross-device check page at `/harness/`.

## How to resume
1. Read `/CLAUDE.md`, then this file, then the log of the last package. Any view or renderer package also follows `rendering-rules.md` (no precision jiggle: local orbits, nested frames, camera-relative numbers).
2. `cargo test --workspace` must pass before you change anything.
3. Open your track's file in `status/` and take the first package marked "next"; write its log in `packages/` as you go (evidence packet format: build plan section 2).
   Screenshots are not committed (they had grown to 73 MB of the repo). Write them to `handover/packages/<PKG>-screens/` as before, which git now ignores, and copy that folder to the project files at `sse4/handover-screens/<PKG>-screens/`, where every earlier package's screenshots now live. Links in package logs such as `U16-screens/` mean that folder.
4. At the end of a package: `scripts/check.sh`, update your track's file in `status/`, re-sync `design/`, commit as FrunkQ, push.

## Environment
Rust 1.97.0 (rust-toolchain.toml, wasm32 target), wasm-bindgen-cli 0.2.130, Node 22 (`npm install`), Playwright for browser checks. Install and run: see README. UI: Svelte 5.58, Vite 8.3; `npm run ui:check`, `npm run ui:test`, `scripts/build-shell.sh`, `node tests/ui/shell.e2e.mjs`.
