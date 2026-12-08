# PRESS2: the side card never covers a world you can press (7 Dec 2026)

Follows PRESS1 (presses in True answer straight away). Alex's laptop, 7 Dec: with a world's card open at 1440 by 900,
the card sat over Uranus and Neptune, and a press there reached the card, not the picture.

## Cause

The 3D chart's camera always put its line of sight through the middle of the whole picture. The side card (380 px,
24 px in from the right) lies over the picture on any screen narrower than about 1700 px, so the system's outer worlds
were drawn under it.

## Change

The camera puts its line of sight through the middle of what the card leaves clear. One mechanism on the world stage,
part of the camera port agreed with PR 1059's thread, not a private tweak in one view:

- `StageCamera.centre` (renderer `stage/project.ts`): where the line of sight meets the picture, as shares of width and
  height. `projectPoint` (labels, pins, presses, 2D painter) and the GPU (`GpuDraw.centre`, through three's
  `setViewOffset`, beside the rest jitter) both honour it, so what is drawn and where a press lands stay one.
- `clearCentre(w, h, insets)` gives the shares; `coverOf(picture, card)` turns the card's box into insets (from the
  nearer side, or the foot for a phone's sheet); never more than half the picture on a side.
- `createStage({ covered })` hands the insets to every frame (`StageFrame.covered`). A still of the live picture
  (`port.still`, `stage.still`) drops the centre: the card is over the screen, not the shot.
- System3D: `covered` prop; the frames `Camera` and the stage camera carry `centre`; framing (`shotFor`,
  `shotForSet`) fits the clear part's shape; the screen-to-direction ray, sky picks, guides and centre cross use the
  line of sight. The view says it as `data-sight` (host pixels).
- SystemChart measures the card (`.area-card [data-chart-overlay]`) in 3D, as it measures overlays, and not while a
  press is in progress (the picture must not slide under a finger).

## Checks

- `renderer/test/stage.test.ts`: a card over the picture moves the line of sight to the middle of what it leaves clear.
- `globe.e2e.mjs`: with a world's card open at 1440 by 900 in System True, Uranus and Neptune are drawn beside the card and a press on
  each selects it. Seen red with the insets not passed: both pins at x 1050 to 1074, under the card (left edge 1030),
  and the presses left Earth selected.
- `free-camera.e2e.mjs`: Look at puts the world on the line of sight (`data-sight`), which is now the middle of the
  clear part rather than of the whole picture.
- ui:check clean; ui:test 1,653 pass; system3d, free-camera and the 3D-touching browser tests pass locally.

## Left

- The centre moves at once when a card opens; a press on a world flies the camera anyway, so it reads as one move.
  Easing it is a small follow-up if it shows.
- Laying the card beside the view instead belongs to the UI overhaul Alex has planned.
- After merge: the Uranus press went red once on PR 1094's CI (nothing selected). The outer-world presses read their
  pin once, not once it had stopped moving; they now use the same steady read as the presses above, and a failure says
  where the pin went and where the line of sight was.

## The press checks' oracle (8 Dec 2026)

The Sun's-disc and Jupiter presses went red on main after PR 1078 (null !== 'Sun'). At 6x CPU slowdown the check failed
4 of 4 runs, yet a trace showed every press selecting: the card named the world and the camera flew in. The test read
the selection from a visible pressed pin through a locator with a 1 s timeout; on a slow runner the timeout lapsed, and a
pin off the picture (or under the Sun close-up) is not drawn at all. System3D now carries `data-selection` (the selected
id) and the checks wait for and assert that id exactly, after asserting it was not already selected. 4 of 4 pass at 6x
slowdown; a variant pressing empty space fails (null against body:4).
