# UR3c: soft volumes that split near the camera (one render engine design 28, track UR)

Alex, 22 Dec 2026: "do we see the volumetric clouds of gas passing the camera? It kinda looks like a low res zoom", "a
cloud LoD... that is fine at distance, but needs to be evolved as it approaches the camera", "mechanisms created here
will be reused at other levels", "the odd passing coloured nebulae".

## The mechanism (nothing in it knows what level it draws)

- `soft-volumes.ts`: the split rule. A volume is a Gaussian with a key, a place, a shape and an amount. Past a size on
  the picture it gives way, smoothly, to children drawn from its key, whose amounts, middle and shape together are its
  own. Only what the picture can show is split. At most `most` are drawn: past that every kind waits until it is
  `ease` times larger, so detail comes later everywhere and nothing is cut off. `least` is the quality knob.
- `near-volumes.ts`: turns glowing and dark kinds into one more light cloud each frame, in depth order along the view. A
  volume the eye is inside becomes fog.
- `volume-tile.ts`: one 64 by 64 by 64 block of noise, a byte a dot, shared by every volume at every level.
- `gpu-light-cloud.ts`: `gives` (roots make room for their children in the shader), `live` (buffers written again as the
  eye moves), `detail` and `phase` (the block, fixed in each volume's own space).

To use it at another level: hand `nearVolumes` its roots and a `SplitLook` a kind, give `gives` to the roots' own cloud,
and draw the cloud it returns after it.

## The galaxy's use of it

- `GALAXY_CLOUDS` in `galaxy-light.ts`: gas, nebulae (pink), dust lit by young clusters (blue), clusters that come apart
  into stars, and dust. The kernel's light and dust sums are unchanged.
- The meter counted a large emitter near the camera as if all its light came through the frame, and read 3 to 7 times
  too bright inside the disc. It now reads what near ones send along 35 lines of sight, within a fifth of the true mean brightness.

## Memory

216 bytes a live volume (144 in memory: as given and as packed to send; 72 on the card). At most 1,200 glowing and 1,200 dark, with the splits kept: 2.6
MiB at most over a zoom from 20 kpc to 20 pc across in three galaxies, whatever is flown through. The noise block is a
quarter of a mebibyte on each side, in that sum.

## Speed

Choosing the volumes took about 5 ms a frame (95 in 100 under 9 ms) in the cloud container's processor.

## After the first pictures on the PC (RTX 4070, UR3b without the clouds)

- Zooming in went nearly black: the meter fault above, mended here, and the Telescope lens's grey now rises as the disc
  fills the frame.
- Clusters and knots lay about like confetti: they now gather where the young light is brightest, so they follow the arms.
- 16.7 ms a frame (the display's limit) for the whole galaxy and at an eighth of the distance; one 150 ms hitch.

## Two red checks mended on the way

- `light.e2e.mjs` walks every lens at a system: Telescope is a galaxy's alone, and the walk now says it never comes up.
- `surface-map.e2e.mjs` pressed Map while the True ground was still sharpening. In software each frame takes 2 to 3 s and
  a press waits about nine, so a slow runner passed 30 s (red on another branch too, 22 Dec). The view now says when the
  ground is done (`data-ground-still`) and the test waits for it. The press's own limit is unchanged.

## Not built, or not right yet

- A galaxy's middle is a hard white ball: too bright for the picture, and the kernel's bulge light is too blue.
- Edge on, knots shine through the dust lane, and the body is a flat slab with little bulge.

- The bright rim toward hot stars and shadows inside a cloud (28.8).
- The old stars between the clouds stay a smooth haze close in: UR5 brings the stars themselves.
- Nebula colours are pinks, violets and oranges round the kernel's hydrogen colour. Oxygen's green needs its line from
  the kernel.

## Black on a real card, mended (22 Dec 2026)

The PC's RTX 4070 drew no galaxy at all at 0146797e: WebGPU allows 8 vertex buffers a pipeline and the giving-way clouds
bound 9 or 10, one an attribute. WebGL2 allows 16, so a machine without a card never saw it. Everything an emitter
carries now rides in one interleaved buffer (three in all), as the land's does since 11 Dec. `light-cloud-buffers.test.ts`
counts them, seen red without the mend. Chromium with `--enable-unsafe-webgpu --use-webgpu-adapter=swiftshader` gives the
same refusal in a container, so a pipeline can be checked there; its canvas could not be read back, so not a picture.

## Checks

`soft-volumes.test.ts`: sums, middle and shape kept; same key, same children; the whole amount on the picture all the way
in; the budget held, its wait smooth and the same however a place was reached; nothing in the frame left out.
`near-volumes.test.ts`: inside a cloud its fog takes over without a jump; memory bounded; the noise's mean is 1; the
galaxy's kinds are its gas, clusters and dust; the meter inside the disc.
