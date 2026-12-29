# VG8: a few trees at Light (29 Dec 2026)

Alex, 27 Dec 2026, said yes to Light keeping a few distant trees, as many as a slow machine carries; phones stay as they
were, colour and carpet only.

- `PLANT_REACH.light` in `packages/renderer/src/ground-plants.ts`: flat pictures of the nearest trees out to 600 m, at most
  800. No near shapes, bushes or tufts, and none of them casts a shadow. In a thick wood the reach comes in until the
  number fits, and the canopy carpet takes over from there, as at Full.
- `groundMarch(tier, phone)` in `ground-clipmap.ts` gives them to the basic tier except on a phone (`isPhone` in
  `device.ts`: the browser says mobile, or a finger is the main pointer, so tablets count too).
- The words shown when the ground drops to Light, and the note on Land, say what is still drawn.
- Tests: a wood at Light draws trees and nothing else, a phone draws none (`ground-plants.test.ts`).

- Flat trees no longer have the sun's shadow picture drawn again. They cast none, but every step the eye took among them
  changed its key: 312 to 402 redraws in 15 seconds of flying on Alex's PC, against 51 with no trees, each up to 34 draw
  calls and 3.3 million triangles. The key (`version` in `gpu-plants.ts`) now changes only when something that casts may have.

## The number

800, chosen between two measured counts. Alex's PC, 29 Dec 2026, AMD 890M, 1080p, processor slowed four times, thick
forest in Germany (51.07 N, 9.74 E), fresh landing each time, before the shadow fix above:

| Trees allowed | Drawn, out to | Main thread, still / flying | Card, still / flying | Frame gap, still / flying |
|---|---|---|---|---|
| 0 | 0 | 12.9 / 13.3 ms | 6.4 / 6.2 ms | 16.6 / 17.9 ms |
| 300 | 272, 196 m | 14.5 / 14.9 ms | 7.3 / 7.9 ms | 16.9 / 19.6 ms |
| 1,200 | 1,140, 386 m | 14.5 / 15.7 ms | 8.5 / 9.0 ms | 16.9 / 21.0 ms |

Light's budget is 33 ms a frame. The processor hardly minds the count; the card pays about 1 ms from 300 to 1,200, which
a weaker card multiplies, so the number stops short of 1,200. Limits of this: a second round ran while the PC itself had
become nearly twice as slow (28.0 and 26.2 ms of main thread still, 32.2 and 35.1 flying, for 300 and 1,200), it missed
the budget when flying, and its 0-tree run failed, so what Light does there without trees is not known. 800 itself was
not run. Checking which patches of trees are in reach costs 0.03 ms a frame at 400 m and 0.37 ms at 1,200 m on the build
machine, standing still, which is why the reach is 600 m.
