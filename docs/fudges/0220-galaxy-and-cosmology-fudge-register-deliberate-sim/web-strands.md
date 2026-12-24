| Where | Instead of the physics | Why (as code/log says) | Real physics to replace it | Status |
|---|---|---|---|---|
| sse-cosmos `strands.rs`, block `sse.web.held_growth` (V9w6) | Each size of structure carries matter by its own growth and stops dead once its spread reaches 1; nothing pulls a strand thinner afterwards | An N-body run of a cube takes hours; this takes a tenth of a second, from the same seed | A particle-mesh step, or second-order steps with a collapse limit (ALPT, Kitaura and Heß 2013) | stand-in (23 Dec 2026) |
