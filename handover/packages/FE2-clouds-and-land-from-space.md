# FE2: clouds that gather and land with tones, seen from space

26 Dec 2026. Two critics who knew nothing of the project marked down the rocky world Ixora in the opening film
(draft 5): its clouds were "an even field of small hard-edged specks", its bare land "one flat pink patch". The change
is in the renderer only, and is the same for every rocky world.

## Causes

- **Specks.** A weather cell is about 200 km across, some ten pixels on the filmed disc. The cloud pattern's largest
  feature was one cell, so an even part-cover came out as one speck a cell, evenly spaced. Each cloud had one brightness
  from edge to core.
- **Flat land.** The kernel gives granite and sediment under air one albedo, 0.28, because no measured spectrum is on
  the sheet (fudge pq6b). Its own wetness and loose cover, which vary a lot over the land, were not drawn.
- **Finer tiles.** Found on the way: a tile's address ends in its shell and tile, so the finer tiles never found their
  world's soils and fell back to the airless ones.

## What changed

- `cloud-cover.ts`: two octaves above the cell (2 and 4 cells across), which also bend the smaller ones a little. The
  share under cloud is still the kernel's, now over a patch of several cells and not in each cell. `cloudBody`: thin at
  the edge, thick in the core, the kernel's mean brightness kept within 6% at every size on screen.
- `gpu-cloud-decks.ts`: the pixels across a cell are measured again after the bend, so squeezed detail still fades
  before it is finer than a pixel.
- `ground-optics.ts`: `landTone`, for worlds with a sea under air. Measured rows are darkened by wetness as the kernel
  darkens its survey. Airless and dry worlds are as they were.

## Traps

- A bend of the pattern squeezes the octaves inside it. At 0.35 cells the disc-size check (`tests/ui/deck-folds`) fell
  to a correlation of 0.86 against a bound of 0.9; at 0.15, measured again after the bend, it is 0.94.
- Straight coasts and square patches close up are the kernel's coarse grids, not this.

Fudge rows: `pq-cl1-cloud-cover`, `FE2-cloud-body`, `FE2-land-tones`. Pictures: project files
`sse4/handover-screens/FE2-screens/`.
