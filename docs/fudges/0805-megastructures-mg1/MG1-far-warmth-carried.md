| # | Where | Instead of the physics | Why | Real physics to replace it | Status |
|---|---|---|---|---|---|
| MG1-far-warmth-carried | `crates/sse-cosmos/src/stars.rs` `Afar::seen` | A structure's warmth is worked by its own block for the star as it is now, then carried to a brighter or fainter date by the fourth root of the light | A sky holds thousands of stars at any date; running the block for each is slow | The structure's own flow at each date asked | Open |
