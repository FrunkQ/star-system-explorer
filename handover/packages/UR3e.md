# UR3e: a galaxy's core, its edge-on look, and its speed inside the clouds

Three faults UR3c and UR3d left open.

## The hard white middle

Our galaxy's bulge is about 100 times brighter at its middle than the disc (from the kernel's own light by area), so any
exposure that shows the disc burns the core. Astronomers print such a picture on a logarithmic stretch, and the
telescope lens now does (`finish.ts` `stretch`: asinh, Lupton et al. 2004, colour kept, contrast 1.35 about middle grey
so dust stays dark). It belongs to the telescope lens only: the eye's lens and every other level are unchanged. White is
now the screen's daylight rather than 5772 K, so old stars are cream and not grey. A disc in the middle distance is
exposed as one that fills the frame (from 2.5 scale lengths); it was two stops too dark there.

The kernel's old stars are still bluer than a real old bulge: its populations are blackbodies (known, Y4).

## The slab edge on

Every emitter had one height, so the disc's light fell off as one bell and its dust as another: two flat bands. A disc
falls off by e in each scale height, which is a sum of bells of many heights, so each emitter now draws its own
(`standing`). Light and dust are only moved. Dust clouds lie a little off the plane, so the lane is ragged, and clusters
no longer lie in one straight line.

## Speed

Drawing is filling pixels: inside the disc the clouds cover the picture about 560 times over. Each was drawn in both of
the two layers it lies between; it is now whole in one and handed over in the last quarter of the way (`HANDED`), about
1.25 times instead of 2. The quality governor never stepped in, because the view did not ask for the card's own time and
the work handed to it looks cheap: it now does, and `galaxy-true` gives up drawing size before anything else.

## The film (7910ca1b8, RTX 4070, 1920 by 1080), and what it showed

Median frame 18 ms on all three flights (the screen's own pace; it was 35.5 on two of them), 95th centile 18 to 36. Mean
brightness from 3 kpc in 79 to 132 of 255 (was 77 to 151). Mended since:

- **The governor was told a third of the card's time**, so it never stepped. three.js answers a timestamp read with the
  last frame alone, and `gpu.ts` divided that by all the frames since the last read. `cardTime` sums what the pool holds.
  Every True view that asks for timing is judged truly now, System included. `probe-gpu.ts` reads batches the same way;
  whether it is caught out too has not been checked.
- **Vertical streaks edge on.** Heights were drawn at random, so a few tall emitters side by side stood up as columns.
  They are now taken in turn round the ring, and a tall part of the old disc is no narrower than 0.6 of its height.
- **Combed dust.** Seven tiles of threads go round the disc, not five, and they bend more (0.17 of a tile, was 0.11), so
  dust round the centre reads as clouds, not brush strokes. Seen slantwise the threads are read coarser, which softens the
  far scratches; near ones are only a little softer. Some upright fur is left at 4 kpc: a cloud's height in the tile was
  tried at 0.7, 2 and 4 times, and less makes fur, more makes level streaks, so it stays at 2.
- **Brightness leaping in one step.** The meter put every far glowing cloud's light behind all the dust, and at its true
  distance once it was near, so its light leapt as the eye came up (by a quarter at 2.0 s of the sideways pass here; 10%
  on the PC). Far light is now put at its own distance, and one reading gives over to the other while a cloud comes 1.6
  times nearer. Steep but smooth changes are left where the eye goes through a black cloud.
- **Lowered to Light, drawn larger.** Three steps down in a minute are taken for a hot device, and Light began again at full
  size with a 33 ms budget, so the card missed one frame in six for the rest of the visit. A tier entered that way now
  starts no larger than what was drawn (`true-run.ts`, every True view), and a galaxy's Light budget is 20 ms.

At 453673971 (before the last three): median 18 ms, 95th centile 18.2, 7, 0 and 0 to 87 frames over 25 ms (the 87 are that
last fault). The card time told matches the time from outside. The dark cloud that "vanished" in the sideways pass is one
going by close to the eye, smooth at 1/960 s. The straight edge at 17 s is a flat cloud side on. The PC still sees no bulge
standing out edge on.

## Checks

`galaxy-light.test.ts`: the height profile (red with one height for all). `true-run.test.ts`: the recipe's order. `card-time.test.ts`: three pictures read together.
`cloud-meter.test.ts`: no leap (2.4 times without the mend). `true-run.test.ts`: no larger after the drop (1 for 0.6 without).
Pictures and the PC film: `sse4/handover-screens/UR3e-screens/`.
