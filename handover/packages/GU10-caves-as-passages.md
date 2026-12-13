# GU10 Caves as passages (topology now, features later)

Thread "Build caves as real passages" (6 Dec 2026). Alex brought caves forward: "topology NOW features Later";
"ensure anything is extensible". Design: `design/SSE4-ground-up-close-design.md` 4.1 and the addendum
`design/SSE4-ground-openings-and-passages.md` (the rule for every ground package: the height map hands over to true
3D through one slot, never by bending heights).

## What it does
- Kernel (`crates/sse-surface/src/caves.rs`, version `surface-caves-v2`): every passage carries `kind`, `rock` and
  `openings` (form trench, shaft or portal; node, to_node, width). Lava tubes are placed exactly as before (same
  draws, same paths); their fallen runs are trenches and a portal opens where a standing roof meets one. Ids follow
  the shared feature scheme: `lava-tube@<field>.<i>.<j>.<t>`.
- Landform passage rows (`packs/base-surface/landforms.json`, `"shape": "passage"` with a `passage` rule):
  `solution-cave` (soluble wet ground) and `ice-cave` (ice whose summer reaches the melt). `row_passages` uses the
  table's own keyed draw (`landforms::decide`, passage rows only) on cube-face cells of `caves.row_cell_km` (2 km,
  base-surface pack), traces downhill while the row's `where` holds, and opens per the rule: a start shaft, shafts
  along, a mouth where the land falls below the start. Ids `<row>@<face>.<level>.<i>.<j>`. Placement and stamps
  (GU3, GU3b) skip passage rows.
- Op `survey_caves` returns both kinds. Core golden: only its two lines move (the new fields); areas `ground` and
  `landforms` move for the table's hash.
- Renderer (`packages/renderer/src/ground-solids.ts`): the solids slot. `caveSolids` cuts each passage into short
  pieces (roofed, or open where the roof fell, a shaft is, or the roof rises out of the ground), gives holes, an
  inward mesh (arch cross-section, lintels over mouths, blind ends) and floors. `gpu-ground.ts` discards the baked
  ground in the nearest 48 holes. Land (`Surface.svelte`) builds the solids with the baked ground, draws them in
  True and Wireframe, and walks on `standAt`: drop in at an opening, follow the floor under the roof, stopped by
  rock, out at a mouth. HUD: "in a cave, N m below the ground". The 3D diagram and the canvas fallback keep the
  old cut-down trenches.

## Checks
- `cave_rows_tests.rs`: solution caves one world from any window, under their rule, some reach a spring; the Moon
  has only lava tubes; lava openings are trenches and portals; passage rows are checked.
- `packages/renderer/test/ground-solids.test.ts`: holes exact to the width; the walk drops in, stays inside, is
  stopped by rock; floors face up; deep inside darker than at an opening; a mouth opens where the roof rises out.

## Gaps told
- Interiors are plain (fudge rows GU10-daylight-share, GU10-cross-section); nothing inside yet.
- No ice cave was seen on the Earth fixture in tests (whether glaciers carry the `ice` material at a site is not
  checked); sublimation caves on other ices are not rows yet.
- Caves do not branch or join; a cave's map label waits on the shared labeller (thread "Label generated landforms
  for maps").
- Seen in headless Chromium only (WebGL2), not on a real GPU.
