# UF2: Web and Galaxies nearby in the one frame (21 Dec 2026, thread "Bring web and galaxies nearby into the frame")

Design: one render engine design sections 17.3 (the whole web on the left), 18.9 and 18.10 (three styles; 3D folds into Chart, Seen from is the lock), 19.3 (the HUD elements by level). Status row: `handover/status/one-frame.md`.

## The Web level

- Web is no longer quiet. It is the whole web round home, `WHOLE_WEB_MPC` = 500 Mpc across, read by the same `web_slice` the Filament level reads, on its own place id (`WHOLE_WEB_ID`, `web:500`). `levelOfPlace` says Web for that id and Filament for every other web place; Filament opens on `FILAMENT_WEB_ID` (200 Mpc). Filament's slices are `WEB_SLICES_MPC` (200, 100, 50): the old 400 Mpc slice is gone, Web is wider.
- How wide it can honestly go (17.3, "not checked"): the slice is read at any extent on the same 48-cell grid, so the width sets the cell size. At 1000 Mpc a cell is about 21 Mpc and the strands blur into fog; at 500 Mpc (about 10 Mpc a cell) they still read as strands. The card says the extent; the reading notes say what a cell is.
- The Web level's list holds the slices round home ("Slices round home", one row each, `LevelLine.svelte`), so Filament is one press from Web as well as by its own cell.

## Framed: Web, Filament and Galaxies nearby

- `FoamMap` and the new framed `ClusterMap` say `frame: true`. The picture fills the frame (the flat page is a square of the shorter side; turned, the cube; True the web's light); the card is the info panel (extent at Filament, shade by, the ledger, the reading notes and the model's limits for the web; the reach, the galaxy's card, Real and histories for Galaxies nearby).
- The frame's words, scale bar (`m_per_px`, on the flat page only) and time bar: the web's growth steps are the marks (600 Myr, then whole Gyr, Now), a typed date or a jog snaps to the nearest step, Run plays them at 1.5 Gyr a second; Galaxies nearby's time is our satellites' history (First infall, each later infall, Now) at the reaches that draw them (satellites and the group), read only on Play. Home goes back to today (web) or the group with nothing picked (nearby).
- `TimeBar` Run: reaching the end while the level is busy now waits for it to be free before stopping, so the last moment is asked for (the web's Run stopped one step short of Today without it).

## Chart laid in space (18.10)

- `ViewControlsSpec.chartTurns`: the view has no 3D entry; Chart seen from Above is the flat page, any other way turns the same chart (stored as the old `3d` choice so a kept choice still reads, shown as Chart). `chartIsTurned`, `pickSeen` and `pickStyle` in `view-controls.ts`. Both levels use it. Pressing Chart from True or Wireframe opens on the flat page from Above.

## HUD (19.3)

- Web and Filament draw Grid and scale rings (the page's grid, the cube's edges), Structures and Life one by one; Names and Your places are quiet with their own reasons (`hudWhy`: nothing on the web is named yet; your places are not marked above the galaxies nearby yet).
- Galaxies nearby draws Names (names, "Our galaxy"), Grid and scale rings (the plane, stalks, halo rings, the web's threads, the group's edge and its words) and Paths of motion (bound pairs, the streams of torn satellites). Paths of motion is now offered at N in `HUD_ITEMS`: our satellites' orbits and streams are paths of motion (19.3's table gains N).

## Halo cells

- The halo-by-halo catalogue of one cell (the old Galaxies nearby chart: haloes over the web, the mass function, Find a home, Chart this galaxy, Make this home on Edit) is its own screen in the level's list, `sse.workspace.gm.halo-cells` (`scale-cells.gm.json`, view `sse.view.halo-cells`, `HaloCells.svelte`), so the level's picture is Galaxies nearby round home in every style. It opens on the GM's picked galaxy in its own cell when there is one, so coming back up from charting a galaxy keeps it picked; a link naming a halo still opens on it.

## Tests

- `packages/ui-contract/test/`: `levels.test.ts` (Web and Filament places), `hud.test.ts` (Paths of motion at N, the two views' lists, quiet reasons, presets), `view-controls.test.ts` (Chart laid in space; seen red with the styles filter removed). `hudWhy` seen red with it removed.
- `tests/ui/foam.e2e.mjs` rewritten for the frame (words, scale bar, three styles, HUD grid, turned cube, True, typed date, jog, Real, Run to Today, Web level, phone). `tests/ui/cluster.e2e.mjs`: Halo cells as the old catalogue, then Galaxies nearby in the frame (reach in the card, the group's edge, satellites by Run and a typed date on the time bar, Now, neighbourhood, bound pairs, threads, a galaxy's card, Edge-on Real, True, real faces, Free, Chart from Above and turned), Make this home on Halo cells. `tests/ui/place.e2e.mjs`: the Web cell is open. `docs/view-controls.md` regenerated (Halo cells row; the 3D column says folded into Chart).
- `figures-ledger.json`: the catalogue's five own number formats moved with it from `ClusterMap.svelte` to `HaloCells.svelte`.
- `players-reach-ledger.json`: Halo cells is a still showing the GM's own view, as the catalogue was inside the Galaxies nearby screen, so still and own_view go from 19 to 20. A ratchet going up, so put to Alex on 21 Dec 2026 (recommended yes; else a GM-only tool, or the catalogue left out); in its own commit, not merged until he answers.

Left: the web's Names and Your places (nothing to name yet); Galaxies nearby's Your places; the Web level on the one stage at coarse detail (UR4); Wireframe at both levels is still the older line drawing.
