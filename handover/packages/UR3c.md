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

192 bytes a live volume (96 in memory, 96 on the card). At most 1,200 glowing and 1,200 dark, with the splits kept: 2.6
MiB at most over a zoom from 20 kpc to 20 pc across in three galaxies, whatever is flown through. The noise block is a
quarter of a mebibyte on each side, in that sum.

## Speed

Choosing the volumes took about 5 ms a frame (95 in 100 under 9 ms) in the cloud container's processor.

## Not built, or not right yet

- The bright rim toward hot stars and shadows inside a cloud (28.8).
- The old stars between the clouds stay a smooth haze close in: UR5 brings the stars themselves.
- Nebula colours are pinks, violets and oranges round the kernel's hydrogen colour. Oxygen's green needs its line from
  the kernel.

## Checks

`soft-volumes.test.ts`: sums, middle and shape kept; same key, same children; the whole amount on the picture all the way
in; the budget held, its wait smooth and the same however a place was reached; nothing in the frame left out.
`near-volumes.test.ts`: inside a cloud its fog takes over without a jump; memory bounded; the noise's mean is 1; the
galaxy's kinds are its gas, clusters and dust; the meter inside the disc.
