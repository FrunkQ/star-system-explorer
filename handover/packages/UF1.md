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

## UF1b (19 Dec 2026, thread "Build the line of eight levels")

The breadcrumb (PlaceLine) and the ways-of-looking rail (Rail, RailMenu) are gone; `packages/shell/src/nav/LevelLine.svelte` takes their place, from the sums in `packages/ui-contract/src/levels.ts`.

- The line: eight cells, Web, Filament, Galaxies nearby, Galaxy, Local stars, System, World, Ground (`LEVELS`). Each shows its word and the name of what is targeted there (`levelLine`: the chain above, the trail the GM came from below, the world selected at a system or world first). The level in view is the `h1`; a marker under it is the camera (`data-camera-level`), shown only until the levels share one stage (UR4), when it drags.
- Which level a place is (`levelOfPlace`): Filament is the web scale, Galaxies nearby the cluster scale, Galaxy the galaxy scale, Local stars the galaxy scale on its Local galaxy screen, System, World the world scale, Ground the world scale on its Land screen.
- A press on another level goes there (`data-level-go`). A press on the level in view opens its list (`data-level-list`): what is in it (one level down: the systems round home, the system's bodies, a world's moons, "Land on X"), the ways of looking (`waysOf`: that scale's rail entries, split between Galaxy and Local stars and between World and Ground by the rail entry's new `level` field), and, kept here, Notes and the campaign's postcards. A pick closes the list. World and Ground with nothing chosen open the system's list to choose one.
- Rail entries: `level: "local"` (Local stars: the systems map, the sector) and `level: "ground"` (Land). `checkRail` refuses any other pairing.
- Web is quiet ("All strands", its reason in the title) until UF2 draws it.
- Back and forward on the left are the browser's own history (`history.state.sseNav`); a change of level pushes a step, a refinement in the same place replaces it.
- Find… is the old picker (bodies, systems, places above). The framing steps (FC1) hang under the line's right end. Out and In (Play) stay at the line's end with Page Up and Page Down.
- The Workshop opens from More (`data-more-workshop`); its list holds Back and the Workshop's screens.
- Below 1800 px wide the Depth dial and the See labels leave the bar for the line's room; More carries Depth at every width.
- Phone: the line scrolls sideways with the level in view kept in sight; the list opens full width under the bar.

Alex chose two presses to reach a level's screens (decision card, 19 Dec 2026 08:57: "Yes, two presses"), so the press budgets in `tests/ui/walk.e2e.mjs` for "cut it open" and "look up an element" grew by one; "out to the cosmic web" fell to one press.

Departures from the mock-up: a press on another level does not open its list as well (the picture stays clear; a second press opens it). The marker shows only.

Guided walks moved to the level line: zoom-out, send-a-postcard, plan-a-trip, build-a-ship, ask-why (Depth through More at every width). The Sol today pack's History of spaceflight walk opens the level's list for Postcards and Roll call (pack 0.8.1; the copy on Explorers needs uploading again).

Tests: `packages/ui-contract/test/levels.test.ts`; `tests/ui/nav.mjs` gained `level`, `levelList`, `way`, `chooseWorld`, and `go` now finds a screen in the level lists or the Workshop. `place.e2e.mjs` is rewritten for the line (levels, lists, Back and forward, links, phone). About 30 browser tests moved from `.rail` and `.place` selectors.

Fixes the wider stage and the line brought out: the black hole picture has a height of its own (its canvas kept its first shape and grew with the width, so on the wider stage it ran past the view's foot); the orbit line's name lanes are 14 apart, not 13 (names touched by a few hundredths of a pixel at the new width); the More menu sits over the readouts (the performance card covered its lower entries once Depth joined it). Only stars, planets, moons and other bodies count as the chosen world: a ship, station, belt or zone leaves World as it was. In the Workshop the levels keep the system on the chart.

Known red, not from this package: `journey.e2e.mjs` (main's GPU job fails on it too), `view-controls.e2e.mjs` (an expected failure on main since the galaxy moved into the frame).

Red main, fixed in the same PR (second commit, 19 Dec 2026):
- Landing (run-through line 155, the lander "flying" wait, red on main and on the PC GPU run from 16 Dec): Land waited about 12 s before the flight, 5 s of it for the baked ground's tiles and the cave survey, which the 24 s flight does not need. They now follow while it flies, as on arrival from the way down. The late-tile guard compared `near` (state, so a proxy) with the plain patch and was never true, so arriving from the way down never took its baked tiles or cave openings; a landing counter replaces it.
- journey.e2e: the galaxies nearby's sky read is held in the test until the journey holds at the seam (a quick machine had it in before the seam).
- globe.e2e: the zones check waits until the globe shows them (deadline 15 s) instead of a fixed 600 ms sleep; the check itself is unchanged.
- Kernel harness in WebKit (about 84 to 97 s of 120 s): measured CPU-bound (about 186 CPU-s on 4 cores; the contract's ground area alone 41 s). Spreading the engine scenarios over workers gained nothing, so nothing changed; a real gain needs a faster quick ground-character read.
