# Y5q: nebulae in every starfield, and the starfield always there

Thread "Show nebulae in the starfield", 22 Dec 2026. Alex: "starfield shoudl always contain nebulae", and of the
starfield, "It would be good to always have it as a lazy load". On a card the same day he chose "Yes, lift the sky in
Auto".

## What was found

- Nebulae have been read and baked into the sky's dome since Y5n1 to Y5n3, but only some views drew the dome.
- **Land** drew stars only: no band, no galaxies, no nebulae. The **Window**, its sky panel and the **black hole** drew
  none either.
- The Body screen's space, the side globe and postcards stopped listening once the galaxies were in, so a place whose
  nebulae had not arrived by then never got them.
- Since the camera replaced "Long exposure" (9 Dec), every view drew the sky at the eye's exposure. Beside a sunlit
  world that is black, on the Body screen above all, whose space did not follow the camera either. The side globe
  still lifted its sky, so the two pictures of one world disagreed. The stars were loaded and drawn, and could not be seen.

## What changed

- `SkyLight` (view-controls.ts): one rule for how the sky behind is lit. Auto lifts it, and System True says so on its
  note; Human eye shows it as bright as it is, in the eye's colours; Manual the same in a camera's colours, so a long
  shutter brings it out for real. `domeFor` (sky-dome.ts) is the one place a view gets its dome and gain from. Aurorae
  keep their own exposure. Each globe in front is untouched.
- Land: `GpuDraw.skyDome`, the shared dome behind the air, turned by the stars' own rule (`siteSkyTurn`). Never lifted:
  the ground's exposure opens at night.
- Window and sky panel: `nebulaVeil`, the nebulae's light and their dust's dimming over the glow those views draw
  themselves. Visible only; there is no infrared reading of a nebula, so none is drawn there.
- Black hole: the dome is laid into both pictures of the sky, so the band and nebulae are bent with the stars. The
  textures are scaled to the half floats' range, since the band lies under their smallest step.
- Globes and postcards wait for the nebulae. A postcard's sky that cannot be read whole keeps what was read.
- Everything still loads behind clicks, in the store's order: stars, glow, galaxies, nebulae.
- The glow and the nebulae were each one kernel call of about 9 s in wasm in the cloud, and the ground now asks for
  both, so a walker's ground read could have waited behind one. `sky_glow` takes `part` (an eighth of the map's
  pixels), and `sky_from_here`'s `part` covers the nebulae too: a region goes with its stars' cell, a death from rates
  with its block. Tests hold the eight parts equal to the one read, to the bit. A read without `part` is unchanged.
- The glow repeated its costly half: the stars' states were worked again at every radius (`light_points`), though only
  the weights change. `light_grid` works them once, `light_weights` weighs them. The map is the same to the bit
  (sha256 of the g3 map at nside 16 before and after: 8473f42c...), in 3.7 s where it took 8.2 (wasm, Node, cloud).
- Longest single call, same machine: glow 0.46 s an eighth; nebulae 3.6 s for the first eighth (it grows the shared
  grids), then 1.1 to 1.8 s; galaxies about 4 s, still one call.
- Body's space blends the dome between grid corners (`domeSample`), where flat blocks made small nebulae squares.
- The aurora's shells wrote their alpha of 1 on a clear canvas, so a black ring hid the sky round a world with an
  aurora. They now add light and no cover.
- The card's globe (`TrueGlobe`) cut its own sky away: its far plane stood at 100 radii, the stars and dome at 8,000 to
  9,000. So no star had ever shown there. The far plane now stands past them.

## Second pass: what the PC's RTX 4070 showed (22 Dec, after PR 1276)

The first pass was looked at on software WebGL2 only. On the PC (WebGPU, two device pixels a point):

- **Looking up at night was pure white.** The ground's light meter (`adaptedExposureView`) knew the sun's sky and the
  lit ground but not the new dome, so a look at nothing else opened Auto about 3,000 times too far. It now counts the
  night sky along each look (`nightSkyAlong`: the dome as drawn, and the stars' mean), dimmed by the air. Nights are
  darker for it, and nebulae keep their colour.
- **Hard-edged blocks on the ground.** The dome's place was held by a blank 1 by 1 texture with a data texture's own
  unblended sampler. WebGL2 takes the new texture's sampler; WebGPU kept the first, so every texel was a square. Shown
  in a small three.js page on WebGPU in software: unblended blank, a hard step; blended blank, a ramp.
- **Nebulae as squares and dark blots.** Most are a degree or less across, one or two texels of a 512-wide dome. The
  dome is 1,024 wide; a region too small to shape is a soft round spot (its light and its dust's hidden light kept
  whole); a larger one has a ragged outline and threads (decoration, from its seed). A cloud's dust hid the whole band,
  even what lies in front of it: it now hides the share beyond its distance (`shareBeyond`, 1.8 mag/kpc).
- **Banding** in the sky behind a globe: rounded with a fixed dither now.
- **Postcard and dense-screen stars too faint:** each was one pixel whatever the picture's size; now a square that
  grows with it.
- The bake is faster though four times the size (Node, cloud: 575 ms to 290 ms): the shapes are worked once for the
  eye and the camera, and gas that gives no light is no longer walked (some reached over half the sky).

## Third pass: the second look on the PC

The ground's night sky was good. From space, two faults were left:

- **A square nebula at the globe's edge.** `paintSpaceBehind` sampled the dome on a grid of 200 blocks across the
  picture, so a wide view stepped over whole texels. The grid now goes by angle, 2.5 blocks to a texel. My test
  pictures had been too small to show it: check a painter at the size it is shown.
- **A dark blot.** `longDome` takes the sky's even level off, and took it off the nebulae too, so a cloud that hides the
  band and glows fainter than that level went black. The level now comes off the light behind only (`nebula_light`).
  Such a cloud is still darker than a bright band, as real ones are, but shows its own blue light.

## Known gaps

- The galaxies' read is still one call of about 4 s, so a ground read can wait that long behind it, once a place.
- A System postcard taken before the sky has loaded is kept without what had not arrived; the Body one waits.
- Players' own 3D system view draws no sky at all yet.
- Quiet dark clouds (Y5n4) are not started.

## Checked

Browser tests on software GL: window, surface, black-hole, body-pictures, globe, postcards, system3d, aurora. Looked at:
System True, Body in Auto and Human eye, the card's globe, the ground at night, the Window, a starved black hole. The
second pass: the ground level and looking up, the world, its card and a postcard, in software; the PC is looked at again once merged. Not
looked at on a phone.
