| Where | Instead of the physics | Why | Real physics to replace it | Status |
|---|---|---|---|---|
| renderer `gpu-far-land.ts` (NG1, "Shadows of far land") | Whether distant land hides the sun is a march of 6 to 12 steps over three nested squares of 128 by 128 heights (6, 30 and 120 km half width), worked per vertex; land nearer than two samples of the table casts nothing in it | one small table gives the same far shadow on the baked, middle and far ground | horizon maps per level, worked again as the sun moves | Picture choice |
