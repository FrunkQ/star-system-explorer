# LA1: the star at its age in Look ahead (25 Dec 2026)

Asked by: Alex, 25 Dec 13:15 UTC (the intro video's timescale sequence, "a star aging"). This package is one fault only;
the rest of that shot (planets seen leaving, a supernova at system level, belts widening, a Run with a pace) waits for his yes.

**Fault.** In Look ahead, True kept drawing today's star at every age. Two causes: `SystemChart.svelte` kept the stars it
had read by address alone, and `readLiveStar` took the kernel's present facts over the numbers the scene gave it. The card
beside the chart (`StarDisc.svelte`) had the second one too.

**Now.**
- `sceneAt` (fate.ts) puts the star at that date on the scene, unrounded, as `SystemScene.star_then`. It is absent on the main line.
- `starGiven(scene, address)` (live-star.ts) is the one way a view gets a star's numbers. With an age on them
  (`at_age_s`) they are the star: `readLiveStar` reads its activity, spots, cells and pulsation for that age, size, mass and temperature.
- Stars read are kept by `starKey` (address, numbers and age), at most 48, so an edited star is read again as well.
- While the slider moves, the star is drawn bare in its right colour at once; its activity is read once the slider rests 200 ms.
- A black hole is dark, with the reason in the picture's note, never a glowing ball; its card and the panel claim no
  temperature or colour for it.

**Left as it was.** Other stars of the system keep today's face (the ageing model ages the primary only). Worlds keep
today's surfaces. Compare's lineup is a copy taken when it opens, so it stays at today. "Readable" scale draws the star the
same size at every age; Real shows its true size.

**Checks.** `live-star.test.ts`, `fate.test.ts` (through the kernel, Kestrel to 40 Gyr) and a True part in
`lookahead.e2e.mjs` (now on the PC's list), which fails with the fix taken out. Drawn in the cloud's software True; the PC's look at it on a
real GPU is owed ("PC GPU" on main).

## A running look ahead shows the average surface (26 Dec 2026)
Two blind critics of the opening film called the swelling giant a football and a cheese puff. Each picture of a running
look ahead stands for thousands to millions of years, but the star wore the sharp cells of one moment, with a lumpy edge.
By the cells' own rule (`granuleBlur`) a picture of that length shows their average. Now `StarThen.stands_s` (fate.ts
`standsFor`) carries how long the picture stands for while Run is on, and the cells, the large cells and the uneven limb
all average by it, reduced motion or not. An age rested on is still that moment, cells and all.
Tests: `star-big-cells.test.ts` "an age of a running look ahead", `fate.test.ts`. Film: `star-ages.mjs --run`.
