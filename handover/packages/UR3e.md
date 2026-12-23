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

## Checks

`galaxy-light.test.ts`: the height profile (red with one height for all). `true-run.test.ts`: the recipe's order.
Pictures and the PC film: `sse4/handover-screens/UR3e-screens/`.
