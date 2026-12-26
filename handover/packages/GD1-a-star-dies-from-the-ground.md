# GD1: a star's life seen from the ground (26 Dec 2026)

Asked by: Alex, 26 Dec 13:58 to 14:03 UTC (the intro video's ending): "can we see teh oceans burn off leaving a hole? and
see the star grow from the surface near water?", "vegetation dies, then oceans dissappear then atmopshere", "far more
impactful from the ground". Built for any world and any look ahead; Ixora under Varrow is what it is filmed on.

**Now.** The ground view follows the date a look ahead shows.
- `ui-contract/src/world-then.ts` `worldAtDate`: the star's size, heat and light, how far off it is, the light that falls
  here over today's, and the shares of sea and air left, all read off the look ahead's own scene (`star_then`, `worlds_then`).
  Nothing is stored. The shares are inputs, so a kept history of either can feed them with nothing changed in the drawing.
- Kernel: `read_living_cover` takes `starlight` and `sea_left` and answers what grows and how warm the ground is then.
- The star's disc is right at any size, darker at its limb, with its own live face; its light keeps to its size.
  Ground past red heat glows (`hot-glow.ts`).
- With the sea gone the ground drawn is the kernel's own sea floor, plants and rivers' water gone, and no weather.
- The page says the date the seas went, that how fast is not worked out, and that the air is drawn as today's.
- "Stand on a shore" (`renderer/src/find-shore.ts`): green land beside water that gets deep, under a clear sky, facing the
  way the star rises or sets.
- For a film: `[data-then]`, `[data-land-whole=whole]` (drawn in full for that date) and
  `scripts/trailer/ground-ages.mjs` (one place, one picture for each step of the look ahead).

**Faults found on the way, fixed for every world.**
- Rain was drawn all the way up a clear sky where the day's forecast held a trace of it, and hid the sun.
- The sea climbed onto the land in its last cell, so its edge was a straight line; it now runs level to the ground that rises through it.
- The far ground ended at 120 km, so from over a deep basin its bed stopped short of the horizon; it now goes as far as the
  lowest ground can be seen (the black band there was PR 1360's: the air's own end).

**Not in it (GD2, when the collapse engine's books are merged).** The sea falling and the air going year by year, on
the world's own accounts; steam; the brief fire when the plants dry out (Alex: "that would likely take a frame").

**Honest limits.** Plants have no upper heat limit, so they go only when the sea does (row GD1-plants-heat). Late in a white
dwarf's life Ixora is far too cold for its air to stay a gas, and it is still drawn.

**Checks.** `world-then.test.ts`, `find-shore.test.ts`, `ground-air.test.ts`, `ground-weather.test.ts`, the kernel's
`a_brighter_star_and_a_lost_sea` and three cases in the living area's golden; `tests/ui/ground-ages.e2e.mjs`, its True part on the
PC's list. Looked at in the cloud's software True only: trees are not drawn there, so the PC's look is owed.
Pictures: project files `sse4/handover-screens/GD1-screens/`.
