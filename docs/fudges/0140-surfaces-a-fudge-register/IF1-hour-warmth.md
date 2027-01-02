| Where | Instead of the physics | Why (as the code or log says) | Real physics to replace it | Status |
|---|---|---|---|---|
| IF1-hour-warmth: `packs/base-physics/formulas/icy.json` `hour_warmth` | The ground's warmth at each hour is the answer to one daily wave, not a step by step sum | The map asks for it at every latitude, season and hour many times over; a full sum would take minutes | The airless ground's own heat sum, kept per latitude | Open |
