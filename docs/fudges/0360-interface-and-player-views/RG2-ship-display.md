| Where | Instead of the physics | Why | Real physics to replace it | Status |
|---|---|---|---|---|
| The ship's display on the way up (RG2), `views/ship-display/src/climb.ts` (`climbOf`, `climbFrame`) | A stage's fuel left is its load less what the whole rocket has lost since that stage lit; the screen marks it EST | The kernel's climb gives the whole rocket's mass at each moment, not each stage's tank | The kernel's own fuel in each stage at each moment of the climb | stand-in |
