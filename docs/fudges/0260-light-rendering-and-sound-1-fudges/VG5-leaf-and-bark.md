| Where | Instead of the physics | Why | Real physics to replace it | Status |
|---|---|---|---|---|
| VG5-leaf-and-bark. `LEAF_OVER_STAND`, `LEAF_THROUGH`, `BARK` in `packages/renderer/src/gpu-plants.ts` | A leaf near the eye is 1.5 times its stand's reflectance and passes 0.6 of that through its back; all wood is one brown | The stand's colour already holds the shade of the leaves in it, which near the eye is drawn; wood has no chemistry yet | A leaf's own reflectance and transmittance from the pigment table; bark from the plant's own tissue | starting set, 25 Dec 2026 |
