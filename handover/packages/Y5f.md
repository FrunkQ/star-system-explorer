# Y5f: a subtler long exposure, and a target on the pressed star

Owner thread "Build the shared starfield backdrop", 2 Dec 2026. From Alex's first look on his PC (star presses work):
"the background glow from the galaxy is a bit bright - hard to see stars - galaxies show as smudges ... boost stars and
drop the glow a bit (at least where brightest)", and "having a small target on the star to show it is selected would be cool".

## What changed

- The dome at a long exposure (`renderer/src/sky-dome.ts` `longDome`): each colour's level over the darkest tenth of
  the sky (`DOME_SKY_FLOOR`) is taken off first, as a sky photograph subtracts its background. The kernel's glow is
  flat (22.6 to 24.4 mag/arcsec² from plane to pole, the Y3 finding in `Y5d.md`), so with the level left in, the
  whole sky lifted grey-brown. Then the band's core goes to `DOME_LONG_WHITE` = 0.04 of white (was 0.1). As the eye
  sees nothing changes: the whole glow is drawn at its true faintness.
- The stars at Long (`stars-behind.ts` `LONG_STARS`): the 150th brightest fills its pixel (was the 40th), so the
  fainter stars stand out against the band; the brightest still clip at four times white.
- A target on the star or galaxy whose card is open (`System3D.svelte` `skyMark`), in the accent colour, following it
  as the camera turns. The card now opens by the star itself, not where the press fell.
- Fudge rows "The sky's dome behind True (Y5d)" and "The sky's stars behind True" say the new numbers.

## Checks

- `renderer/test/sky-dome.test.ts`: the long dome takes light off and never adds it, the darkest tenth is black,
  the band's core still shows, and its gain puts the core at `DOME_LONG_WHITE`.
- Browser (headless WebGL2, Sol, True, Long exposure): sky away from the band went from about 60/255 grey-brown to
  4 to 7; the band keeps about 20. Shots in project files `sse4/handover-screens/Y5f-screens/`
  (before, after, the target on a pressed star).
