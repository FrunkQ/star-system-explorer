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
| A world | held: `globe-wire.ts` (facets, coasts by marching squares, four height contours) waits for world stage step C and will pass its lines as `wire.lines` |

Pressing Wireframe while it is shown moves to the next look; the button reads "Wireframe · Vector". The look is presentation
only, never in the campaign, and Wireframe carries no lens (Alex 1 Dec).

## Where it is drawn (6 Dec 2026)

The levels are written but held until the world stage (`sse4/designs/SSE4-world-stage-design.md`) reaches them, so they
are coded once to its interface: a level sets `look: "lines"` with `wire`. The held code is in project files
`sse4/wireframe-levels-held.patch` and `sse4/wireframe-held/`.

| Level or screen | State |
|---|---|
| Ground | done: the ground's grid row by row (`wireQuadEdges`), Flat lit shaded by the real sun; the near baked ground (GU2) and the lander still use three's triangle wireframe (diagonals show), tinted and added as light in Vector |
| Ship builder, ship plans, station plans | done (`builder-scene.ts`, `wireTwin` in `gpu-ship.ts` and `gpu-station.ts`); the builder keeps its mock-up look |
| Sizes | Lines only for now (`wireLooks` in compare `controls.ts`); four looks after world stage step A |
| Cosmic web, galaxy | held for world stage step A (web: the threads matter has fallen into; galaxy: bent polar grid with arms) |
| System | held for world stage step B |
| World (Body globe) | held for world stage step C |
| Galaxies nearby, Local galaxy | the thread "Build the local star map with motion" draws them with `wireSvg`, reading `shown.wire` |
| A star on the Body screen, the black hole, inside a giant, the descent | not drawn in Wireframe (a star and a black hole are drawn by their light; inside a giant is L11; the descent is L6) |

## Checks

`packages/ui-contract/test/wire-look.test.ts`, `packages/renderer/test/wire-look.test.ts` (a cube's 12 edges; seen red
with the edge threshold at 0), and `tests/ui/surface.e2e.mjs` pressing Wireframe
four times on the ground and checking the look goes round (screens in `sse4/handover-screens/WF1-screens/`).
