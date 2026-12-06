# SSE4: the way down, orbit to ground in one view (track DN)

Design note, 6 Dec 2026. Thread "Design the descent from orbit to ground" (Fable). Design only, no code. Read
against main at e1517770. It is package L6 of `sse4/audits/photoreal-ladder-2026-12-06.md` (rung 10). It enters the
repo as `handover/design/SSE4-way-down-design.md` with the first code that builds it (status file
`handover/status/way-down.md`).

**ACCEPTED by Alex, 6 Dec 2026 15:26 UTC** ("Yeah. We can get started. You suggestions are solid.",
cmsg_01GfHXPYo5jriztTyorb19BHCeLDC5TKbuUFPAr8YvqKY9). Read as yes to questions 1 to 7 as recommended. Builder
thread: "Build the way down from orbit", DN1 first. His own summary of the floor, which is right: below 80 m is
the swap from world-level maps to local creation, "effectively smart tesselation with rolled in features that
shape the underlying terrain".

It adds almost nothing new. It joins four accepted designs: world pictures (WP), ground up close (GU), free camera
(FC) and one lens (LN). Nothing here is measured; every number is a starting guess for the first package to measure.

## 1. Short answers

1. **One stack of ground levels, from the whole world to 2 cm.** The clipmap round the eye that GU2 built (80 m
   down to 2 cm) grows upward. Its new upper levels are filled from kernel tiles (facts) instead of baked detail,
   and above them sits the world picture on the globe. Which dozen levels are live slides with the eye's height.
   Each level fades in by its size on screen and averages back to the one above, so there is no cut and no pop.
2. **One camera.** The camera record already runs from any distance to the ground. System True and Land draw the
   same levels, the same sky and the same lens, so passing from one to the other shows nothing.
3. **Detail is asked for ahead of the motion, and capped by speed.** Requests centre on where the eye will be, not
   where it is. A level is only asked for if the eye will stay inside it long enough to be worth filling. Orbital
   speed gets the fact floor (about 80 m), aircraft speed about a metre, walking 2 cm. Slow down and it sharpens,
   coarse first.
4. **The air is already one model.** Black sky to blue, haze thickening, the horizon flattening: these fall out of
   the shared sky tables read at the eye's height. Cloud decks sit at the kernel's own base and top and you pass
   through them (GU12's white-out), with their shadows from GU6's one lookup.
5. **Every style, not True alone** (Alex, 6 Dec 15:03: "every view (diagram/chart, 3d, wireframes (variants too) and
   real", "At every level"). The stack is shape and facts with no look of its own. Chart, 3D, Wireframe in each of
   its variants, and True are four ways of drawing the same levels under the same camera (section 3.6).
6. **Real elevation changes nothing here.** Measured tiles would enter through the kernel's tile service (GU's
   height source seam). The stack carries whatever the kernel hands it.

## 2. Today

- **System True** draws the world picture (faces to 1,024, about 5 km a sample on Mars) and, once the camera
  *settles*, reads one "deep patch" down to the fact floor (VP3 part 4, `readDeep`). Nothing sharpens while moving.
- **Land** is a separate screen with its own camera. It starts at a site and draws GU2's clipmap from the floor
  down, under GU1's sky.
- Planned but not joined: GU7 (the baked levels under System True), GU12 (decks up close), VP-A4 part 2 (the cloud
  shell at height), FC6 (Fly), GZ3 (the journey port down to a site), the landing film (TV13).
- So the gap is not a missing technique. It is that the deep patch and the clipmap are two things, the two screens
  are two cameras, and no rule says what to draw while moving fast.

## 3. The design

### 3.1 One stack

| Levels | Spacing (Mars) | Filled from | Truth |
|---|---|---|---|
| World picture on the globe | 15 km to 5 km | world pictures store, rungs 1 to 3 | fact |
| About 6 fact levels | 2.5 km to 80 m | kernel tiles round the point under the eye (generated, measured or sculpted) | fact |
| About 12 baked levels | 40 m to 2 cm | GU2's bake from ground character | drawn, never moves a fact |

- Every level is the same thing: a 256 square of height, normal and material, half the spacing of its parent,
  centred under the eye, keyed to place by the whole numbers GU2 and GU3 already share. The fact levels replace
  the deep patch; it is the same kernel read, cut into levels.
- **Live window.** A level is live when its spacing is coarser than about a pixel under the eye and its extent is
  inside the horizon (distance about √(2 × radius × height): 1,900 km from 500 km up on Mars, 116 km from 2 km,
  4 km standing). That is ten to twelve levels at any height, so memory stays GU2's 10 to 40 MB the whole way down.
- **Cheap for the kernel.** A fact level is 65,000 samples; six of them are about 6% of one sharp world picture.
- **Colour must match.** Fact levels are composed by the store's own code (stains, ground colours, natural
  outlines), so a level laid over the globe is the same picture, only finer.
