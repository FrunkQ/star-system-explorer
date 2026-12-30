# OB8: a world's finer ground laid between the page's frames

29 Dec 2026. On the RTX 4070, beside a craft 400 km over Earth, the page stopped for 0.2 to 0.95 s some twenty times between 20 and 50 s after arriving,
11 to 14 s in all, in WebGL2 and WebGPU alike.

## Cause

Finer ground comes four tiles at a time. For each four the page laid the whole cube face again from every tile on it (up to 1024 by 1024 texels, once for
each level), so each stop was longer than the last. It then spread and packed all six faces, texel by texel, for the graphics card. Two smaller stops went
on colouring the tiles as they came. A profile of the page here showed it (0.4 to 1.3 s for each four tiles, then 0.3 s).

## What changed

- `composeFaces` given a picture to start from lays only the new tiles, and the finer ones lying on them. The result is the picture laid afresh, texel for
  texel (`tests/ui/finer-tiles.test.ts`).
- Laying it, the ground's own colour, its plants and its stains go a row at a time between frames: `inSlices` (ui-contract `steps.ts`), 6 ms a frame, or a
  quarter of a frame where frames are slow. The same sums run at once elsewhere (`drain`).
- A face's picture is kept as the graphics card takes it, and each face lies in the atlas at its own fineness. The shader reads it at that, so there is no
  spreading up, and a face growing finer leaves the others' bakes as they are (`tests/ui/ladder-gpu.e2e.mjs`, both kinds of drawing).

## On the PC (RTX 4070, 30 Dec 2026, 10 to 90 s after arriving)

| | Over 200 ms | All over 100 ms | Longest |
|---|---|---|---|
| WebGL2 before, two runs | 31, 31 | 19.1 s, 19.0 s | 841, 845 ms |
| WebGL2 after, two runs | 1, 1 | 1.4 s, 1.2 s | 490, 416 ms |
| WebGPU before | 21 | 11.7 s | 803 ms |
| WebGPU after | 0 | 0.9 s | 165 ms |

The finest ground is all in at 48 to 54 s, from about 45 s. The pictures at 90 s are the same.

Left: a face's ground colour laid at once where `readTrueFace` asks for it (about 105 ms, two to four times), WebGL2 handing a picture to the card (about
200 ms, twice), and WebGL2's one longest pause, which the profile did not catch.
