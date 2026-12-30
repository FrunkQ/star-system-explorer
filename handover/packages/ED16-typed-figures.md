# ED16: a typed figure is the one that stands

Status: done 30 Dec 2026 (thread "Fix mass and size edits undoing themselves"; from a tester on Discord, 29 Dec: "mass and radii undo themself when typing a new figure or dont update").

## What was wrong

1. **The date in view.** A person's edit is dated by the date on screen, and a later date wins. A mass typed while looking at an earlier date lost to one typed at a later date, for good: the card took it, read the world back, and showed the old figure.
2. **Leaving the entry.** Only Enter set a figure in a handle's strip. Tab or a press elsewhere threw it away without a word.
3. **Late answers.** A second figure typed while the first was being set was drawn over by the first one's answer. On the card, any read of the world put the old value over what was half typed, and Enter then did nothing.
4. **Three figures only.** The scene cut a typed value to three figures: 5,123 km came back as 5,120, and 9,000 km as 8,990, because it was cut in Earth radii. It was also said and read with two different Earth radii, a thousandth apart.

## What it does now

- The kernel dates a person's edit (`set_value`, `set_values`, and `branch_set` in a what-if) no earlier than the latest change the record holds to the same facts, up to the system's present (`crates/sse-kernel/src/edit_date.rs`). Undo still puts the earlier figure back. `write` keeps the date it names. No golden moves.
- Enter, Tab and a press elsewhere all set the figure, in the strip, the ring and the profile. Only Esc drops it.
- A read never replaces text being typed, and an older answer never replaces a newer figure.
- What cannot be taken stays in the entry with the reason. If the strip has closed, the handles row says "Not set to X: why". If the world reads back otherwise, the card says so.
- A figure a person typed is kept whole and shown with every digit they gave (up to six). Computed and catalogued ones still show three or their own.
- A decimal comma ("0,63") is read as a decimal.
- A size in Earth radii is read with the mean radius, the one every scene divides by. Two tests in `figures.test.ts` had the equatorial one written in and now use the mean.
- `ws.reviseNow` makes a waiting re-read happen at once after a person's own edit.

## Checks

- `crates/sse-kernel/src/edit_date_tests.rs`: three tests, all red with the dating taken out.
- `tests/ui/typed-figures.e2e.mjs` in CI, run against main's build before the fix and seen to fail.
- `packages/ui-contract/test/figures.test.ts`: the kilometre round trip and the decimal comma.
