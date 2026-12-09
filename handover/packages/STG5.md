# STG5: one world stage, step E2 (the remaining cameras on the one controller)

Thread "Build one world stage in the renderer", 7 Dec 2026. Asked by the coordinator (Alex's yes, 15:03): "Convert the
remaining cameras to the port as you planned: ship and station plans, the ship builder, Land, the way down and the
black hole." Follows STG4 (PR 1059), which put System 3D, Galaxy 3D, Web 3D and the Body globe on the port.

## What changed
- `renderer/src/stage/control.ts`: `bindCam` gains `slide: "screen"` (a model viewer slides the picture under the
  pointer, `screenSlideCam`), `wheel: false` (a view that has no zoom), a middle-button slide and two-finger pinch
  zoom. Every view that used its own pinch or middle-button code now gets the same steps.
- `renderer/src/stage/port.ts`: `ModelFrame`, `poseOfModel` / `modelOfPose`, the pose sums for a camera looking at
  one model (a ship, a station, a builder design) whose slide is on the screen, not on a plane. `about` is
  `design:<name>` until designs get stable address keys (lock-in review); distance is in the model's own metres.
  Refusals in words for another subject, a look at a point and a pose that looks away from the model.
- `renderer/src/builder-scene.ts`: `framing()` answers the builder's radius, fit distance and field for those sums.
- Ship plans and station plans: drag, wheel, slide, pinch and keys through `createStage({ camera })`; the free look
  is enabled only in the free view (as before); old handlers gone; `onport` offers the port.
- Ship builder: the same controller; a press under the slop picks or places a part (`onpress`), turning the model
  switches to the free view (`onturned`); hovering still lights parts; the wheel over a chosen part still stretches
  it (caught before the controller); `onport` offers the port.
- Black hole: the tilt and the field go through the controller (tilt is the orbit's pitch, zoom changes the field,
  the distance is fixed); the view handle's port is a `portHost`; poses use the hole's gravitational radius as the
  metre scale.
- The way down: looking around goes through the controller with the eye held and no wheel; it reports no pose yet
  and refuses a set in words ("the way down is placed by its depth on the line, not by a pose yet").

## Land (STG5b, carried in the CLK4 PR)
- The coordinator (7 Dec 23:02) asked for a walk mode keeping Land's drag direction; details agreed with "Build the way
  down from orbit" and "Build on-planet navigation by map".
- `bindCam` gains `walk { on, turnPerPx, onkeys }`: while on, a drag turns the held head the walker's way (the head
  follows the hand, `WALK_TURN_PER_PX` 0.004 rad a pixel; drag right looks right, drag down looks down) and the walk keys
  (`WALK_KEYS`: arrows, W A S D, Shift) are held by the controller (`control.held()`, `control.press(key, on)` for the
  on-screen pad); losing the keyboard lets them go.
- Surface.svelte's own pointer and key handlers are gone; its stage has a `camera` (`landCamera()`): enabled only while
  down and not watching, `wheel: false` because the wheel stays Land's own `hoverWheel` (the scout's height and the way
  back up, unchanged); Land's frame still steps the walker over its ground from the held keys. Drags never start on the
  pad, the chips or the map (`[data-surface-map]`).
- The port: Land's view handle has one (`portHost`). Poses report the eye in the world's frame (direction from the
  site frame, distance R plus the eye's height, at the scout's height while scouting), look as a direction, frame
  "turning". A pose is taken while down (position, head, and the scout's height where scouting may); refused in words
  while the lander flies, for another world, or outside the walkable ground.

## Not done, and why
- Ship plans, station plans and the builder sit inside other screens (ship at a world, station picture, the builder
  screen, the manifest) that are not view modules, so their ports are offered by `onport` and not yet on a view
  handle. The screen command door (DR3b) is the place to hang them.

## Checks
- `renderer/test/stage-port.test.ts`: a model pose round trip, with a slide. `renderer/test/stage-walk.test.ts`: the
  walk mode's drag direction, held keys, pad and blur. surface.e2e: a drag right of 100 px turns the walker about 23°
  right and never walks.
- Browser: black-hole, ships, ship-builder, stations and system3d e2e pass (stations re-run on a freshly built
  kernel; a first run refused the Traveller pack only because the local kernel wasm predated PR 1031).
- `ui:check` clean, `ui:test` 1,675 pass, the five audits pass against origin/main.
