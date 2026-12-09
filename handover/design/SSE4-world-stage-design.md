# SSE4 one world stage (architecture review row 1)

Status: steps A, B and C built 6 Dec 2026, step D 7 Dec 2026 by the thread "Build one world stage in the renderer" (read from main `e1517770`). Alex agreed 6 Dec: keep a plain 2D fallback; drop the older recipe globe renderer (`gpu-globe.ts`).

## 1. What is wrong today (checked in the code)

- **Two GPU world renderers.** `renderer/src/gpu.ts` (`createGpu`, an immediate-mode scene: items, rings, dots, sheets, glows, stars, lit through the shared finish) draws True and the chart styles in System 3D, Sizes (`Lineup3D`), the card's True globe (`TrueGlobe`), the star galleries, Galaxy 3D, Web 3D and class stills (`true-still.ts`). `runtime.ts` `mountGlobe` → `gpu-globe.ts` (a vertex-coloured cube-sphere with its own air march `gpu-air.ts`, own tone map, own camera) draws the Body screen's main globe, the players' orbit view (`PlayerOrbit`) and `BodyPicture`, and `photograph.ts` draws its stills. So one world is drawn by two shaders, two airs, two tone paths: the card globe and the Body globe can never be one picture.
- **Eleven `new WebGPURenderer` sites**, each view with its own canvas life cycle, device-pixel sizing, CSS-token colour reading, picture-clock `requestAnimationFrame` loop, rest sharpening and drag/wheel/key camera (0.008 rad a pixel, wheel ×1.12, copied in Galaxy3D, Web3D, System3D; variants in six more).
- **Stills by three paths** (`photograph.ts`, `true-still.ts`, `system-chart/photograph-view.ts`); a postcard is not "the view drawn bigger".

## 2. The one system

```
view ──(each frame: scene + camera)──▶ Stage ──▶ world layer (gpu.ts, the one world renderer)
                                         │  └──▶ 2D painter (no GPU): generic, or the view's own (canvas.ts for globes)
                                         ├─ canvas, sizing, DPR, one probe of the device
                                         ├─ one frame loop: on demand, continuous while the picture clock runs
                                         ├─ quality: TrueRun (tier, governor, heat) and sharpen at rest
                                         ├─ project / pick for labels and presses
                                         └─ still(): the same scene drawn bigger, jittered and averaged (postcards, galleries)
camera control (stage/control.ts): one orbit / look-around / zoom controller on the Pose record, shared constants
```

A level (galaxy, web, system, sizes, globe, gallery) supplies only its items and its camera. Looks (True, 3D shaded chart, Wireframe) are a field of the scene, not a branch in each view. Ship, station, ground-at-eye-height, builder and black-hole scenes keep their own three.js scenes but sit in the same Stage shell (step D: the stage hands its renderer to a layer).

## 3. The interface (renderer `src/stage/`; three.js still loads only when a stage starts)

The code is the interface: `stage/stage.ts`, `stage/control.ts`, `stage/project.ts`, `stage/stills.ts`, `stage/paint2d.ts`, all exported from `@sse/renderer`. This section is its shape, not a second copy.

