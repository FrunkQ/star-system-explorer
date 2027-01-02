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
