# PRESS1: presses in True answer straight away

Thread "Fix clicks that don't select in True", 7 Dec 2026. Alex: "real view - clicking on objects to select this is not
great. I click - you can see the area react but it is never selected."

## What was wrong
Picking was right: on the RTX 4070 (WebGPU, live site) and in headless Chromium (WebGL2) every press landed on the
pressed world's pin and selected it. What failed was the page answering. After a press the page's own thread was
held for seconds, so the selection, the card and the camera's flight showed late or (to a person) not at all, and a
second press waited behind the first. Measured: in the cloud 0.3 to 2.4 s from press to selection shown; on the 4070
frames of 2.6 s and 1.5 s straight after a press while "Reading surfaces" ran. Causes found:

1. The star's face and glare are drawn on the CPU, and their key holds the disc's angle to a thousandth, so every
   frame of the fly-in that follows a press redrew them (about a quarter of a second each in the cloud).
2. A giant's finer face (giant-detail.ts `detailGiant`, per-pixel over a 1024-wide face) ran on the page's thread, up
   to four times per giant read (face, mixed source, folds, traced still): over a second each in the cloud.
3. A giant's folded clouds (stirred-folds-runner.ts) are folded on the GPU and then composed on the page's thread at
   the face's full width: 2.5 s on AC-ProArt straight after a press on Mars (Jupiter's folds arriving).
4. A world's face read (true-air.ts `readTrueFace`) ran its long steps back to back, so a press made while worlds
   were being read waited for the whole world.

## What changed
- System3D `faceFor`: while a press flies the camera (`tweening`) the star keeps the face it has; drawn afresh at the
  new size when the camera rests.
- `giant-detail-worker.ts` + `giant-detail-runner.ts` (`detailGiantOff`): the same function in a module worker
  (pattern of stirred-runner.ts). Its colours cross as a table of the condensates its patches name. No worker (node,
  tests) or a failed copy: made on the page's thread as before. Same bytes either way.
- `stirred-folds-runner.ts` `composeOff`: the folds' picture composed in stirred-worker.ts (new op `folds`, the same
  `Folds.drawFrom`), copied, not moved, so the page's thread can still compose it if the worker fails.
- `true-air.ts` `breathe()`: yields (scheduler.yield, else a zero timeout) before the ground bake, before the air is
  laid on and before a giant's face, so a press is taken between a world's steps. Resolves at once in node.

## Not changed
- No golden moves (presentation only); the faces are byte for byte the same.
- Picking itself (System3D `nearestAt`, pins) and the pointer handlers: the thread "Give every 3D view one camera port"
  moves them onto `bindCam` next and keeps the press decision the view's. `stage.pick` (project.ts) is used by no view.

## Checks
- `renderer/test/giant-detail.test.ts`: the worker's colour table gives the page's face byte for byte (seen red with a
  condensate left out of the table).
- `tests/ui/globe.e2e.mjs`: in System True on the Solar System, presses on Jupiter, Mars, Saturn and Venus (each where
  it is drawn after the camera rests) and on the Sun's disc away from its pin select them (seen red with presses on
  Jupiter dropped). Speed is not asserted: CI draws in software and speed targets are never a gate.
- Speed is measured, not gated. On AC-ProArt (RTX 4070, WebGPU), five presses on the live site and on this branch before
  the folds move: every press selected and painted within 20 to 135 ms in both; the stall after Saturn went from 3.8 s
  of script to 1.2 s; the 2.5 s folds stall was the same in both (fixed after that run). CI's software GPU folds on the
  processor at 256 wide, so the folds worker runs only on a real GPU.

## Left
- The side card covers the right of the 3D view: at 1440 by 900 (a laptop at 2x) with a world selected, Uranus and
  Neptune are drawn under it and a press there goes to the card. Needs the picture's centre moved off the card (a view
  offset in the stage camera) or the card beside the view; not done here.
- Other main-thread work after a press (the rocky worlds' ground bake, about 50 to 100 ms each, the scene rebuilt on
  each face arriving) is not moved; the slow-work audit (item 6, world picture composed once on the GPU) covers it.

## After merge (PRESS1b, 7 Dec 2026, carried in the PRESS2 PR)
- Live on AC-ProArt (main ecbe86fe): presses selected in 14 to 26 ms (Venus 161 ms, its press landed inside a running
  frame); the 2.5 s stall after Mars is gone; the worst hitch after Saturn 472 ms (was 1.2 s). The hitches left, 0.3 to
  0.7 s two to four seconds after a press, were all under `readTrueFace`: `trueSurface` (per-sample `shade` and
  globe `direction`, plus `composeFaces`) for rocky worlds and moons, and `mixedFace` (`stormKeep` per pixel) for a
  stirred giant.
- Both now run in the giant-detail worker too (`trueSurfaceOff`, `mixedFaceOff` in giant-detail-runner.ts; ops
  `surface` and `mixed` in giant-detail-worker.ts), falling back to the page where there is no worker. Checks:
  `faces-map.test.ts` and `mixed-face.test.ts` make each from a structured copy (what the worker receives) and get
  the page's picture byte for byte. Not yet re-measured on the PC.

## The land view at half a second a frame (PRESS1c, 7 Dec 2026, same PR)
- Reported by "Build one lighting system for all": surface.e2e's `view(gm, "HUD", "On")` on Earth's ground in True
  took about 14 s locally (30 s and a timeout on a slow CI runner). Not a re-bake: every frame of the land view's
  moving sea took 0.4 to 0.7 s on CI's software GPU (the baked ground's ten clipmap rings about 70% of it), so each
  of the click's frames waited that long.
- Causes, both in quality control (renderer `governor.ts`, `stage/stage.ts`): the governor learnt only the work handed
  to the GPU (a few ms; a software GPU has no timestamps, and the frame's cost lands in the page's commit, where the
  canvas is read back), so it never stepped down; and it counted in frames, so at half a second a frame each step took
  fourteen frames, seven seconds.
- Changes: a moving frame that followed straight on is measured by its whole period when that is over twice the
  budget; the governor settles and steps down in wall time where frames are slow (the same time as that many frames at
  budget; at least one frame to settle, two over); and at its floor and still over twice the budget, the stage draws
  two frames then idles two of their periods, so the page keeps half its time (it still moves; a change still draws
  at once). Locally the HUD press went from 16.3 s to 1.3 s.
- Checks: `governor.test.ts` (frames of 500 ms reach the floor within 17 frames, was 66, seen red on the old governor;
  frames just over budget still step after ten). surface, enlarge, render, globe, system3d, free-camera, galaxy3d,
  light, earth-spin, body-pictures e2e pass locally.
- globe.e2e's presses in True went red once on PR 1065's CI (Saturn, nothing selected): its "camera at rest" was four
  polls 150 ms apart, which one slow frame could outlast while the camera still eased back, so the press used a pin
  that then moved. Rest is now 1.2 s without change, and each press waits for two reads of the pin to agree.
