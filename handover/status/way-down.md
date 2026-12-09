# Status: the way down, orbit to ground in one view (track DN)

Owner thread: "Build the way down from orbit" (builder, Opus, from 6 Dec 2026), which edits this file. Design thread:
"Design the descent from orbit to ground" (Fable). Design: `design/SSE4-way-down-design.md`, **accepted by Alex 6 Dec
2026 15:26 UTC** ("Yeah. We can get started. You suggestions are solid": yes to its questions as recommended). Alex
15:29: the crossover worked out "well above that 80m", and speed tests over simple and complex worlds. Renderer lane,
no golden change. DN is a code only, never shown in the product.

| Package | State |
|---|---|
| DN1 the stack above the floor | part 1 done (PR 1016, 6 Dec); Land now reuses its tiles and tiles refused "for now" are asked again (PR after 1016): the fact levels in System True, drawn while moving, the deep patch gone; the speed tests' first cloud run. Part 2 next: the levels in the shared ground module with Land (relief, sphere bend, depth; GU7), morph of shape, the descent film check, the speed tests on Alex's PC and a phone |
| DN2 aim ahead and the speed cap | core built (PR after 1016): the cap from the measured kernel rate, aim ahead, the note line; still to do: screen-centre order, cancel when stale, edge detail deferred, haze, motion blur, Fly's speed, pre-fill on a known path |
| DN3 one sky top to bottom | not started (with the air thread, after PR 999) |
| DN4 decks on the way down | waits on GU6 |
| DN5 no cut | part 1 done (PR after 1052's branch, 7 Dec): Zoom in at System True's lowest point goes on down into Land over the same spot, same height, same look, no descent (GM only, `mayScout`); the wheel in Land moves the hover height. Part 1b (7 Dec): wheel up past the top goes back into System True with the camera as it was; Land says where it is coming down while it reads, instead of flashing the landing map. Still to do: one drawing for both (stage step D, which also removes the cut and the brightness step the grand zoom timing measured: 0.83 to 0.68 on the RTX 4070), the morph between them |
| DN6 a ship's descent rides it | not started; with the flight thread |
| DN7 3D and Wireframe on the way down | not started; needs the wire module (thread "Build Wireframe looks for every level") |
| DN8 Chart on the way down | not started |

## DN5 part 1: zoom on down to the ground (7 Dec 2026)

Alex 7 Dec 12:52: zooming into a world in System True ended "flat and boring"; "only landings do that". Found: System
True stops at a grazing orbit (3 km, `CLOSE_FLOOR_M`) with the stack worn as a picture only; relief, materials, rocks
and the dusty sky are Land's alone; the Body globe has no zoom. Alex 12:54: "great on a GM view (player view should
not allow it by default - they need to land)... for GMs 'scouting for locations' it is a great tool".

- One way onto the ground without landing: `Place.site.arrive` (`{ height_m, heading_deg, pitch_deg }`, `&over=<m>` in
  a link), made by `groundPlace` and gone to by `ctx.goPlace` (ui-contract `place.ts`, `view.ts`). Absent: today's
  choose-then-land. The map press of "Build on-planet navigation by map" uses the same entry.
- System3D: at the floor, Zoom in (button, wheel) calls `ondown` with `standOver` (where the eye stands and looks, on
  the globe's own axes) instead of stopping; the chart opens Land there (`groundDown` only over a world the stack
  reads, so giants and worlds with no surface stop at the floor as before). Page: `data-ground-down`, `data-zoom-down`.
- Surface: `land(arrive)` reads the ground (near rung tiles reused) and stands the eye there at once, no plan and no
  lander; `hover` metres over the ground, the wheel from eye height to the System True floor. Page: `data-arrive`
  (over or ground), `data-arrived`, `data-hover-m`.
- Who may: `mayScout` (ui-contract `scout.ts`, need `scout`): the GM and any seat holding the role; it becomes
  `access.holds(seat, "scout")` when AC1 (PR 1052) is on main. Players still land.
