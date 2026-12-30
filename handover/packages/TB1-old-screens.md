# TB1: one style for every old screen in the campaign

Alex, 30 Dec 2026: "update all green screen to this [red and green]... and other paire amber/???", then "come up with a few
more ultra cool pairs and keep the basic monocolour that can be ANY colour. defined once in some type of settings for the
campaign... crt level... and have vector there as an option and colour vector... no raster but points glow".

## What it is

- One record, `OldScreens` in `packages/ui-contract/src/tube.ts`: `kind` (tube, vector, colour vector), `ink`, `second`
  (null: one colour alone) and `level` (how much of a CRT). Set in the Campaign dialog (`OldScreens.svelte`, command
  `old_screens`), saved as `workspace.old_screens`, sent to players on the manifest, the state wire and sealed seats' scenes.
- Every old screen reads it: the Phosphor look and the Hauler kit (`oldScreenLook` in `kitlook.ts`), and the ship's own
  display (`oldScreens` in chart-grammar, for Surface and LandingDisplay). A role may still take a palette of its own.
- Nine pairs (`TUBE_PAIRS`). Both inks of each stand at 4.5 to 1 or more on their ground.

## Rules that are easy to break

- The second ink is for two things: where the crew is going (`target`) and what is wrong (`alert`). Never decoration, and
  never alone: a word, sign, ring or bracket goes with it. "Red alert" is said only where the ink is red.
- `--sse-alert` and `--sse-target` are real tokens in every look. `--sse-warn`, `--sse-danger`, `--sse-caution` never were:
  warnings fell back to the plain accent with nothing said. `tests/ui/look-names.test.ts` stops that coming back. In looks
  that are not old screens a warning is still their accent's ink.
- Any colour may be asked for, so an ink too dark to read is lifted toward white (`readable`).
- A colour vector screen always calls its alerts in red, and maps keep their own colours.
- Vector has no raster: no scan lines, grain or flicker, and the tube draws at full resolution, not 1,080 lines. Its ground
  keeps its lines and contours and loses its tone (`uBeam`).
- Vector's bright points stand where grid lines cross, on the sheets (`spotsOf`) and the baked ground (`dotsFor`), so
  Wireframe's own Vector look has them on the ground too. A material with a `colorNode` ignores `map`, so the round
  spot is worked out in the shader (`spotLight`).
- A player's Wireframe is the one Vector look when the campaign's screens are vector, until they pick another.

## Checks and pictures

`tube.test.ts`, `kitlook.test.ts`, `p2p.test.ts`, `look-names.test.ts`, `tests/ui/old-screens.e2e.mjs`. Stills:
`scripts/trailer/landing-film.mjs --takes screen --at 0.62 --tubes green-red,amber-ice:vector`; in project files at
`sse4/handover-screens/TB1-screens/`. Seen on software drawing only: a real card, and how fast the points draw at the finest
ground detail, are owed.
