# JB6: a giant's folds by eddies acting in turn

Design: `handover/design/SSE4-jet-barriers-design.md` section 12. Alex, 1 Dec: "Maybe try the shader right away"; "Try them against each other - it would be lovely to see rolling clouds realtime if you advance time at the right speed and in time lapse flybys." Status rows: `handover/status/true-air.md`.

## What is built

- **Kernel**: the carry table gives `roll_days_per_second`, the clock's rolling rate (12.4): an eddy one deformation radius wide turns once in `stirring.roll_screen_s` (15 s) of screen time. Jupiter 0.78, Saturn 2.05, Neptune 3.65 days a second.
- **`packages/renderer/src/stirred-folds.ts`** (`Folds`): the processor version and the reference. Per pixel and read age: back along the row, then each eddy and storm acting within the age, latest born first, turns the place round its centre by Ω(r)·T·G. T is the closed form of its sin² strength over the overlap of its life with the age; it acts at the middle of that overlap, with the band's shear moving the place against the centre before and after (so dead eddies' folds draw out). Storms are elliptical: turned in their round frame and back. Turners are filed by degree of latitude (with a 4° margin) and the per-turner facts of each age are computed once.
- **Held jets and storms' shields** are each a distance from the eddy's centre beyond which it turns nothing, so every turn is a function of radius alone and keeps area. A first version shielded by the place's distance from a storm; that made the angle vary round the circle, which neither keeps area nor stays invertible, and the GPU and processor parted by up to 18,000 km at 3% of places near storms. Fixed; the two now agree within 3 km.
- **`stirred-folds-gpu.ts`**: the same sum as a TSL program, one draw per age in bands of rows (a software device's watchdog takes the context with a long draw), its intermediate values held as shader variables (without them the shader's expressions grow exponentially and the page runs out of memory compiling it). `composeFolds` lays the picture from the places as the processor does.
- **`stirred-folds-runner.ts`** builds a fold on an off-screen GPU of its own, or on the processor at 256 wide on a software device; keeps the time.
- **True**: `stirMode` reads `?stir=off|trace|folds|mixed` from the page's address, else the view's choice, else the default (off). With `folds`, the mixed face shows first and the folds settle over it.

## Checks (12.8)

| Check | Result |
|---|---|
| 1. With no eddies, a pixel reads its own row's drift only (as the carrying) | pass |
| 2. One eddy, no shear: the place reached is the carrying's within a tenth of a 1024-wide pixel (absolute) | pass, 1.7 km against 2,800 km moved; red (291 km) with the turn rate off by a tenth |
| 3. No cloud crosses a fully held core (absolute) | pass; red with the hold removed |
| 4. The map keeps area within 1% at 1,000 places | pass (3e-6, central differences at 1e-7°: the equator's rows stretch a place a thousandfold in 8 days, so coarser steps read the curvature, not a leak) |
| 5. Against the kernel's paths over the horizon, by band | not yet |
| 6. Same date, same places; a curl turns its eddy's way; the GPU matches the processor within a pixel | pass; GPU (WebGL2, software) within 2.9 km of the processor on Saturn (357 km pixel), none over |
| 7. Two frames apart at the rolling rate: fewer pixels change visibly than when the picture slides a pixel | pass (106 against 486 on a 256-wide face); red with the picture stepping a whole day; a half-day step passes, so it catches pops of more than about 20 frames only |

Check 7 first measured how far each pixel's source moved: on Saturn's equatorial rows that is about twenty times the wind's reach in a frame, as in any sheared flow, so it was replaced by what the eye sees.

## Cost

The processor version at 256 × 128 on the container: Jupiter 1.2 s (4,748 turners, at most 691 a degree), Saturn 0.41 s, Neptune 0.26 s. The design's estimate for the canvas tier ("a few milliseconds") is far too low on Jupiter. The GPU on a software device: 64 × 32 on Saturn in 2.5 s for three ages. Real-GPU times come from AC-ProArt in the side-by-side.

## AC-ProArt, 2 Dec (RTX 4070, WebGPU, 1024 x 512)

Folds drew a plain grey disc on all three giants. Cause: each band of rows is its own render pass, and WebGPU clears the
whole target at the start of a pass whatever the scissor, so every band wiped the ones before it and their places read
(0, 0). WebGL2 clears inside the scissor only, which is why the cloud's checks passed. Fixed by drawing the bands with
auto-clear off; a minimal two-band probe on SwiftShader's WebGPU showed the wipe with clearing on and none with it
off. The e2e now draws several bands on WebGPU too (SwiftShader's WebGPU runs out of memory on the full shader here,
so it skips in the cloud). GPU fold times: Jupiter 865 ms, Saturn 807 ms, Neptune 3.7 s with the first shader build.
The traced still now takes 6.7 s (Jupiter), 15.5 s (Saturn), 9.9 s (Neptune) after JB4. Mixed loses the Great Red
Spot; trace keeps its oval but pales its red. Every giant on the page is stirred, Neptune first, whichever is viewed.

## Not yet

- Check 5; the side-by-side on AC-ProArt (12.7) with the quick still's times; the clock running the folds every frame (today each date's fold is built once and kept); 12.3 steps 5 and 8 (fudge row "a giant's folds by eddies acting in turn").
- `tests/ui/stirred-folds.e2e.mjs` is not in CI: adding a job line is a CI change, for Alex.

## The shader's branches (30 Dec 2026)

`tests/ui/stirred-folds.e2e.mjs` took over 14 GB in its WebGPU half on software drawing and could lose GitHub's machine. The page had done nothing wrong at
run time: the software card builds the shader at its first draw, and needs steeply more memory for each branch inside the loop. three.js writes every `select` as an if
and an else, and the loop held some 70. The ones whose two sides are both finite are now worked out as numbers (`pick`), exactly. The test peaks at 0.5 GB,
takes 5 s, and its WebGPU half, which had been skipped as "not available", runs and gives WebGL2's figures (worst 0.10, 0.56 and 7.27 km by age, limit 357).
