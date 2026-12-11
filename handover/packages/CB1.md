# CB1: one camera bar and shutter on every view (11 Dec 2026)

Thread "Build the camera bar on every view". Design `handover/design/SSE4-camera-bar-design.md` (Alex's words and the
points built to recommendation are in its sections 1 and 3), status `handover/status/camera-bar.md`, ruling row
`decisions/0020-rulings-during-the-build/2026-12-11-camera-bar.md`. Built on PR 1149's branch for its iris mark and
`settingsFor`; the long-exposure note replaces that mark rather than sitting beside it.

## What changed
- `ui-contract/src/camera-bar.ts`: the bar's pure sums. Which parts a view's bar offers (`barKind`, `partsFor`: chart =
  shutter and HUD list; drawing = shutter, lens, HUD, framing; camera = all; a seat's `parts` filter and `sensors: 0`
  hook for players' views), Auto opens small (`barOpens`), stops over the eye and the long-exposure words
  (`stopsOverEye`, `longNote`, shown from one stop), the click-dial stops (shutter, lens mm with named stops, amber past
  30 s and 240 mm), the sensor stepper (`SENSOR_STEPS` by wavelength, X-ray to Radio; eye shows as "Visible") and the
  spectrum sums for the panel (`lensSpans`, `spectrumAt`, `visibleAt`, `SPECTRUM_REGIONS`).
- chart-grammar: `CameraBar` (mode switch, plate, sensor stepper, dials, HUD box, More/Less, shutter, long note with
  "See as the eye", "Postcard kept" flash), `ClickDial` (tape dial, slider role, arrows and wheel turn one stop),
  `SensorPanel` (whole spectrum, visible close-up, "On the picture" legend, then the one `LensSwitch`), `HudFields`
  (HUD switch, element ticks, Field as "Magnetic field", Sky). `CameraControls.svelte` is deleted.
- `ViewControls`: the Show fold, chip and iris mark are gone. `only="show"` (postcard re-look) is the bar without its
  shutter; elsewhere `bar="inline"`; Stage passes `bar="none"` and draws the bar over the picture's foot, above the
  view's own foot row (back crumb, About this picture, Orbit / Look around / Fly).
- Shutter = command `take_postcard` with `then: "stay"`: keeps the card, fixes its date, stays on the view. Other takers
  still open the wall. Lens dial = new command `zoom` (mm) through the door; System 3D publishes `ws.zoom` and takes
  `ws.zoomAsk` once.
- HUD elements `PICTURE_HUD_ELEMENTS` (Names, Orbit lines) join the flight elements on the system chart; System 3D
  draws names and orbit rings only when ticked.
- System 3D frames the worlds above the bar as it does beside the card: SystemChart's measured cover gains the bar's
  foot inset (`clearCentre` and framing fit the rest), measured again when the bar grows or shrinks. CI's globe check
  (Neptune pressable with a card open) caught a world under the bar.
- Human eye mode forces the eye lens in `viewOptions` (the sensor is held at Visible).
- Layout: the full bar is two rows (mode, plate and sensor; then the shutter dial five stops wide, compensation and lens
  three wide) with HUD and Less stacked beside the shutter, so it fits between the tools and the card at 1440 px. A box
  asked to open up opens down when there is too little room above (a phone puts the Stage's bar at the top); down
  stays down (a bar in a card or panel scrolls with it).

## Checks
- `camera-bar.test.ts` (8): seen red with the eye-forces-lens fix removed and with the beyond-a-phone mark broken.
- e2e moved from the Show fold to the bar: composite, flight, black-hole, free-camera, light, system3d, postcards, walk
  (walk's press budget unchanged at 2). `tests/ui/nav.mjs` gains `cameraBox()`; `view()` opens the bar's box when a
  switch is not on the view controls and closes it again after the press, as a person would.
- system3d: pins under the camera bar are skipped (nobody can press them); the absolute floor `clicked >= 3` stays.
  cluster: the galaxy pressed for its card is the last one clear of the bar. black-hole: the bar is hidden with the other overlays when the canvas is sampled for brightness.
- `view-controls.e2e.mjs` gains the CB1 checks (chart bar is shutter only, True opens small, More shows dials and
  sensor, sensor panel, Escape returns focus, HUD box, shutter keeps a postcard and stays). That file is not in CI and
  is stale on main further down (it expects Galaxies nearby to have no 3D; it has 3D now).

## Left, and where
- The Framing fold (distance, field, guides, roll, Hold its size) is still in System 3D's own Zoom panel: CB2.
- Only System 3D draws the Names and Orbit lines elements; other views' HUD lists show their own overlays.
- Body's `data-take-photo` badge and the camera menu's postcard item still exist beside the shutter.
- The code record is still `Bookmark` (rename owed by PC9's log).
- Workshop composites maker: there is no light-composite editor today (the Composite tick list makes one unnamed mix
  per view; LensPanel makes See-as lenses). CB3 rewrites it on the one lens record: named blends in packs, listed in the
  sensor panel with "Make a new blend".
- Shots are headless only (`sse4/handover-screens/CB1-screens/`); PC shots on the RTX 4070 still owed.
