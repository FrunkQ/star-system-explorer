# ED14: two worlds of one name no longer break a world's card

Thread "Fix editing a world's spin and tilt", 28 Dec 2026, from the testers' Discord: "Something went wrong: Uncaught
Error: https://svelte.dev/e/each_key_duplicate", not cured by a reload, no way to set the rotation period or the tilt.

## The cause

A strip (Orbit, Mass, Air, Liquids, Spin) shows the system's other worlds as dots, and the list of dots was keyed by the
worlds' names. Two worlds of one name made two equal keys, and Svelte throws at that, so the strip never opened. A world
added without a name is called "New world", so adding two was enough. The names are in the campaign, so a reload
brought it back. The campaign itself was never damaged.

## What changed

1. The strip's dots and marks are no longer keyed by their words.
2. The same fault in every other list of names or sentences: notes, warnings, reasons, events, crafts in the roll call,
   ship loads, belts, ticks. They are left unkeyed: a repeated line is shown twice and nothing breaks.
3. `tests/ui/list-keys.test.ts` refuses a list keyed by words, bar a short list of fixed tables with the reason for each.

## Checked

- `tests/ui/same-names.e2e.mjs` (in CI): two unnamed worlds added to the Solar System, then Mars's Orbit, Mass and Spin
  strips, a typed day and tilt, and the same after a reload. On main as it was, it fails with the testers' error.
