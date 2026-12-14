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
