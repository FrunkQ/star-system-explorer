# One camera bar and shutter on every view (track CB)

Status: **ACCEPTED by Alex, 11 Dec 2026 01:20 UTC** ("we have it in place and it can be passed to a build agent who can
check it in"). Mock-up: the design canvas https://claude.ai/artifact/BHVpKjfUJ3h63QgrCWYAj7 (boards Desk A, Desk B,
Phone, Sensor panel and "What replaces today's panel"), made by the thread "Mock up camera-style controls with shutter",
10 to 11 Dec 2026. Built from CB1 (`handover/packages/CB1.md`); status `handover/status/camera-bar.md`; ruling
`decisions/0020-rulings-during-the-build/2026-12-11-camera-bar.md`.

## 1. What Alex asked, in his words

- 10 Dec 16:19: a small shutter symbol beside the camera controls to "take a pic" of the current view; controls that
  look like a camera's, like a phone's camera settings "BUT with silly stops they dont have". 16:20: "so what replaces
  this" (the framing panel).
- 10 Dec 18:58: controls are never captured in the picture; shrinking the bar to little more than the shutter "is what
  AUTO should be close to offer by default"; "HUD" means the elements the GM selected, so a HUD pop-open box picks which
  go on the postcard; "we ONLY have postcards - its what our screenshots are".
- 11 Dec 00:47: "There's no such thing as a bookmark of a location. There's no such thing as a picture of a location.
  Everything is just a postcard." 00:58: "camera controls should be everywhere as they are the means to bookmark".
- 11 Dec 00:56 (the ground at dusk, stars over-bright): "we are always longexposure... we need to say so - this screen
  needs standard controls - improved and inherit the camera stuff for hud, etc. Will all this work in wireframe and
  chart.. maps views?"
- 11 Dec 01:09: composite sensors too; "make it more visual - show a spectrum extending full size showing which
  wavelengths are shown and how they look on the image. again a simple selector opening a more complex panel"; "In play
  view all these controls can be filtered of player views. in player views that don't have sensors to show it then they
  will be hidden." 01:15: one HUD item is the magnetic field.
- 11 Dec 01:18: a chart is "the map or star chart or appropriate chart of the level centred appropriately... ALSO
  postcard targets, as they act as bookmarks and can be used to open particular reports. So the controls will
  disappear to a shutter". 01:19: "this same system is used from galactic filament to ground rocks on true wireframe
  and chart."
- 11 Dec 01:21: the composites are the built-in composite views, and more can be made. 01:22: the Workshop's maker
  for them "will need a rewrite minimum". 01:23: "we run the same controls top to bottom. keep the on screen ui
  consistent and subtle - we will shrink later but this is fine for testing".

## 2. The design

1. **One bar, every view.** The same camera bar and round shutter sit at the foot of every view, at every level from
   the cosmic web to the ground, in True, Wireframe, 3D and Chart. No level or view has camera controls of its own.
