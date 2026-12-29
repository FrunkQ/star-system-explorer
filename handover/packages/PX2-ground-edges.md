# PX2: thin parts on the ground stay whole

29 Dec 2026, from the launch pad pictures (LS1): on an RTX 4070 lattice, masts and slab edges broke into dots and dashes.
Each drawn pixel covered 2 x 2 of the screen's, with nothing smoothed, however long one waited.

## Causes and mends
- **A coast never came to rest.** The campaign's clock opens stopped and the sea goes by that clock, so it is drawn still. The
  page counted any sea as moving all the same, and drew the same picture for ever at one pixel a point. The sea and the rivers now
  count as moving only while the clock runs (`Surface.svelte` `moving`). Rain, lightning and a boiling star still go on.
- **With the clock running, nothing smoothed the edges.** The ground asks for four looks a pixel at Full and above (`TrueRun.smooths`,
  `settings().samples`), as craft in space do; they are the first thing slow frames take, and never drawn at Light or on 4 GB.
- **Auto could not sharpen over a moving sea**, as a layer stage told no card time. It does now (`card-time.ts` `cardClock`,
  one reader for `gpu.ts` and the stage), so PX1's rule for Auto holds on the ground too.

## Traps
- While the ground is baked the card's time is mostly the baking's. Told to the governor it would step down in the stalls of a
  landing, and Auto would lose its trees again (PRs 1385, 1394): those frames are left out (`StageOptions.keeping`).
- A change in the number of looks builds every shader of the picture again, so it follows the tier and not what is in view.
- `surface.e2e`'s True site has rain, so it never rests: it cannot test this. The coast is checked on the PC.

## Seen, and left
- Mars's night sky on the PC (RTX 4070): about 5 s after a drag the stars are larger (middle size 12 to 30 pixels) and their summed
  light about double. It is the same before PX1 and after it, so neither made it; the cause was not looked for.
