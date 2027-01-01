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
- **Contours.** The Chart's ground draws its height lines in ink and every fifth in brown, at every distance: where the
  finest lines fade out, the next set takes the ink.

## Tests

`view(page, "View style", "Chart" | "3D")` in `tests/ui/nav.mjs` presses the one button until that face shows.

## Next

The world's map and the ground's map become Chart 2D, the globe carries the map's overlays, one Chart camera grown from
`pageHand()` in `renderer/src/stage/level-picture.ts`, and belts, rings and asteroid shapes kept when a chart turns.
