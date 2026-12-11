# GU13: standing rock and cliff faces (10 Dec 2026)

Thread "Build overhangs, arches and cliffs". Alex 9 Dec ("If we are doing caves anyway - why not the more featured?")
and 10 Dec ("pick up render pipeline and physics work"). Design note `design/SSE4-standing-rock-and-cliff-faces.md`.

## What was built

- Kernel: `crates/sse-surface/src/solids.rs` (rule, settings, the strength sums), `Row::solid`, `LandformTable::solids`,
  `Placed::solid` (sent only where there is one). Tests `solids_tests.rs`: the hoodoo's reach is absolute (1 MPa,
  2300 kg/m³, a 1.8 m cap under 9.81 m/s² holds about 5.2 m), more on Mars; an arch only where a fin wears through and
  never wider than its cap spans; loose ground and gentle steps make none; a bad rule is refused.
- Table: `solids` (cliff angle 55°, rock to sheet mixtures) and rules on sea-stack, karst-tower, butte; new rows hoodoo,
  rock-fin, cliff-band, all under the kernel's stamped size.
- Renderer: `ground-standing.ts` (one mesh for all landform solids at a site, blocks, holes for faces);
  `ground-solids.ts` gains `Block`, `inBlock`, `blockedAt`, and `standAt` reads block tops. Surface.svelte leaves
  standing rock's stamps out of the clipmap and stops the walk at rock. Tests `ground-standing.test.ts` (seen red with
  the undercut taken out).

## Goldens

Area goldens `ground` and `landforms` only: the placements move where the new rows are live (Mars's basalt gains cliff
bands, a sediment site gains a rock fin with a 15 m arch), and every table read's hash. Core `contract.jsonl` unchanged.

## Fudge rows

GU13-solids-cap, GU13-rock-strength, GU13-solid-shapes.

## Second part (GU13b, 11 Dec 2026)

Found on the RTX 4070 after PR 1150: the rock drew smooth and plain, with shaded sides near black, and the cap and
soft band were keyed shares. Now:

- `solids.rs caprock`: the cap is the topmost hard bed of the place's own beds (`ground::bed_at`), the soft band the
  soft beds under it, the undercut scaled by the beds' contrast; `form` takes `Option<&Beds>` (none: unbedded,
  keyed shares as before). Test `caps_and_soft_bands_come_from_the_places_beds`, seen red with the beds ignored.
- `renderer/src/gpu-standing.ts`: standing rock in the ground's own material, made inside `createGroundGpu`; the kit
  reads (`kit`, `hexKitH`), the sun's heading in a picture's frame and the texel shadow moved to the ground's shared
  scope so both shaders use the same code. `GroundClipmap.recipeAt` gives the baked recipe at a point.
- Goldens: area `ground` and `landforms` moved (caps from beds); core unmoved.

## Third part (GU13c, 11 Dec 2026)

The RTX 4070 shots of GU13b showed the shapes lost: arches filled, hoodoos plain columns, sea stacks cut to half
height. Cause: the caprock reading was applied to every standing form (sea stacks are cut by waves, towers by
solution, not shaped by a cap), caprock forms were placed where the beds gave no soft band under a cap, and the
undercut was scaled down by the beds' contrast (given time the cap's reach is the limit, not the contrast). Now a rule
says `caprock` (hoodoo, rock-fin, butte, cliff-band); only those read the beds, and they are placed only where the beds
give a hard cap over a soft band (`solids.rs caprock_holds`); the undercut is the rule's wear in any bedded rock that
differs at all, none in even rock. Test `only_caprock_forms_read_the_beds`, seen red with the filter off.

On the PC the karst arch and the sea stack came back; the fin arch stayed closed and the hoodoo had no neck (caps of
0.3 m, soft bands of 1 m). Cause: the cap was clipped to the feature's top and the soft band was a single bed. Now the
cap is the whole hard bed at the top (with any hard beds straight under it), and the band that wears back runs down
through soft beds and hard beds thinner than the cap (undercut from both sides, they hold nothing up) to the first hard
bed as thick as the cap. The beds are read in the feature's own column at the foot's height; the dip term, which was
taken across the ask's window, made placement depend on where you landed (a hoodoo vanished 18 m away). Test
`standing_rock_is_one_world_from_any_window`, seen red with the old dip term.

The second 4070 look: the hoodoo now stood from every landing spot and the butte came back, but the hoodoo's band
was still one metre and the fin's 1.1 m cap could not hold wear to the fin's middle. Now the column under the cap
splits at every hard bed as thick as the cap; the thickest weak run between them is the band that wears back, and all
the rock over that band (not only the cap bed) is the lintel whose cantilever and beam limits bound the wear and the
arch. A feature's placed height is its cap's top.

The third 4070 look: the thickest run put the hoodoo's neck at its foot (an upside-down bottle), and a band that
nearly met kept its full wear when the arch under a metre was dropped. Now every weak run is a band (`Solid.bands`,
top down), each worn back as far as the rock over it holds, so a hoodoo is necked under its cap and beaded below,
and a fin can open its arch at whichever band meets; a band that opens no arch keeps a fifth of the thickness. The
renderer draws every band (renderer test "a beaded hoodoo", seen red on the one-band drawing).

## Owed

- The renderer's bed bands (ground-beds.ts) still tilt with the dip across the site, so drawn ledges can sit apart
  from the kernel's caps by a bed or so.
- Cliffs in the kernel's own heights; caves (inward solids) in the same material; the fin arch's sill.
