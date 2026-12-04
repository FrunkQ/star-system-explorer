| Where | Instead of the physics | Why (as the code or log says) | Real physics to replace it | Status |
|---|---|---|---|---|
| crates/sse-time/src/generated.rs `companion_planets` (BX6) | A companion star's worlds are written at their formed orbits and are not aged with their star (ageing, tides and engulfment run round the primary only) | First package of BX6: forming them comes first | Age each star's worlds with that star's life line in the pair window (BX1's `age_node`) | gap, BX6b |
