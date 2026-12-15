# GU3e: rock layers as a fact (research item 3)

Owner: landforms thread. Asked 9 Dec (procedural ground research, `sse4/audits/procedural-ground-research-2026-12-09.md`
item 3; Alex: "incremental and physics based"). Shape agreed with "Build ground materials and rocks" (ledges and
wall bands) and "Build caves as real passages" (undercuts and bedding-plane floors).

## What the kernel gives
- Six ground character channels per sample (`ground.rs` `CHANNELS`, unpacked by the renderer's
  `CHARACTER_CHANNELS`): `layer_dm` (typical bed thickness, dm; NONE16 unbedded), `layer_contrast_pct` (how much
  softer soft beds are), `hard_share_pct` (share of the column in hard beds), `bed_soluble_pct` (share of beds the
  surface liquid dissolves), `dip_deg`, `dip_dir` (256ths of a turn from east, like `bedform_dir`).
- `ground::bed_at(seed, s_m, bed_m, contrast, hard_share, soluble_share)` -> `{index, base_m, top_m, hardness,
  soluble}`: a pure function of the world's seed (FNV-1a of the body address) and the height along the bedding,
  `s = z + a tan(dip)` for a point `z` m up and `a` m along the dip heading. Boundaries on a `bed_m` grid, each moved
  up to ±17.5% by its own hash; hard and soluble by the bed's index. Vectors pinned in
  `beds_match_their_vectors_and_tile_the_column` for the renderer's mirror.
- `ground::dip_dir_at(seed, d, lattice)`: a smooth keyed heading field on a 3D lattice (no face seams).

## Where the numbers come from (any world from its own rock)
- `ground.json` `layers`, per material: lava and basalt beds 10 m at Earth's gravity, thickening as 1/g (a
  yield-strength flow stops at h = tau_y / rho g sin theta, Hulme 1974): about 60 m on the Moon, 26 m on Mars.
  Sediment 1 m beds (Gale's lake beds, Grotzinger et al. 2015), organic sediment 0.5 m, soluble where the liquid
  dissolves it (Titan's organics, Malaska et al. 2020). Ice 20 m (Mars polar layered deposits, Milkovich and Head
  2005). Regolith, granite, carbon and cloud are unbedded.
- Dip: the young dip everywhere; old beds tilt toward the old dip with e-folding age `dip_myr` only where the
  plates moved (`Atlas::plates_moved`).
- Fudge row GU3e-layers. Known gap: lunar pit walls show 3 to 14 m layers (Robinson et al. 2012), so mare lava's
  lower yield strength is not yet in the law.

## Goldens
- Only the area goldens `ground` and `landforms` move (the ground tiles' hashes). No core line.
