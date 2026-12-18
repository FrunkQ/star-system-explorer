# UF1: the one frame, and the galaxy in it

Design: `handover/design/SSE4-one-render-engine-design.md` sections 14, 16, 17 (17.9 and 17.10 for the rail). Alex's words of 18 Dec 2026 18:19 to 19:09 are quoted there.

## UF1a (18 Dec 2026)

What a view needs to sit in the frame: `frame: true` on its module, and a `Workspace.frame` fill (`FrameFill`: one line of words, `refining`, metres per CSS pixel for the scale bar, its `FrameTime`, a Home). The view draws only its picture and its card (`InfoPanel` over the right edge, closing to a name tab); the shell draws the rest.

- Stage (`framed`): the picture takes all the stage but one line. Tool rail over its left edge (`FrameRail`): fixed group Measure, Home, Postcards; the desk's Undo and Redo, the Bookmarks tools and Keyboard shortcuts beneath. Tucked state kept on the device (`sse4.frame.rail`). Home calls the view's home and bumps the view's `framed` count. Measure is quiet with its reason: it comes with the one stage (UR4).
- The line under the picture: the words ("Refining…" first while the view is reading), then `ViewChips` (Style, Seen from, Scale as value chips whose trays hold `ViewControls only=…`), then the camera bar as before.
- Scale bar (`ScaleMark`, sums `frameScale`): round 1, 2 or 5 of a unit from the ladder Mpc, kpc, ly, AU, km, m; a press gives the other unit (ly, pc, light minutes, light seconds). No miles: the sheet has no mile.
- Time bar (`TimeBar`) in the ruler's row: typed date, jog to the mark before and after (`jogTo`, never a stride), Run as the latch (steps only as fast as the kernel works each moment out), sprung shuttle (`shuttleNotch`, `windTo`; while winding only the date moves, the moment let go is worked out once), the line of marks with now as a diamond. Read only on Play (17.5).
- Galaxy chart: the page is gone. Disc fills the picture (face-on chart, or the turned disc in 3D, True, Wireframe). The card holds the galaxy picker, the ring shading, the lede, the picked ring's ledger, the edge-on strip, the history curves, what other galaxies brought, and Ink history. Time is the galaxy's own Gyr on the time bar: marks are the cosmic epochs after the galaxy's start, its mergers and starbursts (inked ones in the accent) and now. Scale bar on the face-on chart only: a turned disc's camera does not report its scale yet.

Interim, on purpose: the old ways-of-looking rail stays beside the stage until UF1b folds it into the level line; the screen document lost its `time-ruler` item (the frame's time bar replaces it).

Tests: `packages/ui-contract/test/frame.test.ts` (ladder, round numbers, other unit, jog, shuttle, date words). `tests/ui/galaxy.e2e.mjs` checks the rail's fixed group in order, the kpc scale bar, the words line, the marks, card and rail tucking and coming back, a typed date and a jog landing on a mark. `tests/ui/nav.mjs` `view()` opens a frame chip first; `galaxy3d.e2e.mjs` picks styles through it. Passing locally: galaxy, galaxy3d, composite, black-hole, cluster, place, place-notes, picker, stepper, your-systems, local-galaxy, sector, guide, by-hand. `journey.e2e.mjs` (web to galaxies nearby, not framed) timed out on the cloud's software GPU; it runs on the PC GPU check.

Screens: project files `sse4/handover-screens/UF1-screens/`.
