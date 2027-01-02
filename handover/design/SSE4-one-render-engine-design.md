# SSE4 one render engine across every level (track UR)

Status: **accepted by Alex 18 Dec 2026 18:19** ("1-5 yes. 6 hold for now"), thread "Design one render engine across all levels" (Fable, design only, no code). Read from main `a9176f4b`. Section 14 (one frame round the one view) was added the same evening from his follow-on ask and has its own questions. This file enters the repo with the first code built to it (no documents-only pull request).

Alex's ask (18 Dec 2026, five messages): the cosmic web still reads as scattered stars and the Grand Zoom's blends are not working; "can we use that exact same process [the one collapse engine] in the visualization... one smooth drill down through any portion of our galaxy as it collapses and works ahead"; "can we unify our render engine? Co-opting systems between levels like Nebula and Galactic Glow being the same thing mechanically"; "we can just work on one set of efficiencies"; "at the moment we're loading another engine effectively whilst playing with the existing one. That was never going to work"; pre-caching where the user is heading is "a tuning thought later on"; "no drastic hurry... Working the collapse engine and the renderer together coherently".

## 0. The rule for this track (Alex, 31 Dec 2026)

> "One time axis. One space axis. All driving one render engine" (12:31 UTC)
>
> "time axis = big bang to heat death. space axis = 500megaprsecs down to 5mm" (12:32)
>
> "Bing able to use the mouse wheel to zoom from gaactic thread to pebble is teh dream" (12:29)
>
> "We should never have more than 1 copy of a susyem. One set of perfromnace stuff" (12:27)

Every package is checked against these before it merges:

1. **One time.** A level reads the campaign clock (`workspace.time`: `now_s`, `view_s`) and keeps no date of its own.
2. **One place.** A level is given the one camera (an anchor address and an offset from it, in metres) and keeps none of its own.
3. **One engine.** One renderer, one frame loop, one quality control. A package deletes what it replaces.
4. **No frame waits for the kernel.** The picture goes on at the screen's own rate whatever is being worked out. The rough version shows until the detail arrives, one shared line says what is still being worked out, and something not read yet never looks like empty space. A level that waits today is mended as it moves over. Views ask through one small door (what is wanted, how much it matters, cancel: `session.want` in `ui-contract/src/session.ts`), so a queue of kernels can be put behind it without changing a view.
5. **The test at the end:** one unbroken turn of the wheel from the web to a pebble and back out, for the GM and the players.

500 Mpc to 5 mm is 27.5 powers of ten. A 64-bit number holds about 16, so a place is never one number: it is an address and an offset from it (section 2).

**Where the ends stand** (read in the code at f5e6a7a0, not run):

| End | Today | Short by |
|---|---|---|
| Space, far | The Web level draws 500 Mpc across (`WHOLE_WEB_MPC`); the kernel reads up to 2,000 Mpc. The Grand Zoom starts at 100 Mpc | Nothing on the level; 5 times on the Grand Zoom |
| Space, near | Since UR7e the wheel goes on to 4 mm over the ground, a picture about 5 mm across at its nearest. Its finest shape from there is about a millimetre (`closeLevels`); finer than that its roughness is light and shade, and pebbles are shapes down to 3 mm (none on Basic) | Nothing |
| Time, start | The clock's origin is the Big Bang | Nothing |
| Time, end | The clock counts whole seconds in 64 bits and ends near 292 billion years (`sse_core::time`). Later eras exist only as powers of ten of years (`sse-cosmos/epochs.rs`), with nothing drawn from them | Last stars are near 1e14 years; black holes go near 1e100 |

**Levels that keep their own date or camera today** (each folds in as it moves over):

| Level | Own date | Own camera |
|---|---|---|
| Web, Filament | A step along a list of ages (`FoamMap.svelte` `step`) | `Web3D.svelte` yaw, pitch, dist, pan |
| Galaxies nearby | `Nearby.svelte` `playT` | `Nearby.svelte` `free`, `reach` |
| Galaxy | `GalaxyChart.svelte` `at`, `playing` | `Galaxy3D.svelte` yaw, pitch, dist, pan |
| Local stars | Not checked yet | `LocalMap.svelte` zoom, pan, and the camera in `LocalSky.svelte` |
| System | None: the campaign clock | `System3D.svelte` yaw, dist, pan |
| Ground | None: the campaign clock | `Surface.svelte` eye and `hover` |
| Grand Zoom | None, on purpose: its time is camera travel | `journey.ts`, one camera for each level |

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

Added 31 Dec (FA1): Find is the fourth and last of the fixed group, on every level, every desk and on players' screens from the "look" stop up. Alex asked for SSE3's "find any planet or any construct from the rail at the side anywhere".

## 18. Alex's rulings of 19 Dec 09:23 and 09:25: three kinds of view, Chart flips pages, galaxies that show their history

His words (project chat, cmsg_01GfHXPYo5jriztTyorb19BHKyMXJtYyZX93ripXzYQaAW and cmsg_01GfHXPYo5jriztTyorb19BHKqe3td8t3VihohNFQWp9dV):

"I'm not convinced zooming into the galaxy to the local star group is that convincing yet. Neither was I particularly convinced the multiple galaxies level. It never felt the screen was that full of beautiful galaxies. I think you only need to do a quick assessment of elliptical spiral, etc. to do that view. You only need to do the raggedy timeline and battle bruising of the galaxy we're zooming into, and I do notice that the view of that looks very unruffled and perfect... We would like ours to look different to represent their history. That's very obvious in the diagram, but the real view needs a bit of a tweak. And don't forget, we'll always need 3 types of view too... the old-fashioned wireframe options and also flip through the charts layer to layer to layer as you go deeper."

"The chart view will jump-type at key points in the timeline: from the filament to the galactic local group to the local star group. There is no real need to blend between those; you can do some physical zooming and then flip the page to the next type of view. I think it'll be intuitive enough, and it'll probably be a lot faster. Obviously, when you get to the right at the end, it's a zoom-in on a map area because chart. And that final zoom into the area would be nice if it was a contour map with crosses and markers to indicate formations and peaks and suchlike. Like a real map."

### 18.1 Three kinds of view at every level, on the one stage

Every level keeps True, Wireframe and Chart (the Style chip of 14.11; "3D" is the lit model between them). They are three ways of drawing the same tree nodes under the same camera pose, not three engines:

| Style | Drawn by | Between levels |
|---|---|---|
| True | Light, Body, Ground, Mesh in physical units | continuous refine with a flux-conserving dissolve (sections 2 to 7) |
| Wireframe | Lines over the same nodes (extents, orbits, grids, outlines) | continuous refine; a child's lines fade in as its parent's fade out |
| Chart | Lines and flat symbols on a page, one page per level | no blend: zoom on the page, then flip (18.2) |

Rule for every UR package: a level is not "on the one stage" until all three styles draw there. A package that moves a level's True and leaves its Wireframe or Chart on the old page has not finished.

### 18.2 Chart: zoom on the page, then flip the page

In Chart there is no cross-dissolve and no flux matching. Each level has one kind of page:

| Level | Chart page |
|---|---|
| Web, Filament | the web as strands, knots and voids |
| Galaxies nearby | the group: galaxies as type symbols at their places |
| Galaxy | the galaxy plan: arms, bar, spurs, your systems |
| Local stars | the star chart: stars by type, routes, borders |
| System | the orbit chart |
| World | the planet map |
| Ground | the contour map |

Moving down: the wheel, pinch or the marker zooms the current page physically toward the target. When the target passes the same pixel threshold that True uses to refine, the page flips to the next level's page, already framed on the target. The flip is a cut or a page turn of about a fifth of a second; nothing from the old page is drawn over the new one. Moving up is the same in reverse. Only one page is ever drawn, so Chart is the cheapest style and the Grand Zoom in Chart should be the fastest of the three.

Always a picture still holds: while the user zooms on a page, the want list asks for the next page's rows. If they have not arrived at the flip, the new page shows its frame, grid and the target's symbol, and fills in.

The last page is a real map. Ground in Chart is a contour map of the area: contour lines from the same height tiles True's ground uses, with the interval chosen by the scale bar's ladder (17.6); index contours heavier and numbered; spot heights as crosses with the height; markers and names for peaks, cave mouths, landed craft and other formations, from the feature labels the kernel already keeps; water and ice as flat tints. The user's own points of interest are on it too (Alex 19 Dec 09:26, cmsg_01GfHXPYo5jriztTyorb19BHMNjdGyE7pVMubs1Pzw1imp: "And the or own pois of course", read as "and our own points of interest"): places the GM or players have added, and postcards taken here, drawn with their own marker so they are told apart from natural features, and pressable to open their card. It is drawn by Lines and flat symbols like every other page. The step from the planet map to the contour map is a zoom into a map area, not a flip to a different kind of thing, so this one join may zoom straight through. Not checked in code: what today's "Map of here" already draws; the UR7 builder reads that first and builds on it.

The frame is unchanged in Chart: same level line, rail, panel, scale bar and time bar.

### 18.3 Galaxies that show their history, and a level that feels full

Two different amounts of work, as he says:

- **Every other galaxy: a quick type.** From what its halo row already holds (mass, spin, gas share, time since the last large merger), the kernel gives a type (elliptical, lenticular, spiral, barred spiral, irregular) and a handful of numbers (axis ratio, bulge share, arm count and pitch, colour). That becomes the node's summary shape, drawn by Light as a small shaped glow. No history is worked out for it. The type is read from the physical state and feeds only the look, never physics.
- **The galaxy we zoom into: its own scars.** Its True picture is built from its history rows, the same ones the history diagram shows. Each event leaves a drawn mark: a past merger gives a thick disc, a stream or a shell; a recent close pass gives a warp and a lopsided outer arm; a starburst gives knots along one arm; a quiet stretch gives a smooth arm. Light draws these as extra emitters with the flux the event accounts for, so the picture stays in physical units. A galaxy with a calm history may still look tidy; a ragged history must look ragged.

Both ride with UR2 for the drawing and with engine step E2 (haloes and galaxies rows) for the type and the marks.

Galaxies nearby feeling empty: at true sizes the two big spirals are each under twenty pixels across a three megaparsec view, and the rest are points. That is honest and will not feel full. Three ways to fill it are in question 24.

### 18.4 Which package builds what

- UR2: quick galaxy types as summary shapes; the home galaxy's history marks.
- UR4: the three styles on the one stage for Web, Filament and Galaxies nearby; the Chart page-flip rule itself (one small piece in the stage, used by every level after).
- UR5: Local stars in all three styles; the galaxy-to-local-stars join he is not yet convinced by is this package's acceptance film.
- UR6: System and World pages on the flip rule.
- UR7: the contour map.
- UF1 is not changed: the Style chip already offers the three.

### 18.5 Question

24. How should Galaxies nearby be made to feel full in True? (a) Keep true sizes and take a deeper, longer-lens exposure, so the background galaxies of the filament behind the group fill the field, each with its quick type shape, like a deep-field photograph. (b) Widen the level's reach so hundreds of galaxies are in frame, all as points. (c) Open at Readable scale, with sizes enlarged and labelled as such. Recommended: (a), with Readable one press away on the Scale chip; it keeps the accepted "true sizes" and the camera at maximum by default, and the galaxies it adds are already nodes in the tree.

### 18.6 Question 24 answered (Alex 19 Dec 09:29)

Alex (project chat, cmsg_01GfHXPYo5jriztTyorb19BHETnWWmxCJjS1xemdwrUzko): "Ieer reach on entry to get a feeling for galaxy sparseness up close but yeah a longer exposure to make a more interesting 'deep field' type view". His first word was "Wider" (his correction, 09:29, cmsg_01GfHXPYo5jriztTyorb19BH2FyxF6MVsGdfqtDW8QwS8G).

Both halves are built, in this order:

