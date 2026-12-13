# Status: store packs (track SP)

Owner thread: "Build store packs in the app" (from 29 Nov 2026; builds the app halves and owns this file). The note was written by "Design store packs" (Fable, design only, 27 Nov 2026). Explorers builder: thread "Build store packs on Explorers" (SP14 to SP17, Explorers halves). The coordinator also gave this thread ER3, "a pack replacing a built-in block" (edits-reach design; asked for by the megastructures design), which had no owner.

## Where it stands (1 Dec 2026, 09:10 UTC)

Alex, 29 Nov 19:42 UTC: "Go parallel" (this runs beside the other join-up work); small pieces that each land on their own, this note current at every step, so a pause of days loses nothing.

Order of pieces (each one PR, landed before the next opens):
1. SP1 and SP3, app side: kinds from contents, the `about` block. **Done**: PR 797.
2. Explorers reads the same table and cases, and `about.label`/`text` (SP1 and SP3 store side; fixes F3 there). **Done**: Explorers 0.73.0, PR 18, D-104 (Real data and Free only badges from `about.downloaded_data`; no database change).
3. SP9 `scripts/pack.mjs check|bundle|listing`. **Done**, PR 804 (`packages/SP9-pack-script.md`). Its shape and file checks run in `npm run ui:test`; CI also runs `node scripts/pack.mjs check` with the kernel resolve on the Linux Rust job (Alex, 30 Nov 01:21 UTC: "And the CI pack. Good to check."), about 2 seconds.
4. SP2 one layering rule (warnings first). Part 1 **done**, PR 808 (`packages/SP2a-layering-warnings.md`): overlaps found and shown, data `replaces` accepted, one-at-a-time listed. Part 2: own-id names, campaign's choice, preview before Add.
5. SP4 resolve route (Explorers) and the "this needs" sheet; then SP5 library and pins, SP6 Packs screen in three parts. Store half **done**: Explorers 0.74.0, PR 19, D-105, contract C-09. App sheet **done**, PR 813 (`handover/packages/SP4-needs-sheet.md`): opening a pack with unmet needs shows what it would fetch from Explorers (maker, licence, size, withdrawn) and what nobody has published; one press fetches each file through the three-way sha check plus the plan's own sha, then the existing preview; Add puts them below it.
6. ER3 blocks from the stack: needs one slot in the core golden lane (asked of the coordinator when ready). Widened 29 Nov 21:29 UTC (Alex agreed `status/equation-blocks-audit-2026-11-29.md` section 8 question 2, "i agree with your logic chain. Some will be inputs and outputs to core SSE4 - effectively acting as an API"), so ER3 is three parts:
   - ER3a the base formulas load from the stack (pack data, not `include_str!`), and a pack may replace a block's formula with an explicit `replaces`;
   - ER3b callers pass **named facts, not positions**: `sse_physics::run` takes the world's facts by kind and the block takes what its letters name, so a formula edited to use a new letter connects itself when the caller has that fact, and is refused in words when it does not ("this block now needs the star's metallicity, which nothing here provides");
   - ER3c blocks that are inputs and outputs of core SSE4 are an API: their output names, kinds and units are a contract listed in one place, a replacement must keep them (it may add inputs from facts the caller has), and the stack check says which contract a replacement breaks.
   The shrink-only copies check and compiling formulas on load belong to the thread "Check equation blocks are truly editable".
7. SP7, SP8, SP10, SP11 after those.
Design: `design/SSE4-store-packs-design.md`, **ACCEPTED by Alex 27 Nov 2026 12:02 to 12:05 UTC**; his rulings are in the note's section 13A (question 1 changed: kind is a label read from the contents, nothing refused). Builders may take the packages in order.

What it is, in one line: one way to make, find, stack, update and publish a pack. Kind becomes a label worked out from the contents; the shelf is read from the contents; one `about` block; prerequisites fetched from Explorers on one "this needs" sheet and checked by fingerprint; one layering rule for data as for flows; campaigns pin exact versions and updates are offered, never applied unasked; Make a pack and Publish from the Packs screen; V3 items marked and opened through the importer.

