# NG1: the ground sharpens all the way in, in its own colours

26 Dec 2026. Three rounds of critics who knew nothing of the project (`handover/fresh-eyes.md`) marked a dive into
Valles Marineris at dusk 3 out of 10 for awe, even on the RTX 4070: a blur that never sharpened, flat patches with hard
edges, faceted rocks the colour of the ground, one murky brown with no readable low sun, dark parallel bands on the
slope. Every fix is for any world from its own values. All but one are in the
renderer; the kernel's rock draw reads its sample as the renderer's now does (a few lines), and no golden of its own moved.

## Causes and fixes

- **Murky brown.** Land dropped the colour the globe draws (`ground_rgb`): `groundColours` painted a typed colour per
  material, the finer tiles never went through `withGround`, and `stainsOf` was read under a key without the picture's
  part, so Mars's rust was never found. Now `surface-patch.ts` `bareAt` carries the tile's own colour into every ring and
  the baked ground; the camera's meter reads the same.
- **Blur, and the dark bands.** The mesh is 10 to 20 pixels a cell at every distance, and the structure pictures fade a
  few metres from a standing eye. Past that they were read again stretched 7 and 53 times: a blur, and on sand its
  ripples as bands tens of metres wide. (The site has no rock beds, so the bands were not ledges.) Now `ground-relief.ts`
  and `gpu-relief.ts`: one 256 by 256 picture of rough ground read at a texel a pixel everywhere, its slope from the
  kernel's roughness and Hurst exponent, the law the levels are baked with.
- **Rock and mantle** are drawn each in its own colour, over the kernel's share, averaging to the colour from orbit.
- **Hard-edged patches.** The middle ring's 324 m cells chord across valleys and stood through the baked ground near its
  rim, with no texture and no land shadow. The rings now give way inside the baked square and wear the same grain and
  shadows. The baked ground's sun march also read past its own square, where the texture wraps to the far side.
- **Far shadows** (`gpu-far-land.ts`): three nested squares of heights that every ground marches toward the sun.
- **No readable low sun.** In dust at dusk the sun itself is nearly gone and the sky does the lighting, but it lit every
  slope alike. `ground-sky.ts` `skyLean`: a slope that faces the bright side takes more.
- **Between the rings**: a ring now dips under the baked ground's rim by a tenth of its cell, so no line of sight slips between; the far ring starts under the middle ring's rim by the lowest of it within a far cell (the pale sliver at 3 km).
- **Soil from 5 to 80 m**: stones and clods add their slope (`gritSlope`), by the structure's own roughness angle.
- **The dark bands** were ripples of the "rippled sand" picture, drawn on 25 degree slopes and over rocks. Past 19 degrees a gravel lag (or smooth snow) now takes their place, in all three structures a place can show.
- **Round the baked ground** the coarser sheet starts under the lowest of it within a cell: at 3 km it lay across valleys as flat lids.
- **Rocks from high up**: a rock is looked for out to 240 widths (120 before), measured from the eye and not along the ground, up to 6,000 of them on the high tier (3,000 before) and 12,000 on ultra, those past 70 widths with 80 triangles. Before, from 80 m up, the whole count went to stones too small to see from there. They leave the drawing one by one over the last two fifths of that reach. What it costs: a first build looked for 30,000 to draw 6,000 and the RTX 4070 fell to its basic tier near the ground, which draws none, so rocks are now looked for only a little past the last one drawn, and sunlight is worked only for those drawn and kept until the sun or the ground moves.
- **Rocks' shadows** were missing for an eye above a few metres: the shadow picture lay round the eye, and a low sun's picture round an eye 80 m up misses the ground. It now lies round the ground under the eye. It was also kept while the rocks changed, if their count did not; it now follows them.
- **Rock fields thin out**: a cell reads its kernel sample up to half a sample aside (`cellAside`, and `RockCell::of` in the kernel, held to the same numbers), so a field no longer ends on a straight line. A kept rock's cell may read another sample than before.
- **Rocks**: solids inside a few keyed planes in place of 180 equal facets, in the bare rock's colour with the mantle on top.
- **Gravel and rubble** are stones of four sizes, few large and many small, in place of one size on an even grid, which looked like hammered metal at 2 m.
- **Under thick haze** (Venus, Titan), where the light comes evenly from the whole sky and slopes hardly show, the ground reads by its two colours, its hollows' own shade and its stones.

## Traps

- Judge sharpness on the PC only; the cloud's renderer draws four levels at a quarter of the pixels.
- A fragment stage may read 16 textures on WebGPU; the ground reads 15. The seventeenth left it undrawn on the RTX 4070
  while WebGL2 drew it. Add a layer to `look` or `rec` before a texture; `tests/ui/surface.e2e.mjs` counts them (PC run).
