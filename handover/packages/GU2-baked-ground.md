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
`packages/renderer/test/ground-clipmap.test.ts`. Fudge rows "Baked ground: ..." (four); citations section "Baked
ground (GU2)" in `docs/citations/light-reference.md` (metadata unverified: Crossref unreachable from the container).

## Screens

Project files `sse4/handover-screens/GU2-screens/` (headless WebGL2, sample Earth inland at 10.5° N 76° E, basic
tier): eye level at midday, looking down, at the feet, dusk shadows, the lander in the morning, wireframe from a drone
and looking down. Picture judgements wait for GU4 (materials), per Alex's "picture judgements wait".

## Next

- GU3's `read_ground_character` per sample (roughness, Hurst, loose layer) in place of the site-wide roughness and
  the material table; its landform rows below the floor stamped in the bake (shapes from `landforms::profile`).
- GU4 materials on the levels (the look texture is level 0's reflectance today).
- A real-GPU frame time on the three tiers.