- Fixed on the way: the ground under the camera was taken in the drawing's frame, not the globe's own, so on a turned
  world (any with a spin model, Mars and Earth included) the moving stack was laid off the spot in view.
  `groundUnder` now takes the globe's axes (`globeAxes`, the same turn gpu.ts gives the mesh).
- Headless on Mars (`tests/ui/way-down-shots.mjs <dir> Mars 0`): the hand-over fires at the floor, Land stands at
  3000 m over 53.87 N 22.75 E 6.9 s later, the wheel brings it to eye height. Shots
  `sse4/handover-screens/DN-screens/DN5/`. Lever for later (DN2): stand on the near and far ground first and read the
  clip tiles after (a map hop measured 8.5 to 9 s headless, 2 to 3 s of it kernel work).
- Part 1b: `Arrive.back` (the place and the System True camera, never in a link) lets Land's wheel go back up past
  the top of the hover; while an arrival is read the page says "Coming down over ..." (`data-arriving`). Grand zoom
  timing on the RTX 4070 (thread "Record the grand zoom in every view", Earth, main d3ae42ab): hand-over at 49.9 s
  into the descent, standing at 51.5 s.

## DN5 part 1c: trailer faults (9 Dec 2026)

Found on Alex's RTX 4070 by thread "Make a trailer of visual highlights" (System True, Mars, about 50 zoom-ins, Land at
about 95 s). Fixed here: the body card covered the right third of the view the whole way down (it now folds to its
edge within half a radius of the ground, System3D `data-close-ground`, and slides back on hover); Land showed a blank
page while it read its fine tiles and a 25 km cave survey (an arrival now stands on the near and far ground at once,
the baked ground's tiles and the caves follow and the meshes are built again; while it reads, the world's map shows
the spot). Headless Mars: standing 5.3 s after the hand-over, the first frame after the switch already the ground.
Not this track's: the pale disc close in is Mars's first face still being read (System True reads the largest drawn
world first; a level-0 read is kernel work, thread "Speed up a world's first ground visit"); the featureless orange
plain is the ground's colour without markings (thread "Draw rays, caps and marks on rocky worlds") and relief drawn as
shading only until DN1 part 2 puts the levels into the shared ground module. Shots `DN-screens/DN5b/`.

## DN1 part 1 (6 Dec 2026)

- `renderer/src/ground-stack.ts`: which fact levels are live for a view (up to six, tile level 3 to the fact floor,
  the finest at about a kernel sample a screen pixel), each a 256 square of the kernel's own samples round the point
  under the eye, centred on that point snapped to a quarter tile and lying along its face's grid (a 2 × 2 of tiles
  always covers it).
- `views/body/src/finer-tiles.ts` `nearStack` replaces `readDeep`: reads the live levels' tiles coarse first, a batch
  a request, looks at the newest view after every request (no settling pause), lays each level a few rows a frame
  (`composePatchSteps`, at most 6 ms a frame), keeps a level while the eye is inside its middle half and keeps drawing
  it until the next is laid (no blink). Tiles are kept in the near rung (about 40 tiles, counted in the picture
  budget as `ground-near`); stained as the globe is, so the first level is the globe's picture, finer.
- `renderer/src/texture-ladder-gpu.ts` `stackNodes` replaces `patchNodes`: six levels in one atlas (two textures),
  mixed coarse to fine, each eased in at its edge and by its own size on screen (fades out between one and two
  texels a pixel): the crossings are smooth, and they are high (the first level from about two radii up on Mars, the
  80 m floor wanted from about 100 km up).
- Checks: `packages/renderer/test/ground-stack.test.ts` (live levels by height, centres stable, coverage round the
  eye, the kernel's own sample colours, laying in steps equals laying at once); `tests/ui/finer-tiles.test.ts` (the
  reader: coarse first, one refused request finds the floor, nothing read twice, within its budget); the GPU check
  `tests/ui/ladder-gpu.e2e.mjs` reads a stack level on WebGL2 and WebGPU against the processor (colour within 0.0002).
