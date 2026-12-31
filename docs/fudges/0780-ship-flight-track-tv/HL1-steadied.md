| # | Where | Instead of the physics | Why | Real physics to replace it | Status |
|---|---|---|---|---|---|
| HL1-steadied | `STEADIED_S` (1.5 s) in `packages/renderer/src/held-picture.ts`; `hang_line` holds her mean place while the line tugs | Her pilot takes out any wander slower than a second and a half, and her engines never lag or saturate | There is no autopilot law for a ship held up on her engines | A steering law with the engines' own swing rate and thrust steps | stand-in |
