# UF6: System in the one frame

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
