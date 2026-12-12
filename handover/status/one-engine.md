# Status: the one collapse engine (track R)

Owner thread: "Build the one collapse engine" (Opus, 6 Dec 2026). Covers R0 to R7 of the plan in
`handover/audits/one-collapse-logic-2026-12-06.md` (section 5). Interface: `design/SSE4-one-engine-interface.md`.

Alex's ask (6 Dec 2026): one system, tuned by external parameters, turns anything statistical into a
specific kept thing at every level, from galaxies out of filament matter to one rock, each drawing from
its parent's budget and carrying a history. Built to the audit's recommendations on its questions 3 to 5
(the ground's 32-bit key is a second key family; scenery has no stock until kept; a look never stores
unless the thing would otherwise vanish, while naming, visiting, scanning and editing always store).

Only the owner thread edits this file. One row per package, updated in the same pull request.

**Interface state: R0 shape agreed with the star map, rocks, caves and landform-label builders on
6 Dec 2026; it becomes stable when R0 merges.** New levels add a row to a pack's `levels.json` and
register their plug-ins in the crate that owns the physics; they never write a keeper or pin type of their own.

| Package | State | Log |
|---|---|---|
| R0 the engine: `Thing` record, level rows (`sse.levels/1`), `keep_event` / `release_event` / `kept` / `kept_of`, the harness (closure, order of looking, two ends); stars moved onto it (`promote_star`, slot pins, the new `keep_thing` op) | done, PR 1009 merged 9 Dec (90ed0a5c); interface stable | `packages/R0-one-engine.md` |
| R0b part 1 authored things: key family `authored` (draws nothing: no count, share, place, life or stock; kept by its edit), `also_facts` on a row, the `place` row in `packs/base-surface/levels.json`, op `make_thing {address, level, facts}` (refuses a second make with `already_made`, a drawn level, a bad authored key, facts outside the row's prefixes); authored keys `@` + `[a-z0-9-]`, at most 48 (`levels::authored_key`) | done, PR 1142 merged 10 Dec (3a586f6b) | `packages/R0b-authored-things.md` |
| Vent level (rays thread, PQ17 part four): row `vent` in `packs/base-surface/levels.json`, plug-in `surface.vents.heat`, facts vent.power, plume_height, ring_radius, patera_radius, kind; kept through keep_thing, read back on survey. Open: kept vents ignore the date; rings don't fade | done, PR 1148 (6008cef2) | `packages/PQ9-PQ17.md` |
| R0b catalogues and shipped samples entered by reference: one keep event (how catalogued) naming the built-in sheet and its fingerprint, facts rebuilt from `sse_builtin`, stale answered when the fingerprint differs; Sol entry today is 64 events, about 50 KB of a 61 KB save ("Fix lost writes in saves and shared play" switches openSol, starters and enterFacts to it); plus authored things: a row form with `authored_only: true` (stock none, no key family), a `place` row, and op `make_thing {address, level, facts}` writing one record with how authored, kept_by [edit]; first user GM places `<body>/feature:@<slug>`, kind in shared `feature.kind`, rest `place.*` (place.lat, place.lon, place.at; no units in names) (agreed 7 Dec with on-planet navigation) | after R0 | |
| RA addresses (Alex 7 Dec, yes to the lock-in review section 3.4): one grammar document with a registry of kinds, lower-case keys and a length cap; a TypeScript `Address` generated from `sse_core::Address` (about 91 hand-split sites); stable keys in place of positions: Sol by sheet id (`ui-contract/src/sol.ts`, walks that hard-code `sys:sol/body:3`), planets by rank (`sse-formation/src/accrete.rs`), every feature on `<kind>@<place key>` (`impacts.rs`, `named.rs`), the sector in Traveller imports (`sse-codes/src/import.rs`), V3 imports as `sys:@<slug>` (agreed with the V3 importer thread 7 Dec: keys `[a-z0-9-]`, at most 48 characters, a cut key ends `-` plus a 6-character hash tail, clashes take `-2`, `-3`, the V3 id kept as a provenance fact; Traveller imports `sys:@<sector slug>-<hex>`; imported stars `star:@<slug>` like grown systems' `star:` segments, bodies `body:@<slug>`, craft `craft:@<slug>`); the authored `@` namespace enforced (`clip.ts`, `templates.rs` break it). Rides with R0b as one core golden change. File and line notes: project files `sse4/audits/lock-in-reads/addresses-names-links.md` | after R0 | |
| R5 the stored record: SI fact names from the fact-name registry, no Rust struct as text; stored facts the truth for grown systems (`adopt.rs` near 1584); held worked-out values (`held.<fact>`, `.reason`, `.secret`, `.by` on the Thing; computed fact kept beside it for the honesty mark; every flow reads through one accessor `fact_of`; redraw never moves `held.*`; agreed 7 Dec with the V3 importer and identity threads); op `redraw_kept {before_epoch, dry_run}` for "update to newer physics" (agreed with "Give builds and campaigns an identity") | after RA, before any new level | |
| R1 stars through time, the neighbourhood stream as a level row, close passes as real star stubs with two ends | the star map thread builds it on R0 | |
| R2 rocks as a level row (`ground.rocks.golombek`, Rust mirror of the renderer draw) | waits on R0; rocks thread's draw is the row's source | |
| R3 landforms, caves, listed craters as rows; discovered = kept by `scan` | waits on R0 | |
| R4 belts and small bodies (CC8) | not started | |
| R5 star to system, world and companion pins through the one Pin (CC6 part) | not started | |
| R6 haloes and galaxies as a row | not started | |
| R7 delete the old paths (G0 patch, `StarSystem.pinned`, old pin types) | not started | |

Follow-ups noted from "Review architecture for duplicated systems" (6 Dec, project file
`sse4/audits/duplicated-systems-2026-12-06.md` rows 4, 5, 7): one seed scope owned by the level key
(82 `Seed::from_text` sites, five hash families); the private Poisson streams as the count rule in time;
five authoring doors toward the one Pin; older feature-id spellings; one SI body view designed with `Thing`.

Requirement taken on (coordinator, 6 Dec 16:00, from the review's second pass, sections 1.2, 3.1, 3.7): an edit to a
resolved thing must reach everything derived from it (edits-reach design). Proven today: on a grown system
`set_authored` on `body.mass` or `body.radius` changes the fact and nothing else, because `worlds_at` builds bodies
from the formation run (`adopt.rs` near 1578) and never from facts. The kept Thing must be the one source both
paths read; this lands with R5 and the one body view, not R0. Also noted there: Poisson defined eight times with
different cut-offs (move `Distribution` beside `Draws` in `sse-core`), and the universe seed missing at five weather sites.

Owed (agreed with "Wire or remove the three unused engines", 6 Dec): `sse_world::WorldStack::address_of` still mints the
authored `@` form (`shell:@ocean`), used by life's habitat rules (`sse-life/src/habitat.rs` near 540 and 586). Generated
stacks should mint `shell:<key>` and `feature:<kind>@<key>`; that switch lands as TE2's first step or with R5, whichever
comes first, with one golden move. Hand-made stacks keep `@`.

Next after R0 (coordinator, 7 Dec, for "Design one API to drive the app", project file
`sse4/designs/SSE4-drive-api-design.md`, review row 7): a TypeScript address type generated from the Rust
`sse_core::Address`, so there is one parser; agree its shape with that design thread and bundle it with R0b.