- The page says `data-stack-live`, `data-stack-laid`, `data-stack-floor` on the System chart. Headless descent over
  Mars (`tests/ui/way-down-shots.mjs`, not in CI): each zoom step's levels laid in 2 to 4 s, down to level 8 (81 m).
  Shots: project files `sse4/handover-screens/DN-screens/DN1/`.
- Not yet: Land does not take the near rung's tiles (DN1 part 2 and DN5); relief from the levels is shading only in
  System True (no geometry until the levels join the ground module); no shape morph.

## Speed tests, first run (cloud CPU, 6 Dec 2026)

`node scripts/way-down-speed.ts` (real kernel in a worker, as the browser runs it). Six Sol worlds from simple to
complex (Europa, Moon, Mercury, Mars, Earth, Venus; Sol has no supplied-height world yet), heights 500 km, 50 km,
5 km, speed over height 0.05, 0.2, 1 and 5 a second, 8 s each. Raw rows: `DN-screens/DN1/dn1-speed-cloud.json`.

- **The kernel is the cost, not the drawing.** A 256-sample tile takes 180 to 330 ms (Earth fastest at about 190,
  Mars and Mercury about 300): about 230,000 samples a second from one worker. Laying a level costs 50 to 80 ms of
  processor time, spread over frames. Simple and complex worlds differ by less than a factor of two.
- **Arrival from cold** (the whole stack standing still): 3 to 8 s; the first levels show within a second.
- **The balance point.** With every level at full detail the stack keeps up to about 0.1 to 0.2 heights a second
  (finest level ready 60 to 90% of the time at 0.2, all the time at 0.05). Real flights are well inside: orbit 500 km
  up on Mars is about 0.007 a second, an aircraft at 5 km and 200 m/s is 0.04. At 5 km the floor caps detail, so the
  stack keeps up to 1 height a second there. The free camera flying faster than about 0.2 needs DN2's cap: each level
  dropped doubles the speed allowed (one level coarser at 0.4, two at 0.8, and so on).
- Levers for DN2 and after: aim ahead (fill where the eye will be), read the finest level first when moving fast,
  more than one kernel worker, and WP5's packed tiles.

## After PR 1016 (6 Dec 2026, evening)

- **Land reuses the way down's tiles.** Surface's ground read takes tiles already in the near rung, starts at the floor
  a refusal already named, and keeps what it reads there (`keepNear`), so going back up reads none of it again. The
  near rung now keeps tiles as the kernel gave them; the stack lays the world's measured ground colour and stains on
  its own copies.
- **"Not yet" is not "never".** A tile refused for a reason other than the floor (L7's Solar System heights load as
  files on first touch) is asked again after `STACK_RETRY_MS` (2 s); a level laid without it is laid again when it
  comes. The level above shows meanwhile.
- **DN2 core.** `ground-stack.ts` `speedCap`: the deepest level whose tiles the kernel can make at its measured rate
  (`tilesWanted` = 4 v / (samples × finest spacing), with `SPEED_CAP_SHARE` 0.6 of the rate); `aimAhead`: levels
  centred where the eye will be after one level's making time. System True gives the reader the point's motion from
  successive views and says "Ground drawn to X while moving; it sharpens when you slow" in its note while the cap
  holds (`data-stack-capped`); half a second after the camera stops, the cap lifts.
- **Speed tests with the cap** (`--cap`, Mars and Earth, 8 s passes): at 50 km and 50 km/s over Mars the stack draws
  to about 650 m, ready under the eye 89% of the time to that level (without the cap the finest wanted level was
  ready 4% of the time, and even 650 m only 15%). At 5 km and 25 km/s it draws to 160 m. Where the cap does not bite
  (0.2 heights a second and under, or the floor already coarser than the pixels) nothing changes.
