# DL10: a ring's light is worked out on the graphics card

Outside contribution, 30 Dec 2026. Drawing only: no fact, no golden, no Rust. True view's rings change by rounding, at most half a level in 255.

## What changed
- `ring-look-gpu.ts` (new): the sums of `ringLook` (rings.ts) for each pixel, from one small texture of the ring's rows (colour, dust, depth) that is sent once.
- `rings.ts`: the angles are split out as `ringAngles`; `ringLook` keeps its sums and stays as the processor twin the shader is held to.
- `gpu.ts`: the ring's 32 kB picture was made and sent again each time an angle had moved by 0.1°. Now five numbers are sent, every frame, so the light no longer moves in steps.

## Evidence
`tests/ui/ladder-gpu.e2e.mjs`, "ring light": shader against `ringLook` along the ring, lit and unlit side: within 0.50 levels of 255 on WebGL2 and WebGPU, which is the rounding of the old picture itself. Limit 0.6.

## Timings
Apple M1 Pro, 16 GB, macOS. A ring of 8,192 rows cost 0.61 ms of processor time and a 32 kB upload on each frame its angle moved. Now neither. A small gain on this machine.

## Checks
On main 8ec02bc3f, macOS, with DL10, DL11 and DL12 together:
- `scripts/check.sh`: 3,145 Rust tests pass, none fail, 37 ignored. `build-galaxy-light-blocks.py --check` and `build-shade-blocks.py --check` fail on this Mac on plain main too; every other script check passes.
- `ui:check` passes on each branch, `ui:test` (3,202) and `npm test` (11) on the three together.
- Browser tests in Chromium with True off: 140 of 143. `making`, `stand-over` and `ladder-gpu`'s "launch" shader fail the same way on plain main on this Mac. `foam` and `switchboard` failed once in the full run and passed when run again. `listen` was not run: it asks for the microphone.
- With True, on the graphics card: `earth-spin`, `picture-sizes`, `globe` and `body-pictures` pass.
