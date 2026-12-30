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

- The smooth curves are one shared helper, `gpu-curves.ts`, used here and by the folds (`stirred-folds-gpu.ts`).

## Neptune's storm, and why this came out and went back

GS1 was taken out on 30 December 2026: on an RTX 4070 in WebGL2, and nowhere else, Neptune's great storm was drawn wrongly, the wind up to 592 m/s
out. The storm's edge is a smooth curve, t³ (10 − 15t + 6t²), of a number held to 0..1. In a shader this large the card's compiler lost the cube. Nine ways
of writing it were measured on that card, each against the processor's wind (the limit is 0.15 m/s):

| Written | Worst, m/s |
|---|---|
| as it was; the sum in another order; the cube kept by itself; `min` and `max` for `clamp`; the number kept before it is held | 592, 670 for one |
| the held number not kept in a variable, in the curve only | 2.6 |
| the held number not kept, in the curve and in its slope | 0.055 |
| the ends 0 and 1 given as uniforms | 0.055 |
| twice the number, held to 0..2 | 0.055 |

The last is the one used: quick in both runs, and no uniforms to carry. That the compiler takes a number held to 0..1 for only ever 0 or 1 fits every row, but is a reading of
them and not proved.

Timed on the card, Neptune, WebGL2, two runs: built in 0.53 and 0.52 s, not 1.70 and 1.61; the page's longest pause 0.37 and 0.32 s, not 3.2 and 2.6. The pictures match the
old shader's by eye. Neptune: 0.2% of the picture differs by more than 8 of 255. Saturn: 5.6%, in the fine grain near the poles, as much as the old shader differs between
WebGPU and WebGL2.

## Checks

- `tests/ui/stirred-gpu.e2e.mjs`: 64 places on Neptune against the processor's, on WebGL2 and WebGPU, and new, the shader's length and the wind round every storm
  against the processor's (it is what the lost cube fails).
- Neptune and Saturn whole, old and new: half of all places within a ten-thousandth of a degree. Saturn differs most south of 69° S, where
  old and new are both about 19° from the processor's at the worst 24 places. That was so before and is not mended here.

## Trap

- A whole shield can round to a hair over one, so its share must be held at nought or above, or the weights divide by next to nothing.
- A cube of a number held to 0..1 can be lost on a real card in WebGL2 (above). Use `gpu-curves.ts`, and trust a new curve only once the card has drawn it.
