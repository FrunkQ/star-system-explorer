# PN1 picture notes behind one press (7 Dec 2026)

Ask: Alex, 7 Dec 2026, on entering the Solar System in System True on his laptop: five full-width strips of small
text over the picture (scale and GPU, surface reading, rings and belts, every planet's aurora, the clock, the star's
glare and flares). "This debug clutter - will it go eventually - or ... turn off/onable in settings". Coordinator's
reading: keep the honest notes, take them off the picture, one press to read them, a setting to keep them open, live
progress stays visible while it runs.

## What changed

- `packages/chart-grammar/src/PictureNotes.svelte`: the one mechanism. A small "About this picture" press at the
  picture's bottom left opens the notes as a panel that scrolls (under the view controls) and closes them again. A
  `busy` line above the press says live work while it runs and is gone when done. Everything in it carries
  `data-picture-notes`, which the hosts' drag and wheel handlers skip.
- `packages/chart-grammar/src/picture-notes.svelte.ts`: the device choice "keep open on every picture"
  (`sse4.picture.notes = always`; Reset settings clears it). Set from the panel's checkbox or More > Picture notes.
- Hosts: System 3D (every look, Chart excepted; it replaces the phone-only Notes fold of 3 Dec), Galaxy 3D and the
  cosmic web 3D (their notes sat under the picture; now in the same place).
- System chart: "Reading surfaces in view: n of m" is no longer a note; it is `progress` on System 3D, said as
  "Reading surfaces: n of m worlds…" until the worlds in view are read. The "drawn plain" note is unchanged.

## Tests

`tests/ui/system3d.e2e.mjs` asserts the notes start folded on a desk (seen RED on main's System 3D), opens them with
the press to read them, checks the keep choice is stored, and closes them; True's star, clock and band checks read
them opened. `galaxy3d`, `foam` and `mag` open the notes with the press before reading them. No press budget changed.

Screens: project files `sse4/handover-screens/PN1-screens/` (Alex's before, after on desk and phone, headless WebGL2).
