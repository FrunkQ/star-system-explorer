# UR7: the ground is drawn by the one renderer, and the way back up is the way down in reverse

2 Jan 2027, thread "Put every level on one engine". After UR6. Design sections 0, 18.1, 27.

**What it does.** On the GM's screen the ground no longer has a renderer, a canvas and a set of performance settings running beside
the ones above it. One renderer and one canvas draw every level from the web to the ground, in True and Wireframe.

- **Two kinds of drawing, one device.** Worlds and sky are drawn with plain depth, the ground with logarithmic depth. three.js reads
  `logarithmicDepthBuffer` only as it builds a shader, and keeps the shaders it built by `contextNode.id`, so each side takes its
  turn with a context node of its own (`sceneTurn`, `stage/device.ts`): neither is ever handed a shader built for the other.
  `worldsOn` (`gpu.ts`) is the world layer on a device somebody else opened.
- **The ground is a layer in the shared picture.** `createSharedPicture` takes a part with `drawLayer` and no `frame`, in front
  (`stage/shared.ts`). While it is up it is the whole picture. The worlds' memory is given back after 20 s on the ground
  (`WORLDS_KEPT_MS`) and built again on the way up. The ground keeps its own recipe of what to leave out, since what there is to
  leave out of it is not what there is in space; one meter of the card's time works both.
- **Back up.** The wheel at the top of the hover goes over to orbit with the last picture of the ground held over the page until the
  world is drawn, over the place it was left from, then fades (`LevelPicture.hold("system")`). It was a cut. Nothing is chosen on the way,
  so no card comes up under the hand (`Arrive.back.chosen`).
- **The light meets at the join by height**, not by a timed opening: at the top the ground is drawn at orbit's exposure, and the
  camera opens to its own reading by an eighth of that height (fudge UR7-opening, rewritten).
- **Wireframe and Vector go down too.** They stopped at orbit. Whether a world has ground is asked as the camera nears it, so the
  wheel stops over a giant's clouds.

**Checks.** `ground-trip.mjs` is the trip, from the Solar System to the ground of Mars and back up: one canvas all the way, no blank
frame either way, no card. `wheel-to-ground.e2e.mjs` runs it in True (the PC's list), `local-galaxy.e2e.mjs` in Wireframe (the cloud).
Pictures: project files `sse4/handover-screens/UR7-screens/`.

**Page size.** Level: 7,565,869 bytes of page code before, 7,569,124 after. The ground already used the same renderer code; what went
is the second device, canvas and meter running at once, not a second copy of the code.

**Traps**
- `reads(body)` is what the seat may see, not whether there is ground there: on the GM's seat it is true of a giant.
- A canvas moved or a renderer's state left changed by one turn shows in the other: tone mapping, output colour, clear colour and the
  sort functions are all saved and put back by `sceneTurn`.
- The shared stage's own host must hold the canvas the ground sits in, so film scripts that looked for `[data-surface] canvas[data-quality]`
  now find `[data-surface] [data-level-picture] canvas.gpu`.

**Not done.** Players' screens keep a picture each. Caves, ships and stations close up, the black hole's own page, the globe page,
the line-up and the star gallery still open a picture of their own. `runtime.ts` was looked at for removal
and stays: it already draws through the one stage (`createStage`), and the body cards, the Globe page and a player's orbit page
use it for a world by itself, with the 2D fallback where a browser has no 3D. Its governor can go when those three join a shared picture.

## UR7b: two textures freed in the ground's shaders

A stage may read 16 textures, WebGPU's own default, and the ground reached it with the stirred clouds and the sea's reflections in. Two
of the ground's textures were small tables. What each structure reflects is now the last row of the holes' picture (`REFLECT_ROW`,
`gpu-ground.ts`), which goes up only when the holes change. The levels' places, a few hundred numbers new every frame, are uniforms
(`uParams`). The ground goes from 14 textures a pixel to 12, and with the clouds and the sea from 16 to 14
(`tests/ui/texture-room/check.mjs`). Mars's ground in True, before against after, in software: no channel of any pixel differs by more than 1 in 255.
Next to share, if room is needed: nothing else is small; the heights, the look, the recipe and the two kits are of different kinds and sizes.
