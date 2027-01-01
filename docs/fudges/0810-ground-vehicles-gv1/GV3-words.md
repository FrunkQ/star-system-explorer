| # | Where | Instead of the physics | Why | Real physics to replace it | Status |
|---|---|---|---|---|---|
| GV3-words | Where a base keeps a craft that flies (GV3), `packages/renderer/src/base-vehicles.ts` `fleetFor` | Blades over 0.3 bar, wings over 1.2 bar, wide light blades from 5 to 50 mbar under less than 4.5 m/s², small rockets under less than 4.5 m/s² | A base is laid out before any craft's sums are run; each limit is where that kind's own sums say it flies with something to spare | Run each craft's own flying sums for the place when the base is laid out | Authored |
