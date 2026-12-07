# STG1: one world stage, steps A and B

Thread "Build one world stage in the renderer", 6 Dec 2026. Design `handover/design/SSE4-world-stage-design.md`.

## What changed
- `packages/renderer/src/stage/`: `createStage` (canvas, sizing, ratio, one frame loop driven by invalidation, the picture clock or `animate`; TrueRun when given a recipe; rest sharpening; status for badges and data attributes; 2D fallback), `control.ts` (one orbit / slide / look-around / zoom / keys controller with the shared constants, plus `bindCam`), `project.ts` (projection and picking from the frame's camera), `stills.ts` (one shared off-screen world layer, freed after 15 s idle), `paint2d.ts` (generic plain picture).
- `gpu.ts`: the draw input is the named type `GpuDraw` (no field changed), so the stage scene is that type minus camera and size.
- Onto the stage: Galaxy 3D, Web 3D (spin through `animate`), Sizes (`Lineup3D`), StarLife and StarGallery (via `starScene`), the card's True globe, class stills (`true-still.ts` on the shared still layer), System 3D (its clock loop, TrueRun wiring and rest timer gone; its canvas branch is its `paint2d`; `setQuality` switches True on and off).
- `halton` lives in `still.ts`; `photograph.ts` re-exports it until step C empties it.

## Not changed
- No golden hash moves (presentation only). Pixels: Galaxy, Web and System keep ratio 1 as before; field names and the finish are unchanged so True pictures are the same draw calls.
- The Body globe (`mountGlobe`, `gpu-globe.ts`, `canvas.ts`), PlayerOrbit, BodyPicture and the photograph path are step C (STG2).

## Checks
- `npm run ui:check` clean; `npm run ui:test` all pass (new `renderer/test/stage.test.ts`: controller, projection, picking).
- Browser (headless Chromium, WebGL2): system3d (GPU and Canvas 2D), galaxy3d, foam, compare, reference, free-camera, render, body-pictures, postcards, globe and walk e2e all pass.

## Integration
- New 3D views build on `createStage` and `control.ts`, never `startGpu` or their own loop.
- "Build one lighting system for all": `lights?: StageLight[]` joins the scene when its `lights.ts` lands; `light` stays until then.
- "Build Wireframe looks for every level": its `wire` field goes on `GpuDraw` and reaches every stage view through the scene.