1. **On entry, the sparse truth.** Arriving at Galaxies nearby, the view is at true sizes with an ordinary exposure for the level, framed wider than the group, so the neighbouring groups are in view as well and the gaps between galaxies are what the eye meets first. A few small galaxies in a lot of dark: the user feels how empty it is. The words line says how far apart they are.
2. **Then the deep field.** Once the view settles, the Camera on Auto lengthens the exposure, and the fainter and farther galaxies behind the group come up over about two seconds, each with its quick type shape, until the field is full. The Camera chip shows the exposure growing. Nothing changes size or place; only the exposure changes, so it is the same honest picture seen for longer.

The user can hold either state from the Camera chip (a short exposure keeps the sparse view). Readable scale stays one press away. The entry framing is a single number on the level's `look` row. Starting value: about ten megaparsecs across, three times the group; the UR4 builder tunes it from the seam film so the home group is still found at a glance.

Built by UR4 (the level on the one stage and the exposure ramp) on UR2's galaxy types.

### 18.7 The zoom has to feel like a zoom (Alex 19 Dec 09:30)

Alex (project chat, cmsg_01GfHXPYo5jriztTyorb19BH7ZJt39h4ytK6WaHTPTmJ5V): "The zoom has to feel like a zoom. As you go into a galactic filament, those spots gradually resolve into galaxies when you get down to this level as they leave the edge of the screen."

The design already works this way (sections 2, 3 and 7); this states it as a requirement for True and Wireframe, with the three things a builder must not get wrong:

1. **The spots are the galaxies.** A point in the filament view and the galaxy it becomes are one tree node with one address and one place. The Filament view and the Galaxies nearby view must read the same galaxy rows (engine step E2), never two lists that happen to look alike. Until E2 lands, the adapter keys both views from the one list.
2. **Each one resolves by itself.** A galaxy changes from point to shaped glow when its own projected size passes the threshold, with its light conserved. Those near the target resolve first; those far to the side are still points as they leave the screen. There is never a moment when the whole screen swaps.
3. **The camera never stops or jumps.** One pose moves continuously; the spots stream outward and leave by the edges because the camera is closing in, not because anything fades. The exposure change of 18.6 happens after arrival and only brightens.

Acceptance for UR4: on the seam film from Filament to Galaxies nearby, pick any three spots in the first frame; each can be followed by eye, frame by frame, until it is a galaxy or has left the screen. Chart is the exception by his ruling of 09:25: it flips pages (18.2).

### 18.8 The Grand Zoom in all three styles, and the end-to-end pass (Alex 19 Dec 09:31 and 09:33)

Alex (project chat, cmsg_01GfHXPYo5jriztTyorb19BHFCT3dS6MUrv866QFbnUMmT): "All 3 view types. True, vector/poly and chart. We don't have to handle the identical, which should be capable of doing the grand zoom too." And (cmsg_01GfHXPYo5jriztTyorb19BHSNTgu4fKmJY8JtnU1ndDJ5): "Once you've got everything in place, feel free to throw a fable instance at this to try and get it working smoothly from end to end and to help make better decisions... we're going for that classic view that every science fiction movie has."

The Grand Zoom is one journey over one camera path. The style is a setting of the journey, and each style crosses a level in its own way:

| Style | How it crosses from one level to the next |
|---|---|
| True | each node resolves by its own projected size, light conserved (18.7) |
| Wireframe (vector and poly: the Lines, Vector, Flat and Flat lit looks) | the same continuous camera and the same per-node threshold; no light to conserve |
| Chart | zoom on the page, then flip the page (18.2) |

How Wireframe does the zoom, stated in full since section 18.1 only gave a line:

- A node's wireframe is its outline at its extent plus its structure lines (a filament's spine, a galaxy's disc ring and arm curves, a star cell's box, an orbit, a world's graticule, a ground tile's mesh edges). The Flat looks fill the same shapes with unlit or simply lit polygons from Body and Mesh.
- When a node's projected size passes the threshold, its children's lines fade in over the same short interval True uses for its dissolve while the parent's structure lines fade out. The parent's outline stays a little longer as a faint frame, so the eye keeps its place.
- Lines keep a constant width in pixels at every depth, so nothing thickens or thins through the zoom. Labels follow the HUD chip and the same threshold.
- It needs only extents and frames, which every node has before any picture data arrives, so Wireframe is always ready first and is the fallback picture when True's data is late.

Acceptance for the journey: three seam films for each join, one per style, made by the same script on picture time. A join is finished when all three pass.

The end-to-end pass: when every level is on the one stage (after UR7), package UR9 becomes a Fable pass over the whole zoom in all three styles. It watches the films, decides pacing, exposure ramps, thresholds and what to hold or drop at each join, and hands numbered changes to Opus builders; it does not write code. Its aim is his: the classic continuous zoom of science fiction films, from the web to a rock on the ground, with no cut in True or Wireframe.

### 18.9 Three styles, the same everywhere (Alex 19 Dec 09:34)

Alex (project chat, cmsg_01GfHXPYo5jriztTyorb19BHTUwp1Wk9hLDfTcX6ieHGUs): "Those three types of views need to be consistent across the UI. I think we have messed with them slightly, but that aligns with the same tidy up. Obviously, once you get down to a planet, you have cutaway views, interior views, and things like that. Those are separate things, but as you said, you've dotted those on extra clicks, so I think we're good."

This corrects sections 14.11 and 18.1, which listed four entries on the Style chip (Chart, 3D, True, Wireframe). The Style chip has exactly three entries, in this order, with these names, at every level and on every screen that shows a picture: **True, Wireframe, Chart**. None is ever missing or renamed at a level. "3D" is no longer a style. (First written here as a fold into Wireframe; corrected by Alex the same morning, see 18.10.) Ground has a Chart now (the contour map, 18.2), so no level greys a style out.

Cutaway, interior, planet map as a projection, history and the like are not styles. They are ways of looking at one thing and stay in that level's list on the level line (17.1), one extra press away.

Built with the frame: UF1 makes the chip and its three entries; each UF package removes that level's own style switch as it moves the level into the frame.

## 19. One HUD, the same over every style and level (Alex 19 Dec 09:35)

Alex (project chat, cmsg_01GfHXPYo5jriztTyorb19BH8Rp8WQEFbJCaQZgR5aVEQY): "Obviously, we have extra HUD and new items. Things like landing on the polygon view. We need to have equivalence across all of them. There is probably no harm in having the... polygon HUD on the true view. So consider those elements as well as you go deeper and how they're shared across each map type, just to bring together one coherent, consistent user interface that keeps all the same tools in the same place across all levels in order not to confuse the user."

### 19.1 Today (read from main `9bf0d2d9`)

Each view declares for itself which styles have a HUD and which elements it draws, so they have drifted:

| View | HUD offered in | Not in |
|---|---|---|
| Galaxies nearby (cluster-map) | 3D, True, Wireframe | Chart |
| Galaxy | 3D, True, Wireframe (one screen), all four (another) | Chart on one screen |
| System | all four; the only view with the flight elements | |
| World (body) | Chart, True, Wireframe | 3D |
| Window | True only | the rest |
| Ground (surface) | 3D, True, Wireframe; its landing HUD is its own markup | Chart |
| Sector, hazard, cutaway | Chart only | |

Declared element lists are two: picture (Names, Orbit lines) and flight (Tracks, Flight, Inset map, Trajectory, Horizon, Why?), plus six overlay layers the HUD switch hides on diagrams (grid, unsurveyed, distances, orbits, labels, range). The ground's landing HUD is outside these lists. Not read: what each view's HUD draws line by line; each UF builder checks its own level against 19.3.

### 19.2 The rule

1. **The HUD is one layer.** It is drawn by Lines and labels over the picture from the same tree nodes and the same camera pose, whatever the style underneath. An element is written once and appears identically over True, Wireframe and Chart. The landing HUD first built on the polygon view is therefore available over True with no second version.
2. **One list of elements, in one order.** An element declares the levels where it means something. At a level where it means nothing it is absent from the list; it is never offered in one style and withheld in another.
3. **One place.** The HUD chip on the bottom line (Off, Names, Names and lines, then the pick-list of elements). Field stays its own switch beside it. Nothing about the HUD lives anywhere else on the screen.
4. **Chart draws some of it as part of the page** (names, orbit lines, grid). The same ticks still turn them off, so a postcard in any style has exactly the elements chosen.
5. **Tools follow the rail rule** (17.10): the same fixed group in the same place at every level and style; contextual tools beneath.

### 19.3 The elements, by level

W = Web and Filament, N = Galaxies nearby, G = Galaxy, L = Local stars, S = System, P = World, Gr = Ground. Every element is offered in all three styles at the levels marked.

