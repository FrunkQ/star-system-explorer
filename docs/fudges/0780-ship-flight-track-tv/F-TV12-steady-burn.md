| # | Where | Instead of the physics | Why | Real physics to replace it | Status |
|---|---|---|---|---|---|
| F-TV12-steady-burn | `crates/sse-kernel/src/ops/flight.rs` `time_kick`; `ships_at` `burn` | Engines always burn at full thrust, all that face astern at once, and a short burn is timed round its instant by the ship's whole mass; the course itself is still changed in an instant | The flight log keeps no throttle and no count of engines | A burn flown over its own time, with the engines and throttle it used | stand-in |
