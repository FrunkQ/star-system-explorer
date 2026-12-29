| Where | Instead of the physics | Why | Real physics to replace it | Status |
|---|---|---|---|---|
| HP1-hop-turning-ground. `spin_along` as `crates/sse-kernel/src/hop.rs` uses it, and the last 50 m in `crates/sse-nav/src/hop.rs` | The ground's own speed counts only along the way the craft heads, taken where it leaves; its sideways part, and how that speed differs where it lands, are left out | The hop is flown in one upright plane | The hop flown in three dimensions over a turning world; it matters for long hops on worlds that turn fast | stand-in |
