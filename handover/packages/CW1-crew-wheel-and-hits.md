# CW1: a ready-made crew wheel, and a word about what would hit what

Thread "Make Apollo and historic craft look real", 28 Dec 2026. Builds on AT4 (spinning sections).

Alex, 28 Dec: "is this an easy to reuse part in the shipyard now?" It was not: a wheel took a hub, spokes and rooms clipped on one at a time,
and a state set by hand.

## Built

- **Ready-made, spinning crew wheel** (Shipyard, top of the parts list). Pick it, press a point in front, behind or on a docking port, and it is
  on and turning. The Selected tab then has: floor out, crew rooms (2, 3, 4, 6 or 12), room length and width, "Two wheels, turning opposite
  ways", its weight empty, the weight at its floor or the turns a minute, "Hold it still", and "Remove the whole wheel".
- **It is ordinary parts** (`packages/renderer/src/crew-wheel.ts`). A hub, spokes and rooms, named `<hub>-spoke-1`, `<hub>-pod-1` and so on,
  and read back from the build each time. Nothing else is stored, so an older design, Orac or a person can take it apart, paint a room or clip a
  dish on it. What is in a wheel, and its first sizes, is data: `palette.wheels` in base-parts, so a pack can bring its own.
- **Mass and rate are the kernel's.** Weight follows from size by the part rules, so it is shown and not set. The rate for a weight is
  `sse.station.spin_rate`, as for any spinning section. No new physics block and no new op. New parts: `wheel-hub`, `wheel-spoke`.
- **Comfort** (`comfortWords` in ui-contract). Over 4 turns a minute it says so, and says what floor distance, or what weight, would be
  comfortable.
- **Where the ship already goes on**, the wheel is let in and the rest goes on from its far side.
- **A ship with no states** gets two: Turning (first) and Held still, half an hour apart. A ship with states gets the wheel turning in each
  state that did not already say something about turning.
- **What would hit what** (`packages/renderer/src/moving-hits.ts`), for any part that turns, folds or is let out. Told in the wheel's panel, the
  States tab and the notes, naming both parts and the state. It never stops anything. It is worked out a moment after the last change.

## How the hits are found

- Turning: each part's shape is swept round the section's line into a picture of how far along and how far out it reaches. A turning part and
  a still one (or one turning the other way) hit where the pictures overlap.
- Folding and letting out: the parts are moved in sixteen steps and their surfaces looked at for crossings.
- Left out on purpose: two parts clipped straight to each other, and two that already pass through each other as built (rooms that slide over a
  mast). Every pack design with states was run and none is warned about wrongly.

## Not done, and known

- A folding part that passes a turning one halfway is not looked at; each is checked against the ship as it stands.
- A part let go is not followed.
- Where a wheel goes: only in line or on a port, not on the side of a hull.
- True on the PC's graphics card is owed.

## Checks

`packages/renderer/test/crew-wheel.test.ts`; `tests/ui/ship-states.e2e.mjs` puts one on an example ship, sets it, pairs it, and makes a solar
wing long enough to be hit. Pictures: project files `sse4/handover-screens/CW1-screens/`.
