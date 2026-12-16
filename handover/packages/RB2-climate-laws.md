# RB2: the climate's laws as blocks (track RB, physics debt)

Design: `design/SSE4-physics-debt-and-repeat-blocks.md` (accepted by Alex 15 Dec 2026). Status: `status/physics-debt.md`.
Not to be confused with the ring and belt editing packages `RB3.md` (another track's older names).

## What moved (16 Dec 2026)

Twenty-two laws the east-west climate (EW0, EW1) and the ocean (OC1) wrote in Rust are now formula blocks in
`packs/base-physics/formulas/` and run through `sse_physics` (`law` held for a loop, `run` for one call):

| Block | Was | Read by |
|---|---|---|
| `sse.ocean.gyre_transport_west` | Stommel stream function in `sea_field` | `sse-surface/src/ocean_cover.rs::sea_field` |
| `sse.ocean.overturning_transport_west` | the overturning corridor's share | same |
| `sse.ocean.sea_air_exchange_flow`, `sse.ocean.eddy_exchange_flow` | the sea field's air and eddy weights | same |
| `sse.surface.rain_along`, `sse.surface.rain_march_step`, `sse.surface.sea_moisture_pickup` | the wetness march | `sse-surface/src/cover.rs::layers` (with the existing `orographic_rainout`, now held) |
| `sse.ocean.neutral_drag`, `sse.ocean.charnock_roughness`, `sse.ocean.wind_stress` | the Charnock fixed point and stress | `sse-climate/src/ocean.rs::stress` |
| `sse.ocean.ekman_transport` | Ekman transport (twice) | `ocean.rs::layout`, `overturning` |
| `sse.ocean.beta`, `sse.ocean.sverdrup_transport`, `sse.ocean.boundary_width`, `sse.ocean.branch_reach`, `sse.ocean.eddy_conductance`, `sse.ocean.sea_air_exchange_rate` | the gyre layout | `ocean.rs::layout` |
| `sse.ocean.branch_temperature` | the gyre branches' relaxation | `ocean.rs::branches` |
| `sse.ocean.shelf_swing_gain` | `shelf_gain` | `ocean.rs::shelf_gain` |
| `sse.climate.sea_ice_share` | `ice_share_about` (tanh edge) | `ebm.rs::ice_share_about` (climate albedo and drawn sea) |
| `sse.climate.surface_torque_weight`, `sse.climate.easterly_share` | the easterlies' torque balance | `circulation.rs::easterly_share` (its owed RB2 line is paid) |

The formula language gained `tanh` (number block `math.tanh`, same pinned maths), so the ice edge kept its bits.
Numerical guards with units (a 1 m basin, a 1 m sea, a calm sea's 1e-7 m roughness, the pickup cap 4) are block
settings; the Charnock loop's first guess (1e-4 m) and the march's own guards stay in the plumbing.

**Same answers.** Every block keeps the Rust's order of operations, so no golden moved: `contract.jsonl` and all area
goldens are unchanged. Only the new blocks' reach files are new, and the 22 are declared
`Follows` in `sse-atoms/src/reach.rs` (they read no sheet constant). EW1's three blocks stay `cannot_follow`: declaring them would move existing
reach goldens, which needs a generator epoch; left for RB2b. Earth's measured-heights survey
takes 0.7 s in this container before and after.

**Edits reach.** `sse-surface/src/rb2_tests.rs`: every RB2 law is a held formula block in force, and a pack that
changes `sse.ocean.shelf_swing_gain`'s shallowest sea changes the climate's shelf swing.

## Why not the repeat box here

- **The sea field's settle** stays a Rust Gauss-Seidel solve (a solver's stepping is plumbing under the accepted
  rule). Measured: the solve does 5.1 million cell updates on real-heights Earth in 0.066 s (13 ns each); run through
  the repeat box with a held law it costs about 44 ns a cell after this package's speed-up, about 0.16 s more per
  survey, well past the soft 2x target. The physics in it (the flows, the air's hold, the eddies) is now blocks,
  worked out once per cell; only the linear solve is Rust.
- **The rain march** needs three laws per step (rain along, rainout, the step), and a repeat runs one block. It
  holds them as laws in a Rust march. A repeat whose law is a box (several blocks per step) would take it; that is
  a follow-up to RB1.

## Faster held laws (same bits)

`sse-formula`: a short formula (8 lines or fewer) keeps its steps and letters in 8-slot lists instead of 64, so a held
law no longer clears 1.5 KB of stack per call. A test relax law over 11,000 cells: 70 ns to 44 ns a cell.

## Ledger

`rust-laws.txt` 1,083 to 1,074: `easterly_share` (owed RB2), `ice_share_about`, `along_wind` (marked plumbing:
quadrature), `branches`, `layout`, `overturning`, `shelf_gain`, `stress`, `sea_field`.

## Still owed (RB2b, with RB3's order)

`wind.rs` (the 10 m wind and drag balance, `pattern`, `drag_scale_of`, `convective_for`, `daytime_for`), `circulation.rs`
(`pattern_wind`, `circulation`, jets), `ebm.rs` (`p_sat`, `coefficients`, `moisture`, `land_sea_coupling`, ...),
`saltation.rs`, `water.rs`, `strengths.rs`. Watch: `ice_share_about` and `shelf_gain` run through the door by name per
drawn sea sample (about 180 ns each); hold them in `Layers` if tile drawing shows it.

Gate gap (from RB0): one block call takes a whole function off the ledger. `layout` and `sea_field` now hold only
geometry and plumbing, checked by hand here; a tighter audit (count maths calls per function) is for a later package.

## Checks

`scripts/check.sh` all passed. `scripts/audit-block-copies.py` now counts `law(id)` and a stage's `held(id)` as
running the block (RUNNERS). The backward-spin weather test caught the boundary-width block refusing a negative β
before it shipped; that block takes |β| and refuses nothing.
