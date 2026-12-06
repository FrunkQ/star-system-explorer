# GU2: the baked ground (ground up close)

Design: `SSE4-ground-up-close-design.md` section 3.2 (project files `sse4/designs/`; it enters `handover/design/` with
the first GU code PR to land), accepted by Alex 5 Dec 2026 22:48 UTC. Thread "Build detailed ground down to
centimetres". Renderer only: no kernel change, no golden change.

## What it does

Land used to stand on the kernel's ground with four octaves of value noise (`decoration()` in `surface-patch.ts`) on a
fixed 401-point mesh over 4 km. Now True and Wireframe stand on **a clipmap of baked levels round the eye**:

- **Level 0 is the kernel's ground, sample for sample** (its tiles at the near level, the fact floor, about 80 m).
  Each finer level halves the spacing, down to about 2 cm (13 levels at 76 m on the ultra tier).
- **Each level is baked from the one above**: the parent smoothed to the half points (Catmull-Rom, weights -1/16 and
  9/16, exact in binary) plus that level's own bump per node, sized from the site's roughness by the Hurst exponent of
  the ground's material, damped on steep ground and on loose ground near its angle of repose.
- **Keyed to place by whole numbers**: a node is (face, level, i, j) on the cube face; its bump comes from lowbias32
  folded over that key with the body's address (`place-noise.ts`). The kernel's ground character read (GU3) folds keys
  the same way; both test the same vectors. A node's height is a pure function of the kernel's samples and its key, so
  it is the same bit for bit whichever way the eye walked up (a test that walks two ways and compares every node).
- **Never moves a fact**: a node on a parent node takes minus the tent-weighted sum of its neighbours' bumps (the
  lifting scheme's update step), so each level weighs nothing over its parent's footprint. Read back level by level
  to the kernel's spacing, the drawn ground is the kernel's to within 15 cm against bumps of ±1.85 m (it strays 1.0 to
  1.6 m with the update step taken out; both seen).
- **A missing number draws nothing**: no site roughness, no bumps (a test).
- **The mesh** is one grid (n × n nodes, n odd) stored once and drawn for every level (`gpu-ground.ts`), lifted in
  the vertex stage from one array texture of all levels' heights (32-bit, minus a base per level). Placed in the eye's
  frame by a second-order expansion worked in doubles each frame (under 4 cm off at 10 km; a test). Near each level's
  edge it eases to the parent's ground (Losasso and Hoppe 2004); inside the finer level's square it collapses to a
  point and its fragments are discarded.
- **Shadows and sky**: per vertex, a march toward the sun over this and coarser levels gives the ground's own horizon,
  with the shadow's edge as soft as the star's disc; four short marches give how much sky a point sees.
- **Walking** stands on the drawn ground (`GroundClipmap.heightAt`). Lava tube openings (TRUE6) are cut into what is
  drawn and walked on, after the bake.
- The 3D diagram draws the kernel's ground alone (contoured), as before. The sea is its own surface over the baked
  floor in True, so the shore is where the two meet.
- The ground note says how far down is drawn and from what ("Finer, down to 2 cm round the eye, is drawn from the
  site's roughness and its rock ... (13 levels, 1.68 million triangles)").

## Measured (cloud container, Node 22, one core; WebGL2 headless for the pictures)

| Tier | Nodes a side | Levels at 76 m | Finest | Triangles | Memory (heights, look, grid) | First fill | Walking | Drone at 14 m/s |
|---|---|---|---|---|---|---|---|---|
| ultra | 255 | 13 | 1.9 cm | 1.68 M | 6.5 MB | 122 ms | 0.09 ms a frame | 0.6 ms a frame |
| high | 159 | 13 | 1.9 cm | 0.65 M | 2.5 MB | 30 ms | 0.05 ms | 0.3 ms |
| basic (and phones) | 95 | 10 | 15 cm | 0.18 M | 0.8 MB | 11 ms | 0.01 ms | 0.07 ms |

The first fill is spread over frames: one whole level a frame at most, coarse first, so the ground shows at once and
sharpens over about a dozen frames on ultra. Memory is not the limit; the design's estimates hold (1.5 M / 0.6 M /
0.15 M triangles, about 10 MB). **Not measured: the GPU's frame time** (the vertex stage reads up to about 70 texels a
vertex for shadows and sky on ultra). That needs a real GPU (Alex's PC); the march lengths per tier are in
`GROUND_MARCH` and are the first thing to turn down if it is slow. Speed targets are soft.

## Files

`packages/renderer/src/place-noise.ts`, `ground-clipmap.ts`, `gpu-ground.ts` (new); `gpu-surface.ts` (`setGround`,
`groundStats`, `SurfaceMesh.looks`, and an aerial-perspective helper that GU1 replaces with its `throughAir`);
`surface-patch.ts` (`decoration()` removed, `wetOnly` added); `packages/views/surface/src/Surface.svelte` (the meshes,
`groundAt`, the ground note, `data-ground-levels`); `tests/ui/surface.e2e.mjs` (the note and the levels);
`packages/renderer/test/ground-clipmap.test.ts`; part 2: `packages/renderer/src/ground-landforms.ts`,
`packages/renderer/test/ground-landforms.test.ts`. Fudge rows "Baked ground: ..." (four); citations section "Baked
ground (GU2)" in `docs/citations/light-reference.md` (metadata unverified: Crossref unreachable from the container).

## Screens

Project files `sse4/handover-screens/GU2-screens/` (headless WebGL2, sample Earth inland at 10.5° N 76° E, basic
tier): eye level at midday, looking down, at the feet, dusk shadows, the lander in the morning, wireframe from a drone
and looking down. Picture judgements wait for GU4 (materials), per Alex's "picture judgements wait".

## Part 2: the kernel's ground character and landforms (6 Dec 2026)

After GU3 (PR 1000) the baked ground reads `read_ground_character`:

- **Per-sample bumps.** Land asks for the character of the clip tiles (packed, 16 a read) in the background after
  landing, then makes the clipmap again from it. Each level-0 node takes its own sample's `roughness_mm` (capped at
  5% of the spacing as before) and `hurst_pct`; a sample the kernel leaves without roughness (under a liquid) draws
  no bumps; a node with no tile read falls back to the site's roughness and the material table. The size factor
  2^(−kH) is a table of 101 values a level, so the bake loops still use only additions and multiplications. Same
  numbers, same ground: a kernel saying 3 m and Hurst 0.70 bakes bit for bit what the site-wide 3 m did on basalt (a
  test).
