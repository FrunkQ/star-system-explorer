| Where | Instead of the physics | Why | Real physics to replace it | Status |
|---|---|---|---|---|
| `sse_climate::water::snow_year`, `snow_on_ground` (PQ15) | Lying snow is carried season by season in Rust beside W9's water supply, not in an equation block | It is a loop over the seasons, carried round the year twice, which one formula cannot hold; it uses W9's own settings (rain-snow threshold, temperature scatter, degree-day melt) | W9 as blocks with a season-loop block form | Open (PQ15) |
