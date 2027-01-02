# Y5s: the brown glow behind worlds, stale clouds, and Mercury's Sun (1 Jan 2027)

Faults seen on the PC's graphics card with the highlights pack's cards opened one after another.

**The brown glow** behind Saturn, Uranus, the eclipse and Earth from the Moon was the Milky Way. What carried over from
card to card was the kept sky: it loads behind the worlds on the first visit, after that card is already at rest, and every
later card has it at once. That is as meant. The brown was the fault: PBR Neutral's dark toe takes the gloss of a surface off
dim light, and turned the band's faint warm grey (red to blue about 2 to 1) into 49, 34, 9 of 255.
- `star-light.ts` `toeTakes`: what the toe takes, put back before it, for a lifted sky (`sky-dome.ts` `domeFor` says so
  with `dome_shown`; `gpu.ts` and `hole-sky.ts` do it). `DOME_LONG_WHITE` is now the level on the screen, 0.012.
- The level no longer rises with the stars' gain, which grows as a picture shrinks.
- The view says "The sky behind is still filling in" until it is whole. `[data-true-sky=whole]` says so to a script: wait for
  it before a picture is compared with another.

**Different clouds on Earth** in the Moon card: a world that is not the chosen one kept its face for a month of its year at a
time, or for good, with the weather of whatever date it was first read at (the 2017 Saturn card's).
- `true-air.ts` `sky_at_s` and `true-store.ts` `skyAt_s`: clouds carry their date. `faceStale`: once the clock rests a quarter of
  a day or more from it they are read again, the old ones shown until then. Nothing is read again while the clock runs, and the
  chosen world's clouds follow the clock as before. Card alone and card after Saturn's now show the same Earth.

**Mercury's Sun** was in the right place, but drawn hundreds of times brighter than white, and brighter still as it set. The
graphics card's full glare (6 rungs; software draws 3) was white to 10 degrees round a disc 0.9 across its half, so the blob
shrank as less of the disc fed it, and lay over the land.
- `ground-air.ts` `faceDim`: a disc wider than the Sun from Earth is brought down to twelve times white, fully at twice as wide.
- `night-sky.ts` `discHeight`: the land's light comes from the part of the disc that is up, not from its middle, so an airless
  world's picture doesn't open for the night with half the Sun in view.

**Checks.** `sky-dome.test.ts`, `ground-air.test.ts`, `night-sky.test.ts`, `true-air.test.ts`, `warm-worlds.test.ts`, each seen to fail without its fix.
To see the full glare in software, set `glare_rungs` to 6 for `gpu-basic` in a copy of the build. Fudges: "The sky's dome
behind True", GD1-star-disc-held. Owed: a look on the PC's graphics card.
