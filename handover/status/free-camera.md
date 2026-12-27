# Status: free camera, framing and the one object menu (track FC)

Owner thread: "Design the free camera for Explore" (Fable, design only, opened 30 Nov 2026, resolved 4 Dec) for the note. Builder thread for FC1: "Build one-press framing and navigation" (opened 30 Nov 2026, retired). Builder thread for FC2 onward: "Build the free camera for Explore" (opened 4 Dec 2026), which edits this file from here on.
**Mock-up approved by Alex 4 Dec 2026 17:24 UTC** (design section 8; ruling `decisions/0020-rulings-during-the-build/2026-12-04-free-camera-zoom-lens-sky.md`): Zoom is the focal length and Lens is which light; the camera's Lens is the shared Lens control exactly; Sky beside the HUD in the shared view controls; a card's lens, HUD and sky can be changed with its camera, zoom and date fixed.
Design: `design/SSE4-free-camera-design.md`, **ACCEPTED by Alex 30 Nov 2026 01:51 UTC** ("do it the simple, correct scientific way - which I think is yes to your queries"). Ruling: `handover/decisions/0020-rulings-during-the-build/2026-11-30-free-camera.md`.
FC is a code only, never shown in the product.

What it is: one camera record for every view (where it stands, whether it rides with the ground, what it looks at,
roll, lens and picture shape), three moves of that one camera (Orbit, Look around, Fly), a lens separate from
distance, V3's framing ladder done better (visible steps, lens-aware, any set), camera actions on the existing object
menu, and the picker folded into a tidied place line. A camera, never piloting.

