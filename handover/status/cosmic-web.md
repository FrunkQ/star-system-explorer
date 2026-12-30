# Status: Cosmic web view

Owner thread: "Build cosmic web view" (from 24 Nov 2026; it took the web over from "Build photoreal renderer"). Covers: V9w and what follows it for the web cube, the 3D and True looks of the foam map.

One row per package: update it in the same pull request as the package. Logs are in `handover/packages/`. Index and standing rules: `handover/START-HERE.md`.

Alex's ruling (23 Nov 2026): the cosmic web stays close to real; the void fraction goes toward the measured 77% as a cited editable number; the view must read as the 3D spiderweb of filaments, nodes and voids, not a "wrinkled rug". Lean into the physics: the kernel's numbers drive it, every shortcut is in `docs/fudges.md`.

Boundaries agreed 24 Nov 2026:
- This track owns `packages/renderer/src/web-cube.ts` and its test, `packages/views/foam-map/src/Web3D.svelte`, `crates/sse-cosmos/src/web_light.rs` and its tests, and the cube parts of `web_slice` in `crates/sse-kernel/src/cosmos.rs`.
- "Build photoreal renderer" keeps the rest of `packages/renderer` (ask it before touching `gpu.ts`).
- "Build galaxy charts and histories" owns `FoamMap.svelte` (flat slice, time scrub, ledger) and the cluster map; this track changes FoamMap only in small hunks that feed Web3D, with a heads-up first.
- The kernel thread owns the rest of sse-cosmos and sse-kernel; G2's `Haloes::cell` stays bit-identical (tested).

| Package | What it does | State | Log |
|---|---|---|---|
| V9w | Voids fill 77% of space (cited, editable `void_fraction`), one web for slice, cube and ledger; the foam map turns a cube of it in 3D and True | done (PR 368, by the renderer thread); voids hold about 40% of the matter against 15% measured (fudge) | packages/V9w.md |
| V9w2 | Light from haloes: True shines by the cube's galaxies, G2's haloes from 10¹¹ M☉ (pack `web_light.floor_msun`, the floor grows with the cube's volume) moved by the cube's own truncated Zel'dovich step, each lit by its G3 galaxy's stars and star formation then (old light warm, young blue); HUD adds the dark matter faintly; kernel `web_slice` with `cube` and `haloes` | done (PR 453) | packages/V9w2.md |
| V9w3 | The web reads as a web: parcels in 3D inked by their density today (one over their room), each dot drawn inside its cell as the step deformed it (threads and walls), big galaxies, groups and clusters marked in 3D, Play runs on the parcels; void galaxies younger by assembly bias (Hearin and Watson 2013) | done (PR 497) | packages/V9w3.md |
| V9w4 | The web glows by its own light in real units: listed galaxies as points, the light below the floor (mean luminosity density less theirs) as Gaussian glow along the matter, through one shared light-cloud primitive (`gpu-light-cloud.ts`); the camera meters it (about 10⁻⁸ cd/m², decades at f/8 ISO 100) | done (PR 1239) | packages/V9w4.md |
| V9w5 | The web's lenses on the same light: Structures (light coloured by void, sheet, filament, knot; groups and clusters marked by a haze their R₂₀₀ wide) and Life (brightness by stars safe from supernovae, after Dayal et al. 2015), as HUD elements | done (PR 1241) | packages/V9w5.md |
| UR1 | Light finished: shaped emitters (any covariance, drawn as their projection with the whole light kept); the web's glow shaped as its matter is, (c²/12) D Dᵀ, so filaments are needles and sheets discs; Life coloured by safety with conformity | done (this PR) | packages/UR1.md |
| V9w6 | Dark matter and gas: a lens True opens on at the Web and Filament levels; every strand the seed holds down to what the parcels show, each size held once collapsed; gas by temperature and pressure; four editable blocks | done (PR 1301) | packages/V9w6.md |
| V9w7 | Pick a home galaxy from the web: the rule for where life is likelier is an editable block, marked on the strands; the way in is kept with the campaign, and `home_galaxy {route}` gives the way along the strands to home for the Grand Zoom to fly | done (this PR) | packages/V9w7.md |
| V9w8 | The strands are drawn first, within seconds, in the Grand Zoom (which now opens and travels on them), at the Web and Filament levels, and before the guided walk moves on | done (this PR) | packages/V9w8.md |

## Next
- The Dark matter and gas lens at Galaxies nearby, Galaxy (needs `dark` on `scene_node`) and below (packages/V9w6.md, plan at its foot).
- The same lenses at the galaxies-nearby level, once its galaxies are on the light-cloud primitive; the web's history lens waits for Alex.
- Move galaxy star clouds, nebulae and comas onto the light-cloud primitive (one glow mechanism at every level).
- Void galaxies fainter by environment (Hoyle et al. 2005): assembly bias already makes them younger and bluer; fewer bright ones waits on the voids' matter share below.
- A contract case for `haloes: true` in `tests/golden/contract.jsonl`, through the golden lane (the coordinator keeps the order).
- The voids' matter share toward 15% (NEXUS+ or a 2LPT step), a kernel change in the golden lane.
