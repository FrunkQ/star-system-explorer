# Status: Climate zones and extremes

Owner thread: "Show climate zones and extremes" (opened 15 Dec 2026 by the coordinator; Alex chose "Both, as one small package" on 15 Dec, then asked for one planet map with overlays "that can be combined", the ocean currents among them). Covers: CZ, the climate zones of a world's land as one compact map, the climate's extremes as places of the feature register, and the planet map that lays them, the ocean currents (track OC) and the points of interest over each other.

Only the owner thread edits this file. One row per package: update it in the same pull request as the package.

| Package | State | Where |
|---|---|---|
| CZ1 kernel: the wear stage keeps each land cell's climate area as a code on its cube grid (`sse-surface/src/climate_map.rs`, `Wear.climate_map`, which replaced the unread `Wear.areas`), and reads seven extremes off the same numbers (hottest, coldest, wettest, driest, windiest, widest yearly swing, steadiest weather; each only where the world's land differs at all, each with the reason its own numbers give). The survey carries them (`Survey.climate_map`; answer `climate.zones` = n, one code character a cell, areas with label, rule and share, extremes); the register lists each extreme as `climate@<role>`, kind `climate`, named for its role and renamed like any feature. Screens: the Body screen's Map row opens the planet map (`views/body/src/PlanetMap.svelte`, `ui-contract/src/planet-map.ts`) with Points of interest, Climate zones and Ocean currents switched on and off together (OC1's CurrentsMap folded into it); a tick box lays the zones on the globe (`renderer/src/globe-zones.ts`); the climate "Why?" lists the extremes and opens the map. The map on the ground paints from the same `worldMapPixels`. | in review (15 Dec 2026) | this file |
| CZ2 the same overlays on the map on the ground (Land's World view), and a zones layer in True | not started | |

Limits: the climate has no longitude yet, so zones follow latitude and height and all land at one latitude shares one wind (the windiest place stands for its whole latitude; its reason says so). Zone colours are presentation only (`ZONE_COLOURS`, after the usual Köppen map colours); an area a pack adds gets a steady hue from its id.
