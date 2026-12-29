# PP1 a pack's pages: the record, the check, and "About this pack"

Thread "Build intro pages for store packs". Alex, 28 Dec 2026 15:57 UTC (cmsg_01GfHXPYo5jriztTyorb19BHSKgNoDpmcKryxDQQkA5xts): "We do need a standard way to create and have these screens in downloaded packs securely. Cool intros and instructions for each package. How to use it". Design: project file `sse4/designs/SSE4-pack-pages-design.md` (proposed; five questions still with Alex, built on the recommended answers).

## What changed
- `packages/ui-contract/src/pack-pages.ts`: `provides.other.pages` is a list of `sse.page/1` pages, each a list of blocks from a fixed set (`BLOCK_KEYS`). `checkPages` says every fault in plain words with where it is; `packPages` gives the pages the app shows, with a faulty block left out and the rest kept. `introAsPage` reads today's `introduction` as the page `intro`, so there is one mechanism and no pack had to change.
- A pack brings data only. A fault: a block or key the app does not have, a picture that is not one of the pack's postcards, a link that is not plain https (or carries a name and password), an action that is not one of the app's screens or the Explore or Edit desk, anything over `PAGE_LIMITS`.
- Screen "About this pack" (`packages/shell/src/packs/`, document `about-pack.gm.json`, rail entry in Workshop): the added packs that have pages, each page's blocks drawn as text nodes through chart-grammar `Words`, and the app's own foot (needs, credits, notice, id, version, licence) that a pack cannot write or leave out. A link shows its host and leaves only on a second press ("Leave SSE4"), with `noopener noreferrer`.
- The front page's pack card has "Read more": the new screen command `about_pack` (pack, page), so a person, a test, a walk or Orac opens it the same way. A page acts through the front page's own door (`ctx.pages.open` runs `fromStart`).
- Counted figures use the store's own count of a pack (`push-pictures.ts` `packHolds`), so a page and the pack's card on the store cannot disagree.
- `crates/sse-pack/pack-contents.json`: keys `pages` and `walks`, neutral, never physics. The store keeps a copy of this table: refresh it in Explorers when this merges.

## Mission plans on a page (29 Dec 2026, after the colony planner's PR 1446)
- The `scenario` block is drawn by `packages/shell/src/packs/PlanBlock.svelte`. It computes nothing: plans and flights come from `packScenarios(stack.base)`, the sentence and six figures from `scenarioSummary` of `scenarioCount` (both `ui-contract/src/scenario.ts`), so the page and Mission scenarios cannot disagree. Name and what it is about show at once, the count when it arrives. "Open the plan" is `ctx.openScenario("<pack id>/<scenario id>")`, the planner's `scenario_open` command. Agreed with thread "Plan colony missions to Mars and Moon".
- A pack with an `introduction` and `pages` has both: `packPages` puts the introduction first as the intro page unless the pages carry their own, so nothing is written twice and the front page card still reads `introduction`.
- Starship to Mars gains a page "Mission plans" with its three plans (`scripts/starship-to-mars/build_timeline.py`). Version 0.1.1: 0.1.0 (project file `sse4/store-uploads/pr-1439/`) was handed to Alex as ready to upload, and a published version never changes.

## Drawn now, and not yet
- Drawn: lead, heading, words, steps (with "Show me"), figures (counted by the app, or typed with its mark), table, open, walk, link.
- Checked but not drawn yet (passed over without a word): a lead's picture, postcard, postcards, moments. They are the design's PP4.
- No editor. Alex, 22:04: "we do need edit. kinda the point. most users will not connect ai"; then 22:05: "perhaps not your job and part of a bigger one". It waits for thread "Design how GMs create and edit everything" (project file `sse4/designs/SSE4-making-and-editing-design.md`), which wants an id on every part and a field sheet per block; neither is here yet.
- Push to the store does not yet stop for a missing introduction, and the Packs screen does not yet list a pack's page faults (the foot says how many parts could not be shown and sends people there).
- The store draws none of this yet.

## The GM tools ledger, raised with Alex's yes
- `tests/ui/players-reach.test.ts`, "the stills and GM tools go down, never up": a GM-only screen took the count of GM tools up by one (12 to 13 when built; 13 to 14 on the main of 29 Dec, where another screen had joined). Alex said yes on a card, 29 Dec 20:41 UTC ("Yes, its own GM screen"), and the ledger is raised in this package. Alex, 28 Dec 15:56: "The players will not see these screens", so it is a GM tool by his word. Tried instead as a part of the Packs screen (card area): it lies under the pack stack's own side panel. The other way without the ledger is a dialog.

## Traps
- `ui-contract` already had a `packHolds` (the store's count); a second one in the index silently replaced it for `push.ts` readers in the tests. Mine is `pageHolds`.
- `sayNumber(n)` rounds to three figures: a count needs `{ decimals: 0 }`.
- A view may import only `ui-contract/src/index.ts` (boundary test), so the foot is worked out in `packFoot`.
- `ui-contract` already exports `pageText` (Atlas) and `FigureMark`; a second export of either name fails only in `svelte-check`, not in the node tests. Hence `pagePlain` and `PageFigureMark`.
- A walk reaches the screen only if it is the introduction's own: `findWalk` in App.svelte does not read `provides.other.walks` yet, so a `walk` block naming one from there shows a button that does nothing. Fix with PP4.
- With no list of screens (the store, the unit tests) any plainly named screen passes the check; the app passes its real list, so a page that opens a screen the app does not have is a fault there.

## Checks
- `packages/ui-contract/test/pack-pages.test.ts` (9 tests), among them: every folder under `store-packs/` yields an `intro` page with no fault.
- `tests/ui/pack-pages.e2e.mjs`: two packs added as files; "Read more"; markup in a pack's words shown as words and nothing run; two faulty blocks left out; counted and typed figures; the link's two presses; a page's button opening the ship builder. In `ci.yml` beside `pack-intro.e2e.mjs` (the test "every browser test runs somewhere" requires a place). Not seen red against a broken build.
- Pictures: project files `sse4/handover-screens/PP1-screens/`.
