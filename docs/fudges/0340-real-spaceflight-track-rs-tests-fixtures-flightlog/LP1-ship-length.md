| Where | Instead of the physics | Why | Real physics to replace it | Status |
|---|---|---|---|---|
| LP1-ship-length. `SHIP_LENGTHS` in `crates/sse-nav/src/ascent.rs` | A ship asked to take off with no length on record is taken to be this many of its own widths long, and its drive as strong in air as out of it | A ship's data sheet has neither its length nor its nozzle | Its own build: `plan_ascent` takes a rocket's stages, lengths and nozzles where they are known | stand-in |
