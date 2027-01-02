| # | Where | Instead of the physics | Why | Real physics to replace it | Status |
|---|---|---|---|---|---|
| COMETS-two-stars | `sse-small` `arrivals.rs` `Arrivals::new`; `sse-kernel` `small.rs` `round_it` | A second star counts towards what a comet goes round, but it neither throws comets in nor catches them: only planets do | The kick law is for a planet a small share of its star's mass; a second star is not | A kick law for any mass ratio, or the test bodies of COMETS-handed run with both stars | Gap |
