| Where | Instead of the physics | Why (as the code or log says) | Real physics to replace it | Status |
|---|---|---|---|---|
| IF1-ragged-edge: `crates/sse-surface/src/ice_hops.rs` `ragged` | The edge between dark and bright ground is broken into patches by smooth noise | On Iapetus it follows slopes that face the sun and patches a few kilometres wide, finer than the map of 36 rows | The same sum run on the ground's own slopes | Open |
