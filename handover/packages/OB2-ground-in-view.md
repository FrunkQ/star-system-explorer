# OB2: beside a ship, the ground you look at is the ground that sharpens

**27 Dec 2026.** Renderer and views; no kernel change. Follows OB1 (`OB1-clouds-in-their-air.md`). For every world, with Earth beside a craft at 400 km as the test case.

## The ground in the picture

**Cause.** The finer ground levels were laid straight under the eye. A ship's camera looks toward the horizon, 630 to 1,380 km ahead, so the levels sharpened ground that was out of the picture.

**Fix.** The levels lie over the ground in the picture (`groundAhead`, `aheadPlan` in `ground-stack.ts`), nearest first. Turning the view drops what has not been read yet; the levels already laid stay on until the next are ready.

## The clouds before the whole ground

**Cause.** A world's clouds take about 1.5 s to read but waited for the whole ground, its living cover and other worlds' reads. Only then did their graphics pipeline start building, which takes 1.5 to 8 s on the RTX 4070 (OB1's log).

**Fix.** Where the quick coarse ground is what is shown, `readTrueFace` reads today's weather first and hands it over (`sky`) to lie on that ground. The whole ground slides in under it. The weather is read once.

In the cloud, same craft and date: clouds at about 8 s (were about 17 s), and the same picture in the end.

## A turned view stays turned

Asking to go beside a craft that is already in view put the camera back where it started. It now keeps the view.

## Exposure from above the clouds

`deckSeen` counted cloud between the clouds' own horizon and the eye's level, where there is clear sky (7.6 degrees of it from 66 km). It uses `shellPath` now.

## On the RTX 4070, and what it showed (OB3, 28 Dec 2026)

By day the clouds were there at 12 s with this change and not yet at 20 s without it; at dusk there was no clear gain. The coasts at 45 s by day are crisper on the left of the picture. The middle frame time is 17.1 to 17.5 ms with and without. Another build was running during part of it, so the times are rough, and the stalls (single ones of 1 to 3 s in both) can't be compared.

**The early clouds jumped** by up to 11 pixels when the full look came. The quick first face was drawn as a ball, and the full look flattened by the world's spin (21 km at Earth's poles). The clouds came early enough to show it. The shape is now read beside the quick face's gas and worn from the start (`true-store.ts` `drawnShape`), for a locked moon's stretched shape too. In software drawing at 960 by 352 the clouds moved 4 pixels before and 0 now.

## Checks

- `tests/ui/rough-shape.test.ts`: the quick face, the early clouds and the full look share one shape (fails without OB3).
- `ground-stack.test.ts`, `finer-tiles.test.ts`: the levels over the ground in view, and what a turn drops.
- `haze-pq4.test.ts`: on Venus the weather is read first, once, and laid on the coarse ground before the whole ground is asked for, with the same air as the whole look.
- `ground-weather.test.ts`: nothing is hidden between the clouds' horizon and the eye's level.

## Seen, not changed

- Coasts finer than about 20 km are the kernel's own relief, so small lakes that are not on Earth can show in low land. Real ones need the ground tiles (separate job).
