# FC2 and FC3: the camera record, the Zoom, Look around and the Sky switch (4 Dec 2026)

Track FC (`handover/status/free-camera.md`); design `handover/design/SSE4-free-camera-design.md` sections 4.1 to 4.3
and 8 (Alex's mock-up approval of 4 Dec 2026). Builder thread "Build the free camera for Explore".

## What was built
- `ui-contract/src/pose.ts`: `look` (`{ at }` or `{ dir }`) and `frame` (`still`, `turning`) on the camera; `lookDir`.
- `ui-contract/src/free-camera.ts`: the Zoom's sums and stops, Hold its size, the solver between a record and an
  orbit-and-slide camera (`orbitOfEye`, `eyeOfOrbit`, `headOf`, `lookOfHead`).
- System 3D: a slid or looking-around camera is kept and brought back; the camera's tools (Orbit, Look around, the
  Zoom chip with stops, slider, words and Hold its size) for GM seats; on a phone the moves fold into the Zoom's panel.
- Sky beside the HUD in the shared view controls (`ViewChoice.sky`, `ViewControlsSpec.sky`): System 3D True, the Body
  screen's globe, and postcard fronts (system and globe) honour it.

## Evidence
- `node --test packages/ui-contract/test/free-camera.test.ts`: 9 tests, absolute checks (50 mm is 26.99 degrees; an
  eye 10 up over (5, 0) looking down at 45 degrees meets the plane at (-5, 0); Hold its size from 50 to 250 mm is five
  times the distance). Without `free-camera.ts` and the pose fields the file does not load: red.
- `node tests/ui/free-camera.e2e.mjs` (new, in CI): the Zoom's 250 mm stop is 5.496 degrees and leaves the distance;
  Hold its size moves the camera five times further; Look around holds the distance while a drag turns the picture and
  the wheel zooms; a Shift-drag slide is kept on a bookmark and comes back with Vault within 1.5 px; Sky off in True
  says so on the chip and in the notes, and is not offered in 3D. On main the tools do not exist: red.
- Passed locally (Chromium): system3d (with the phone check that every pin takes its own tap), bookmarks, postcards,
  lenses, body-pictures, walk (press budgets unchanged), `npm run ui:test` (1546), `npm run ui:check`.
- `tests/ui/view-controls.e2e.mjs` fails on main and here the same way (it expects the Lens on the flat chart, which LN1
  part 3 took away); it is not in CI. Left alone.
- Screenshots: project files `sse4/handover-screens/FC2-screens/` (Zoom at 250 mm, Look around, the slid camera
  back, Sky off). Headless Chromium on WebGL2; nothing judged on a real GPU.

## Integration points
- Lens thread (LN4): its row asks the camera record for the frame's shape and an aim offset; `keep` and `look` carry
  them. The camera's Lens is the shared `LensSwitch`, untouched.
- Postcards: a card front draws with the card's Sky; it still draws with the HUD off whatever the card says (FC3b).

## Part two (FC3b, FC4, FC5 part 1), 4 Dec 2026
- A card's Lens, HUD and Sky changed on the card with "Keep as a new postcard"; card fronts honour their HUD.
- Camera group first on the object menu (Frame, Orbit, Look at from here, Look from, Enter) and the empty-space camera
  menu (Look here, Take a postcard, Hold its size, Reset).
- Camera numbers with the distance typed in, and guides over the picture.
- Evidence: `free-camera.e2e.mjs` (all of the above, Chromium), `free-camera.test.ts` (10, with an absolute check of
  the numbers: a 6,371 km world from ten radii at 50 mm fills 0.4188 of the height over a 30,580.8 km field),
  `actions.test.ts`, `object-menu.e2e.mjs`. Screenshots in `sse4/handover-screens/FC2-screens/` (fc3b, fc4, fc5).
