# OB5: a still globe no longer waits a minute for its clouds

**Asked for** on 29 December 2026 by the coordinator, from what "Sharpen low-res 3D views" measured on Alex's PC (RTX 4070, WebGL2): a still globe sharpened half a second after its clouds' program was built, and Direct3D took 65 to 73 s over that program (44 to 60 s before OB1).

## What was wrong

- The clouds were one program of 722,024 characters: three decks, between two dates, in two stacks. Simplex noise was written out in full at each of 42 octaves, with its hash and a sine and cosine at each of a cell's four corners. The storms were written out one by one.
- The stage took a picture with anything left to build as not fit to rest, so the ground stayed coarse until the clouds were there.

## What changed

- **The noise is read from a table** (`ladder-noise.ts` `simplexTable`, `ladder-node.ts` `simplexRead`): 289 by 290 texels, made once. The numbers are the same, held by a test.
- **The small octaves and the storms are loops** (`cloud-cover.ts` `octaves`, `deck-folds.ts` `TurnersOf`), with no screen derivative inside, and ends given as uniforms, so Direct3D does not write them out.
- **A globe rests and sharpens without its clouds and air** while those are being built, then is drawn afresh with them (`Gpu.draw` "bare", `stage.ts`). It is not called sharp or settled until they are in, so a postcard or a film still waits for them.

## Checks

- The same program is now 248,000 characters. Four pictures (still, carried by the wind, close, over the pole), before and after: at most 3 of 255 apart, and one pixel in a million more than 2.
- `tests/ui/deck-folds.e2e.mjs`: every old check passes on WebGL2 and WebGPU. Two are new: the longest program stays under 150,000 characters (330,000 before on that page), and a globe sharpens while its clouds' program is held back (fails without the change in `stage.ts`).
- `ladder.test.ts`: the table gives simplex's own numbers at 5,000 places.

## Trap

- three.js keeps a function that has a layout from one program to the next, with the first program's names for its textures. A second program then reads a table it never declared. So `simplexRead` is written where it is called.

## Times on the PC (29 December 2026, three runs each way)

- WebGL2 on the RTX 4070: the clouds' first picture takes 3.0 s, where it took 17.2 s (middle values).
- WebGPU: 0.95 s where it took 6.6 s in the first run, then about 0.6 s and 1.8 s, most likely from the driver's own store. Later frames are 1.6 to 3.5
  times quicker. Which of the PC's two graphics chips drew these is not certain, but both programs ran on the same one.
- The pictures: at most 3 of 255 apart, one pixel over 2.
