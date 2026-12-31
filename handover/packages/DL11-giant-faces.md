# DL11: a stirred giant's picture is laid on the graphics card

Outside contribution, 30 Dec 2026. Drawing only: no fact, no golden, no Rust. Stirred giants in True view change by at most one level in 255.

## What changed
The graphics card already worked out where each pixel's cloud is read (stirred-folds-gpu.ts, stirred-gpu.ts). Those places were read back and the picture was laid from them on the processor, in a worker.

- `giant-picture-gpu.ts` (new) lays it: the folds' picture (`drawFrom`) and the traced still's (`composeStill`), the same sums at every pixel.
- `stirred-folds.ts`: the face without its storms is made in page slices, and `stormRate` asks a storm's latitude before working out the pixel's direction. Same answers.
- `stirred-still.ts`: `levelSheet` puts the face's levels on one sheet.
- `composeFolds` and its worker step are gone. `drawFrom` and `composeStill` stay as the processor twins; `drawFrom` is also what is used if the card fails.

## Evidence
`stirred-folds.e2e.mjs` and `stirred-gpu.e2e.mjs`, the card's picture against the processor's, on WebGL2 and WebGPU:

| | Off by one level | Off by more |
|---|---|---|
| folds, 64 × 32 | none | none |
| folds, 1024 × 512 | 0.01 to 0.02% of numbers | none |
| still, 1024 × 512 | 14 to 16% of numbers | none |

The still differs more often because its levels are now kept as whole numbers.

## Timings
Apple M1 Pro, 16 GB, macOS, Chromium on the graphics card, 1024 × 512, three reads. Time until the picture is ready:

| | Before | After |
|---|---|---|
| folds, WebGPU | 2,961 ms | 384 ms |
| folds, WebGL2 | 3,009 ms | 434 ms |
| traced still, WebGPU | 582 ms | 47 ms |
| traced still, WebGL2 | 546 ms | 51 ms |

## Not done
The mixed face (0.21 s) and the giant's fine detail (0.13 s) stay on the processor: both are already in a worker.

## Checks
On main 8ec02bc3f, macOS, with DL10, DL11 and DL12 together:
- `scripts/check.sh`: 3,145 Rust tests pass, none fail, 37 ignored. `build-galaxy-light-blocks.py --check` and `build-shade-blocks.py --check` fail on this Mac on plain main too; every other script check passes.
- `ui:check` passes on each branch, `ui:test` (3,202) and `npm test` (11) on the three together.
- Browser tests in Chromium with True off: 140 of 143. `making`, `stand-over` and `ladder-gpu`'s "launch" shader fail the same way on plain main on this Mac. `foam` and `switchboard` failed once in the full run and passed when run again. `listen` was not run: it asks for the microphone.
- With True, on the graphics card: `earth-spin`, `picture-sizes`, `globe` and `body-pictures` pass.
