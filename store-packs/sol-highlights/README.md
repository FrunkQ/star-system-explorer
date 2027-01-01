# Solar System highlights

Questions about the Solar System, each answered by a postcard that takes you to the place that shows it best. Alex, 1 Jan 2027: "where the best auroras, where's the tallest mountain. I'd be able to go there with postcards that really highlight each."

- `pack.json` and `postcards.json` (the pictures) are written by `node scripts/build-sol-highlights.mjs`; `--faces` draws the pictures (add `--only=ID`), `--check` runs in `scripts/check.sh`. Never edit either by hand.
- It adds cards only. The worlds are the app's own Solar System (`sse.base-sol`), so a card shows whatever the physics gives on its date, and gets better when the physics does. Redraw its picture then.
- A card goes in only when the app shows its answer by itself. What waits, and why: `handover/packages/SHL1-sol-highlights.md`.
- Each caption answers the question, says why, and ends with one thing to try. Records are checked against a source, listed in the log.
