| # | Where | Instead of the physics | Why | Real physics to replace it | Status |
|---|---|---|---|---|---|
| DV1-climb-loads | `LIGHTER` in `crates/sse-nav/src/dive.rs` | A climb out of deep air is flown full, and again at loads that leave its engines pushing 1.5 and 1.2 times its weight; the best of them is taken | Each climb is a full search of its own and takes seconds, so the best load is looked for in three tries | A search over the load, as the fuel load graph does for a landing | the answer is a little on the safe side: a better load may leave a few hundred kilograms more |
