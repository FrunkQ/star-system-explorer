# LS1: Land holds background picture work; Ultra on Land's plan (6 Dec 2026)

Thread "Stop stalls while standing on a world", from the GU2 builder's measurement on AC-ProArt (RTX 4070, WebGPU,
PR 1002): main-thread stalls of 100 to 1100 ms several times every 10 s while standing on Mars in Land, the GPU keeping
up (18 ms frames), the profile in the globe's True face (stirred folds, `detailGiant`), and the governor dropping High
to Basic whenever the eye walked.

## Cause (profiled, not guessed)
Not a face rebuilt on a moving cache key. The world-picture warm-up (`views/body/src/warm-worlds.ts`, Alex 2 Dec "it
should be there... automagically") runs in every view once the page is quiet, and standing still in Land is quiet. It
paints each Sol world's True face on the page's own thread (`readTrueFace`: `trueSurface`, `withGround`,
`detailGiant`, `mixedFace`, the stirred folds), one world at a time, about 25 worlds. Cloud Chromium (software GL),
Sol, Land on Mars at the first landmark, Skip, True; long tasks timed by a PerformanceObserver beside the warm-up's
`data-warming` mark:

- before: 71 tasks over 100 ms (worst 2.3 s) in the first 114 s on the ground, every one while a world was being
  warmed; the moment the warm-up finished, none in the next 126 s. Profile: `readTrueFace` 18 % of all samples,
  `detailGiant` 7.6 %, page idle 50 %.
- after: the warm-up stops as the eye leaves the map. 4 tasks over 100 ms in 120 s, all in the first 4 s with no app
  script in them (the software GL drawing the view's first sharpening frames; the same four are in the before run).
  Page idle 94 %.

## Change
- `ui-contract/src/settle.ts`: `holdBackground()` (returns the release) and `backgroundHeld()`: one general hold any
  live view can take.
- `views/body/src/finer-tiles.ts`: warming and `mayReadAhead` wait while held.
- `views/body/src/warm-worlds.ts`: builds nothing while held, not even the chosen world (its card is not on screen),
  and carries on where it was once let go. A world already being built when the hold comes finishes first.
- `views/surface/src/Surface.svelte`: holds while the phase is flying or down.
- `renderer/src/recipes/land-true.json` and `passes.ts`: Land declares `gpu-ultra` (the clipmap's ultra rung, 2 cm,
  longest shadow marches; agreed with the GU2 builder, who owns the clipmap), with its own finish and a first degrade
  step falling to High. Before, Ultra in Performance drew Land at High.

Tests: `tests/ui/warm-worlds.test.ts`, `tests/ui/finer-tiles.test.ts`, `packages/renderer/test/true-run.test.ts`, each
seen red with its fix removed. No kernel, golden or limit change. Real-GPU numbers on AC-ProArt not yet re-measured.

## Seen on the way, not changed
`views/body/src/surface.ts` `loadDecks` reads a giant's face a second time through `readTrueFace` (and starts its
stirred folds) beside the true store's read: a giant's face is worked out twice on a Body visit.
