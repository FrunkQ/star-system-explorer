# PP2 pages of your own, made by hand

Thread "Build intro pages for store packs". Alex, 28 Dec 2026 22:04 UTC (cmsg_01GfHXPYo5jriztTyorb19BH7Hk2ebZujtyF7Dh5y5Kmof): "we do need edit. kinda the point. most users will not connect ai". The first user of the shared editor (MK1, `handover/packages/MK1-making-by-hand.md`).

## What changed
- `packages/ui-contract/src/page-kind.ts`: `pageKind(screens)` is the kinds table's row for a page (`packages/shell/src/making/kinds.ts`, now `makeKinds(screens)` because a page's "opens" lists the app's screens by name). A sheet of fields for each of the 13 blocks, and a check that is the reader's own `blockFaults`, so the editor cannot save what the reader would leave out. Every fault is `broken`; none is `warned`.
- Screen "About this pack" (`packages/shell/src/packs/PackPages.svelte`): on the Edit desk, "New page of your own", "Make my own from this" on a pack's own page, and on a page of yours "Change this page", "Earlier", "Later", "Take it out". A page in pencil shows the shared `<Maker>` on the left and the page as it will read on the right, drawn by the same blocks as any pack's page. Off the Edit desk there is one line that goes there.
- Saved pages are in the campaign's own pack, `campaign.yours`, under `provides.other.pages`, and show on the screen as the pack "Yours".
- Also here, asked for by the coordinator: the Shipyard no longer drops a craft, example or rocket opened before the catalogue ship's first answer (`ShipBuilder.svelte`); and `scripts/store-table-reminder.mjs` prints one line when the store's copy of `crates/sse-pack/pack-contents.json` is behind (`scripts/check.sh` and `scripts/pack.mjs bundle` call it; it never fails).

## Settled here
- A page of yours need not be the introduction. `checkPages` asks every published pack for an `intro` page with a lead and steps (`need`); the editor does not, a new page's id is `page-1`, and "About this pack" no longer counts a `need` among "parts that could not be shown". Publishing `campaign.yours` still meets the store's own check.
- What a page of yours may point at is what `campaign.yours` holds (its postcards, sets, walks, scenarios and counts), as for any pack. A copy of another pack's page says what you do not hold and keeps it off the page until it is changed.
- Words are typed plain. `**bold**` and `~~quiet~~` become the record's own parts (`typedWords`, `wordsTyped`); a single `*` or `~` is left alone.
- A table's size is two counts on its sheet ("Columns", "Rows", fields `#columns` and `#rows`, which resize every row); its cells are drawn by the screen in the Maker's `own` snippet and set with `draft_set` fields `columns.0` and `rows.2.1`. Only the last row or column can be taken away.
- A figure is counted or typed, never both: choosing a count clears the typed figure, and typing clears the count.
- Where making happens is data: `MAKING_ON` in `making.ts`, asked with `shows()` (the desk ledger refuses a desk tested by name).

## Traps
- The editing view and a saved page of yours both carry `data-about-pack="campaign.yours"`. A test that presses Save waits for `[data-page-editor]` to go before it reads the saved page, or it reads the page in pencil.
- A new `.json` under `crates/` makes `scripts/build-shell.sh` rebuild the kernel (7 minutes). The reminder's record is `scripts/store-table-has.json` for that reason.
- The Shipyard check holds the kernel's `ship_sums` answers back (a wrapped `Worker` in `tests/ui/pack-pages.e2e.mjs`), so the press always comes first. It was seen red on the old code.

## Checks
- `packages/ui-contract/test/page-kind.test.ts` (6): every block filled in by the editor's own moves and shown whole by the reader; faults land on their part or item; a ninth page is refused.
- `tests/ui/pack-pages.e2e.mjs`: a copy of a pack's page, a new page (title, emphasis, typed markup shown as words, a table, a step that opens a screen), Save, Change, the step's button, Take it out; the Shipyard's early press.

## Not done
- Postcards, dates and a lead's picture can be put on a page but are not drawn yet (PP4), in the editor's page or anywhere.
- A pack whose only page comes from its `introduction` has no "Make my own from this": the copy command finds things under their own key.
- Undo and Redo of a saved page (the campaign's own Undo) were not pressed in the browser test; MK1's own test covers them for every kind.
- A pack's design is listed twice in the Shipyard's Example ships (once as a catalogue ship, once as a craft). Left as it is: which one to keep is a choice for the Shipyard's owner.
- Pictures: project files `sse4/handover-screens/PP2-page-editor-screens/`.

## Later, 30 Dec 2026: a craft pressed early was still lost on a slow machine

The first mend (above) covered the catalogue ship's sums arriving late. The catalogue ship itself is a kernel answer
too (`ship_at_world`, asked by `BuilderScreen`), and on a slow cloud machine it arrived after the craft was pressed:
the effect then ran for the first time with the craft already open, remembered that as "what was open", and replaced
it when the sums came. Another thread's mend reached main first (3ddfee2a: what was open is read once a ship,
and for the first ship it is what the builder began with), so this package adds only the check that goes red
without it.

`tests/ui/pack-pages.e2e.mjs` holds that answer back as well, and says so if nothing was held. Trap: a kernel call's
request is a string inside the message, so a test that looks for `"ship_at_world"` with its quotes in the message
finds nothing; look for the bare word. Seen red on main at 5e2a6c72 (before 3ddfee2a), green after it.

## A way out (30 Dec 2026)
Alex pressed a pack's "Read more" and could not get out: the page showed no way back, the browser's Back changed the address and nothing else (the Workshop has no place, so opening it was no step in the history), and Escape needed two presses with something selected. Now a "‹ Back to …" button stays at the top of the page, and it, Escape and the browser's Back all lead to where the page was opened from: the front page, or the view in front before it. Opening the page is a step in the browser's history (`sseAbout` on its entry, `App.svelte`), so Forward opens it again.
- Trap: leave through `leaveAbout`, which goes by the browser's own Back, or a dead step stays in the history.
- The Workshop's other screens (Packs, Physics, Symbols and so on) still have no place, so the browser's Back does nothing useful there. Left for the UI review.
- Checked in `tests/ui/pack-pages.e2e.mjs` (each way out, on a wide screen and a phone).
