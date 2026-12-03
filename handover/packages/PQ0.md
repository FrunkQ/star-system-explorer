# PQ0: crisp relief without waiting

Plan: `handover/status/picture-quality.md` row PQ0 and section 4A (the guide thread "Guide making worlds look real"
owns that file). Alex's side-by-side of 30 Nov: the left globe soft, the right with sharp craters catching the light
along the terminator, which is VP3's own level-2 relief (`packages/VP3.md`). Thread "Show sharp craters on every
large world".

## What was wrong (confirmed in the code, and measured)

- The level-2 relief was still wired, but only the **chosen** world in the system view read finer tiles, and only
  after the chart had read **every** world's first face (42 on Sol, each a full system resolve), then a 1.2 s settle,
  level 1, a 1.5 s pause, then level 2. Every other world, however large on screen, stayed at level 0 (about 11 km a
  sample on the Moon): small craters vanish, the rest are dimples.
- Each finer request rebuilt the whole system answer before its first tile. Measured natively on the sample Sol
  (release build, `resolved_system` with the Moon's tiles):

  | request | before | tiles only |
  |---|---|---|
  | 1 tile, level 0 (atlas built) | 0.91 s, 9.4 MB | 0.37 s, 2.7 MB |
  | 4 tiles, level 1 | 1.72 s, 17.7 MB | 1.26 s, 11.0 MB |
  | 4 tiles, level 2 | 1.75 s, 17.7 MB | 1.15 s, 11.0 MB |

  (Re-measured after PQ12 merged: 0.82 s against 0.44 s, 1.60 s against 1.21 s, 1.84 s against 1.23 s.)

  The 0.4 s was every world's surface envelope (the facts and surface records the tiles never read); 7 MB of reply
  went across the worker and through `JSON.parse` with every batch. A tile itself costs about 0.25 s natively.
- Laying each batch of finer tiles recomposed all six faces (up to 1024 by 1024 texels each) on the main thread.

## What it does now

- **Kernel**: `resolved_system` takes `tiles_only: true` and answers with the tiles and refusals only. Since PQ12 a
  tile reads its siblings' envelopes too (fresh ice from plumes and rings), so every world's envelope is still built,
  but from a memo (`EnvelopeCache`, 128 worlds): an envelope is a pure function of the world and the fixed scenario
  settings, so an equal `Body` gives the same envelope, and a run of tile reads builds them once. The full answer uses
  the same memo. The tiles are the full answer's, byte for byte (test
  `tiles_alone_are_the_full_answers_tiles`, which also checks the refusals). The session's `surfaceTilesAt` uses it.
  No golden moves: the field is optional and the full answer is unchanged.
- **What each world wants** (`renderer/src/ground-wants.ts`): the GPU drawing notes, for every lit world, its disc
  size on screen, the tile level that meets those pixels (`levelFor(faceSize(...))`, the same rule as the bake) and
  the direction it is seen from in its own frame. Any view drawn by `gpu.ts` notes; the system view acts on it now.
- **One reader for the page** (`views/body/src/finer-tiles.ts` `wantFiner`): the largest world on screen first, the
  side in view first, level 1 of that side before any level 2, four tiles a request so a click waits at most about
  one request. No settling pause, and no wait for the other worlds' first faces: the first-face loop also goes
  largest-drawn first. A disc a third of a 1080-line screen wants level 1; level 2 comes past about 650 px.
- **Kept for the system**: finer tiles stay for the system in view (a `WarmCache`, 400 MB budget, worlds warmed ahead
  given up first), and go when another system opens. A world given up goes back to its first face.
- **Idle warming** (Alex: "behind the scenes renders if idle"): after 4 s with no press, key or wheel, worlds not on
  screen are read to level 1, whole globe, behind anything on screen. Never under data saver, on Light, or after a
  slow measured read.
- **Measured, not guessed** (Alex: time the first, check a second, knock detail back): the time for the side in view
  at level 1 is kept for the first two worlds (`BuildTimes`); the second counts. On Quality Auto: over 6 s, live views
  stop at level 1 and stop warming; over 12 s they keep level 0. Light reads level 1; Full and Ultra level 2. The
  performance readout says which and why, under the Quality choice ("render settings").