It builds on, and does not replace: paid packs (PP, PK), compound ships' parts packs (CM16 to CM18), detail expansion packs (RW8), the Open door, and Explorers D-98 and D-99.

Only the owner thread edits this file. Build threads update their rows in the same PR as the package.

| Package | State | Log |
|---|---|---|
| SP1 kind as a label worked out from contents | app half built: one table `crates/sse-pack/pack-contents.json`, kernel `label.rs`, app `pack-label.ts`, shared cases, card lines on the Packs screen (PR 797). Store half done: Explorers 0.73.0 (PR 18, D-104) reads a copy of the table and runs the same cases. The copy lacks the `one_at_a_time` key added by SP2 (the store does not read it); copy the file across when the store is next touched | `packages/SP1-SP3-pack-label.md` |
| SP2 one layering rule for data | part 1 done (PR 808): `layering.rs`, `pack-layering.ts`, shared cases, data `replaces`, "Where packs overlap" on the Packs screen. Part 2 (own-id names, campaign's choice) next | `packages/SP2a-layering-warnings.md` |
| SP3 the `about` block, `suggests`, `changes` | app half built: `PackManifest.about` and `suggests`, `about_of` reads every older spelling; no hash moves (PR 797). Store reads it too (Explorers 0.73.0): titles from `label`, Real data and Free only from `downloaded_data` | `packages/SP1-SP3-pack-label.md` |
| SP4 resolve route and the "this needs" sheet | done (Explorers 0.74.0, PR 19, D-105; app sheet SP4-needs-sheet.md) | Explorers `src/lib/v4/resolve.ts`, `packages/ui-contract/src/pack-needs.ts` |
| SP5 library and pins; updates | accepted, not started | |
| SP6 Packs screen in three parts | accepted, not started | |
| SP7 Make a pack, with "Add to my ship pack" | narrowed to PS3 (keep in a pack) by the push to the store design (Alex 9 Dec 2026); see `status/push-to-store.md` | |
| SP8 Connect and Publish from the app | replaced by PS4 (the Publish to Explorers sheet, Connect, stage and release), push to the store design (Alex 9 Dec 2026); see `status/push-to-store.md` | |
| SP9 `scripts/pack.mjs` and the CI check | built: `scripts/pack.mjs`, `pack-check.ts`, `sse pack-info`, `tests/ui/store-packs.test.ts`. CI runs the full check, kernel resolve included, on the Linux Rust job | `packages/SP9-pack-script.md` |
| SP10 V3 marks and "Open in SSE4" | accepted, not started | |
| SP11 shared campaigns carry pins, not packs | taken into PS7 (the campaign door, with pins), push to the store design; see `status/push-to-store.md` | |
| SP12 the V3 upgrade pass, on Alex's go, once V4 is settled | accepted, not started |
| SP13 the sale scanner on Explorers (priced packs only) | accepted, not started |
| SP14 badges on the store, from the shared table | Explorers half done (0.72.0, starsystemx-creator-hub PR 16, D-103): `$lib/itemBadges.ts` table, on shelf cards, item pages, V3 cards and `/api/v4` + `/api/maps` as `badges`. Real data and Free only wait on SP3 (`downloaded_data`); prices on PP. App side with SP6 | thread "Build store packs on Explorers" |
| SP15 edit listing (owner edits title, summary, fan-setting, cover) | Explorers half done except cover (0.70.0, PR 14, D-101): any maker edits title, summary, fan setting; take off the shelf (`withdrawn`, still served) and back. Needs migration 0045 run by Alex for withdraw. V4 items have no cover yet. App's card button with SP8 | thread "Build store packs on Explorers" |
| SP16 admin functions cover V4 items; backup first | done (0.68.2 PR 12 backup with V4 file copies; 0.69.0 PR 13 every admin page, D-100). Finding for Alex: account deletion cascades to its v4_items | thread "Build store packs on Explorers" |
| SP17 V3 starmaps and systems as shelves | done (0.71.0, PR 15, D-102): two V3 shelves on /shelves, one search, shared contains pills, Browse leads from them | thread "Build store packs on Explorers" |
