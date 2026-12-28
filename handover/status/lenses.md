# Status: one lens system (track LN)

Owner thread: "Unify the lens system" (Fable, design only, opened 29 Nov 2026). Builder thread: "Build the one lens system" (opened 30 Nov 2026), which edits this file from here on.
Design: `design/SSE4-one-lens-design.md`, **ACCEPTED by Alex 30 Nov 2026** ("All suggestions look sensible"; on question 6, "Take a POSTCARD. Postcards are the only picture (and metadata) carrier"). Ruling: `handover/decisions/0020-rulings-during-the-build/2026-11-30-one-lens.md`.
LN is a code only, never shown in the product.

**Amended 11 Dec 2026 (Alex, camera bar):** the Lens is the sensor on the camera bar (track CB, `status/camera-bar.md`), opening the sensor panel; the Show fold is gone.

**Amended 1 Dec 2026 (Alex):** the Lens is a True control only, hidden in Chart, 3D and Wireframe; raised relief is a lens setting like Long exposure; postcards are saved in their universe file. Design section 3.0; ruling `decisions/0020-rulings-during-the-build/2026-12-01-lens-in-true-only.md`.

What it is: one lens (which light, mapped to which colours, exposed how) as one record in the view choice, one list,
one control replacing Band and Light, one filter for players' sensors, a floor every view draws ("each body one
brightness in that band"), and a postcard's front defined as the current view drawn again larger.

| Package | State |
|---|---|
| LN1 part 1: the lens record and the one list (`ui-contract/src/view-lens.ts`, `view-lenses.json`: the nine Light recipes, Composite's three presets, Mag and the chart's own colours); the lens in the view choice, one per device (`sse4.lens`; old `light.gm` and band read once); one Lens control replacing Band and Light, press the lit band again for the next lens (`chart-grammar/src/LensSwitch.svelte`); the Light control is now only a legend chip (`shell/src/LightLegend.svelte`); players get the same control; ledger of private band lists (`scripts/audit-band-lists.py`, `packages/LN-band-lists.txt`, 29 sites in 14 files, shrink-only, in check.sh and CI) | done (PR 818, merged 1 Dec 2026); log `packages/LN1.md` |
| LN1 part 2: "lens" in code (See as presets, `lens.ts`, `LensPanel`) renamed "sight" | next, once the desk rename (Build and Run to Edit and Play) has landed, to keep the two from colliding |
| LN2 part 1: the whole-body step (`ui-contract/src/whole-body.ts`: conditions for `read_light`, power per view band, levels by surface brightness on a log scale 8 decades deep); every view declares how finely it draws each band (`ViewControlsSpec.steps`, test `view-steps.test.ts`); the lens line under the controls (`data-lens-line`: lens, honesty, step); System 3D True draws Ultraviolet and Radio from each body's own light (`data-true-band="whole"`), no longer Visible under their names | done (PR 825, merged 1 Dec 2026); log `packages/LN2.md` |
| LN2 part 2: Infrared in System 3D onto `read_light` (it uses the renderer's `thermalGrey` today); the globe, ground and Window floors; a check that a view never draws one lens under another's name | next |
| LN1 part 3: the Lens control only in True, hidden in Chart, 3D and Wireframe (they draw their own look); the lens kept for True; a postcard outside True carries none | done (PR 850, merged 1 Dec 2026); log `packages/LN1.md` part 3. Mag is a Field switch on every view (Alex, "A") |
| LN3 exposure in the shared finish for every True view (Eye, Long, amount), and Relief beside it (true or raised with an amount, shading only, said on the lens line; read by every True world picture in WP4) | part 1 done (PR 866, merged 1 Dec 2026): Stops and Relief in the view choice and controls, Stops applied in System 3D and on the ground; part 2 (Eye and Long in every True view) next; log `packages/LN3.md` |
| LN4 part 1: a postcard's front is drawn under the card's own lens and stops (`frontView` in `ui-contract/src/postcard.ts`: a True card keeps its lens; a Wireframe or chart card carries none, since those looks are illustrative), and `drawStill(..., { lens })` draws it under any other lens without changing the card (for the reference postcards compared under every lens) | in review (this PR); log `packages/LN4.md` |
| LN4 Take a postcard: `still()` on the view contract (PC2); the globe's "Take photograph" and kept pictures retired; the walk test. Also (Alex, 30 Nov 01:37, via the coordinator: "prob a new postcard metadata - distance and framing"): the camera record (`pose.ts`) already keeps distance (`eye_m`), direction, up, field of view and a kept box; add the frame's shape (aspect) and where the subject sits in the frame (an aim offset), so a reference postcard redraws a real photograph's framing exactly. And (Alex, 30 Nov 01:40 to 01:41): a phone takes a better postcard than its live view, since one still can take "a second or so": draw it at the best the device manages for a single frame, not at the live tier, "as long as the user sees a line on the screen" and sees it "resolve more detail as they wait" (sharpen in steps through the visual flourish system, not a new one); the wait may present itself as a "long exposure photo", but never when the lens is Eye. Check what limits a phone's still today (WebGL2 path, detail level, memory) and say what quality it can honestly reach; cache nothing beyond the still. And (Alex, 30 Nov 01:56): bookmarks become postcards, one visual system; held postcards are the fast shortcuts in the navigation bar; a Manage postcards screen sends, deletes and files them in folders, and chooses which folders show in navigation. So the postcard record needs a folder and must stand in for a bookmark (place, view, lens and date exactly); the camera design thread writes the detail into the design on main, to be folded in here | not started |
| LN5a: thermal infrared in false colour by temperature, one ramp for worlds, hulls, engines and marks, with a key | built; log `packages/LN5a.md` |
| LN5 globe mapped bands | not started |
| LN6 ground and sky take the lens; telescope's band is the lens | not started |
| LN7 seats' instruments filter their lenses; ship sensor views | not started; needs sensor parts (CM13 part 3) |
| LN8 lens editor, lenses in packs, Orac target | not started |
| LN9 remaining views to the floor | not started |

Known faults found by the audit (design section 2), on main today:
- System 3D and True declare Ultraviolet and Radio and draw Visible under that name (with a note). Fixed in LN2 part 1.
- The ground view ignores the Exposure choice.
- A world's postcard front is drawn without its aurora, with fixed relief and detail, in Visible whatever the band.
- `BandLimits.seat` (a seat sees only the bands its sensors carry) is passed by no caller (LN7; the players' Lens takes `limits` ready for it).
- Since LN1 part 1: a view that cannot draw the chosen lens shows Visible's first lens it can and names that one (the chart's own colours on a chart, the eye elsewhere); the choice is kept for the next view that can. Since LN2 part 1, System 3D's Ultraviolet and Radio draw each body's own light (while it is read, Visible, saying so).
