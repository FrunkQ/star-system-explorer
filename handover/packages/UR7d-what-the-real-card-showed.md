# UR7d: what the real card showed of the way down and up

2 Jan 2027, thread "Put every level on one engine". After UR7 and UR7c. The RTX 4070 drew the trip from orbit to Mars's ground and back,
twice each, on WebGPU and WebGL2, in True and Wireframe: no blank frames, 60 frames a second. It showed four faults.

- **The first way up in True on WebGPU was a cut.** The view was asked for a picture of itself while a shader it had just come to need was
  being built, and had none to give. `hold(to, go)` now waits for one, up to 4 s, before the level changes.
- **On a first visit Mars had a blue sky and a pale pink ground.** That was the plain picture that stands in while True's shaders are built: its sky was
  one blue for every world. It now takes its few colours from the world's own air (`fewColours` in `ground-air.ts`: the sky low and high, the
  light on the ground, what the air takes a metre), with True's exposure and tone.
- **A hard edge stood where the card had been**, as the picture held was only as wide as the view left. `cover` carries it on past its own edges,
  mirrored, to the edges of the view that comes.
- **On the second visit in True on WebGPU a straight-edged triangle of ground is missing**, showing sky, the same one each time and not on WebGL2. Cause not
  found; still open.

**A slowdown that came with UR6 (PR 1589).** A system view drawn off the page for a postcard was handed the one picture behind the levels, took it from
the screen and drew in that. It draws on a canvas of its own again (`photograph-view.ts`). The two ships' card in software: 20 to 31 s before,
14 to 18 s after, three runs each. `pack-systems.e2e.mjs` checks whose canvas it is. The cluster test's 25 s more is the test: it also wheels from
Galaxies nearby to our galaxy, the web and back (27 s here).

**Trap.** A view that has just been put on the page can have no size yet: `cover` leaves it alone, or the picture held spreads to the page's
corner and over the top bar.

**Checks.** `ground-air.test.ts` (the stand-in's colours on Mars and Earth). `wheel-to-ground` in True and `base-afloat`. The edge and the top bar were looked at in
software; the first fix can only be proved on WebGPU, on the PC, and has not been yet.
