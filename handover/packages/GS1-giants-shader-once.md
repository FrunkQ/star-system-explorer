# GS1: the giants' stirred clouds build in one short shader

**Asked for** on 29 December 2026 by the coordinator, from what "Fix the zoom from galaxy to stars" measured on Alex's PC (RTX 4070, WebGL2): the shader that
carries a giant's cloud along its winds held the graphics card for about 4 seconds, which froze the Grand Zoom, and the picture just after it.

## What was wrong

The wind at a place (`stirred-gpu.ts` `wind`) wrote its parts out wherever they were asked for: a storm's distance nine times, the eddies twice (once inside
the storms' own loop), the polar edge three times. What two branches of a choice shared, three.js wrote out again in each. In all 182,000 characters.

## What changed

- The place itself and the storms' centres are one loop, which reads the bands and eddies at each. A storm's winds and its shield, each a step to
  the north, south, east and west, are one loop inside it. The bands' wind and stream function are one function.
- Sines, cosines and arc tangents are taken two at a time. What branches share is worked out before them.
- The sums are the same ones. 44,700 characters, a quarter of what it was.

## Checks

- `tests/ui/stirred-gpu.e2e.mjs`: 64 places on Neptune against the processor's, on WebGL2 and WebGPU, and new, the shader's length.
- Neptune and Saturn whole, old and new: half of all places within a ten-thousandth of a degree. Saturn differs most south of 69° S, where
  old and new are both about 19° from the processor's at the worst 24 places. That was so before and is not mended here.

## Trap

- A whole shield can round to a hair over one, so its share must be held at nought or above, or the weights divide by next to nothing.
