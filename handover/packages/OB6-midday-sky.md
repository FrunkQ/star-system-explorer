# OB6: the midday sky is no longer dark

**Asked for** on 29 December 2026 by the coordinator: Kennedy and Starbase at midday on Alex's PC (RTX 4070, main 7181e8536)
had a very dark navy sky over dim ground.

## Causes

1. **No light came off the ground back into the air** (known gap of HZ1). Over sand or snow that is a good part of a sky's light.
2. **The camera closed by up to a stop over pale ground.** It meters reflected light, so it drew sunlit sand and snow as mid-grey, and the
   sky with them.
3. The finish, Khronos PBR Neutral (Alex's choice of 2 December), takes a share off the darkest channel, which darkens and deepens dark blues.
   Not changed. It matters little once the first two are mended.

## What changed

- **`AirShape.ground`** (`air-luts.ts`): the share of light the ground sends back, by colour, from the patch in view (`groundBack`). It lights the
  many-times-scattered light in thin air and is the reflecting floor of the two-stream sum in thick air. The table's sums share their look walks,
  so they take about half the time they did, with the same numbers.
- **`adaptedExposureView`** (`ground-air.ts`): brighter than the day card, the camera closes only until its brightest look is just under white, never
  as far as grey. Darker scenes are metered as before.
- **`viewLooks`**: a box of the meter's grid that the horizon crosses is read in its two parts. Whole rows flipped from ground to sky at once,
  which showed in a glide as steps in brightness: 15 to 27% in the test's tilt over dark land, now 1%.

## Seen on the RTX 4070, 29 Dec

- Kennedy and Starbase at noon: about twice as bright, detail in the shade, nothing burnt out.
- **A dark band across the sea**, 6 to 9 km off, from 500 m over Kennedy. The baked ground at full quality reaches past the near ground's square and
  draws the sea's bare floor over the coarser ring's water, so no water showed between the two. The gap was there before; the dark pictures hid it.
  `nearSea` (GD2) now carries the water that far; it is asked for the baked ground's reach with the walker at the edge of the ground that can be
  walked. The lowest tier's baked ground ends inside the near ground, so a software-drawn page never shows the band: force `clipmapTier` to "ultra"
  to see it there.

## Left

- From space the air's own shell still takes a black ground.
- One mean colour lights the air over a place, so a coast's sky is one mean.
- Fudge rows `OB6-*`.
