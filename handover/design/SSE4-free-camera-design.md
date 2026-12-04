# SSE4 free camera and the one object menu (track FC)

**Words (Alex, 4 Dec 2026; section 8): Zoom is the focal length, Lens is which light.** Where this note was first
written, "lens" meant the focal length; it now says Zoom for that, and Lens only for the one lens system's control.

Status: **ACCEPTED by Alex, 30 Nov 2026 01:51 UTC** ("do it the simple, correct scientific way - which I think is yes to your queries"; read by the coordinator as yes to questions 2, 3 and 5 to 12, with 4, 13, 14 and 15 from his 01:50 words on the breadcrumb and doing framing and navigation together). Proposed the same night. Design only, no code. Written by the thread "Design the free camera for Explore" (Fable). Read against main at 255d0f7c. Status: `handover/status/free-camera.md`. FC1 is built by the thread "Build one-press framing and navigation".

Asked for by Alex, 30 Nov 01:36 to 01:39 UTC: "In explore mode it should be possible to have extreme control of the camera and be able to go anywhere, shoot anything. And have framing and zooming tools. Single ability to click on objects (right click?) and have options to frame them centrally, orbit/land/enter them (planets, ships), able to decide where and" (cut off there). And on postcards: "prob a new postcard metadata, distance and framing"; "with lens and time it should be 100% replicable?"

## 1. The short answers

- **Is a view 100% replicable from lens and time?** The geometry is, yes. Where the camera stands, what it looks at, the lens, the roll, the picture's shape and the date fix where every body sits in the frame, because the kernel is deterministic. What is not guaranteed is that it matches the real photograph: the clouds of 7 Dec 1972 are not ours, and the look is only as good as the physics. So: the same picture every time on every device, and a match to the real one as close as the model is.
- **The record is nearly there, with one real gap.** A bookmark already carries a camera (`pose`, PC1). But that camera can only look at the centre of the body it circles. It cannot say "110 km over the Moon, looking at Earth". The 52 photo-match poses in `sse4/match/` describe their cameras in words for exactly this reason.
- **The object menu already exists** (NV1: right click, or press and hold on a phone, one list, greyed with reasons). It has no camera actions in it. This note adds them to that list. No second menu.

## 2. What the camera can do today

| View | Camera today | Limit |
|---|---|---|
| System chart (2D) | Flat. Zoom and slide. Double-click opens a planet's moons. | Not a camera, and need not be. |
| System 3D, True, Wireframe (one view, `System3D`) | Circles the body at the centre: turn, tilt, distance, slide. True comes down to a grazing orbit and tips to the horizon by itself. | Lens fixed at 45°. Always looks at the centre. No roll. Sliding switches the close-up off and the camera stops being recorded. Double-click only enters bodies that have moons. |
| Globe | Turn and tip. The world is always drawn whole. | No distance, no zoom. |
| Ground (Land) | Walk, turn, look up and down, drone. | Lens fixed at 60°. |
| Sky window and telescope | Aims at a target, nudges, zoom in doublings to 64x. | The only view with a real zoom, and it is its own. |
| Galaxy 3D, ship plans | Turn and zoom, each its own code. | |

Not checked in this pass: Sizes, Galaxies nearby, the cosmic web.

So there are six cameras, each with its own limits, and one record that fits only the first.

## 3. Where a user is stuck

1. **No zoom.** With a fixed 45° field the only way to make a world bigger is to move closer, which changes the perspective. That is why the photo shoot got moons too close or planets tiny: Saturn from 6 million km needs a long focal length, not a nearer camera.
2. **One subject, dead centre.** No foreground and background (Earthrise, Earth and Moon together, the Galilean family), and nothing off-centre.
3. **Cannot stand still and look around.** The camera always swings round its subject.
4. **Cannot stand just anywhere.** The camera belongs to the centred body; a spacecraft's vantage has no home.
5. **No roll, no picture shape.** A square Hasselblad frame or a tilted horizon cannot be set.
6. **Nothing says what the numbers are.** Distance, zoom and phase are not shown and cannot be typed.
7. **The menu cannot aim the camera.** It offers Open, Describe, Copy a link, Open in the Atlas, Show the players, Copy, Land on.

