| # | Where | Instead of the physics | Why | Real physics to replace it | Status |
|---|---|---|---|---|---|
| ORBIT-stretched | ui-contract orbits.ts `STRETCHED_E` 0.25; system-3d bodies.ts `stretchedPath`; SystemChart.svelte | An orbit this stretched or more is drawn as the ellipse it is, tilted as it lies; rounder ones stay circles at their size, flat | The system views give each distance one ring, and every planet's orbit is near enough round | Every orbit as its own ellipse, once the chart is the 3D view locked from above | Drawing choice |
