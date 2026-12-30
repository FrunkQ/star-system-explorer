# DL4: the sky's picture adds up torn galaxies' strands on the graphics card

Outside contribution, 28 Dec 2026. **Changes the True views' sky** (the glow behind the stars), by at most 0.001 magnitude. Presentation only: no fact changes, no golden moves, no epoch.

## What was slow
The kernel's glow map (`sky_glow`) sums the starlight along 3,072 sight lines. At each of 96 steps it also reads the strands left by torn-apart galaxies (GH4): about 1,700 beads a step from the home place of a galaxy like ours, more from outside the disc. The strands took about four fifths of a map's time from the Sun's place, and more elsewhere.

They cannot be left out. Seen from the Sun's place they are under 2.1% of any pixel's light, but from high above the disc up to 43% and from its rim up to 63% (86% above the disc of a small galaxy). Nor does raising `leave_out` help there: at ten times today's share, those maps were 7 to 37% faster.

## What changed
- **Kernel**: `sky_glow` takes `strands_apart`. It then answers with the map without the strands, and with its own tables of them: each bead's place, inverse covariance and density, a box round each eight, and what one solar mass a cubic kiloparsec adds at each step of each pixel. They go as raw `f32` on the binary lane (OT2). The dust, the light mix and the smooth remains are still the kernel's.
- **Renderer**: `strand-light.ts` adds the beads up, a sight line a pixel, in one shader source for WebGPU and WebGL2, and reads the sums back.
- **Sky store**: asks for the strands apart where the renderer has a graphics card. With none (as in CI), or if the device drops a draw, it asks for the kernel's whole map as before.
- `settle-kit.ts`: its draw-and-read-back is now a function both use.

Without `strands_apart` the op answers as it did, to the byte. The shader's sums go into the kept sky's glow, which only pictures read; nothing goes back to the kernel. The Window's own glow reading is still the kernel's whole map.

The shader reads 4 textures (WebGPU allows a stage 16).

## Evidence
- Kernel, old against new in WASM: the whole map at three places, eight parts each: the same text.
- Rust, `the_strands_taken_apart_add_back_up`: the shader's sum done on the processor, added to the map without strands, is the map with every strand read, within 0.2%, at the Sun and high above the disc.
- Browser, `tests/ui/strand-light.e2e.mjs`: the shader against the same sum in float64, on WebGL2 and WebGPU: worst 1.1e-6.
- The kernel's own tables on the M1's GPU against the kernel's own whole map (universe `g3`, nside 16, B and V, all 3,072 pixels):

| Seen from | Worst pixel | Mean | Strands' largest share of a pixel |
|---|---|---|---|
| the Sun's place | 0.035% (0.0004 mag) | 0.023% | 2.1% |
| 12 kpc above the disc | 0.090% (0.0010 mag) | 0.060% | 42.6% |
| the rim, 22 kpc out | 0.090% (0.0010 mag) | 0.038% | 62.6% |

WebGPU and WebGL2 agree to every digit shown. The shader's map is the brighter one: the kernel's leaves out the faintest strands, up to 1% of a pixel (`leave_out`), and the shader reads them all.

## Timings
Apple M1 Pro, 16 GB, macOS, optimised WASM kernel in Node 26, Chromium 153 for the shader, idle machine. The kernel's columns for the Sun's place and the rim are on main 5f9c01f13; the rest was measured on main a24166939. A map is asked in eight parts; a click or an edit waits for one part at most.

| One map (nside 16) | Kernel before | Kernel after | Shader | Longest part, before | after |
|---|---|---|---|---|---|
| the Sun's place | 14.8 s | 2.2 s | 0.8 s | 2.7 s | 0.3 s |
| above the disc | 45.9 s | 2.2 s | 0.5 s | 5.8 s | 0.3 s |
| the rim | 31.6 s | 2.2 s | 0.5 s | 4.0 s | 0.3 s |

The shader's time is mostly filling textures and reading back. The first map's includes building the shader (0.3 s).

## Found on the way
From the rim one sight line meets about 600,000 bead steps. Summed by one fragment, that held the GPU past 80 ms, and the driver dropped the draw without an error and read back noughts, on WebGPU and WebGL2 alike. So a part is drawn as a pixel a column and 32 boxes a row, and the rows are added up on the page. The shader also writes a 1 beside each sum, so a dropped draw is seen and the kernel's map used.

## Not checked
Only an M1 Pro's GPU was measured. Weaker cards should be looked at: each part is about 250 million bead steps at the worst place.

## Checks
On main 5f9c01f13, macOS, with DL1 and DL3 to DL8 together (DL2 was dropped: main now does the same):
- `cargo fmt --check`, clippy and `cargo test --workspace` pass (2,911 passed, 33 ignored).
- 58 of the 60 script checks run from `scripts/check.sh` pass. `build-galaxy-light-blocks.py --check` and `build-shade-blocks.py --check` fail on this Mac on plain main too.
- The harness in Node and Chromium 153: 380 of 380 answers identical to native. The kernel is 22.18 MiB.
- Main's browser kernel against the joined one: five flight plans, the sky's whole glow map from two places and eight asks of a 100 Mpc cube answer with the same text.
- Typecheck, `ui:check`, `npm test` (10) and `ui:test` (2,876) pass.
- 126 of 128 browser tests pass in Chromium with True off. `stand-over` and `view-controls` time out, and do the same on plain main on this Mac. `listen` was not run: it asks for the microphone.
- Every shipped walk passes but jungle-drop, which stops at its step "land" on plain main too.
- By itself on that main, this change compiles; its own full run is CI's.
- In the app itself, on main a24166939 and the M1's graphics card (WebGPU), a moon seen in True: all eight parts of the glow came the new way. From the first ask to the last took 2.8 s, against 12.9 s on main. Against main's picture, 2% of the view's pixels differ, each by one level in 255. The browser test in-space passes with True on.

## Joined to main, 30 Dec 2026
One conflict, two `use` lines in `crates/sse-sky/src/glow.rs`: both are kept.

Timed on Alex's PC (Chrome 159, optimised WASM kernel, universe `g3`, nside 16, eight parts), on both of its graphics chips. This answers "Not checked" for these two:

| One map | Kernel, whole | Kernel, strands apart | Shader, RTX 4070 laptop | Shader, built-in Radeon 890M |
|---|---|---|---|---|
| the Sun's place | 16.2 s | 2.6 s | 0.16 to 0.34 s | 0.19 to 0.36 s |
| above the disc | 39.4 s | 2.0 s | 0.16 to 0.29 s | 0.19 to 0.29 s |
| the rim | 34.9 s | 2.0 s | 0.14 to 0.29 s | 0.19 to 0.29 s |

No draw was dropped, on WebGPU or WebGL2. The worst pixel is 0.0015 magnitude off the kernel's own map (the rim, a little over the 0.001 said above); the mean is under 0.0004. The page's frames held at about 20 ms, apart from one gap of 58 to 135 ms the first time each way of drawing was used, probably while the shader was built. Phones are not measured.
