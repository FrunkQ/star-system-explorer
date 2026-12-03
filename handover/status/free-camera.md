# Status: free camera, framing and the one object menu (track FC)

Owner thread: "Design the free camera for Explore" (Fable, design only, opened 30 Nov 2026) for the note. Builder thread for FC1: "Build one-press framing and navigation" (opened 30 Nov 2026), which edits this file from here on.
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
| FC2 record: `look` and `frame` on the camera, old ones read; the 52 match poses as real numbers | not started; agree with the lens thread, which owns the postcard's view record |
| FC3 lens control and Look around; ladder steps may choose the lens | not started; needs FC1, FC2 and the mock-up |
| FC4 menu: Frame, Orbit, Look at from here, Look from, Enter; the empty-space camera menu | not started; needs FC1 and the mock-up |
| FC5 guides, typed camera numbers, Frame these, Hold its size, roll, Follow | not started; needs FC3 |
| FC6 Fly, speed by nearness; the phone stick | not started; needs FC3 |
| FC7 the same record on the globe, ground, galaxy and ship plans; Look around and Back to the picture on a postcard; more picker rows; every "which one?" on the picker | not started; needs FC2, LN4 |

Mock-up of the lens control, guides and menu (question 12): by the design thread, before FC3 to FC5.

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
- Held: the real Local stars rung (GZ7: the home cell in 3D and True, the dive through the disc, stars moving over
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
