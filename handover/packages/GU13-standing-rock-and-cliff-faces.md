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

## Owed

- Pictures on the RTX 4070 (headless draws True through WebGL2 only to two clipmap levels).
- Cap and soft band from rock layers once GU3e lands; cliffs in the kernel's own heights.
