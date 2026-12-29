# PX1: 3D views at the screen's own sharpness

Alex, 27 Dec 2026: "the ship looks weirdly low res here". System 3D, Galaxy 3D, Web 3D and the ground drew one pixel for each
point of the page, so on a 4K screen, or any at 150%, the picture was drawn small and enlarged.

## The rule (`renderer/src/stage/sharp.ts`, asked of `true-run.ts`; views pass `pixelRatio: "rest"`)
- **At rest**: the screen's own ratio, at most 2 pixels a point and one 4K picture (2560 x 1440 on WebGL2, for memory).
  A step less where a rest frame would take over 100 ms, foreseen from the card's own time, then judged by the rests themselves.
- **Moving, on Auto**: one pixel a point. More where the card's own clock shows a sharper frame would take at most half of
  the budget for 90 frames running; back within 6 frames past four fifths. The ground cannot tell its card's time yet, so it stays at one.
- **Moving, at a chosen Full or Ultra**: the screen's own, and it is the first thing slow frames take, before anything of the recipe's.
- **A craft's smoothed edges** (four looks a pixel, UR8) go before any of that, and are never drawn on a device of 4 GB or less.
- A change of ratio is no change of tier and no sign of heat. Baked ground and worlds are sized by points, so nothing is baked again.

## Sizes in points (`renderer/src/screen-dots.ts`)
A three.js `Points` or `Line` is one drawn pixel wide on the WebGPU renderer, so stars shrank and turned whiter, and orbit lines halved,
as the picture came to rest. They are squares and ribbons sized in points now. A picture's `pixel_sr` is a point of the
page's too. Checked in a browser at ratios 1, 1.5 and 2: the same area, and light within 0.1% at 2 (at 1.5, within 12%
on one frame, evened out by the rest's mean). Wireframe, and a ground with no finish, are lines only and stay at one.

## Traps
- Under a hand's drag, frames come at the pace of the hand (25 to 44 ms), not the picture's. Judged by that, an AMD 890M that drew the ship
  in 4 ms never sharpened. Use the card's time where there is one.
- Every drag starts after a pause, and the governor reads the 4 s after a pause as a stall's tail. A galaxy at Full turned at
  103 ms a frame through each; the ratio is now given up on the card's time alone.
- A resize clears the canvas: never change size on a frame whose shaders may be late.
- After a size change the card's time reported is a few frames old (`notTimed`).

## Figures (Alex's PC, 27 Dec, one run each, before the fixes above)
| Picture | Card | Moving, before | Moving at Full | At rest, before | At rest, now |
|---|---|---|---|---|---|
| Ship, 4K at 200% | RTX 4070 | 0.9 to 1.7 ms | 4.2 ms | 2 to 3 ms | 1.8 to 4.9 ms |
| Ship, 3840 x 2400 at 150% | AMD 890M | 3.5 ms | 7.2 ms | 3.7 ms | 7.7 ms |
| Galaxy, 4K at 200% | RTX 4070 | 27 to 29 ms | 58 ms | 31 to 35 ms | 26 ms |
| Galaxy, 150% | AMD 890M | 46 to 51 ms | 103 ms | 46 to 50 ms | 46 ms |

Graphics memory at 4K on the RTX 4070: ship 950 to 1,510 MB, ground 500 to 740, galaxy 410 to 600.

## Second round, with the fixes (28 Dec, one run each)
The PC was busy and partly asleep, so trust the sizes more than the times.

| Picture | Card | Moving | At rest | Card's time at rest |
|---|---|---|---|---|
| Ship, Auto, 150% | AMD 890M | one pixel a point | 3840 x 1968 | 13 to 17 ms |
| Ship, Auto, 4K | RTX 4070 | 3840 x 1784 | 3840 x 1784 | 2.1 ms |
| Ship, Full, 4K | RTX 4070 | 2358 x 1096 | not read | 1.3 ms (moving) |
| Ground, Auto, 4K | AMD 890M | 1536 x 813 | 1887 x 999 | 118 ms |
| Ground, Full, 4K | RTX 4070 | 3072 x 1626 (17 ms) | 3072 x 1626 | 9 ms |
| Galaxy, Full | AMD 890M | 2560 x 1187 | 2560 x 1187 | 93 ms |

Left:
- Ship at Full on the RTX 4070 moved less sharp than on Auto though its card took 1.3 ms: frames slow for another reason (a busy
  processor) take the ratio too. Judging Full by the card alone is not the answer: ratio and recipe share one ladder, so a
  device whose processor is the slow part would never be lightened. Measure it on a quiet PC first.
- The ground reports no card time, so a moving sea stays at one pixel a point on Auto. (Answered by PX2, `PX2-ground-edges.md`.)
- Stars in a real browser on the PC, moving against at rest: checked only on software so far.

**The ground's stars keep their size too.** The ground view was given the pixels a point (`ratio`) and never used it, so
its stars stayed one drawn pixel across. At two pixels a point each was a quarter of the area and most of its light was
lost to clipping, so a 4K night shown at 1080p had almost none. It now sets the dot's size, and both views take the dot's
angle from one sum (`dotAngle`, `screen-dots.ts`), with a test that a star spans the same sky at any number of pixels.
Seen in a cloud picture of Ixora's last night at two pixels a point: dots two across, the brightest 185 of 255 at half
size against 68 before.

## Films (29 Dec)
A film holds the picture's time and steps it, saving each picture. Its frames were judged like any other, so at 0.5 to 0.8 s a
picture a 4K film of the zoom at Full, on the RTX 4070, was drawn at 1920x1080 in 54 of 73 pictures. While the time is held,
a chosen Full or Ultra is now drawn at its richest and nothing is judged (`TrueRun.filmed`). Auto is as before.
