# HZ1: light through thick haze

26 Dec 2026. Titan's ground was fully black at midday in True (found by the base maker thread). The kernel's figures
were right; the renderer's sky tables lost the light.

## Cause

`air-luts.ts` built the many-times-scattered light as Hillaire (2020) does: gather the light scattered once, then
assume every further scattering finds the same light round it. All of it starts from the star's direct beam. Under a
haze of depth 9.6 no beam is left near the ground, so nothing was handed down. A haze that absorbs little really passes
a good part of the light on. Mars's dust storms and Venus had the same fault.

## Fix

- `deepLight`: the two-stream sum for light flowing between the layers, from the world's own gas, haze depth, haze
  colour and grain asymmetry. `deepShare` weighs it against the old series by the air's own depth. No world is named.
- Two new tables beside the old: `beam` (the star's beam with what the haze only nudges forward, which is what
  scatters) and `stream` (which way the diffuse light flows). The star's own disc still reads `transmittance`.
- The ground's march counts each step exactly (`stepShare`), as the air's shell already did.
- The air's shell reads the same tables, so a thick air seen from space changes too.
- `dayCard`: the eye opens for a dim day. The grey card it is set against was read in the world's own light, so Titan
  stayed near black on screen with its light mended.
- Gas absorption is kept by wavelength (`absorb_bands`), not as one mean a colour: red light passes between methane's
  bands. With the mean, Titan's mended light came down green.
- `gasInFront`: gas under decks that close over the whole world is not drawn in front of them from space, and the gas
  above them thins as dry stirred air does (`dryAirAbove`, heat capacities from the data sheet). With the light mended,
  92 bars in front of Venus's clouds turned her pale blue.

## Checked

Sky light on level ground, sun overhead, share of the sunlight, against a photon count written for the test:

| Air | Photons | Before | Now |
|---|---|---|---|
| Earth, green | 0.112 | 0.115 | 0.115 |
| Mars between storms (0.5) | 0.323 | 0.309 | 0.309 |
| Mars dust storm (3) | 0.526 | 0.183 | 0.428 |
| Great dust storm (8) | 0.198 | 0.003 | 0.213 |
| Titan (9.6) | 0.196 | 0.0007 | 0.208 |
| Venus (30) | 0.154 | 0.0000 | 0.154 |

From space, light sent back by Venus's haze: before 0.53 of the photon count, now 0.94.
Earth: the sky on the ground moves by under half a per cent; the sky within a few degrees of a setting sun by up to 3%
(the exact step). Mars at sunset: the glow right by the sun is up to 1.8 times brighter, its colour unchanged.
With `deepShare` set to 0 the tests go red.
Pictures before and after (headless, WebGL2): Titan's ground from black to a lit brown plain under an orange sky; Titan
from orbit from greenish to orange-brown; Venus still a neutral cream, with the faint cloud pattern the gas used to
hide; Earth the same from orbit and on the ground. No great dust storm fell on Mars on the days sampled (deepest haze
0.5), so the storm is checked by the sums alone. Not yet seen on the PC. Fudge rows `HZ1-*`.

## Left

- Light bounced off the ground back into the haze: done for the sky over a place in OB6, not yet for the shell seen from space.
- On the ground, Venus's cloud decks are drawn apart from the haze; this mends the haze only.
- The faint mottling on Venus's closed deck is the general cloud pattern's; her real clouds are blander in plain light.
