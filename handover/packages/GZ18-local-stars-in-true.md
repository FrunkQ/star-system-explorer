# GZ18: Local stars as a full-screen True picture

Alex, 30 Dec 2026 16:32 UTC, with a picture of the level: "I thought we were making eevry level teh same - large screen with real looking stars - we missing a merge?" And 17:06 UTC: "it should look and act like the grand zoom" (read by the coordinator and the zoom's thread as this level).

No merge was missing. Every level opened in True, but this one's True was still the old line map with dots, in a column of a page. GZ7 left it as "a standing Local stars screen in True".

## Built

- **The picture** (`renderer/src/local-stars.ts`, `views/galaxy-chart/src/LocalSky.svelte`): the kernel's stars within the chosen distance and the campaign's systems, each at its own place with its own light and colour, drawn by the Grand Zoom's code (`wayClouds`, `wayStars`) before the sky seen from the middle. A campaign system is lit by its own record's stars (`CampaignSystem.lights`).
- **The page**: the picture fills the stage and the lists and settings are a card over it, as at the other levels. Grids, hexes, compass, routes, placing, moving, linking and growing a system are the same ones, laid over the picture by the same camera. True opens with names only.
- **Names**: the galaxy's own stars stay unnamed until rested on or pressed; campaign systems are named.
- **The flight**: wheel or pinch carries the eye toward the star under the hand, which keeps its place while the rest pass at their own distances. Going back leads home. One notch is eased (`GLIDE_MS`). At the nearest (0.05 pc) a further push after a pause opens the campaign system aimed at; at the farthest out it opens the galaxy.
- **Exposure**: Long lifts the near stars (fudge row GZ18); "See as the eye" shows what an eye would.

## Rules worth knowing

- The shared orbit camera goes round a point on the map's plane. `flown` in `LocalMap` is where the flight has carried that point, height included; everything that reads the camera adds it.
- A grid is two paths, not thousands of lines; a test counts them by `data-grid-lines` and `data-grid-thick`.
- Esc while placing or linking is taken before the level's own Esc, which goes up a level.

## Left

- The joins are a change of screen, not one continuous drawn picture as the Grand Zoom's film is: to the galaxy and to a system. Alex, 30 Dec 2026: later, after the films and launch pieces; it is held in `status/render-engine.md` (UR4 to UR7).
- System is the last level outside the shared frame; it is the next package.
- With the card open as a sheet on a phone, headless Chromium photographs the picture behind as blank. The Galaxy level does the same. Not looked at on a real phone.
- Not yet looked at on the PC's graphics card; all pictures here are from the software one.
