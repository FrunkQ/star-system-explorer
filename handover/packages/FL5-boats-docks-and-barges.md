# FL5: boats, docks and barges

Alex, 31 Dec 2026: "general reuasble systems - even better if a few can be used in examples"; "we say "water" but we mean
"liquid" - stay general".

## What was built

- **Boats and docks ride the sea.** `rideBuilt` in `packages/views/surface/src/Surface.svelte` moves everything with a hull
  (`model.floats`) by FL4's one ride: the drawn wave trains, the kernel's answer for that hull, and the tide. One aground,
  or on a river, keeps still. `kernelHullOf` in `packages/renderer/src/floating.ts` turns a build's hull figures
  (`waterplane_m2`, `hull_deep_m`, `hull_keel_m`) into the outline `float_craft` takes. A test asks the kernel about every
  boat and dock and gets the depth the colonies' own sum gives.
- **Anything that floats and has a deck can be landed on.** `Deck.afloat` in `plan_descent`: the deck is as high as the
  liquid holds it. The kernel floats the hull again with the craft standing on it (`on_deck` in `afloat.rs`) and says how
  much deeper it goes, or that it tips over; and how fast and how far the waves move the deck, against what the craft's
  legs and the slope limit take. A part says it is a deck with `deck_rated_kg`, as pads do.
- **The craft rides with the deck** once it is down (`onDeckNow`).
- **Examples** in the pack's page "Down and up at sea": a landing barge (`scripts/spaceflight/barge.py`), and a boat on
  Titan.

- **What floats goes to its own depth as soon as the page knows what the liquid weighs.** On a still sea nothing asked for
  another picture, so a boat on Titan stood with its wheels on top of the methane.
- **A capsule that comes home alone floats alone** (joined with LA4). The rest burns up behind it, so only its own slice of
  the outline meets the liquid, with its weight where the middle of its own shape is. Put half way up, Apollo's capsule
  turned nose down.

## Checked

`afloat_tests.rs` `a_booster_lands_on_a_barge_that_can_carry_it`, `landing-barge.test.ts`, `base-shore.test.ts`,
`tests/ui/afloat.e2e.mjs`.

## Known gaps

- The barge's own weight is estimated: what it pushes aside fully laden, less the load it is said to carry.
- The waves are those at the moment the landing is chosen, all at their worst together. The deck is drawn still as the craft
  meets it and takes up its motion over the next two seconds.
- A booster coming down on a barge downrange of its own launch needs `plan_hop` to take a floating deck as its end.
- The base maker still picks boats and dock lengths with its own sum of the same law, to answer without waiting.
