# STG3: one world stage, step D (the other scenes)

Thread "Build one world stage in the renderer", 7 Dec 2026. Design `handover/design/SSE4-world-stage-design.md`.

## What changed
- `renderer/src/stage/device.ts` is the one place a canvas's renderer is made (`openDevice`): the GPU try (WebGPU,
  else WebGL2), the backend's name and the failure path, with what a renderer must be made with (alpha, antialias,
  a logarithmic depth buffer, timestamp queries). The world layer (`createGpu`) and every layer stage open there.
  Work off screen opens there too (`openWorkDevice`, a canvas of one pixel, refused on a software device when the
  work asks for hardware): the stirred-cloud and fold runners (which each had their own copy of the software check),
  the device probe and the bench. A test holds it: `new WebGPURenderer` appears in `stage/device.ts` only.
- Layer stages: `createStage` without `frame` and with `layer` (the renderer's asks). The scene arrives through
  `stage.setLayer(make)`, made on the stage's renderer once the GPU is known and disposed when replaced or with the
  stage; `drawLayer(f, rest)` draws each frame on a renderer the stage has sized; `paintPlain` is the plain picture
  with no GPU; `sharpens` says the frame sharpens at rest through its own finish (each rest step is handed over).
  The canvas, its size, the frames (on a change, and on while `animate` or the clock says), the quality controller,
  rest, status and hold stay the stage's.
- The ship and station models (`shipLayer`, `stationLayer`), the ship builder (`builderLayer`, on a clear stage over
  its blueprint room), the ground at eye height (`surfaceLayer`) and the light path round a black hole
  (`holePicture`) are layers: no renderer, size, pixel ratio or frame loop of their own.
- Land (`Surface.svelte`): the stage runs the frames. They run on while anything moves by itself (the flown descent,
  a walk, the sea, running rivers, the baked ground still baking) and otherwise draw once on a change and rest; the
  quality controller (land-true) and sharpening at rest are the stage's, so the view's own TrueRun, its key compare
  and its endless loop are gone (before, the 3D and Wireframe looks drew every frame forever). The canvas tier's
  lines are the stage's plain picture. The ground is still drawn at the view's CSS size (pixel ratio 1), as before;
  the controller is now placed by those pixels (it was told the device-pixel count).
- The way down (`GoDown.svelte`) is a plain stage (`backend: "canvas2d"`): its march is drawn by the stage at 640 by
  360 (320 by 180 while flying), and its flight advances in the stage's frames instead of its own loop.
- The black hole draws its 30 frames after a change through the stage (`animate`), and marks `data-drawn` when done.
- Ship and station models now draw at the device's pixel ratio (up to 2) of their box, instead of a fixed 1120 by
  440 canvas scaled by CSS.
- `startGpu` is gone (nothing used it): new 3D views build on `createStage`.
- Body: the main globe's True look takes this world's rings and radius from the scene as the card's globe does
  (`fromSystemScene`), and follows them as they arrive; it read the radius only from the facts, once.

## Not changed
- No golden moves. Presentation only.

## Follow-ups
- One shared renderer for stages on one page (the speed audit): each stage still makes its own, now in one place.
- The quality controller is fed each frame's own work time; Land used to feed it the time between running frames.

## Checks
- `npm run ui:check` clean; `npm run ui:test` 1,639 pass. `stage-door.test.ts` was run against main's code first and
  failed all four checks there.
- Shell built (`scripts/build-shell.sh`). Headless Chromium (WebGL2 on SwiftShader): ships, stations, ship-builder,
  black-hole, surface, landing-table, globe, body-pictures, p2p, render, hold-grounds, aurora and postcards e2e pass.
- The way down inside Jupiter, driven by hand: drawn at 640 by 360 at rest and 320 by 180 while flying, down to
  1000 bar, no page errors.
- Saturn's Body screen (`scripts/trailer/ladder.mjs --only saturn`): the main globe now shows its rings in True and
  their edges in Chart; before this, it showed neither (the photoreal shoot on the PC, run 3 from 8d9b893).
- The ladder's landing links (ground on Mars, inside Jupiter by link) do not open in a cloud session, on main's build
  as on this one (the page load reopens the kept campaign without the Solar System), so those rungs want the PC.
- No Rust changed, so `scripts/check.sh` was not run.