- `coloursKey` in `Surface.svelte` must be the key the stains were stored under.
- The governor answers slow frames by drawing no rocks at all. On the RTX 4070 what was slow was the page's own work, not
  the graphics card: placing one size class of rocks (15 to 54 ms), the sky's view tables (60 ms every 55 m of height), and
  every rock sent again each frame (4 to 13 ms; three.js sends a `DynamicDrawUsage` buffer, and up to 1,024 matrices kept
  in a uniform buffer, on every draw). Rocks and tables are now worked out a few milliseconds a frame (`PLACE_MS`,
  `VIEW_MS`), the old ones kept until the new are ready, and rocks are sent only when they change. Do the same with
  anything new that is worked while the eye moves.
- In a fragment shader `positionLocal` of an instanced mesh is its place after the instance's matrix. A rock's own unit
  shape is `positionGeometry`.
- A moon needs its planet in its address (`body:saturn/body:titan`), or the film script waits in vain at "Choose a world".
- A picture laid along a face by the face's own normal, at places measured from the site's middle, draws contour lines: a
  hair's turn of the normal moves the picture by metres. Walls and rocks use a few fixed directions (`wallAlong`); a rock
  measures from its own middle. Axes in the face itself also fail close to: on a curved face they turn with it and the
  place along them stays near 0, so one line of the picture is stretched into bent bands.
- Stepping between the high and ultra tiers builds the ground's mesh and shaders anew, 0.75 to 1 s on the RTX 4070. The
  ground no longer steps back up to ultra; the step down near 2 km on a dive that starts there is still such a freeze.
- A rock's bump was its whole profile added to the ground, so on a slope the uphill side stood out over the upright shape
  as a ragged fin. The bump now stops at the rock's own top (`rockLift`, a test), and the shape's sides go straight down
  1.5 heights, so its downhill side reaches the ground. Skewing the shape with the slope hid the fins too, but the stones
  looked like fish scales (filmed on the PC): do not.
- The ground asked for 17 textures once main's light under a cloud deck joined it (HZ2), one over what WebGPU promises:
  nothing of it was drawn, while the quality label said all was well. The online checks do not draw True, so only
  `surface.e2e` run by hand or on the PC counts them. The caves' three pictures are now one, and the count is 15. Run that
  test after any merge that adds a texture to the ground, its air or its weather.
- A stone's foot is the bare ground on one level fixed by the stone's width (`footLevel`). Its shape and its bump are worked
  at different times, and read from whichever level was drawn they stood at different heights. Where stones overlap the
  ground takes the highest, not the sum, and its bump keeps a node inside the stone's edge (else teeth round its foot).
- A flat stone on a slope shows its side under the ground's level: that side's normal must be level, or it is coloured
  and grained as a top (one brown stone with streaks down it).
- The land's shadow is one sweep on the processor for where the sun stands (`landShadow` in gpu-far-land.ts: for each
  sample, up to what height and by land how far off it is shaded), and one read in the shaders. The march it replaces
  stepped over most far rims, and each level of the ground stepped at its own distances: on the Moon at 43.3 S 11.4 W with
  the sun low, one ring found the rim that shades the whole place and lay black in false sunlight. The near ground's own
  march now doubles, so its levels look at the same places. Stones, plants, ships and buildings read the land's shadow
  too; before, they stood sunlit in it.
- Shadow edges (NG1b): the ground's corners carry the horizon and its pixels ask whether the sun clears it; a share worked
  out at the corners gave the edge a tooth at every triangle. The sweep's table is 256 samples a side and a moved sun's
  sweep is spread over frames. Far patches: the reflectance's numbers of each corner's mix of structures are carried across
  the faces, and the pixels use them where the structures are too small to see; the nearest sample's drew hard-edged
  patches on crater walls under a low sun.
- Airless ground up close: its pits were one size and about half as deep as wide or more, so a tenth of the picture was
  black under a sun 29 degrees up (Moon, 26.3 N 3 E, eye at 1.7 m: a sieve). They are now small craters in three sizes, a
  fifth as deep as wide when new and worn from there, over clods; its slopes are about 14 degrees at the picture's texel.
- A grid of black dots where the sun grazes the ground (seen on the PC, Moon 20 S 20 E): each corner's march toward the
  sun read the nearest corner's height, up to half a cell from where it asked, so a rise a cell off counted as nearer and
  steeper. In a copy of the march over made-up rough ground, sun 8 degrees up, 10.5% of corners were dark that should be
  lit; reading between the four corners round the point leaves 0.1%.
- By night the sweep's heights run past what a half float holds, and three.js writes a line on the console for each such
  number before it clamps it: about 100,000 a sweep, and new ground is swept at once. After a night landing on Mars (20 S
  60 E) the page stood still for up to 22.9 s and `placed-secret.e2e.mjs` went red; it was taken for slow drawing. Clamped
  here first, the numbers are the same and the longest pause there is 0.9 s (cloud machine, 29 Dec 2026).

## Left

- Small stones cast no shadow of their own: the near shadow picture's texels are 9 cm. A picture closer in near the ground
  needs either a third picture (the ground may read one more texture) or one drawn finer toward its middle.
- For a second or two after the light changes at 3 km, the baked ground shows a pattern of dots; cause not found.
