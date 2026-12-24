# GZM2: fly along the strands to home before the zoom

Alex, 23 Dec 2026: "It would be good to also remember the initial entry point, as that travelling and zooming along the
filament to reach the right point before zooming in would look awesome." V9w7 kept the way in and gave the way
(`home_galaxy {route: true}`); this is the flight.

## What was done
- **The Grand Zoom flies first.** Where the campaign has a way in more than 15 Mpc from home, a journey from the web starts
  there and goes along `home.route` to the galaxy, then zooms as it always did. The zoom begins as the flight eases in, so
  it never stops between them. `JourneyPlan.travel`, `travelling` in `journey.ts`; 6 to 16 s at stately pace, by its length.
- **Straight** follows behind and above, keeping one heading from the way in to home. **Cinematic** takes the way's bends,
  skims lower and comes round the galaxy at the end. Both come down from 100 to 55 Mpc across on the way.
- **The mark** stays on the galaxy ahead with how far there is to go, or sits at the picture's edge on its side while it is
  out of view (`webGoalAt`).
- **The strands are drawn**, not the old light: one cube of them holds the whole way and 60 Mpc past it, read before the
  journey can start, so nothing is swapped on the way. The soft slice lies along the way during the flight, so the strands
  run on ahead (`aim.slice` in `Web3D.svelte`). A long way makes a bigger cube of coarser parcels.
- **As before** with no way in, one too near, reduced motion, the short pace, or a start below the web.
- **Grand Zoom from the web's own screens** now goes down to our galaxy; it used to answer that it could not start there.

The numbers (`TRAVEL_*`) are an artist's choice, first pass, for Alex's eye. A camera's path only: nothing here is physics.

## Checks
- `journey-travel.test.ts`: starts and ends where it should, same end as before, nothing jumps for seven headings on
  either path, the mark ahead and at the edge.
- Looked at frame by frame in the cloud (software drawing), straight and cinematic at 1100 wide and straight at 390:
  project files `sse4/handover-screens/GZM2-screens/`. How smoothly it runs on a graphics card is not measured.
- `foam.e2e.mjs` flies it after choosing a home, in True, so on Alex's PC only.

## Fixed on the way
CI's walk (phone, "change a world") counted three presses again. GZM1 fixed one cause of it; this is another. On the Edit
desk "Mars could be…" waits on the kernel's results and stood above the card's facts, so it pushed every field down 27 px as
it came, under the finger. It now stands under the facts (`Handles.svelte` takes them as `below`). The red itself was not
seen here in 21 loaded runs; the late row was, after the page had scrolled to the field, in two of them, and in none of 16 after.

A photograph keeps to its 6 s again. Since STG6 (#1303) a still's time starts once its shaders are built, so on a slow phone
the building came on top (CI: 5 frames in 7.7 s). A photograph now counts it (`budget_from_ask`); other stills are as STG6
left them. With building made 3 s longer, `render.e2e.mjs` is red without this and green with it.
