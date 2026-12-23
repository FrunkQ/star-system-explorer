# JB4: the quick still

Design: `handover/design/SSE4-jet-barriers-design.md` (track JB), sections 5.5, 5.6 and 8. Profile it starts from: `sse4/handover-screens/JB1-screens/jb5-breakdown.md` in project files (Jupiter 191 s on AC-ProArt's RTX 4070: 6,167 one-step draws a leg, each about 7 ms of GPU work, a 5 ms texel read back and a frame wait; 12.5 s building the shader three times over). Files: the renderer's `stirred-*.ts` only. The kernel's side (stir horizon, read ages, mixed face) is JB3, built by the thread "Make stirred giant clouds keep bands, fast".

## What changed

- **Pacing on the GPU's done signal.** Draws go in batches sized to 8 ms of the GPU's time, two batches in flight, each waited on by `onSubmittedWorkDone` (WebGPU) or a fence (WebGL2). No texel is read back and no frame is waited for until the end. The view's frames slip in between batches.
- **One shader a session.** Every number of the table is a uniform and every table a texture refilled for each still (`carryProgram().load`), and the state textures are swapped between draws, so the leg, restart and read shaders are built once per renderer, not three times per still.
- **One path through the read ages.** A pixel is carried along one path, leg by leg, through each of its read ages: the kernel's K ages to the stir horizon once JB3's table carries `stir_horizon_days`, `read_ages_days`, `read_weights` and `old_weight` (stirred-carry.ts `readsOf`), else today's two generations. Every leg steps in the step of the place the path set out from (`sourcePlaces`, the processor twin, does the same).
- **The still** (`composeStill`) weighs K reads by their shares and reads the share older than the horizon from the mixed face at the last read place (design 5.3; until the mixed face is passed in, from the face itself). It can also read places carried on a coarser grid (`path`), each picture pixel taking its offset between the grid's four nearest.
- **Steps a draw** can be written out several to a draw (`steps`). Measured slower (below), so the runner uses one.

## Measured (AC-ProArt, 1 Dec)

A bench page (kept in project files, `sse4/handover-screens/JB4-screens/bench/`, not in the repo) on the kernel's fixture tables for Jupiter, Saturn and Neptune (`carry_table` at day 1000), the horizon filled in by the design's hand values (Jupiter 16 days, Saturn 60, Neptune 26) and three read ages at the middles of three slices, until JB3 lands. Times are the carrying from the packed table to the read places; packing (0.1 s) and composing (0.1 to 0.5 s) come on top.

| Case | RTX 4070, WebGPU | Radeon 890M, WebGPU | RTX 4070, WebGL2 |
|---|---|---|---|
| Jupiter, two generations (today's path, new pacing) | 63.3 s (was 191 s) | | |
| Jupiter, 16-day horizon, 1024 × 512 | **7.9 s** (2.4 s building the shader) | **8.8 s** | 18.5 s (13.7 s building) |
| Jupiter, same, steps 2 / 4 a draw | 22.8 s / 66.5 s (building 11.1 s / 42.2 s) | | |
| Jupiter, 16-day horizon, 512 × 256 paths | **4.2 s** | **4.4 s** | 18.3 s (15.9 s building) |
| Saturn, 60-day horizon, 1024 / 512 | 15.0 s / 5.7 s | | |
| Neptune, 26-day horizon / two generations | 5.4 s / 5.0 s | | |

The worst gap between the page's own frames while carrying was 50 to 130 ms (388 ms with four steps a draw).

Against the bar (5 s desktop, 10 s laptop, 15 s phone): the laptop's 10 s is met at full size on Jupiter; the desktop's 5 s only on the 512-wide path grid, or at full size once the shader is already built (later stills), and Saturn needs the coarser grid on both. JB3's horizon came out shorter than the hand value on Jupiter (13.1 days), which brings these down by about a fifth. WebGL2 is held back by building the shader (ANGLE's D3D compiler), which now happens once a session.

## Tried and dropped

- **A step of each pixel's own** (design 5.5, "a step from what is near"): the kernel's three limits (a quarter of the shear's turning, an eighth of the quickest eddy's turn, a sixteenth of each storm's) taken where the path is, with the window a path can move in a step. On the three giants it takes 0.43 to 0.46 of the kernel's steps on average, but the worst pixel still needs the global count, so the draws don't fall, and the kernel's limits are not an accuracy rule away from the shear: on the Neptune patch cloud landed up to 245 km from the kernel's reference (fixed steps: 5 km). Dropped; the draft is not in the tree.
- **Several steps a draw**: the shader grows with each, and building it grows faster than the draws save (above).

## Checks

| Check | Result |
|---|---|
| Processor twin and kernel: winds, ages, places (stirred-carry.test.ts) | unchanged, pass |
| JB3's tables filed: every band read at the kernel's ages, legs stepped in turn (stirred-pack.test.ts) | pass; red with the legs not taken in turn |
| Still: K reads weighed by their shares, the old share from the mixed face (stirred-still.test.ts) | pass; red with the old share left out |
| Still on a half-size path grid: a still wind gives the face, a pixel's shift a pixel's (stirred-still.test.ts) | pass, to the bit against the full grid; red with the offsets dropped |
| GPU against the twin, two generations and read to the horizon (after Saturn's still on the same kept shader), WebGL2 on SwiftShader (tests/ui/stirred-gpu.e2e.mjs) | every read within a pixel of the 1024 face (152 km on Neptune), the first within a tenth: see below; red by thousands of kilometres with the date a day off |

The GPU check's bounds were a quarter pixel for every read and 2 km for the first. They sit inside float32 drift: with the table's numbers made uniforms (so the shader is kept), the same cell moved from 36 to 41 km and the first read from 1.96 to 2.08 km, and today's code already fails the quarter pixel on the RTX 4070 itself (cell 22: 41.7 km on WebGL2, 45.0 km on WebGPU, AC-ProArt 1 Dec). They are now the design's own JB4 bound (section 8: within a pixel), a tenth of it for the first read. Alex was asked (decision card, 1 Dec); this PR waits on his answer before merging.

## Not done here

- The mixed face and the horizon fields come from JB3; the runner takes the mixed face as `stirFace`'s fourth argument once `mixed-face.ts` exists, and true-air.ts's hook passes it (that thread's file).
- Whether the runner uses the 512-wide path grid on some devices (the design's tier question) is left until the side-by-side with the shader folds (JB6).

## One wind a draw (23 Dec 2026)

- `globe.e2e` went red on the PC on every pull request and on main: the carrying's shader held a whole Runge-Kutta step, so
  the wind was written out four times (17,800 lines), and Chromium on Windows took 92 s to build it on WebGL2. A page closed
  while it was building stopped every other page of that browser from drawing until the build was done.
- Each draw now takes one wind, a quarter of a step, and keeps the place, the winds summed so far and the last wind in
  float textures: 4,972 lines. The sums are the same: `stirred-gpu.e2e` gives the same worst distances as before (0.22 and
  77.87 km, 0.31 and 316.02 km on SwiftShader). There are four times as many draws, each a quarter of the work.
- A draw writes two float targets at most. Three (48 bytes a pixel) work on WebGL2, but WebGPU allows 32 unless asked for
  more, and Chrome refused them. The cloud has no WebGPU, so try any change here in a real Chrome.
- Two outputs that share a wind get it written out once each (three times in the first try). Work both out in one function
  and hand the second over in a `property`.
- The restart draw and the "steps a draw" option are gone: the count of steps done is a uniform, the same for every pixel.
