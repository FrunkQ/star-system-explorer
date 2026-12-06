| # | Where | Instead of the physics | Why | Real physics to replace it | Status |
|---|---|---|---|---|---|
| GU3-roughness-residual | `ground.json` `roughness.residual`, `dust_smooth`, `snow_smooth`, `slope_ref_deg` | Worn ground keeps 30% of its fresh roughness; dust hides 60%, snow 80%; roughness doubles at 30° | Small impacts, frost and wind keep roughening what creep smooths; no rate for that is held | A roughening rate per process (impacts, frost, wind) balanced against creep, so the residual falls out | Open |
