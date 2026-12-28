# Status: the one collapse engine (track R)

Owner thread: "Run the collapse engine top to bottom" (from 26 Dec 2026; before it "Build the one collapse engine"). Covers R0 to R7 of the plan in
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
| R0b part 1 authored things: key family `authored` (draws nothing: no count, share, place, life or stock; kept by its edit), `also_facts` on a row, the `place` row in `packs/base-surface/levels.json`, op `make_thing {address, level, facts}` (refuses a second make with `already_made`, a drawn level, a bad authored key, facts outside the row's prefixes); authored keys `@` + `[a-z0-9-]`, at most 48 (now `sse_core::slug`) | done, PR 1142 merged 10 Dec | `packages/R0b-authored-things.md` |
| R0b part 2 catalogues: op `enter_sheet`, one event, each row at its own id, a newer sheet offered and brought in without touching the table's edits; values held, citations read from the sheet | built, 26 Dec | `packages/RA-addresses-and-sheets.md` |
| RA addresses: one grammar (`design/SSE4-addresses.md`), a list of kinds, the table's `@` keys enforced, sectors in imports, one reader in the interface; feature ids went with R3 | built, 26 Dec; grown planets by rank go with R5, the rest of the hand splits as files are touched | `packages/RA-addresses-and-sheets.md` |
| R5 the stored record: SI fact names from the fact-name registry, no Rust struct as text; stored facts the truth for grown systems (`adopt.rs` near 1584); held worked-out values (`held.<fact>`, `.reason`, `.secret`, `.by` on the Thing; computed fact kept beside it for the honesty mark; every flow reads through one accessor `fact_of`; redraw never moves `held.*`; agreed 7 Dec with the V3 importer and identity threads); op `redraw_kept {before_epoch, dry_run}` for "update to newer physics" (agreed with "Give builds and campaigns an identity") | after RA, before any new level | |
| R1 stars through time, the neighbourhood stream as a level row, close passes as real star stubs with two ends | the star map thread builds it on R0 | |
| R2 rocks as a level row (`ground.rocks.golombek`, `sse-surface/src/rocks.rs`, the renderer's draw in Rust) | built, 26 Dec | `packages/R2-R3-features-on-the-engine.md` |
| R3 landforms, caves, craters and vents as rows, one finder each; `keep_scan`; `rename` keeps; every feature id on `<kind>@<place key>` (that part of RA) | built, 26 Dec; rivers, seas and ranges owed | `packages/R2-R3-features-on-the-engine.md` |
| R4 belts and small bodies (CC8) | not started | |
| R5 star to system, world and companion pins through the one Pin (CC6 part) | not started | |
| R6 haloes and galaxies as a row | in hand, 26 Dec: the engine's books (dated transfers, mass and turning together) built; GW0 and AM0 measured; GW1 built, the `halo` and `progenitor` rows on the books, galaxies fed by the web; the Milky Way is a fixed row of the catalogue, `halo:milky-way`, in every universe; GW2 (one quick estimate) and GW3 (real neighbours through time) built; AM1 built (each galaxy's mass and turning on the books, op `galaxy_spin`, start point `galaxy.drawn`); AM2 and AM4 built (disc sizes from the gas's own turning, gas and stars apart); next a companion's gas handed over pass by pass, with AM3 | `packages/R6-galaxies-on-the-engine.md` |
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
