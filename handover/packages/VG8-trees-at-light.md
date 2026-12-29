# VG8: a few trees at Light (29 Dec 2026)

Alex, 27 Dec 2026, said yes to Light keeping a few distant trees, as many as a slow machine carries; phones stay as they
were, colour and carpet only.

- `PLANT_REACH.light` in `packages/renderer/src/ground-plants.ts`: flat pictures of the nearest trees out to 600 m, at most
  300. No near shapes, bushes or tufts, and none of them casts a shadow. In a thick wood the reach comes in until the
  number fits, and the canopy carpet takes over from there, as at Full.
- `groundMarch(tier, phone)` in `ground-clipmap.ts` gives them to the basic tier except on a phone (`isPhone` in
  `device.ts`: the browser says mobile, or a finger is the main pointer, so tablets count too).
- The words shown when the ground drops to Light, and the note on Land, say what is still drawn.
- Tests: a wood at Light draws trees and nothing else, a phone draws none (`ground-plants.test.ts`).

## The number

300 is a stand-in until the measurement on Alex's PC is in (AMD card, 1080p, processor slowed four times: 0, 300 and
1,200 trees, twice, back to back). Earlier runs on different days did not agree on what the trees cost the processor.
Checking which patches of trees are in reach costs 0.03 ms a frame at 400 m and 0.37 ms at 1,200 m on the build machine,
standing still, which is why the reach is 600 m.
