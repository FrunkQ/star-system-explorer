# GU4 Ground materials and GU5 rocks (package L2)

Thread "Build ground materials and rocks" (6 Dec 2026), package L2 of the photoreal ladder audit (project files
`sse4/audits/photoreal-ladder-2026-12-06.md`). Design `design/SSE4-ground-up-close-design.md` sections 3.3 and 3.4.
Follows GU2 (`packages/GU2-baked-ground.md`) and GU3 (`packages/GU3-ground-character.md`). Renderer only: no kernel,
pack or golden change.

## What it does
- **Materials (GU4).** `packages/renderer/src/ground-materials.ts`.
  - A kit of 16 generated structures (dust, rippled sand, gravel lag, angular rubble, blocky and ropy lava, jointed
    bedrock, layered sediment, cracked mud, hard ice, firn and snow, salt crust, pitted regolith, crust, soil and
    litter, living mat), 128² each, periodic. Each texel holds rank-equalised height, slope and openness to the sky.
    Made on the CPU a few rows a frame (`KitMaker`, 2.5 ms a frame), only the structures the ground in view uses.
  - A recipe per level-0 node from the kernel's ground character (material, crack, bedform and its direction,
    grain, rock share, snow, dust): two structures with a height blend, their repeat widths, and an overlay
    (snow, or dust where there is air) that fills hollows first so its area is the kernel's share exactly.
  - Light: Lommel–Seeliger share for dusty ground, a Hapke-form opposition surge normalised at 45° phase (so the
    ground never averages brighter than the kernel's albedo), and a gloss lobe for ice and salt. Openness darkens
    sky light in hollows.
  - Colour is always the kernel's albedo per node through the lens. Nothing in the kit carries colour.
- **Rocks (GU5).** `packages/renderer/src/ground-rocks.ts`, `gpu-rocks.ts`.
  - Golombek and Rapp's law F(D) = k e^(−qD), with the kernel's rock share k and largest block (the same law as
    `crates/sse-surface/src/ground.rs`). Class c lives on clipmap cell level c: rocks a sixth to a third of a cell
    across, at most one a cell, kept with probability λ (the law's count in that band per cell). The draw is keyed
    to place by whole numbers (seed, salt ROCK, face, c, i, j), so a rock is the same on every screen.
  - Shape: superellipse footprint (power 2, 4 or 6), facing, stand height and roundness from the era and slope.
  - Stamped into the ground's height at levels with three or more nodes across it, so every rock casts the
    ground's horizon shadow. Near the eye (ultra 12,000, high 3,000, phone tier none) they are also drawn as
    instanced shapes lit by the same `GroundLight`, one class placed a frame.
  - Openings (caves) are respected: no rock is placed or drawn in a cut.
- **Rock record, agreed with "Build the one collapse engine".** Id `rock@face.c.i.j`, address
  `feature:rock@face.c.i.j`, a "stock: none" scenery level. Kept facts when the engine keeps one: rock.d_m, a_m,
  b_m, h_m, facing (cos, sin), power, shape. No promote path here: GU9 becomes the engine's keep op, with a Rust
  mirror plug-in `ground.rocks.golombek` that must match the pinned vectors in `test/ground-rocks.test.ts`.

## Found and fixed
- **Ground character was never read by the bake on main.** Character tiles arrive at 32 samples a side and clip
  tiles at 256, and the bake matched only equal sizes, so every site fell back to the site-wide roughness (4 m cap,
  crumpled ground) and no kernel numbers. The bake now reads the coarser sample that covers each node (test in
  `ground-rocks.test.ts`, "coarse character tiles").

- **Straight ridge lines on smooth ground (GU2's shader, on main too).** `wrap` in gpu-ground.ts took whole node
  numbers into the texture by v − floor(v / n)·n; in single precision n / n can come out just under 1, so the wrap
  returned n and `textureLoad` read off the texture (0). Each level got a crease along one column and one row; the
  levels' creases line up into long straight lines, hidden on main by the crumpled ground. Found by colouring each
  level and flattening normals (the lines went with the normals while the heights sent to the GPU matched the
  processor's exactly). Fixed by rounding before the floor.
- **Rocks darker than the dust beside them.** Rocks were lit by a plain matt law while the ground used the dusty law
  and the surge. Both now use one shader function (`sunReflect` in gpu-ground.ts), rocks with a rock structure's
  numbers (angular rubble, jointed bedrock, gravel lag by shape). The dusty law itself had one cosine too many:
  Lommel-Seeliger radiance goes as μ0 / (μ0 + μ), so its ratio to Lambert (which already carries μ0) is
  1 / (μ0 + μ), not 2 μ0 / (μ0 + μ); the old form dimmed dusty ground under a low sun. Matched to Lambert at the
  stated reference geometry (`LS_REFERENCE`, sun 45° from the zenith seen from above); a test pins the μ0 law.
  What is left of the difference is real: faces turned from the sun, and one kernel colour for rock and dust alike
  (rock mineral colour waits on rock columns, S9).

- **Rocks lit after sunset (seen on the PC).** Two causes. The rocks' colour and sunlight share were given to the
  shader as BufferAttributes; `instancedDynamicBufferAttribute` copies such an attribute's array into a buffer of its
  own, so `needsUpdate` never reached the GPU and the first values stayed for good. They are now passed as
  `InstancedInterleavedBuffer`s. And the rocks are lit again one size class a frame, but Land stopped drawing once the
  ground was sharp, so classes waited; `groundStats().busy` now keeps the view drawing until every class is done.
  The rocks' sunlight also follows the ground's own rule now: a march out past a kilometre with the world's curve
  taken off and the sun's disc as the soft edge, so a sun under the horizon lights no rock.

## Costs (node, this cloud machine)
- Rock placement near the eye, all classes: 7 to 8 ms, spread one class a frame (about 1 ms a frame).
- Walking (stamp refresh): 0.27 ms a frame. First fill of the whole clipmap with rocks: 105 to 163 ms.
- Kit: about 22 ms for all 16 at once, now 2.5 ms a frame for the ones in view.
- GPU frame time not measured (needs Alex's PC).

## Honest gaps
- Rock and dust share one kernel colour per node; mineral colour waits on S9.
- Phone tier draws no rock shapes (stamps only). GU5b landing marks and the GU4.1 bushes slot are not done.
- Sky black in some shots: GU1 (PR 999) not yet on main.
- Real GPU (AC-ProArt, RTX 4070, Chrome on WebGPU, 6 Dec, head 37978b2 against main e1517770, Mars 22.18 N
  50.38 W and Sahara 23.14 N 12.74 E): materials and rocks cost nothing measurable. With High held while walking the
  ground took 3 to 4 ms of GPU a frame on both builds (144 and 102 rocks drawn); frames stayed at the panel's 18 ms.
  As the app runs, walking drops the governor to Basic (no rock shapes) on main too: it is fed the time between
  frames, and a 55 Hz panel's 18 ms always looks over High's 16.7 ms budget. Outside this package: a budget that
  follows the display's refresh would fix it. Mars at dusk reads brighter than at midday (the eye's exposure; GU1).
  Fixed here at the coordinator's ask: renderer `display-refresh.ts` measures the screen's refresh once a session
  (lower quartile of 40 empty animation frames, jitter to the upper quartile) and `TrueRun` judges frame times
  against the larger of the tier's budget and one refresh plus jitter (`judgedBudget`). Budgets are unchanged; a
  frame that misses a refresh (twice the interval) still steps down. Applies to every True view (Land, System).
  Not re-measured on the PC. Known: a window moved to another screen keeps the first screen's refresh.
  Screens on the PC's project files `sse4/handover-screens/L2-screens/` (`main/`, `high/`, `high-main/`).

## Screens
Project files `sse4/handover-screens/L2-screens/` (headless Chromium, WebGL2, high tier forced for the shot):
Mars 22.15 N 49.98 W and Sahara 22.71 N 13.10 E, eye level, looking down, at the feet, low sun.

## Fudges
`gu4-ground-recipe-rules`, `gu4-reflectance-model`, `gu4-structure-kit`, `gu5-rock-classes`,
`gu5-rock-shape-age-slope` (register `docs/fudges/0260-light-rendering-and-sound-1-fudges/`).

## Status row (for `status/ground-up-close.md` once PR 999 puts it on main)
"GU4 + GU5 | done (L2, 6 Dec): generated structure kit and recipes from ground character, colour from the kernel's
reflectance; Golombek–Rapp rocks keyed to place, stamped and drawn near the eye; record agreed with the collapse
engine | packages/GU4-GU5-ground-materials-and-rocks.md"

## Follow-up (9 to 10 Dec)
- Liquids from their own optics (Alex 6 Dec, "Liquid may not be blue!"): the surface record carries `sea` (the
  kernel's sea optics for the world's liquid, sea.rs, only when tiles are asked); renderer `liquid-optics.ts`, ui-contract
  `liquidBody`/`liquidSurface` colour a sea, lake or river body from absorption and the floor through it. A liquid the
  reference sheet has no optics for draws clear (fudge `liquid-clear-without-optics`; liquid CH4 visible optics were not
  found in usable form). Magma unchanged.
- Residual stamps: the kernel's GU3b stamps (site read `landforms.stamped`) drawn as exact profile less the Catmull-Rom
  of the profile at the level-0 nodes, so big craters, cones and scarps keep their crest on Land.
- Hapke 1984 macroscopic roughness in `sunReflect` (`rough_deg` per structure, normalised at sun 45 degrees, view from
  the zenith; fudge `gu4-roughness-angles`): rough ground darkens at low sun.
- Walls (Alex 9 Dec 16:25, procedural faces on cliffs "and generally any plane surface"): |n.z| < `WALL_NZ` projects
  along and up the wall; a rock face by ground kind (`CLIFF_OF`: bedded cliff, columnar joints, fractured face), talus
  rubble between `WALL_NZ` and `TALUS_NZ`; middle-distance read 53 times larger and zero-mean patchy brightness
  (`MID_VARY`) between kernel samples (fudge rows in `gu4-walls-pictures`). Hex tiling of the near reads (Mikkelsen 2022).
- Kernel `sand` channel (from "Draw rays, caps and marks", when it lands) read as rippled sand at its share.
- `ground-beds.ts`: the kernel's `ground::bed_at` mirrored (pinned vectors), shared with caves for ledges and undercuts.
- Hooks for the one lighting system (LT2): `GroundLight.sunVis` and `bounce`, used by ground and rocks.
- Not judged on a real GPU yet: headless WebGL2 draws only two levels. Screens `L2-screens/followup-headless/`.
- Next, from "Research next-level procedural ground" (project file `sse4/audits/procedural-ground-research-2026-12-09.md`):
  ledges and wall bands from the rock-layer channels, mixture parts in their own colours, per-texel horizon angles,
  an erosion filter in the bake, kit resolution.
