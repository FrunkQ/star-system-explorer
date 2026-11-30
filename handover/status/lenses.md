# Status: one lens system (track LN)

Owner thread: "Unify the lens system" (Fable, design only, opened 29 Nov 2026). Builder thread: "Build the one lens system" (opened 30 Nov 2026), which edits this file from here on.
Design: `design/SSE4-one-lens-design.md`, **ACCEPTED by Alex 30 Nov 2026** ("All suggestions look sensible"; on question 6, "Take a POSTCARD. Postcards are the only picture (and metadata) carrier"). Ruling: `handover/decisions/0020-rulings-during-the-build/2026-11-30-one-lens.md`.
LN is a code only, never shown in the product.

What it is: one lens (which light, mapped to which colours, exposed how) as one record in the view choice, one list,
one control replacing Band and Light, one filter for players' sensors, a floor every view draws ("each body one
brightness in that band"), and a postcard's front defined as the current view drawn again larger.

| Package | State |
|---|---|
| LN1 lens record, list, one control, state in the view choice; "lens" in code renamed See as | with the builder thread |
| LN2 whole-body floor on the light door for every 3D, True and Wireframe view; the honesty line | not started; needs LD1 (PR 796) |
| LN3 exposure in the shared finish for every True view (Eye, Long, amount) | not started |
| LN4 Take a postcard: `still()` on the view contract (PC2); the globe's "Take photograph" and kept pictures retired; the walk test | not started |
| LN5 globe mapped bands | not started |
| LN6 ground and sky take the lens; telescope's band is the lens | not started |
| LN7 seats' instruments filter their lenses; ship sensor views | not started; needs sensor parts (CM13 part 3) |
| LN8 lens editor, lenses in packs, Orac target | not started |
| LN9 remaining views to the floor | not started |

Known faults found by the audit (design section 2), on main today:
- System 3D and True declare Ultraviolet and Radio and draw Visible under that name (with a note).
- The ground view ignores the Exposure choice.
- A world's postcard front is drawn without its aurora, with fixed relief and detail, in Visible whatever the band.
- `BandLimits.seat` (a seat sees only the bands its sensors carry) is passed by no caller.
