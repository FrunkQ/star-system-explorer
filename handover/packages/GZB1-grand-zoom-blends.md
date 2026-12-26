# GZB1: Grand Zoom blends, first pass (18 Dec 2026)

Thread "Blend Grand Zoom levels with level of detail" (Opus). Alex 18 Dec: "the blends on the grand zoom aren't
working... good old-fashioned level of detail". Off main a9176f4b. Presentation only; no kernel change, no golden moved.

The larger answer is the one render engine across all levels (Fable thread "Design one render engine across all
levels"): one stage and camera for the whole zoom, a scene keyed by address, each thing drawn as its summary light
until its children take over. This package fixes only what is cheap and stays useful under that design.

## How the joins were found
`scripts/trailer/seams.mjs` opens Sol, opens More > Grand Zoom, waits until every level is ready, holds picture time
(CLK4) and steps the journey at 30 frames a second, saving a frame every few steps and every step inside a seam, with
the player's state beside each (time, rung, every layer shown and its opacity, the width line). Output:
`frames/`, `frames.json`, `sheet.html`. A record, never a gate. Cloud headless Chromium (WebGL2) is enough for joins.

## Joins found, worst first (cloud film, main a9176f4b)
1. Galaxy to the place (More > Grand Zoom): the zoom stopped at the whole galaxy (about 64 kpc across) and faded
   straight onto the System screen: eight factors of ten in one 0.8 s fade. Cause: More used the old hand-over;
   postcards already travel on down through the chart room's own screens (GZ3).
2. Galaxies nearby to galaxy, a hard cut: the galaxies nearby (and the web behind them) never faded at this seam and
   vanished all at once when it ended. Cause: the web-behind rule in `Journey.svelte` set the nearby layer's opacity
   from the web's fade only, ignoring its own.
3. Our galaxy arrived about three times too big, then seemed to stand still while the zoom went on. Cause: Galaxy3D's
   camera limit (`outer * 8`, about 185 kpc away) is nearer than a journey at the seam needs (about 512 kpc for 424 kpc
   across through 45 degrees), so the port clamped it.
4. Black squares over the galaxy: our galaxy's face in the nearby layer is a picture on black blended by `screen`, but
   each layer is its own stacking context (`will-change: opacity`), so it blended with nothing and its black covered the
   galaxy level under it.
5. Two drawings of one galaxy: the nearby layer's home face and the galaxy level's disc, of different sizes, at once.
6. Below the galaxy, nothing draws truthfully between a few kiloparsecs and the system's widest (Local stars is held):
   the galaxy level zoomed into its own face (blown to white at 2,400 ly when the system has no star slot, Sol's case)
   while the System screen stood frozen at its widest.

Seen and not fixed here: the System screen in Readable scale cannot come closer than its own limit, so the last two
factors of ten hold still before the end; the chart room's own buttons show through as the room fades in (GZ3's
transparent player); home goes from the nearby layer at the seam's start, a short dim moment before the galaxy level
is up; Sol has no star slot, so the galaxy level stays whole.

## What changed
- More > Grand Zoom down to a place in a system plays the journey a postcard of that very view would (`openJourney`
  in `App.svelte` calls `travel` with Zoom in from the cosmic web): the chart room's screens below the galaxy, ending
  exactly on the view in front.
- Seams add light (`mix-blend-mode: plus-lighter` on each layer): incoming weighted by the seam's progress, outgoing by
  what is left, so the picture's light neither dips nor doubles and no black ground hides another layer. The web behind
  the galaxies nearby goes when they go.
- Handed over by address: the nearby layer leaves our galaxy out (`Nearby` `handed`) once the galaxy level is on screen.
- Galaxy3D on a journey reaches out to `outer * 200`.
- Gaps (`journey.ts`): a rung may say the narrowest picture it draws truthfully (`RungAim.floor_m`) and the widest its
  camera reaches (`widest_m`). Where the one above stops before the one below can start, the seam spans the gap: each
  view holds at its own edge and the gap's factors of ten take `GAP_SEEN_DECADES` (0.5) of travel time. The galaxy's
  floor is 3 kpc round the system's place, or half its stop where it has no place; the room's first screen says its
  widest through the new `ViewPort.widths()` (stage port, any stage view), 1,000 AU until it does.
- Test: `journey.test.ts` "a gap (GZB1)", seen red with the gap taken off.

## Kept or stopgap under the one-engine design
Kept: the gap rule in the plan (any traversal needs "nothing draws truthfully here, cross it quickly"), `ViewPort.widths`,
added light at a hand-down, one drawing per address, the seam film. Stopgaps: the CSS layer blending and the per-view
camera limits, which go when the zoom is one stage.

Screens: project files `sse4/handover-screens/GZB1-screens/`.

## Our galaxy arrives as a point (26 Dec 2026)
Alex on the opening film: "the zoom from web to galaxy never works... there are no galaxies appearing on the web view...
then the galaxy we are looking at appears huge in the centre of the screen". Two causes:
- The film script hid the galaxies nearby altogether (it hid everything that was not a canvas, and that level is an SVG).
  `scripts/trailer/out-and-in.mjs` shows it now; new `--to-t` stops a film early.
- In the app our own galaxy was only a faint small mark among the galaxies nearby, and its real picture faded in at about
  1.2 million light years across, already large. Now the galaxy level itself draws it from 12 Mpc across down
  (`journey-play.ts` `arrival`, whole at 5 Mpc, where its disc is a few pixels), through the galaxies nearby's camera, and
  the mark goes as it comes. So one drawing grows from a point to a disc and nothing is swapped.
- From that far the light meter read mostly black sky and burnt the small disc to a white ball. Off a composite it now
  reads the galaxy from no further than fills the picture (`Galaxy3D.svelte` `broughtIn`), as a composite already did.
  This holds for a hand-zoomed True galaxy seen from beyond that distance too.
- `Galaxy3D` on a journey reaches out to `outer * 2000`.
- Tests: `journey-play.test.ts` "our galaxy comes in as a point"; `journey.e2e.mjs` asks for the galaxy whole at over
  1e23 m across.
- Mark destination also shows the names of the galaxies passed that have been given one (a few; catalogue numbers are
  left out), and the plain destination label is the mark's alone.
- The galaxies nearby came in as thousands of equal dots ending in a wall. On a journey each is now as strong as it is
  bright (`passingLight`: V -21 whole, V -12 a tenth) and fades over the last 45% of the catalogue's reach, and the
  drawing holds galaxies out to a 16 by 9 window's corners rather than the square's. The 45% is a look, not a law: the
  galaxies go on past the catalogue, the film's web already shows them.
- Film: `out-and-in.mjs --labels` keeps the ring, those names, and in the system the worlds' names and orbit lines;
  `--name HALO=NAME` names a galaxy first.
