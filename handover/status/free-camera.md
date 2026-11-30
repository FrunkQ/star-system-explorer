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
| FC1 framing engine and navigation: one pure shot function and the ladder in System 3D, True and Wireframe; a press frames on Explore and Play; the picker frames; the tidied place line (design 4.9) with a one-level picker on every crumb and the Postcards picker; sliding keeps the camera | with the builder thread |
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
