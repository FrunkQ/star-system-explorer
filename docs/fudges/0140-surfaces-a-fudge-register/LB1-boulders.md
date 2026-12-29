| Where | Instead of the physics | Why (as the code or log says) | Real physics to replace it | Status |
|---|---|---|---|---|
| LB1-boulders. `stoneRoom` in `packages/renderer/src/lander-rest.ts` | A lander sets down only where no rock stands higher than the room under its engines | A real one looks with its own sensors, and may miss some | Hazard sensing by the ship's own instruments | deliberate |
