# BE2 the block editing screen, change sets saved with the campaign (8 Dec 2026)

Ask: Alex, 7 Dec 2026 (see `BE1-block-editing-kernel.md`): a physicist adds a lookup table and a factor to an
equation by hand and "it should then ripple through our entire system". Alex accepted the design and its ten answers
on 8 Dec 01:00 UTC ("Yes to all recs") and wrote "great - looks good" of the mock-up. The coordinator gave this
thread BE2 on 8 Dec at 13:16 UTC, after BE3 (PR 1088) merged. Design: `handover/design/SSE4-block-editing-design.md`
sections 6.3, 7 and 10; mock-up https://claude.ai/artifact/FkvqUo913VR7RhZG87t6n9. Designed for, not built: ship roles
open in this same editor (`sse4/designs/SSE4-ships-by-role-design.md` 4.8 on), so nothing here assumes a physics-only
flow.

## What changed

- **A shipped block opens as a form (kernel).** New op `form_of_block {block, box?}` answers the block's formula entry
  as a `BlockForm`: the pack's own text, its letters with their lines (input, a data-sheet look-up, a fixed number),
  the block's own port names kept in `ports` so a working made from it keeps the contract, and `says` lines for
  anything that changes on the way (a flow setting becomes a fixed number the flow no longer sets). A Rust block says
  it opens as a box from nothing. Light, read-only, in the reach ledger and the perf chunks.
- **Numbers and Tables made on their own.** `make number` and `make table` items build an `sse.model.number` or a
  table box any form can read with a `made` line (`{is: "made", box, output?, reads}`). A Number or Table with no DOI
  or address is graded assumed, and its source says so; a cited one needs a DOI or address (design answer: source
  optional in your own campaign, required to share). The kernel says them in the person's words ("Made a Number,
  "Extra warmth scale", 1.05, assumed.").
- **A working may stop reading an input it replaced.** When a letter is fed from a table, the box no longer reads the
  input it used to (the contract still offers it). `contract_problems` no longer reports a contract input missing from
  the box, and `Working` passes only the inputs the box reads.
- **Change sets are the record (`changes.ts`).** Everything drafted on the Physics screen is items of one draft set:
  a flow setting (`set_param`), a changed number, an added factor (a new letter multiplied in at each output, fed by a
  Number set to 1), a letter fed from a table, an edited formula. Adopting adds the set to the campaign's ordered
  list; the campaign pack (`local.c-<campaign>`) is built from that list by `try_changes` and loaded with
  `adopt_physics`. Undo takes off the last set; Withdraw takes off any set, and with the GM's word the later sets that
  use what it made. The campaign file saves the sets (`stack.changes`), never the built pack, and reopening builds
  them again; a set that no longer builds stays on the list and the Physics screen says why.
- **Retired:** `campaign.physics`, `packFor`, `campaignPack`, `adoptRequest`, `withdrawRequest` and the silent
  re-basing of a flow's checks (`rebaselined`, against design 6.3). A check a change moves is now shown with what it
  expected and what it gives, and adopted only once the GM ticks "That is what I mean" (a `departs` item, on the
  pack's fudge list).
- **The block page** (flow editor, `BlockPage.svelte`), as the mock-up: a card per letter saying where its line comes
  from (From <subject>, Look up · the data sheet, Number · grade, Table · grade, yours marked), lined into the
  equation box (letters and formula), and the Gives card with the value before and with the draft. Change a number,
  Add a factor, Add a term (Alex's "+c": a letter added at each output, in the output's own unit so the kernel's unit
  check holds it, its line a Number starting at 0 or a data-sheet constant; a table can feed it afterwards), Feed from
  a table (paste rows from a spreadsheet, a small plot, even or by powers of ten), and under
  More: edit the formula's text, back to the shipped working. Opened by "Change this block" on a flow node or "Change
  this" on a value's why?. A logic form asks for no source.
- **The Draft card** (`sse.view.physics-draft`, replaces the change-request panel): what you have changed in words,
  what stops it, values before and with it on the subject the bench was opened for, each saying Follows or Does not
  reach yet with the reason, the checks it moves with "That is what I mean", Adopt / Discard, the adopted sets with
  Withdraw and Undo the last, and Orac's proposals (and the shipped sample) to open as the draft or decline. Before is
  the physics in force, not the shipped physics. Adopt is offered only on a fresh answer.
- Phone: the block page goes to one column; an action's sheet opens under the actions and scrolls into view (a sheet
  fixed to the foot was covered by the time bar).
