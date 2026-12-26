| Where | Instead of the physics | Why | Real physics to replace it | Status |
|---|---|---|---|---|
| renderer `ground-sky.ts` `skyLean` (NG1, "Sky light on a slope") | Sky light on a tilted ground is the level ground's, times the share of sky it faces, times one term for how far the sky leans toward the sun, worked at the eye's height; exact for gentle slopes, near for walls | the whole integral per pixel costs hundreds of reads | second-order terms (spherical harmonics) of the same sky tables | Approximation |
