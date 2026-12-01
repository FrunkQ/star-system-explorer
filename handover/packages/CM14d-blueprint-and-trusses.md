# CM14d: a blueprint in the light theme, and trusses weighed by Alex's rule

Alex, 29 Nov 01:33 to 01:37: "We seeing this in the normal theme too (non dark)"; "In the regular theme ... the blueprint in the background should look like one. Some drawing clutter and white lines"; trusses "can carry stress between parts and be as light as possible. Can be estimated"; "It will be a volume of triangles. A percentage of the total volume in the strongest alloy available at that time ... high tech will have new alloys but nothing magical".

## The blueprint

- **The builder follows the theme.** Chart room (and the light player themes) give it light panels in the theme's own colours; Night chart and the dark Deck theme keep the dark bench (`DARK_BENCH` in `packages/skins/chart-room/src/themes.ts`); the one-colour Paper and Phosphor themes keep their own.
- **New tokens** `bench-stage`, `bench-stage-line`, `bench-stage-ink`: the 3D stage's ground and its blueprint's lines and lettering. Light: blueprint blue (#1D4F8C) with white lines. Dark: the old glowing blue on near black. The builder reads them from the theme and redraws when the theme changes.
- **Drawing clutter**, all from the build's own sizes (`builder-scene.ts` `buildRoom`): dimension lines with arrowheads and figures (overall length and height on the side drawing, width on the top), dash-dot centre lines, a dashed construction circle round each part's section on the front drawing, a ruler along the sheet's foot, a title block (the ship's name, parts and length, "SCALE NTS", a drawing number from the name, "UNITS METRES", "SHEET 1 OF 1") and notes on the floor.

## Trusses

- A truss (the truss and boom parts) weighs a share of its cylinder in the strongest structural alloy flown by the "Parts from" year: the alloy with the lowest density over yield strength. The share is one hundredth for the reference alloy and scales as the reference alloy's yield over the chosen one's, since a stronger alloy carries the same load in thinner members. So 2219-T87 until 1998, then aluminium-lithium 2195-T8 (first flown on the Shuttle's super lightweight tank, STS-91). A 10 m truss 1 m across weighs 223 kg in 1990 and 165 kg in 2026. Future eras use the best flown alloy until a pack adds a newer one ("nothing magical").
- Data: the share and the alloy list are in the parts pack (`palette.structure`); the alloys' density and strength are data sheet rows (`al-2219-t87`, new `al-2195-t8`). The selected truss says which alloy and why.
- Register: F-CM14d-truss-fill (estimated by Alex's rule; cross-check the SRTM mast; the loop is a lattice sized to its load).
- Landing legs are not lattices and keep "needs part masses".

## Checks

- `ship-walls.test.ts` fourth test: a truss in 1990 and in 2026, absolute masses, the alloy named, and still needing a mass when the sheet gives no alloy. Seen red with the truss rule ignored.
- `ship-builder.e2e.mjs`: in Chart room the builder's panels are light and its blueprint lines white; in Night chart the bench is dark. Pictures `example-desk.png` (light) and `example-night-desk.png` in project files `sse4/handover-screens/CM14d-screens/`.
- Theme tests pass (every token set, text contrast on the new stage ink).
