# MS5: a mission plan made by hand

A GM makes a plan from nothing, or starts from a pack's, on the Mission scenarios screen: words, worlds, dates, ships and fuel on the left, the plan worked out beside them. Saved plans are the campaign's own and fly on the map like a pack's. No AI is needed.

## Settled
- One row in the kinds table: `planKind` (`packages/ui-contract/src/plan-kind.ts`), key `scenarios`, saved in `campaign.yours`. The record is still `sse.scenario/1`; fleets gained an optional `id`, so a trip home keeps its ships when a list is moved.
- In pencil the steps and the trips home are one list. `settle` puts a draft in order after each change; `kept` gives the record that is saved. Both are new, optional hooks on `MakeKind`, as are `more` (a field folded away) and `within` (a field that needs the part it stands in).
- People type dates. The record keeps days from the step's first launch, so changing "First launch" moves the whole step.
- Help is offered, never applied by itself: a chosen design's weight, tank and exhaust (`shipSums`), and the push the typed days need (`solve_flight`, planets only).
- A plan with no sliders of its own gets them worked out from its steps when it is read.
- The screen has a rail entry on the Edit desk even with no plan about (`made_on` in a screen's rail entry).

## Traps
- One pack's flights are read at a time (chart, Roll call). A flown plan of your own therefore joins the top pack that has flights (`withFlown`), and stands alone where none has. Added beside it, its ships are not drawn.
- The campaign keeps the Solar System under an address of its own. A pack's `from` and `to` go through `worldHere` on opening, or the pickers show a raw address.
- One rail entry per scale: a second is refused as an invalid workspace.

## Not done
- The push for a moon's days is typed, not worked out. Boosters are not drawn for a flown plan.
- A plan of your own names no people, so Roll call has nobody aboard its ships.
- Not looked at in True on the PC, nor in Firefox. The look is reviewed in the late UI pass.

## Checks
`packages/ui-contract/test/plan-kind.test.ts` (real kernel) and `tests/ui/plan-maker.e2e.mjs`; `scenarios.e2e.mjs` joins the online checks, where it was missing.
