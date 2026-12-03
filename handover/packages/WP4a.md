# WP4 part 1: one relief rule

Design: `sse4/designs/SSE4-world-pictures-design.md` sections 2.2 and 4 ("One relief rule"), package WP4; accepted by
Alex 1 Dec 2026 10:18 UTC, question 2 ("the enhanced relief could be a lens option"). Thread "Show sharp craters on
every large world".

Alex, 1 Dec 23:46 UTC, with Callisto in True: the panel globe and the main view "dont match", craters overdone on one
and underdone on the other. Cause (from the code, as the design found): two drawing paths from the same level-0
tiles. The panel globe drew slopes about 10.5 times their true size (true-colour relief knob 0.5 on a 1x to 20x
scale) under a fixed lamp 25 degrees up from the side; the system view draws true slopes under the real Sun, which in
his picture was nearly behind the camera, so true slopes of a few degrees hardly shade. The system view is the true
one; it is soft because the live site still serves the build of 27 Nov (the deploy has failed since; PR 906), before
PQ0 gave large worlds their finer ground.

What changes: `TRUE_RELIEF` (renderer `runtime.ts`, the knob at 1x) for every True picture of a world: the panel globe
(`BodyPicture.svelte`), a player's orbit view (`PlayerOrbit.svelte`), postcard stills (`shell/src/postcards/still.ts`)
and the Body globe's True style when no relief is set (`Body.svelte`; its survey styles keep their raised default,
since a survey map is not a picture). Test `packages/renderer/test/one-relief.test.ts`, red before the change.

Not in this part (WP4 continues): the panel drawn from the same finer tiles as the system view, from the same side and
under the same Sun (it still turns to its own longitude and keeps its side lamp, so its terminator shows), and raised
relief as a named lens choice beside Exposure ("Build the one lens system" owns the lens setting).