| Package | State |
|---|---|
| FC1 framing engine and navigation: one pure shot function and the ladder in System 3D, True and Wireframe; a press frames on Explore and Play; the picker frames; the tidied place line (design 4.9) with a one-level picker on every crumb and the Postcards picker; sliding keeps the camera | part 1 (engine, ladder, press rule, steps strip) in its PR; part 2 (the place line tidy, the picker frames, Postcards picker) built, its PR follows 830; sliding keeps the camera moves to FC2, since it needs the record's `look` |
| FC1b postcards are the bookmarks (design 4.10, Alex 30 Nov 01:56): one word on screen, folders, Show in navigation, Manage postcards on the wall, the Run desk's Bookmarks panel folded in; records and ids unchanged so nothing saved breaks | not started; needs FC1; with the lens thread (record) and the postcards and Run desk owners |
| FC2 record: `look` and `frame` on the camera, old ones read; sliding keeps the camera (the 52 match poses moved to "Build reference postcards to test renders", 1 Dec) | done (PR 987, 4 Dec); see below. The lens thread's LN4 row asks for aspect and an aim offset on the same record: `keep` and `look` carry them |
| FC3 Zoom control and Look around; ladder steps may choose the zoom (FC1 already); the Sky switch beside the HUD; Hold its size (in the mock-up's Zoom row) | done (PR 987, 4 Dec); see below |
| FC3b a card's Lens, HUD and Sky changed on the card, camera, zoom and date fixed; "Keep as a new postcard" (design 8.5) | done (PR 993, 5 Dec); see "FC3b, FC4 and FC5 part 1" |
| FC4 menu: Frame, Orbit, Look at from here, Look from, Enter; the empty-space camera menu | done (PR 993, 5 Dec); Fly from here added with FC6 |
| FC5 guides, typed camera numbers, Frame these, roll, Follow (Hold its size came with FC3) | part 1 done (PR 993): guides and typed camera numbers. Part 2 built, in this PR: Frame these, roll and Level the horizon, Follow; see "FC5 part 2 and FC6". The guide's shape on the record waits for LN4 |
| FC6 Fly, speed by nearness; the phone stick | built, in this PR: Fly with keys and the stick, speed by nearness; see "FC5 part 2 and FC6" |
| FC8 the three moves made easy to frame with (Alex, 10 Dec): Orbit over the poles, Look around about the local vertical, Fly as a space sim (steer, roll, right-drag pan, wheel moves, R F Q E), Fly's HUD, Stand over a typed place, a line saying what each move does | built, in its PR; log `packages/FC8.md` |
| FC7 the same record on the globe, ground, galaxy and ship plans; Look around and Back to the picture on a postcard; more picker rows; every "which one?" on the picker | not started; needs FC2, LN4 |

Mock-up of the zoom control, guides and menu (question 12): approved 4 Dec 2026 (https://claude.ai/artifact/3tZfxfYGrqKybNkdNmv9Nu; source in project files `sse4/mockups/free-camera/`).

Found on main at 255d0f7c (design sections 2 and 3):
- The bookmark's camera (`ui-contract/src/pose.ts`) can only look at the centre of the body it circles.
- The lens is fixed: 45 degrees in System 3D, True and Wireframe, 60 on the ground.
- Sliding in System 3D stops the camera being recorded.
- Double-click enters only bodies that have moons.
- F is already "Fill the screen": framing takes another key.
- Not checked: Sizes, Galaxies nearby, the cosmic web.

## FC1 part 1 (1 Dec 2026)
- `ui-contract/src/framing.ts`: `frameSteps` (the ladder in press order, steps that do not exist skipped, the star's
  close-up first), `nextFrameStep`, `shotFor` (fits a sphere through a pinhole lens, d = r / sin(atan(fill tan(half
  field))); too near for the camera: it stands at its nearest with a longer lens; too far: its furthest with a wider
  one; lenses 0.5 to 90 degrees), `pressFrames(desk)`. Tests `ui-contract/test/framing.test.ts`, with absolute checks.
- System 3D: a press frames and steps (Explore, Play); on Edit a press selects and a double-click frames. Its lens is
  now the shot's (45 degrees unless a step chose another); a bookmark's camera brings its lens back.
- The workspace carries `framing` (what the view says: the selection's steps and the one in view, null after the hand
  moves the camera) and `frameAsk` (frame this at this step, taken once). The strip is `chart-grammar/FrameSteps.svelte`,
  drawn on the place line after the picker, hidden on a phone until the tidy folds the line.
- With its parent shows the body from its parent's frame; the selection no longer pulls the frame back to the body's
  own when that was a framing step's choice.
- Browser test: `tests/ui/system3d.e2e.mjs` presses the strip and the body through Vault's ladder; the star is pressed
  twice (close-up, then whole system).
- Framing key: not chosen yet (F is Fill the screen); comes with part 2.

## FC1 part 2 (1 Dec 2026)
- The place line's trail runs below the system down to the selection (`ui-contract/src/trail.ts`: `trailDown`,
  `levelOf`, `insideOf`, tested). Each step is a name that frames it (the system's name frames the whole system) and a
  ▾ that lists only its own level (`chart-grammar/LevelPicker.svelte`); after the last a ▾ for what is inside it. The
  system's switcher is now the ▾ beside its name (still the "System on the chart" select, so its tests stand).
- The picker's chip says "Find…" in place of the count. A pick at a system selects and frames in the view in front
  (design 4.8); at a world's scale it goes to the world as before. Tests that picked to reach a world now press the
  rail's world door after (place, heat) or check the trail (picker).
- Postcards ▾ on the bar lists today's bookmarks; a pick opens one as the Bookmarks panel does (the snap or zoom by desk is
  FC1b).
- Keys: "." frames the selection and steps its ladder; "/" opens Find. Sibling keys not chosen yet.
- Phones: the trail folds to its last step and its ▾; the Postcards button is off the phone bar for now.
- Press budgets unchanged (walk passes). Hiding the far steps to make room broke "out to the cosmic web" in one press, so
  the bar keeps them; on a 1440 px screen the steps strip can clip at its end when a long trail shows.

## Local galaxy step (1 Dec 2026, Alex: "local galaxy - whole galaxy is a better approach")
- The place line's galaxy step now reads "Whole galaxy", and a "Local galaxy" step sits between it and the system
  (`ui-contract/src/place.ts`: `LOCAL_GALAXY_SCREEN`, `isLocalGalaxy`, `PlaceStep.local`; tested). It is not a new
  scale: it is the galaxy scale on its "Your systems" screen, which today holds the campaign's systems on one map and
  the home 10 pc cell's drawn stars ("Stars around home"). Links (`#chart/galaxy~systems`), Recent and the picker's
  levels above carry it. Up from a system is the Local galaxy; Esc from it is the whole galaxy; on the Play desk's
  stepper In from the whole galaxy is the Local galaxy.
- The Grand Zoom flies through the real stars since 26 Dec 2026 (`packages/GZ7-local-stars.md`). Still to come as a screen: the Local stars rung (GZ7: the home cell in 3D and True, the dive through the disc, stars moving over
  time, flybys, nearby supernovae) waits for the settled star field (CC6, `approach.ts` STARS_HELD). When it lands, this
  step draws it with no change to the line. Adding systems, planets and constructs where the mouse is stays out of
  scope until the UI is settled (Alex, 1 Dec).
- Not on the framing strip: the strip frames inside the view in front, and the Local galaxy is another view, so the
  breadcrumb carries it. Press budgets unchanged.

## FC1 merged (PR 830, 1 Dec 2026 15:28 UTC)

## FC1b part 1: stamps saved with the campaign (1 Dec 2026)
- A postcard's stamp now rides on its bookmark (`Bookmark.stamp`, a small data URI; `isStamp`, `withStamp`,
  `STAMP_MOST_CHARS` in `ui-contract/src/bookmark.ts`, tested), so it is saved in the campaign file and shows on any
  device the file opens on. The device's `sse-postcard-stamps` store stays as a quick cache only. Taking a postcard sets
  it at once; the wall saves a stamp it drew for a card that had none when the card is put down (changing the list
  while a card is open would redraw its front). A bad or oversized stamp is dropped on reading, never the card.
