| Where | Instead of the physics | Why | Real physics to replace it | Status |
|---|---|---|---|---|
| FL1-roll-spread. `ROLL_SPREAD` in `crates/sse-nav/src/float.rs` | How far a hull's mass spreads about its own long middle line is 0.35 of its width, and along its length that of an even rod, where nobody gives it | A hull's record has its mass and outline, not where every part of it sits | Summed from the craft's own parts, each with its place and mass | stand-in; `spread_m` is taken where given |
