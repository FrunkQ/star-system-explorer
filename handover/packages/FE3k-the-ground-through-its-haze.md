# FE3k: the ground seen through its haze

1 Jan 2027. Thread "Fix speckled clouds and flat land from space". In True from space Mars was a murky brown-green and
its canyons had no relief, though the globe's light draws them: with the air left out they stand out sharply.

## Cause

A world's haze was in its air's shell (PQ4) and again as a flat lit layer over the ground. And the shell let the
ground through by e^-tau along the eye's slant way, which counts light the grains only nudge forward as lost. Dust
throws most of what it meets on forward.

## Changed

`true-air.ts`, `gpu-air-shell.ts`. Where the shell carries the haze, the clouds picture no longer lays the haze's own
light, only what it lets through (`filter` and alpha, straight up and down). The shell dims the ground by the gas, and
by how much longer the star's and the eye's slant ways through the haze are (`hazeLets`, a two-stream slab's
transmission). Beside the world it dims as before. A haze at a height of its own, which the shell leaves out, stays in
the layer. Cloud tops are seen through the haze over them by the same rule.

The light thrown on forward comes from the ground only where the grains' forward cone still meets it, so its share falls
to nothing towards the world's edge (`slantLets`). Without that the RTX 4070 showed an olive band with a hard inner line
along Mars's lit edge (2 Jan 2027).

## Checked

- `haze-pq4.test.ts` FE3k: the haze's light is laid once, and what reaches the ground does not change.
- Pictures before and after, headless: Mars is brighter and redder and her relief shows; Earth and Titan from seven
  radii a little clearer and the same; Venus brighter, her cloud pattern a little plainer.
- On the PC (RTX 4070, WebGL2, 2 Jan 2027): clearer and redder, with the edge's hard line, mended since and seen only headless.

## Left

- The forward light is taken as coming from the same ground, so detail finer than about ten kilometres is a little too
  sharp through a thick haze (fudge row `FE3k-ground-under-haze-from-space`).
