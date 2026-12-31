# DL12: a world's ground is laid on the graphics card

Outside contribution, 30 Dec 2026. Drawing only: no fact, no golden, no Rust. The baked globe of Earth keeps every byte of its colour; its relief changes by rounding.

## What changed
A world's globe is baked from six face pictures, laid from the kernel's tiles. Each time finer tiles came, the processor spread them (and the coarse ones, with their rough edges) over the faces, then copied all six into an atlas for the bake.

- `lay-faces-gpu.ts` (new) draws the tiles into the atlas as squares, coarse first, with the same spreading and the same edge noise.
- `texture-ladder.ts`: `composeFaces` now colours and stains each tile's samples and stops there. A tile's samples are kept with its face, so each is coloured once. A tile wholly under finer ones is left out.
- A face's `rgba` and `height_m` are laid on the processor only when something reads them, a texel at a time (`layer`, the shader's twin). The flat map does; the globe does not.
- Heights go through the atlas in 24 bits, a millimetre on Earth, so no float target is needed.

## Evidence
- `ladder-gpu.e2e.mjs`, "tiles laid": tiles of three levels with every kind of edge, 30,720 texels, on WebGL2 and WebGPU: no texel on the wrong side of a rough edge, none wrongly wet or dry, 12 numbers off by one level, heights within 0.4 mm of 8 km.
- The processor's own faces and flat map on Earth's 46 tiles: the same bytes as before.
- The baked globe, main against this, Earth at 512 texels a face, WebGL2 and WebGPU, with 46 tiles and with six: every byte of the colour cube is the same; about 20 of the relief cube's 6.3 million numbers differ, each by 0.0005.
- In the app, Earth in True: seven pictures at rest, four of main and three with DL10 to DL12. The cloud edges fall in one of three ways from run to run, and one of main's pictures is the same to the pixel as one of ours.
- The atlas against the processor's faces, 2.36 million texels of Earth: with all 46 tiles, no colour differs; with coarse tiles showing, 9 texels are off by one level. Heights within 2 mm.

## Timings
Apple M1 Pro, 16 GB, macOS, Chromium on the graphics card (WebGPU), Earth's own tiles of 256 samples, on main 8ec02bc3f. Time from the tiles to the finished globe, and the longest the bake held the page:

| | Before | After | Held before | Held after |
|---|---|---|---|---|
| first six tiles | 92 ms | 67 ms | 3 ms | 3 ms |
| 30 tiles | 475 ms | 247 ms | 4 ms | 5 ms |
| four finer tiles on a face | 209 ms | 58 ms | 12 ms | 4 ms |
| four more | 69 ms | 60 ms | 9 ms | 4 ms |

What is left is mostly colouring the samples.

The flat map is slower: it now lays the texels it reads, so its first drawing takes 110 ms instead of 38 and each later batch of tiles 115 ms instead of 91.

## Not done
Colouring and staining the samples stays on the processor: it is the ui-contract's own code, shared with the other globes.

## Checks
On main 8ec02bc3f, macOS, with DL10, DL11 and DL12 together:
- `scripts/check.sh`: 3,145 Rust tests pass, none fail, 37 ignored. `build-galaxy-light-blocks.py --check` and `build-shade-blocks.py --check` fail on this Mac on plain main too; every other script check passes.
- `ui:check` passes on each branch, `ui:test` (3,202) and `npm test` (11) on the three together.
- Browser tests in Chromium with True off: 140 of 143. `making`, `stand-over` and `ladder-gpu`'s "launch" shader fail the same way on plain main on this Mac. `foam` and `switchboard` failed once in the full run and passed when run again. `listen` was not run: it asks for the microphone.
- With True, on the graphics card: `earth-spin`, `picture-sizes`, `globe` and `body-pictures` pass.

## Joined to main, 30 Dec 2026
Joined on top of L7o (PR 1492), which reads over a face's edge into the next one. Changed on the way:
- The edge noise is one shader function. Written out in place it made a WebGL shader of 98,000 characters, and Direct3D holds every page while it builds a long one; it is now 32,000. The picture is the same. `ladder-gpu.e2e.mjs` holds the length to 45,000 (red on the version before).
- `sampleFaces` asks for each texel once instead of once a colour, so the flat map draws about as fast as before DL12 (0.35 to 0.55 s at 1024 wide on a shared cloud machine, both ways), its bytes unchanged.