- **`createStage(options) → Stage`.** The options give the host (and optionally the level's own GPU and 2D canvases), `frame(f) → { scene, camera } | null`, and optionally `size`, `pixelRatio`, `clock` (frames run on while the picture clock's rate is above zero), `animate` (other motion), `quality` (a recipe: the stage runs TrueRun, so placement, the governor and heat), `rest` (frames averaged at rest; 0 for none), `backend` ("canvas2d" is the person's tier choice), `fallback` ("paint" draws `paint2d` or the generic painter; "none" calls `onnogpu`), `timing`, `onstatus`, `ondrawn`.
- **`StageScene`** is the world layer's draw input (`GpuDraw` in `gpu.ts`) without camera, size and jitter, plus `look: "true" | "shaded" | "lines"`. Its field names are today's (`items`, `rings`, `dots`, `sheets`, `glows`, `stars`, `light`, `ground`, `space`, `finish`, `sphere_detail`), so every look already built carries over untouched. Lights become a list (`lights?: StageLight[]`, from "Build one lighting system for all") when that lands; `light` stays until then.
- **`StageCamera`**: forward, up, fovY, near/far, optional ortho; the camera sits at the origin (rendering rule 3).
- **`StageFrame`** tells `frame` the time, the picture clock's seconds, drawing and CSS size, ratio, backend, the quality controller's settings and whether this frame is a rest frame.
- **`Stage`**: `invalidate()` (something the scene reads changed), `project(rel)` and `pick(x, y)` from the last frame's camera, `last()`, `still(o)` (the same scene drawn bigger, jittered and averaged, on the one shared off-screen layer), `setQuality(recipe | null)` (a view that switches into and out of True), `hold(on)`, `dispose()`.
- **Stills.** `drawStill(scene, camera, o)` and `withStills(fn)` share one off-screen world layer, queued and freed after 15 s idle. Class stills (`true-still.ts`) and stage `still()` use it; step C moves the Body photograph and postcards onto it.
- **Camera control** (`control.ts`, pure, tested in node): `OrbitCam { yaw, pitch, dist, pan, held?, fov?, roll? }` (step E: `held` is the eye kept and the head turned, Look around and Fly) with `turnCam`, `slideCam`, `lookCam`, `zoomCam`, `wheelCam`, `keyCam`, `orbitCamEye`, `orbitCamLook`, the shared constants (`TURN_PER_PX` 0.008, `WHEEL_STEP` 1.12, `KEY_TURN`, `KEY_TILT`, `KEY_ZOOM`, `DRAG_SLOP_PX`), and `bindCam(el, input)` for the DOM: drag, wheel, keys, look around and Fly in one place.
- **The view port** (step E, `ui-contract/src/view-port.ts`, `stage/port.ts`): `ViewPort { pose, set, aim, settled, drawn, still, onpose }`, reached as `ViewHandle.port`. A stage given `camera` (a `StageCameraSpec`: the view's `get`/`set` of an `OrbitCam`, `toPose`/`fromPose`, optional `place`) binds the one controller to its host and answers the port: `set` is cheap and unanimated (a journey calls it each frame), `aim` travels on the stage's frames and first brings `pose.about` into the picture, refusals say why in words, `settled("rough" | "proper" | "rest")` (first frame; the view's `busy()` clear; at rest and sharp), `drawn()` the next frame on the canvas. `poseOfOrbit`/`orbitOfPose` are the one pair of sums between an orbit camera and a pose. A view whose camera is its own state (the Body globe) uses `statePort`; a view module hands out `portHost()` at mount and attaches its stage's port when the stage is made.

Two ways a level uses it, both fine: `frame()` builds the scene from state with an effect calling `invalidate()` when what it reads changes (Galaxy 3D, Web 3D, Sizes, TrueGlobe), or an effect builds the scene and `frame()` hands it over (System 3D).

## 4. Steps (each keeps main working; each old path is deleted as it empties)

| Step | What moves | What is deleted |
|---|---|---|
| A | The stage, the controller, the generic 2D painter, `still()`. TrueGlobe, Lineup3D, StarLife, StarGallery, Galaxy3D, Web3D and `true-still.ts` onto it. | Their own canvas/GPU life cycles, clock loops, drag code; `startGpu` callers outside the stage. |
| B | System3D onto the stage (TrueRun, rest, picking, labels, close-up, Follow). Its canvas branch becomes its `paint2d`. | System3D's loop, TrueRun wiring, drag code. |
| C | The Body globe, PlayerOrbit, BodyPicture and the photograph path onto the stage: the GPU tiers draw through the world layer (the globe's prepared surface handed over as cube face pictures with its relief); the canvas tier (`canvas.ts`) is the stage's 2D painter for a globe; time lapse, weather and recipes stay as a globe look module. | `gpu-globe.ts`, `gpu-air.ts`, `photograph.ts`'s own renderer, `mountGlobe`'s drawing half. |
| D | The stage hands its renderer to layers: ship, station, builder, ground (Land, the way down, caves), light path, black hole sit in the stage shell. | Their own renderers, loops and resize code. |
| E | One camera controller and the port: every orbit view (System 3D, Galaxy 3D, Web 3D) on `bindCam` through the stage's `camera`, and a `ViewPort` on each view handle; bookmarks, postcards (`photograph-view.ts`) and the journey's port go through it. Next (E2): the ship and station plans, the builder, Land, the way down and the black hole, whose cameras are not orbits. | System 3D's own drag, wheel, key and Fly code; Galaxy 3D's and Web 3D's handlers; `JourneyPort`; the postcard photograph's polling of the page. |
| E2 | The remaining cameras on the one controller: ship and station plans and the ship builder (model viewers, screen slide, `poseOfModel`), the black hole (tilt and field), the way down (eye held, no pose yet), Land (the controller's walk mode). | The plans', builder's, black hole's, way down's and Land's own pointer, key, wheel and pinch handlers (Land keeps its hover wheel). |

No golden hashes move (presentation only). Picture tests move with each step and are re-run, never loosened.

## 5. For the other render threads

- **Build Wireframe looks for every level**: a look is the scene's `look` field and one entry in the stage, not a branch per view. Code against the interface now; land after step A.
- **Build one lighting system for all**: the scene's `lights` list (`StageLight`, your `lights.ts`) replaces `light` when it lands; the world layer reads the star from it and lamps go through your shared nodes in `gpu.ts`, no new path.
- **Draw Jupiter's bands / rays, caps and marks / ground materials and rocks**: carry on through `trueLook`, the item fields and the world layer. Do not add to `gpu-globe.ts`, `runtime.ts`'s drawing or `canvas.ts`: after step C the Body globe draws through the same world layer, so your looks show there too.
- **Build the local star map with motion**: build its 3D on the stage and `control.ts` from the start (after step A), not on `startGpu`.
- **Build the way down from orbit, Build caves as real passages**: no new renderer, canvas loop or resize code; move with step D.
