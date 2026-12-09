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

## LG2: stars in motion (Alex 6 Dec: "each star has a vector"; built from 9 Dec)

On branch `claude/project-thread-c0zq2q`; no PR while the open-PR backlog is cleared (Alex 9 Dec).

- **LG2a, every star's arrow.** Local galaxy map: each star and placed system draws where its present
  velocity (`local_stars` v_kms, closed-form orbit) takes it in a chosen span: 10,000 years by default
  (100,000 years drew arrows longer than a 10 pc map), 100,000 years, a million years, or none; measured
  against the centre system or the local standard of rest. `motionOnMap`, `arrowHead` in
  `ui-contract/local-map.ts`.
- **LG2b, galaxies drift.** Galaxies nearby: each non-satellite galaxy's drift against ours
  (`sky_from_here` drift_kms, the web's Zel'dovich velocity) as an arrow over 100 Myr, 1 Gyr (default) or
  5 Gyr, comoving (the expansion taken out); the card says how fast it nears or leaves us. Satellites keep
  their orbits (Play) as their motion. `driftEnd` in `galaxies-nearby.ts`.
- **LG2c, the stream.** `local_stars` takes `until_myr` (at most 1 Myr on) and adds `stream`: every star
  whose orbit brings it inside the reach in the window, frame by frame of the fill (pins throughout), with
  enter, leave and closest time and distance (closest found on the straight line and refined once on both
  orbits), the real close passes inside the galaxy's `encounter_pc` as `close-pass` flows from the
  system's star to the passer's, and `expected_crossings` / `expected_passes` from the event layer's
  statistical rate for the same reach and window. Level row `star-stream` (packs/base-cosmos/levels.json,
  plug-in `cosmos.stars.stream`), held to the engine harness: closure against the statistical rate
  (1.20 in the test, tolerance 0.5), order of looking, and two ends (the nearest pass read from both
  stars agrees to a micro-parsec and a tenth of a year).
- **Walk fault fixed at the cause (sse-cosmos `walk_centre`).** A frame's stars are drawn at its start
  and then go round with the disc, but the walk read the observer's present place in the grid of the
  frame's start, so it sat behind the observer by the disc's turn since then, about 22 pc at the Sun's
  radius by a frame's end: a 5 pc read late in a frame found 2 of its 63 nearest stars. The walk now
  carries the observer back to the frame's start on the local standard of rest's circle, and widens by
  the old disc's dispersion times the time since the frame opened (`walk_drift_pc`, at most about 5 pc).
  Now 61 of 63; the two missed are halo stars at 192 and 302 km/s (test
  `y1_tests::a_walk_late_in_a_frame_finds_the_nearest_stars`, red before). **Core golden moves:** one
  `sky_from_here` line of `tests/golden/contract.jsonl` (a late-frame sky read now finds stars it
  missed) and one `local_stars` line of `tests/golden/areas/grand-zoom.jsonl`. Core lane: one at a time.

- **LG2d, close passes collapse to reality.** `site_history`: over the campaign's lived time (from the
  frame holding its start to the end of the frame holding its now, anchored at the start so it only
  grows and a found pass never changes; at most 10 Myr) the close passes are the galaxy's own stars
  passing on their orbits (`real_passes`, the stream through `encounter_pc`), and the drawn ones there
  are dropped: none counted twice. Outside it (before the campaign, and the future) they are drawn from
  the same rate. New `real_passes {from_myr, to_myr, found}` and `passes[]`: for every pass, real or
  drawn, the orbit beyond which it unbinds the system's bodies (impulse approximation, Spitzer 1958;
  Binney and Tremaine 2008 section 8.2: a^3 = M_host b^4 v^2 / (4 G M_pass^2), never past b) and whether
  the passer is slow enough to keep one (below the pair's escape speed at b: field passes never are, so
  a swap is a birth-cluster event). Area golden: the grand-zoom `site_history` line.

- **LG2e, on screen.** Your systems: a "Close passes" fold for the centre system (GM), read when opened
  from `site_history` over the last 100 Myr and next 10 Myr: the real passes of the campaign's time named,
  the drawn ones counted, the closest with its strip edge, a warning if any of its worlds would go
  (`closePassWords` in local-map.ts). With the walk fix the map shows 265 stars within 10 pc where it
  showed 78 (the model's density gives about 245).

Next: apply a strip to the system's worlds (a world whose orbit lies past a pass's edge goes, or joins the
passer when a capture is possible), the stream on the map in play, and passes on the history screen.
