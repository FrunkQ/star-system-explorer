# Wireframe looks (WF1, WF2; photoreal ladder V1, V2)

Owner thread: "Build Wireframe looks for every level" (from 6 Dec 2026). Design: `handover/design/SSE4-megastructures-design.md`
section 13 (accepted by Alex 29 Nov 2026, question 13). Alex 6 Dec: "we need every view (diagram/chart, 3d, wireframes
(variants too) and real." "At every level".

## The one module

| Piece | Where |
|---|---|
| The looks, their words, the cycle, the device preference (`sse4.wire`) | `packages/ui-contract/src/wire-look.ts`; `ViewChoice.wire`, `ShownView.wire`, `pickStyle(choice, style, shown)` and `withDeviceWire` in `view-controls.ts` |
| Drawing (three.js and SVG) | `packages/renderer/src/wire-look.ts`: `wireMesh`, `wireLines`, `wireDots`, `wireLights`, `wireTwin`, `wireQuadEdges`, `wireSvg` |
| The shared Gpu | `gpu.ts` `draw({ wire: { look, line, light?, shapes?, lines? } })`: worlds as faceted globes, orbits as lines, a galaxy sheet as a polar grid, glows as circles |
| A world | `globe-wire.ts` (coasts and four height contours by marching squares on the unit globe) and `globe-scene.ts` `wireScene` |

Vector puts a soft bright spot at every real corner (where lines end, meet or turn), drawn as one sprite per corner
because three's WebGPU renderer draws a `Points` one pixel across whatever its size (fault found by Alex 7 Dec:
"not spotting the bright spotty"); traced coasts, the web's threads and globes under 40 pixels are left unspotted.

Pressing Wireframe while it is shown moves to the next look; the button reads "Wireframe · Vector". The look is presentation
only, never in the campaign, and Wireframe carries no lens (Alex 1 Dec).

## Where it is drawn (7 Dec 2026; every level)

Every level draws through the world stage (`renderer/src/stage/`): a level sets `look: "lines"` with `wire` on its
scene. The canvas tier (no GPU) keeps its plain picture.

| Level or screen | State |
|---|---|
| Cosmic web | done: the threads matter has fallen into (`webThreads`: the starting grid as the step bent it, between filament and knot parcels) |
| Galaxies nearby, Local galaxy | the thread "Build the local star map with motion" draws them with `wireSvg` (both are SVG) |
| Galaxy | done: the disc as a bent polar grid with its arms (`WireShape`) |
| System | done: worlds as faceted globes turned to their own poles, orbits as lines |
| Sizes | done: each globe or lump in the view's ink |
| World (Body globe) | done: the globe (or a lump's facets) turned by the view, coasts in the accent ink and four height contours faint (`globe-wire.ts`, `globe-scene.ts` `wireScene`); heights never raise the globe; a star's disc stays Chart and True |
| Ground | done: the ground's grid row by row (`wireQuadEdges`), Flat lit shaded by the real sun; the near baked ground (GU2) and the lander still use three's triangle wireframe (diagonals show), tinted and added as light in Vector; Vector has its bright points where the ground's lines cross, and the campaign's old screens can be set to it (TB1, `handover/packages/TB1-old-screens.md`) |
| Ship builder, ship plans, station plans | done (`builder-scene.ts`, `wireTwin` in `gpu-ship.ts` and `gpu-station.ts`); the builder keeps its mock-up look |
| A star on the Body screen, the black hole, inside a giant, the descent | not drawn in Wireframe (a star and a black hole are drawn by their light; inside a giant is L11; the descent is L6) |

## Checks

`packages/ui-contract/test/wire-look.test.ts`, `packages/renderer/test/wire-look.test.ts` (a cube's 12 edges; seen red
with the edge threshold at 0), `packages/renderer/test/globe-wire.test.ts` (shores and contours by marching squares), `tests/ui/view-controls.e2e.mjs` pressing Wireframe five times on the system chart, and
`tests/ui/surface.e2e.mjs` pressing it four times on the ground and checking the look goes round (screens in `sse4/handover-screens/WF1-screens/` and `WF2-screens/`).
