# SSE4 one render engine across every level (track UR)

Status: **accepted by Alex 18 Dec 2026 18:19** ("1-5 yes. 6 hold for now"), thread "Design one render engine across all levels" (Fable, design only, no code). Read from main `a9176f4b`. Section 14 (one frame round the one view) was added the same evening from his follow-on ask and has its own questions. This file enters the repo with the first code built to it (no documents-only pull request).

Alex's ask (18 Dec 2026, five messages): the cosmic web still reads as scattered stars and the Grand Zoom's blends are not working; "can we use that exact same process [the one collapse engine] in the visualization... one smooth drill down through any portion of our galaxy as it collapses and works ahead"; "can we unify our render engine? Co-opting systems between levels like Nebula and Galactic Glow being the same thing mechanically"; "we can just work on one set of efficiencies"; "at the moment we're loading another engine effectively whilst playing with the existing one. That was never going to work"; pre-caching where the user is heading is "a tuning thought later on"; "no drastic hurry... Working the collapse engine and the renderer together coherently".

## 1. The short answer

Yes. The picture can follow the same parent-to-child chain the kernel already has, and doing so removes more than it adds.

- **One stage, one device, one camera** for the whole continuous space from the web to the ground. Levels stop being separate views that are cross-faded. They become depths in one tree that the one camera moves through.
- **One scene tree keyed by address.** Each node (a web cell, a halo, a galaxy, a ring, a star cell, a star, a world, a ground tile) carries its place in its parent, its size, and a summary of its light. A node is drawn as its summary until it is big enough on screen to deserve more, then its children take over.
- **The hand-down conserves light.** A parent's summary carries the same light as the sum of its children, so when children fade in and the summary fades out the brightness does not jump. Place and scale cannot disagree either, because it is one object at one address under one camera, not two pictures aimed at the same target.
- **The collapse step and the refinement step are the same step.** Statistical in the kernel is a soft glow on screen. Specific in the kernel is points and discs on screen. Resolving a cell turns its glow into its stars with the same total light.
- **Five drawing mechanisms and one finish** do every level (section 5). Nebula glow, galaxy glow, the web's filaments, a comet's coma and the star sky are all the first of them.
- **One loader, one store, one quality knob.** One list of what the picture wants next, filled in order of how much it matters on screen. One threshold (how many pixels before a node refines) is the speed dial for every level at once.

What is true today, checked in the code:

