| Where | Instead of the physics | Why | Real physics to replace it | Status |
|---|---|---|---|---|
| renderer `gpu-far-land.ts` (NG1, "Shadows of far land") | Whether distant land hides the sun is one sweep toward the sun over three nested squares of 256 by 256 heights (6, 30 and 120 km half width), worked again when the sun has moved by a tenth of its width; land nearer than two samples of the table casts nothing in it | one small table gives the same far shadow on the baked, middle and far ground | the same sweep over every level's own heights | Picture choice |