2. **The shutter keeps a postcard**, the only way to keep a view, and the view stays in front ("Postcard kept", with
   what it took). The wall is where postcards are seen; the other takers (the 3D view's camera menu, the ship builder)
   still open it on the new card. Dials, guides and buttons are never on the picture.
3. **What the bar holds follows the style.**
   - True is a camera: Human eye, Auto, Manual; click-stop dials for the shutter, compensation (in Manual it reads what
     the meter says) and the lens in mm with the named stops (Wide, Normal, Portrait, Long, Telescope); the plate
     (f-number, ISO, mm); the sensor.
   - Beside them, openly an enhancement (CE1, 1 Jan 2027): a contrast dial, Natural until turned, and a Filter box of
     looks for the finished picture, shut until pressed. The bar, the legend and the postcard say when either is on.
   - Wireframe and 3D are drawings: "a drawing, so there is no exposure to set"; the lens, the HUD list and the shutter.
   - A Chart is the level's chart centred on its subject: the shutter, and the HUD list where the chart has overlays to
     switch (see 4.3); a postcard of a chart is the way back to it and its reports.
4. **Auto opens small**: the mode, one line of what the shutter would take, HUD, More, and the shutter. More and Less
   change it; Human eye and Manual open with every dial.
5. **Stops a phone cannot give are amber**: shutter times past 30 s, lenses past 240 mm.
6. **Iris and ISO are readouts**, not dials: f/8 and ISO 100, rising past 30 s and closing under 1/8000 s as LT2's
   honest numbers say.
7. **Brighter than an eye.** When the picture is a stop or more brighter than an adapted human eye would see it, an
   amber note says "Long exposure · N stops brighter than your eye", with "See as the eye". This is LT2's iris mark,
   moved onto the bar and widened to Manual (one function, `stopsOverEye`).
8. **The sensor is on the bar (Desk A).** A stepper along the spectrum, short waves to long: X-ray, Ultraviolet,
   Visible, Near infrared, Thermal infrared, Radio. Its name opens the sensor panel. Human eye holds it at Visible.
   This replaces the Lens in True's Show fold (one-lens design 3.0, 1 Dec) and settles the Eye and Camera naming
   clash: the eye's own colours read "Visible" on the bar; the colour camera, the narrowband palettes and the blends
   are in the panel.
9. **The sensor panel**: the whole spectrum as one strip with the light the sensor takes laid on it in the colour it
   becomes; visible light up close; "On the picture", what each colour means; one band (press again for the next in
   that band); the blends, which are the built-in composite views; your own mix. Relief sits under it (a lens setting).
10. **The HUD list** ("On the postcard"): HUD on or off, the view's own elements ticked one by one (Names, Orbit lines,
    then the flight HUD's), the magnetic field (a field, not light) and the sky behind.
11. **Play.** Every part can be left off a player's screen, and a seat with no sensors never sees the sensor. Only the
    hook is built (`partsFor(kind, seat)`); which crew role sees what waits on the held player roles design.
12. **Framing fold.** The mock-up moves the framing panel (distance, field, guides, roll, Hold its size) into a Framing
    fold on the bar, and Orbit, Look around and Fly stay beside it. CB1 builds the lens dial (it turns the 3D view's
    zoom); the rest of the fold moves in CB2.

## 2b. The Sensors maker (CB3)

Alex, 11 Dec 2026 (01:21 to 01:23 UTC): "The composites idea works well... they are the built-in composite views, but
additional ones could be created"; the Workshop's editor "is built but likley well behind in ur camera framing and
lense thinking - pulling it all together - so it will need a rewrite minimum"; "we run the same controls top to bottom.
keep tyhe on screen ui consistent and subtle - we will shrink later but this is fine for testing".

1. **A blend is a lens.** No new record: a blend is a `ViewLens` of the one list in composite mode, its layers a whole
   band, a band of the master sheet, an emission line or a wavelength range, each in its own colour (or Visible's
   natural colours), scaled to its own brightest. `checkViewLens` judges it; `blendProblems` adds a blend's own rules
   (a `blend-` id, never a built-in's, two to six layers, no field: the magnetic field is the Field switch).
2. **The sensor panel lists the blends** under the Lens switch: the five built-in composite views (Hubble palette,
   Bicolour, Observatory, Hot and cold, Radio over visible), then a pack's, then the viewer's own (marked "yours").
   "Make a new blend" opens the Workshop's Sensors screen on a copy of the sensor in use; "Edit" on a blend of your own.
   Both are the command `blend` through the one door.
3. **The Workshop's Sensors screen** (rail entry "Sensors", never a tab): your blends, "Make a new blend from" any
   sensor, the built-in ones, and the maker. The maker's spectrum strip is the sensor panel's own drawing
   (`SpectrumStrip`), redrawn as the draft changes, so the panel and the maker look the same top to bottom. What stops
   a draft being kept is said in words; how it will be drawn is said beside it (3D and True lay one picture per band
   of light; a phone lays two), never as a refusal.
4. **Kept for the campaign** (`writeMade("blends")`, made.ts): saved in the campaign file, back on reopening, on the
   lens list at start. They leave as a pack (`sse.pack/2`, `provides.other.blends`) and come back exactly; a pack in
   the stack that provides blends adds them beside the built-ins. Orac can draft one (`blendTarget`).
5. **A postcard carries the blend whole.** `ViewChoice.blend` holds the record when the lens in use is someone's own,
   so a card (or the device's kept lens) reopens in it on any device, even where that blend is not on the list or was
   deleted. A built-in or pack lens is carried by its id. No V4 backward compatibility (Alex, 2 Dec): the tick list's
   `ViewChoice.composite` and its "mine" lens are gone, not read.
6. **Players** (LN ruling 8): a seat's sensors already filter the lenses it can draw (`lensOk`); a blend with a band
   the seat lacks is drawn without it, and players' screens show no maker.

## 3. Points built to the mock-up's recommendation, not yet said by Alex in so many words

- Desk A (sensor on the bar) over Desk B (Lens a separate control).
- Iris and ISO as readouts; amber marking for stops beyond a phone.
- Wireframe keeps lens, Framing and the HUD list, dropping only exposure and sensor.
- A chart keeps the HUD list beside the shutter where it has overlays, because the magnetic field is a switch on every
  view (1 Dec ruling) and a chart's postcard keeps what was drawn over it.

## 4. Packages

| Package | What |
|---|---|
| CB1 | The bar, shutter, dials, plate, the long-exposure note, sensor stepper and panel, HUD list (Names and Orbit lines on the system's 3D, True and Wireframe), the lens dial on the system view, the seat hook; the Show fold retired |
| CB2 | The Framing fold on the bar (distance, field, guides, roll, Hold its size), Orbit, Look around and Fly beside it; the globe and ground views' zoom on the lens dial |
| CB3 | The Workshop's Sensors maker rewritten on the one lens record: named composites kept in packs, listed in the panel beside the built-ins, "Make a new blend" from the panel; replaces the Composite tick list (section 2b) |
| CB4 | Players' screens choose their camera parts (the hook wired to seats), after the player roles design |
