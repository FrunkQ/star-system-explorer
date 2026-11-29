# Controls walk: what each control promises, what it does, and why

Written 29 Nov 2026 by the thread "Find controls that don't work", at Alex's report (12:46 UTC): "time sliders do
not work. Eg age the earth - first option on home screen just shows planets spinning with no physical changes...
Any idea what other controls are not working as planned in the app?"

How it was checked: `main` at 2e0e55ed built locally (wasm and shell) and driven in headless Chromium (WebGL2, no
GPU). Opened from the start sheet into the Solar System. An automated walk pressed every rail entry on the Explore
and Build desks at system, world and Workshop level (72 screens), with page errors, console errors and every "not
yet / coming / waits" line collected; then the time controls, Look ahead, the slow screens and the Run desk were
checked by hand, reading the card and the screen text before and after. Where a row says "code-read", it was
checked in the code, not seen. No page errors and no console errors on any of the 72 screens. Screenshots:
project files `sse4/handover-screens/CTRL-screens/` (the walk's 72, plus before and after for the fixes).

What "honest" means below: a control that cannot work yet and says so in words (a disabled button with its reason,
a note). Those are listed last; they are working as planned. The rows that matter are the ones that **silently**
do less than they promise.

## The answer to "Age the Earth"

The start sheet's first verb is "Age the Sun" ("Ten billion years on one slider"); its line "Age the Sun and watch
what happens to Earth" opens the same thing. Both only opened the Solar System. What the GM then has is the time
ruler, and the ruler does not age a system the universe holds. Two causes, both checked:

1. **The screens never ask for a date.** Every read of a system the universe holds (`resolvedSystem`) is sent
   without `at_s`: `shell/src/App.svelte` line 1011, the body card's editing strip (`views/editing/src/Handles.svelte`
   51), the True renderer (`renderer/src/live-star.ts` 117, `true-air.ts`, `eclipse-read.ts`, `aurora.ts`), Sizes,
   Land, postcards. Moving the ruler re-reads at the kernel's present and only moves the worlds round their orbits
   (`orbits_at`) and spins them on the picture clock.
2. **Even with a date, the kernel would not age a catalogued star.** In `crates/sse-kernel/src/adopt.rs`
   `worlds_at`, a date becomes `shift_gyr`, and `shift_gyr` reaches only surface tiles, Orbit atlases and the survey
   epoch (adopt.rs 1721 and 1787, lib.rs 1338, survey.rs 175). The Sun's luminosity, radius and temperature are the
   catalogue's, and Earth's 14.9 °C is the catalogued 288 K. Seen in the browser: at 9.57 Gyr the Sun reads 1 L
   and Earth 14.9 °C, exactly as today.

The fixture campaign (the sample K dwarf) is different: its chart goes through `deriveScene`, whose star rule takes
the ruler's age (`star.luminosity_at_age`), so its star's luminosity does follow the ruler there. Its True picture
still does not (the renderer reads `resolvedSystem`).

The control that does age the star today is **Look ahead…** beside the ruler: it ages the system on a branch with
the kernel's life line (`look_ahead`). On the Solar System it gives the main sequence to 11.05 Gyr, a red giant at
11.63, Mercury and Venus engulfed and a planetary nebula at 12.73, then a cooling white dwarf. But only the star
and orbits follow its scrubber: every planet keeps today's temperature, seas and surface (`ui-contract/src/fate.ts`
`sceneAt` moves orbits only), True keeps drawing today's Sun, and Earth never lost its oceans (a kernel bug, fixed
below).

Owner: the time track (thread "Make time work between dates"). Its TP3b sends the date as digits to every read; its
new package "a catalogued system read at any date" reads a measured star off its life line at the date asked and
re-reads the climate from that, which also lets a look-ahead snapshot carry each planet's temperature and surface
(being recorded in `handover/status/time-scales.md` by that thread). Until then, PR 781 makes the two controls honest (below).

## The table, worst first

Kinds: **silent** (does less than it promises and says nothing), **wrong** (shows something false), **slow**
(works, but says nothing while it waits), **honest** (cannot work yet and says so).

