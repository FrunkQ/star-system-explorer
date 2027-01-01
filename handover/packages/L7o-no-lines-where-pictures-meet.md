# L7o: no hair-thin lines where a globe's pictures meet

30 Dec 2026, thread "Fix speckled clouds and flat land from space". The PC look and the film's takes showed hair-thin dark
lines on Samsa VI's land from orbit. Renderer only: no kernel answer moves. They came from how a globe's pictures are
joined, not from the land.

1. **A dark rim round the closer ground.** The finer squares laid over the globe are black and clear where no tile was
   read. Between a read texel and an unread one the card mixes the two, and that part-black colour was laid on again by
   its own share: a line one texel wide along the last tile read. The black is now divided out, and the normals likewise
   (`stackNodes`). This was the plain one on the ice.
2. **The cube's edges.** Each of the six face pictures ends half a sample short of its edge, and was held level from
   there on, so the whole step to the next face fell on the edge and the slope there came out several times too steep.
   The two faces now go over into each other across that half sample (`facesAt`, used on the CPU and in the bake). A
   square whose next face was not read ends half a sample short instead.

Checks: `texture-ladder.test.ts` "a slope that crosses an edge of the cube..." (red before), and in
`tests/ui/ladder-gpu.e2e.mjs` "where the ground read ends" (colour out by 0.68 before, 0.00 now, WebGPU and WebGL2). On
Samsa VI in software drawing the lines are gone close up.

Cost: laying a square of 512 texels takes about 5% longer (0.53 s against 0.51 s here, spread over frames).

Left, in the kernel: a faint short line at the corner of the cube where faces 1, 2 and 4 meet. The heights themselves
step by about 70 m there between face 1 and its neighbours, at every level read. Likely cause, not proven: the squares
the plate heights are read between (`corners_near`, atlas.rs) are each face's own, and do not agree across an edge.
Mending it moves stored heights, so it is not done here. The faint straight folds seen in low sun are the same squares:
heights run straight between plate cells, about 300 km apart.

**31 Dec: the bake's shader.** Reading over a face's rim wrote the reading out for three faces at each of the four places
a slope is taken from: 31,600 characters became 77,600, then 87,000 with DL12. WebGL2 on the PC's card held a fresh page
about a third of a second longer before its first ground. Both are loops now (`surfaceRead`, and the slope in `makeKit`):
11,000 characters, the same cubes. `ladder-gpu.e2e.mjs` holds the longest shader of a first bake to 45,000 (87,047 on
the old code).
