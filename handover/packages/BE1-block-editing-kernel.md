# BE1 editing physics by hand: the kernel half (7 Dec 2026)

Ask: Alex, 7 Dec 2026, on the driving API: "perhaps that's how ORAC creates its own physics blocks and everything.
But that obviously needs the physics creator and the physics block creator", then "yes to your recs above"; and at
15:28: "we don't actually have a means of editing block flows and physics blocks and actually being able to add new
blocks by hand. For instance, a physicist may decide to have a lookup table block where they look up data and inject
it into an equation where they've added a factor. By doing that, it should then ripple through our entire system."

Design: `handover/design/SSE4-block-editing-design.md` (track BE, PROPOSED, not yet accepted; it enters the repo with
this first code). This is BE1 of its section 12, the parts its thread marked safe to build now. The screen (BE2),
saving adopted sets in the campaign file, and the ripple into the kernel's own working (BE3, ER3a and ER3c, needs a
core golden slot) wait for Alex.

## What changed

- **The Table block, `sse.model.table`** (`crates/sse-logic/src/table.rs`): rows of published numbers with one axis,
  read between rows (linear or step, in linear or log scales), held or extended past the ends, with a grade and a
  cited source (DOI or url and a `where`) and at least one worked example between rows. Its axis port's valid range is
  the table's span, so a value outside it is labelled. "Why?" on its output names the rows it read between and where
  in the source they are. A fitted or assumed table goes on the pack's fudge list (`trust.rs`, `from: model_table`).
- **`check_block`** (op table row, read-only): one Equation from a form, every letter with its line (an input, a Look
  up, a Model number, a Table), made into an `sse.box/1` box and checked as a load would check it; or a box written by
  hand or by Orac. Problems are in words at the fault.
- **`edit_flow`** (read-only): add, remove and rewire a flow's nodes, publish and unpublish, set a parameter, a Model
  number (`set_number`) or a Table's rows (`set_rows`). A list of edits, never a whole copy of the flow. It now runs
  the flow's own checks: a check that no longer holds is listed with what it expected and what it now gives, and the
  flow's tests are never re-based (design 6.3). One publisher per kind is checked against the stack.
- **`try_changes`** (read-only): `sse.changes/1` sets (`said`, `by`, `items`). Items are `make` (a block from a form
  or a box) and `flow` (edits). `departs`, `fill`, `attach` and `set` are reserved and refused in words naming the
  package each waits for. `make number` and `make table` are refused too, for now only: the design has a Number or a Table made on its own so one can feed several blocks, and that comes with the screen (BE2); until then each is a letter of a block's form. `campaign.physics` is built from the packs below it (`BasePhysics`, kept at each load) plus
  the sets in order, so a set always applies to the base, never to an earlier build. A set that does not apply (a
  problem, or a check that moves) is reported and left out, never dropped. The answer carries the pack adopting
  would load, and given inputs per flow, each value before any set and after them all.
- **Ids are `local.<name>`** for anything a person or Orac drafts. `sse.`, `campaign.` and another maker's first word
  are refused with the `local.` name to use; an id a lower pack holds is refused with a free name (`local.x-2`).
  Boxes live in `campaign.physics` (one home).
- **Reach per value**: every value before and after says "Follows" or "Does not reach yet: <reason>". Today every
  flow says "Does not reach yet: the kernel's own working does not read this flow; the value shown by derive and
  explain follows", because no kernel stage reads a pack flow (derive and explain are the only readers). That answer
  is written in one place, `block_maker::reach_of`, for BE3 to turn to Follows kind by kind.
- **Session**: typed `checkBlock`, `editFlow` and `tryChanges` on `ViewSession`. No screen change in this package; the
  earlier draft screen work on this branch was taken out so BE2 can follow the design.

## Tests

`crates/sse-kernel/src/block_maker_tests.rs` (13). Alex's example end to end: a fitted table of gravity by mass
feeds an Equation with an assumed factor, wired into `sse.base.planet-bulk` in place of the gravity node; Earth
moves from 9.8203 to 10.802 m s-2; the three gravity checks are listed as moving, so the set does not apply until
the GM confirms each departure (BE2); carried on a pack by hand with those checks taken out, the stack loads,
derive gives 10.802, the fudge list names the table and the factor, and "Why?" reaches the table's rows. Sets: two
adopted (one good, one with a slip) and a draft; the slip is reported and left out, the draft builds on the good
one, the pack loads, and trying again with that pack in force gives the same pack.

Seen red: the check-move test and the table test with the moved-check comparison disabled; the sets test with the
build starting from the stack in force instead of the base; the table's `where` check; the knock-on wire filter.
Contract cases in `tests/contract/areas/physics-creator.json`, area golden only; no core golden moved. Reach gate:
`check_block` is quiet (ledger line); `edit_flow` and `try_changes` move with their inputs.

## Next

BE2 the screen (three actions, one Draft card) and saving adopted sets, on Alex's word on the design. BE3 (ER3a and
ER3c) so a drafted block fills a kernel-run block and the world's own facts follow; it needs one core golden slot.
