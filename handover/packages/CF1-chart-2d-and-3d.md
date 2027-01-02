# CF1: one Chart button, flat and turned, at every level

Alex, 1 Jan 2027: "Press the chart 2D, click it to chart 3D, and effectively you'll be able to start swiveling it in
another dimension", at every level, not the star system alone; a level without one of the two "we just cope with that
like we usually do by not allowing that option to be selected on the click-through".

## What it does

- **The button.** View style has three entries: Chart, Wireframe, True. Pressing Chart while it shows turns it (Chart
  3D); again lays it flat (Chart 2D). One rule for every level, `chartFaces(spec)` in
  `ui-contract/src/view-controls.ts`: a level with one face keeps it. The stored style value "3d" stays, and means
  the turned chart.
- **The same view everywhere, or by level** (More, "View"). Default: one view per desk, followed through every level.
  "By level": each level remembers its own, and keeps it while the setting is off. `viewByLevel` in
  `ui-contract/src/desk.ts`, command `view_by_level`. The lens and the HUD stay each level's own either way.
- **The World.** Chart 2D is the planet map and Chart 3D the globe, with the map's points of interest, climate zones,
  currents and storms on both by the same switches (`PlanetMap.svelte`, its `round` prop). Today's weather, when it is
  on, is drawn in place of the zones. True and Wireframe carry none of them; the "Climate zones on the globe" tick is
  gone, its work done by the switch. In space turns a flat chart; it no longer changes the style to True.
- **Contours.** The Chart's ground draws its height lines in ink and every fifth in brown, at every distance: where the
  finest lines fade out, the next set takes the ink.
- **The Ground.** Chart 2D is a contour map that fills the picture (`SurfaceMap.svelte`, its `page` prop; the lines are
  worked out in `renderer/src/contour-map.ts`): height lines in ink, every fifth in brown with its height on it, the
  shore, a cross and height on each top, light shading, and every place pinned as a plain polygon by kind, your own as a
  diamond. Chart 3D is the ground you stand on. Map turns the one into the other; in any other style Map still opens the
  same map in a box. The walk buttons move you on it. On the way down both faces are the 3D diagram.
- **Small bodies in their own shape** (issue 1564). On the flat system chart, the players' chart and Sizes, a body too
  small to be round is drawn as its outline from over its pole (`smallBodyOutline` in `renderer/src/small-body.ts`),
  the same lump its globe is. `Mark` takes it as `form`; the chart draws it at least 12 px long, Sizes at its true size.
- **Zones without a wait.** The globe's climate zones are laid on a few rows a frame (`zoneColoursSteps` in
  `renderer/src/globe-zones.ts`); the plain globe shows until they are ready. In one go they held an emulated phone for
  nine seconds. A photograph holds back the world's own slow reading while it is drawn (`renderer/src/stand-aside.ts`).

## Tests

`view(page, "View style", "Chart" | "3D")` in `tests/ui/nav.mjs` presses the one button until that face shows.
A test that picks its world on the flat system chart and then reads the globe or walks the ground calls `keepGlobe()` from
`tests/ui/chart-first.mjs`. "In space" (`in-space.e2e.mjs`) is a True test, so its changed lines run on the PC only.

## Next

Rocks and built things on the 3D ground as plain polygons, one Chart camera grown from
`pageHand()` in `renderer/src/stage/level-picture.ts`, and belts, rings and asteroid shapes kept when a chart turns.
