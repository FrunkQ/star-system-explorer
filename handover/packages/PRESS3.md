# PRESS3: the giants' clouds give way to the hand, and an old Solar System is said

Alex, 31 Dec 2026, on a low-power PC: "no planet is cickable and earth looks er..."; then "probably too low power in which case
downgrade the worst offenders... wait until performance improvements". Thread "Fix unclickable planets and Earth's looks".

## Earth in stripes: an old campaign

- His log names Jupiter `sys:sol/body:4`. Since 26 December (RA) a catalogue's rows stand at their own ids (`body:jupiter`), so
  this Sol was entered before that; and facts were renamed on 7 December (FR1), so the water it holds is not read. Earth's card
  said "Seas not set" and "episodic lid", and its globe was striped.
- Proved: a campaign made with the app of 6 December (5dcc9acc1), opened in today's, gives the same card and the same stripes. A
  new campaign's Earth is right.
- `enter_sheet` refuses to lay a catalogue over such a system (`not_from_a_sheet`), and the page took that refusal without a word.
  It now says so, first of the notes, with the way to Campaign to save it or start a new one. No migration (Alex, 2 Dec: no V4
  backward compatibility).
- `fresh.e2e.mjs` opens that real 6 December campaign (`tests/fixtures/campaigns/`, 19 KB) and starts a new one from the note.

## Presses that seem dead: the graphics card is busy

- Without a graphics card, every press on a planet selects it (old and new campaign, Explore and Edit, down to a sixth of the
  processor's speed). His log shows a minute and more of giants' cloud pictures on the card. That the card's load is what held his
  presses is the likely reading, not proved.
- The still's own time does not mark a slow PC: 6.7 and 14.8 s there for Jupiter and Saturn, 6.7 and 15.5 s on the RTX 4070.
- `stir-pace.ts`: after a press, key, wheel or drag the building waits for 0.7 s of quiet, on every device. Where the page's middling
  frame is over 100 ms for 4 s while clouds are built, the traced still is given up for the visit and giants keep their folds.
- The folds' bands are sized by how long the last one held the card (half a frame to a frame), from a quarter of the old size up to it.

## Checks

`stir-pace.test.ts` (a steady slow page is slow; stalls among quick frames are not), `stirred-gpu.e2e` (a still told to stop stops,
and the shader it leaves gives the next one right), `stirred-folds.e2e` unchanged and passing, `fresh.e2e`.

## Owed

A look on a real card: the PC's Radeon 890M, then the RTX 4070, pressing planets while the clouds are built.

## Online checks

- `placed-secret.e2e` and `party.e2e` were red once each on faults already on main; their mends came in with PR 1522 and the
  commit "The level in view keeps its name in a small window" (taken from PR 1529).
- `base-afloat.e2e` was red once: no Afloat to press at Venus. Not reproduced in 7 runs (four at once on two cores), cause
  unknown. The test now prints what stood there.
