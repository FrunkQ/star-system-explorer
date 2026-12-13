| # | Where | Instead of the physics | Why | Real physics to replace it | Status |
|---|---|---|---|---|---|
| L7-datum | `scripts/build-real-ground.py` offset; `ground.json` `made_from` | Mercury's map (against a 2439.4 km sphere) is lowered 300 m and Venus's (6051.0 km) 800 m so heights read against the radius the base-sol pack uses (2439.7 and 6051.8 km) | The pack's radius and the map's reference sphere differ; one constant offset keeps sea-level-like readings consistent | Read every world's reference radius from one place (the pack's sheet) and pack heights against it directly | Open |
