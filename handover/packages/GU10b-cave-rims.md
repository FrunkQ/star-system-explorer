# GU10b Cave mouths with rims, rounded walls and a lit floor (14 Dec 2026)

Thread "Give cave mouths rims and walls". Alex, 14 Dec: "Yes to the cave mouth and rims" (a builder to give cave
openings a rim, rounded walls and a lit floor, so the trailer's Moon skylight reads as a pit, not as flat dark slabs).

## What changed

All in the one solids slot (`packages/renderer/src/ground-solids.ts`); no kernel change, no golden moves.

- **Shape from the state of the place, per open piece end** (`rimOf`): the kernel's loose top layer there
  (`GroundClipmap.looseAt`, the ground character's `loose_cm`) cannot stand in a wall, so it slumps back from the
  rock's broken edge to the ground at its angle of repose (`looseReposeTan`, the material's own, else regolith on an
  airless world, sediment with air). The roof that fell (the kernel's roof thickness, ground less floor less
  passage height) lies on the floor as rubble swollen by 1.5, with the slumped loose layer, heaped across the cut at
  the same angle (`heapLevel` solves the heap's level so its area is exactly that), never over the broken edge, and
  sloping down to each mouth so the passage under a standing roof stays open. Thick roofs over low passages choke
  their own collapse (the rubble fills the cut), as real ones do. No class names anywhere: a solution cave's shaft
  and a lunar skylight take the same sums.
- **Rounded ends**: a fallen run that ends with its passage below the ground ends in a half circle (its half
  cross-section turned about the end); over a mouth the slumped rim runs on over the lintel and round each corner as
  a quarter cone.
- **Rough faces** (`faceOff`): the broken face bends by the ground's own self-affine law (site roughness at the
  fact floor, the material's Hurst exponent) at two scales a face's height apart, keyed to the passage and place,
  still at the joints and run ends so nothing opens a slit. Each open piece is drawn in slices along it, the rim and
  broken edge set on the drawn ground at every slice (a long piece no longer leaves its wall top under a bump).
- **Light**: an open cut's rim, walls and rubble are drawn in True by the ground's own material path
  (`gpu-standing.ts`, as standing rock since GU13b): the ground's rock-face texture, the one lighting system's sun
  and shadow picture (the cut casts there, so a wall's shadow falls across the rubble), sky and bounce. Only what
  lies under a roof stays on the old cave path (`GroundSolid.open.inside`). Wireframe draws the whole mesh as before.
- **Walk**: `standAt` stands on the rubble and on the slumped rim; a rounded end has a floor piece.
- `holesNear` measured a disc hole as distance 0 from everywhere (it ranked every shaft and bend disc first);
  fixed.

## Checks

- `packages/renderer/test/ground-solids.test.ts`: the rubble holds the fallen roof's swollen area (integrated),
  caps at the edge, none for none; the rim's slope and its hole; walls end at the broken edge; round the corner not
  square at a mouth; a half-circle end with its walls 10 m from the end; standing on the rubble and its slope to
  the mouth. `npm run ui:test` 1950 pass.
- Headless (SwiftShader, WebGL2) at the trailer's Moon skylight (lava-tube@19.-2.1.1, 120 m across, 123 m deep):
  frames in project files `sse4/handover-screens/CAVE-screens/GU10b/` (before, midday, 09:07, 15:37). Not yet seen on
  the RTX 4070.

## Fudge rows

`GU10-cave-rims` (new); `GU10-cave-daylight` now covers rock under a roof only.

## Not done

Rubble under the standing roof beyond a mouth; overhangs where the tube was wider than its skylight; joints and beds
in the face (`crack_m`, `layer_dm`); the sky's view factor in a deep pit; the collapse from the one collapse engine.

## GU10b follow-up: no square cuts (14 Dec 2026)

Filmed on the RTX 4070 against live with PR 1183 (trailer shot 18, 04:30 UTC): the wall texture read well, but every
opening was a rectangle in plan, so a short skylight 50 m long and 120 m wide met the standing roof in straight
walls across the passage, and the roof between two pits stood as a box slab. Cause: an open run's end at a standing
roof was a flat wall (the lintel) across the full width.

- **The roof's edge arches in plan** (`wide`, `Zone`): where an open run meets a standing roof, the open width is
  half an ellipse, as long as the run is wide (no longer than the run, half of it with a roof at both ends), so it
  narrows to nothing at the mouth. Each slice's cross-section (`section`) runs rim, broken edge, the face down to the
  roof's underside, the underside (`archU`, the ARCH shape) out to the passage's wall, the wall down to the rubble;
  with the full width open the underside has no width. The end slice is the whole arch, so it meets the roofed
  piece with no lintel. The ground is cut per slice to the narrowed width; the loose rim runs round the tip as half
  a cone (`tipRim`, replacing `mouthRim`). The walk cuts such pieces in eight lengths, open only as wide as each is,
  with the roof standing beside them.
- **Rubble roughness** (`rubbleRough`): the heap's top bends by the ground's roughness law at a third of the
  passage's height, no more than half the heap's depth (a bare floor stays bare).
- A width step at a joint the roof's edge narrows is closed as beside a roofed piece (to the arch's springing).
- Checks: new test "the roof's edge arches round in plan" (red on the old code, with the walk and rim tests);
  `npm run ui:test` 1951 pass. Headless frames `CAVE-screens/GU10b/rounded-*.png`.
- Still the physics row: the edge's shape is a fixed half ellipse, not worked out from the roof's strength; the
  site's loose layer is 2 to 3 m, so the slumped rim is a 3 to 4 m band round a 120 m pit and reads sharp at that
  size; boulders on the rubble wait for features.

## GU10b follow-up 2: what the 15 Dec film showed (15 Dec 2026)

Re-filmed on the RTX 4070 at 09:33 UTC with PR 1185: the skylight was a clean oval, but flat slabs showed inside it,
the next opening was ragged with straight beams across it, and the wall detail popped in about 2.5 s into the clip.

- **Slabs inside the oval**: the open run's passage stepped to its roofed neighbour's width at the mouth as a flat
  wall the full height of the passage, and the rock under the roof's overhang took full sun (the ground over it is
  no caster in the shadow picture). Now the open run's own passage tapers to the roofed one's width and height
  under the roof's edge (`tube`), with no step quad at a mouth, and rock under the overhang (`Pt.roofed`) is drawn
  as under a roof (no sun, the scattered share).
- **Ragged openings with beams**: the ground draws only the 48 cuts nearest the eye, and a strip per slice used them
  all within 380 m of the skylight, so the next opening was half cut. Each rounded end is now one cut
  (`Hole.arch`, `holeHalfAt`; gpu-ground shape 2, b.w its rim), so 48 reach about 900 m. Bends in a run now get
  their disc (the old test compared side vectors by reference and missed bends at nodes), no wider than the
  rounded end is long.
- **Pop-in** (best reading, not confirmed on the GPU): rock beyond level 0 kept structure 0 until level 0 reached
  it. `groundMaterialMesh` now marks unknown structure −1, and `gpu-standing` gives such rock the structure most
  read nearer the eye meanwhile.
- Checks: new test "tapers to the roofed one's" (red on the old code); `npm run ui:test` 1966 pass. Headless frames
  `CAVE-screens/GU10b/fix3-*.png`. Still seen: a saw-toothed light seam on the rubble where it passes under the
  overhang (slice and rubble-point spacing).

## GU10b follow-up 3: what the 18:00 film showed (15 Dec 2026)

Re-filmed on the RTX 4070 at 18:00 UTC with PR 1187: a flat brown floor with pale saw-toothed slabs inside the
skylight, pale strips still across the second opening, and the wall texture popping in at about 3.2 s.

- **Flat brown floor**: the ground was cut wider than the opening. A rounded end cut a whole disc as wide as the
  passage, and on a run shorter than that (the skylight's run is 50 m, its disc 64 m) the disc reached past the
  run's other end over the roof; a bend's disc did the same (68 m at a near-straight node 50 m from each roof). Through
  those cuts showed the far ground's coarse sheet, laid only under the kernel's ground, so part way down the pit.
  Headless, with every cave mesh switched off, both pits showed that sheet; switching the far ground off left them
  empty. Now a rounded end cuts half a disc (an arched cut from the tip back to the end, `Hole.arch` 0), and a bend
  runs each strip on to the walls' mitre (half · tan(bend / 2)) instead of a disc. In the site's real cave the cut
  ground with no rock under it went from 242 sample points to 21 (all on the rim's outer edge). The far ground's
  sunk sheet also goes under the deepest cave rock within its radius.
- **Saw-toothed slabs**: the `Pt.roofed` split put the rock under the overhang on the roofed path (flat brown, no
  texture) along a seam that followed the rubble points. Reverted: the whole open run draws in the ground's material,
  the roof's underside casting its shade in the shadow picture.
- **Pop-in**: a rebuilt clipmap (a new tier, the ground character arriving) starts unbaked, so the open cuts' faces
  showed structure 0 until the bake. Each vertex now starts with the structure the last baked ground had there, or
  the kernel material's own (`recipeOf`), as standing rock already did. Not confirmed on the GPU.
- Checks: new test "a cut never reaches past its open run into the roof" (red on the old code at the rounded end);
  `npm run ui:test` 1981 pass. Headless frames `CAVE-screens/GU10b/fix4-*.png`.
- Still seen headless: part of the second opening's floor stays lit in morning and evening light (the shadow
  picture does not shade it there; the lighting thread's reach), and thin strips of the roofed passage's floor show
  through the arched mouth on the roofed path's flat shading.

## GU10b follow-up 4: what the 23:37 film showed (15 Dec 2026)

Re-filmed on the RTX 4070 at 23:37 UTC with PR 1200 (stills `TRAILER-screens/library-run-7/stills/`). The wall
pop-in was gone. Still seen: flat brown sheets in both pits, pale floor and two brown strips in the second opening,
thin black dashes on the plain and by the near rim.

- **Flat brown sheets and strips**: the roofed passages' rock, seen through the arched mouths, was drawn on its own
  path (gpu-surface's cave lighting: flat, untextured, lit by the share alone) beside the textured open cut. Now
  every cave's rock draws in the ground's material (gpu-standing): rock under a roof with no sun and its share of
  the daylight on sky and bounce (`under`, per vertex), so a pit and its passage are one material. The gpu-surface
  cave mesh stays for Wireframe only.
- **Black dashes at rims**: the rounded end's half-disc cut ran past the drawn edge's chords (10 round the half
  circle, 0.8 m short of the circle on a 64 m pit, against a 5 cm margin). The cut now stays inside the chords.
- The pale floor in the second opening is the sun on its rubble at midday (the pit is 120 m deep and 130 m across,
  the site 2 degrees from the equator); left as lit.
- Checks: `npm run ui:test` 1995 pass. Headless frames `CAVE-screens/GU10b/fix5-*.png`.

## GU10b follow-up 5: what the 04:10 film showed (16 Dec 2026)

Re-filmed on the RTX 4070 at about 04:10 UTC with PR 1206 (`TRAILER-screens/library-run-8/`, crops there). No flat
sheet over the main pit. Still seen: wall texture arriving at about 4 s, dark dashes on the far plain and the main
pit's far rim, and in the second opening a pale floor, two dark bars along it and a saw-toothed end.

- **Wall "pop" at 4 s**: logged headless, the cave rock's ground structure never changes; the ground character
  arrives about 4.4 s after the first build and the walls go from 71k smooth triangles to 178k roughened ones. That is
  the ground's normal first-quick, then-fine loading. The trailer runner now waits for `[data-surface]` to carry
  `data-ground-landforms` before filming.
- **Far-plain dashes, ragged ends**: the ground drew only the 48 cuts nearest the eye (uniform arrays); the site's
  nine caves make about 540. Farther openings were left uncut, or cut only by their nearest pieces, so their walls
  stood up through the ground as dark dashes. Now every cut is in a texture and a 512-cell grid over their box lists,
  per cell, the cuts that reach it (`holeGridOf`, replacing the mask): a pixel tests exactly those, however many.
- **Daylight under a roof**: the share was a guessed exp(−d / w), 1 at the mouth, so rock just under a roof's edge
  drew as bright as open ground. It is now the opening's view factor from an upward floor (`openingView`): ½ at the
  mouth, about 2·half·h / (π d²) inside. The test checks it against sampled directions and goes red on the old fade.
- **Not found**: the two dark bars along the second opening's floor. Colour-coding shows they are the open cut's own
  faces (not roofed rock, not another passage, not shadow: they stay with the sun turned off), and camera rays find
  no see-through gaps there. Left open; the next film shows whether the full set of cuts changes them.
- Checks: `npm run ui:test`; headless frames `CAVE-screens/GU10b/fix6-*.png`.

## GU10b follow-up 6: the black band round the far rim (16 Dec 2026)

Field draw v2 (PR 1168) moved every cave, so shot 18 moved to the run 9 pit chain (-0.2715, -47.4985). There the
RTX 4070 showed a thick near-black band between the plain and the pit's rim, at midday and at dusk. A debug run on the
PC (URL switches for flat colour, part colours, no shadow picture, no horizon light; a debug-only commit, reverted)
left the band unchanged in every take, and it took none of the part colours: it was not the cave's rock or its light.

- **Cause**: the rim and walls were built on the ground's finest level (`heightAt` over every level), but the ground
  draws only up to the level the eye's height allows (`finestFor`), and the levels differ. At this pit three small fault
  scarps (landforms below the fact floor) are stamped only on levels 5 and finer, together 5.2 m: logged headless,
  levels 0 to 4 give -3868.2 m at the pit's edge, levels 5 and finer -3863.0 m. With the rim 5 m off the drawn ground,
  the ground's cut edge showed what lies under it, a dark band.
- **Fix, general**: a cave's rock now follows the ground as it is drawn. Each vertex keeps the ground it was built on
  and `follow` (1 at and above the ground, 0 at the passage's floor, in proportion between); the ground draw moves them
  (`followGround`) whenever which levels draw over the rock changes. Only the vertices on the ground read the drawn
  ground (about 20k at this site), plus one vertex per 4 m cell for the rest, which take that cell's reading
  (`followTops`), so a pass is a few milliseconds. (Taking the nearest rim vertex instead froze the page on the PC's
  aurora and run-through checks: on a long roofed tube with one opening that search took 35 s.)
  A pass first reads, and moves nothing when no reading changed by a centimetre; it reads at most 16k points a frame
  (`FOLLOW_READS`), so a big cave system (2.1M vertices, 220k readings at the run-through's Mars landing) is followed
  over a few frames, and a level's edge moving with the eye does not start a pass (the PC's run-through stalled during
  the descent when every change of the eye's height re-read the whole system at once). The rim moves whole, the walls stretch, the floor and rubble stay put. Headless at this pit the rim
  moves 5.4 m once the drone climbs.
- **Not a cave fault, passed on**: stamps on the finer levels only make the drawn ground itself step by 5 m where a
  level's edge passes (the ground thread has it).
- Run 9's bright dusk slashes did not show in the debug takes, so they are not chased here.
- Checks: renderer tests (722 pass; the new test goes red without the follow step), `tests/ui` unit tests.
