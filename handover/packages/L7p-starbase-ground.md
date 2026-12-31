# L7p: Starbase's ground, close and from 2 km

31 Dec 2026, thread "Fix speckled clouds and flat land from space". Three faults in pictures of Starbase in True on the
RTX 4070 (main feb04355c). Renderer only: no kernel answer moves.

1. **A hard pale grey edge round lakes and coast, from 2 km.** The near water's sheet runs on one cell under the shore, for
   the detailed ground to cut its edge. Past that ground's square nothing covered it, and water of no depth showed its
   pale bed. There the sheet now ends half way to the first dry sample (`RUNS_ON` in `surface-patch.ts`, `trueNode` in
   `gpu-surface.ts`). Check: `near-sea.test.ts`.
2. **A thin bright line across the ground in rain.** Each detail level's heights ease to the next one's at its rim, but its
   slopes did not, and at the very rim they were taken from one side only: a strip one cell wide with the wrong slope,
   round every level. Dry ground hardly shows it; the shine of wet ground seen along its length does. The slope now eases
   with the height (`slope` in `gpu-ground.ts`). Seen on the bare ground in software drawing at 12.4 m, where that level
   ends at 12.6 m, and gone in the same view after. No test holds this one: it was judged by the two pictures. Cost: up to
   16 more height reads a corner, in the outer tenth of each level only; not timed.
3. **The dark patch round the pads**, from "Build a launch pad and film a takeoff" (LP3): see
   `LP3-the-takeoff-film.md`.

Asked and answered: a small island seen before is gone. It was never land: the laser survey had measured waves (L7), at
most 1 m high in open sea some 4 m deep.

Pictures: project files, `sse4/handover-screens/L7p-screens/`. Left: a look at Starbase in True on the card.
