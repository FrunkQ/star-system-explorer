| # | Where | Instead of the physics | Why | Real physics to replace it | Status |
|---|---|---|---|---|---|
| GU3b-tolerance | `crates/sse-surface/src/stamps.rs` `tolerance_m` | The parent-to-child tolerance a stamp adds is a bound from the steepest profile (8 heights a half-size) and the sharpest (a dome's rim), not the profile's own curvature | Profiles have kinks (a cone's tip, a scarp's face), where curvature has no bound | Each profile's own worst 2 × 2 averaging error, tabled once per shape | Open |
