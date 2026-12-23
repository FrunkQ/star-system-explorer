# UR3d: what the first film on a real card showed, mended

Alex, 22 Dec 2026, asked for "volumetric clouds of gas passing the camera". UR3c built them; the first film on the PC's
RTX 4070 (27b7b9ec) showed them passing, and these faults, all of them the same in WebGL2.

- **Too dark inside the disc, and swinging.** The camera's meter took no notice of dust, so inside an arm it read 2.5 to
  6 times more light than the picture had, and it followed any bright nebula that came into the frame. `cloudMeter` now
  goes along its 35 lines of sight from far to near in 16 steps of distance: near dark clouds dim what is behind them,
  and light the eye sits inside is put where its part ahead lies on average. The lines are put together by the mean of
  their square roots, squared, so one bright or one black patch does not decide the picture. A whole galaxy reads
  exactly as before. About 1 to 2 ms a frame in Node on 30,000 emitters and 15,000 dark clouds. Flying in along an arm, the mean
  brightness of the picture was 29 to 40 (of 255) at 1.7 to 0.26 kpc across and is 74 to 100.
- **Stars as large blurry discs, some green.** Clusters give way at a third of the size they did (`from` 0.004 to 0.0015)
  and their stars' colours part less (`hues` 0.25 to 0.1). Where the frame is full (1,200 glowing clouds) they still wait
  and show as small discs.
- **A woven grain in nebulae.** Each finer laying of the noise block is turned from the last, so its rows never line up.
- **Dust like fur at a low angle.** The disc's threads fade to a quarter of their strength as the line of sight comes down
  to the plane, where it crosses many of them.
- **A hard square as the galaxy fades to the system.** Over the chart room's wider screen a layer's edges soften as far as
  it has gone (`--soft`, Journey.svelte).

## The second film (6ba883c3, before it merged)

The weave and the dark spells were gone, but close in it was now too bright (a mean of 173 and 206 of 255), it swung by
half as much again within a second, and it flashed: a veil gone in one frame, a cloud brightening in one. Causes:

- **The meter read the clouds as they were before they split, and in the eye's light.** It now reads the near clouds as
  they are drawn this frame (`MeteredNear`, with what the parents keep), and the light through the telescope's filters
  (`taken`; `lum` stays the kernel's). Light and dust are shared between the two steps they lie between.
- **A cloud a few parsecs wide went through the camera** and became the fog over the whole picture for some frames (dust
  depth 0.1, 0.5, 0.9 in three). A small volume right at the eye now thins out and is let go (`NEAR.gone`, `thins`).
- **A wide cloud level with the camera** was a flat veil over everything, cut off once its middle was behind. It thins
  out over the last 0.6 of its width in depth instead (`aheadShare`, the shader's own rule).

The largest change between two of 600 steps of the flight was 1.3 stops and is 0.1. In stills along two flights the mean
is 72 to 99 from 3 kpc across to 0.05. As the disc fills the frame a telescope's grey goes all the way to middle grey.
`near-flight.test.ts` flies through made-up clouds and is red without the thinning.

The third film (ce322b61): no flashes, a mean of 85 to 122 and 77 to 151 from 3 kpc in, but beside a large black cloud a
quarter of the frame still burnt out. The lines are now averaged at the power 0.7 rather than a half (`METER_MEAN`).

## Labels on by default (Alex, 22 Dec 2026: "Maybe with HUD on by default so things are labelled")

- Every view opens with the HUD on. Over True that is Names: no grid, no paths, and the web keeps its own light
  (Structures would recolour it). A chart keeps its lines, which are how it reads. The first tick or quick choice writes
  the choice down (`hudChosen`, hud.ts).
- Each level keeps its own (`hud.<level>`, `withLevelHud`), on every desk, as its lens is.
- A picture made from a view (a postcard's front) has labels only where the HUD was chosen (`frontView`).
- The galaxy had no names to show. It now names its centre and the Sun's distance out, on the chart and over the picture
  (`discNames`). Nothing on the web is named yet, nor on the globe, so their chip reads Off there until lines are asked for.
- While the galaxy fades over the system in the Grand Zoom the system's names wait; among the galaxies nearby no
  satellite's name is laid over "Our galaxy".

## Checks

`cloud-meter.test.ts`: dust in front dims, dust behind does not; one bright nebula or black cloud moves the reading far
less than a plain mean. Red without the change. `journey.e2e.mjs` counts frames where a part-faded level over the chart
room has hard edges. Pictures: `sse4/handover-screens/UR3d-screens/`.

## Not right yet

The hard white middle and the flat slab edge on (UR3c). Inside the clouds the PC ran at about 30
frames a second at 1920 by 1080: the card is the limit (28 of 29 ms are the clouds drawn one over another; a quarter of the
pixels takes 6 ms). One stall of 0.4 s as the first near clouds come up. In the Grand Zoom the galaxy still reads as a soft
square for the first half second of its fade, and it draws over the system screen's buttons and time strip.
