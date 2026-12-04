# Y5g: black space with stars behind the Body screen, side globe and postcards

Owner thread "Build the shared starfield backdrop", 2 Dec 2026. Alex: "1 yes" to black space with the sky's stars
instead of cream paper behind the Body screen's globe, the side globe and postcards (the rest of Y5c).

## What changed

- `renderer/src/space-behind.ts` `paintSpaceBehind`: opaque black and the sky store's stars, lit as True's
  (`starsBehind`, `longGain`, `LONG_CLIP`), seen from the globe's camera looking past the world, turned by the globe's
  own `viewRotation`, so the sky turns with the world. Field 40° across (the globe is orthographic).
- `views/body/src/SpaceBehind.svelte`: the canvas behind a globe; reads the sky only once the globe has drawn, peeks
  a kept place at once.
- Body screen: in True the globe sits in a square of space; the Body view now offers Long exposure (`BODY_CONTROLS`
  `long: true`), which is the default as elsewhere. At Eye the stars fade, as beside a sunlit world they really do.
- Side globe (`BodyPicture.svelte`, the body card): always true colour, so always in space at a long exposure.
- Postcards (`shell/src/postcards/still.ts`): a true-colour globe front is laid over the same space.
- Fudge row "Space behind a globe": the world's pole taken as the system frame's (tilt and spin not yet read into the
  globe's view), field 40°, the dome (band and galaxies) not yet drawn there.

## Checks

- `renderer/test/space-behind.test.ts`: no sky is plain opaque black; the star straight behind lands in the middle and
  one in front is not drawn; a turn about the pole moves a star sideways; Eye is far fainter than Long.
- Browser (headless WebGL2, Sol, Earth, Body screen in True): both the Body globe and the side globe sit in space
  with stars. Shot in project files `sse4/handover-screens/Y5g-screens/`. The postcard front was not checked in the
  browser (the same painter, laid under the still).
