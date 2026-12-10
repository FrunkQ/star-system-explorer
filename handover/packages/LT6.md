# LT6: the camera (auto-exposure, compensation, Manual shutter)

Thread "Build lamps for caves and thick air" (Opus, 9 Dec 2026). Status `handover/status/lights.md`.

## Alex's words (9 Dec 2026)

"zooming into the moon look VERY very oversaturated..." / "An auto-exposure - and exposure slider over a wider range
than the +/- stops?" / "it will work properly with the long exposure times? (maybe a slider there too to really bring
out the background)" / "even better if you make them LOOK like camera controls" / "we have zoom, exposure and iris
effectively modelled... that IS a camera" / "auto covers up a lot of sins and we can always show things in their best
light literally... so that needs to be built in. A user CAN mess with things afterwards for manual shots" / "we see
the sliders adjust to show the best view".

## The fault, and its cause

Land on the Moon at noon drew the ground pure white and the sky cream. The ground view's eye (GU1,
`ground-air.ts` `adaptedExposureView`) took the log-average of 24 looks; a black airless sky counted as 1e-7 of
daylight, so with half the frame sky the picture opened about a thousandfold (exposure 5,439 against a day's 6). The
cream sky was the sun's glare (the shared finish) spread at that exposure. The trailer's Moon cave mouth was the same
fault. Mars at night with "My lamp" drew everything outside a dim pool black because the ground had no night light at
all, and the eye was then set on the pool alone (`0.18 / lampSeen`).

## What landed

- **The camera's meter** (`renderer/src/camera.ts`): centre-weighted linear light (a reflected-light meter, ISO 2720),
  each lamp's pool as one look by its share of the frame (`lights.ts` `lampPoolLooks`), opening at most a camera's
  26 stops (AUTO_RANGE), a dim scene drawn at most two stops under grey (AUTO_DIM_FLOOR). Used by the ground view.
- **Night light on the ground** (`night-sky.ts` `nightSkyOnGround`, `gpu-surface.ts` `skyLightOn`): the drawn stars
  plus a floor of 3e-4 lux for the faint stars and the galaxy (fudge row LT-starlight-on-ground).
- **One camera model** (`ui-contract/src/camera.ts`): Auto (default) or Manual; compensation in thirds, ±6 EV; shutter
  1/8000 s to 1 h at f/8, ISO 100 (iris and sensitivity held: nothing models depth of field or noise). In the view
  choice (`camera`, `ev`, `shutter_s`), so a postcard keeps it. Each True view says its meter's shutter
  (`Workspace.metered`): the ground from its own meter, the Body globe and System True from an incident reading in the
  star's light at the world.
- **Camera controls** (`chart-grammar/src/CameraControls.svelte`) in True's Show fold, in place of Stops: Auto/Manual,
  a shutter dial that moves with the meter in Auto (moving it takes the camera to Manual), compensation, and the plate
  (f/8 · ISO 100, focal length where known, the meter's difference in Manual).
- **The Body globe follows the view's Exposure (Long or Eye) for its aurora**; before, it always took the recipe's
  Long, whatever the control said. A Manual long shutter brightens the aurora and the faint background honestly.

## Not yet

- Whether Eye becomes True's default exposure (Long is Alex's 24 Nov default) is with Alex.
- The side Globe (BodyPicture) still takes the recipe's exposure; the frame's own luminance read back from the GPU
  would make one meter for every view.
