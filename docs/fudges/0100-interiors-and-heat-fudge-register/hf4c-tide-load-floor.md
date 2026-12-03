| Where | Instead of the physics | Why (as the code/log says) | Real physics to replace it | Status |
|---|---|---|---|---|
| sse-surface/src/core.rs, `TIDE_LOAD_FLOOR_W_M2` (HF4c.1) | A tide whose heat could not reach 1e-6 W/m2 even with Im k2 at its most (3/2) is not worked through the history, and reads 0 | Cost: the response block runs at every mantle sum; planets round their star and far moons make a vanishing share of their heat | None needed while the cut stays far below radiogenic heat (about 0.02 W/m2 or more) | Cost cut (HF4c.1) |
