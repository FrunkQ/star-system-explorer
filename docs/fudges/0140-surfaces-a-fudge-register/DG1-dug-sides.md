| Where | Instead of the physics | Why (as the code or log says) | Real physics to replace it | Status |
|---|---|---|---|---|
| DG1-dug-sides: `toolShape` in `packages/ui-contract/src/groundworks.ts` | The sides of dug and filled ground stand at about 40 degrees at their steepest on every world and in every material, and never slump | A tool needs a side that looks right anywhere; coarse rubble stands at 35 to 40 degrees | The ground's own angle of repose and strength (the caves' rims already use `looseReposeTan`), with rock standing steeper and slumps over time | Open |
