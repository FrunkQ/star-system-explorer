# UR3b: a galaxy as people expect to see one (one render engine design 28, track UR)

Alex, 22 Dec 2026, with Hubble's NGC 4414 and M51 as the target: "was hoping for more like these: if right wavelengths
enabled (they should be by default) as this is what people expect to see". Parts one and two of that; the third, clouds
that split and pass the camera, is in UR3c.md, the same pull request.

## Detail

- **Threads in the dust** (`galaxy-strands.ts`; `DustGrain` in `gpu-light-cloud.ts`). One 512 by 512 tile, a byte a dot,
  made once and shared by every dark cloud, multiplies their depth in the drawing. It is laid along the arms and again
  five times finer, so more shows on the way in. Its mean is 1: dust moves and is never made. The drawer knows nothing
  of galaxies: the tile and how it is laid are the caller's.
- **Clusters and knots** (`galaxy-light.ts` `scatter`). Part of each ring's young light is in small blue clusters, and
  most of its hydrogen glow in small pink knots next to the dust lane, few bright and many faint. Each ring's light
  stays the kernel's.
- Memory: the tile is 0.25 MiB (0.33 with its smaller copies). About 30,000 emitters and 15,000 dark clouds, 56 bytes
  and 52 bytes each: 2.4 MiB for a galaxy.

## Telescope colours

- A lens, "Telescope" (`view-lenses.json`): Hubble's broad blue, green and near-infrared filters, and hydrogen's line
  through its own. A view says it opens on it (`ViewControlsSpec.lens`), and it is offered only there: the galaxy.
- The eye is one press away (Visible again, or See as the eye), is kept for that level, and changes no other level.
- **Each level remembers its own lens** (Alex, 22 Dec 2026: "each level may have a different lens default - will be good
  if they are remembered by level"). `levelLens` in `view-controls.ts`: the lens last chosen at that level, on any desk,
  else its default (`ViewControlsSpec.lens`, or the eye). Until now one lens followed the viewer everywhere. A blend put
  on the view in the Workshop, which has no level, is taken by the next level opened.
- The meter, the shutter and the words about brightness still read the eye's light.
- Left for UR4: Galaxies nearby, where the other galaxies are type pictures in the eye's colours.

## Checks

`galaxy-light.test.ts`: light and dust sums unchanged; the tile's mean, its edges and the back of the disc without a
seam; knots hold their share, near the arms, few bright; telescope colours leave the light and the places alone.
`view-lens.test.ts`: the galaxy opens on Telescope, the eye is one press, kept, and never leaks to another level.

## Noticed, not touched

- The kernel's bulge light is as blue as 5,600 K; a real old bulge is nearer 4,900 K. Under a telescope's colours that
  shows as a white middle where Hubble's are cream.
- Camera and the narrowband palettes at the galaxy still draw the eye's colours under their own names (from before).
