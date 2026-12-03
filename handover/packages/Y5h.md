# Y5h: each world's own sky behind its globe, with the band

Owner thread "Build the shared starfield backdrop", 2 Dec 2026, from the coordinator while Alex was away: finish
"one sky everywhere" (the two gaps Y5g left).

## What changed (renderer `space-behind.ts`)

- The world's axes (`orbit.axes` on the scene's subject: longitude 0 and north pole in the system's frame at the time
  in view, RW17 part 3) turn the sky into the globe's own frame, so a tilted world's sky is tilted and turns with its
  day. A world with no spin model keeps the system frame's pole. Body screen, side globe and postcards all pass them.
- True's dome (the band and galaxies, `skyDome`, with `longDome` and `domeGain` at a long exposure) lies behind the
  stars, sampled on a grid about 200 blocks across. `SpaceBehind.svelte` now reads the sky with its dome
  (`skyStore.read(..., { dome: true })`), so the stars come first and the band joins when its read lands; postcards
  wait for it (`untilDome`).
- Speed: sRGB by a table, the long gain kept per sky and pixel size. A 640-pixel picture paints in about 26 ms, a
  1400-pixel one in about 52 ms (Node, with a dome).
- Fudge row "Space behind a globe" rewritten: only the 40° field remains a stand-in.

## Checks

- `renderer/test/space-behind.test.ts`: a tilted world's behind is found in its own frame (and not without its
  axes); with a glow the band shows at a long exposure and hardly at all as the eye sees.
- Browser (headless WebGL2, Sol, Earth, Body screen in True, after 110 s): the band lies behind the stars round the
  globe. Shot in project files `sse4/handover-screens/Y5h-screens/`.
