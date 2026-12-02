# Y5d: the sky's dome, the band and the galaxies behind True

Sky backdrop design (`design/SSE4-sky-backdrop-design.md`) section 3 item 3 and section 4. Builder "Build the shared
starfield backdrop", 2 Dec 2026.

## Measured first (wasm in Node, cloud machine, universe g3, the Sun's place)
| Read | Time | Reply |
|---|---|---|
| `sky_glow` to 6.5, B and V, nside 16 (3,072 pixels) | 5.1 s | 286 kB |
| `sky_glow` nside 32 | 12.5 s | 1.1 MB |
| galaxies only (`stars: false`) to 6.5, cold | 13.4 s (5 galaxies; the halo walk is the cost) | 9 kB |
| galaxies to 10, warm | 3.4 s (136 galaxies) | 189 kB |
| galaxies to 13, warm | 3.2 s (360 galaxies) | 499 kB |
| dome bake, 512 by 256 | 0.22 s | 1 MB on the GPU (half floats) |

Whole light from the Sun's place: the glow (stars past 6.5) V −5.42, the kept stars V −4.31, the galaxies to 10 about a
thousandth of the glow's light.

## What was built
- **The store** (`ui-contract/src/sky-store.ts`) reads the dome's facts after the stars are whole, only for a view that
  asks (`dome: true`): the glow at the same place and limit (so no star is counted twice), then the galaxies to 10.
  Kept with the stars, counted in the picture budget; a system seen from the Sun's place shares the Sun's dome.
  `untilDome` for a view that waits for it all.
- **The bake** (`renderer/src/sky-dome.ts`): an equirectangular picture laid out as three.js's sphere lays its UVs, in
  the stars' units (π · share per steradian), tinted by each pixel's B − V. Each galaxy is an elliptical Gaussian with
  its half-light radius, axis ratio and position angle, normalised over the texels it covers. Cached per kept sky and
  frame.
- **The draw** (`gpu.ts`): one sphere behind the stars, half-float texture scaled by its brightest texel. As the eye
  sees, the dome gets the stars' gain (1) and is as faint as it is; at a long exposure it gets its own (`domeGain`: the
  brightest hundredth of the sky at a tenth of white). It eases in from when its glow arrived (`adaptingWeights().dome`),
  so the band comes last. Fudge row "The sky's dome behind True (Y5d)".
- Tests (`renderer/test/sky-dome.test.ts`): the texels cover the sky once; the dome keeps the glow's whole light within
  2%; the band lies on the galactic plane; a galaxy's light lands where it is seen and is kept whole; the dome eases in
  and settles; the store reads stars, glow, then galaxies once; the long gain. The two light tests were seen to go red
  with the normalisation and the π removed.

## Seen in the browser (headless Chromium, WebGL2, Sol in True, Long exposure)
The reads came in order (stars to 4, to 6.5, glow at 13 s, galaxies at 17 s), and the dome draws behind the stars.
**Finding:** the kernel's glow is flat. From the Sun's place it spans 22.6 to 24.4 mag per square arcsecond, plane to
pole, where the measured Milky Way's starlight spans roughly three magnitudes (Leinert et al. 1998), so the band reads
as a warm haze rather than a band. That is the glow model's (Y3), not the picture's; the dome draws what it is given.
Shots: `sse4/handover-screens/Y5d-screens/`.

## Not done
- Nebulae (`read_nebulae`) and Y3's vantage cache folded in.
- The dome waits behind the surfaces read while a GM's worlds load (SystemChart's `skyUpTo`), which in the cloud means
  minutes; the craters builder's `reading.inView` lets it go as soon as the worlds in view are drawn.
- A satellite galaxy checked against Galaxies nearby (the test in design section 4) needs a kernel fixture.
