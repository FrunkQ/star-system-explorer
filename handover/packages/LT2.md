# LT2: shadows from what stands on the ground, bounce light, and the camera's honest numbers

Alex, 9 Dec 2026, from the ground materials thread: "proper light - shadows, etc". Agreed with "Build ground materials and rocks": the lighting is LT's, and the materials take its terms through the GroundLight hooks `sunVis` and `bounce` (theirs, PR 1139).

## What landed
- `renderer/src/gpu-shadow.ts`: one sun shadow picture round the eye (48 m, 1024²). Casters are drawn from the sun's side with an override material. Each texel keeps the highest reach toward the sun, picked by the depth test on a depth the caster writes from its own reach, because the stage's logarithmic depth does not suit an orthographic camera and float pictures blend only with an extension. The picture is fixed to the site's frame and redrawn only when the eye moves an eighth of its reach, the sun moves 0.05°, or the casters change. The penumbra grows with the gap between caster and ground, by the sun's disc. Note that three.js reads a drawn picture with v = 0 at its top on both backends.
- Casters: the rocks drawn as shapes (`GroundGpu.casters`) and the lander. Receivers: the ground and rocks (through the hooks) and the lander's hull.
- Bounce: sunlight off level ground at the near patch's mean reflectance, seen by (1 − n_z)/2. Fudge row `LT2-bounce-and-cast-shadows`.
- Auto's iris mark (Alex, 9 Dec: "some sort of indication... that the iris is opening up in auto mode"): beside the Show chip, it says "Auto · N stops brighter than your eye" once N passes 2. Pressing it switches to Human eye.
- The magical camera's honest numbers (Alex, 9 Dec, "you know those numbers are dark"): auto's range is no longer a real camera's (AUTO_RANGE 2^40 guards only a black frame). `settingsFor` splits the time: shutter from 1/8000 to 30 s, then ISO rises, and under 1/8000 s the iris closes. The plate says the result: "f/1 386 · ISO 100", "f/8 · ISO 4 000 000".

## Seen
Headless WebGL2: the lander's shadow on Mars at midday and dusk (`sse4/handover-screens/LT2-screens/`). The PC shots are owed.

## Not done
Lamps casting shadows, caves' enclosed light, cascades past 48 m, built things as casters.