- **On a sphere.** Levels wrap over cube edges as `tilesNear` does today. The clipmap grid is bent onto the
  sphere, positions are camera-relative, and depth uses one reversed range from 2 cm to the horizon.
- **Kept, never twice.** Fact-level tiles live in the world pictures store as a new "near" rung under its byte
  budget, so a second pass over the same ground is instant. Baked levels are kept while the eye is inside them.

### 3.1a Three crossings, kept apart (tightened 6 Dec after Alex: the crossover "worked out well above that 80m")

80 m is a sample spacing, not a height. Looking straight down with a normal lens a pixel covers about a
thousandth of the eye's height, so 80 m ground is wanted from about 80 km up. The crossings on the way down are
therefore all high, and each is given its own band of height so that two never happen at once:

| Crossing | Where (Mars, normal lens, soft) | How it is hidden |
|---|---|---|
| The stack begins to overlay the globe's picture | from about one radius up (3,000 km) | fact levels are composed by the same code as the globe, so the first one is the same picture, finer |
| System True hands to Land (the change of screen) | about 0.2 radius (700 km), where the `frame` easing has finished | both screens draw through the one module and can each draw the whole range from one radius to the ground; the change is controls appearing, not a new picture |
| Kernel facts hand to local creation | 160 km to 80 km | baked detail has zero mean at its parent's spacing, so it adds to the facts and never replaces them |

- **A level arrives by morphing, not by appearing.** Over one halving of height a new level's shape and colour
  slide from its parent's values to its own (the geometry clipmap's transition band, CDLOD's morph), so nothing
  pops in shape or shade. The bands follow the lens: a long lens moves every crossing up by its magnification.
- **A parent stays until its child is ready**, always, so there is never a hole, only a softer patch.
- **Materials read slope and curvature at a fixed spacing**, not at the level being drawn, so rock and dust do not
  swim as levels arrive (KSP2's rule).
- **Check:** a descent film at fixed speed over each fixture world, with a per-frame difference measure; no frame
  may jump by more than a stated amount at any of the three crossings.

### 3.2 One camera, one view

- The eye's height is just `eye_m` in the one camera record. Below about one radius the camera's `frame` eases
  from `still` to `turning`, so the ground stops sliding under you as you come down. Fly's "speed by nearness"
  reads height above the drawn ground, and the processor's copy of the levels stops the eye going under it.
- **Land stays a screen for now** (site card, walk pad, hour), but it and System True draw through one shared
  module: same levels, same sky tables, same lens. The change of screen happens at a height where both draw the
  identical frame, so it is a cut nobody can see. Folding them into one canvas belongs to the later UI shuffle.
- **Three things descend, all as a path of camera records:** the free camera (Explore and GM), the journey port
  "Zoom in from System to a site" (GZ3), and a ship's landing (the camera rides the kernel's `plan_down` path;
  players never pilot). This design gives all three the same thing to look at.

### 3.3 Scan ahead, and speed

