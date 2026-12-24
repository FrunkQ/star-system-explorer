# FG1: change a setting

24 Dec 2026, thread "Update Orac's block library and strategy". Alex asked whether Orac's block library and programming
strategy were kept up to date, and then: "For most of these people will likely just want to tweak figures. Increase
frequencies or impacts etc. Provide the hooks for Orac to do stuff for the user is the most likely scenario".

## What had fallen behind

- Orac could change the numbers on the nodes of 11 flows. The packs hold about 5,800 others, and none were reachable:
  `{"set": ...}` in a change set was refused as "not built yet".
- The prompt listed the first 60 catalogue entries. The library passed that long ago, so his handbook, which came last,
  was never listed. `listed()` now puts the handbook first and shows every family, long ones by count.
- The handbook named old desks and said nothing of chains, starts, blends, block workings, repeat boxes or code blocks.
- The box form sent him to `atom:<id>` entries that did not exist. `atomEntries` writes them, from the live library.

## What was built

- **Op `figures`** (`sse-kernel/src/figures.rs`): every number that can be changed, by id, by search in plain words, or as
  families. An id is `<key>/<dotted path>`, `<key>/<family>/<thing>/<path>` for keys kept by id, or `block:<block>/<name>`.
  A key the loaded physics does not read yet is listed with `not_yet` and why.
- **Pack key `figures`**: names, a unit, a usual range and what a change redraws, for the figures people ask for by name.
  46 so far, in the weather, climate, surface and nav packs. The usual range warns and never refuses; a block setting's
  own range refuses. `redraws` can also stand on a whole key in `pack-contents.json` (`Key.redraws`).
- **`{"set": "<figure>", "value": n}` in `sse.changes/1`**: laid into the campaign's own pack, checked as a load checks
  it, all of one set together. `SetReport.warns` carries what the GM should know before adopting, and the Draft card
  shows it.
- **Orac's kind `setting`** (`packages/agents/src/orac-figures.ts`): `{"changes": [{"figure", "to" or "times"}]}`. Accept
  adopts at once and leaves an open draft alone; Undo withdraws the set. A change that moves one of the physics' own
  checks opens as the draft instead, because the GM has to agree to that on the Draft card.
- **`orac-handbook.test.ts`**: fails when a target is missing from the app, when accepting a kind says only "Done.", or
  when the handbook names a desk, kind, guide passage, file or catalogue key that is not there.

## A fault found on the way

"Change this block" could not save any block that reads a constant from the data sheet: `sheet/X` was carried into the
form, where only `constants/X` is known. `form_of_formula` and `complete_examples` now read it through `sheet_row`.

## Goldens

- `tests/golden/areas/figures.jsonl` is new. The core golden did not move, and no other area golden did.

## Tests

`figures_tests.rs`, area case `figures`, `orac-figures.test.ts`, `orac-handbook.test.ts`, and a step in `tests/ui/orac.e2e.mjs` (Accept, then Undo). Picture: project files `sse4/handover-screens/FG1-screens/`.

## To name a figure

Add `{"id", "name", "unit", "usual", "redraws"}` to `provides.other.figures` of the pack that owns the key. The load
refuses an id that names no number. A key becomes reachable when it has a line in `READS` (`settings_door.rs`).