- **Two BE3 kernel faults the browser test found.** Two adopted sets that depart from the same check built two fudge
  rows with one id, so the pack would not load: the later departure now replaces the earlier row, which keeps what the
  shipped check stood for. And with a campaign pack in force that gives a block a new working, trying the sets without
  that set still used the working in force (`library_with` served the library in force when a set had no fills), so
  withdrawing it was refused: sets are now always tried on the library below the campaign's pack.

- **A tick moved the next box (27 Dec 2026).** A confirmed check left the kernel's next answer, so the card moved its row to
  the foot of the list and added a line to "What you have changed" above it. Every other box jumped about 20 to 120 px a
  moment after each tick, and a press on its way down missed (`shell.e2e` red in Firefox on PR 1378; the lost press was
  reproduced in Chromium by aiming at the second box as the first was ticked). Now every check keeps its row, ticked or
  not (`checkRows`), in an order of its own; a confirmed check is said in its row only, not among the changes above
  (`changeLines`); and one that then moves elsewhere than was agreed is unticked where it stands.

## Added with SF1 (27 Dec 2026), for every flow

- **Try it on an example**: a flow that nothing here uses said only "No body uses this flow yet". It now offers its own worked examples
  (its `tests`), each with its numbers, wherever its inputs are plain ones. A flow that reads a whole world's climate offers none.
- **Change its numbers** (GM, on a desk where changes are not made): goes to the Edit desk with the flow still in front
  (`ViewContext.toEdit`), where before its numbers could be read and nothing said how to change them.
- A flow that starts at `craft.drawn` shows the face it gives (`FlowFace.svelte`), and its draft says "Follows": see
  `SF1-ships-with-faces.md`.

## Tests

- `crates/sse-kernel/src/form_tests.rs`: the shipped bare-world warmth opens as a form that checks and changes
  nothing on Mars; Alex's example (a 1.05 assumed Number with no source and a table by starlight) reaches Mars with
  Follows and its pack loads; albedo fed from a table drops the albedo input; a measured Number needs a source.
- `packages/ui-contract/test/physics.test.ts`: a setting drafted and taken back, tried, its moved checks confirmed,
  adopted (one stack.adopt event, badges, the campaign pack publishing the flow), refused out of range, undone to the
  shipped stack hash; a player's adoption waits for the GM; Orac's sample opens as the draft.
- `physics.test.ts` also: "+c" at 0 changes nothing and takes the output's unit; at 10 K it adds 10 K.
- `tests/ui/shell.e2e.mjs` (U3, CI already runs it): the setting path through the Draft card, then "Change this" on
  Tarn's surface temperature, a factor added, its checks confirmed, adopted as a second set and withdrawn.
- `shell.e2e.mjs` `confirmMoved`: no box moves while a tick is answered (red on the card before 27 Dec); `physics.test.ts`:
  each check keeps its row before, during and after the answer, ticked and unticked.
- `form_tests.rs` also: two sets departing from one check build one fudge row and load; withdrawing a working tries
  the rest on the shipped library. Both seen red with their fix taken out.
- Golden: area `physics-creator` gains `form_of_block` and a `make number` case (its line now says the Number in
  words). No core golden line moves.

## Next

- `attach` and `set` items stay reserved. Flow edits still say "Does not reach yet" (`reach_of`), but for a flow a craft's picture reads (SF1); new workings reach.
- "Keep as it was" on held things, "From your physics" on cards, the "Shipped | Yours" switch (BE8) and a table's
  "Carry the slope on" are not built yet.
- Ship roles open in this editor (RO4c): the page's subject comes from the bench, so a ship bench needs no change here.
- Move the hand-written packs to `sse.pack/2` once PR 1083 lands.
