| Where | Instead of the physics | Why (as the code or log says) | Real physics to replace it | Status |
|---|---|---|---|---|
| DM1-full-lake: `crates/sse-surface/src/dam.rs`, `crates/sse-kernel/src/dams.rs` | The lake is always full: rain, drying and seepage are left out, and the river below is drawn as if no dam stood there | A dam on a living river fills in hours to years, which a campaign's date rarely falls inside; the time to fill is said | A water balance for the lake by date, and the river's flow below set by what the dam lets through | Open |