| # | Control | Promises | What happens | Why | Kind | Owner, or fix |
|---|---|---|---|---|---|---|
| 1 | Time ruler (drag, step, Play, Whole life) on the Solar System and any system the universe holds | Time moves: the system as it is at that date | Orbits and spins move; star, climate, seas, air, surface, life, cutaway, hazards, sky and sizes all stay at the present | No date sent to `resolved_system` (App.svelte 1011 and every caller); kernel's `at_s` reaches surfaces only, never the catalogued star (adopt.rs `worlds_at`) | silent | Time track: TP3b, then "a catalogued system read at any date". Until then PR 781 says so on the ruler and offers Look ahead to that age |
| 2 | Start sheet "Age the Sun" and its line "Ten billion years on one slider" | Watch the Sun age and Earth change | Opened the Solar System only; the ruler then did row 1 | The door's action was `door: sol` and nothing after | silent | **Fixed, PR 781**: opens the Solar System and runs Look ahead ten billion years on; its scrubber is the slider |
| 3 | Look ahead's scrubber, on any system | The system at that age | Star and orbits follow; every planet's temperature, seas and surface stay at today's | `fate.ts` `sceneAt` rewrites orbits only; no kernel read of a world at a future star luminosity | silent | Time track's "a catalogued system read at any date" (same package as row 1) |
| 4 | Look ahead on the Solar System: "Oceans lost" | The brightening Sun boils Earth's seas | Never fired for Earth | `spec_from_facts` read only `body.oceans` (formation's flag); base-sol's Earth carries `body.surface_water_oceans` | wrong | **Fixed, PR 778** (kernel, `adopt.rs`; test red without it) |
| 5 | True view while a look-ahead or a moved ruler is shown | The picture at that date | Draws today's Sun and worlds | Renderer reads `resolvedSystem` at the present (`live-star.ts`, `true-air.ts`), never the look-ahead scene | silent | Time track (rides on TP3b's date); then the renderer reads the look-ahead's snapshot |
| 6 | Screens with no date at all: Life, Cutaway, Hazard map, Sector map, World codes, Galaxy 3D (code-read: none reads the time in view); globe weather, True clouds, Aboard, Constructs read day 0 (time track's finding) | Follow the clock like the chart | Moving the ruler changes nothing on them (seen for Life, Cutaway, Hazard, Land, Sky from here, Sizes on Earth at 8.57 Gyr) | They never take the workspace's time | silent | Time track's next part (it is fixing the day-0 views); the rest follow once row 1's read takes a date |
| 7 | Run desk clock: "What is due" and "Jump to a date…" | What happens between now and then | Always "Nothing due"; a jump moves the date and finds nothing on the way | No `happenings` op (TP6); built against an empty reply (`ui-contract/src/due.ts`) | honest-ish (says "Nothing due", which reads as a fact) | Time track: TP6. Suggest the empty list says "nothing is listed yet: the events between dates are not worked out" until then |
| 8 | Main ruler at the galaxy, Galaxies nearby and web scales (code-read) | Time moves there too | Those maps keep their own time sliders (Galaxy chart's epoch, Nearby's "When", the web's "Time since the Big Bang"), which do work; the main ruler does not move them, and galaxies stop at the present | Two time controls on one screen; galaxies are not run past now (TP10) | silent | Time track: TP8 (follow, jump, window between scales) and TP10 |
| 9 | Body card's quick row on a Solar System body (How far out, How heavy, Seas, Air, Day and tilt) | The body's figures | Read "not set" for 18 to 48 s after a body is picked, though the card below showed them (Earth: 1 AU, 1 Earth mass) | The strip's own `resolvedSystem` read waits its turn on the kernel; until it returned, empty read as "not set" (`views/editing/src/Handles.svelte`) | wrong while loading | **Fixed, PR 783**: "reading…" until the read is back |
| 10 | Atlas on the Solar System | The players' book of what they know | "0 pages, as known to the GM. Opening the Atlas…" for 15 s and more after the Solar System opens; it does open later (seen on the Run desk a minute in: the system, its belts and rings listed) | Its `scene` read queues on the kernel behind the Solar System's 42 surface reads ("a few seconds each") | slow | Row 13's cause |
| 11 | Look ahead "Throw away" | Closes the look-ahead | Took several seconds with nothing shown | Same kernel queue | slow | **Fixed, PR 781**: reads "Throwing away…" meanwhile |
| 12 | Look ahead small faults | | "Engulfed: Mercury, Sun" named the star; a red giant kept the class "G2 V"; "Now" read the ruler's time, not the system's present | Name filter compared with the first subject, not the star; the class label was kept; `nowGyr` from the chart's time | wrong | **Fixed, PR 781** |
| 13 | Everything on the Solar System in its first minute or two (Atlas, Look ahead keep or throw, the card's strip, Life's "Reading the biosphere…") | Answers within a second or so | Waits behind "Reading surfaces: N of 42 worlds (a few seconds each)" | One kernel worker answers in order, so interactive asks queue behind background surface reads | slow | Performance track: let a press jump the queue, or read surfaces in a second worker. Needs an owner |
| 13b | Object menu "Describe it" and the card's "Describe ›" with no model linked | A description of the body | Opens Minerva, which says "No model is linked for Describing. Link one under Link models." | Describing is Minerva's job; no key, no writer | honest | Working as planned; a no-key fallback to the card's own prose would be kinder (suggestion, not a fault) |
| 14 | Life board's knobs | Turn a dial, see life change | Read only | `life_view` takes no dials (audit, section 4) | honest | Life track (LE) |
| 15 | Air mix on Build ("Air" box) | Change the air | Kept and shown; "does not change the climate yet (that waits on the kernel's air chain)" | Kernel air chain | honest | Climate track |
| 16 | Wireframe view style (every screen but Sizes and Land) | A wireframe drawing | Disabled, "Wireframe is coming with the view styles" | Not drawn | honest | Renderer track; the ship flight design makes it the players' flight screen |
| 17 | True on Sky from here, Voyages, Hazard map, How it formed, Cutaway | The photoreal picture | Disabled, "True is coming: the photoreal views are held for now" | Not drawn there | honest | Renderer track |
| 18 | Hazard map's turning Map; tide, field, clocks, storms, disc light | | "The Profile is a strip: the turning Map comes later"; "come with later parts" | Not built | honest | Hazard track |
| 19 | How it formed, on the Solar System | Its formation story | "No formation history for The Solar System... written fact by fact" | It was catalogued, not grown | honest | Working as planned |
| 20 | Ship builder "What can it do?" travel | Fly it | "Travel on the clock is not built yet, so these are the planner's courses, not a flight" | TV1, TV3, TV10, TV14; CM3, CM5, CM6 | honest | Ship flight track |

Also walked after the first pass: the Run desk (its folded rail: Chart, Sky from here, Route, Voyages, Hazard map,
Atlas, Switchboard all open with no errors; the clock's steps move the campaign; "What is due" row 7), and every
object menu action on Mars one by one, each in a fresh page: Open, Describe it (row 13b), Copy a link (the
headless browser refused the clipboard and the menu said so and printed the link), Open in the Atlas, Show the
players (disabled until shared, and says so), Copy, Land on Mars, On Build and On Run (each switches desk): all do
what they say. Not walked: Build's Paste, Add here and Cut on the real campaign, phones, and anything needing a GPU
(True's look).

## What was fixed here

- PR 778 (kernel): catalogued Earth goes into Look ahead with its oceans (row 4).
- PR 783 (screens): the card's strip says "reading…" while its read is out (row 9).
- PR 781 (screens): "Age the Sun" opens Look ahead and runs it; the ruler says plainly it does not age a system
  the universe holds yet and offers "Look ahead to <age>"; Throw away says it is working; the star is no longer
  named among the engulfed; a look-ahead drops the star's present class; "Now" is the system's present (rows 2,
  11, 12, and the interim for row 1). The ruler's note is one constant in `App.svelte`, marked to remove when the
  time track's package lands.

## Next from this thread

- Row 7's wording, if the time track agrees.
- Phones, and a GPU look at True on Alex's PC when it is online.
