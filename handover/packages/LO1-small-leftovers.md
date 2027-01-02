# LO1: small leftovers joined up (1 Jan 2027)

Finished work that had never reached main, found by comparing every branch with it.

- No line from pole to pole across a hazy world (UR8 log): `packages/renderer/src/world-map.ts`.
- No plants before the ground's own read (P3D1 log). A True look on the PC is owed.
- A press on a far world selects it and keeps the frame (ERISE1 log).
- From PR 1207, the two parts still missing: Roll call says where its flight records end once the day is past them, and
  the ship builder's list shows craft before rockets, twelve of each until searched. The rest of that pull request
  (Voyager by hand) was done again since by HC10.
- True's ground shaders are prepared in time where the views draw in WebGL2 (P3D1 log): `packages/renderer/src/device.ts`.
  A run on the PC that shows it is owed.
- The flight display drew lines with no numbers in them as a second landing began, while the picture still had no size
  (`Surface.svelte`). `surface.e2e.mjs` now fails on it.
- Bushes up to 3 m stood on dry ground as thick as on wet: what looked like green trees on the Taklamakan (39 N, 83 E).
  They are now lower and fewer as the ground dries (`ground-plants.ts` `BUSH_WET`). Nothing says yet that a plant drops
  or browns its leaves in frost, so they are still green at -3 °C. A look on the PC is owed.
