# GA4: a world's first picture at once

Track GA (ground atlas), owner thread "Speed up a world's first ground visit", 9 Dec 2026. Fault from the trailer
checks on the RTX 4070 (coordinator, 9 Dec): zooming down onto Mars from System True, the world stayed a pale
blue-grey disc ("Drawing Mars") for a long while close in. Alex's rule: always a picture, a "fast crap one" first.
Exact: no golden moved, core or area (a coarse tile is asked for only by name; every other ask is unchanged).

## Where the time was (main after GA3, native release without LTO, Sol, store on)

- Mars's ground chain once a session: about 0.97 s (plates 0.01, climate 0.16, wear 0.2, impacts 0.45, layers 0.12).
- Each 256-sample tile 0.27 to 0.3 s: the first three faces 1.89 s, the other three 0.82 s. About 2.7 s for the
  ground; the browser's wasm is about twice that.
- The main view stores a world's face only after its air (weather fields, about 2 MB each), shape and glint are read
  too, so the disc waited on all of them.
- World reads shared the picture lane with sky reads (in the cloud probe: sky glow 9.5 s, galaxies 16.5 s, nebulae
  11.3 s in the kernel), so a world asked for during a zoom could wait behind a whole sky read.

## What changed

- Kernel: a tile request may name `samples`, fewer than the atlas's own (`TileRequest.samples`, `TileAsk::coarse`,
  `Atlas::tile_in_samples` / `build_in_samples`). The same ground read coarsely: its spacing widens to match, the
  season-free ground is worked out at that size and not kept (the kept 256-sample ground is untouched). Zero or more
  than the atlas's own is refused (`BadKey`). All six faces at 32 samples: Mars 1.21 s, 0.49 MB packed, against
  12 MB for the full packed globe.
- Session: `coarseGround(system, body, samples = 32)`, one `tiles_only` read of all six faces at level 0. A fourth
  lane, backdrop, for sky reads asked "behind" (`skyFromHere`, `skyGlow`): world pictures now go ahead of them. A sky
  read already running in the one worker still finishes first (it cannot be stopped part way).
- Renderer: `readRoughFace`, the ground's colours from the coarse tiles (stains and ground optics as the full face),
  128 x 64, no air.
- True store: `trueRough` and `readRoughWorld` (one read per world, shared; skipped once the full face is there).
  SystemChart reads a world in view rough first and shows it until its full face lands (dropped if none comes); the
  card's globe (BodyPicture, TrueGlobe) shows the rough face in place of the "Drawing" disc until its ground arrives.

## In the browser (cloud, software GL, headless Chromium; probe: Sol, True, press Mars)

- Before (main): Mars's ground read 7.8 s to 12.7 s after the press, but its face waited for its air: weather fields
  came back at 20 to 21 s, so the disc stayed bare about 21 s.
- After: the coarse globe read 11.0 s to 12.8 s after the press (1.8 s in the kernel, 0.29 MB) and is drawn at once;
  the full face follows as before. The first 11 s are the page itself: kernel calls of 0 ms that come back up to
  1.6 s late because software GL holds the main thread. On a real GPU that wait should mostly go; re-check on the PC.

## Tests

- `a_coarse_tile_is_the_same_ground_read_coarsely` (kernel, kept tests): 32 samples, 32 x 32 heights, spacing widened
  by the full count over 32; the full tile asked after a coarse ask equals the full tile asked cold; 0 and twice the
  full count refused.
- `a world's quick ground goes ahead of queued sky reads, and comes coarse` (ui-contract urgent-lane test): with a
  read running, a sky glow asked behind and then a coarse ground: the ground is asked first, six faces at 32 samples.

## Not done

- One sky read of 9 to 16 s in wasm still holds the worker once started; splitting sky reads into pieces belongs to
  the sky's owner.
