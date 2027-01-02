# START HERE

The index and the standing rules for anyone building SSE4. It holds no state: what is done and next is in each track's
file in `handover/status/`. Live alpha: v4.starsystemx.com. `main` is the default branch.

Read in this order:

1. `/CLAUDE.md` (repo rules), then this page.
2. `/README.md` for what SSE4 is, how it is put together, and how to build it.
3. Your track's file in `handover/status/`, then the log of its last package in `handover/packages/`.
4. `handover/design/SSE4-build-plan.md` sections 1 and 2, and your track's design note.

## How Alex wants work done (standing rules)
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
  - **A red "PC GPU" on `main` is fixed at once by whoever merged last**; any thread that sees it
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
- **Localised checks: a pull request runs only the checks its files can affect; main runs everything** (Alex, 30 Dec 2026:
  "We should do FULL ones peiodically to catch something we misseedd - BUT for most a localised check"; "Yes, both steps").
  - **Windows and macOS Rust run on `main`, not on pull requests.** A PR merges on Linux green. The Linux Rust job runs
    only when a file its tests read has changed (crates, packs, store packs, goldens, fixtures, and what they name
    elsewhere); an interface change skips it. `scripts/ci-areas.py` decides, and a path it does not know runs
    everything. Try it: `python3 scripts/ci-areas.py origin/main HEAD`. Every browser test still runs.
  - **`main` is the full run**: every system and every browser test, one run at a time, never cancelled once started, the
    newest merge next. The nightly run has a place of its own.
  - **A red `main` is mended first, by the thread whose merge it was.** The run's `red-main` job lists the merges since
    main was last green, with their threads. The coordinator tells them; if none is clearly the cause, whoever merged
    last takes it. Not mended by the next full run: take the merge back out. After merging, look at the `ci` run on
    `main` (Actions tab, or `gh api "repos/FrunkQ/star-system-explorer/actions/runs?branch=main&per_page=5"`).
  - **Browser tests by area: trial only, nothing is skipped yet.** The nightly run records which source files each browser
    test uses (`tests/ui/used.mjs`), and each PR's `changes` job prints what a picker would have run (`tests/ui/pick.mjs`,
    the line starting `PICK`). It is switched on only after at least three days in which it would have missed no real
    failure. To record one test here: build with `SSE_SOURCEMAP=1`, then the command at the top of `used.mjs`.
  - A fault that a skipped check would have caught also gets a case in `scripts/test-ci-areas.py`.
  - **This is for the alpha. After beta, back to the full set** (Alex, 30 Dec 2026: "after beta - back to full test
    suite"): set `FULL_PULL_REQUESTS` to "yes" at the top of `ci.yml`.
- **Fewer, larger PRs** (Alex, 1 Dec 21:16 UTC: "less PRs and they are slow"): each CI run takes one to two hours, so
  batch related work into one PR rather than many small ones.
- **Documents are never their own PR** (Alex, 2 Dec 00:24 UTC: "documents being PRs - nah - just bundle them with the
  first associated code - less PRs - less hassle"): a design, scope note or status write-up rides in the first PR
  that carries code for it. A design with no code yet waits on its branch or in project files until then.
- **No V4 backward compatibility** (Alex, 2 Dec 00:13 UTC: "v3 is our only backward compatibility issue and that will
  just be an importer... there is no v4 backward compat"): no migration code or shims to keep older V4 universes,
  campaigns or pack versions loading. The V3 importer is the only compatibility work.
- **The kernel may pass 25 MiB, but keep it small** (Alex, 31 Dec): Cloudflare takes no site file over 25 MiB, so past that
  the build leaves the kernel out of the site and serves it from the bucket (`handover/packages/SZ6-kernel-from-the-bucket.md`).
  Every first visit downloads it, so size still counts: `scripts/check-kernel-size.sh` warns from 21.5 MiB (Alex, 17 Dec), and
  still fails any other file over 25 MiB. Large data belongs in fetched pack files, not compiled into the kernel. Shipped code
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
  The hash harness and the engine golden scenarios are their own wasm (`crates/sse-harness-wasm`), never in the players'
  kernel; the check page runs the contract on the players' own file. The op table's and the quantity kinds' descriptions
  are left out of it too, in two generated files in `packages/contracts/src/generated/` (SZ1,
  `handover/packages/SZ1-smaller-kernel.md`). **Added or changed an op, an op's argument or comment, or a quantity kind (a
  new physics block often brings one)? Run these two, then commit that whole folder, or CI fails on it:**
  `cargo test -p sse-kernel --lib is_written` (writes `ops.ts`, `op-notes.json`) and
  `cargo test -p sse-atoms --lib kind_notes` (writes `kind-notes.json`). In a merge, take either side of a generated file
  and run them again. CI builds the kernel once per run, in its `kernel` job, and hands it to the jobs that test it; its size line is in that job's log.
  The start-up built-in files travel as four content-hashed bundles (physics, Sol, reference and atlas, the rest;
  `scripts/build-builtin.mjs`).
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

## Where everything lives

| What | Where |
|---|---|
| Repo rules | `/CLAUDE.md`, `clippy.toml`, `scripts/check.sh` |
| What SSE4 is, layout, install, checks | `/README.md` |
| Design notes (each says at its top whether it is accepted) | `handover/design/SSE4-*.md`; authority `SSE4-design-handoff.md`; join-up order `SSE4-coming-together.md` |
| Rulings during the build | `handover/decisions.md` |
| Track status | `handover/status/<track>.md` (tables below) |
| Package logs and evidence | `handover/packages/<PKG>.md` |
| How to add a kernel op | `handover/how-to-add-an-op.md` |
| Fudge register, citations | `docs/fudges.md`, `docs/citations.md`; the check of every cited paper and its master list `handover/citations/` (README there). The app's acknowledgements page is built from all of them at each build: `handover/packages/ACK1-acknowledgements-page.md` |
| Blind critics for pictures and clips (the loop, its prompts, its limits) | `handover/fresh-eyes.md`, `scripts/trailer/fresh-eyes.mjs` |
| Interface style, top-level UI | `handover/interface-style.md`, `handover/design/SSE4-top-level-ui-and-onboarding.md` |
| Audits | `handover/audits/`, and the dated ones listed under the status tables |
| Memory of the first Claude account (to 25 Nov 2026) | `handover/memory/`: dated notes, check anything there against `main` |
| Screenshots, mock-ups, trailer clips | Not in the repo: project files `sse4/`, and `C:\Development\sse4-project-files\` on Alex's PC |
| Alex's PC (AC-ProArt) | `C:\Development`: `star-system-explorer` (follows `main`), `star-system-explorer-v2` (V3 source, code in `star-system-generator`), `sse4-real-saves` (real V3 saves), `sse4-trailer-gpu` (trailer clips) |
| Sister sites | Explorers `FrunkQ/starsystemx-creator-hub`; converter `FrunkQ/starsystem-convert` |

## Goldens, figures and commands (standing rules)

- **Frozen physics for the golden** (Alex 18:07 UTC): the shared contract golden may run on a frozen copy of the base-physics pack, with the live pack's loading tested separately. Built: the contract runs on `tests/fixtures/packs/base-physics.json`.
- **Golden lane (by area, 25 Nov, the coordinator's call on Alex's "split the golden by area"):** the contract golden is split.
  - **Areas.** New contract cases go in `tests/contract/areas/<area>.json`, never in `tests/contract/requests.json`. Each area file runs on a fresh kernel, starting with its own `load_stack` (`"$pack:base-physics"` and so on) and `open_universe`. Its golden is `tests/golden/areas/<area>.jsonl`. One area per owning thread; create the file if your area has none. Bless with `SSE_BLESS=1 cargo test -p sse-kernel contract`.
  - **Core.** `requests.json` (closed at 380 cases, `CORE_CASES` in `crates/sse-kernel/src/tests.rs`; kernel PR 536) and `tests/golden/contract.jsonl` are closed: the test `the_core_sequence_is_closed` fails on an appended case. Their lines still move when an op's output really changes (a physics change, a new field), and that is a core change: one at a time, in the coordinator's order.
  - **Parallel.** A PR that changes only its own area's golden (and its own crate's goldens, such as `nav.json`) may merge as soon as it is green, in parallel with other areas. After merging main it re-blesses; only its own area file should show in the diff. If core lines move too, it queues in the core lane.
  - **Frozen physics.** The contract runs on the frozen `tests/fixtures/packs/base-physics.json`, so editing the live `packs/base-physics` text does not move it. Formula blocks are compiled in, though, so a changed or new formula still moves the manifest and stack hashes in core.
  - **Masked lines.** The op lists (hello, unknown op) are masked and checked against `ops()`. The reach report's lists are one file per block in `tests/golden/reach/<constant>/<block>.txt` (27 Nov; before, one line per block in `contract-reach.txt`, where neighbouring new blocks conflicted). A new block is a new file: bless with `SSE_BLESS=1 cargo test -p sse-kernel contract_matches_golden`.
  - **Areas:** the files in `tests/golden/areas/`. Map of areas to threads: `handover/packages/GS2-golden-split-part-two.md`.
- **Data sheet UI copy:** after any change to the data sheet or `scripts/build-ui-reference.py`, merge main, run `python3 scripts/build-ui-reference.py`, then `--check`, before merging.
- **"Call me if there is a stop"** (Alex): if a stage is blocked on him, ask him; don't wait silently.
- **Figures go through one door (ED1a, accepted; check lands with the editing thread's PR):** a screen never formats its own numbers. Use `packages/ui-contract/src/figures.ts` (`say`, `sayText`, `sayFact`, `sayNumber`, `roundTo`). `tests/ui/figures-ledger.test.ts` counts `toFixed`, `toPrecision` and `toLocaleString` per file under views, shell, chart-grammar, ui-contract and renderer against `tests/ui/figures-ledger.json`: a file's count may go down, never up, and a new file starts at zero. After removing calls, rewrite the ledger with `WRITE_LEDGER=1 node --test tests/ui/figures-ledger.test.ts`.
- **Every trigger goes through the command door (8 Dec 2026, from the drive API design Alex accepted 7 Dec):** a new button, key, menu item or start line in the GM shell is a row of `packages/ui-contract/src/screen-commands.ts` called as `drive(id, args)`, never a direct call; `tests/ui/door-triggers.test.ts` fails a new App.svelte handler that skips it. Going somewhere is one record and one `go` (bookmarks, place links, postcards). Tests may use the door (`drive()` in `tests/ui/harness.mjs`) only to reach their start, never for the press under test or the walk's budget. Ruling row: `decisions/0020-rulings-during-the-build/2026-12-08-one-door-for-triggers.md`.
- **Consensus for research** (Alex, 24 Nov): use the Consensus connector yourself for deep research; don't write briefs for Alex.
- Other rulings of 24 Nov (Composite band, Hazard map, seas, pulsar glitches, CoolProp only in scratch with his yes) are in `handover/memory/sse4-rulings-24nov-evening.md`.

## Standing rule: real physics, documented fudges (Alex, 19 Nov 2026)
In his words: "the physics is WAY more interesting than faking it. But understand a browser has limited capability. Fall on physics rather than simplification where practical. If we decide to "fudge" it is a known and documented fudge with a damn fine reason to exist."

- Every deliberate simplification, stand-in or tuned constant goes in `docs/fudges.md` (where it lives, why it exists, what real physics would replace it) in the same PR that adds it.
- Every reference, published relation or quoted constant goes in `docs/citations.md` with its check status (verified, corrected, unverified). Check a relation against its source before relying on it.
- **Master citation list (from PR 471, thread "Verify every cited paper"):** a new citation in a pack or in the code fails the checks until it is added to the master list with `python3 scripts/citations.py --add`. The list (about 1,800 sources, tiered, with statuses) and how papers are verified (with Consensus) are in `handover/citations/README.md`. Still also add the citation to `docs/citations.md` with its status.
- **Shared lists are one file per entry (27 Nov 2026), so unrelated PRs never conflict on them:** the master citation list is `handover/citations/papers/` (one file per paper; `--add` writes only new files), and the atom count in `sse-atoms` is derived from the declarations (adding an atom needs no number edited; `ATOM_FLOOR` drops only for a removal on purpose). A branch from before this that changed `handover/citations/master.jsonl`: take main's deletion and rerun `--add` (README there).

## Standing rule: physics in the chain blocks, each with a view (Alex, 19 Nov 2026)
In his words: "try and do everything in the physics chain blocks... other than Big Blocks. And have a UI element that makes sense to visualise".

- New physics goes into the editable, cited flows of small blocks (atoms and boxes) by default.
- "Big Blocks" (heavy engine or simulator blocks: the classifier, weather, geology, stellar evolution and the like) only for what truly cannot be expressed as a flow, and each says why in `docs/fudges.md`.
- Each block or Big Block has a UI element that makes sense to visualise what it does.
- Logic hidden in Rust that could be a flow is listed in `docs/fudges.md` (section "Candidates to move into flows") until it moves.

## Standing rule: one engine, nothing built twice (Alex, 26 Dec 2026)
In his words: "DO NOT LET US HAVE repetition. Build one system to support all", and "yes to all - get the core engine
fixed and lets inform future [agents] about it". Ruling row:
`decisions/0020-rulings-during-the-build/2026-12-26-one-engine-nothing-twice.md`.

1. **Look before you build.** Search the status tables below, the design notes and the code for a system that already does
   the job, and use or extend it. Ask the coordinator before building anything that runs beside an existing one, and
   whenever you are unsure.
2. **Stay on your job.** A fault found outside it is reported to the coordinator, not fixed.
3. **New physics arrives only as a block in a flow, or in a declared engine stage.** A flow says where it starts (its
   `starts` line); an engine declares what starts it through `sse_physics::starts` as its laws move into blocks. New
   physics never sits in a Rust loop that nothing declares. See `status/chain-triggers.md`.
4. **The Rust laws still to move go in this order:** formation, air and sea, the kernel's own, navigation, weather,
   surface, cosmos last. See `status/physics-debt.md`, which also says how `// plumbing:` marks are counted.
5. **Air that ages (AG) is the one system for air and sea loss.** Escape, the date the seas go and the loss of a young
   world's envelope are terms on its store, on the collapse engine's dated books. Build no other. See `status/air-ages.md`
   and `design/SSE4-air-that-ages-design.md`; its recommendations are accepted.
6. **The kernel answers "this world at this date" once, for every view.** Card, globe, climate, ground and sky read that
   one answer (TP11 in `status/time-scales.md`); no screen works out a world's state at a date for itself. It comes
   before the next step of the star's death from the ground.

These say what is to be built, not that it is built: each track's status file says how far it has got.

## Banked ideas (not accepted, nothing queued)

Design notes kept for the future. They are **not** rulings and no builder starts on them without Alex's own yes.

- `design/SSE4-outside-models-design.md` (track OM, banked 24 Nov 2026): a scientist's own model feeding a physics flow through recorded answers, and the kernel as a published module. Alex: "find a proper use case first". Revisit when a real use case appears.

## Status files

One small file per track, edited only by the thread that owns it. Each names its owner thread, its design note, whether
Alex accepted it, and its packages, done and next. **Do not add package rows or state here.** A package that fits no
file goes in its owner thread's file; a new track gets a new file and one short line below.

The order in which tracks are joined up into the app is the six stages of `design/SSE4-coming-together.md`. Its section 4
gives one lane to each change that touches many blocks: read it before a sweep or a pull request that changes golden hashes.

New work branches from `main` and arrives as a pull request into `main`. Each track keeps to its own crates and folders.
UI work stays in `packages/` and `tests/ui`; it does not touch `/crates`, and a missing kernel op is reported in the
package log. Track letters (AT, XO, GZ and the rest) are for code and logs only, never shown in the product.

### Kernel and shared machinery

| Status file | Covers |
|---|---|
| `status/kernel.md` | The kernel's own packages (K, J, C, T, G, L, E), the golden split |
| `status/kernel-handoffs.md` | Packages the kernel thread handed off: arm sign, atmosphere advice, V3 pairs on import |
| `status/proven-core.md` | Physics and surfaces (P, F, S, SF, B), sources of magnetic fields, phase profiles |
| `status/one-engine.md` | R: one engine that turns odds into kept things at every level |
| `status/body-view.md` | BV: one view of a body, read by every crate |
| `status/time-scales.md` | TP: one time axis and pipeline for every scale |
| `status/kept-results.md` | KR: one store for worked-out results; speed |
| `status/settings-door.md` | SD: one door for pack settings; the pack contract `sse.pack/2` |
| `status/edits-reach.md` | ER: an edit reaches every result that depends on it |
| `status/physics-debt.md` | RB: physics written in Rust moved into blocks; the repeat box |
| `status/headline-blocks.md` | BE6: ten headline relations, one block each |
| `status/chain-triggers.md` | CT: what starts a physics chain or an engine; chains of one's own |
| `status/conserved-chain.md` | CC: mass and elements carried from the web to a crater |
| `status/light-door.md` | LD: one door for the light arriving at a place |
| `status/phase-unification.md` | PU: one substance door for every phase and mixture |
| `status/fact-registry.md` | FR: the fact name table and its lint |
| `status/across-tracks.md` | Work that spans tracks (MF, Y, GH, ND, TG, the converter module) |
| `status/performance.md` | PF: performance readout and minimum spec |
| `status/offline.md` | OF: the app and packs kept on a device, and what leaves it |

### Galaxies, stars and the sky

| Status file | Covers |
|---|---|
| `status/cosmic-web.md` | The web in 3D and True |
| `status/galaxy.md` | Galaxy charts and histories; Your systems |
| `status/real-catalogues.md` | RW: measured stars, planets and small bodies; the real Milky Way; the Detail control |
| `status/star-census.md` | B2 to B6: star kinds and remnants |
| `status/binaries.md` | BX: star pairs that live together |
| `status/star-pairs-general.md` | GP: general star pairs from packs |
| `status/stellar-classes.md` | STC: every star's formal class |
| `status/star-classes.md` | SC: the star class gallery and picker |
| `status/star-look.md` | SG: glow, churn, flares |
| `status/exotic-objects.md` | XO: black holes, discs, pulsars, the Hazard map |
| `status/transients.md` | TF: supernovae and other flashes on the large maps |
| `status/light.md` | O: light, night sky, nebulae, field effects |
| `status/sky-backdrop.md` | The shared starfield behind every True view |

### Worlds: how they form and what they do

| Status file | Covers |
|---|---|
| `status/formation-screen.md` | F10: the Formation screen |
| `status/heat-flow.md` | HF: heat a world makes and loses |
| `status/melt-and-heat.md` | HF: melting inside worlds (design) |
| `status/tidal-orbits.md` | HF: the orbit side of tidal heat (design) |
| `status/heat-screen.md` | HV: a world's Energy flow screen |
| `status/weather.md` | W: climate, weather, seas |
| `status/vegetation.md` | VG: pigments, living cover, tint and canopy carpet, plant kinds, plants up close |
| `status/jungle-drop.md` | CP, GC, WX, DM, TV: things built on the ground, landing decks, the storm, the film |
| `status/base-maker.md` | BM: bases and orbital colonies generated or built by hand, the Base yard, roads, game codes |
| `status/launch.md` | LP: launch pads, the climb to orbit and the takeoff film |
| `status/mission-scenarios.md` | MS: how many flights a plan takes, from a pack's scenario record and its flights |
| `status/making-by-hand.md` | MK: one way to make and edit things by hand: drafts, parts, fields, save |
| `status/space-centres.md` | LS: the real launch sites as a pack, launch pads for bases, finer ground patches |
| `status/landing-blast.md` | LB: the ground a landing blasts, and the dust it raises |
| `status/floating.md` | FL: how craft float, splash down and launch in any liquid |
| `status/hoppers.md` | HP: a landed craft hops to another place on its world |
| `status/any-ship.md` | LA: whether and how any craft can land anywhere, from its own parts |
| `status/dive.md` | DV: ships diving to stations that float in deep air |
| `status/fuelling.md` | FU: how much fuel to load for a launch or a landing |
| `status/east-west-climate.md` | East-west climate |
| `status/climate-zones.md` | Climate zones and extremes |
| `status/ocean-currents.md` | OC: heat carried by seas |
| `status/shade.md` | SH: shadows on climate |
| `status/air-ages.md` | AG: air that ages, the one system for air and sea loss |
| `status/plasma.md` | PL: plasma and radiation onto moons |
| `status/shrinking-worlds-and-thin-air.md` | TX: shrinking worlds and exospheres (design) |
| `status/world-histories.md` | WH: writing a world's history by hand (design) |
| `status/system-edit.md` | WH: the system edit screen |
| `status/life-energy.md` | LE: life from the energy it can get (design) |
| `status/coorbital.md` | CO: Trojans for any world |
| `status/small-bodies.md` | SB: asteroids, comets and ring members up close |
| `status/ring-and-belt-editing.md` | RB (rings and belts): editing them as one mechanism (design) |
| `status/giant-lab.md` | GL: giants made from a gas mix |

### Pictures

| Status file | Covers |
|---|---|
| `status/render-engine.md` | UR: one render engine for every level |
| `status/world-stage.md` | STG: one stage every 3D view draws through |
| `status/renderer.md` | R: the photoreal renderer |
| `status/picture-quality.md` | PQ: worlds against their photographs |
| `status/world-pictures.md` | WP: each world drawn once and reused |
| `status/detail-ladder.md` | VP3, VP6: world textures and detail |
| `status/quality-tiers.md` | VP4, VP5: quality tiers and the speed probe |
| `status/flourish.md` | FL: stand-in pictures while things move |
| `status/picture-clock.md` | CLK: all motion runs on the campaign's clock |
| `status/true-air.md` | TA: giants' bands, clouds, hazes |
| `status/true-surface.md` | Plumes, frosts, hot glow |
| `status/rocky-clouds.md` | RC: rocky worlds' clouds by stirring |
| `status/aurora.md` | Aurorae and night lights |
| `status/eruptions.md` | Volcanoes that erupt: lava, plumes, dust |
| `status/lights.md` | LT: one light system for lamps, ships and the camera |
| `status/surface-timelapse.md` | Surface time-lapse and drawing the sea |
| `status/wireframe.md` | WF: Wireframe's four looks |
| `status/material-library.md` | YD9: textures and materials for built things |

### The ground

| Status file | Covers |
|---|---|
| `status/ground-atlas.md` | GA (ground atlas): one ground atlas per world |
| `status/ground-up-close.md` | GU: the ground up close |
| `status/real-ground.md` | L7: real NASA heights and names |
| `status/way-down.md` | DN: orbit to ground in one view |
| `status/landing.md` | LR: the landing run-through |
| `status/on-planet-navigation.md` | NAV: the map on the ground and jumps |

### Screens, camera and travel

| Status file | Covers |
|---|---|
| `status/one-frame.md` | UF: one frame round the map at every level |
| `status/drive-screen.md` | DR3: the screen's commands and their one door |
| `status/chart-room.md` | U, V, N: the GM shell and player views |
| `status/three-desks.md` | TM: what each display shows on the three desks |
| `status/navigation.md` | NV: finding things, the object menu |
| `status/editing.md` | ED: editing planets, stars and systems |
| `status/camera-bar.md` | CB: one camera bar and shutter |
| `status/free-camera.md` | FC: one camera for every view |
| `status/lenses.md` | LN: one lens system |
| `status/from-here.md` | FH: standing views and sounds inside worlds |
| `status/grand-zoom.md` | GZ: the Grand Zoom and travelling between places |
| `status/postcards.md` | PC: postcards and hold backdrops |
| `status/travelogues.md` | TL: postcards that carry a journey |
| `status/guided-walks.md` | GW: guided walks and the front page |
| `status/atlas.md` | AT: the Atlas and its editions |
| `status/names-and-life.md` | Names gallery and Life board |

### Ships and spaceflight

| Status file | Covers |
|---|---|
| `status/travel.md` | V8: voyages, flight log, fuel |
| `status/ship-flight.md` | TV: ships that fly on the clock |
| `status/compound-ships.md` | CM: ships that separate and rejoin |
| `status/parts-yard.md` | YD: the Shipyard, for parts, sets and ships |
| `status/manifest.md` | MC: ship manifest and crew |
| `status/atomic-rockets.md` | RK: Atomic Rockets |
| `status/paper-spacecraft.md` | RK6: the Paper spacecraft pack |
| `status/historic-craft.md` | HC: historic craft in 3D |
| `status/ground-vehicles.md` | GV: ground vehicles, parked and driven |
| `status/spaceflight.md` | RS: the real spaceflight pack |
| `status/spaceflight-history.md` | SH (history): Roll call and In memory |
| `status/megastructures.md` | MG: megastructures, cities, terraforming gear (design) |
| `status/megastructure-shipyard.md` | MY: a megastructure's hull, ports and lights up close |
| `status/stellar-engines.md` | SX: engines that move a star and its worlds |

### Play, packs and helpers

| Status file | Covers |
|---|---|
| `status/run-desk.md` | RD, PB: the Run desk and the players' page |
| `status/traveller.md` | X3: the Traveller pack |
| `status/store-packs.md` | SP: making, finding and updating packs |
| `status/push-to-store.md` | PS: one Publish to Explorers sheet |
| `status/agents.md` | A: Orac, Minerva and Tars |
| `status/feedback.md` | FB: reports and Tars's first pass |
| `status/trailer.md` | Trailer footage and stills |

### Data and checking

| Status file | Covers |
|---|---|
| `status/data-sheet.md` | MP: the master data sheet |
| `status/naming.md` | NM: the naming engine |
| `status/citations.md` | CR: checking every cited paper |
| `status/paper-search-order.md` | The order paper searches go in |

### Audits kept with the status files (dated; not kept up to date)

| File | Question |
|---|---|
| `status/systems-audit-2026-11-29.md` | Which systems are finished, partly built or missing |
| `status/sse3-parity-2026-12-01.md` | Has every SSE3 capability reached SSE4? |
| `status/equation-blocks-audit-2026-11-29.md` | Are equation blocks truly editable? |
| `status/controls-walk-2026-11-29.md` | What each control promises and does |
| `status/photoreal-ladder-2026-12-06.md` | The picture at every level, web to cave |
| `status/slow-work-audit-2026-12-06.md` | Slow work to simplify or move to shaders |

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
when a newer push arrives (13 of 17 `main` runs on 26 Nov were dropped this way). Left as it is on purpose (coordinator, 26 Nov): checking every merged head would add about a dozen full runs a day.
Cloudflare builds every merge to `main` (4 to 10 minutes each). When merges come faster than that, a waiting build can
show as Skipped, but the next build on `main` contains it. No GitHub deploy workflow is wanted.
The site is the GM shell (chart room) at `/`, the players page at `/players.html` and the cross-device check page at `/harness/`.

## How to resume
1. Read `/CLAUDE.md`, then this file, then the log of the last package. Any view or renderer package also follows `rendering-rules.md` (no precision jiggle: local orbits, nested frames, camera-relative numbers).
2. `cargo test --workspace` must pass before you change anything.
3. Open your track's file in `status/` and take the first package marked "next"; write its log in `packages/` as you go (evidence packet format: build plan section 2).
   Screenshots are not committed; the README's own pictures in `docs/readme/` are the one exception. Write them to `handover/packages/<PKG>-screens/` as before, which git now ignores, and copy that folder to the project files at `sse4/handover-screens/<PKG>-screens/`, where every earlier package's screenshots now live. Links in package logs such as `U16-screens/` mean that folder.
4. At the end of a package: `scripts/check.sh`, update your track's file in `status/`, re-sync `design/`, commit as FrunkQ, push.

## Environment
Rust 1.97.0 (rust-toolchain.toml, wasm32 target), wasm-bindgen-cli 0.2.130, Node 22 (`npm install`), Playwright for browser checks. Install and run: see README. UI: Svelte 5.58, Vite 8.3; `npm run ui:check`, `npm run ui:test`, `scripts/build-shell.sh`, `node tests/ui/shell.e2e.mjs`.