1. **Aim ahead.** Each level's requests centre on eye position plus velocity times that level's measured fill
   time. On a known path (journey port, ship descent) the landing site's levels are filled first, during the
   approach, so the ground is there on arrival. On a ship this can be shown in universe: a terrain scan on the
   HUD resolving the ground ahead (it fits the feature labels' "survey what you face").
2. **Speed cap.** A level is asked for only if the eye will stay inside its extent for about two fill times.
   With a 1 s fill: 7 km/s gives 55 m ground, 200 m/s gives 1.6 m, walking gives 2 cm. The cap uses the *measured*
   fill time, so a phone gets coarser ground when moving and the same ground at rest, with no per-device table.
   The HUD's existing ground line says it: "Ground drawn to 1.6 m while moving".
3. **Nothing stalls.** Kernel tiles come from the worker through the store's one queue, behind clicks and edits.
   Bakes are GPU draws on a per-frame budget (start 2 ms), a strip at a time. A level not yet ready simply shows
   its parent: always a picture. Bake shaders compile during the high part of the descent.
4. **At rest** the still tier finishes the stack to its finest level, and postcards are taken from that.

### 3.3a The balance point is one number: speed over height

Alex, 6 Dec 15:29: low down you need the most detail but see less of it past the horizon, it streams past and can
blur, and you fly slower; high up you see further but need less detail. "The physics works for us." That is
right, and it reduces to one number.

- The finest spacing wanted is proportional to height. A clipmap level holds the same number of samples whatever
  its spacing. So the ground to be made each second, in samples, is proportional to **speed divided by height**
  (how many of your own heights you cover a second), and to nothing else. Height alone and speed alone do not
  matter.
- Seeing further from high up is nearly free: far ground is wanted at a spacing that grows with its distance, so
  each coarser level covers twice the reach for the same samples. The live levels grow only with the logarithm of
  horizon over height (ten to twelve at any height).
- The ground's rate of streaming across the screen is the same number: at one height a second, the ground below
  crosses about 17 pixels a frame at 60 frames a second. Each halving of detail is worth 2 pixels, so at that
  rate three or four of the finest levels cannot be seen whether drawn or not.
- **Two corrections.** First, a screen has no blur of its own: a sharp frame of coarse ground can still be read.
  True gets a cheap blur along the ground's own motion while moving (it is the lens's shutter, said on the lens
  line, off at rest and on postcards). The other styles simply draw the coarser level. Second, the hard case is
  not low or fast but low *and* fast: a pass at orbital speed a few hundred metres up. There the ground is honestly
  coarse and blurred, and sharpens when you slow.
- **What follows.** Fly's "speed by nearness" already holds speed over height constant, so it is set just under
  the measured limit and the free camera can never outrun the ground. A ship's descent has its speed over height
  fixed by the kernel's path, known in advance, so its levels are pre-filled. The speed cap in 3.3 is this rule.

**The speed tests Alex asked for (part of DN1, then DN2).** Scripted passes at fixed speed over height (0.05,
0.2, 1 and 5 a second), from 500 km to 50 m, over fixture worlds from simple to complex: a smooth airless ball, a
cratered one, a landform-dense one, a wet one with rivers, thick air with decks, and a supplied-height world. On
three tiers (AC-ProArt on its RTX 4070, a laptop, a phone). Recorded: samples filled a second per level, split
kernel and bake; frame time; the largest speed over height at which the finest wanted level is ready on arrival.
The result is one table and one number per tier, which sets Fly's speed and the cap. Targets stay soft.

### 3.4 Air on the way down

- **Sky and haze:** System True's limb and Land's sky read the same tables at the eye's height, and GU1's
  "air between eye and scene" volume is used at every height. Owed from GU1: System True's rim still uses the old
  grey lobe.
- **Cloud decks:** drawn at the kernel's base and top (W-heights, on main): a shell from far (VP-A4 part 2), a
  lifted cloudscape near, a white-out through (GU12). Cover stays the kernel's; the ladder's puffs add shape only.
