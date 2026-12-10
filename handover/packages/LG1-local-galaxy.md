# LG1: the Local galaxy map at SSE3 parity, with the galaxy's own stars

Thread "Build the local star map with motion", 6 Dec 2026. Alex: "Local system map needs to reuse the scope of SSE3
(was missing) except each star has a vector (galaxies too once you look at a galaxy group)"; "we need every view
(diagram/chart, 3d, wireframes (variants too) and real) at every level"; "Local Starmap is the level of traveller hexes
too, so ensure we have parity with SSE3. Before you start doing things like adding vectors." So this package is
parity; motion (arrows, the neighbourhood stream, close passes) is LG2, built on the one collapse engine.

The Local galaxy step is the `systems` screen (`packages/views/galaxy-chart/src/YourSystems.svelte`). SSE3's starmap
is the list of what it had to do (parity audit `handover/status/sse3-parity-2026-12-01.md`, P7); no V3 code is copied.

## What it adds

- **Kernel op `local_stars`** (`crates/sse-kernel/src/local_stars.rs`): every galaxy star within a reach (at most
  50 pc) of a centre, the centre being a campaign system (through its star slot), a star address, a position, or the
  Sun's radius. Pins are swapped in, rows are nearest first (address breaks ties). Each row has its place and its
  velocity in the centre's axes (x toward the galactic centre, z north), from the new closed-form
  `Orbit::velocity` (the analytic derivative of the epicyclic path, tested against a finite difference). Campaign
  systems are named where they sit at a slot. Declared under `galaxy.events` in `packs/base-time` (TP4).
- **The map** (`LocalMap.svelte`, sums in `packages/ui-contract/src/local-map.ts`): Chart (flat, systems on stalks),
  3D (turnable: drag turns, shift-drag slides, wheel zooms, double-click resets; four set turns), True (star glow in
  each star's colour) and Wireframe (the one Wireframe module's `wireSvg`, WF1, fed the theme's own inks by
  `wire.ts`; Vector paints its dark ground). Grids: square, hex, and Traveller sectors (hex = 1 pc,
  32 by 40 sectors, subsectors A to P, the hex code under the pointer when placing). Heights stretch, distances
  can leave height out, a picture can sit behind the map.
- With nothing placed (a Solar System campaign, the Explore desk), the galaxy's stars still show, on by default
  within 10 pc, round the campaign's system; one with no star of its own yet gets the stars at the Sun's distance
  from the galaxy's centre, and says so. Found by the photoreal ladder shoot.
- **Hand tools** from SSE3: place, move (keeps height), set depth, links between systems (`set_link`, a shared write through WD1's `write` door: name, kind,
  one way or both) and unlink, centre on any system, a list view, and "Grow a system here" on any galaxy star.
- **Galaxies nearby** (`cluster-map/Nearby.svelte`) gains Wireframe; Chart, 3D and True were there.

## Honest edges

- The galaxy's stars are laid round the centre system's authored map position, map axes taken as galactic axes, in
  the map's unit. Campaign slot stars are not drawn twice. The caption says so. Presentation only, no physics.
- Grid, heights, reach, centre and the picture behind are kept per device (localStorage), not yet in the universe file.
- 3D and True here are drawn as SVG. They move onto the shared world stage
  (`sse4/designs/SSE4-world-stage-design.md`) once its step A merges.
- The model's star density near the Sun is about 0.06 systems per cubic parsec (245 within 10 pc), below the real
  neighbourhood; the map shows what the galaxy model holds.

## Checks

- `local_stars_tests.rs`: the centre first and at rest, 100 to 3000 stars within 10 pc, most moving faster than
  5 km/s, the read repeats exactly; a read 0.001 Myr later finds each star where its arrow pointed (absolute miss
  under 1e-3 pc; red with the z velocity zeroed); a system without a slot says so; reach 500 is refused.
- `packages/ui-contract/test/local-map.test.ts`: projection, turns, hexes (a capped grid stays round the middle),
  Traveller codes, subsectors, star placement.
- `tests/ui/local-galaxy.e2e.mjs`: places two systems, Traveller grid, galaxy stars drawn, 3D turned by a drag,
  a star's speed on its card, True, Wireframe, link and unlink, set depth, the list. Screens in project files
  `sse4/handover-screens/LG1-screens/`.

## LG1b: one Overlay choice, styled per view (Alex 7 Dec)

Alex: "On the star map level we need to be able to overlay a grid or hex (like traveller) or a 'compass' like sse3";
then "Some effects on the true view (like a hud making scale - maybe a couple of options (SSE3 had fade off ones) also
vector/wireframe will need a similar view in window. And chart - something quite 'chatty'".

- One **Overlay** choice, SSE3's list: Squares, Hex, Subsector hex (borders, no numbers), Traveller hex (borders and
  each hex's CCRR number once a hex is big enough to read), Compass (rings and 24 spokes round the map's centre
  system, bearings every 45 degrees, 0 up the map and clockwise as the placing readout counts), Compass with
  distances (rings at round distances, labelled), None. Sums in `ui-contract/src/local-map.ts` (`compassGrid`,
  `niceRings`, `hexCentres`).
- **Fade** (SSE3's falloff): as the view suits (True and Vector fade like a HUD, the others even), even, fades out,
  fades fast. An SVG mask round the centre.
- Per view: True draws the overlay as a light HUD over the sky (screen blend, instrument-face numbers); Wireframe in
  its own ink, Vector with a beam glow; Chart ruled (every fifth square line heavier) and numbered along its top and
  left edges.
- Checked in `tests/ui/local-galaxy.e2e.mjs`; screens in `sse4/handover-screens/LG1-screens/overlays/`.