- **Landforms stamped.** The same read with `site` (radius 2500 m, smallest 5 m) gives the landform table's
  features below the floor, each placed by the kernel's keyed draw. `ground-landforms.ts` draws them with the
  kernel's own profiles (a TS copy of `landforms::profile`, tested at fixed points). A stamp is kept in its own array
  per level (`lf`, 32-bit) and added to what is drawn, walked on and shadowed; the next level's bake never reads it,
  so the detail still weighs nothing over the kernel's ground (a test: the chain is bit-equal with and without
  stamps). A level draws a feature from 3 nodes across it, whole from 6, so features fade in with distance rather
  than pop. Stamps are summed in feature order, so they are the same whichever way the eye walked (a test).
- Kernel cost (Node, Mars and Moon fixtures, the survey cached): the site's landforms 240 ms at 5 m (2 m would visit
  more cells than the read allows, 276k to 318k against 200k); 16 packed tiles 80 ms. About 28 to 33 features in the
  2.5 km window (Mars: blowouts and fault scarps; Moon: scree aprons, a landslide scar, secondary chains).
- Bake cost (ultra, 255 nodes, 13 levels, 40 features): first fill 106 ms (was 128 without character), walking
  0.12 ms a frame (was 0.09). Memory: one 32-bit stamp per node per level, 3.4 MB on ultra.
- The ground note now says the finer ground is drawn from the kernel's ground character sample by sample and how
  many landforms are stamped; `data-ground-landforms` carries the count; `surface.e2e.mjs` waits for it.

Real GPU (AC-ProArt, RTX 4070 laptop, Chrome on WebGPU, 6 Dec, PR 1002 at 5d1342d, Mars at 42.70, -139.19): the
GPU keeps up on every tier. requestAnimationFrame medians were 18.0 ms (the 55 Hz display) standing, walking and in
the drone; GPU time per frame was 24 to 36 ms median, overlapping frames. High drew 12 levels (4 cm, 0.6 million
triangles), Basic 11 levels (8 cm, 0.19 million), the drone 7 levels (1 m). The character and 30 to 32 landforms
landed about 0.2 s after True with no hitch. Two problems lie outside this package:
- Main-thread stalls of 100 to 1100 ms, several every 10 s, come from the globe's True face being rebuilt behind
  Land (stirred-folds-runner, readTrueFace/detailGiant). They drop the governor to Basic when walking, so the finest
  levels go undrawn.
- Land's plan (`land-true.json`) has no gpu-ultra tier, so the ultra clipmap is never built.
Screens: `sse4/handover-screens/GU2-screens/gpu-*` on the PC's project files.

Known: the landform read's window does not follow a long walk (it is read once round the landing, 2.5 km, which
covers the 1.9 km walk and the levels fine enough to draw a 5 m feature). Profiles that call `tanh` and `exp` (step,
mound, ring) can differ by a last bit between JavaScript engines; the bumps themselves stay exact.

## Part 3: running rivers (6 Dec 2026)

GU3c (PR 1004, the landform thread) added `rivers` to the site read: each a downstream line of vertices with the
water's surface `z_m`, the floor `bank_m`, the water now (`width_m`, `depth_m`), the bankfull channel
(`channel_width_m`, `channel_depth_m`), speed and heading. Split agreed: the kernel side there, all drawing here.

- **Channels carved** (`ground-rivers.ts` `RiverCarves`): per node, the lowest any nearby segment lets the ground
  stand: a parabolic bed from z − depth at the centre up to the bankfull top at the channel's edge, then banks at
  `RIVER_BANK_SLOPE` 0.5 until they meet the ground. The carve goes into the same per-level stamp array as the
  landforms (after them), at every level including level 0, so the chain is untouched (a test) and a level carves a
  channel from 3 nodes across, whole from 6. Where the floor climbs along the line and the water holds level, the
  channel is cut down from the banks as GU3 asked.
- **Water** (`riverMesh`): a ribbon at the surface, 1.1 times the water's width so the drawn banks make the shore,
  marked wet so the sea's shading draws it (Fresnel, sky, glint, the liquid's body). Each vertex carries the heading
  and speed: two short ripple trains either side of the flow are carried downstream at the kernel's speed
  (`RIVER_RIPPLES`), and froth follows the Froude number (none below 0.6, up to 40% from 1.2; `riverFroth`). A frozen
  river is a dry white ribbon of ice; a dry bed has only its channel. The flow's clock is the sea's.
- **Walk**: on a river's water or ice the walk stands on its surface (`riverWaterAt`), not the bed.
- The ground note names the rivers carved and whether their water runs; `data-ground-rivers` counts them.
- Fudge rows: "Baked ground: river bank slope", "river ripples", "river froth".

Known: the dry bed's material is the ground's own (GU4 gives beds their grain); rivers wider than the floor are not
yet water cover in the kernel's tiles, so the far mesh beyond the baked ground shows no river.

## Next

- GU4 materials on the levels (the look texture is level 0's reflectance today).
- A real-GPU frame time on the three tiers.