- **Shadows:** cloud, ring and eclipse shadow on the ground from GU6's one lookup, visible from any height.
- **Not here:** entry glow on a ship (the flight film's), weather you fall through (PQ20).

### 3.5 Tiers

Phones: six live levels on a 128 grid, billowed cloud layers, no deck volume. Same rules, smaller numbers.

### 3.6 Every style on the way down

The stack, the camera, aim ahead and the speed cap belong to no style. A style is only the last step: how a level
is drawn. Changing style part way down keeps the camera and the levels already filled; nothing is read again.

| Style | How the levels are drawn | Air and cloud | Below the fact floor |
|---|---|---|---|
| **True** | sections 3.1 to 3.4, under the lens | real sky, decks, shadows | baked detail |
| **3D** | the same mesh in the globe's map colours (height tint, material, liquid), plain even light, no lens. Relief may be raised, and the line under the picture says so | decks as plain translucent shells at their real base and top; no haze | baked shape, flat colour |
| **Wireframe** | the shared wire module (`wire-look.ts`: Lines, Vector, Flat, Flat lit) drawn on the clipmap's own grid, which is already a mesh that is finest under the eye. Pressing Wireframe again steps the variant, as everywhere | decks as outlined shells; the horizon as a line | baked shape as lines or flat faces |
| **Chart** | two diagrams from the same levels, below | bands and decks drawn on the profile | facts only: it stops sharpening at the floor and says "Mapped to 80 m" |

**Chart is two diagrams.**

- **The map.** The world's map and the site's map become one map at different zooms: the same levels seen from
  straight above, with contours, tints, feature labels and the ground track. Zooming in is the descent.
- **The profile.** Height against distance along the ground track: the terrain under the path (read from the
  levels), the air's layers and each cloud deck at its true base and top, the horizon distance, and the path
  itself by the flight screens' rule (flown solid, plan dashed). Shown whenever there is a path (journey port,
  a ship's descent); for the free camera it shows the eye's height over the ground ahead.

Rules kept: only True has the Lens; 3D, Wireframe and Chart are illustrative and carry none. A postcard taken on
the way down in those styles carries none either. The wire module is being built in the thread "Build Wireframe
looks for every level"; this design asks it for one thing, that a clipmap level is a mesh it can draw.

## 3.7 How others have done it (short survey, 6 Dec)

Read from the sources in section 7; items marked (recalled) are from memory and need a citation check before a
block or a log quotes them.

| Who | What they do | For us |
|---|---|---|
| Geometry clipmaps (Losasso and Hoppe 2004; on the GPU, Asirvatham and Hoppe 2005) (recalled) | nested grids round the viewer; a morph band between levels; only the newly uncovered strip is filled; detail beyond the data is synthesised; **when the viewer is high or moving too fast the finest levels are switched off** | this is our stack. The speed cap and height window are established practice, not our invention. Adopt the morph band and wrap-round strip update |
| Quadtree on a cube sphere with a screen error rule (Ulrich 2002, CDLOD: Strugar 2010 (recalled); SpaceEngine, KSP) | the whole-planet scheme: split a tile when its error on screen passes a pixel limit; morph between levels | our world picture and fact tiles are this already. Adopt one criterion everywhere: error in pixels on screen, through the lens |
| Proland (Bruneton and Neyret 2008) (recalled) | tiles made on demand on the GPU and cached; measured data plus procedural refinement; one precomputed atmosphere from space to ground | matches the store, the bake and the shared sky tables |
| Outerra (recalled) | real elevation to roughly our floor's spacing, then fractal refinement to centimetres that never contradicts the data; logarithmic depth | the same seam as ours at 80 m, and how measured Mars would continue down. Depth range: adopt |
| Cesium 3D Tiles (2019 loading work; cesium-native selection) | requests ordered by nearness to screen centre and to the eye; requests cancelled when their tile leaves view; **the destination of a camera flight preloaded during the flight**; screen-edge detail deferred until the camera rests; parent shown until children are ready; tiles hidden by haze never refined. Reported 2 to 10 times faster loading | adopt all six in DN2. Haze culling is honest for us: where the air has taken the contrast, finer ground is not asked for |
| KSP2 (developer insight 12) | distant planet mesh cross-fades by dither into the near terrain; mesh made on the GPU relative to a floating origin; slope and cavity held stable per place so textures do not change with tessellation | we match the floating origin; adopt stable slope for materials (3.1a) |
| SpaceEngine (2017 terrain post) | per node elevation, normal and colour maps made on the GPU; material weight maps only at the last levels; 64 detail materials at about 320 MB | the same shape; we cannot spend that memory, so GU4's generated materials stand |
| Elite Dangerous: Odyssey | shape driven by the world's age, geology and stresses; features meant to read from afar and scale down as you approach; players then found repeated terrain stamps | same aim as ours. The warning is real: the landform shapes must vary by their keyed numbers so no stamp is recognisable twice (a check for GU3's library) |
| No Man's Sky (GDC 2017) (recalled) | ground made in regions round the player on background threads, coarse far off; ship speed near the ground is limited | the same answer as holding speed over height |

**What nobody else has that we keep:** a cause behind every level (facts above, character and landform rows below),
the same ground on every device, and the same stack drawn in four styles.

## 4. What could be wrong

- Kernel tile time near the floor is unmeasured for moving reads; DN1 measures it first. If slow, the speed cap
  simply shows coarser ground for longer (honest), and WP5's packed tiles are the fix.
- Seams: fact level against globe colour, cube edges, depth shimmer at the horizon. Each has a check in DN1.
- Lead time, the two-fill-times rule, fade widths and the frame easing height are fudge rows until measured.

## 5. Packages

