# RB3a: headline relations whose Rust was the block's own law

Track: physics debt (`status/physics-debt.md`), package RB3 (the headline relations, BE6b to BE6i of
`status/headline-blocks.md`). Started 17 Dec 2026 on the coordinator's go, after RB2b (PR 1230).

## What moved

Each of these Rust writings was the same law, in the same order of sums, as a block that already exists. Each now
runs that block through `sse_physics`, so an edit to the block reaches it. No recorded answer moved (kernel contract
golden passes unchanged).

| Relation | Was | Now runs |
|---|---|---|
| Roche lobe (BE6h) | `sse-atoms/src/binary.rs::roche_lobe` (deleted) and `sse-time/src/binary.rs::roche_fraction` | `sse.orbit.roche_lobe`, through `sse_time::binary::roche_lobe` / `roche_fraction` (all four `pair.rs` calls) |
| Hill radius (BE6h) | `sse-nav/src/lib.rs::hill_m` | `sse.orbit.hill_radius` |
| Escape speed (BE6g) | `sse-codes/src/plan.rs::escape_speed` | `sse.planet.escape_velocity` |
| Scale height (BE6c) | `sse_atoms::air::scale_height` in the sky (`sse-light/src/air.rs`) and star activity (`sse-activity/src/lib.rs`, `prominence.rs`) | `sse.air.scale_height` |

Ledgers: rust laws 1,054 to 1,049; block copies 88 to 87 pairs; side doors (sheet) 243 to 242 (the escape speed's typed G).

## What is left, and why

These need a choice between two laws or two sets of numbers, so they would move recorded answers (a core golden
slot each) and are a physics call, not a plumbing one:

- **Scale height in the climate** (`sse-climate/src/conditions.rs::scale_height_m`, R T / (M g)). Through
  `sse.air.scale_height` it moves the core golden in its last digits (response 160, the aerostat survey): same law,
  different rounding. Goes with the next core-golden batch.
- **Tides** (BE6f). The surface's locking time and heating (`sse-surface/src/lib.rs::lock_time_gyr`, `tidal_flux`)
  disagree with `sse.tides.locking_time` and `sse.tides.eccentricity_heating`: moment factor 0.33 against the
  block's 0.4, k2/Q 0.003 against 0.015, the orbit rate from host plus moon against host alone, and the rounding
  path runs the heating at unit k2/Q. One set of numbers has to win.
- **Greenhouse** (BE6b): a flat 30 K against `sse.climate.grey_surface_temperature`; needs the air's optical depth.
- **Star brightness** (BE6d): three mass-luminosity laws (Hurley and Tout, `luminosity_solar`, Duric).
- **Planet radius** (BE6e): Zeng in formation, inverted in world codes.
- **Envelope loss** (BE6g): formation's energy-limited loss and its XUV history have no block yet.
- **Mutual Hill spacing** (`sse-formation/src/violent.rs::hill`) and the disc's aspect ratio
  (`sse-formation/src/growth.rs::scale_height`, c_s / v_K) are different laws from the blocks above and need blocks
  of their own; magnetospheric stand-off (`sse-atoms/src/aurora.rs::hill_distance`) is not a Hill radius at all.

`status/headline-blocks.md` belongs to the BE6 thread and is left as it is; this log is the record.
