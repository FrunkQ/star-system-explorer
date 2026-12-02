# Y5e: press a star or a galaxy in the sky behind True

Sky backdrop design (`design/SSE4-sky-backdrop-design.md`) section 4; the GM half of Y7. Builder "Build the shared
starfield backdrop", 2 Dec 2026.

## What was built
- **The press** (`System3D.svelte` `skyAt`): a press that lands on no body, in True and visible light, picks the
  brightest star drawn within 8 px of it (the one a person sees there), else a galaxy whose half-light disc (or 10 px
  round it) holds it. Directions are turned into the system's frame as the stars' are (`galaxiesBehind`).
- **The card** (`system-chart/src/SkyCard.svelte`), from the kept sky's own columns: how far, so how long ago it is
  seen as it was, temperature and light, double or not, magnitude and B − V; for a galaxy its shape, distance, how long
  its light took and its half-light size. Figures through the units engine and the sheet's constants.
- **Catalogue** (GM): `session.promoteStar`, kernel `promote_star`, so the star keeps its numbers whatever the fill
  rules do later; the kept sky marks it at once.
- **Go there** (GM): the star grows into a system (kernel `adopt` with `from_star`, as the home cell's "Grow a system
  here"), the shell lists it (`ctx.adopted`) and opens it (new `ctx.showSystem`).
- The kept galaxies carry `distance_mpc`, `lookback_myr` and `morphology` for the card.

## Seen in the browser (headless Chromium, Sol in True)
The card opens on a press and Catalogue writes the record ("star_promoted"); shot
`sse4/handover-screens/Y5d-screens/y5e-star-card.png`. The headless check used a widened press to be sure of landing
on a star; the 8 px press on a real star wants a thirty-second look on a real screen.

## Not done
- Go there for a galaxy (no place to go yet), and a player's half of Y7.
- A card for a star from the Window's own sky panel still uses its older words (it has its own press).
