# Y5j: press a star (and the system's worlds) from the ground

Sky backdrop design (`design/SSE4-sky-backdrop-design.md`) section 4, carried to Land. Thread "Make sky stars clickable
from the ground", 11 Dec 2026. Landed 1 Jan 2027 inside EC3 (`EC3.md`), which places and draws the worlds its own way:
`bodiesOverSite` and `siteTurn` below became `ground-worlds.ts`, the worlds' names follow the HUD's Names, and the browser
test is `tests/ui/sky-from-ground.e2e.mjs` (True, so on the PC).

## Why
Alex, 11 Dec, on the ground in True at dusk: "are all those stars clickable. i dont seem to be able to"; give "the info
known... name, colour, distance, unchartred... as that can be replicated deterministically. we dont save anything until
they scan it". Then: "we do see the other system objects (close enough to be seen) from the ground too?" and
"planets/moons. option to label on hud".

Cause: Y5e built the press into the system's True only. Land draws the same stars from the same sky store, but never
had a press handler, so a press there did nothing. A gap, not a regression.

## What was built
- **One press rule** (`renderer/src/sky-press.ts` `pressSky`, `lookProjection`): the brightest drawn light within 8 px
  (`SKY_PRESS_REACH_PX`), the card at the light. The system's True (`System3D.svelte` `skyAt`) and Land both use it.
- **Land's press** (`Surface.svelte` `skyDown`/`skyUp`): in True on the ground, a press that did not drag; a light
  behind the near ground (a march over the near patch, with the world's curve) is not taken. The target ring and the
  card follow the star as the head turns.
- **One card** (`system-chart/src/SkyCard.svelte`), for both views: name, a colour word and letter (Morgan-Keenan edges,
  ui-contract `starColourWord`) with a swatch of the colour drawn, distance and light time, temperature, light,
  magnitude, and "Uncharted: nothing about it is kept" or "Catalogued". It reads the kept sky already drawn: a press keeps
  nothing. Catalogue and Go there stay on the GM's seat as before. Scanning (Play sensors) is not built: the held
  crew-roles design owns it, and it would keep through the one collapse engine's keep op.
- **The system's worlds in Land's sky** (`renderer/src/night-sky.ts` `bodiesOverSite`, sharing `siteTurn` with the
  stars): every body but the one stood on and the home star, placed by distance and phase in its parent's plane down
  from the star (the `restOfSystem` rule), lit as a Lambert sphere (fudge row `SKY-bodies-from-the-ground`), drawn as
  points with the stars, kept only when at least as bright as the faintest star drawn. A press on one opens its card
  (distance, size across, share lit, Select).
- **HUD ticks on the ground** (`surface/src/controls.ts` `hudElements`): "Readouts" (what the ground HUD showed) and
  "Worlds in the sky" (a name beside each world seen), on the one HUD pick-list beside the HUD switch.

- **Overflow fix in Land's star draw** (`gpu-surface.ts` `STAR_POINT_MAX`): a point as bright as the Moon under a
  night-opened eye passed half float's range in the finish and drew black; it is held just under it, so it saturates
  to white.

## Checks
`packages/renderer/test/sky-press.test.ts`: the press takes the brightest in reach and opens at the light; the full Moon
from the equator at midnight is overhead, fully lit, within a factor of three of the real one's light and 0.52° across;
a new moon sits on the sun's direction from the same turn; colour words.
`tests/ui/sky-press-ground.e2e.mjs` (in CI): the sample Sol's Earth at night in True, a grid of presses opens a star's
card ("An orange K star, a double, 687 ly away ... Uncharted"), the state hash does not move, the target sits on the
star; the "Worlds in the sky" tick names the Moon, and unticking takes the name away. Seen headless; shots in project
files `sse4/handover-screens/Y5j-screens/`. A real-GPU look on the PC is still owed.

## Not done
- A lit disc for a world wider than a few pixels (Jupiter from its moons is a point); each world's own colour (system-3d's
  mean colour from its picture); moonlight on the ground (`starsOnGround` counts stars only); the kernel's place by date.
- Galaxies and nebulae are not pressable on the ground (Land draws no dome yet).
- The Window's sky panel keeps its own older picked line.
