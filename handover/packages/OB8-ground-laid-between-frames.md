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
