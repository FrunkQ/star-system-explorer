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
| R0 the engine: `Thing` record, level rows (`sse.levels/1`), `keep_event` / `release_event` / `kept` / `kept_of`, the harness (closure, order of looking, two ends); stars moved onto it (`promote_star`, slot pins, the new `keep_thing` op) | built, PR open | `packages/R0-one-engine.md` |
| R0b catalogues and shipped samples entered by reference: one keep event (how catalogued) naming the built-in sheet and its fingerprint, facts rebuilt from `sse_builtin`, stale answered when the fingerprint differs; Sol entry today is 64 events, about 50 KB of a 61 KB save ("Fix lost writes in saves and shared play" switches openSol, starters and enterFacts to it) | after R0 | |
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
