# UF7: System in the one frame

Alex, 30 Dec 2026 17:20 UTC: "I though the plan was that every level use the same viewport like teh grandzoom does - is this the only outlier..." Local stars went in with GZ18; System was the last. UF5 had it waiting for UR6 (one drawn scene), but the frame's places need only the view's own words and card, so it goes in now. The continuous picture between levels stays with UR4 to UR7.

## Built

- `sse.view.system-chart` says `frame: true`: the picture fills the stage in True, 3D, Wireframe and Chart, with the tool rail, the words line, the chips and the camera bar in the frame's places. The Roll call screen, which draws the same chart, comes too.
- **The card** is still a view of its own (`cardMount`), so the frame has a place for it: over the right edge, opening on what is chosen, and a tab while nothing is. The Roll call's card is about the whole system and stays open.
- **On a phone** the level is one screen with no page to scroll. The card is a low sheet, the flat chart fits itself in what is left above it, and a press raises the sheet. A tall sheet hid the next world a hand wanted (`walk.e2e`).
- **The rail** gets Copy, Add, Add a ship or station and Cut where the desk has them, and Measure works here on the flat chart (`FrameFill.measure`).
- **The words line** says what the picture is and whether sizes and distances are real. A composite's colours are said there first, at every framed level.
- The scale bar shows at Real scale only: Readable has no one scale, and the flat chart's is a log one.

## Rules worth knowing

- A place picker mounts the same chart on the same workspace. Only the chart inside the frame's own picture may write `workspace.frame`; two writers loop.
- Tests read the look from `[data-frame-chips]`; `nav.mjs` `view()` presses a chip and its option.

## Checked, and not

- `scripts/check.sh` passes, with every screen test and about 75 browser tests of the screens that use the system, on software drawing.
- `scenarios` and `groundworks` did not finish on the shared cloud machine in seven minutes; CI runs them.
- The True parts of the browser tests that press System's controls were moved to the chips without being run there (`composite`, `black-hole`, `in-space`, `ship-builder` and the True halves of others). The PC runs them.
- Not looked at on a real phone or on the PC's graphics card. Pictures: project files `sse4/handover-screens/UF6-screens/`, `GZ18-screens/`.
- **After the first online run** (30 Dec, evening): `galaxy3d.e2e` still read System's old bar and `sound.e2e` tapped where the tool rail now is; both moved, and `scripts/trailer/ladder-rungs.mjs` opens the style chip. The rest of ci.yml's Chromium tests were then run here. `pack-pages.e2e` (a craft pressed early in the Shipyard) is red on the cloud machine with and without this work (89e3308f), and green in ci.yml on PR 1508.
- **A phone's card has one scroller.** Editing's opened figure had a scroller of its own (`[data-dock]`, for the old long page). Inside the low sheet that hid half of its line, and the walk "Build a world" could not be finished on a phone. The sheet now scrolls as one, and opening a figure brings its line into view (`Handles.svelte`). `editing.e2e` checks the mark is in the sheet, above the ruler, with nothing over it.
- **True on the PC** (31 Dec, RTX 4070, 1ae7d8e1 joined with main): composite, black-hole, in-space, ship-builder, system3d, light, mag, compare, free-camera, fresh and local-galaxy pass first time. `view-controls` looked for System's HUD in the camera bar; it now opens the chip, and passes with True on in software. The PC's own check runs it again.
- **`lookahead.e2e` too** (31 Dec, red on the PC on main 20cb578a): its True half pressed a "True" button on the page; the style is a chip now, so it uses `view()`. True can be reached while looking ahead, as before. Passes with True on in software.
- **`craft-in-orbit.e2e`** (red on the PC on 20cb578a): a visited craft is framed in the room the card leaves, so the test samples the middle of that room. Its picture also showed the whole page 30 px to the left: the shutter's hover line, centred on a pill now at the page's edge, ran past it, and a dialog's focus slid the page after it. The line now ends at the pill's edge (`CameraBar.svelte`; checked in `view-controls.e2e`, seen red first).
- **The time bar keeps one height** (31 Dec, seen on the ground at 1100 by 620): the ruler's small form gives its track more room, so near one width it flipped between its two forms on every frame, and the chips over it could not be pressed. It now leaves the small form only when there is clearly room (`TimeRuler.svelte`). `time.e2e` sweeps the widths; it was red first, at 996 px.
