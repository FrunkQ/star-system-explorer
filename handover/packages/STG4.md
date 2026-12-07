# STG4: one world stage, step E (one camera controller and the view port)

Thread "Build one world stage in the renderer", 7 Dec 2026. Asked by the coordinator after the thread "Design one API
to drive the app" found that the stage had no camera, `bindCam` had no callers, System 3D kept its own drag code and
only two of about twenty cameras took or reported a pose. Shape agreed with that thread (design in project files
`sse4/designs/SSE4-drive-api-design.md` section 4.5) and with "Record the grand zoom in every view" (its first user).

## Findings confirmed on main 92d8353d
- `bindCam` had no callers; Galaxy 3D and Web 3D called the pure steps from handlers of their own.
- System 3D had its own pointer, wheel, key, Fly and stick code.
- Only the Body globe (`poseOfGlobe`) and the system chart (`keepCamera`/`aim3d`) reported `workspace.camera` or took
  `workspace.aim`. `JourneyPort` (journey.ts) had no implementer. The postcard photograph polled the page every 50 ms.

## What changed
- `ui-contract/src/view-port.ts`: `ViewPort { pose, set, aim, settled, drawn, still, onpose }`, `SettleLevel`
  ("rough" first frame, "proper" the view's own reads in, "rest" still and sharp), `AimResult` (refusals in words),
  `fixedPort`, `portHost` (a view hands it out at mount; aims and waits made before the camera exists are kept) and
  `statePort` (a view whose camera is its own state). `ViewHandle.port`.
- `renderer/src/stage/control.ts`: `OrbitCam` gains `held` (eye kept, head turned), `fov` and `roll`; `bindCam` does
  drag (turn, slide, look around), wheel, keys, Fly (W A S D E Q, the stick), presses under the slop, a view's own zoom
  hook, an `enabled` gate, and leaves typing in boxes alone. `betweenCams` for travel.
- `renderer/src/stage/port.ts`: `poseOfOrbit` / `orbitOfPose`, the one pair of sums between an orbit camera and a
  pose (look omitted toward the centre, slide where the line of sight meets the plane, else held; roll from up).
- `createStage({ camera, busy })`: binds the controller to the host and answers `stage.port`; `set` is unanimated and
  cheap (a journey sets every frame), `aim` travels on the stage's frames (a stepped clock steps it) after the view's
  `place` (System 3D centres the pose's world), any hand or later set stops a travel; `stage.moved()` for camera
  changes made by the view itself; `stage.control` for a view's stick and window keys.
- System 3D: drag, wheel, keys, Fly and presses go through the controller (same steps and constants as before: 0.008
  rad a pixel, wheel 1.12, arrows 0.12 and 0.1, a tenth of the field looking around). Its `oncamera`/`aim` props are
  gone: the system chart keeps `workspace.camera` from the port's poses and hands `workspace.aim` to `port.aim`.
- Galaxy 3D and Web 3D on the controller and port (poses in metres about the galaxy and the web slice); the web's
  journey camera turns the hand off and refuses the port while it carries the camera.
- The Body globe keeps its own turn (a turning world, not an orbit) and answers through `statePort`.
- `photograph-view.ts` (postcards): `port.aim(pose)`, `settled("proper")` (worlds in view read), then `settled("rest")`,
  enough frames of a view that never holds still, or quiet; no DOM polling.
- `JourneyPort` removed (nothing implemented it); the view port is the journey's port.

## Not changed
- No golden moves. Presentation only.
- The shell still keeps `workspace.camera` and sets `workspace.aim`; both now pass through the ports.

## Follow-ups (E2)
- Ship and station plans, the builder, Land, the way down and the black hole: their cameras are not orbit cameras
  (degrees and a zoom factor about a framing, a walker, a tilt); move them onto the controller with a camera model
  each. Their stages already answer `settled` and `drawn`; `pose` is null and aims are refused with why.
- The shell could ask the front view's `handle.port` directly instead of the workspace fields.
- `frameAsk` and a view's own switches (`controls()`, `set(id, value)`) on the port, wanted last by the API design.