- **Focussing** (Alex's word): while a world drawn large is still being read finer, the system view's note says
  "Focussing on the Moon: the finer ground is being read." The soft globe is the coarser ground read so far, never an
  invented one; the stand-in `world.finer-tiles` now says so (`stand-ins.json`).
- `withFiner` recomposes only the faces the new tiles touch (test: same picture and signature as composing afresh).

## Checks

- `tests/ui/finer-tiles.test.ts`: read at once, near side first, level 1 before level 2, larger world first, a small
  one no deeper than level 1, idle warming only when idle, a new system drops the old, depth by Quality and measured
  time, partial recompose equals a full one. The old `readFiner` tests went with it.
- `cargo test -p sse-kernel`, clippy, fmt; `npm run ui:check`; `npm run ui:test` (the cloud container lacks
  wasm-bindgen, so the kernel-backed UI tests ran in CI only).
- Not seen in a browser here: the cloud container's software GPU leaves True blank. Proof needs Alex's PC: the Moon,
  Mercury and Callisto filling a third of the screen should show sharp craters along the terminator within about 3 s.

## Open

- A tile still costs the kernel about 0.25 s natively (more in wasm), so the near side of a large world at level 2
  (about 40 tiles) takes several seconds; level 1 (about 10 tiles) is the 3 s target. Faster tiles are kernel work in
  `sse-surface` atlas `build`, not started.
- Each tile is held as plain number arrays (about 3 MB); compacting them to typed arrays would let the budget hold
  many more worlds. Not started.
- The Sizes line-up and the Body globe note their wants through `gpu.ts` but do not yet act on them (PQ1 builds the
  gallery on Sizes and can call `wantFiner`). Postcards always reading full detail (Alex's rule) waits for the one
  lens work's postcard path.
- A persistent cache across visits is a question for Alex (see the thread's reply).

## How this folds into the shared world-pictures store (track WP)

`sse4/designs/SSE4-world-pictures-design.md` (PR 826) proposes one in-memory store, `WorldPictures`, that every
screen draws from, with a byte budget and the least recently shown world dropped first. PQ0 is that design's WP3 built
ahead of the store, for the system view only, and is meant to be absorbed by it:

- `ground-wants.ts` (each drawn world's disc size, wanted level and seen side) is the input WP3 needs from every
  canvas. It stays, and the store reads it in place of `SystemChart.svelte`.
- `finer-tiles.ts` `wantFiner` (one queue, largest on screen first, near side first, idle warming, measured depth)
  becomes the store's reader. `keepSystem` and the `WarmCache` budget become the store's budget: dropping by world is
  already "least recently shown first", with warmed worlds before shown ones.
- What this does not yet do and WP2 does: drop kernel tiles once their face is composed. Here they stay, but inside a
  400 MB budget for the system in view, released on a system change. On main before this PR they were never released
  (about 290 MB for each world ever chosen).
- The tiles-only kernel read and the partial recompose in `withFiner` serve the store as they are.

## Follow-up after the proof shoot (2 Dec)

The shoot (one run, Chrome with WebGPU on a laptop iGPU, Quality Auto, main 6c914cb6; files on Alex's PC under
`sse4-project-files/sse4/handover-screens/PQ0-screens/`, with `timings.md`):

- Moon: sharp rims and shadows on the terminator once read to level 2, but it waited about 20 s in the first-face
  queue on a fresh load. Callisto: Focussing only during the fly-in; craters show, soft-edged close up. Mercury: never
  focussed, soft at 1 s and at 10 s. Readout: "Ground sharpened one step, not two: ... 7.4 s on this device."
- The True note ran to 8,687 characters over the whole picture (every world's lines at once).

Fixed here:

- **First load** (coordinator, measured on Alex's PC by the postcards thread: about 2.5 minutes for all 42 of Sol
  before the sky read starts). Measured in Node wasm over Sol's first six worlds: surface tiles 63% of the time (a full
  system resolve and six level-0 tiles each), the `weather` reads 17%, repeated `resolved_system` reads for shape and
  glint 11%. Now a world drawn 6 px or wider, or the chosen one, has its first face read at once, largest first; the
  rest (off screen, specks) only when the page has been quiet 4 s with nothing on screen still reading
  (`finer-tiles.ts` `mayReadAhead`), or when the camera brings them near. The sky's stars and the belt members wait
  only for the worlds in view. A photograph waits for the worlds it shows (`data-true-in-view`).
- **A world zoomed in on** (`FOCUS_PX` 300) reads one level deeper than its pixels want, up to level 2, even where the
  measured depth holds other worlds at level 1 (not on Light, not where ground is kept coarse): zooming in earns the
  step Mercury lacked.
- **The True note** says only the chosen world's lines.
- `scripts/serve.mjs` served 404 for "/" on Windows.

Still open from the shoot: a thin seam arc across the close Moon (`moon-close-crop-seam.png`); at close range the
terminator sits behind the body card. Making each tile cheaper in the kernel remains the larger lever (a level-0 tile
costs about 0.9 s in Node wasm).
