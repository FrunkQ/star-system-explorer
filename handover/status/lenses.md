# Status: one lens system (track LN)

Owner thread: "Unify the lens system" (Fable, design only, opened 29 Nov 2026). Builder thread: "Build the one lens system" (opened 30 Nov 2026), which edits this file from here on.
Design: `design/SSE4-one-lens-design.md`, **ACCEPTED by Alex 30 Nov 2026** ("All suggestions look sensible"; on question 6, "Take a POSTCARD. Postcards are the only picture (and metadata) carrier"). Ruling: `handover/decisions/0020-rulings-during-the-build/2026-11-30-one-lens.md`.
LN is a code only, never shown in the product.

What it is: one lens (which light, mapped to which colours, exposed how) as one record in the view choice, one list,
one control replacing Band and Light, one filter for players' sensors, a floor every view draws ("each body one
brightness in that band"), and a postcard's front defined as the current view drawn again larger.

| Package | State |
|---|---|
| LN1 part 1: the lens record and the one list (`ui-contract/src/view-lens.ts`, `view-lenses.json`: the nine Light recipes, Composite's three presets, Mag and the chart's own colours); the lens in the view choice, one per device (`sse4.lens`; old `light.gm` and band read once); one Lens control replacing Band and Light, press the lit band again for the next lens (`chart-grammar/src/LensSwitch.svelte`); the Light control is now only a legend chip (`shell/src/LightLegend.svelte`); players get the same control; ledger of private band lists (`scripts/audit-band-lists.py`, `packages/LN-band-lists.txt`, 29 sites in 14 files, shrink-only, in check.sh and CI) | in review (this PR); log `packages/LN1.md` |
| LN1 part 2: "lens" in code (See as presets, `lens.ts`, `LensPanel`) renamed "sight" | next, once the desk rename (Build and Run to Edit and Play) has landed, to keep the two from colliding |
| LN2 whole-body floor on the light door for every 3D, True and Wireframe view; the honesty line | not started; needs LD1 (PR 796) |
| LN3 exposure in the shared finish for every True view (Eye, Long, amount) | not started |
| LN4 Take a postcard: `still()` on the view contract (PC2); the globe's "Take photograph" and kept pictures retired; the walk test. Also (Alex, 30 Nov 01:37, via the coordinator: "prob a new postcard metadata - distance and framing"): the camera record (`pose.ts`) already keeps distance (`eye_m`), direction, up, field of view and a kept box; add the frame's shape (aspect) and where the subject sits in the frame (an aim offset), so a reference postcard redraws a real photograph's framing exactly. And (Alex, 30 Nov 01:40 to 01:41): a phone takes a better postcard than its live view, since one still can take "a second or so": draw it at the best the device manages for a single frame, not at the live tier, "as long as the user sees a line on the screen" and sees it "resolve more detail as they wait" (sharpen in steps through the visual flourish system, not a new one); the wait may present itself as a "long exposure photo", but never when the lens is Eye. Check what limits a phone's still today (WebGL2 path, detail level, memory) and say what quality it can honestly reach; cache nothing beyond the still | not started |
| LN5 globe mapped bands | not started |
| LN6 ground and sky take the lens; telescope's band is the lens | not started |
| LN7 seats' instruments filter their lenses; ship sensor views | not started; needs sensor parts (CM13 part 3) |
| LN8 lens editor, lenses in packs, Orac target | not started |
| LN9 remaining views to the floor | not started |

Known faults found by the audit (design section 2), on main today:
- System 3D and True declare Ultraviolet and Radio and draw Visible under that name (with a note).
- The ground view ignores the Exposure choice.
- A world's postcard front is drawn without its aurora, with fixed relief and detail, in Visible whatever the band.
- `BandLimits.seat` (a seat sees only the bands its sensors carry) is passed by no caller (LN7; the players' Lens takes `limits` ready for it).
- Since LN1 part 1: a view that cannot draw the chosen lens shows Visible's first lens it can and names that one (the chart's own colours on a chart, the eye elsewhere); the choice is kept for the next view that can. System 3D's Ultraviolet and Radio still draw Visible behind their own names until LN2.
