# UR4a: the Grand Zoom's upper levels in one picture

First piece of UR4 (design `handover/design/SSE4-one-render-engine-design.md`; the rule is its section 0). Alex, 31 Dec 2026:
"We should never have more than 1 copy of a susyem. One set of perfromnace stuff", "One time axis. One space axis. All
driving one render engine".

**What changed.** The cosmic web, the galaxies nearby, our galaxy and its stars used to be separate pictures laid over one
another and faded by the page. They are now light in one picture: one renderer, one camera distance, one exposure, one
quality control, one finish (`renderer/src/stage/shared.ts`). Players' screens play the same journey, so they have it too.

- `createSharedPicture` owns the canvas and the device. A level joins with `createStage({ shared: seat })` and gives its scene
  as before; its `share()` says how much of its light is in and in what order. A level not ready is drawn once at no light so
  that its shaders are made before it is wanted.
- The galaxies nearby are real 3D light (`renderer/src/galaxies-far.ts`): each is soft emitters by its quick type, at its
  own size, tilt, colour and light. They slide from the web's places to the sky's as the web hands over, so a spot followed by
  eye is the galaxy it becomes. Fudges UR4-galaxies-nearby-in-3d, UR4-galaxies-slide and UR4-web-sinks.
- **No picture waits for the kernel** (design section 0, rule 4). Going early, the zoom no longer stops before a level that is
  still being read: the level above stays, a line says what is being read, and the level comes up when it is in. A film still
  holds. The zoom still holds before the chart room's own screens (System and below), until UR6 moves them in.

**Deleted.** The page's fades and masks between these levels, their own canvases and renderers in the journey, the journey's
half of `Nearby.svelte` (its circles, its type pictures there and its camera), `nearbyAim`, `passingLight`.

**Measured** (before is main 6c03efff; after is the same with this in it):

| | Before | After |
|---|---|---|
| Drawing surfaces, so renderers, in the Grand Zoom above the system | 4 | 1 |
| Page code (all `.js` in `packages/shell/dist` but the kernel's), bytes | 11,487,593 | 11,497,249 (9,656 more) |
| Engine file | no Rust changed | the same |

The page has not shrunk yet: the levels' own screens still carry what this replaces in the journey.

**Looked at**, in software (WebGL2, 560 by 460), every second from the web to the system: pictures in project files
`sse4/handover-screens/UR4a-screens/`. The bright upright streak beside our galaxy at 200,000 light years across is not a fault
of the drawing: it is its largest companion (50 kpc out, half its light within about 2.5 kpc), whose disc is edge on to this view to
within half a degree and a third as far from the eye as our galaxy. The kernel's own tilt for it is in the
`one-companion-spin` patch waiting for the core lane.

**Traps**
- A waiter asked before a frame is answered by that frame. Asked each frame instead, a level whose inputs changed every
  quarter second was never ready.
- Give the shared camera's middle as one unchanging array while it has not moved, for the same reason.
- `colourOutside` for a galaxy's colour here, never `b_v`: `b_v` is reddened by our own dust.

**Not looked at:** a real graphics card, a phone, WebGPU. `journey` is in the PC's True list (`tests/ui/pc-true.json`).

**Next:** the Web, Galaxies nearby and Galaxy screens themselves on the one picture, with the wheel crossing from one to the
next both ways, for the GM and the players. That is where the page shrinks: `galaxyTypePicture` and each screen's own
renderer go.

**Mended 1 Jan 2027** after the film's first look on the PC: the web's galaxies stood as white dots on our galaxy's disc, its dark lanes
too. Only clouds with dust among them are drawn in layers; all other light was drawn after them. A wider level with no dust of its own
is now drawn first (`LightCloud.behind`, `stage/shared.ts`), so the disc's dust dims it. Unit tested; to be looked at on the PC.

**Mended 1 Jan 2027, the web's glow halving in one frame** (1.69 s into the film on the PC, 21.3 to 12.3 of 255). The web by its light is
no long exposure's print; the galaxies nearby are. The print's harder contrast came in whole with their first trace of light. The print
now comes in as far as the levels printed so are up (`FinishFrame.print`, `sharedFinish`); once one is all there nothing has changed.
Measured with `out-and-in.mjs` at 480 by 270 in software: 24.3 to 12.0 before; after, no step over 0.2 from 1.6 to 1.9 s. Unit tested.

**Mended 1 Jan 2027, the web's galaxies as dots over our disc** (9 to 11 s of the film, measured on the PC at 4K). Each was drawn at the
web's own exposure, set for its faint glow, about three times brighter than the disc it shone through. Over the disc they are now at the
disc's exposure, as in a composite photograph (`LightCloud.veil`, fudge UR6-sky-over-a-disc). Tried first and dropped: all of them at the
disc's exposure, which emptied the sky in 0.3 s. At full quality, in software, the sky round the disc is the same to one part in 255.
Compare two builds with `out-and-in.mjs --quality full`: left to itself the quality setting drew one at a lower size, with larger dots.