| Element | W | N | G | L | S | P | Gr | Today |
|---|---|---|---|---|---|---|---|---|
| Names | yes | yes | yes | yes | yes | yes | yes | "names", System 3D only draws it |
| Grid and scale rings (grid, range rings, distances) | yes | yes | yes | yes | yes | yes | yes | overlay layers on diagrams |
| Paths of motion (orbit lines; star drift at L; the Sun's orbit at G) | | | yes | yes | yes | yes | | "orbits" |
| Your places (points of interest, postcards taken, your systems) | yes | yes | yes | yes | yes | yes | yes | scattered |
| Unsurveyed | | | yes | yes | yes | yes | yes | overlay layer |
| Tracks (craft: flown solid, plan dashed) | | | | yes | yes | yes | yes | flight, System only |
| Flight figures, with Why? beneath | | | | yes | yes | yes | yes | flight, System only |
| Trajectory gates | | | | | yes | yes | yes | waits for the flight film |
| Horizon | | | | | yes | yes | yes | waits for the flight film |
| Landing (site marker, verdict, slope and hazard tint, descent path, height above ground) | | | | | | yes | yes | ground's own markup |

The flight list's "Inset map" is dropped as an element: the level line and Back already answer "where is this in the whole path".

### 19.4 Who builds it

- UF1 builds the HUD chip, the one element list in `ui-contract` (the two lists and the landing HUD merged, each element with its levels), and the rule that a view no longer declares HUD per style.
- UF2 to UF4 each move their level's HUD drawing onto the shared layer and delete the level's own, checking the row above for their level.
- The landing elements over True come with UF4 (ground); the flight elements at Local stars come with UR8 (craft as tree nodes, 16.2).

This section is the list builders need before UF2 to UF4; no further design is owed for it.

### 18.10 Where "3D" goes: into Chart (Alex 19 Dec 09:37)

Alex (project chat, cmsg_01GfHXPYo5jriztTyorb19BHWKFyQhd1CvQcBPwSaFMVnc): "I think 3D becomes redundant when you have true and polygon, both versions of 3D. What it was going to be was a 3D chart view. The chart view is already 3D when applicable. So I'm happy to just keep chart. Effectively, a 3D chart and a 2D chart are the same thing. It's effectively maybe a lock switch to lock a single perspective, like overview."

So the three styles stand, and today's "3D" is Chart seen from somewhere other than straight above:

- Chart is one style. Its page is laid in space like everything else and can be tilted and turned where depth means something (web, group, galaxy, stars, system, world).
- The flat chart is Chart with the view locked to the overview. The lock is the "Seen from" chip that the frame already has: **Above** is the locked overview (the old 2D chart), and Tilted, Edge-on and Free are the old 3D chart. No new control is added.
- Chart opens Seen from Above at every level, so it looks like the chart people know; one press tilts it. Edit, which opens in Chart, therefore opens on the flat page.
- A postcard keeps the style and where it was seen from, as it does now.
- Wireframe keeps its own looks (Lines, Vector, Flat, Flat lit); nothing moves into it.

For the builders: each level's `"3d"` style entry is removed as the level moves into the frame, and a kept choice of 3D is read as Chart seen Tilted. The page-flip rule of 18.2 is unchanged; a tilted page flips the same way.

## 20. A "Diagram" lens, the 2D canvas quality and the governor as one mechanism (proposal; Alex 19 Dec 09:38 said "maybe")

Alex (project chat, cmsg_01GfHXPYo5jriztTyorb19BHAJ7pYbyZgRhWtcCiAnu9s3): "On SSE3, and legacy we had diagrammatic views. I think those are largely redundant. However, I think they are still useful within the true view for low-performance devices to just show simple spheres rather than fully rendered worlds. Maybe what we have is a lens called diagrammatic which removes all the wavelengths and just replaces your world with a diagrammatic version, like the chart."

### 20.1 Three things that want the same picture

| Thing | Who sets it | Today |
|---|---|---|
| Quality "2D canvas" (Performance, PR 1247, read at main `9bf0d2d9`) | the user, for the whole device | every stage and globe draws its plain picture with no GPU (`backend: "canvas2d"`) |
| The governor on slow GPUs (`true-run.ts`) | automatic, for a moment | lowers detail while frames are slow |
| A "Diagram" lens (his proposal) | the user, for one view | does not exist |

All three ask for one thing: a world drawn simply instead of fully.

### 20.2 The one mechanism

Every tree node already has a summary: a colour, a brightness and a shape, which is what is drawn before the node refines (section 2). For a world the summary is a plain lit sphere in the world's own overall colour, with rings or an air rim as a simple mark if it has them. That is the diagram version, and it already has to exist for the zoom to work.

So "plain" is not a fourth style or a second renderer. It is a **detail ceiling**: draw worlds as their summaries and do not refine past them. Three callers set the ceiling:

- **The Diagram lens** sets it for this view, by choice. It sits on the Lens chip with the other non-wavelength lenses (Structure, Life-friendly). With it on, the band lenses do not apply and each world takes the colour of its symbol on the Chart, so True in Diagram and the Chart agree at a glance. The words line says so: "Diagram: worlds drawn as plain spheres in their chart colours." A postcard keeps it like any lens.
- **Quality** sets it for the device. "2D canvas" means the ceiling is always plain and the plain picture is painted without a GPU; the GPU qualities leave the ceiling open.
- **The governor** sets it for a moment when frames are slow or data is late, and lifts it again. This is also the "fast rough one first" that the pictures rule allows.

One summary per world, worked out once by the kernel and kept; one plain drawing of it per backend (Body's summary material on the GPU, the canvas painter on 2D canvas), both fed the same colour and shape so they match. Stars, glows and the HUD are unaffected: they are already cheap.

The old diagrammatic views of SSE3 are not brought back as views. What they showed is Chart (any level) and True under the Diagram lens.

### 20.3 Who would build it

- UR6 (systems and worlds on the tree) already builds the world summary and its drawing; the detail ceiling is one more input to its refine test.
- UF3 (World into the frame) adds the Lens entry.
- The 2D canvas quality keeps working as merged until UR6, then reads the same summary instead of its own plain picture.

### 20.4 Question

25. Add "Diagram" to the Lens chip in True as above, with 2D canvas and the governor using the same plain picture? Recommended: yes. It costs almost nothing because the summary sphere must exist anyway, and it gives slow devices and busy scenes one honest, labelled look.

## 21. The last level on a world with no ground: the dive (Alex 19 Dec 09:42)

Alex (project chat, cmsg_01GfHXPYo5jriztTyorb19BH9ytdo4q7R4FmxBmeSi7qXp): "look at the previous version. I think we've done most of the work, but that's actually one of the more interesting parts, which is the view as you enter the gas giant. Unlike terrestrial worlds where you land on the surface, when you land on a gas giant, you start at its cloud tops. Because we don't really have a map per se of a gas giant because everything's always moving, it means we can do something more interesting and dive into the gas giant. It will hopefully look magnificent with the various bits of clouds we've got as it gets darker and the views change. Again, we'll have an automatic iris that shows you the change of colour as you go through the various cloud layers. In SSE3, we have to stop at I think 100 kilometres down because the physics starts to get seriously weird and we honestly couldn't get a spaceship down any further because of the density. But hull pressures and things like that and whether it's safe to go outside, that's the sort of critical information you would need around a gas giant."

And (cmsg_01GfHXPYo5jriztTyorb19BHXP6U1qnkMkokfKsc56d9si): "See colours and distances using props on the pic (optional hud elements?)"

### 21.1 What exists (read 19 Dec; SSE4 main `9bf0d2d9`, SSE3 `f42da24`)

- **SSE3** has a depth view (`src/lib/physics/depthView.ts`): a slider down the giant's column with the cloud decks, colour and visibility at each level. It stops at 100 bar, not 100 km, and its own comment gives the reason: below that its temperature law and light sums have not been checked, so "the slider stops". The limit is the model's honest range.
- **SSE4** has track FH, "From here" (`handover/design/SSE4-from-here-design.md`, accepted by Alex 25 Nov; status `handover/status/from-here.md`). Built in a first cut: the column continued down with real deck tops and bases and checked ranges (FH1), light down the column by wavelength with the air's own glow (FH2), the read (FH3), a standing view at any height with "As lit" and Long exposure (FH8), decks as billowed layers with a thick-air sky (FH9), and a "Go down" view that a giant's Surface opens. Not built: cloud as volume, shafts and towers (ladder package L11), the four styles inside a giant (ladder V5: "Chart as the sounding diagram, 3D and Wireframe as deck surfaces"), and the Aids (FH10 to FH12).
- The flight side already prices a dive as a pass and says the deepest the hull stands "comes with the dive's own course" (`crates/sse-nav/src/places.rs`).

So he is right that most of the work is done or designed. What this section adds is where it sits in the one engine and the one frame.

### 21.2 The level

The eighth place on the level line is the same level for every world; its word comes from the world. A world with a solid or liquid surface says **Ground**. A world with none says **Depths**, and entering it starts at the cloud tops. The rule is physical (is there a surface to stand on), not the class name, so a deep ocean under a shallow air or any fluid world later uses the same mechanism: the station can be anywhere in a fluid, which is track FH's founding idea.

In the tree, the world's column is its children by depth: each cloud deck and clear layer is a node with its top, base, what it is made of and how it scatters and glows (FH1 and FH2 give these). The camera pose is the world plus a station: latitude, longitude and height. Going down is the same continuous zoom as everywhere else; decks refine from flat sheets seen from above into volumes as they fill the view.

There is no map of the place because it moves, as he says. What stands in for a fixed address is the station and the time.

### 21.3 The three styles on the dive

| Style | Shows |
|---|---|
| True | the decks as cloud volumes drawn by Light with absorption, shafts and towers (L11); the sky by the thick-air sums; it darkens and reddens or blues with depth exactly as the light sums say. The one camera on Auto is the automatic iris: the Camera chip shows the exposure lengthening layer by layer, and "As lit" holds it fixed so the darkening itself is seen. |
| Wireframe | each deck's top and base as a line surface, towers as outlines, the station's plumb line with depth ticks, a horizon ring. Needs only the column's extents, so it is there first. |
| Chart | the sounding: a real chart of the column, pressure and depth down the page, temperature and wind as curves, each deck a labelled band in its colour, the station as a marker that moves down it, and the limits of 21.4 as ruled lines. Seen from Above it is the weather plan at the station's level, stamped with its time because it will not be the same tomorrow. |

The world map to the sounding is a zoom into a place on the map, like the contour map (18.2), so that join zooms straight through.

### 21.4 How deep: from the world and the craft, never a typed number

(Corrected by 21.9: the craft's limits in point 1 warn and do not stop the dive.) The dive ends at the first of these, each shown as a line on the sounding and said on the words line when reached:

1. **The craft's limits**, when a craft is being followed or flown: the pressure its hull stands, the heat it stands, and the depth from which it can still climb out. These come from the craft's design and the dive's own course on the flight door.
2. **The end of the model's checked range**: the column carries the range over which its laws have been checked (FH1). Below it the view stops and says why, as SSE3 does. This limit moves down as the physics is extended, with no number to edit.
3. **A surface**, if the world has one far below.

With no craft, in Explore, only 2 and 3 apply: the camera may go where no ship could, and the craft lines are simply absent.

### 21.5 What the user needs to know there: HUD elements

Added to the one HUD list of 19.3, at the World and Ground or Depths levels, over all three styles:

| Element | Shows | Note |
|---|---|---|
| Outside | pressure, temperature, what the air is, wind, radiation, and one verdict with its reason: safe to go outside, safe in a suit, or not survivable | every world, not only giants; it is the question at any landing |
| Hull | outside pressure and heat against the followed craft's limits, as margins, and the depth left before each limit | only with a craft followed |
| Depth | height above or below a named level (cloud tops, the one bar level, the ground) | replaces "height above ground" on a world with none |

The Landing element of 19.3 reads as Descent on a dive: path, rate and the level aimed for.

### 21.6 Props in the picture (proposal; he asked "optional hud elements?")

Yes, and the accepted FH design already has them as four Aids "off by default, folded under the HUD chip": Range markers (posts, buoys or floaters at known distances), a Colour card held in a glove, a Light meter, and Listen. They become four optional elements of the one HUD list, off by default, offered at the World and Ground or Depths levels on every world:

- **Range markers** are objects of known size at known ranges placed in the scene and lit by the scene, so haze and distance are read the way a pilot reads runway markers. They fade with real visibility.
- **Colour card** is a card of known colours held in the picture and lit by the local light, so the user sees what the light there does to colour. A Lamp switch lights it with white light to compare, which is his earlier point that a lamp is how you see the card in normal light.
- **Light meter** is the Camera chip's reading shown in the picture.
- **Listen** stays an aid for sound.

They are drawn by Mesh under the scene's own light, not painted on top, so they are true to the place. In Wireframe they are outlines; on the Chart the range markers are rings at their distances.

### 21.7 Who builds it

- Track FH's builder ("Build the views from inside a giant") keeps the content: L11 volumes, V5 the three styles inside a giant, FH10 to FH12 the Aids.
- UR7 (the last level onto the one stage) covers both forms of the level: Ground and Depths share the station, the camera and the join from the World level. Light needs absorption for cloud volumes; that was left for later in UR1 and is needed here, with L11.
- UF4 puts the level in the frame with the Outside, Hull and Depth elements and the Aids as HUD entries.
- The craft limits come from the flight door's dive course (ship-flight track).

### 21.8 Questions

26. The last place on the level line reads "Depths" on a world with no surface, and "Ground" otherwise. Recommended: yes.
27. The four Aids become optional HUD elements, off by default, at the World and last levels of every world. Recommended: yes.
28. With no craft followed, Explore may dive below where any ship could go, down to the end of the checked physics. Recommended: yes; Play is bound by the craft.

## 22. Alex's answers of 19 Dec 09:45: Chart is the default; question 25 yes

Alex (project chat, cmsg_01GfHXPYo5jriztTyorb19BHRPYGJpwHNQUeo63hn29miM), answering the coordinator's five points: "2 to 5 above, I agree. I think chart view is the default for most. They are welcome to turn on true. You may even need to warn that it may be slow. I guess wireframes should work well enough on mobile devices."

### 22.1 What he agreed

- **Every deep-field galaxy is a real place.** The galaxies the long exposure brings up (18.6) are tree nodes with addresses, so each can be pressed, has a card and can be zoomed to. Nothing in a True picture is backdrop that cannot be visited.
- **A Chart postcard reopens on its page.** Chart never blends, so any camera pose belongs to exactly one page; the postcard keeps the level with the pose and reopens that page.
- **Phone freezes at joins stay a thing to measure.** The fixed material set and the budget "no new shader program during a zoom" (section 8) are the cure in the design; UR4's acceptance includes the phone measurement, and until that is taken it is a guess.
- **Question 25 is yes.** The Diagram lens, the 2D canvas quality and the governor are the one detail ceiling of section 20.

### 22.2 Chart is the default style

This replaces the answer to question 20 (Edit in Chart, Explore in True, Play as sent).

1. **A fresh device opens in Chart, seen from Above, on every desk and at every level.** No device test decides it: Chart is simply where everyone starts.
2. **The style is kept per device, like the lens.** Once the user chooses True or Wireframe it stays chosen at every level and desk on that device until they change it. So "for most" decides itself: people who never touch the Style chip stay in Chart; people who want True get it everywhere after one press.
3. **True says when it may be slow, and never refuses.** When True is turned on, or is running, on a device where frames are measured slow (or where the backend is the 2D canvas or the phone fallback), the words line says once: "True may be slow on this device. Wireframe is lighter." with Wireframe and the Diagram lens one press away. The test is measured frame time, not a device name.
4. **Wireframe is the light 3D style** and the one recommended on phones; it needs only extents and lines (18.8).
5. **Things made to be looked at carry their own style.** A postcard, a view the GM shows to players, the Grand Zoom film and the front page's guided walks open in the style they were made in; on a device where that style is slow they open in Chart with "Show in True" one press away.

Effect on the packages: Chart must be right first at each level, since it is the first thing seen. Each UR package's order of work is Chart, then Wireframe, then True, and UR4's page-flip rule moves to the front of that package.

The mock-up now opens in Chart at every desk and draws Chart as a paper page.

### 21.9 Questions 25 to 28 answered; the craft's limit warns and does not stop (Alex 19 Dec 09:50)

Alex (project chat, cmsg_01GfHXPYo5jriztTyorb19BHCXGaG3CTQY76zwcM81TeHX): "25-28 agree on all assessments. However, we can let them dive the ship deeper than its own design allows. You'll just start getting a lot of warnings. This is the point the GM can have a great deal of fun putting the players under the pressure to the sounds of a hull pinging... I think between that and dozens and dozens of warning messages you let them do it, but it's up to the GM for them to start doing it. You can give the GM any information about how likely the ship is to survive at this sort of pressure. That's all great stuff to give the players a sense of terror."

Questions 26 ("Depths"), 27 (the Aids as optional HUD elements) and 28 are yes. This corrects 21.4, point 1, and question 28's "Play is bound by the craft":

- **The craft's limits are warning lines, not stops**, on every desk. A ship may be taken below the depth its design allows. Only the end of the checked physics, or a surface, ends a dive.
- **Warnings grow with the overshoot.** Past each limit the Hull element changes from margin to excess ("hull at 130% of its rated pressure"), the limit lines on the sounding are crossed in the warning colour, and the words line carries a stream of specific warnings that come faster the deeper it goes: which limit, by how much, and what gives first. They are worked from the craft's design and the outside conditions, so they are true warnings and differ ship to ship.
- **The GM decides and is told the odds.** Going past a limit in Play is the GM's move, not a player's. The GM's view adds what the players do not see: the chance the ship survives at this depth and for how long, and the same for the climb out, from the craft's limits and the kernel's conditions. How that chance is reckoned is a block in the craft's physics, with its row in the fudge register if it starts as an estimate.
- **Players feel it; they are not shown the number.** What the players get is the warnings, the Hull readout and the sound.

The sound of the hull under pressure, and the audioscope it belongs to, are designed in the thread "Design the audioscope and ground weather". This design only provides what it needs: the Hull element's excess over each limit is a value any sound can be driven from.

Builders: the limit lines and warnings with UF4's HUD entries; the survival reckoning with the flight door's dive course (ship-flight track).

### 21.10 Joins with the audioscope and ground weather design (19 Dec)

Storms on a dive, their lightning and glowing vortices, and all sound are designed in `SSE4-audioscope-and-ground-weather-design.md` (thread "Design the audioscope and ground weather"; its section 15 is the stormy dive, section 5 the hull sound). Four joins with this section, none in conflict:

1. 21.2: the dive's station latitude and longitude are passed to the column read, so a dive into a storm differs from a dive into calm. Today's "Go down" view always asks at latitude 5, longitude 0; that fixed place goes when the level moves onto the one stage (UR7).
2. 21.5: the Hull element has a third margin, buffet (rough air, a craft physics block), beside pressure and heat; hazards by level are ruled beside the sounding on a giant. Accepted by Alex 19 Dec 15:09 (cmsg_01GfHXPYo5jriztTyorb19BHWTQ2pQu9WQwepzNLkKFDKe, "Yes to both", answering the coordinator's question on buffet as a third limit on every craft, as relayed by the audioscope thread): buffet is a warning line like pressure and heat under 21.9, it feeds the Hull excess, and the GM's survival figure includes it.
3. 21.7: lightning and vortices are drawn inside L11's cloud volumes by Light, so they follow L11.
4. 21.9: the GM's survival figure includes buffet.

The audioscope is its own chip beside the Lens chip on the bottom line (Alex agreed in that thread). It is the frame's one place for sound, the same at every level.

## 23. Every bright thing is a light: bounced light and more than one star (Alex's question, 19 Dec 22:02)

Alex (project chat, cmsg_01GfHXPYo5jriztTyorb19BHMGqwhd11CjsymPX9CMCjgM): "Does our render system provide bounced light reflecting back out? And do binary stars both project light?"

### 23.1 Today (read directly from main `ef837726`)

| Light | State | Where read |
|---|---|---|
| Sunlight bounced once off the ground into nearby shadow, onto cliffs, rocks and the lander | built (LT2); uses one mean ground reflectance round the site, a fudge register row | `gpu-surface.ts` `bounce`, `gpu-ground.ts` `bounceOf` |
| Sky light: the air's scattered light onto the ground | built | `gpu-surface.ts` `skyLightOn` |
| Planetshine (a world lighting its moon's night side, earthshine) | not built; queued as SH3 on the light door (LD2) | `handover/status/shade.md`, `light-door.md`; `gpu.ts` says a True night side "is black until reflected light from a neighbour... is added" |
| Ringshine (rings lighting their world's night side) | not built; queued as SH2 | same |
| A world's light onto a ship or station | not built; ships and stations are lit by one sun and a fixed fill of a quarter, which is not a fact | `gpu-ship.ts`, `gpu-station.ts`, `builder-scene.ts` |
| A second star | drawn, with its own face, glare and gas stream, but it lights nothing | below |

Only one star lights a scene. The stage's light is a single record (`GpuLight`: one `at` or one `from`), and the renderer adds one point or one directional lamp from it (`gpu.ts`). The System view fills it from the one body with no parent, the primary (`System3D.svelte` `lightFor`, `daylightOf`); shadows and eclipses are cast from that one star (`shadeFor`); the ground has one sun direction and one sun colour (`Surface.svelte` `sunDirection`, `gpu-surface.ts`); the Body globe has one `from`. The stage's newer `lights` list is typed for "the star(s)" but is drawn from as one. Not checked: whether the kernel's climate already counts both stars' heat on a world.

### 23.2 The design

The tree already holds what is needed. Every node's summary says how much light it sends out by band and from where: a star by shining, a world or ring by reflecting, a craft's lamp by its lumens. So lighting is one rule:

- **A surface is lit by the nodes round it, each as a light with its own direction, colour and strength in physical units.** No light is special. A second star is simply a second entry. A planet beside its moon is an entry whose strength is the sunlight it reflects toward the moon (its summary, by phase). Rings are an entry for their world. A world under a ship is an entry for the ship.
- **Few at a time.** For each thing drawn, the lights are sorted by what they deliver there and the brightest few are used in full (direction, shadow, colour); the rest are summed into one soft term. A fixed small number, so the material set of section 8 stays fixed.
- **Shadows and eclipses per light.** Each full light casts its own, so a world between two suns has two shadows and a double sunset, and an eclipse of one sun leaves the other's light.
- **The sky and the air take each light too**, so two suns give two discs and the sky's colour from both.
- **Exposure is unchanged**: the one camera meters whatever arrives, so earthshine on a new moon shows at a long exposure and not at a daylight one, as it really does.

The fixed fills on ships and stations go when their real lights arrive; illustrative styles (Chart, Wireframe's lit look) keep their named fill, since they are not claims about light.

### 23.3 Who builds it

- UR6 (systems and worlds on the tree) carries the list of lights and the second star, with the light door's LD2 giving planetshine (SH3) and ringshine (SH2) as its first reflected entries.
- UR7 takes the same list on the ground: two suns, their shadows and sky.
- UR8 takes it for craft and removes their fixed fill.
- A second bounce on the ground, or bounce between cliffs, is not planned: one bounce from the mean ground is the fudge that stays, in the register.

### 21.11 Flying a dive from the orbit choices, and things that float there (Alex 19 Dec 22:52)

Alex (project chat, cmsg_01GfHXPYo5jriztTyorb19BHGrZgBLnXymRryFLRzX4o6v): "Have we added a means for constructs to be placed in gas giants/Venus like for balloons, etc. and a means of piloting ships into the depths. Part of orbit selection. Perhaps have a bottom orbit of planet dive and below that point selection you sink into calm or storm and maybe come across a construction floating there. Seems very doable and very cool."

On 6 Dec he had ruled floating things "a future interest only". This message raises them now; question 29 asks when.

**What exists (read directly from main `ef837726`):**

- *A dive as a destination: half.* The flight door's list of places at a world has a "dive" entry for a world with no ground ("Into X's air"), beside low, synchronous and high orbit (`crates/sse-nav/src/places.rs`). It is priced as a fly-past, and its own note says "the deepest the hull stands, the stay and the climb out come with the dive's own course". That course does not exist: no depth is chosen, no place on the world is chosen, nothing is flown down and back.
- *Where a balloon could float: the sum exists.* The surface survey works out an aerostat band: the heights where pressure and temperature are tolerable, and how long the wind there takes to carry a balloon round the world, with Venus as its test case (`crates/sse-surface/src/cover.rs` `aerostat_band`). The survey's own note says a giant "has no layers or register"; I did not confirm whether a giant gets a band.
- *Placing a construct in the air: no.* A construct can be put round the star, in orbit at a world, or on its ground (`packages/ui-contract/src/by-hand.ts`: "in orbit above it, or on its ground"; its states are in flight, docked, landed). There is no state for floating at a level, so the aerostat band has nothing to place.
- *The view:* the "Go down" view exists for giants in a first cut and always looks at one fixed place (21.10).

**The design.** Three small pieces that join what exists:

1. **Dive is the lowest rung of the orbit choices.** Below low orbit the list offers Dive on any world with air deep enough to fly in, not only a world with no ground. Choosing it opens two picks, in the one place picker the flight design already has:
   - *Where*: a point on the world's weather map as it is now, with the calm bands and the storms marked, since the kernel knows where they are. Calm or storm is simply which you point at; the storm dive is section 15 of the audioscope and weather design.
   - *How deep*: a level on the sounding (21.3), offered as named stops (cloud tops, each deck, the aerostat band, a floating construct's level) with the craft's three limits ruled across it.
   The flight door then works the dive's own course: entry, descent to the level, the stay (held by lift or by thrust), and the climb out, priced like any trip, with the pressure, heat and buffet margins at the deepest point. Players never hand-pilot, so this is a course chosen and then flown. Going below a limit is 21.9.
2. **A construct can be "aloft".** One new state beside in flight, docked and landed: at a world, at a level, at a latitude and longitude that drift with that level's wind. Its place at any date comes from the kernel's wind at that level, so it is as fixed in time as an orbit. Whether it can float there is a craft physics block (its lift against the air's density at that level), and the aerostat band is the level suggested when placing one. It applies to any world with air: Venus, Titan-like worlds and giants alike.
3. **You come across it.** An aloft construct is a tree node in the world's column (16.2), drawn by Mesh under the scene's own light from the World level down, a marker at its level on the sounding, and an entry in the place list ("Dock at the cloud station"), so a dive can end at its door. Diving nearby in Explore, it is simply there.

**Who builds it.** The dive course and the picks: the ship-flight track (the flight door). The aloft state and placing: the constructs track with by-hand placing. The picture: UR7 (Depths) and UR8 (craft as tree nodes). None of it needs new render mechanisms.

**Questions.**

29. When? Recommended: the two kernel pieces (dive course, aloft state) are small and stand alone, so queue them in the flight and constructs tracks now; the pictures arrive with UR7 and UR8 in their turn.
30. If a construct is placed aloft where it could not float, keep it and stamp it implausible with the reason, as GM reshape events are? Recommended: yes ("suggest, never refuse").
31. One state for anything held in a fluid at a level, so the same piece later covers a ship or habitat afloat on or under a sea? Recommended: yes; it is the same station idea as the dive.

State of 21.11's questions, 19 Dec 22:54: questions 30 and 31 are taken as settled by Alex's standing rules, as the coordinator's reading and not his own answer to them ("Implausible is not a limit" and suggest, never refuse, for 30; one general mechanism over specials, for 31). Question 29 is with Alex; the coordinator recommended queuing the two kernel pieces after the spring clean, not now.

Docking rule (Alex 19 Dec 23:03, project chat, cmsg_01GfHXPYo5jriztTyorb19BHF6HX6nyy3reyzYoNv6pHJX): "I guess we assume anything that moves can rock with everything else. Makes logical sense. GM may say airlocks are incompatible but that is just a game thing. We can just assume." Read as "dock" (the coordinator's reading). So for 21.11 point 3 and everywhere a trip ends at a construct: any craft can dock with any construct, in orbit, on the ground or aloft. The program makes no compatibility check on ports, airlocks or size and never refuses a docking for that reason. Whether two airlocks fit is a ruling for the GM at the table, not a fact the program holds. The trip to get there is still priced and its margins still warn, as for any place.

**Question 29 answered.** Alex, 19 Dec 2026 23:03 (cmsg_01GfHXPYo5jriztTyorb19BHAb4qzL4cg7ZZRsPFiJjZAV): "All after spring clean." The two kernel pieces (the dive course on the flight door, and the "aloft" construct state) are queued for after the spring clean, not now. Their pictures still ride with UR7 (Depths on the one stage) and UR8 (craft and constructs as tree nodes). Nothing in section 21.11 is open with Alex.

---

## 24. On board: a deck is a place to stand, and the sky wheels with the spin (Alex's question, 19 Dec 23:14)

Alex, 19 Dec 2026 23:14 (cmsg_01GfHXPYo5jriztTyorb19BHEYdu2acMoQ82LSrmWiMTMp): "Did we add artificial gravity to ships and spinning them and can we build the hail Mary with extending section and spin. And will we see the spin on board and outside?"

Design only. The build waits for the spring clean and rides with UR8. The coordinator said yes to adding this section on 19 Dec 23:15 (its own decision as routine design work, not Alex's answer).

### 24.1 What exists (read at main `ef837726`)

- **The sums are built.** YD19's kernel half: a design's named states carry spin; blocks `sse.ship.spin_gravity` and `sse.ship.spin_lever` give felt gravity at each habitat deck and the radius of a ship let out on one cable (`crates/sse-kernel/src/ship_states.rs`, `handover/packages/YD19-ship-states.md`).
- **Nothing turns on screen.** `gpu-ship.ts` and `gpu-station.ts` draw no spin and no change between states. The states strip in the Shipyard is not built (YD19's renderer half, Shipyard design section 21 points 2 and 8; the Yard is paused since 9 Dec).
- **An inside view is already designed, but it is not on a deck.** Ship flight design 9.3, "From inside": the eye sits at the ship's place and looks the way it is going or out of a side window; the ship is not drawn; it is the free camera's "Enter" or "Look from" on a ship; "what is seen through a real window or from a real bridge waits on ships having interiors". The jungle drop plan (`SSE4-jungle-drop-golden-shot-plan.md`, beats 8 and 9, section 5.4) uses that same view for the drop ship's window, with rain and glow on the glass (WX7) and shake from buffet. None is built.

### 24.2 The rule: one on-board view

There is one on-board view, and it is the pose this design already has (section 3): an anchor address and an offset. The anchor is a **station on a craft or construct**, exactly as the anchor on a world is a station on the ground (section 21.2 used the same word for the dive).

1. **A station is a named point in a part's frame**, with an "out" direction and an "up". A habitat part gives one by default at each deck (its floor, looking out through the wall); a cockpit or bridge part gives one looking along the ship's heading; a maker may add more by pressing a point on the part in the Shipyard. A stated design with no parts (an SSE3 import) has one station at its centre, and one at its spin radius if it spins.
2. **The camera rides the station.** Because a craft is a tree node (section 16.2, UR8) and its parts are its children, the station's frame is the part's frame in the ship's frame in the frame it flies in. If the ship's state has spin, the part's frame turns about the stated axis at the stated rate on the picture clock. Nothing else is needed for the sky to wheel: the stars, the sun and the world below sweep past the window at the true rate, and the sunlight through it sweeps the same way. On a cable-split ship the other half hangs overhead and stays still while everything behind it turns.
3. **"Up" is the felt gravity.** On a spun deck, up points at the axis; under thrust, up points along the thrust; in a parked ship on the ground, up is the world's. All three come from the state's sums and the flight door, so the view tips correctly when the ship changes state (spin-up over its stated change time, Shipyard design 21.8).
4. **The drop ship's window is the same thing with no spin.** The ship flight design's "From inside", the free camera's "Enter" and "Look from", the jungle drop's window view and this section are one view: the pose anchored to a station. "Look the way it is going" is the bridge station; "out of a side window" is a deck station. WX7's glass, the entry glow round the frame, the buffet shake, the Trajectory gates and the Horizon belong to this one view and are written once.
5. **What is drawn of the ship itself.** In the first cut, as the ship flight design says, the ship's own inside is not drawn: only a window frame, which is the outline of the part's own window detail where it has one, or a plain frame where it has none, plus any part of the ship that is outside and in view (the other half on its cable, a boom, a ring's far side). That is Mesh, already there once UR8 draws craft. Rooms and corridors are the interior sites design's, later, and would fill the same station without changing it.

### 24.3 From outside

A ship or station in a spinning state turns about its axis at its true rate in every style, on the picture clock, and a change of state plays over its stated time (cables letting out, halves parting, spin building). This is YD19's renderer half; on the one stage it is simply the part frames moving, so UR8 should take it in rather than build it twice. At real rates (a few turns a minute) the turn is visible at a glance near the ship and is a plain fact at any distance; when the clock runs fast enough that the turn would strobe, the ship draws with the stand-in rule (flourish design): a steady blur of its swept shape, settling when the clock slows.

### 24.4 In the frame (section 17)

- **Getting there.** "Enter" on a craft's card or object menu, the free camera's existing word. The level line's last entry reads the craft's name with its station as the way of looking, in that level's list ("Bridge", "Hab deck 2", ...), like Cutaway or Look up on a world.
- **Styles.** True: as above. Wireframe: the same view in line, the ship's outside parts and the window frame as lines, the gates and horizon at home here (the default players' Flight screen, ship flight 9.4). Chart: there is no chart from a window; Chart at a station shows the ship's own plan with the station marked, the spin arrow and the felt gravity at each deck from the sums, which is the page a navigator would want.
- **HUD (section 19).** One new element, **Spin**: turns a minute, felt gravity at this station, and the comfort verdict from the sums. It joins Outside, Hull, Horizon and Trajectory at this level. Under reduced motion the view can hold the stars still and turn a small ship marker instead (a setting; the facts do not change).
- **Sound.** The audioscope chip works from a station as from anywhere; the hull creak and airflow rows already key on the craft.

### 24.5 Builders and order

| Part | Who | When |
|---|---|---|
| States strip in the Shipyard; a ship can be set to split, let out and spin by pressing | Yard, YD19 renderer half | when the Yard restarts |
| Ships and stations turn and change state on the stage | UR8, taking in YD19's animated change | after the spring clean |
| Stations on parts (format: a point, out, up, a name; defaults per part kind) | Yard, small, with the strip | with the above |
| The on-board view: pose anchored to a station; Enter; level list entries | UR8 with UF4's frame | after UR8 draws craft |
| Glass, glow, shake | WX7 and the film (TV13), unchanged | as planned |
| Spin HUD element | UF1c's element list, entry added when the view exists | with the view |

No new physics, no core golden change: every figure used is already worked by YD19's blocks and the flight door.

### 24.6 Naming

The split-and-spin lab ship stays a test of the tool (Shipyard design 21); no ship of that name is shipped, and a user may build one.

### 24.7 Questions for Alex

32. **One on-board view for everything (bridge, deck window, drop ship window), anchored to stations on parts, replacing the separate "From inside" camera?** Recommended: yes.
33. **Window frame only in the first cut, rooms later with interiors?** Recommended: yes.
34. **A reduced-motion setting that holds the stars still on a spun deck?** Recommended: yes, off by default.

**Questions 32 to 34 settled, 19 Dec 2026 23:16, by the coordinator (not Alex's own answer).** Yes to each, decided as routine design choices under his standing rules (one general mechanism; coordinator decides routine change) and reported to him in the project chat: one on-board view anchored to stations, replacing the separate "From inside" camera; window frame and the ship's outside parts first, rooms later with interiors; a reduced-motion setting that holds the stars still, off by default. Open to Alex's correction.

---

## 25. Changing a ship's obvious states wherever it is selected (Alex, 20 Dec 00:05)

Alex, 20 Dec 2026 00:05 (cmsg_01GfHXPYo5jriztTyorb19BHHnPEgXCqHPtC4T72Mrx9th): "We need to have the ability to change obvious states in the UI when a ship is slected. Eg deploy gear, panels (do panels face the star by default?), hail mary"

Design only; the build comes after the spring clean, with the Shipyard's states work (YD19 renderer half) and UR8. The states themselves are the Shipyard design's section 21 and are not redefined here.

### 25.1 What exists (read at main `ef837726`)

- States are defined and summed in the kernel only (section 24.1). No screen sets or switches one, in the Shipyard or anywhere else.
- **Panels and radiators face nothing today.** A panel is drawn where the build fixed it in the ship's own frame (`ship-build.ts`, `ship-mesh.ts`); nothing turns it toward a star or a radiator edge-on to one. The station sums assume full sunlight on the whole panel area (`sse.station.solar_area`, sunlight in W/m2). The Shipyard design has no rule about pointing. Not checked: how a ship model's whole attitude is set in the System view.
- The ship flight design already lets the flight computer change a state unasked: a ship with a spin section "spins it on every coast by default, and stops it for burns, docking and landing" (ship flight design, the paragraph on weightlessness, Alex 1 Dec).

### 25.2 The rule

1. **A selected craft's card carries its states.** Wherever a craft or construct is selected (Local stars, System, World, Ground, Depths, on board, the Shipyard), the info panel's card has a **State** row: the current state by name and one button per state it can change to from here, in the design's own words ("Gear down", "Panels out", "Radiators stowed", "Let out", "Spin up", "Release the lander"). The buttons are exactly the `to` list of the current state (Shipyard design 21.4), each with its change time; a one-way change (the kernel's `one_way`, such as shedding a stage) says so on the button. Nothing is listed that the design does not have, and nothing is refused: a change that breaks a limit shows the warning from the worse of the two states and still goes.
2. **Same place at every level, same on every style.** It is a card section (section 17.9), so it is in the same place in True, Wireframe and Chart. In Chart the ship's symbol gains a small mark for a spun or split state; in True and Wireframe the change plays out on the picture over its stated time (24.3).
3. **Sensible states happen by themselves.** The flight computer picks the obvious state for what the ship is doing, as it already does for spin: gear down for a landing, radiators stowed for an aerobraking pass or a hard burn where the design says so, panels and radiators out on a coast, spin on a coast. The State row then reads "Auto: spinning" and a press holds a chosen state until released back to Auto. This is the Camera chip's pattern (Auto until pressed).
4. **Panels face the star by default; radiators lie edge-on to it.** Proposed as part of Auto, not as a new state: a panel on a part that can turn (a hinge motion, 21.7) is turned to its best angle to the brightest light in the node's light list (section 23), and a radiator to its worst. A fixed panel stays fixed and the ship's attitude on a coast takes it as near as it can. The power sum then uses the true angle and the true sunlight at the ship's place, so a ship far from its star or with a shaded fixed panel honestly has less power. With two stars (23) the panel takes the brighter. This is one small kernel block (lit area from angle) and belongs to the Yard with YD15's per-state sums.
5. **What a change is, by desk.**
   - **Explore**: a look only. It changes what is drawn and the figures shown for that state; nothing is recorded, like winding display time (16.1).
   - **Edit**: the GM sets the state at the campaign's moment; it is a dated event on the craft's flight log.
   - **Play**: a state change is a **dated deed on the campaign record**. The flight log already holds dated pieces and events for any construct, and a state changes real facts from that moment (mass after shedding, radiator area in use, felt gravity, what can dock, the limits in force), so later sums must know when it happened. The event is "state X to Y at time T, lasting S"; position reads are untouched. Players order it from their own ship's card as an order to the ship (it is not hand-piloting); the GM can order it for any craft and can undo a deed like any other entry.
6. **HUD.** The on-board Spin element (24.4) and the Hull element read the state in force. No new HUD element is needed for the control itself; it lives on the card.

### 25.3 Builders

| Part | Who |
|---|---|
| State row on the card (reads the design's states; Auto and hold) | UF frame, with UR8's craft card |
| The change played on the picture | UR8 taking in YD19's renderer half (24.5) |
| Auto states from the flight computer; state events on the flight log | ship-flight track |
| Pointing of panels and radiators; power from the true angle | Yard, with YD15 |

### 25.4 Questions for Alex

35. **In Play, may players change their own ship's states from its card, recorded as a dated deed, with the GM able to do so for any craft?** Recommended: yes.
36. **Auto by default: the flight computer picks the obvious state (gear, radiators, panels, spin) and a press holds your own choice?** Recommended: yes.
37. **Panels that can turn face the brightest star and radiators lie edge-on, with power worked from the true angle and distance?** Recommended: yes.

**Questions 35 to 37 answered.** Alex, 20 Dec 2026 00:38 (cmsg_01GfHXPYo5jriztTyorb19BH4MAcm1aS2TGzr4W1ToyEdF), replying to the project chat post that carried the three questions (as relayed by the coordinator): "Yes to all". So: in Play, players change their own ship's states from its card as a dated deed and the GM any craft's; the flight computer picks the obvious state by default and a press holds your own choice; panels that can turn face the brightest star, radiators lie edge-on, and power is worked from the true angle and distance. Nothing in section 25 is open with Alex.

**Ruling on section 23: one bounce only.** Alex, 20 Dec 2026 01:32 (cmsg_01GfHXPYo5jriztTyorb19BH9yV6NvEgHB4siLJH3kZvvN), after the coordinator named lights as a performance risk: "Light bouncing only once. So you see moonlight - that is all". This confirms 23.2's "no second bounce" and makes it a rule:

- A reflecting node (a moon, a planet, a ring, the ground) is a light only by what it reflects **directly from a thing that shines by itself** (a star, a lamp, a drive, hot rock). Its summary flux is worked from those sources alone, once.
- Nothing is lit by light that has already bounced. So moonlight falls on the ground and is seen, and that is where it ends: the ground-bounce term (LT2) takes starlight and lamp light only, never moonlight or planetshine; a moon is not lit by its planet's planetshine reflected back again beyond the one bounce it already is (planetshine on a moon's night side is one bounce and stays; that lit night side does not then light anything).
- Sky light is scattering in the air, not a bounce off a surface, and is unchanged.
- This also bounds the cost: the light list for a surface is its self-shining sources plus the reflectors those light directly, the brightest few in full and the rest as one soft term (23.2). UR6 states the cap per quality tier and, per the coordinator's note, proves its frame rate on the PC as a first step without gating CI on it.

---

## 26. The flat "2D" picture is the 3D scene seen from above, at every level; Chart stays its own SVG drawing (Alex, 22 Dec 17:44 to 17:48)

Alex, 22 Dec 2026: 17:44 (cmsg_01GfHXPYo5jriztTyorb19BH6js8eQVQDFXkyHZvtAK9VF) "2d view i thought was being eliminated - or if kept is just a fioxed perspective 3d view - that seems simple"; 17:45 (cmsg_01GfHXPYo5jriztTyorb19BHKaVGn4eKbUXQSXLh9fNALu) "If we do have 2d - lets keep it but is really just shows 3D from a top down perspective - same at starmap level.. perhaps all the way up and down?"; 17:46 "To align" and "at every level".

### 26.1 The rule

There is no 2D engine and no 2D scene. Wherever the program shows something flat, it is **the one scene tree on the one stage, drawn through a camera locked looking straight down** (no perspective, north or the level's reference direction up). This holds at every level from Web to Ground, so the flat view and the turning view of the same place always line up: the same nodes, the same positions, the same picks, the same labels, and unlocking the camera tilts the very picture you were looking at.

This is what 18.10 already said for Chart ("Seen from: Above" is the flat chart, and Tilted, Edge-on and Free are the same chart turned) and what 20 said for the Diagram lens and the "2D canvas" quality (worlds drawn as their plain summary). Alex's ruling makes it a rule for all of them and for every level:

- ~~Chart, Seen from Above = the Chart style through the locked camera.~~ Withdrawn, see 26.5: Chart is its own SVG drawing.
- **"2D canvas" quality and the Diagram lens** = the detail ceiling "plain" (20) through whichever camera is in use; on a slow device the governor may also lock Seen from to Above. It is not a separate drawing path.
- **"Above" means the same thing per level**: down the pole of the level's own reference plane (the galaxy's disc at Galaxy and Local stars, the system's invariable plane at System, the world's north at World as a flat map projection of the globe, plumb down at Ground). Each level's `look` row names its plane, so the lock needs nothing per screen.

### 26.2 What this removes or changes

- **Built today and contradicting it:** the "2D canvas" quality of PR 1247 draws by a separate canvas path, and the old 2D drawing engine is already marked for removal in the spring clean. (An earlier draft of this line also listed the SVG system chart and the SVG Galaxies nearby as things to go. That was wrong and is withdrawn: see 26.5.)
- **Already designed and consistent:** 18.2's page flip (each Chart page is the level's scene from above, flipped at the refine threshold), the contour map at Ground (the ground from plumb above), the dated weather plan at Depths.
- **Two designed pages are diagrams, not views from above, and stay as named exceptions:** the sounding at Depths (21.3, pressure down the page) and the ship's plan at a station (24.4). They are instruments about a place, opened from Chart at that level, and do not claim to be a map. If Alex wants no exceptions, the sounding moves to an info-panel instrument and Chart at Depths is only the weather plan from above.

### 26.3 Who carries it

UR4 (Web, Filament, Galaxies nearby), UR5 (Local stars), UR6 (System and World: the "2D canvas" path replaced; Diagram lens), UR7 (Ground and Depths), with the frame's "Seen from" chip (UF2 to UF4) as the one lock. UR9's sweep deletes whatever flat drawing code is left. No new package.

### 26.4 Notes for the UR4 and UR5 briefs, from UR3's PC pictures (coordinator, 22 Dec; not Alex's words, not seen by this thread)

- Every galaxy is drawn with spiral arms, ellipticals and irregulars included. UR4 must draw by the quick type of 18.3 (elliptical, spiral, lenticular, irregular) and keep arms for spirals only.
- Close in, the home disc is a dim blur. It needs UR5's stars, plus a kernel read of **light and dust by cell** that is in no package yet. Proposed here as part of engine step E3 (star cells and count-tree nodes): each cell's `scene_node` summary carries its unresolved starlight by band and its dust column, so the blur has structure and lanes before stars resolve. The coordinator should place it with UR5's kernel half.
- Star-forming regions read as brighter arms, not knots. They should be their own child nodes (line-glow emitters, section 15) at a finer detail than the arm, so they resolve as knots on approach; UR2b's line glow supplies the look, UR4 the nodes.

### 26.5 Correction: the Chart viewer stays, in SVG, at every level (Alex, 22 Dec 17:48)

Alex, 22 Dec 2026 17:48 (cmsg_01GfHXPYo5jriztTyorb19BHFjuNqxnaMhogtqk8PKhWsb): "NB: Chart viewer (the svg) STILL exists." and (cmsg_01GfHXPYo5jriztTyorb19BH93VBkavJajtqAQhNDw7p6X) "at every level too".

So 26.1 is about the flat **picture** (the "2D canvas" quality, the Diagram lens, any flat rendering of the 3D scene), not about Chart. I had read it as retiring the SVG charts; that was my error. The corrected position:

1. **Chart is its own drawing, in SVG, at every one of the eight levels.** It is the Style chip's third entry everywhere (18.9). Levels that have no SVG chart page today get one when they move into the frame (UF2 to UF4); which levels lack one was not checked for this note.
2. **It is not a sixth render mechanism and not a second scene.** The one-stage plan (sections 2 and 3) is about one scene tree, one camera pose and one want list. Chart fits that by being a second **drawer of the same tree**: the SVG page takes its nodes, positions, names, picks and the user's places from the same `scene_node` reads and the same pose as True and Wireframe, and draws them with chart-grammar. What it must not have is its own data reads or its own idea of where things are. That is the only note the one-stage plan needs: "Lines" on the stage remains for HUD and Wireframe; Chart pages are SVG over the stage.
3. **While a Chart page is up, the stage rests.** A Chart page covers the picture, so the GPU stage draws nothing behind it. This is why Chart is the right default on slow devices (22) and why the flip is fast.
4. **Section 18's page flip needs no change in what the user sees**, and gets simpler to build: one SVG page per level, zoom on the page, flip to the next page at the same threshold True refines at, one page drawn at a time, the next asked for through the want list. Two wording changes follow: 18.1's "three drawings on one stage" becomes "three drawings of one tree under one camera pose, two on the stage and Chart in SVG over it"; and 18.4 and 22's build order "Chart first at each level" now means the level's SVG page reads the tree, not that Chart is drawn by the stage.
5. **"Seen from" in Chart (18.10).** Above is the flat page. Tilted, Edge-on and Free stay, drawn by the same SVG page projecting the tree's positions through the camera pose (a system chart tilted is still symbols and orbit lines). Where a level's page cannot sensibly tilt (the contour map, the world map), the chip offers Above only.
6. **The sounding at Depths and the ship's plan stay instruments opened from Chart** (26.2), as recommended and as the coordinator confirmed.
7. **Who carries it, corrected.** Flat picture from above and the detail ceiling: UR6 (with UR4, UR5, UR7 naming each level's plane). Chart pages reading the tree: the UF package of each level, on UR3's node store. Nothing deletes the SVG charts.

---

## 27. Four views: "2D" swaps worlds for plain coloured balls, and True shows the ball first (Alex, 22 Dec 17:50)

Alex, 22 Dec 2026 17:50 (cmsg_01GfHXPYo5jriztTyorb19BH5A4Cy88mEnSS1RCU9aZ53X): "4 "views". 2d should be clicked and swap the planets from true images to simple coloured spheresbased on trerrestrial/gas/ice... much like the simple view in SSE3. the True could have a simmilar capability and in fact show the coloured balls FIRST before adding teh proper tesxture - so rather than grey spheres we see the orhganre terrestrial, red gas giant, etc"

### 27.1 The four views

The Style chip has four entries, in this order at every level: **True, Wireframe, Chart, 2D**. This replaces "exactly three" in 18.9.

| View | What it is | Drawn by |
|---|---|---|
| True | the scene as a camera would see it | the stage |
| Wireframe | the scene in line | the stage |
| Chart | the level's chart page | SVG over the stage (26.5) |
| 2D | the same 3D scene, every world a plain coloured ball, seen from straight above (26.1) | the stage, detail ceiling "plain", camera locked Above |

**2D is the Diagram lens of section 20, moved to the Style chip.** It is the same mechanism (the detail ceiling "plain": a world is drawn as its summary sphere and never refined), so the separate "Diagram" entry on the Lens chip is dropped and section 20's question 25 answer still holds in substance. The "2D canvas" quality setting becomes simply "open in 2D on this device", and the governor may drop a struggling True view to plain balls for a moment as before. One mechanism, three callers, one name the user sees: 2D.

In 2D the Lens chip is hidden (lens rules: True only), orbits, names and the HUD layer draw as in any style, and "Seen from" reads Above. At levels with no worlds (Web to Local stars) 2D is the same rule applied to what is there: each node as its plain summary mark from above (a galaxy as a plain disc of its colour, a star as a plain dot of its colour).

### 27.2 Where the ball's colour comes from

Two cases, kept apart so neither misleads.

1. **In 2D the colour is a key, by kind**, as Alex asked and as SSE3's simple view did: rocky, gas giant, ice giant, ice world, and so on, each one colour, with a legend on the words line. It comes from the symbology the Chart already uses (`ui-contract/src/symbology.ts`, the mark's colour channel bound from class and tags), so Chart and 2D agree and a theme or pack can change it. This is presentation; class stays a label and feeds no physics.
2. **In True the first ball is the world's own colour where we have it**, because True claims to show what is there. In order: (a) the mean colour of the world's own picture if one has ever been drawn (today `surfaces.get(id).mean`, which the far "spot" rule already uses; it should be kept by the kept-results store so it is there on the next visit without a read); (b) when the tree exists, the node's summary colour from `scene_node` (UR6, E4); (c) otherwise the kind colour of case 1, drawn slightly muted so it reads as "not yet looked at". Never the theme's grey.

So a red gas giant is red in True because its picture's mean is red, and a never-visited one is the gas giant key colour until its picture arrives, then swaps.

### 27.3 The ball first, ahead of UR6: small, and can be built now

Read at main `e5017b9a`. In System True an unread world is drawn "plain and faint": `packages/views/system-3d/src/System3D.svelte`, `trueItem`, passes `colour: ... : faint` (the theme's faint ink) to `trueFace` until its surface is read. The change:

- `System3D.svelte` `trueItem`: replace `faint` with the 27.2 case 2 order (kept mean, else the mark's colour, else faint only if there is no mark).
- The mark function: System True already receives marks for its bodies (`Body3D.mark`); the Body screen and side Globe call `fromSystemScene(scene, () => null)` (`views/body/src/Body.svelte`, `TrueGlobe.svelte`, `BodyRing.svelte`) and would need the real mark function to get a kind colour.
- The background world-picture store (thread "Draw world pictures in the background"): its "grey blob on the main map" placeholder takes the same colour; keeping `mean` per world in the kept-results store is the only new stored thing.
- Checks: any picture test that expects the faint placeholder colour moves once, on purpose. No kernel change, no core golden.

Not checked: whether the World (globe) and Ground levels show a grey stand-in of their own, and how many picture tests pin the placeholder. A builder should confirm both before sizing it. It does not conflict with UR6, which replaces the same line with the node's summary colour.

The 2D view itself (fourth chip entry, plain ceiling, locked camera) is UR6 with the Style chip change in the frame (UF); it should not be built ahead on the old path.

### 27.4 Questions for Alex

38. **2D is the fourth entry on the Style chip and replaces the "Diagram" lens (same thing, one name)?** Recommended: yes.
39. **Colours: 2D uses one key colour per kind with a legend; True's first ball uses the world's own remembered colour where we have one and the kind colour only until then?** Recommended: yes.
40. **Build "coloured ball first" now as a small job on today's System True, ahead of UR6?** Recommended: yes, when a builder slot is free.

### 27.5 Every view and its variants at every level; 2D is a material swap (Alex, 22 Dec 17:51)

Alex, 22 Dec 2026 17:51 (cmsg_01GfHXPYo5jriztTyorb19BHUaSqaFEKi3dnSsRitcE3ro): "like you can click on wireframe multiple tikes to change view - they all work at every level? Shouydl be easy - as all we are doing is providing "simple textures" instead of complex ones"

**Rule.** Each of the four views, and each variant of a view (Wireframe's four looks stepped by pressing Wireframe again: Lines, Vector, Flat, Flat lit), works at all eight levels. No level greys one out.

**2D is a material swap on the same scene: confirmed, with one precise meaning.** Same tree, same meshes, same camera and picks as True. The only difference is what each node is painted with: its plain colour (27.2) instead of its picture. In the engine's words that is the detail ceiling "plain" of section 20: the node's summary is drawn and its children are never asked for, so no texture read happens at all, which is why it is cheap and why True can show the same ball first and swap. Things that are not a surface follow the same swap: air, clouds and glows are left off; rings draw as a plain band; stars as plain discs of their colour. The camera opens and stays Above (26.1).

**What works where today.** Read at main `e5017b9a` from each level's declared controls (`ui-contract/src/map-controls.ts`, and `controls.ts` in `views/cluster-map`, `galaxy-chart`, `system-chart`, `body`, `surface`) and from which view files use the shared Wireframe looks. This is what the code declares and wires up; I did not run the app or look at pictures, so "declared" is not "looks right".

| Level | True | Wireframe, four looks | Chart, and what draws it | Old "3D" entry still listed | 2D |
|---|---|---|---|---|---|
| Web | yes | yes | yes; a 2D canvas slice with an SVG overlay, turned views on the GPU | no (folded) | no |
| Filament | yes | yes | same as Web | no | no |
| Galaxies nearby | yes | yes | yes; SVG | no | no |
| Galaxy | yes | yes | yes; SVG | **yes** | no |
| Local stars | yes | yes | yes; SVG | **yes** | no |
| System | yes | yes | yes; SVG | **yes** | no |
| World | yes | yes (not for a star's disc) | yes; the globe drawn in chart colours on the GPU, not SVG | no | no |
| Ground | yes | yes | yes; the ground drawn as a shaded diagram on the GPU, not SVG (contour map comes with UR7) | no | no |

Readings of the table:

- **Wireframe's looks are in place at every level.** No level's controls switch the looks off (`wireLooks` is never set), and every level's view reads the chosen look. Exceptions are single objects, not levels: a star's disc on the World screen and the black hole view have no Wireframe.
- **True and Chart are declared at every level.** The slow-device "2D canvas" quality (PR 1247) is a device setting, not a view, and is not in this table.
- **2D exists at no level today.** SSE4 has no simple coloured-ball view; the nearest things are the far "spot of its mean colour" rule in System True and the Chart's marks.
- **"3D" is still a fourth style entry at Galaxy, Local stars and System**, against 18.10 (folded into Chart at the other five). With 2D arriving, those three would show five entries unless the fold is finished there first. That is frame work (UF), small, and should go before or with the 2D entry.
- **Correction to 26.5 point 1.** "Chart is SVG at every level" is true today at Galaxies nearby, Galaxy, Local stars and System. Web and Filament draw the chart slice on a 2D canvas; World and Ground draw Chart on the GPU as the globe or ground in chart colours. Nothing here needs to change for Alex's ruling (the Chart viewer still exists at every level, which it does); 26.5's rule stands as "Chart is its own drawing at every level, reading the same tree", whatever draws it.

**Is it easy?** The swap itself is: one plain material per node kind, used wherever the picture would be. What makes it more than a texture switch is only that the eight levels are still separate views until UR4 to UR7, so today it would be eight small changes, and on the one stage it is one. Recommended order: coloured ball first in System True now (27.3), 2D as a real view with UR6, not eight times on the old paths.

### 27.6 A view a level cannot draw is greyed out, never hidden (Alex, 22 Dec 17:52)

Alex, 22 Dec 2026 17:52 (cmsg_01GfHXPYo5jriztTyorb19BH3z4K1PApndezNQP8vKzoFg): "and if a view is not available grey it out at a level."

**Rule.** The Style chip lists the same four entries in the same order at every level. One that a level, an object or this device cannot draw stays in its place, greyed, and says why when pointed at or pressed. This replaces "none greyed" in 18.9 and softens 27.5's "no level greys one out" to the aim it is: greyed is the honest state until the level draws it. The same holds for Wireframe's looks and for "Seen from".

**What the chips do today** (read at main `e5017b9a`: `ui-contract/src/view-controls.ts` `viewOptions`, `chart-grammar/src/ViewChips.svelte`, `Segmented.svelte`). Mostly this already:

- An option a view cannot do is kept in the list, disabled, with its reason as the title (`unavailable` on the option; `Segmented` sets `disabled` and `data-unavailable`). So a missing view is already greyed inside the tray.
- **Gap 1: the whole chip disappears when only one option is usable.** `ViewChips` filters out any chip with fewer than two available options, so on a view with one style there is no Style chip at all and the greyed entries are never seen. Change: always show the Style chip.
- **Gap 2: the old "3D" entry is removed, not greyed, where Chart turns** (`chartTurns`), which is right, since it is no longer a view; it should be removed at Galaxy, Local stars and System too (27.5).
- **Gap 3: 2D has no entry yet.** Until UR6 it should be listed greyed at every level with the reason "2D comes with the one render engine", so the four are visible from the day the chip changes.
- A disabled button gives its reason only as a hover title, which a phone never shows. The reason should also show on a press (the words line is the place).

### 27.7 Questions 38 to 40 settled, and the builder's small job

**Settled 22 Dec 2026 17:53 by the coordinator from Alex's words of that day** (four views; 2D by kind; coloured ball first), not by a separate answer from him: 38 yes, 2D is the fourth Style entry and replaces the Diagram lens under one name; 39 yes, a key colour per kind with a legend in 2D, the world's own remembered colour for True's first ball and the kind colour until then; 40 yes, built when a builder is free. 2D itself waits for UR6.

One small job for a builder on today's code, ahead of UR6: (a) coloured ball first (27.3); (b) grey out, never hide: the three gaps of 27.6; (c) finish folding "3D" into Chart at Galaxy, Local stars and System (27.5).

---

## 28. Galaxies as people expect them, and clouds that pass the camera (Alex, 22 Dec 18:29)

Alex, 22 Dec 2026 18:29 (cmsg_01GfHXPYo5jriztTyorb19BHEggNWWu1D27jJx2Kwf7YkY, in thread "Build the render engine's node store", with two Hubble pictures as the target: NGC 4414 and M51 as named by the coordinator): "was hoping for more like these: if right wavelenegths enabled (they shoudl be by default) as this is what peopel EXPACXT to see... and rather thna just zoom - do we see teh volumetric clouds of gas pasisng teh camera? It kinda looks like a low res zoom. Doable or not?"

Doable. The pictures show four things ours lacks: fine brown dust threads across the whole disc, blue-white clusters in clumps, pink hydrogen knots strung along the arms, and a warm bulge. The node store's builder is taking those as a follow-on to UR3 (the coordinator's note). This section is the design for the two parts that reach into UR4 and UR5: the default colours, and clouds as volumes that split.

### 28.1 Telescope colours are the default where a telescope is how anyone has seen it

- **A Lens preset "Telescope".** Visible light plus the hydrogen line laid in as its own layer (the pink of M51's knots), at a long exposure. It is one of the Lens chip's blends (14.11), built from the one line-glow rule (section 15) and the bands the galaxy light already has; nothing is invented, the line is real light that a narrow filter brings up.
- **Default at Galaxy and Galaxies nearby**, in True. "Eye" is one press away on the same chip and shows what an eye there would see (dimmer, greyer, almost no pink). The words line says which: "Telescope colours: hydrogen glow added, long exposure" or "As the eye sees".
- **Per level, not per device.** The lens is otherwise kept per device (22.2); the default lens is a field on the level's `look` row, so Galaxy and Galaxies nearby open on Telescope and System, World and Ground open on Eye. A choice the user makes at a level is kept for that level.
- Web and Filament keep their own default (the web's light with the Hydrogen glow lens offered). Chart stays the default style (22); this is what True shows when chosen.

### 28.2 Why it reads as a low-res zoom today, and the rule that ends it

A galaxy drawn as one picture gets magnified as the camera nears, so its pixels grow. Nothing moves against anything else, because there is nothing in front of anything else.

**Rule: no summary is ever drawn larger than it was made for.** When a node's summary would cover more pixels than its own detail supports, it must either hand over to children (they dissolve in with flux conserved, section 3) or, if the camera is inside it, become fog (28.4). This is the refine threshold already in the design, stated as a ban on magnification, and it is the acceptance test for the fly-in.

### 28.3 Clouds are tree nodes with a volume, and they split

Gas and dust in a galaxy are drawn as **cloud nodes**: each has a place in 3D, a 3-axis extent, a gas mass, a dust column, and what lights it (starlight scattered, hot stars exciting hydrogen). Its summary is one soft Light volume that both glows and dims what is behind it.

1. **Splitting.** At the refine threshold a cloud is replaced by a handful of smaller clouds inside its volume (about four to eight), each a keyed draw from the parent's budget: their masses, dust and glow sum to the parent's, their places follow the parent's shape, and the same key always gives the same children. This is the one collapse logic (statistical is glow, specific is points) applied to gas. Roughly: arm segment, cloud complex (hundreds of light years), cloud (tens), clump (a few), and below that UR2b's nebulae and the stars themselves.
2. **Why they pass the camera.** The children have real places at different depths, so on a fly-in the near ones slide outward and past while the far ones hold, exactly as stars do. Dust threads (the brown lanes) are the same nodes with dust and little glow, seen against the starlight behind; pink knots are the ones with hot stars inside; blue clusters are their stars, already nodes.
3. **Statistical until looked at.** A cloud is nobody's in particular until the camera makes it split. What it split into is kept (kept-results store) for as long as the session holds it, so flying back out and in gives the same clouds. Nothing is stored for a cloud never approached.
4. **Cost is bounded by the screen, not the galaxy.** Only clouds past the pixel threshold split, so the count in view stays near a fixed budget at any distance (the one quality knob, section 3). A slow device gets a higher threshold: bigger, softer clouds, same places.

### 28.4 Going through a cloud

When the camera is inside a node's extent, its summary is no longer a thing in front of the camera: it is drawn as fog (even dimming and glow along every line of sight, from the same mass and dust) while its children are drawn as things. So entering a cloud dims and tints the view smoothly and its clumps drift by; nothing pops, and nothing is a flat picture seen from inside.

This needs Light to do absorption as well as glow. That is the same need as the giant's cloud decks (L11, section 21.3) and UR2b's nebulae, so it is **one volume primitive**, written once: galactic dust, nebulae and giant decks differ by inputs. Whoever lands first builds it; the others reuse it.

### 28.5 What the kernel must give

The "light and dust by cell" read that is in no package yet (26.4). It becomes part of `scene_node` for a galaxy cell (engine step E3): unresolved starlight by band, gas mass, dust column, and the rate of star formation, which sets how many of a cell's clouds hold hot stars (pink) and how many young clusters (blue). The split in 28.3 is then a draw from that budget, not from a picture. For galaxies other than home, the quick type (18.3) gives the same four numbers per ring and arm, coarsely; they need to look right from outside, and split only as far as a visit takes the camera.

### 28.6 Packages

| Part | Package |
|---|---|
| Telescope preset; default lens on the level's `look` row; words line | UR4, with the Lens chip entry in the frame |
| Dust threads, blue clusters, pink knots on the galaxy picture from outside | UR3 follow-on (the node store's builder, already taken) |
| Cloud nodes, splitting, fog when inside; the volume primitive if not already built | UR4 for the Galaxy level down to cloud complexes; UR5 from complexes to clumps among the resolved stars |
| Light and dust by cell in `scene_node` | UR5's kernel half (E3) |
| Acceptance | the galaxy-to-Local-stars seam film: no picture magnified at any frame; at least a dozen clouds seen to pass the camera with parallax; flux steady through each split; same clouds on a second pass |

This document change enters the repo with the first code of UR4, as usual.

### 28.7 Question for Alex

41. **Telescope colours as the default at Galaxy and Galaxies nearby only, with the eye's view one press away and the words line saying which, and Eye staying the default from System down?** Recommended: yes.

**Alex's word for 28.3, 22 Dec 2026 18:29** (cmsg_01GfHXPYo5jriztTyorb19BHFEWSQkthYP1fTqwVwotNBD, same thread): "or effectively teselate". That is the splitting of 28.3: a cloud subdivides into finer clouds as the camera nears, as ground patches already do, by the same refine threshold. No change to the design; "tessellate" is the builder's short name for it.

**28.8 Render tricks that add detail on approach (Alex, 22 Dec 2026 18:29, cmsg_01GfHXPYo5jriztTyorb19BHAiNbBGf2Yh6ecidHWEC9dV, same thread):** "or use all teh 3d rebnder tricks to "add detail" as you get closer". Yes, and they sit between the splits of 28.3, so the builder need not split as deep:

- **Detail inside a cloud by shader.** Each cloud volume is roughened by keyed noise in its own frame (wisps, filaments, a ragged edge), with finer octaves fading in as it grows on screen, so a cloud gains texture continuously and a split is never the first sign of detail. The noise is fixed to the cloud, so it moves with it and shows parallax within the cloud itself.
- **Light that makes it solid.** Dimming of the stars behind, a bright rim toward the nearest hot stars, and self-shadowing along the light's direction, each a few steps in the shader.
- **Small things last.** Soft particles where a volume meets the camera, and a faint drift of the finest octave on the picture clock if wanted.

These are presentation under the standing rule ("cheat using shaders", preserve the important physics, accept soft edges): the cloud's mass, dust, glow and place stay the node's and are conserved; the shader only decides where inside the cloud they sit. A slow device drops octaves first. Split depth and octave count are both set by the one quality knob.

**Question 41 settled, 22 Dec 2026 18:30, by the coordinator (not Alex's own answer; open to his correction):** yes. Telescope is the default lens at Galaxy and Galaxies nearby only; Eye stays the default from System down. It is a default on the level's `look` row and easy to change later.

### 28.9 One cloud level-of-detail for the whole render train (Alex, 22 Dec 18:31)

Alex, 22 Dec 2026 18:31 (cmsg_01GfHXPYo5jriztTyorb19BHKKFHgcqKJv3mGGeACBUxj5, same thread): "a cloud LoD... that is fine at distance, but needs to be evolved as it approaches the camera - again this probably needs to be considered alon the whole rebnder train before we finish... but this is a good initial test. So mechnisms created here will be reused at other levcels - reuse will keep us in memeory limits". He has set the node store's builder going on the galaxy clouds as the first test, building to this section.

**The galaxy clouds are the first use of one mechanism, not a galaxy feature.** What the builder writes here is the engine's single "soft volume with level of detail", and every level that has something diffuse uses it with different inputs:

| Level | What is a soft volume there | Splits into |
|---|---|---|
| Web, Filament | filament gas, the web's glow | knots, then haloes |
| Galaxies nearby | a galaxy's outer light, tidal streams, shells | the galaxy's own parts |
| Galaxy | arm gas, dust lanes, star-forming complexes | clouds, clumps |
| Local stars | nebulae, shed shells, dust between stars | filaments, globules |
| System | comas and tails, belt and ring haze, zodiacal dust, drive plumes | jets, clumps, ring particles |
| World | air seen from outside, cloud decks, storm systems, plumes | cells, towers |
| Ground and Depths | fog, dust storms, rain veils, the giant's decks (L11) | banks, gusts |

**What is shared, so it is written and held in memory once:**

1. **One node shape.** Place, 3-axis extent, mass, absorber column, glow by band, what lights it. Already the scene node's summary (section 3); a cloud adds nothing.
2. **One split rule.** Children drawn by key from the parent's budget at the refine threshold, conserved, kept only while in use (28.3). The level's `look` row supplies the numbers (how many children, how clumpy, how elongated), never a new routine.
3. **One volume drawer** in Light: glow plus absorption, fog when the camera is inside (28.4), with the shader detail of 28.8.
4. **One small set of noise textures** shared by every cloud at every level (a few tiling volumes, sampled in each cloud's own frame with its own key and stretch). No cloud owns a texture. This is the main memory rule: memory is a fixed few textures plus a bounded list of live nodes, whatever the level and however deep the zoom.
5. **One budget.** The count of live volumes on screen and the octaves each gets are set by the one quality knob (section 3); a node leaving the screen or shrinking below the threshold gives its children back.

**Along the whole train.** Because every level's clouds are the same nodes, a fly-in from Web to Ground never changes mechanism at a join: a filament's glow splits into haloes, a halo's galaxy into arms, an arm into clouds, a cloud into a nebula, and so on down to fog at the ground. UR9's end-to-end pass (18.8) checks this as one thing: the count of live volumes and the memory in use should stay flat across the whole zoom.

**Order.** First test at Galaxy (the node store's builder, now). Then, as each level moves onto the stage, it takes the mechanism as is: UR2b nebulae and comas, UR4 web and nearby, UR5 Local stars, UR6 system haze and air from outside, UR7 ground weather and the giant's decks. A level that finds it needs something new adds an input to the shared drawer, not a second drawer; if that cannot be done, it comes back to this design first.

**Asked of the first builder,** so reuse is real: keep the volume drawer, the split rule and the noise set free of anything galaxy-specific (no arm, disc or kiloparsec inside them; those are inputs from the `look` row), and report the memory held per live volume and in total.

### 28.10 The lens is defaulted and remembered per level (Alex, 22 Dec 19:55)

Alex, 22 Dec 2026 19:55 (cmsg_01GfHXPYo5jriztTyorb19BHAdiWrTzp5xtAGc5sHxGhQk, same thread): "and those would appear with teh right lens selected (by default) - each levek may have a different lens defualt - will be good if they are remembered by level". This confirms 28.1's "per level" in his own words and makes it a rule for all eight levels:

- **Each level names its default lens** on its `look` row (Telescope at Galaxy and Galaxies nearby; the web's own light at Web and Filament; Eye from Local stars down, until a level says otherwise).
- **The lens the user picks at a level is remembered for that level**, on the device, and comes back when they return to it. Changing the lens at Galaxy does not change it at System. This replaces 22.2's "lens kept per device" with "kept per device, per level". The Style, by contrast, stays one choice across levels (22.2), so moving between levels never flips Chart to True.
- **A way back.** The Lens chip marks the level's default in its list, so one press returns to it.
- **Made things carry their own.** A postcard, a shown view or a film names its lens and is not changed by, and does not change, what is remembered (22.2).
- **Through the Grand Zoom** the lens changes at a join are part of the flux-conserving dissolve (section 3): the incoming level fades in under its own remembered lens, so there is no flash when Telescope gives way to Eye.

Builder: the frame's Lens chip (UF), with the default read from the `look` row as UR4 adds it.

### 28.11 Question 41 confirmed by Alex; HUD on by default (Alex, 22 Dec 22:42)

Alex, 22 Dec 2026 22:42 (cmsg_01GfHXPYo5jriztTyorb19BH5b1XTMMHA7f9nM34bHxqNN), replying to the coordinator's post that System and below default to the eye's view with the galaxy levels on the telescope composite: "I agree. Maybe with HUD on by default so things are labelled".

- **Question 41 is now Alex's own yes** (it was the coordinator's decision at 18:30): Telescope is the default lens at Galaxy and Galaxies nearby, Eye from System down.
- **The HUD opens on.** A fresh device opens every level with the HUD chip on its "Names" quick choice (section 19: names of what is in view, and the user's own places), so things are labelled from the first picture. His "maybe" is taken as yes, since it is a default the user changes in one press. My reading is that this holds at every level and in every style, not only from System down; the labels are the same one HUD layer everywhere (19.2), and an unlabelled level beside labelled ones would be the inconsistency he asked to avoid.
- **Remembered like the lens.** What the user sets on the HUD chip is kept per device and per level (28.10), with the level's default marked. Made things (postcards, shown views, films) carry their own HUD choice, so a postcard taken with the HUD off stays clean.
- Lines beyond names (grid, scale rings, paths of motion) stay off until asked for, so the picture is not crowded by default.

Builder: the galaxy builder takes the HUD default (the coordinator's note); the default sits on the level's `look` row beside the default lens.

**Question 41 again, 27 Dec 2026 02:33.** Alex wrote "yes" in this design's thread (cmsg_01GfHXPYo5jriztTyorb19BHF2e9wtU1boV68eCrKMy6xF). The last question open in that thread was question 41, so it is read as a second yes to it (he had already agreed on 22 Dec, 28.11). Nothing changes.
