| Where | Instead of the physics | Why | Real physics to replace it | Status |
|---|---|---|---|---|
| MY2-hull-light | `packages/renderer/src/gpu-hull.ts` | Light thrown up by sunlit hull into shade is a chosen share of it, not traced; lamps go out where the sun is; far lights are gathered into a few bright points with the same mean | A bounce for every pixel costs more than the rest of the hull; single windows are far under a pixel | One bounce worked out per district from its blocks | Open |