| Package | What | Needs | Size |
|---|---|---|---|
| **DN1 The stack above the floor** | style-blind, with a slot for the look; True first. Fact levels as clipmap levels in the shared ground module, replacing the deep patch; kept in the store's "near" rung; morph bands and the three crossings of 3.1a with their film check, sphere bend, depth; System True draws it while moving. Takes in GU7. Runs the speed tests of 3.3a on three tiers | nothing unmerged | L |
| **DN2 Aim ahead and the speed cap** | predicted centre, cap from measured fill time (speed over height, 3.3a), per-frame bake budget, pre-fill along a known path, the HUD line; requests ordered by screen centre and nearness, cancelled when stale, screen-edge detail deferred until rest, nothing refined that haze hides; the motion blur in True; Fly's speed set from the speed tests | DN1 | M |
| **DN3 One sky top to bottom** | System True's limb and Land's sky from the same tables at eye height; the air volume at every height | GU1 (PR 999); with the air thread | S to M |
| **DN4 Decks on the way down** | VP-A4 part 2 and GU12 for worlds with ground: shell at height, cloudscape, white-out, shadows | GU6 | L |
| **DN5 No cut** | Fly down, Land on and the journey port run as one camera path from System True into Land with identical frames at the change; `frame` easing; ground clamp. GZ3's lower ports sit on this | DN1; FC2 | M |
| **DN6 A ship's descent rides it** | the landing film's camera on `plan_down` with pre-fill and the terrain scan on the HUD | DN2; with the flight thread | S |
| **DN7 3D and Wireframe on the way down** | the stack drawn in 3D's map colours and through the wire module in every variant; decks as shells; style change keeps camera and levels | DN1; the wire module (audit V1) | M |
| **DN8 Chart on the way down** | world map and site map as one zooming map from the levels; the height profile with air layers, decks and the path | DN1; DN2 for the path | M |

Order: DN1, then DN2 and DN3 side by side, then DN7 and DN8, then DN5 (so no style has a hole when the cut goes).
DN4 when GU6 lands, DN6 with the flight film. All renderer
lane, no kernel change, no golden change. Checks in the house style: a level averaged to its parent's spacing
equals the parent within tolerance; a descent replayed twice gives the same frames at rest; a reference postcard
strip (500 km, 50 km, 5 km, 500 m, 2 m over one Mars site) joins the ladder shoot (L1).

## 6. Questions for Alex (all answered 6 Dec 2026: yes as recommended)

1. Accept the one stack: the ground clipmap grows upward into kernel facts and the world picture, replacing the
   deep patch? Recommend yes.
2. Keep Land as its own screen for now, fed by the same ground with an invisible change at height, and fold the
   two into one view at the later UI shuffle? Recommend yes.
3. Fast flight shows coarser ground by the speed rule, with the HUD saying to what size? Recommend yes.
4. On a ship's descent, show the scan ahead in universe as a terrain scan on the HUD (the free camera just
   sharpens silently)? Recommend yes.
5. Start an Opus builder on DN1 now? Recommend yes; it waits on nothing.
6. Chart on the way down is the one zooming map plus a height profile when there is a path, and it stops at the
   facts (no drawn detail below 80 m)? Recommend yes.
7. 3D on the way down is the same ground in map colours with plain light and no air? Recommend yes.

## 7. Sources

- Cesium, "Faster 3D Tiles" (2019): https://cesium.com/blog/2019/05/07/faster-3d-tiles/
- cesium-native, selection algorithm details: https://cesium.com/learn/cesium-native/ref-doc/selection-algorithm-details.html
- SpaceEngine, terrain engine post (2 Nov 2017): https://spaceengine.org/news/blog171102/
- KSP2, Developer Insights 12, Planet Tech: https://www.kerbalspaceprogram.com/news/dev-diaries-developer-insights-12-planet-tech
- PC Gamer on Elite Dangerous: Odyssey's planets: https://www.pcgamer.com/heres-how-frontier-rebuilt-a-galaxys-worth-of-planets-for-elite-dangerous-odyssey
- "Continuous World Generation in No Man's Sky", GDC 2017: https://gdcvault.com/play/1024265/
- Recalled, to be checked through `scripts/citations.py` before use: Losasso and Hoppe 2004 (geometry clipmaps);
  Asirvatham and Hoppe 2005 (GPU Gems 2); Ulrich 2002 (chunked LOD); Strugar 2010 (CDLOD); Bruneton and Neyret
  2008 (Proland, precomputed atmospheric scattering); Outerra's developer posts.
