# Y5b and Y5c part 1: one sky store, the stars' light from the kernel's magnitudes

Sky backdrop design (`design/SSE4-sky-backdrop-design.md`) section 4, packages Y5b and the first half of Y5c. Builder
thread "Build the shared starfield backdrop" (2 Dec 2026). Alex's go-ahead: "go on the starfields - we worked it out".

## Measured first (wasm, 2 Dec 2026)
`scripts/y5b-sky-timings.mjs` (a copy of `gz0-timings.mjs` with the sky's reads), universe `g3`, from the Sun's place,
cold read on a fresh kernel. Cloud machine, 4 cores. Node and headless Chromium run the same wasm.

| Read | Node | Chromium | Reply |
|---|---|---|---|
| Stars to 6.5 as the system's True asked before (galaxies on, objects) | 18.1 s (10.3 s warm) | 15.8 to 17.1 s | 4.1 MB |
| The same, galaxies off | 5.5 s | 5.2 to 5.6 s | 4.1 MB |
| Store step 1: stars to 4, columns (`points`) | 0.84 s | 0.8 to 0.9 s | 44 kB |
| Stars to 5, columns | 1.6 s | 1.5 s | 141 kB |
| Store step 2: stars to 6.5, columns, bands B, V, Ks | 5.6 s | 5.2 to 5.6 s | 775 kB |
| Glow, nside 8 / 16 / 32 | 2.1 / 4.0 / 11.5 s | 2.1 / 3.9 / 10.9 s | 72 kB / 286 kB / 1.1 MB |

The Chromium run with the CPU slowed four times (the phone stand-in) did not finish cleanly while other builds shared
the machine; AC-ProArt and a phone are still owed. What it says: two thirds of True's old first read was galaxies it
never drew; the star walk itself is about 5.5 s in wasm to the naked-eye limit and about 0.85 s to magnitude 4; the
reply was about 830 bytes a star and is now about 150 (Ks included). The kernel still does not keep its star walk
between reads; the store keeps the answer instead, so a place is read once a session.

## What was built
- **Kernel** (`crates/sse-kernel/src/sky.rs`, `protocol.rs`, `lib.rs`): `sky_from_here` takes `points: true`, the
  drawing form: `points` as columns (address, galactic direction, distance, light time, temperature, luminosity,
  double, pinned, Vega magnitude per band) in place of `stars`; `sun_mag`, the Sun's photosphere from 1 au in each
  band by the same blackbody sum (V −26.72 against −26.76 measured; B − V 0.65, as the Sun); `system_frame`, the observer system's drawn frame
  (the one `resolved_system` and the Window give). The object form is unchanged, so no golden moves. Test
  `the_sky_as_columns_is_the_same_stars_at_a_tenth_of_the_bytes` (cosmos.rs, beside the sky's other tests).
- **The store** (`ui-contract/src/sky-store.ts`): one `skyStore` for the page. Keyed by universe and system (or the
  Sun's place). Steps brightest first, 4 then 6.5, each a kernel fact, galaxies off; a view can ask only up to a step
  (`upTo`) and later for more. A read already going is shared. Systems with no place in the galaxy share one read of
  the Sun's sky. Memory only: eight places, oldest dropped, counted in the world pictures budget
  (`ui-contract/src/picture-memory.ts`, the budgets of the world pictures design 9A; WP builds on it).
- **One conversion** (`renderer/src/stars-behind.ts`): `skyLight` gives each star's light as 10^(−0.4 (V − V_sun)),
  tinted by the temperature its B − V reads as, worked once per kept sky. `starsBehind` (system True), `seenLights`
  (Land, the black hole) and `readKeptSky` (the Window and its sky panel) all read it. The two TypeScript inverse-square
  sums (`stars-behind.ts`, `night-sky.ts`) and the black hole's copy (`hole-sky.ts`) are gone. Test: one star is
  equally bright in system True, Land and behind the black hole (`renderer/test/stars-behind.test.ts`).
- **The fade** (`ui-contract/src/settle.ts` `eyeAdapts`, `stars-behind.ts` `adaptingWeights`): each step's stars ease
  up over 1.2 s from when it arrived, brightest first; a place already kept shows at once. The same rule fades Land's
  stars. Declared stand-in `sky.eye-fade` (seam), fudge row "The sky's stars fade up as each step arrives (Y5c)".
- **Views**: system True asks step 1 at once (no longer after every world's surface) and step 2 when the worlds'
  faces are read; the system frame now turns the stars (before, the reply's `frame` was the star field's era number,
  so every system's stars were laid square). The Window, its sky panel, Land and the black hole read the store.
- Seen in headless Chromium (WebGL2): Sol in True and Callisto close up both show stars from a few seconds in.

## Not done, and why
- **The globe screens and postcards draw no stars.** Both draw the world on the page's paper, not on black space, so
  stars there would sit on cream. Built and then taken out; question for Alex: should a world's own screen and its
  postcard show it against black space with the sky behind, as system True does (recommended: yes)?
- Real-GPU and phone timings (AC-ProArt, a Pixel): owed.
- Y5d (the band, galaxies and nebulae) and Y5e (press a star): next.
