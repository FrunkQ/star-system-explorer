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
- **A quick card could be placed at Light, with no plants, for good.** The speed test read an RTX 4070 at a third to an eighth
  of its speed, most likely while the card was still asleep (210 of 3105 MHz when idle), and the reading was kept. It now
  measures again while that finds the device faster (`probe.ts` `goAgain`, `quickest`), keeps no reading its own times disagree
  about, and at Light on Auto is taken again once the card has drawn 30 frames well under what it foretells (`TrueRun` `#doubt`).
- **A stand could rest soft for good**, as right after a landing no card time was known and the landing's pauses were used
  in its place. The last known time is used now, or the measured speed where there is none yet (`TrueRun.ratio`).

- **The rest after the four looks went was soft** (85% of its size each way for a minute, AMD 890M, 4159e4333): it was foretold
  from the card's time with them. That time is forgotten as they go, and the next few, read late, are not kept (`#late`). It
  did not cure it (PC, 30 Dec); the next section does.

## A rest that stayed soft for good (31 Dec 2026)
Two faults with one cause: how sharp a rest is was chosen once, from what moving frames had cost before it, and nothing looked
again while the view stood still.
- After a slow spell of the page (Starbase, RTX 4070, card at 6 to 9 ms) one run in two stood at half size.
- The AMD 890M rested at 85% each way: about 28 ms on the card at full size, foretold near 100.

Now a rest's own frames are its judge (`TrueRun.rested`, asked by the stage after each): from the seventh on, the card's time for
them, or the gaps between them where the card says nothing, tell what a whole picture costs. If that allows a sharper one the
mean begins again at that size, and the next rests start there (`#own`). It only goes up within one rest, so it ends. The
governor is told nothing of it: moving, the view draws what it did, and climbs back by its own rules.
- Slow rests seen before the card first told its time (a landing, the ground being read) no longer cap later ones once it tells.
- The first frame of such a rest is drawn at the rest's size too: the mean's pictures are cleared when their size changes.
- What it does not bring back at rest is what a lower tier leaves out (trees at Light): the ground is not rebuilt at rest.
- Tests: `sharp.test.ts`, the last four; the first three are red without the mend.
- PC, 1 Jan 2027, one run each, 35906802d against 1c1db4e7c: after a slow spell the old one rested at 0.85 of full detail (0.6 at
  the Cape on the AMD, 2774x1700 at Starbase); the new one whole at 3264x2000 at both pads on both cards, 3 to 5 s after stopping,
  with no blank frame. Frame times under a drag are alike.
- Rain keeps the Cape's picture moving with the clock stopped, so it never rests on a wet day (15 July 1969). Measure on 1 April 2026.

## Trees gone for the visit after one busy spell (1 Jan 2027)
Three steps down inside a minute count as a hot device and cap the quality until the page is loaded again (`HeatWatch`). A page
that holds its frames up makes the same three steps. Seen on the PC at the Cape in rain: after a 25 s hold-up both cards were
"Lowered to Light for this visit", as hot, with the card at 5 to 19 ms (RTX 4070) and 6 to 16 ms (AMD 890M). A step is now no sign of heat where the card kept the budget by its own clock since the last one (`TrueRun.frame`, `page`).
A card over the budget, and a device that cannot say, count as before.

That alone left the picture where the spell put it (PC, 7dc0a6b90: Light at half size for the 90 s watched): a step up waited for
frames well under the budget, under 10 ms of 17, and what the ground's governor is told is the page's own work, 12 to 15 ms at
any level. So on the ground a frame within the budget counts towards a step up, and the card's own time, scaled to the richer
level, says whether it would stay there: under 0.85 of the two budgets past which the governor hears the card at all (`HEARD`).
The card's time only ever allows a step up, never causes one down. Each try that does not last still doubles the wait. A phone whose processor alone is hot, with a card that tells its time, is no longer capped: it
steps down and climbs as its frames allow.

## Traps
- With more than one look a pixel a number carried from a shape's corners can be read off its face, far past every corner's
  value. The sea's depth went negative at the horizon, `exp(-2ad)` grew, and red and green lamps shone there (first seen on
  the AMD 890M). Read such numbers with `corner()` (`corner.ts`), never `attribute()`, in a shader that draws with `samples`.
  The same for places (`onFace`) and for depth: the ground's buffer is logarithmic, so the shader writes one depth for all of
  a pixel's looks, and slivers of sea floor came through the water at the horizon (`faceDepth`).
  Numbers the corners' own shader sets are read so with `cornerProperty` (single white pixels where land met sky, RTX 4070).
  Both shown at 28.0 N 80.2 W in Chromium on software: there before, gone after.
- Gaps between the frames of a rest are often the page's, not the card's. Where the card tells its time, `TrueRun.moved` no
  longer lets them soften the next rest (Starbase on the AMD 890M: soft for its whole stand at 28 ms a frame).
- What wakes a settled ground is mostly the night sky still loading, for up to a minute. By day it now wakes it once
  (`Surface.svelte` `skyWakes`).
- While the ground is baked the card's time is mostly the baking's. Told to the governor it would step down in the stalls of a
  landing, and Auto would lose its trees again (PRs 1385, 1394): those frames are left out (`StageOptions.keeping`).
- The card's own time sets how sharp the ground may be, never its quality (`stage.ts` `took`). Told to the governor, the AMD
  890M's true 28 to 38 ms a frame took a German wood from Ultra to Light in a minute, trees and all, though the page kept up.
  A card that stays over the budget for 90 frames gives up its four looks and nothing else (`TrueRun` `#overspent`).
- A change in the number of looks builds every shader of the picture again, so it follows the tier and not what is in view.
- `surface.e2e`'s True site has rain, so it never rests: it cannot test this. The coast is checked on the PC.

## Measured on the PC (29 Dec, Auto, installed Chrome; commit feb05b793 unless said)
| | Before | After |
|---|---|---|
| Pads at rest, clock stopped, both cards | never came to rest, 2176x1333 | 3264x2000 (AMD: eaf0007ce) |
| Pads under a drag, RTX 4070 | 17 to 18 ms, at Light | 17 ms, at Ultra; card 8.2 ms |
| Pads under a drag, AMD 890M | 25 to 26 ms | 31 to 33 ms (eaf0007ce) |
| German wood, AMD, clock running, 150 s | trees stay; High from 23 s, 0.85 scale from 38 s; 32 ms at the end | trees stay; High from 30 s, 0.85 from 70 s; 32 ms at the end |
| Card memory at the Cape, RTX | 696 to 708 MB at Light | 1246 MB at Ultra |

Four looks a pixel cost the RTX about 285 MB and 2.6 ms of card time a frame at the Cape at Full (3a611c5de). The wood gives them
up after 25 s on the AMD. Page freezes are the same as main's (25 to 27 s in all while it loads). One run each.

## Seen, and left
- Mars's night sky on the PC (RTX 4070): about 5 s after a drag the stars are larger (middle size 12 to 30 pixels) and their summed
  light about double. It is the same before PX1 and after it, so neither made it; the cause was not looked for.