- An envelope carries the stamp on itself, never inside its bookmark, so a link stays light (Alex 13:45: card metadata
  never grows into a save).
- The globe's kept photographs (`renderer/media.ts`, IndexedDB) are not moved: the one lens design retires them in LN4,
  where "Take a postcard" is the only picture action and the card redraws from its numbers.
- Next, part 2: "Bookmark" off the screen (postcards), folders with Show in navigation, Manage postcards; Send offers a
  link only when the world rebuilds without hand-authored events, else the save file.

## FC2 and FC3 (4 Dec 2026)
- The camera record (`ui-contract/src/pose.ts`) gains `look` (`{ at: address }` or `{ dir }`, a unit direction from the
  eye in the frame of `about`; left out, the centre of `about`) and `frame` (`still` or `turning`; left out, the view's
  own way). `checkPose` refuses a half-made look; `poseFrom` makes up square to the look's line of sight; `lookDir`
  gives the direction where the record alone says it. Tests `ui-contract/test/free-camera.test.ts` (absolute checks).
- `ui-contract/src/free-camera.ts`: the Zoom's sums (mm against a 24 mm frame height, 14 to 2000 mm, stops Wide 24,
  Normal 50, Portrait 100, Long 250, Telescope 1000; "50 mm, 27° across"), Hold its size, and the solver between one
  record and System 3D's orbit-and-slide camera (`orbitOfEye`: the slide is where the line of sight meets the frame's
  plane; null when it never does, and then Look around holds the record exactly).
- System 3D (True, 3D): sliding no longer drops the camera; a slid or looking-around camera is kept with `look` and
  `frame: "still"`, and a kept one is taken back exactly (as a slide, or held in Look around where no slide fits). The
  close-up's tip toward the horizon is not stored; the view works it out again from the eye, as before.
- The camera's tools on the view (GM seats only, `cameraTools`; a player's seat has none): Orbit or Look around
  (the eye held, the head turned by drag or arrows, the wheel and + and − change the zoom), and the Zoom chip ("50 mm
  ▾") opening the stops, a slider, the words both ways and Hold its size. Marks for tests: `data-camera-move`,
  `data-zoom-mm`, `data-fov`, `data-zoom-stop`, `data-zoom-words`.
- Sky (Alex, 4 Dec): `ViewChoice.sky` (on unless off), `ViewControlsSpec.sky`, offered beside the HUD in the shared
  view controls' Show fold where the view can leave the sky out (System chart in True, the Body screen's globe), quiet
  elsewhere. Off: System 3D draws no stars, band or galaxies and its notes say so; the Body screen's black space has no
  stars; a postcard front (system or globe) taken with Sky off draws none. The chip says "Sky off" when it is.
- The Lens is untouched: the camera's Lens is the shared `LensSwitch` in the same fold (Composite picker included).
- Not changed: press budgets, the framing ladder, the + and − buttons ("Zoom in" still moves closer while orbiting).
- Next: FC3b (a card's Lens, HUD and Sky), FC4 (menus), FC5 (guides, numbers, Frame these). The card front still draws
  with the HUD off whatever the card says; FC3b decides that with the card's own controls.

## FC3b, FC4 and FC5 part 1 (4 Dec 2026)

Lens alignment (Alex, 5 Dec: "Did you unify the spectrum/hud selection between the camera and the wider UI. Kinda need to be aligned"). Checked in the code: System 3D, the window, the sky beyond, the Body globe, postcards (re-look) and the camera all read and write the one view choice through the shared `ViewControls` (Lens, HUD, Sky). Two places had their own light switch, both for a star: the Body screen's star disc (Visible / X-ray) and the body card's star picture tabs. Both now follow the one Lens: `ViewModule.controlsFor` gives the Body screen `STAR_CONTROLS` (X-ray offered) for a star, and the card's disc is drawn in the Lens's light. "Hide the disc" (a visible-light corona view) stays on the star's facts. Not a light choice and left alone: the audience lens (`allLenses`, which facts a table sees) and the explanation lenses (`Lenses.svelte`). Closed 5 Dec (FC5 part 2 PR): a card of a star re-looks with the star's controls (`bodyControlsFor` of the scene's kind for the card's selection). A star's card front is still not drawn ("A star's still comes with the renderer's next step", still.ts).
- FC3b, a card is a record redrawn (design 8.5): the card's front has "Lens, HUD, Sky", which opens the shared view
  controls' Show switches (`ViewControls only="show"`: HUD, Sky, Field, the one Lens control with Composite's picker,
  Exposure, Stops, Relief) over the card's own view; style, side and scale stay as taken, and so do the camera, zoom
  and date. The front draws again; "Back to the card" returns; "Keep as a new postcard" adds a new card beside the
  first (named with what changed) and opens it. A look under another lens is never kept as the card's stamp.
