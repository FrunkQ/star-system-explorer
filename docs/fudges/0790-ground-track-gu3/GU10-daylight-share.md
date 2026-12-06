| # | Where | Instead of the physics | Why | Real physics to replace it | Status |
|---|---|---|---|---|---|
| GU10-daylight-share | `packages/renderer/src/ground-solids.ts` | Inside a passage the rock is drawn at a share of daylight that falls off as e^(-d/w) with distance d along the passage from the nearest opening (w its width), never below 2% | Interiors are plain on purpose (topology now, features later); real light inside needs bounces off the walls | Light carried in from each opening by a few bounces (or a light probe per passage), with lamps | Open |
