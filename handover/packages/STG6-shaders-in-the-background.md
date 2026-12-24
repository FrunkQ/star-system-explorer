# STG6: True builds its shaders in the background, and ahead of time (23 Dec 2026)

Alex, 23 Dec: "True freezing other tabs is BAD. Can we do it lazily and update when ready. Also can we anticipate it may be
pressed and these can be worked out when nothing else on happening in a quiet side buffer."

## Why other tabs stopped

Every tab shares one GPU process. A shader program built in line holds that process until it is done, so each big program
of True stopped every other tab as well as the app.

## In the background (`stage/builds.ts`)

- A live frame hands its new programs to the browser's own background building (`createRenderPipelineAsync` on WebGPU,
  `KHR_parallel_shader_compile` on WebGL2). An object whose program is not ready is left out of that frame: the last
  picture stays, or a plain ball stands in, and the real one is swapped in when it is ready.
- The finish passes are tried into an 8 by 8 target first, so a pass that is not ready never clears the canvas.
- Bakes and one-shot pictures stay in line, since their answer is read at once. So do software GPUs (background building
  only queues there) and WebGL2 without the extension.
- A frame at rest that waits for a program is held, not counted as a move (`RestClock.held`), and a new bake keeps its
  material. Without that Jupiter's globe rebuilt its programs without end.
- A world is a plain ball, bare, until its ground is ready, then its ground, and its clouds and air as each is ready. The
  clouds' shadow waits for the clouds: alone it only darkens the ground. The ground keeps the last picture while a piece of itself is missing, so there are no holes.
- Two bakes asked for the same shaders again for each world, in line: a world's face (`texture-ladder-gpu.ts`, a pair a
  bake) and a giant's folds (`stirred-folds-gpu.ts`, one a read age, 1,400 lines). Each now has one material, and a bake
  changes the textures and numbers it reads.

## Ahead of time (`stage/warm*.ts`)

- Once the page has been quiet for three seconds (no press, key or wheel, tab in front), a worker with a device of its own
  draws a small made-up True scene off screen, one piece at a time: system, world, globe, ground (at the device's size and
  the one under it). The browser keeps built shaders by their source, so the app's own True finds them ready.
- Once a page; never on a software GPU, with the "2D canvas" quality, or with the browser's save-data setting.
- `data-true-prepared` on the page says when it is finished and how long each piece took.

## The rule this needs

A shader is found ready only if its source is the same to the letter:

- No number that belongs to one world or one draw is written into a shader. The air shell held its top, scale height and
  haze, and the folds their radius and age. They are uniforms now.
- A placeholder texture is made like the one it stands for. On WebGPU three.js writes another read for a texture that is
  not smoothed, so a world without rings (`gpu-shade.ts` `blank`) had other source than one with. WebGL's source hides
  this: compare on WebGPU. The cloud's Chromium has it with `--enable-unsafe-webgpu --use-webgpu-adapter=swiftshader`.
- To check a change: `node tests/ui/tab-stall.mjs --channel chrome --prepared --missed out.json`. `new_big` counts the
  shaders over 250 lines a step asked for that were neither prepared nor built before.

Not prepared: a giant's stirred face drawn on the GPU (558 lines), the aurora over the ground (281), the galaxy's light
clouds (255) and the off-screen programs that stir a giant's cloud. All are small or run off the picture.

## Measured (AC-ProArt, RTX 4070, installed Chrome on WebGPU)

Another tab's longest stop while the step ran, ms, before any of this and with shaders built in the background:

| Step | Before | After |
|---|---|---|
| opening the Solar System | 2,799 | 227 |
| Earth | 2,800 | 0 |
| Earth's globe | 2,593 | 107 |
| ground | 3,519 | 110 |

On a later evening the same PC gave gaps of 200 to 600 ms in most steps, with old and new builds alike and in steps that
built nothing. Cause not found; compare only runs of one evening.

The time until Earth's big shader (5,033 lines) was ready, prepared: 269 ms, against 1,981 ms where the browser could not
reuse it. Earth's globe (5,030 lines): 234 against 2,467 ms. A private window (Playwright's own) does not share built
shaders between a page and a worker, so measure the preparing in a normal profile. Saturn's (5,061 lines) took 2.8 s
though its source was prepared; not explained.