- The card front now honours its HUD (orbit lines in the picture and the names laid onto the still where the view
  wrote them); before, every system front was drawn with the HUD off. A card taken with the HUD off (True's default)
  draws as before.
- FC4: the one object menu leads with the camera's group on every desk: Frame (as a press, key "."), Orbit, Look at
  from here (the head only), Look from (the eye just off it, looking at what was in view), Enter (worlds: the
  Cutaway). From a flat chart or another screen the system's 3D view opens first, then the move (suggest, never
  refuse). A body drawn in another frame is framed with its parent first. `FrameAsk.move` carries the move.
- The camera's own menu on empty space (GM seats): Look here, Look around from here or Orbit again, Take a postcard
  (a postcard of this view, its camera, zoom, lens and date, opened on the wall), Hold its size, Reset the camera.
- FC5 part 1, in the Zoom's panel: the camera numbers (distance from the subject's centre, typed in any length the
  units engine reads, such as "29,000 km" or "0.5 AU"; the field's height at the subject; how much of the height it
  fills; `cameraNumbers` in `free-camera.ts`), and guides drawn over the picture (Screen, Square, 3:2, 16:9, Upright
  4:5; thirds; centre cross). The guide's shape is not on the record yet: the pose says `fov_deg` spans the kept box,
  so keeping a shape needs the box's pixel shape too; that waits for LN4, which owns the card's frame.
- Tests: `free-camera.e2e.mjs` grows to cover the numbers, guides, both menus and a card seen again and kept as a new
  postcard; `actions.test.ts` and `object-menu.e2e.mjs` follow the camera group leading the menu.

## FC5 part 2 and FC6 (5 Dec 2026)

Alex, 4 Dec 17:39: "push on with stuff we have designed and need to do"; the coordinator asked for FC5 part 2, FC6
and the star postcard gap next.
- Roll (design 4.4): `Camera.roll` in renderer `frames.ts`, one `basis(eye, look, roll)` for the canvas and GPU paths
  alike (the GPU takes forward and up from it), so every picture turns the same. Positive turns the picture
  clockwise. In the Zoom's panel: a Roll slider, its words ("30° clockwise", "Level") and Level the horizon, also in
  the camera menu. Level near a world (within six of its drawn radii) brings its local vertical to the top so its
  horizon lies level; out among the worlds it is no roll. Kept on the record as `up` (`upOfRoll`, read back with
  `rollFor`, `free-camera.ts`); a level camera keeps the pole up as before, so old records read the same.
- Frame these (design 4.4): the camera menu's "Frame these…" lists what is drawn here, the centre and the selection
  ticked; "Frame them" fits two or more by THE shot function given a set (`setSphere`, Ritter's bounding sphere of the
  drawn spheres, and `shotForSet` in `framing.ts`, held at nine tenths as a family is). A real multi-selection on the
  chart is not built; the tick list stands in for it.
- Follow (design 4.4): "Follow X" in the camera menu for a world drawn here other than the centre; the camera slides
  (or, looking around and flying, turns its head) to keep it as the clock moves it. A chip says "Following X ✕". A
  slide, a framing, a typed distance, Reset or leaving the frame stops it. Not kept on the record (a behaviour).
- Fly (FC6, design 4.2): a third move beside Orbit and Look around, and "Fly from here" in the camera menu. It is Look
  around with the eye free: with the picture holding the keyboard, W A S D move, E and Q rise and sink, Shift goes four
  times as fast, the arrows and a drag steer. The keys are kept from the shell's own one-letter keys (E, R, D, F) while
  flying. The stick at the picture's lower left does the same by drag, for phones and anyone without keys. Speed is
  0.8 of the clearance from the nearest thing drawn each second (`flySpeed`), so one control works close in and between
  the worlds; the eye never goes inside a drawn world (2% clear of it). A flown camera is kept like a looking-around
  one (eye and look direction). Leaving a system is still the place line.
- Tests: `frames.test.ts` (roll keeps the basis square and turns the picture clockwise), `framing.test.ts` (the set's
  sphere holds every member; exact for two; the shot function frames it), `free-camera.test.ts` (up and roll round
  trip, level over the ground, words, fly speed), `free-camera.e2e.mjs` (roll and level, Frame these, Follow, Fly by
  keys and stick, E not changing desk). Screens: `sse4/handover-screens/FC5-screens/`.
- Not done: a multi-selection on the chart itself; the phone stick's look on a real phone (eyeball); the guide shape on
  the record (LN4); Back to the picture on a postcard (FC7).