## 4. The proposal

### 4.1 One camera record

The camera is five facts, the same in every view:

| Fact | In the record | Today |
|---|---|---|
| Where it stands | `about` (a body, ship or system), `eye_dir`, `eye_m` | there |
| Whether it rides with the ground | new `frame`: `still` (does not turn with the world, for orbit shots) or `turning` (fixed over a spot) | implied, different per view |
| What it looks at | new `look`: another object by address, or a fixed direction; left out means the centre of `about`, as now | missing |
| Roll | `up` | there, never set by hand |
| Zoom and picture shape | `fov_deg`, `keep` | there, the field never changed until FC1's framing steps |

Old cameras read unchanged. Exposure and stretch move to the lens (which light, the one lens design), as that design already says. The date is the bookmark's. Scale (Readable or Real) is in the view choice.

This record belongs to the thread "Build the one lens system", which owns the postcard's view record. This note only says which two fields it needs.

**Postcard back.** Alex's "distance and framing" need no new stored fields: the back prints them from the record in plain words, for example "From 29,000 km. 80 mm lens (38° across). 7 Dec 1972. Sun behind the camera." A card made after a real photograph also carries that picture's title, credit and link (with the thread "Guide making worlds look real").

### 4.2 Three ways to move, one camera

Offered in the place "Seen from: Free" is today, in 3D, True and Wireframe alike.

- **Orbit.** Today's Free: drag swings round the subject, wheel goes closer.
- **Look around.** The camera stays put and turns its head; the wheel changes the zoom. This is what opening a postcard and "looking around" means.
- **Fly.** Go anywhere. Drag steers, keys or a stick move. Speed follows how near the nearest thing is, so one control works from a few km over the ground to between the planets. It is a camera: no mass, no fuel, no effect on anything. Nothing here is piloting.

Leaving a system is still the place line and the crash zoom. Zooming out past the edge suggests "Out to the galaxy" and never refuses.

### 4.3 Zoom (the focal length; called "lens" in this note until 4 Dec)

