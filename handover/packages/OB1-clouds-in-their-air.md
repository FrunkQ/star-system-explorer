# OB1: a world from low orbit has its air at once, and its clouds stand at their own height

**27 Dec 2026.** Renderer and views; the one kernel change is the orbit fix below. For every world, with Earth beside a craft at 400 km as the test case.

## The air with the first ground

**Cause.** The gas waited for the weather, the shape and the sea glint, which took 8 to 16 s in the cloud, though the gas itself is read in about 0.15 s. Other worlds' faces were read in between, because the reading ahead did not know that a world in view was waiting. Of about 4 s with no kernel work: 1 s was measuring the cloud pattern and making the air's tables on the page, 1.7 s building the shaders in WebGL2 (the page waits there; WebGPU builds them in the background), the rest the software card's first drawing.

**Fix.** The quick first ground asks for its gas beside it (`readRoughAir`, `roughAir`), and wears it until the full look comes. A first face being read in view holds back every read ahead (`readingInView`), and the background warmer looks again between a world's ground and its True look. The cloud pattern's steepness is measured along one direction a point, a third of the work.

In the cloud, same craft and date: the blue rim at 2 s (was with the clouds), clouds at about 10 s (was 16 s).

## The clouds in the air above them

**Cause.** The decks were drawn under the whole air, as if they lay on the ground: a top at 8 km kept 0.67 of its blue instead of 0.86 (for a depth of 0.4), and far clouds went blue-grey. Their sunlight had not been through any air. Their slopes came from differences inside each block of two by two pixels, which drew dots along cloud edges at dusk.

**Fix.** Decks are drawn after the air's shell and lay over themselves only the air above their own top: `AirShape.above` (the share of the gas above each height) and the kernel's `top_m` give the height (`heightInAir`), `AirShell.over` the light and the loss, `AirShell.starAt` the sunlight that arrives (the beam, and half of what the air above scatters; Coakley and Chylek 1975). The slope is the pattern's own, from the noise's gradients (`coverDetail` `slope`). A shell step counts its mean density, not its middle's: 6% of the air straight over a cloud had been left out in 8 steps, and 1.6% of the shell's in 16.

Venus's air is counted from its decks up, so its shares are over that part. Where a haze hangs over the decks (Titan) the old order stays. No number of any world is in the shader.

## On the RTX 4070

Earth beside a craft at 400 km, by day and at dusk, before and after, no errors, about 17 ms a frame in all of them.

- The blue rim is there by 3 s (was by 12 s). Dusk cloud edges are smooth (were lightly dotted).
- Thick cloud at dusk averages 52, 56, 65 (was 58, 66, 80, sRGB): less blue, because less air lies in front of it.
- The clouds come at 14 to 20 s with and without this change (before 14 and 18, after 20 and 14). They wait for one graphics pipeline that takes 1.5 to 8 s from run to run, started at about 11 s once the ground is read. Next package.

## Also here: a planet's place set by hand

Setting a measured planet's place on its orbit by hand moved it, then let it fall back once the read came (`editing.e2e.mjs`, seen for longer with this change's timing; older than it). The orbit given by hand now holds from the moment it is given (`orbit.by_hand`, `motion::hand_over`). Written by the thread "Plan voyages between placed systems". No golden moves.

## Checks

- `tests/ui/deck-folds.e2e.mjs`, WebGL2 and WebGPU: the light through the air over a top at 0 and 8 km is what is worked out, to 1 in 1000 (without the fix 0.671 against 0.856); steps inside a block of two by two are 0.95 of those between blocks (without, 0.55).
- `cloud-cover.test.ts` the slope against finite differences; `air-luts.test.ts` the heights and the span; `true-air.test.ts` Venus's and Titan's cases; `finer-tiles.test.ts` and `warm-worlds.test.ts` the holds.
- `tests/ui/texture-room/check.mjs`: at most 15 textures on the ground, 13 elsewhere (limit 16).

## Seen, not changed

- The ground's sunlight is still not dimmed or reddened by the air on its way down; only the clouds' is.
- A mixed haze is counted twice over the ground: in its haze layer and in the shell.
- Daylight: the brightest hundredth of the cloud by day went from 139, 147, 162 to 165, 162, 159 (sRGB). The rest of the greyness is the clouds themselves: half reflect less than 0.34 where there is cloud. The exposure was not touched.