- Each level's view opens its own renderer on its own canvas (`renderer/src/stage/device.ts` `openDevice`, called per stage; 15 `createStage` callers). The journey player stacks those canvases and fades one over another by CSS opacity (`shell/src/journey/Journey.svelte`, fudge GZ-F1), and dips through the page's ground when the chart room changes screen (GZ-F1b). So at every join two engines run at once and the second is still starting. Alex's reading is exact.
- "Galaxies nearby" is not a 3D picture at all: `views/cluster-map/src/Nearby.svelte` is an SVG chart. "Local stars" is a held rung with no view (`ui-contract/src/approach.ts` `STARS_HELD`).
- Each level has its own length unit, its own brightness rule and its own reads with a private cache. The web sets brightness against its brightest galaxy; the galaxy is painted on the processor into 8-bit pictures (`galaxy-true.ts`); only the system and below go through the camera's real exposure (`finish.ts`). Brightness therefore cannot match across a join except by hand.
- The collapse engine (`crates/sse-resolve`) carries three level rows: `star`, `place` and `vent` (`packs/base-cosmos/levels.json`, `packs/base-surface/levels.json`). Haloes, galaxies, systems, small bodies, landforms and rocks still use their own code. But every level already has an address and a place in its parent, and `place_chain` (GZ2) already gives position, velocity, size and orientation per rung.
- Level of detail by address already exists three times below the world: the texture ladder (`texture-ladder.ts`, faces sized to the disc's pixels), the ground clipmap (`ground-clipmap.ts`, nodes keyed face, level, i, j) and the wants note (`ground-wants.ts`, the picture says what it needs and a reader fetches it). Nothing above the world has it. This design is those three ideas made general and carried to the top.

## 2. The one scene: a tree of nodes keyed by address

A **node** is one address in the chain. The renderer knows nothing about "galaxy" or "nebula" as code paths. It knows nodes.

| Field | What it is | Where it comes from |
|---|---|---|
| `address` | The thing's address (`sse_core::Address`); the node's identity on every device | The chain |
| `frame` | Position, orientation and velocity in the parent's frame, SI, f64 | `place_chain` today, made general (section 6) |
| `extent_m` | Natural radius | Kernel |
| `summary` | The node's light when unresolved: flux per band, colour, and a shape (three axes and an orientation), plus whether it is statistical or specific | Kernel (section 6) |
| `how` | The honesty mark the collapse engine already keeps (drawn, kept, authored, catalogued) | `Thing` record |
| `draws` | Which mechanism draws it when resolved, with its payload (emitters, a body, ground tiles, a mesh) | A level's `look` (section 6) |
| `children` | Addresses of its children at a named detail, each with frame, extent and summary | One read (section 6) |

Depths of the tree, top down. The names are today's; nothing new is invented:

`u` (universe) → web cell → halo → galaxy → ring → star cell (and the cell tree's own halvings) → star or system → body → cube face tile (level, i, j) → ground node → feature (crater, cave, rock, place).

Rules of the tree:

1. **Always a picture.** A node with no children yet is drawn as its summary. A read that is late never holds the camera and never leaves a hole; the parent simply stays a little longer. This replaces "the journey holds before its seam".
2. **Refine by pixels.** Each frame one walk from the root decides, per node, from its projected size: draw the summary, or ask for and draw the children. The threshold is one number in pixels (section 8).
3. **Conserved hand-down.** Over a band of sizes round the threshold the children are drawn at weight w and the summary at 1 − w. Both carry the same light, so the total is constant.
4. **Nothing specific is drawn that the kernel has not made specific.** An unresolved cell is a smooth glow, never invented stars. When the kernel resolves it, its real stars appear. Decoration below the fact floor stays where it is today (the detail ladder and the ground's keyed bumps) and stays marked as such.
5. **Camera-relative, as now.** Positions are summed along the tree path in f64 and the camera's offset subtracted before anything is narrowed to float32 (`frames.ts`, rendering rule 3). The tree is that rule's natural home: today each view builds its own small tree.

## 3. One camera

One pose for everything: an **anchor** (an address), an offset in the anchor's frame (f64), an orientation, and the lens and exposure the camera bar already has.

- Zooming is moving toward a target on a log scale of distance. As the camera closes in, the anchor steps down to the deepest node that contains it, so numbers stay small.
- A journey (`journey.ts`) becomes a path of poses through the one space: where the camera is and what it aims at over time. It no longer says which layer is how opaque. Stops, "Go on", "Back up" and the place line keep working, because a rung is now just a named distance from the target.
- Free movement at any depth is the same code as the Grand Zoom. The zoom is a scripted path, nothing more.
- Orientation is carried down the chain (each frame's orientation in its parent), so "up" does not flip at a join.
- Depth: the far, glowing things are added light and need no depth; solid things near the camera do. The builder measures two options and keeps the cheaper: a logarithmic depth buffer for the whole stage (the ground already uses one, `SURFACE_DEVICE`), or two buckets per frame (far light without depth, near solids with it).

## 4. One light and one exposure

Everything on the stage is in physical light, linear, drawn into the finish's half-float picture: luminance in cd/m² for anything with a size on screen, flux at the camera for anything smaller than a pixel. No level sets its own gain. The finish's one meter and the camera bar decide what the picture shows.

This is also Alex's "mythical camera" made real at every depth, not only the web. As the camera falls from the web to a sunlit world the auto exposure runs from decades to a thousandth of a second, and the bar can say so the whole way down. Past 30 s the bar reads the time (as the web thread chose), since "25 years" is the number people can feel.

One star colour (the Planck and CIE family, already the kernel's `colour_of`) for every point and glow, ending the three families the third-pass read found.

## 5. The shared drawing mechanisms

Five mechanisms and the finish. Each exists in some form today; the work is making each the only one of its kind.

| Mechanism | What it draws | Replaces (file, where checked) |
|---|---|---|
| **Light**: soft emitters and points in physical units. An emitter has a position, three axes, a colour and a luminance; below a pixel it is drawn as a point of the same flux. An absorbing kind (optical depth) for dust. Drawn at reduced resolution as a quality knob | The web's filaments; a galaxy at every distance (one tilted ellipse, then ring and arm clouds, bulge, star-forming knots, dust lanes); galaxies nearby; nebulae near and far; a comet's coma and tails; belt and ring haze; jets, winds and hot spots; every star seen as a point, including the whole sky | Web `dots`, `webLights`, `webGlow` (`web-cube.ts`); galaxy `sheets` and bulge `glows` and the processor painters `galaxy-true.ts` (365 lines) and `galaxy-types.ts` (196); `star-shells.ts` (193, a 160-step march on the processor); `comaPicture` and belt haze dots in System 3D; the two star-sky pipelines (`sky.ts` `drawSky`, `stars-behind.ts`, `space-behind.ts`) and the dome's galaxy and nebula bake (`sky-dome.ts`); the `sheets`, `glows` and light-carrying `dots` fields of `GpuDraw` |
| **Body**: a sphere with its face pictures by the texture ladder, air, clouds, rings, aurora, shade. A star's disc is the same item shining by its own light | Worlds, moons, stars up close, small bodies | Already one since the world stage (STG2). Kept. Its face ladder becomes tree depths, not a side system |
| **Ground**: the clipmap, solids, rocks and landforms round the eye | The surface from low orbit to standing height | Already one module family, but on its own device and screen (`Surface.svelte`, `GoDown.svelte`). Becomes the body node's deepest children on the one stage |
| **Mesh**: built things | Ships, stations, megastructures, landers | The ship, station and builder layers' own devices. The Shipyard editor keeps its own stage |
| **Lines**: orbits, grids, labels' anchors, the Wireframe looks | Charts in 3D and the HUD | Already shared (`wire-look.ts`, `rings`, `lines`). A look stays a field of the scene |
| **Finish**: glare, exposure, tone map, rest sharpening | Every True picture | Already one (`finish.ts`). Kept |

One more shared piece, a cache and not a mechanism: the **far picture**. Everything too far to change as the camera moves a little (other galaxies from inside ours, the far star field from a world) is drawn once into a cube picture round the camera and reused until the camera has moved far enough to matter. That is what `sky-dome.ts` and the kept sky do today for one case each. The black hole's lensing pass and the ground's sky read this one cube.

So, to Alex's example: nebula glow and galactic glow become the same thing mechanically. So do the web, the coma and the sky.

What moves out of TypeScript on the way: the galaxy's light physics (Kennicutt's law, mass-to-light ratios, extinction), written three times in the renderer today (`galaxy-true.ts`, `galaxy-types.ts`, `web-cube.ts`), becomes the kernel's `summary` and emitters, in blocks, once.

## 6. What the collapse engine must cover, and in what order

The renderer needs three things from every level. None requires the level to be fully on `sse-resolve` first.

1. **A summary that closes.** Each node's light is the expected light of its children. When children are resolved, their sum is within a stated tolerance of the summary. This is the engine's existing `stock` idea applied to light (`stock.type: expected`, as the `star` row already has for mass, tolerance 0.08), and it gets the engine's existing harness test (closure, the two ends).
2. **Children by region and detail, quickly.** "The children of this address at this detail" in small asks (tens of milliseconds, not seconds), keyed so the answer is the same on every device and in any order.
3. **In-between nodes are things too.** The star count tree (`star_tree.rs`) already splits an expected number down through halvings of a cell. Those in-between nodes, each with its expected count and light, are exactly a level-of-detail tree. Keeping them addressable is what makes the star field refine smoothly and what makes a cull possible (below).

The interface is one read, `scene_node {address, detail}`, answering the record of section 2 with arrays on the binary lane (OT2). Each level row in `levels.json` gains a `look`: how its summary is formed, which mechanism draws it resolved, and its refine threshold. A new level then declares its picture in the pack and writes no renderer code, the same way it writes no keeper or pin type today.

**How to get there without waiting for the whole engine.** Each level first gets a thin adapter that answers `scene_node` from today's code (`web_cube` and `web_light`, `halo_cell`, `galaxy_chart`, `star_cell`, the system read, `surface_tiles`). As a level moves onto the engine (track R), its adapter is deleted and the engine's generic answer takes over. The renderer never knows which is behind the read.

**Order for the engine, by what the picture needs.** The R plan's order was stars, rocks, landforms, belts, systems, then haloes and galaxies last. For the picture the top matters first, because the worst joins are there and because every lower level needs a parent with a light budget to draw from:

| Step | Engine work | Why now |
|---|---|---|
| E1 | `scene_node` over adapters for web, halo, galaxy; light summaries from `web_light` and the galaxy's rings; closure tests | Lets the top three levels become one picture. New read, own golden area, nothing existing moves |
| E2 | Haloes and galaxies as level rows (the R plan's R6, pulled forward) | Top-down: the galaxy becomes a kept thing with a light budget its rings and cells draw on |
| E3 | Star cells and the count tree's in-between nodes addressable, with expected light; stars through time (R1) | Gives "Local stars" a picture, makes the sky a walk of the tree, and removes the reason that rung is held |
| E4 | Star to system and worlds through the one Pin (R5) | The system and its bodies as nodes with no special door |
| E5 | Belts and small bodies (R4), then rocks, landforms, caves (R2, R3) as already planned | They map straight onto Light (belts) and Ground (the rest) |

**The sky star read (measured, and the fix).** The PC measurement thread profiled it on 18 Dec: 54.6 s in the native kernel, 53.4 s of it the walk, dust and photometry about 2 s. The walk draws 516,000 candidate stars to keep 21,000. The count tree (`star_tree.rs`) already walks only the branches whose class could be visible, but a class is searched out to where its brightest possible member reaches the limit, so about 88% of the stars drawn are too faint before dust is even read (class 5 alone: 173,000 stars out to 275 pc, 19 s). The search is the cost.

The fix is the same structure the picture needs, so it is designed once here:

1. **Brightness becomes a depth of the tree.** Today a block's count is split among its eight children by a keyed multinomial in proportion to their expected numbers. Add the same kind of split along luminosity: a class's count in a node is split into narrow brightness bands (about half a magnitude each) by a keyed multinomial in proportion to each band's expected share from the same initial mass function and star formation history quadrature. Splitting a Poisson count this way keeps each band an independent Poisson count, the property the tree already relies on, so the statistics are unchanged.
2. **A walk opens a node's band only if that band's top could pass the limit at the node's nearest point.** With half-magnitude bands the volume searched for nothing is at most about twice the volume that holds the kept stars, against about 25 times today. My estimate, not measured: 40,000 to 50,000 draws in place of 516,000, so about 4 to 5 s cold at today's 92 microseconds a star.
3. **Every node and band has an expected light** (expected count times the band's mean luminosity). That is the node's summary for the Light mechanism: the unresolved glow of a cell, ring or whole galaxy comes from the same numbers the stars are drawn from, which is the closure of point 1 above.
4. **Answers are kept per cell and band, not per observer**, in the kept-results store under a byte budget. A camera that moves a few parsecs reuses nearly everything; the measurement thread's "keep drawn cells" option (100 MB or more) becomes the ordinary node store with its oldest-dumped rule.
5. **A star's draw is conditioned on its band**, as it is conditioned on its class today (keyed rejection). This changes which particular filler stars exist: the whole drawn star field is drawn again once (the `star` row's key version goes from 2 to 3). Kept stars (named, visited, scanned, edited), catalogue stars and hand-placed systems do not move, because they are records, not draws. This is a deliberate core golden change and is now part of question 5.

The other heavy reads the measurement found fall to the same design: `sky_glow` (7 to 8 s) is replaced by the far picture built from node summaries; the web slice's 11 MB reply and the 4 to 5 s halo and galaxy reads become small `scene_node` asks on the binary lane.

**Kept results.** Node answers go in the one kept-results store (KR2) under the address, the detail and the state's epoch, with the "timeframe relevance" Alex asked for. A warm start then has the top of the tree at once. Identity stays in the chronicle; the picture's working is only cached.

## 7. How a level hands down

One object changes how it is drawn; nothing is swapped for a different picture.

| What must match | How it matches |
|---|---|
| Place | The child's frame is in the parent's frame. The galaxy that was one glow is the same node whose rings appear. No second picture to line up |
| Scale | One camera with a real lens, one unit (metres). True never enlarges things to be readable; the charts may |
| Brightness | The summary equals the children's light, and there is one exposure. The cross-dissolve weight moves light from one to the other without changing the total |
| Shape | The summary has axes and an orientation, so a galaxy as one emitter is already a tilted ellipse the size of its disc |
| Colour | One star colour family and the kernel's band fluxes at every depth |
| Orientation | Frames carry orientation in their parent, and the camera's up is carried through |
| Missing data | The parent stays. No hold line, no half-fade, no dip through the page |

Acceptance is the blends thread's frame-by-frame film, turned into checks with absolute numbers: across every hand-down the target stays within a few pixels of where the frame before put it, and the metered light of the picture changes by less than a set fraction per frame. Each check is first run against the old stacked player and seen to fail.

## 8. One loader, one store, one set of efficiencies

- **The want list.** The per-frame walk writes what it would like next, each with a priority (size on screen, nearness to the aim point, whether it lies on the camera's path). This is `ground-wants.ts` made general. One loader takes the list in order, in small asks, and can drop an ask that stopped mattering.
- **Working ahead.** A journey's path is known in advance, so its nodes are wanted before the camera gets there. In free movement the camera's own motion and the selected thing's chain say where the user is heading. Alex's point that people zero in on what they already have means the chain of the selection is the first thing to keep warm. This is tuning on top of the want list, to be done later as he said; nothing else has to change for it.
- **One store.** Node answers and their GPU buffers live in one store with a byte budget, oldest dumped (his "session cache, oldest dumped" rule), replacing the per-view maps (the third-pass read counted about 30 module-level maps, a dozen never cleared).
- **Shaders built once.** Five mechanisms mean a small fixed set of materials, built when the stage starts and never again as the camera changes level. Measured on the PC (18 Dec): 35 s of a 113 s Grand Zoom step under WebGL2 was three.js waiting for each new shader program to link, one at a time, on the first draw of transparent objects. The profile cannot say which materials, but by the Grand Zoom the page had made 9 WebGPU canvases (13 under WebGL2), each with its own renderer and its own programs. Building ahead on today's views has been tried and is not the cure: the 12 Dec patch (`sse4/attempts/compile-async-true-2026-12-12.diff`; `handover/status/across-tracks.md`, row "True's first frame holds the page on a software GPU") only queued the links, and the next screen froze for minutes instead (the blends thread's report). The cure is structural, and is a rule of the one stage:
  1. A small fixed set of shared materials for the whole stage (the Light emitter and point, the body, the ground, the mesh, the lines, the finish), varied by uniforms and per-instance data, never a material per thing. A change of level adds no new program.
  2. All of them built once when the stage starts, behind the first picture, in parallel where the device allows.
  3. A budget that is checked: no new shader program after the stage's start. The seam film counts programs and fails if the count grows during a zoom. The count on today's player is measured first, as the figure to beat.
- **One quality knob.** The refine threshold in pixels, driven by the governor that already exists (`true-run.ts`). A slow phone refines later and draws fewer emitters; a 4070 at rest refines further. Emitter counts per tier and soft light at reduced resolution are the other two dials. These are the "one set of efficiencies": improve the walk, the loader or the Light mechanism once and every level gets faster.
- **Short asks.** The kernel is one worker and short asks have waited up to 38 s behind long ones. `scene_node` asks are bounded by design, so the queue stays quick. A second read-only kernel worker is possible later (question 6).

## 9. What stays separate

- The 2D charts (Nearby's chart, the galaxy chart, the system chart) and the Wireframe looks. They are illustrative and read the same node store, so they agree with True, but they keep their own drawing.
- The Shipyard and builder editors, cutaways, the formation screen, small card pictures and stills (stills keep the shared off-screen layer).
- The black hole's lensing pass, which is a real special case; it reads the one far picture.
- The plain 2D fallback (Alex's choice of 6 Dec). The generic painter draws the same node list as dots and blobs.
- Lenses. A lens is a rule from a node's facts to its emitter's colour and weight, so the structural and life lenses Alex described for the web and galaxy levels are data on the Light mechanism, not a new renderer.

## 10. What gets deleted

As each package lands, in the same pull request:

- The journey's stacked layers, both fudges (GZ-F1, GZ-F1b), `JourneyWeb.svelte`, `JourneyGalaxy.svelte`, the readiness holds, and later the per-view camera ports.
- `galaxy-true.ts`, `galaxy-types.ts` and the web's light sums in `web-cube.ts` (physics to the kernel, drawing to Light).
- `star-shells.ts`'s processor march, `comaPicture`, the belt haze dots.
- The CPU sky (`sky.ts` `drawSky`), `stars-behind.ts`, `space-behind.ts`, and `sky-dome.ts` as a system of its own.
- `GpuDraw`'s `sheets`, `glows` and light `dots`.
- Each view's private read cache; each level's own renderer for anything on the one stage, ending with the ground's and the ships'.
- In True, Nearby's "drawn N times size".

The level screens themselves (Web 3D, Galaxy 3D, System 3D, the Body globe, Land) do not vanish. Each becomes the one stage with the camera placed at that depth and that level's panels round it. When that happens is question 2.

## 11. Packages, in an order that keeps the app working

Each package improves something a person can see on its own, and the old path is removed only when its last user has moved. Presentation packages move no golden; the kernel reads are new and get their own golden area.

| Package | What it does | Visible gain | Who (proposed) |
|---|---|---|---|
| UR1 Light, finished | The light-cloud module becomes the one Light mechanism: physical units, elongated emitters, per-emitter weight, point fall-back with equal flux, ids; the web on it (in flight tonight) | The web as faint filaments, metered by the camera | "Show the cosmic web as faint filaments" |
| UR2 Galaxy and glows on Light | Galaxy drawn from kernel emitters in physical units; nebulae, comas and belt haze moved; `sheets` and `glows` removed; kernel step E1's galaxy part | The galaxy and nebulae under the real camera; brightness comparable with the web for the first time | Web thread or a new Opus thread, with a kernel thread for E1 |
| UR3 Node store, want list, adapters | `scene_node` over today's reads; one store on KR2; level views read through it; private caches deleted. No picture change | Warm starts; fewer repeated reads | New Opus thread |
| UR4 The one stage for the top three levels | One device and camera pose; the walk with refine-by-pixels and the conserved dissolve; shaders built once; the Grand Zoom player uses it for web, galaxies nearby and galaxy; Nearby in True becomes real 3D | The top of the Grand Zoom as one continuous move; the film checks pass | "Blend Grand Zoom levels with level of detail" |
| UR5 Stars as tree depths | Engine E3; Local stars un-held; the sky as a walk of the tree with the far picture; the old sky pipelines deleted | A Local stars level; the same stars in the sky and on the map; the long sky read gone | New Opus thread with the star map thread |
| UR6 Systems and worlds on the one stage | System 3D's scene builder becomes the `sys:` node's adapter; the journey runs from web to world with no dip | The whole zoom to a world as one move | Blends thread or the world stage's builder |
| UR7 Ground on the one stage | Land, the way down and caves become the body node's deepest children; one device | Orbit to standing height with no page change | The ground's builders (ties to the way-down design) |
| UR8 Built things on the one stage | Ships and stations as Mesh nodes | A ship in the same picture as its world at any distance | Shipyard thread |
| UR9 Sweep and tuning | Remaining deletions; level screens as camera places; working ahead tuned from use | Less code; snappier arrivals | As the UI push decides |

Engine steps E2, E4 and E5 run in the core golden lane beside these, in the order of section 6.

Where the three nearby threads stand: I have told the web and blends threads what this design needs from them (section 5's Light list; the join list, the survey and the film checks). The measurement thread's answers came through the coordinator (18 Dec 02:03 UTC) and are folded into sections 6 and 8; they changed question 5.

Answer from the web thread (18 Dec 01:12 UTC): `gpu-light-cloud.ts` is on branch `claude/project-thread-vxfint` (not yet pushed then). Already in: physical units (emitters in cd/m², points as lux at unit distance, exposure only in the finish), the sub-pixel fall-back with equal light, optional ids, a per-cloud alpha and a fade sphere. Being added: a per-emitter weight. Left for whoever first draws a galaxy as one emitter (UR2): elongated emitters. Later: absorbing emitters and reduced resolution. The web draws about 105,000 emitters plus a few thousand galaxy points; frame cost not yet measured. The web's light sum is in TypeScript today (`renderer/src/web-light.ts`: galaxies and the remaining mean starlight, both in lumens); under section 5 it moves to the kernel's summary with step E1.

Answer from the blends thread (18 Dec 01:17 UTC): no objection to the shape. Its package log is `handover/packages/GZB1-grand-zoom-blends.md` (PR 1237), frames in `sse4/handover-screens/GZB1-screens/`. Its joins, worst first, each a case this design removes by construction:

| Join | Cause | Removed by |
|---|---|---|
| Galaxy to the system: the zoom stopped at the whole galaxy (64 kpc) then faded onto System, eight decades in 0.8 s | A cut | One camera path through one space (section 3) |
| Nearby to galaxy: nearby and web vanished at the seam's end | A cut | Conserved hand-down (section 7) |
| Galaxy three times too big: the seam is 424 kpc wide, needing the camera 512 kpc out, but Galaxy 3D's far limit is about 185 kpc | Per-view camera limits | One camera; a node has one honest size |
| Black squares over the galaxy | Nearby's home face on black, blended inside a layer | No layers to composite |
| Home galaxy drawn twice at different sizes | Two pictures of one thing | One node per address |
| 3 kpc down to about 600 au has no truthful view: the galaxy blows out white, System 3D frozen at its widest | Missing level | Star cells and stars as tree depths (UR5) |

Its survey agrees with section 5: every soft emitter is the Light mechanism with a point limit; Nearby is to be rebuilt on the stage, not patched. `scripts/trailer/seams.mjs` holds picture time and steps at 30 frames a second, writing frames and `frames.json`; it asserts nothing yet, and the two checks of section 7 are easy additions. Kept under this design from its work: the plan's gap rule (`RungAim` `floor_m`, `widest_m`), `ViewPort.widths()`, one drawing per address, flux-matched weights, the film. Stopgaps to delete at UR4: the CSS plus-lighter layers, Galaxy 3D's journey reach, Nearby's handed prop, More reusing the postcard room path.

## 12. Questions for Alex, answered 18 Dec 2026 18:19

Alex: "1-5 yes. 6 hold for now."

1. **Accept the shape?** One stage, one camera, one tree keyed by address, a conserved hand-down, five mechanisms. Recommended: yes.
2. **When do the level screens become one view?** Recommended: the Grand Zoom first (UR4 to UR6); the desks' level screens become "the one stage at this depth with this level's panels" as part of the final UI push, not before.
3. **Pull haloes and galaxies forward in the collapse engine's queue** (ahead of rocks and landforms), so the tree is built top-down? Recommended: yes.
4. **Galaxies nearby in True at true sizes?** In real 3D most galaxies are points of light, which is honest. The enlarged "readable" drawing stays in the chart only. Recommended: yes.
5. **Redraw the star field once so the sky read can be fast?** The measured cost of the sky read is the search (516,000 stars drawn to keep 21,000). The fix (section 6) splits the count tree by brightness as well as place, which changes which particular unnamed stars exist everywhere; named, visited, catalogue and hand-placed stars stay. The core golden numbers move once, on purpose. Estimated gain: about 55 s down to about 5 s cold, then mostly reused. Recommended: yes.
6. **A second, read-only kernel worker for picture reads?** It would stop short asks waiting behind long ones but costs memory (the kernel already reaches about 1 GB). Recommended: not yet; make the asks small first and decide from the PC measurements.

## 13. What was and was not checked

Checked by reading main at `a9176f4b`: the device door and its callers, `GpuDraw`'s fields, the journey player and its layers, Nearby being SVG, the held Local stars rung, the level rows in both `levels.json` files, `place_chain`'s header, `frames.ts`, the texture ladder, clipmap, wants note and governor headers, `web_light.rs`'s header, the line counts quoted. Read in project files: the one-collapse audit, the duplicated-systems review, the renderer third-pass read for stars, sky and galaxy, the world stage design. Taken from other threads tonight and not re-measured: the PC timings (62 to 143 s to settle, 33 s sky read, WebGL2 freezes to 17 s) and the web's cause.

Not checked: nothing was built or run. The WebGL2 freeze, the canvas counts, the star read's profile and the heavy reads' times are the PC measurement thread's figures of 18 Dec (its tables are at the top of project files), not mine; the 4 to 5 s estimate for the new star walk is arithmetic on those figures. I did not read `System3D.svelte` (2,786 lines) in full, nor the ground and ship layers' bodies, so UR6 to UR8 are sized from their interfaces. Emitter counts and frame costs for the Light mechanism are unmeasured; the tier budgets in section 8 have no numbers yet for that reason. Dust as absorbing emitters needs a drawing order that I have described but not proved cheap.

## 14. One frame round the one view

Alex, 18 Dec 2026 18:19: "At the same time, we wish to unify the UI. At the moment, each screen looks different layout, different setup, different way things come up around the main map view. If we are unifying the main map view, we need to unify everything else around it in look and feel so the players feel familiar as they step through every level."

### 14.1 What is true today (checked in the code, main `24a0be6f`)

The accepted top-level design (`handover/design/SSE4-top-level-ui-and-onboarding.md`) already names the fixed controls: the place line, the instrument rail, the desks, depth, the time ruler, and one set of view controls. The shell has them (`shell/src/nav/PlaceLine.svelte`, `Rail.svelte`, `chart/Stage.svelte` with `ViewControls` and `CameraBar`). But only the system chart sits inside the shell's stage layout. Every other level's view lays out its own page inside its area:

| Level | Its own layout today (the view's markup) |
|---|---|
| Cosmic web (`FoamMap.svelte`) | Own control bar, heading and stamp, a lede paragraph, a split of map and a ledger column, its own scale line and its own time slider with a play button |
| Galaxies nearby (`ClusterMap.svelte`) | Own heading, own bar of switches and tick boxes, notes, a split of map and ledger, a mass-function chart and a model list under it |
| Galaxy (`GalaxyChart.svelte`) | Own bar, heading and stamps, two columns, its own time label, then sections down the page: ring ledger, history curves, how it was built, authored ink with its own form and buttons |
| System (`SystemChart.svelte` in `Stage.svelte`) | The shell's stage: view controls on top, camera bar at the foot, tools beside, the card. The only one |
| World (`Body.svelte`) | A scrolling document: the globe at the top, words, weather, facts list, badges, an editor, photographs, the planet map, the cutaway, rings, heat |
| Ground (`Surface.svelte`) | Its own section: a choosing map with a card and a verdict, then a stage with its own HUD, map layer, log and clock |

So a person stepping down the levels meets six page designs. Selection opens a ledger column at three levels, a card at one, a page at one and a different card at the last. Time is the ruler at one level and a private slider at two.

### 14.2 The rule

**The frame never changes; a level only fills it.** The frame is a fixed set of places round the one stage. A level (a depth of the tree) declares what goes in each place as data. No level view draws a heading, a bar, a column, a slider or a foot of its own. This is rule 12 of the interface style ("the control never rearranges itself from one screen to the next") extended from the view controls to everything round the map.

```
+----------------------------------------------------------------------------------+
| Place line (where)                  Desk (what)                     Find   Ask   |
+------+---------------------------------------------------------------+-----------+
|      | View style | Seen from | Scale | HUD and band chip   tools    |           |
| Rail |                                                               |   Card    |
| (how)|                                                               | (the one  |
|      |                 THE ONE STAGE (the map)                       |  selected |
|      |                                                               |   thing)  |
|      | Inset                                                 Legend  |           |
|      | Words line (what you are seeing, and how honestly)            |           |
|      | Camera bar and shutter                                        |           |
+------+---------------------------------------------------------------+-----------+
| Time ruler (when)                                                                |
+----------------------------------------------------------------------------------+
```

| Place | What it always is | What a level supplies | Replaces |
|---|---|---|---|
| Place line | Where you are, largest to smallest; each step a link | Nothing: it is the camera's anchor chain read from the tree | Each view's own heading and stamp |
| Rail | The ways of looking at this place, same groups in the same order | Its instruments (already `rail` and `scales` on the view module) | Sections stacked down a page |
| Stage | The one map (section 2 to 5), or the chosen instrument drawn in the same area | Nothing | Each level's own map box and split |
| View controls | View style, Seen from, Scale, the HUD and band chip | Which options it can do; the rest stay in place, quiet, with the reason | Each view's own bar of switches |
| Tools | The desk's verbs for this place (Build: add, reshape; Play: scan, show) | Its tool list | Own buttons and forms (the galaxy's ink form, the ground's Land button) |
| Card | The one selected thing, any kind: a knot of the web, a galaxy, a ring, a star, a world, a site. Words first, then facts by depth, then its sections | The card's sections for its kind | The ledger columns, the Body page's facts and badges, the ground's own card and verdict |
| Inset | A small picture of the level above with a mark for where you are; press it to step up | Nothing: it is the parent node drawn small | The ground's map layer; nothing at the other levels today |
| Legend | The key to what is drawn, one chip that opens | Its entries | Per-view keys and hint paragraphs |
| Words line | One line: what this picture is and how it was made (the picture notes and honesty marks) | Its sentence | Ledes, notes and hints scattered round each map |
| Camera bar | Lens, exposure, shutter; the meter's reading | Nothing | Already one |
| Time ruler | All of time, one clock | The span that suits it (cosmic time at the web, the campaign's days at a world) | The web's slider and play button, the galaxy's time label, the ground's clock and time presets |
| Waits | One quiet line in the words line's place, saying what is being worked out | Its wait words | Per-view "Reading..." pages |

Things that are long today and sit under a map (the galaxy's history curves and ring ledger, the nearby mass function, the world's cutaway, planet map, heat and timeline) are instruments on the rail or sections of the card. They open in the stage's area or the card, in the same frame. Nothing is lost; it stops being a page.

### 14.3 What stepping down a level feels like

The camera moves; the frame holds still. The place line gains a step. The rail's entries change in place inside the same groups. The card stays on the selected thing while it is still that thing, and otherwise closes back to where it came from. The view controls do not move; an option that the new depth cannot do goes quiet. The time ruler eases to the span that suits the depth. The camera bar's reading runs with the light. All of it with the standard motion (120 to 240 ms, interruptible, plain under reduced motion).

Players get the same frame with fewer places filled, as the freedom dial and the GM's send decide (the what-players-see design). Their themes change its look, not its layout. On a phone every level collapses the same way: the rail to a menu, the card to a sheet from the foot, the view controls to two rows.

### 14.4 The mechanism

One declaration per level, beside what a view module already declares (`controls`, `rail`, `scales`): what its card sections are for each kind of thing, its tools by desk, its legend entries, its words, its wait words, its time span. The shell's `Stage.svelte` grows into the one frame and draws every place from those declarations; a level view becomes only what is drawn inside the stage. This is also the "separate components so Orac can build UIs" Alex asked for: a new level or a pack's screen fills places and writes no layout.

### 14.5 Packages (track UF, beside UR)

The frame does not have to wait for the one stage. A level can move into the frame with today's map in the middle, and the one stage later drops into the same place.

| Package | What moves | Visible gain |
|---|---|---|
| UF1 The frame and the galaxy | The frame's places and the declaration; `Stage.svelte` becomes the frame; the galaxy screen moves in (card for a ring and for the galaxy, history and ledger as instruments, time on the ruler, ink through the tools) | Galaxy and System look and work alike |
| UF2 Web and galaxies nearby | Both into the frame; their sliders, bars and ledgers gone | The top three levels alike, in time for UR4's one picture |
| UF3 The world | The Body page becomes the frame at world depth: globe on the stage, the page's sections as card sections and rail instruments | No more scrolling document |
| UF4 The ground | Choosing a site, landing and walking in the frame; the inset replaces the map layer | Orbit to ground in one frame, ready for UR7 |
| UF5 Players and phone | The players' page and the phone collapse use the same frame | Players feel at home at every level |

Each package deletes the layout it replaces, and each level's browser tests move with it (updated to the frame, never loosened).

### 14.6 Questions for Alex

7. **The frame's places as drawn above**, fixed at every level, with a level only filling them? Recommended: yes.
8. **Long content leaves the page**: the galaxy's curves and ledgers, the world's cutaway, map, heat and timeline become rail instruments and card sections, never sections under the map. Recommended: yes.
9. **A clickable mock-up before any build**, showing the same frame at web, galaxy, system, world and ground so you can judge the feel? Recommended: yes; I would make it in this thread.

### 14.7 The place line rethought: the depth line

Alex, 18 Dec 2026 18:23: "unify & simplify if possible. Could we actually almost have the breadcrumb at the top rethought? So it's not a simple breadcrumb, maybe even a slider that indicates what you got targeted at the lowest level... a slider from the galactic level down... clicking on any layer and seeing all the relevant stuff in that layer, and clicking on that layer sets you to that layer... and clicking on it then rezooms that element within it."

**Today (checked, `shell/src/nav/PlaceLine.svelte`, 687 lines).** The line is a breadcrumb whose shape changes with the scale: the current level is a heading in one case and a button in another; there is a drop-down of the campaign's systems, a small level picker beside each crumb, a different "Go to a body" or "Go down" picker with its own sections, and another list for postcards. That is four kinds of list on one line, and levels above or below the current one are not all shown. It is clunky for the reason he gives.

**The depth line.** One row across the top that is the same at every level:

```
 Web  ·  Galaxies nearby  ·  Galaxy     ·  Local stars  ·  System  ·  World  ·  Ground
         Local Group         Milky Way     Orion Spur      Sol        Earth     (none)
 ───────────────────────────────────────────────────▲──────────────────────────────────
```

1. **Every level is always there**, largest on the left, in fixed places. Under each is the name of the thing on your chain at that level. A level below your target shows as empty until something is chosen.
2. **Two things are shown, and they are different.** The names are the **target**: what you are aimed at, all the way down to the lowest level chosen. The marker is the **camera**: how far in you are. You can sit at the galaxy with Earth still targeted, and zooming in falls toward it. This is his "slider that indicates what you've got targeted at the lowest level".
3. **The marker moves by itself** as you zoom with the wheel or a pinch, sliding between stops on the log scale of distance. It is the progress bar of a Grand Zoom too.
4. **Press a level you are not at:** the camera travels there, framed on your chain's thing at that level, and the level opens its list.
5. **Press the level you are at:** it frames that thing again (his "rezooms that element").
6. **A level's list** is one component for every level: the things at that level near your chain (the other galaxies, the stars nearby, the worlds of the system, the sites on the world), kept and named ones first, a box to find one, and the postcards taken there. Choosing one retargets: it becomes the chain's thing at that level and the levels below it empty.
7. **Dragging the marker** zooms the one camera along the chain. His worry that this renders too slowly is answered by section 2's first rule: a node with no children yet is drawn as its summary, so a fast drag shows coarse pictures at once and the picture sharpens when the drag rests. So it is feasible, but only once the levels share the one stage (after UR4 for the top levels, UR6 down to worlds). Until then the line works by presses and the marker only shows.

What it replaces: the breadcrumb, the systems drop-down, the per-crumb level pickers, the "Go down" and "Go to a body" pickers, the postcards list on the line, and the place line's own notes. It also replaces the **inset** of section 14.2: hovering a level shows a small picture of that level with a mark where your chain sits, so the frame loses a place. The **legend** folds into the words line as a key that opens from it. The frame is then: depth line, rail, view controls with tools, the stage, the card, the words line, the camera bar, the time ruler.

A further simplification to judge in the mock-up, not decided here: a level's list could also carry that level's ways of looking, which would remove the left rail and give the pane the full width. Against it, the accepted top-level design keeps the rail always open so that every feature is visible up front. I would mock up both.

On a phone the line shows the current level with the ones either side, and opens to the whole stack as a sheet.

Mechanism: the line is drawn from the camera's anchor chain and the tree (sections 2 and 3), so it needs no per-level code. Before the one stage exists it is drawn from `place_chain` and today's place record. It goes in UF1 with the frame.

### 14.8 More questions for Alex

10. **The depth line as described** (every level always shown, names are the target, the marker is the camera, press to go, press again to frame, one list per level)? Recommended: yes.
11. **The marker draggable as a zoom slider** once the levels share the one stage, coarse while dragging and sharp at rest? Recommended: yes.
12. **Fold the rail into the levels' lists**, or keep the rail? Recommended: decide from the mock-up, which would show both.

### 14.9 The time bar rethought: stops, a local clock, and a face per desk

Alex, 18 Dec 2026 18:26: "a similar rethink about the time slider too... it can be unified across everything. We don't really want to encourage users to slide from 0 to 10 billion years, because we end up just be stuck in logic loops desperately trying to give them the information. So it has to be a bit more steppy... player views is never going to swipe billions of years. They're going to run campaign time and around that. Maybe able to see future launch window opportunities... So maybe the slider at the bottom is defined by which mode we're in. Whether we're in explore or play or edit."

What stands and is kept: one clock for the whole universe and one campaign now (top-level design 12.2, the time pipeline); going back is "a calculated epoch point and roll forward", real but not reversible (Alex 16 Dec); the far future is a break and dated marks with a jump to the next interesting one (his ruling of 26 Nov); every motion on screen runs on the clock; Play must answer at once and set-up may show progress.

**The idea: two kinds of moving in time, never mixed.**

1. **Going to a moment** is a step. A moment is a named stop (the galaxy's first stars, this star's birth, the late bombardment, the campaign's now, the Sun leaving the main sequence), a typed date, or a fixed stride from where you are. Going there is one deliberate act: the app works that moment out once, from the nearest kept epoch forward, says what it is working out while it does, and keeps the result so coming back is instant. Nothing is worked out for the moments in between.
2. **Running the clock** is continuous, and only local: from the moment you are at, time plays at a rate that suits the level (hours on the ground, days at a world, months in a system). This is cheap, because orbits, spins and weather are read at a date and need no long march.

Dragging along the bar slides and zooms the bar itself, to see what is on it. It never moves time. That one separation is what ends the loops: the app is never asked for ten billion years of in-betweens.

**The bar, the same shape in the same place at every level:**

```
 [ date and clock:  ⏮ step  ▶ play  rate  step ⏭ ]  [ the strip: stops and marks, now inked ]  [ Next event ›   span ]
```

**What the desk decides** (his "defined by which mode we're in"):

| | Play (GM at the table, and players) | Explore | Edit |
|---|---|---|---|
| The strip shows | Campaign time only: a window round now, and "Coming up" ahead of it | The life of the targeted thing at the depth line's level, as stops | The same as Explore, with authored marks in the accent |
| You can | Run, pause and set the rate; advance by a stride; jump to the next event | Go to a stop or a typed date; step to the next or last stop; run the local clock there | All of Explore, and: add a happening at a moment, make this the campaign's now, make this system this old today, look ahead on a branch |
| Reach | Never leaves the campaign's time. Coming up reaches as far ahead as the level's planning needs | The whole history and future, by stops | The whole history and future, by stops |
| Players | The clock as the GM runs it, and Coming up if their role is allowed it (the freedom dial). They never move time | n/a | n/a |

**Coming up** is the launch windows, arrivals, eclipses, flares and seasons ahead, as marks. It is a read of what is already known in closed form (the time pipeline's `happenings`), so it costs no ageing of worlds. Pressing a mark shows what and when; on Play only the GM can advance to it.

**What the level decides** (the depth line): which thing's life the strip shows and the stride.

| Level | Stops on Explore and Edit | Stride and rate on Play |
|---|---|---|
| Web, galaxies nearby | The universe's history: first light, the web forming, the galaxy's assembly, now, the far future after the break | Years; the clock runs but nothing visibly moves, and the bar says so |
| Galaxy, local stars | The galaxy's history: mergers, bursts, the star's birth, close passes, now | Years to centuries |
| System | The star's life and the system's formation: disc, giants, bombardment, now, the star's end | Days to months; launch windows and arrivals ahead |
| World | The world's history: its happenings, hand-authored ones included, now | Hours to days; eclipses and seasons ahead |
| Ground | The day here: dawn, midday, dusk, night (already the landing link's four) and the season | Minutes to hours |

A step is only as costly as it needs to be: each kept result carries how long it stays true (the "timeframe relevance" of the kept-results design), so a stride of a hundred years moves the planets and re-reads nothing geological, and only a stop that is truly far re-runs the slow physics.

Mechanism: stops and marks come from one read per thing and span (`happenings`, TP6, with the life lines' milestones), worked epochs are kept (KR2), the clock is the one picture clock. The bar replaces the time ruler's free drag over deep time, the web's own slider, the galaxy's time label, the ground's clock and time presets, and the What if and Look ahead buttons become verbs of the Edit face. It rides in UF1 with the frame; the time pipeline's owner builds the read.

### 14.10 Questions for Alex on time

13. **Time moves by stops** (named moments, a typed date, a stride), with continuous running only as the local clock round where you are; dragging the bar never moves time. Recommended: yes.
14. **Play never leaves campaign time**: run, advance, jump to the next event, and a Coming up band for launch windows and the like; players watch and never move it. Recommended: yes.
15. **Explore still reaches all of time, but only by stops; Edit adds the verbs** (add a happening, make this now, make this system this old, look ahead). Recommended: yes.

Question 9 (a clickable mock-up) was answered yes by the same message: "the mock-up, which I agree you need".

### 14.11 The camera, the lens and the other shared tools, made quiet

Alex, 18 Dec 2026 18:28: "we need a better way of doing that camera shutter. There's far too much information. It's far too large. It gets in the way. It needs to always be there, but only have information when you're actively involved with it... lens selection is there - so it needs to be obvious but not 'on top of something' as it is how you 'pick your lens' too... the common tools across every level and how we can best utilize them. Any others need a tweak, do you think?"

Today (camera bar memory and `Stage.svelte`): the bar is drawn over the foot of the picture (`.camera-at`, 104 px up), two rows when full, with iris, ISO, shutter and lens readouts always showing.

**The rule for every shared tool: a chip that says its current value, in a fixed place, off the picture; it opens in place when pressed and closes when done.** Nothing is drawn on top of the picture except what the HUD setting asks for.

| Tool | Now | Proposed |
|---|---|---|
| Camera | A two-row bar over the picture with every reading always shown | A row under the picture, outside it: **Lens** chip, **Camera** chip, and the round shutter at the right. The shutter is always there and is one press. The Camera chip reads "Auto" and nothing else until pressed; then it shows the reading (aperture, ISO, time) and the dials, in place. While the exposure is extreme (past 30 s) the chip itself carries the time ("Camera 25 years"), because at the web that is the point |
| Lens | Split between the camera bar's lens dial, the HUD and band chip, the Light strip and See-as lenses | **One Lens chip: how you see.** It holds the eye, the wavelength bands, saved sensor blends, and the structural and life-friendly lenses at the top levels. One place at every level; the list changes with the level. The band leaves the HUD chip |
| View controls | Up to eleven options in a row (four styles, four seen-from, two scales, a HUD chip) | Four chips, each showing its value: Style, Seen from, Scale, HUD. Pressing one opens its options in place; an option the level cannot do is quiet there with its reason |
| Words line | Ledes, notes and hints round each map | One line under the picture, always one line; more opens from it |
| Card | Always present at System; pages or columns elsewhere | Opens from the thing selected, closes back to it; the picture takes the width when nothing is selected |
| Ways of looking | A rail, or sections down a page | Short list, the same groups in the same order; question 12 decides rail or folded into the level |
| Tools (Edit, Play) | Buttons and forms in several places | One row with the view chips, shown only on the desk that has verbs |
| Find and Ask | Top right | Unchanged |
| Time bar | A free-drag ruler | Section 14.9 |

This goes in UF1 with the frame; the camera bar's code (`chart-grammar` `CameraBar`) is kept and re-housed, its sums (`camera-bar.ts`) unchanged.

### 14.12 Questions for Alex on the shared tools

16. **Lens and Camera as two quiet chips under the picture, with the shutter always at the right**; readings only when the Camera chip is open or the exposure is extreme. Recommended: yes.
17. **One Lens chip for everything about how you see** (eye, bands, sensor blends, structural and life lenses), taking the band out of the HUD chip. Recommended: yes.
18. **View controls as four value chips** that open in place, in the same spot at every level. Recommended: yes.
19. **The card opens only when something is selected**, so the picture has the full width otherwise. Recommended: yes.

### 14.13 The mock-up

A clickable mock-up of sections 14.2 to 14.11 (drawn stand-ins, not SSE4 output): https://claude.ai/artifact/K9b2jpbdCRfzjJX8Wq3Fwp ; source in project files `sse4/handover-screens/UF-mockup/source/`. Press levels on the depth line, drag the marker, open a level's list and retarget, switch desk to see the time bar's three faces, open the view chips, Lens and Camera, and switch question 12's two variants at the top right. Not in it yet: the card closing when nothing is selected, the hover preview on a level, the phone layout.


### 14.14 The style each desk opens in

Alex, 18 Dec 2026 18:39, of the plain 2D canvas drawing (being added as the "light" performance setting): "maybe the default for edit view TBH. It is clean light and functional". A soft thought, put here as a question.

Style is the first view chip, and the frame is the same whichever is chosen, so this is only about what each desk opens in the first time. After that the viewer's own last choice per desk is kept on their device, as rule 12 of the interface style already says.

| Desk | Opens in | Why |
|---|---|---|
| Explore | True | Looking is the point; the one stage is built for it |
| Edit | Chart, the plain 2D drawing | Editing is exact work: dragging a body, typing a value, reading names and orbits. The chart is clean, quick on every device and never waits for a picture. True is one press away to see the result |
| Play | For the GM, whatever they last used; for players, whatever the GM sends | The table's picture is chosen by the send, not by a default |

One caution: Edit in the chart must still show the result of an edit honestly, so the card and the words line keep saying what changed, and a small "see it in True" press sits with the Style chip.

20. **Edit opens in the plain 2D chart, Explore in True, Play as sent**, each remembered per desk once changed? Recommended: yes.

## 15. One glowing-gas rule (note, 18 Dec 2026)

Alex, 18:45: "gas glow we have in auroras already don't we? similar process?" Yes, the same family. Thin gas is excited, then gives the energy back as light at a few exact colours (lines). What differs is only what does the exciting: particles from a star's wind hitting air (an aurora), a hot star's ultraviolet (a nebula, a star-forming knot), or the ultraviolet of quasars and young galaxies falling on hydrogen between the galaxies (the web's hydrogen glow that telescopes catch).

The kernel already has the pieces, separately: aurora lines (`aurora.ts` plans from the kernel's read), the nebula's forbidden lines (`crates/sse-nebula/src/forbidden.rs`) and the line-to-colour sum (`sse-light` `colour_of_lines`). The renderer has three different line-colour sums (the third-pass read: kernel, `aurora.ts` `lineRgb`, `star-shells.ts` Bruton), so one nebula has two colours today.

Proposed, to ride with UR2 (galaxy and glows on Light) as kernel step E1's companion: one block, "line glow", taking the gas (what it is, how dense), what excites it and how strongly, and giving the lines and their brightness; one line-colour sum, the kernel's; the Light mechanism draws the result at every level. Aurorae, nebulae, star-forming knots and the web's hydrogen then differ by inputs, not by code. The web's hydrogen glow needs a cited rule for the exciting light between galaxies and goes in the fudge register until closed. It is offered as a lens ("Hydrogen glow") at the web and galaxy levels, in one narrow band and false colour as real instruments show it, and the web's words line gives both figures: the exposure to photograph it and the time to detect it.

## 16. Alex's answers, 18 Dec 2026 18:53, and two additions

Alex: "sounds good. proof is in the pudding. Time slider only updating on stop makes perfect sense... yes to your recs". Taken as yes to questions 7, 8, 10, 11 and 13 to 20 as recommended, and to passing the web thread the two follow-ons (photograph and detect wording; the Hydrogen glow lens). **Question 12 (rail on the left, or folded into each level's list) had no recommendation beyond "judge it in the mock-up" and is still open.** Section 14 is therefore accepted except for where the ways of looking live.

### 16.1 Playing time

Alex: "If you want to see time animated, we need a few tools to just play time. Like we have now and goes all the way back. So you can see orbit spinning and things like that. And obviously that only changes display time."

This is the local clock of section 14.9, made explicit:

- Play, pause, a rate, and a stride either way sit at the left of the time bar on every desk and at every moment, including a stop far in the past. From any stop you can press Play and watch orbits turn and worlds spin there.
- Playing changes **display time only**. It never moves the campaign's now, never writes anything, and players' screens do not follow it. Only the GM's deliberate "advance" on Play, or "Make this the campaign's now" on Edit, moves the campaign.
- The bar says which you are watching: the date reads plain when it is the campaign's now and carries a small "looking" mark with a one-press "Back to now" when it is not.
- Playing is cheap by construction: it reads positions, spins and weather at a date. If playing runs far enough from the stop that slow physics would have changed (a kept result's timeframe relevance runs out), the clock pauses with one line offering the next stop, instead of silently grinding.

### 16.2 Vessels and constructs in the one tree

Alex: "we may have vessels and constructs that are moving around this map, and they can be in system or between systems. So I recommend we don't show them until you're at the right level. We have to make sure we have a single system that includes them."

One system: a craft or construct is a **node** like any other (section 2), drawn by the Mesh mechanism when resolved (package UR8).

- **Its parent is the frame it is flying in.** In orbit or on a transfer inside a system: the system (or the world it orbits). Between systems: the star neighbourhood (the Local stars depth), with its place along its course. When a flight leaves or arrives, the node changes parent; its address does not change.
- **One source for where it is:** the one flight door and its one ephemeris (FL1), read at the display date like any orbit. No second position sum in the renderer.
- **Shown only at its level.** A node's `look` declares the shallowest depth at which it appears. A ship in a system appears from the System depth down; a ship between stars from Local stars down; nothing built appears at Galaxy or above. Megastructures large enough to matter declare a shallower depth. This is one rule in the walk, not a per-view filter.
- **Its summary is honest light or a mark.** Unresolved, a craft under thrust is the light of its drive (a point through the Light mechanism, as bright as the drive really is); a dark craft is nothing in True and a HUD mark when the HUD is on. Resolved, it is its Shipyard model.
- **In the frame:** craft appear in their level's list on the depth line ("Ships here"), can be the target like anything else, and their arrivals and launch windows are the marks in Coming up. What players may see of them is the existing know-to and sensors rule, unchanged.

This puts the ships layer of System 3D, the voyage view's marks and the flight HUD on the one tree, and is the requirement UR8 is built to.

## 17. Alex's answers of 18 Dec 18:55 to 19:00: picture first, eight levels, time by jog and shuttle

These replace the parts of section 14 they touch. Where 14.2 still lists a rail, an inset or a legend place, this section wins.

### 17.1 Question 12 is answered: folded into each level

Alex: "Let's go with folded into each level as it gives more screen real estate for the main screen." There is no left rail. A level's list on the level line holds two groups: what is in it, and the ways of looking at it. The list opens over the top of the picture and closes when something is picked. A GM screen still declares a `rail` entry in its screen document; the entry now names the level whose list it appears in.

### 17.2 The picture is the screen

Alex: "we want that central main screen to be as big as possible. And the main element on your screen. So there's pop-ups to the right or overlays. And everything on this page is somewhat compressed at the top in order to lead straight into the beautiful picture."

The frame is three thin lines round one picture:

| Line | Holds | Height |
|---|---|---|
| Level line (top) | eight levels with the camera marker under them, desk switch, Find, Ask | one row |
| The picture | everything else; card on the right and lists open over it and close again | all the rest |
| Words and chips | what the picture is, Style, Seen from, Scale, HUD, Lens, Camera, shutter | one row |
| Time bar (bottom) | date, jog, run, shuttle, the line of marks, span | one row |

Nothing is pinned on the picture except the scale bar (17.5). The card opens on selection, over the right of the picture, and closes to a small name tab. Chip choices open in a tray over the bottom edge and close on a pick.

### 17.3 Eight levels: the whole web on the left

Alex: "it could go to the left, which would then zoom out further so you can see all the galactic filaments around you... they are so big and so far away, we probably don't need to work much out."

The level line is Web, Filament, Galaxies nearby, Galaxy, Local stars, System, World, Ground. Web is the root of the scene tree drawn at its coarsest detail: the same web light the Filament level refines, read once at low detail. It needs no new kernel read and no new row kind, only a `look` row for the level and a default framing. It is the cheapest level, as he says. Not checked: how far the kernel's web box reaches, which sets how wide this view can honestly go; the UF2 builder reads it from the web code and puts the number on the card.

The app opens on Local stars (Alex: "when used 90% of time will be on Local Stars and below. Local stars is likely the best default opener"). This is the level UR5 un-holds, so the opener depends on UR5; until then the app opens on System as today.

### 17.4 Time: date, jog, run, shuttle, and a line of marks

Alex: "it just says minus 1,000 years plus 1,000 years next stop. I'm thinking there's a better way"; "1,000 years of galactic filament level is basically nothing... get a little more tactile and use the equivalent of the old jog shuttle... jog fast forward, jog rewind"; "Also show the date."

The time bar has five parts, the same at every level:

1. **The date**, always shown. Pressing it takes a typed date or age.
2. **Jog**: two buttons that step to the mark before and the mark after. A step always lands on something that happened, never on an arbitrary stride.
3. **Run**: plays the clock at the level's natural pace.
4. **Shuttle**: a sprung control. Push it to wind time, further is faster, let go and it stops. Three rates each way.
5. **The line of marks**: named moments in order, each with when it is. "Around now" shows recent and coming happenings; "All time" shows the eras. Now is a diamond with the date.

The rates belong to the level, in a `time` entry on its `look` row, so a wind always changes the picture: the web winds at ten million to a billion years a second, a system at a day to a year a second, the ground at a minute to a day a second. No level offers a rate at which nothing would be seen to change.

What moves while winding follows section 16.1. What display time alone can move (orbits, spin, day and night, star drift, craft along their flight records) moves live. What needs the kernel (the web growing, a world's history) steps between kept moments while winding, and the moment where the user lets go is worked out once and kept. This keeps the accepted rule that time is only worked out on a stop.

### 17.5 Play is read only, except planning ahead

Alex: "when play is selected, you shouldn't really have the option to change campaign time, apart from in human terms in order to align. Planets for planning trips and stuff. So the time slider on play will probably be read only, showing you the place it is in the age of the universe, or whatever's most appropriate for that time view."

In Play the date cannot be typed and no control moves campaign time. From Web to Galaxy the line of marks is read only and shows where now sits among the eras. From Local stars down the player may look ahead at human rates only (the `time` entry's `plan` rates, at most a year a second) to line up planets and plan a trip; looking back is refused. Looking ahead is display time, and "Back to now" is always one press. Only the GM, in Edit, moves campaign time.

### 17.6 A scale bar on every map

Alex: "we need a scale at the bottom with auto scales, what the units that most make sense on every map by default."

A scale bar sits at the bottom left of the picture at every level. Its length is a round number at the target's distance and its unit picks itself from one ladder: megaparsecs, kiloparsecs, light years, astronomical units, kilometres, metres. Pressing it changes to the other common unit for that size (light years for parsecs, light minutes for astronomical units, miles for kilometres). In a tilted or free view it measures at the target; the tooltip says so. One component, fed by the camera pose, so it is the same code at every level. It joins UF1.

### 17.7 Packages changed

- UF1 builds the frame as 17.2 with no rail, the level line with eight places (levels not yet on the one stage go quiet in place), the scale bar, and the time bar's parts with today's time door behind them.
- UF2 adds the Web level over the Filament level's light at coarse detail.
- A new step in UF5 (players): Play's read-only line and planning rates.
- The `look` row gains `time` (rates, plan rates, which marks to show) and `scale` (unit ladder start).

### 17.8 Questions

21. Shuttle sprung (stops when let go, with Run as the latch for steady playing), as in the mock-up? Recommended: yes.
22. In Play, planning ahead starts at Local stars and is capped at a year a second. Recommended: yes; the GM can lift the cap per campaign later if a slow-ship setting needs it.
23. The app opens on Local stars once UR5 lands, on System until then. Recommended: yes.

### 17.9 Alex's answers of 18 Dec 19:07 to 19:08: questions 21 to 23 yes, a slim rail and an info panel

Alex: "yes to your 3 queries. add your misses. We can still have toolbar that appears - we have so much real estate back. we wanna preserve the main view. and keep the 'chart like' feel"; "so add a rail"; "one slim rail to the left and an info panel to the right is fine. In the chart style and overlaying the map when up.. disappearing to give you the 'view'".

Questions 21 (sprung shuttle with Run as the latch), 22 (Play plans ahead from Local stars, capped at a year a second) and 23 (opens on Local stars once un-held, System until then) are yes.

The frame gains two overlays, both in the chart style (paper, ink, thin rules), both drawn over the picture and both tucking away to leave the view:

- **Tool rail, left.** Slim, one column. Always: Measure (press two things; distance, light time and travel time go on the words line), Home (ring home and level the view), Postcards from here. In Play and Edit: Show players (sends this view to the table as a postcard). In Edit: Select, Add, Move, Change, Undo. It tucks to a small "Tools" tab; it opens by itself in Edit. This is a tool rail only: the ways of looking stay in each level's list (17.1).
- **Info panel, right.** The card of 14.11. Opens on selection, closes to a name tab.

Also added to the frame:

- **Back and forward** at the left of the level line. Every jump in place or in time is one step; Back undoes it.
- **More** at the right of the level line: postcards, the Workshop, save, settings, tours. Each opens over the picture and closes back to the same view.
- **Refining sign.** The words line starts with "Refining…" while the picture is still coarser than it will be, so a first rough picture is never mistaken for the final one.

Left to the builders: the phone layout (UF5: the level line scrolls sideways, chips fold into one button, rail and panel become sheets), and one press or key that tucks rail and panel away together.

### 17.10 Alex 18 Dec 19:09: the rail is fixed and familiar

Alex: "We need space to put things - the rail should be fixed and familiar most of the time... contextual items appear where they make sense."

This corrects 17.9. The tool rail is shown by default at every level and desk, in the same place, with the same fixed group at the top in the same order (Measure, Home, Postcards). Contextual items appear beneath the fixed group, never among it: Show players in Play and Edit, Edit's tools in Edit, and any tool a level or a GM screen brings (its `rail` entry lands here). An item that makes no sense at a level is absent from the contextual group; the fixed group never changes. The user can still tuck the rail away for a clear view, and it stays tucked until they bring it back. The rail is the frame's place to put things: a new tool goes in the rail's contextual group before anything is added on the picture or to the top and bottom lines.