Zoom is separate from distance. A small Zoom control sits on the view with named stops (Wide, Normal, Portrait, Long, Telescope), shown both ways: "250 mm, 5.5° across" (focal lengths are quoted against a 24 mm frame height, as a 35 mm camera's). Built range 14 to 2000 mm; the record allows 0.01° to 170°. The telescope's zoom becomes this same control. Which light the picture is taken in is the Lens, the one lens system's shared control (section 8).

### 4.4 Framing tools

Common, one press: **the framing ladder**, taken from V3 (Alex, 30 Nov 01:45: "a clear one click frames to body and moons, next to body, etc... we did standardise").

What V3 does (`star-system-generator`, `src/lib/viewport/camera.ts` and `shotSolver.ts`, design `docs/dev/camera-framing-redesign.md`):
- A press on an object frames it **with everything that orbits it**, or the object alone if nothing does.
- Pressing it again closes in on **the object alone**.
- Again steps out to **the object with its parent** in view, then round again. Steps that do not exist are skipped.
- The central star leads with its close-up, then the whole system, so it is never a pinprick you cannot press twice.
- One of a close pair gets a wider step out to what the pair circles. A ship under way gets a step that holds its whole route.
- After the move lands the user owns the camera: a hand zoom is never pulled back, and the subject stays centred as the clock runs.
- One pure, tested function works out every shot, used the same on the GM's, players' and system views.

What SSE4 keeps: the ladder, its order, the skipping, the star's exception, the route step, "the user owns the camera", and one pure shot function shared by every view and desk.

What SSE4 does better:
- **The steps are visible.** A small strip on the view names them (With moons, Alone, With parent, Whole system) and marks where you are. Pressing the object still walks them, but nobody has to discover that by pressing.
- **A step may change the zoom, not only the distance.** In Real scale "with moons" from close up is a fisheye; the shot function picks a longer focal length from further back instead.
- **It works on any set**, not only parent and children: "Frame these" is the same function given two or more things.
- **Every step is a camera record**, so a step can be bookmarked, sent as a postcard or used by a walk.
- **Zoom stops** as in 4.3.

Rarer, in the camera's own menu (right click on empty space):
- **Frame these**: with two or more things selected, fit them all (Earth and Moon). The ladder's own function.
- **Hold its size, change the zoom**: moves the camera as the zoom changes so the subject stays the same size. This is the direct fix for "too close or tiny". (Built with the Zoom in FC3, as the mock-up put it in the Zoom row.)
- **Guides**: picture shape (screen, square, 3:2, 16:9, upright), thirds, centre cross, level. The shape is what `keep` stores.
- **Roll** and **Level the horizon**.
- **Camera numbers**: distance, height, zoom, lens (which light), field width at the subject, phase angle, how much of the frame the subject fills. Each can be typed. This is how a real photograph's stated distance and lens go straight in.
- **Follow**: keep the subject framed as the clock runs.
- **Back to the picture**: after looking around from a postcard, one press returns. The card itself never changes.

### 4.5 The one object menu

Added to the existing list (`OBJECT_ACTIONS`), first group, so every view, the picker's rows, ships and stations get them at once:

| Words | What it does | Offered on |
|---|---|---|
| Frame Mars ▸ With moons, Alone, With parent | The ladder's steps by name | everything |
| Orbit Mars | The camera now circles it. Replaces "double-click enters", and works for moonless worlds and ships | everything |
| Look at Mars from here | Turn the head only | everything |
| Look from Mars | Put the camera there, looking at what was in view | bodies, ships, stations |
| Land on Mars… | Exists. Then press the globe to choose where | landable worlds |
| Enter Mars | Worlds: the Cutaway. Ships and stations: their plans and cutaway today, walking inside when interiors are built (parked for 4.2) | worlds, ships, stations |

"Deciding where": after Orbit or Land, a press on the world sets the spot the camera sits over or the site to land at.

Right click on empty space gives the camera's menu: Fly here, Look here, Take a postcard, the tools of 4.4, Reset the camera.

### 4.6 Phones

Press and hold is right click (built, opens as a sheet). A tap frames and a second tap steps the ladder, as on desktop. One finger turns, two slide, pinch moves closer. The zoom is the on-screen control. Phones get Orbit, Look around, Frame and the menu first; Fly follows with an on-screen stick. The simpler renderer draws the same record, as a still on low-power devices, so there is always a picture.

### 4.7 Presses

Framing is one press, and each further step one more. Menu actions are two (open, choose). No budget in `tests/ui/walk.e2e.mjs` changes. New walk steps would be proposed to Alex with their budgets when built.

### 4.8 The picker (Alex, 30 Nov 01:47: "we never did bring in the object picker from V3... it was useful for navigation")

**Where it is.** It was brought in, on 24 Nov (PR 399, then NV2): `chart-grammar/src/Picker.svelte`, rules in `ui-contract/src/picker.ts`, written from V3's `BodyPicker.svelte`. It sits on the place line beside the place's name. It is easy to miss because its button shows a count ("9 bodies"), not a name or a search box. It has V3's tree, kind chips, search across the campaign, "#tag" search with Light up, and the object menu on its rows.

**What it lacks next to V3.**
- Picking a row goes to the body but does not frame it. V3's picker drove the camera.
- It does not look like a picker, so it is not found.
- Search elsewhere only knows systems already opened this session.
- The other "which one?" lists (voyage destination, Add here's host, Send this view, Measure, Copy to) still have their own lists (NV2 part 3, not built).

**Proposed, as part of the same camera story.**
- **Picking frames.** A row press selects the object and frames it with the ladder of 4.4, in the view you are in. Pressing the same row again steps the ladder. "Open" stays on the row's menu.
- **It looks like V3's strip**: the current object's name, a search box and ▾, in place of the count.
- **Fast keys.** One key opens it with the cursor in the search box. Up and down move through the list and the camera follows the highlighted row, so you can sweep a system without pressing anything. Two keys step to the next and previous sibling without opening it (planet to planet, moon to moon).
- **More in the list**: ships, stations, landing sites, bookmarks and postcards as kinds, each framed the same way.
- **Elsewhere**: a hit in another system travels there by the short zoom and then frames it.
- **Phones**: the same list as a sheet; a tap frames.
- **One picker for every "which one?"**, as already planned.

One mechanism throughout: the chart, the menu, the picker and a postcard all hand an object (or a camera record) to the same shot function.

### 4.9 The tidied breadcrumb (Alex, 30 Nov 01:50: the breadcrumb "seems the natural place, maybe tidy up that whole area")

Today the place line holds: the steps from the largest scale down, the place's name (which is also a drop-down for switching system when a campaign has several), the picker behind its count, the tag chip when a tag is lit, Notes, and Out and In on the Play desk. So there are three ways to change system and no sign of what the camera is on.

Tidied, it reads as one trail that is also the picker:

`Galaxy ▾ › Sol ▾ › Earth ▾ › Luna ▾    [ Find… ]    Postcards ▾    With moons · Alone · With parent    Notes`

- **The trail goes all the way down to what the camera is on**: system, world, moon, ship or site. Today it stops at the world.
- **A name frames that level.** Pressing "Earth" frames Earth by the ladder; pressing "Sol" frames the whole system.
- **Each ▾ is a picker that shows only its own level** (Alex, 30 Nov 01:56: "simplified, it only shows its level... every part of the breadcrumb is its own picker, so you can instantly jump to ANY object at any level back up... keeps things consistent"). Sol's lists the campaign's systems, Earth's lists Sol's worlds, Luna's lists Earth's moons and craft. No tree and no folded counts inside a list: going deeper is the next crumb. Same rows, same menu, same framing on a pick. The separate system drop-down and the count button go.
- **One Find box** searches everything, as the picker does now.
- **The ladder's steps** sit after the trail and mark the one in use.
- **Notes, the tag chip, and Out and In on Play** stay as they are.
- **Phones**: the trail folds to "‹ Luna ▾" with Find as an icon; the ▾ sheet shows the whole trail at its top.

No new bar and no new tab. The press budgets are not changed.

### 4.10 Postcards are the bookmarks, and the other fast picker

Ruled by Alex, 30 Nov 2026 01:56 UTC: "the bookmarks/postcards would be the other fast picker for navigating somewhere fast. We did discuss bookmarks as a point, a POI, but in fact (to keep things simple) we just call them postcards too. And those loaded yourself can be fast shortcuts from the same navigation bar (all nav together). We will need the ability to manage postcards: to send, delete, categorise (puts bookmarks in folders) and only show some folders (so genuine interesting landmarks can just be pics and NOT bookmarks). I.e. use one system to do everything and it's visual in nature."

**What bookmarks are today.** Inside a campaign there is already one store: a bookmark (`sse.bookmark/1`: place, date or "follows now", instrument, view, selection, optional camera) and "a bookmark with a pose and a fixed date is a postcard" (`ui-contract/src/postcard.ts`). `sse.postcard/1` is only the envelope a card travels in. Bookmarks are used by Playbook Show steps, layouts, presets, hold grounds, walks and the Run desk's Bookmarks panel. So the merge is mostly one of words and of one list on screen.

**The merge, with nothing lost.**
- On screen there is one word, **postcard**. "Bookmark" goes from the product. The record and its ids stay as they are in code and in saves, so every Playbook step, layout, preset and walk that points at one still works, and no save needs converting.
- Every existing bookmark reads as a postcard as it stands. One without a camera opens at its view's fixed framing, as now, and gains its camera the next time it is taken again. One whose date "follows now" stays so: it is a postcard of a place, where a fixed date makes it a postcard of a moment. The card says which.
- The Run desk's Bookmarks panel becomes the same Postcards list.

**The Postcards picker on the bar.** One button, beside Find. It lists the cards in the folders marked "Show in navigation", each row a small picture, a name and where it is. A pick sets the camera, zoom, lens and date from the card. How it arrives depends on whose view it is (Alex, 30 Nov 01:57, corrected a moment later: "postcards on gm view instantly snap. postcards on player view will have a start place to zoom... explore - same"):
  - **Edit: it snaps.** A cut, at once. (Alex, 01:57: "gm view - edit view - sorry": by the GM's view he meant Edit.)
  - **The players' view: it travels**, by the existing crash zoom between places, from a start place. The start place is the card's way in (`sse.approach/1`, which already sits beside a bookmark and has `from`); with none set, from where the viewer is, up to the level both places share and down again.
  - **Explore: the same as the players' view**, the zoom and not the snap.
  - **The GM's own screen on Play** was not named. Taken as the zoom, so the rule is simply "only Edit snaps", until Alex says otherwise.
  No new move is made for this: it is the crash zoom and the way in, as built. At its foot: Take a postcard, and Manage postcards. Rows carry the object menu's Send and Delete. Phones: the same list as a sheet.

**Manage postcards.** This is the existing wall, grown; no new tab or rail entry.
- Folders: make, rename, reorder, move cards between them.
- Per folder: **Show in navigation** on or off. Off, its cards are pictures on the wall only. This is how landmarks stay pictures and not shortcuts.
- Per card: Send, Delete (with Undo, and saying first if a Playbook step, layout or preset uses it; those keep working), rename, Save as PNG.
- Shipped sets (the base set, "the real pictures") and cards received from others are folders too: read-only, off the bar until switched on.

**What the postcard's record must hold** (for the lens thread, which owns it):
- the camera of 4.1, with `look` and `frame`;
- the lens, and the date either fixed or "follows now";
- `folder`: the id of the folder it is in (absent: the campaign's first folder);
- beside the cards, in the campaign: the folder list, each `{ id, name, in_nav }`, in order; and on the device, the same switch for shipped and received sets;
- optionally its way in (`sse.approach/1`, as now), which gives the players' view and Explore their start place;
- for a card made after a real picture: its reference (title, credit, licence, link), which the record already has.
Nothing else is new. The picture is still drawn from the record, never stored as the truth.

## 5. Packages

| Package | What | Needs |
|---|---|---|
| **FC1, first** | **The framing engine and navigation together** (Alex, 01:50: "done together makes sense"): one pure shot function and the ladder in System 3D, True and Wireframe; a press frames on Explore and Play; the picker frames; the tidied breadcrumb of 4.9 with a one-level picker on every crumb; the Postcards picker on the bar listing today's bookmarks and postcards; sliding no longer loses the camera | nothing; with the navigation thread, which owns the picker and the place line |
| FC1b | Postcards are the bookmarks (4.10): the word on screen, folders, Show in navigation, Manage postcards on the wall, the Run desk's Bookmarks panel folded in | FC1; with the lens thread (record, LN4) and the postcards and Run desk owners |
| FC2 | Record: `look` and `frame` on the camera, old ones read, the card's date carried, so a card reopens from its saved numbers alone (the 52 match poses as real numbers moved to "Build reference postcards to test renders", 1 Dec) | agreed with the lens thread |
| FC3 | Zoom control and Look around in System 3D, True and Wireframe; ladder steps may choose the zoom; the Sky switch beside the HUD (section 8) | FC1, FC2 |
| FC4 | Menu: Frame, Orbit, Look at from here, Look from, Enter; the empty-space camera menu | FC1 |
| FC5 | Guides, camera numbers you can type, Frame these, Hold its size, roll, Follow | FC3 |
| FC6 | Fly, speed by nearness; the phone stick | FC3 |
| FC7 | The same record on the globe, ground, galaxy and ship plans; "Look around" and "Back to the picture" on a postcard; ships, sites, bookmarks and postcards as picker rows; every "which one?" on the picker | FC2, LN4 |

FC1 needs no change to the record, so it can start at once. FC1 to FC3 are what the default postcards need.

## 6. The questions, all answered

Each was accepted as recommended (see Status). Kept here as the record of what was agreed.

1. ANSWERED by Alex, 30 Nov 01:45: nothing more was meant.
2. **Orbit, Look around and Fly as three moves of one camera.** **Yes.**
3. **Zoom (then called lens) separate from distance, shown in mm and degrees.** **Yes.**
4. ANSWERED, read as yes from Alex 30 Nov 01:50 ("we need the framing engine and navigation side sorted... done together makes sense"): V3's framing ladder, with the improvements of 4.4. Two parts to it:
   a. On Explore and Play a single press on an object selects and frames it, and pressing it again steps the ladder (as V3). **Yes.**
   b. On Edit a press only selects, so the picture does not jump while editing; double-click, its key or the strip frames. **Yes.**
5. **Menu words**: Frame, Orbit, Look at from here, Look from, Land on, Enter. **Yes.**
6. **Enter shows the Cutaway (worlds) or plans and cutaway (ships) for now**, walking inside when interiors come in 4.2. **Yes.**
7. **Right click on empty space opens the camera's own menu.** **Yes.**
8. **Phones: Fly comes after the rest, with an on-screen stick.** **Yes.**
9. **Who gets it.** The free camera is the GM's on all three desks. A player's seat looks around from where the seat is and no more, unless the GM sends a postcard. **Yes.**
10. **A postcard meant to match a photograph is taken in Real scale**; one taken in Readable says "sizes exaggerated" on the back. **Yes.**
11. **Orbit to ground stays two steps for now** (down to a few km, then Land). One unbroken descent needs the two drawing paths merged, which has no owner. **Yes.**
12. **A small mock-up** of the lens control, guides and menu before FC2. **Yes.** By this thread, next.
13. ANSWERED, read as yes (Alex 01:50, the breadcrumb is its home). **The picker frames what you pick, in the view you are in**, and "Open" moves to the row's menu. **Yes.**
14. ANSWERED, read as yes (Alex 01:50), widened to the tidy of 4.9. **The picker's button shows the current name and a search box** in place of the count, with one key to open it and two to step between siblings. **Yes.**
15. ANSWERED by Alex, 30 Nov 01:56: "15 yes - let's suck it and see - may require more work", with each crumb's picker showing only its own level and postcards as the second fast picker (4.10). **The breadcrumb tidy of 4.9**: the trail runs down to what the camera is on, each name frames, each ▾ is the picker at that level, and the system drop-down and count button go. **Yes.**

Note: F is already "Fill the screen", so framing takes another key, chosen at build.

## 7. Alex's rulings of 1 Dec 2026 (after acceptance)

1. **One system for every picture, aligned to real shots.** The framing system must be able to put the camera where a
   real telescope or craft was, at its time and with its field of view. Today a bookmark keeps its date and opening one
   brings its field of view back; a typed date, place and field of view is FC2 (`look`, `frame`) with FC5 (camera
   numbers).
2. **The Lens is True's alone.** Wireframe (lines, vector, flat) and Chart are illustrative: they carry no lens, and a
   postcard taken in them has none. The Lens sits in True's Show fold, never on the framing strip (agreed with the lens
   thread, 1 Dec).
3. **Saved with the universe file.** Every postcard, photo and bookmark is saved with its universe file. Records already
   are; stamps and the globe's kept photographs are device-only today and move into the save in FC1b.
4. **Any target.** A ship landed on a planet, a mountain or cave formation, an asteroid, a ship in space. Works today:
   worlds, moons, stars and small bodies drawn in the scene. Needs later steps: ships in space and landed ships (FC2's
   look target, FC4's Look at, FC7's ship plans and picker rows); surface features and sites (FC2 with FC7 on the globe
   and ground).
5. **Local galaxy, then Whole galaxy.** The place line runs System, Local galaxy, Whole galaxy. Built 1 Dec as a step
   on the galaxy scale's Your systems screen; the Local stars rung proper (GZ7: flybys, nearby supernovae, stars moving
   over time) is held behind CC6. Placing systems, planets and constructs where the mouse is waits for the settled UI.
6. **A hand-tuned world travels with its save** (Alex, 1 Dec 13:43): a postcard whose world needs hand-made events
   cannot be sent as a link. FC1b's Send offers a link only when the world can be rebuilt without hand-authored
   events; otherwise it says why and offers the save file (suggest, never refuse). Keep it light (Alex, 13:45: "the
   postcard metadata does not want to hold the equivalent of a save file... Sending postcards is just a promo thing -
   so not critical it works everywhere for every user"): a card never grows into a save, and nothing heavy is built to
   widen what can be sent. Inside the user's own save every postcard always works, hand-tuned worlds included (Alex,
   13:46: "but they must work internally for a user"); only sending is optional.

## 8. Alex's rulings of 4 Dec 2026 (the mock-up)

Mock-up approved 4 Dec 2026 17:24 UTC (https://claude.ai/artifact/3tZfxfYGrqKybNkdNmv9Nu, source in project files
`sse4/mockups/free-camera/free-camera-mockup.html`): "Looks good. The composite lens has a picker under it to create
it, but apart from that we are good. That does not need to be mocked up as it should EXACTLY replicate the ones
elsewhere (shared component + maybe that means the hud controls go there and maybe we donate the stars/galaxy glow)
Just ensure everything is aligned and built in turn and push on." Ruling row
`decisions/0020-rulings-during-the-build/2026-12-04-free-camera-zoom-lens-sky.md`.

1. **Zoom is the focal length; Lens is which light.** The camera's focal control is called Zoom everywhere. The Lens
   (Visible, Infrared, Ultraviolet, X-ray, Radio, Composite) is the one lens system's (`handover/design/SSE4-one-lens-design.md`).
2. **The camera's Lens is the shared Lens control exactly** (`chart-grammar/src/LensSwitch.svelte`, inside the view
   controls' Show fold), Composite's picker included. No camera-owned copy, so it cannot drift.
3. **Players see only what their sensors carry** (Alex 17:18: "on player views this is limited to the sensors they
   have"): the shared control already takes the seat's band limits (`BandLimits.seat`); LN7 passes them once ship
   sensor parts exist. A seat looks around from where it is (question 9). Not yet written down by Alex: a card sent to
   a seat in a band it lacks shows the nearest band it has and says so (the coordinator's assumption).
4. **Sky and HUD live in the shared view controls** (his "maybe"; builder's choice, 4 Dec): HUD already sat in the
   Show fold with the Lens; **Sky** (background stars and the galaxy's glow, on or off, on by default) sits beside it,
   offered where a True view draws a sky and can leave it out (`ViewControlsSpec.sky`: System 3D True, the Body
   screen's globe), listed quiet elsewhere. Off leaves black space and says so in the notes. Both are part of the view
   choice, so a postcard keeps them.
5. **A card is a record redrawn each time** (Alex 17:20: "it is all post production... we could reshoot a pic and
   allow the user to replace the wavelengths and hud any time"). On a card the Lens, HUD and Sky can be changed while
   its camera, zoom and date stay fixed. That changes the view only; **Keep as a new postcard** is one press away and
   makes a new card with the new choices, the first unchanged (the design thread's recommendation; not answered
   directly, taken as accepted under "push on").
