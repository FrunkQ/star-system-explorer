# UR7c: the wheel goes on into a giant's air, in the one picture

2 Jan 2027, thread "Put every level on one engine". After UR7. Design sections 0, 21.2, 22.

**What it does.** A giant has no ground, so the wheel stopped over its clouds, and the view from inside its air was a picture of its own,
marched by the processor at 640 by 360. Now the wheel goes on from orbit into the air, down through the clouds, and back up to where it came
from, in True and Wireframe, on the one canvas.

- **The air is drawn by the card** (`gpu-inside-air.ts`), the same sums as `drawInside` in the same order: whole-number noise, the table
  of directions in one float texture, billows, shafts. `tests/ui/inside-air/check.mjs` draws the kernel's own Jupiter both ways, over, in
  and under the cloud, on WebGPU and WebGL2: every point within 1 of 255. It runs at the end of `ladder-gpu.e2e.mjs`. The picture is now as
  sharp as the screen, and the processor draws it only where there is no card.
- **It is a layer in the shared picture**, as the ground is (`GoDown.svelte`). What floats there, rain and lightning are still drawn by the
  processor, on a clear canvas over it, until craft are meshes there (UR8).
- **The wheel** moves the eye by a fixed share of the air's weight overhead a step. It arrives at the top of the air at the latitude and
  longitude the camera was over, looking the way it looked, at that place's own hour (`Arrive.hour_deg`, `starHour`). So the column is now read where
  the eye is (21.2), no longer always at 5 N, 0 E. A world goes into its air only if the kernel can say what is there (`from_here`).
- **A fault it showed.** Close in over Jupiter in True the planet vanished. Its spin makes its equator stand 2.3% farther out than its
  mean radius (1,600 km), and the camera's lowest height was taken from the mean, so it went inside. Heights close in are now from the
  surface as drawn under the eye (`surfaceToward`), and an eye turned toward the equator rises with it. This holds for every flattened world
  and stretched moon, and the height typed in the camera's card means the same.

**Traps.** In a full-screen pass use `screenUV`; `uv()` runs top down there. A WebGPU canvas reads back black: a check draws into a
target and reads that.

**Left.** Inside the air Wireframe looks as True does: there are no lines to draw of air. At the very top of a cloud the horizon is a hard line, as it was before: the
decks are flat layers. Cloud with real depth is another thread's ("Make clouds look cloudier up close"). Not seen on a real card yet.

**Checks.** `airTrip` in `ground-trip.mjs`: one canvas, no blank frame either way. In Wireframe in `base-afloat.e2e.mjs` (the cloud), in True in
`wheel-to-ground.e2e.mjs` (the PC's list). Pictures: project files `sse4/handover-screens/UR7c-screens/`.
