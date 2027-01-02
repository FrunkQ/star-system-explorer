| Where | Instead of the physics | Why | Real physics to replace it | Status |
|---|---|---|---|---|
| `renderer/src/gpu-sea-sky.ts` `SEA_SKY`, `starsInSeaSky` | The stars, the glow of the galaxy and auroras are mirrored from a small picture of the sky, 256 by 64, read six times over the spread of the waves. A star there is about a degree wide | The real mirror would need a look at every star for every ripple | Each bright star mirrored by the glint law, as moons and planets are | stand-in; the light in it is the sky's own, none added |
