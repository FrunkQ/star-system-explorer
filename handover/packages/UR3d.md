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

## Checks

`cloud-meter.test.ts`: dust in front dims, dust behind does not; one bright nebula or black cloud moves the reading far
less than a plain mean. Red without the change. `journey.e2e.mjs` counts frames where a part-faded level over the chart
room has hard edges. Pictures: `sse4/handover-screens/UR3d-screens/`.

## Not right yet

The hard white middle and the flat slab edge on (UR3c). Inside the clouds the PC ran at about 30 frames a second.
