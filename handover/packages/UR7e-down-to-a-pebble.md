# UR7e: on down to a pebble

2 Jan 2027, thread "Put every level on one engine". After UR7d. The near end of the one space axis (design section 0): Alex, 31 Dec 2026, "zoom from
gaactic thread to pebble" and "down to 5mm". Until now the wheel stopped at a standing person's eyes, 1.7 m.

- **The wheel goes on to 4 mm over the ground** (`STOOP_M` in `Surface.svelte`), closing on the ground or the stone under the pointer. It stops at a
  standing person's eyes for 0.4 s on the way, so that coming down in one turn ends on foot first. Back up is the same wheel.
- **The eye is never in a stone.** Close to the ground its height is measured from the top of the stone under it (`GroundClipmap.rockTop`), and
  inside a cave from the cave's floor.
- **The ground stays sharp all the way.** Its fine relief was held to a tenth of a millimetre a pixel; now 3 thousandths. The finest pictures are placed from
  the nearest 8 m and not from the site (`CLOSE_WRAP_M`), or a float's steps would show as blocks.
- **From under 0.9 m the ground has shape down to about a millimetre** on every tier, by the same law of roughness: up to 8 more levels of the clipmap
  (`closeLevels`), baked and drawn only from there, so a standing picture costs what it did. Without them Wireframe had no line in view at 4 mm.
- **Pebbles down to 3 mm** are drawn as shapes, by the rocks' own law (Golombek and Rapp) carried on below 5 cm (`pebbleClasses`). They are not stamped in the
  heights and the kernel names none of them. Each counts as twice as far off as it is, so that pebbles seldom take a boulder's place in the count.
- **The scale bar reads cm and mm** (`frame.ts`); under a metre it said "0.1 m".

**Limits.** Software and phones (Basic) draw no rocks or pebbles as shapes, as before. Stones are placed in metres from the site, so more than about a
kilometre away the smallest shift by a few pixels seen from the lowest heights. No single grains of sand are drawn. The law has few small pebbles: a
river's gravel is denser than it says. Players' screens stay at a standing person's eyes.

**Checks.** `ground-clipmap-close.test.ts` (the close levels come only from close to). `ground-rocks.test.ts` (the pebbles' share against the law, placing them from low down and not from standing, the top of a stone),
`frame.test.ts`, and the trip in `ground-trip.mjs` (True and Wireframe). Looked at in software with the High tier's rocks switched on by hand for the
look: 1.7 m, 38 cm, 8.5 cm, 1.9 cm and 4 mm, looking down and along the ground; then as it ships on Basic, in True and Wireframe. Not seen on a real card.

**What the real card showed of UR7 to UR7d (RTX 4070, 2 Jan, main 83e0856e4), mended here.** The Mars trip passed in WebGPU and WebGL2, the Jupiter trip in
WebGPU: no cut and no blank frame.
- **A sky-coloured triangle in Mars's ground.** The middle ground's hole was worked out from the kernel's spacing, as a square along north. The baked ground that
  fills it is a square of the cube face: turned by up to 45 degrees, its cells 72 and 76 m there and not 81. So the hole's corners stuck out past it.
  `GroundClipmap.coverage` measures what the baked ground always covers, and the hole, the sunk sheet under it and the near water go by that.
  Any world shows it between a cube face's middle and its corner, on Ultra alone. Seen in software with Ultra's size forced on
  (Mars, 44 N 45 W, 3 km up, looking north-west): the triangle before, none after. `ground-coverage.test.ts` holds it.
- **A band of sky round the plain ground** shown first in WebGPU: that ground ends at 6 km and the hole was wider. The hole is now never wider than the
  plain ground. Not seen again on the card yet.
- Coming up out of a giant the line said "Sinking, sped up"; it says "Rising".
- Left: the first way up waits up to 4 s for a shader (3.6 s on this card), so a slower card may still cut once. Leaving the ground logs Svelte's
  `derived_inert` about 850 times, as the ground is still drawn while it fades; harmless so far as seen.

## Pebbles left out on a slow machine (2 Jan)

`gpu-rocks.ts` kept two lists of what is still to do: the one that picks the next class, and `busy`. The second left out the eye's own move, so where a
frame had time for one step only, the ground said it was finished with the pebbles at the hand still to place. `busy` now asks the picker. Found by a test
that failed on a loaded machine; the new test runs on a clock that gives each frame one step, and fails on the old code.
