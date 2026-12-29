| # | Where | Instead of the physics | Why | Real physics to replace it | Status |
|---|---|---|---|---|---|
| GU3-swing-cap | `ground.json` `swing_max_share`; `ground.rs` `band` | Where there is air, the ground's daily skin swing never passes 0.6 of the mean temperature | The linear balance overshoots on cold ground and in the thinnest air (Triton gave thousands of kelvin) | The ground's own day solved as a heat diffusion with radiation at the top and the air's share taken out. Done with no air (28 Dec 2026, `sse.climate.airless_day`), which needs no cap | Open |
