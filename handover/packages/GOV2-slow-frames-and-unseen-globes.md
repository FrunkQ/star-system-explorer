# GOV2: frames too slow to be believed, and a globe drawn unseen (26 Dec 2026)

`render.e2e.mjs`, "it kept drawing", wants more than 20 frames in 15 s on an emulated phone. It was red twice on 26 Dec (17
and 20 frames) on branches that had nothing to do with it. In 90 runs the count for the phone's `auto` part went from 17
to 533, with a cluster at 24 to 86. Two faults in the app, no fault in the limit.

## A frame over a quarter of a second was not counted

The globe's governor (`runtime.ts`) learned the time between frames only below 250 ms; a longer gap was taken as a pause,
and the page's own work (about 10 ms) was learned instead. So a GPU taking most of a second a frame looked well inside
its budget, and the slower it was the less it was asked to draw simply. Both red runs show it: level 1 or 2 of 7,
"smoothed frame 11 ms against 33.3 ms", still on the software GPU at about a frame a second. The world stage had the same
fault in `TrueRun` and it was fixed there on 7 Dec; the globe keeps its own governor.

`FrameTimes` (`governor.ts`): one long gap is a pause; another within ten frames is the frames' own pace. Frames of a
stepped clock are judged by their work alone, as on the stage.

## The card's globe drew itself out of sight

On a phone the card is one long scroll. Its small True globe swaps in when its face arrives, and its first frame builds
the clouds' and air's shaders on the page's thread: one task of 11 to 12 s at a 4x slowed CPU, while the globe was
scrolled off the top of the screen. When it landed inside the 15 s decided the count. `TrueGlobe.svelte` now holds its stage
until its canvas is within 100 px of the screen, and holds again when it leaves.

Brought into view on a slow phone it still costs that long, once. Making that first build shorter is not done here.

## Measured (two cores, 4x slowed CPU, 15 s)

| Build | Frames |
|---|---|
| before | 77, 108 |
| after | 378, 378, 463, 481 |
| before, GPU frames held to 800 ms | 13, stuck at level 1, "2 ms a frame" |
| after, the same | 41, down to the canvas |

## Checks

- `governor.test.ts`: a device at 800 ms a frame takes every reduction inside 15 s; one long pause is not a slow frame.
- `render.e2e.mjs`: the card's globe is not drawn out of sight and draws when scrolled to. A frame time still blank just
  after a step no longer counts as settled (a tightening). No limit or wait was changed.

## Golden

`tests/golden/areas/living.jsonl`, one line: main was red at 18e1d8d1 because GD1 recorded it before CR12 corrected rock's
radioactive heat. The same line as PRs 1366, 1367, 1372, 1374 and 1378 carry, equal to CI's own wasm answer. Nothing in this
package reaches the kernel.
