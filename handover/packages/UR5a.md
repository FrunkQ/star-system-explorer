# UR5a: the star field redrawn once, so a naked-eye sky read is fast

Thread "Speed up the stars in the sky", 19 Dec 2026. Alex accepted on 18 Dec (one render engine design, question 5):
"redraw the star field once so the sky read is fast". This is the kernel part of UR5 / engine step E3, pulled forward on
its own. Stars as tree depths in the renderer (the rest of UR5) are not here.

## Measured before (native `sse ask`, kestrel, Sun's place, mag 6.5 V, bands B V Ks, cloud container)

- Whole read **41.4 s** on main 9bf0d2d9 (Alex's PC on 18 Dec: native 54.6 s; page 68 s cold, 33 s second).
- Where it went: the leaf draw's keyed rejection search (9.7 million attempts for about 305,000 systems drawn), one
  `birth_cdf` per drawn cell (200 envelope reads each), the companion period sum recomputing its mass row per call, and
  the descent. Half-magnitude bands alone took the read only to 40 s: the brightness walk was never the main cost.

## What changed

- **Bands** (`stars.rs`, `half_magnitude_edges`): 36 luminosity classes half a magnitude wide, 0.1 to 1,000,000 L☉
  (was 14). Star row key version 2 to 3 (`StarParams::key_version`, `packs/base-cosmos/levels.json`): every keyed
  stream of the fill moves once, so every star in every universe is redrawn once.
- **Each band's reach from its own light** (`sse-sky/src/glow.rs` `class_brightest`, `radii_from`; kernel
  `sky.rs`): the brightest V of 1 L☉ over the temperatures the band really takes (`StarParams::class_teff_spans`), not
  over 2,000 to 50,000 K for every band. The glow uses the same radii, so no star is counted twice or lost.
- **Leaf search by corners** (`star_tree.rs` `Corners`): a 1,024 by 96 grid of IMF place by log age; a cell holds the
  classes seen at its corners and middle, or where those differ, on an 8 by 8 grid inside it (plus the bands either
  side). A leaf draws a corner run in proportion to its prior weight, then a point inside it: the keyed rejection now
  accepts most tries. The prior (IMF by birth history) is unchanged.
- **Birth table per ring** (`stars.rs` `birth_cdf`): read at the cell's ring radius (cell-size rings from the Galactic
  centre) and cached per ring in the walk; binary search in place of the scan, bit-identical.
- **Companion periods** (`pairs.rs`): the mass row is worked once per `log_period`, bit-identical.

## Measured after (same read, same machine)

- Whole read **12.1 s** (two runs, 12.12 and 12.11 s). 25,145 stars to mag 7 bins (24,700 before), 20,000 kept,
  counts per magnitude as before within noise.
- Alex's PC (AC-ProArt, native release `sse ask`, wall clock, 19 Dec evening): one read 38.4 / 37.6 s before
  (1c447691), 10.2 / 9.9 s after (d0901fa3); two reads in one process 75.0 / 74.4 s before, 18.6 / 18.6 s after (the
  second read costs about 8.5 s: nothing is kept between reads yet, that waits on KR2). Kept to mag 6.270 (was 6.307).
  Page timings not taken.
- Not yet 5 s. What is left: the walk (search, companions, descent, about 9 s) and the kernel's photometry and dust
  (about 2 s). The big waste is dust: far bright stars are drawn and then hidden, and no exact bound exists because
  the clouds are clumpy (F17). Next levers: far stars from node summaries (UR5 proper), and results kept per cell and
  band in the one store (KR2).

## Goldens moved (on purpose)

- `tests/golden/stars.json`: key version 3 redraws the fill (count 109 to 112 in the "before" box; every digest).
- Kernel contract (25 lines of `tests/golden/contract.jsonl`) and area goldens (engine, grand-zoom, place-chain, small-bodies, world-stack): every star address and drawn value moves. `tests/contract/areas/engine.json`: the
  two star addresses for keep_thing and promote_star replaced by stars found in universe "engine" with a mag-3 read.

## Checks

- `y1_tests.rs` `the_bands_are_half_a_magnitude_wide`; `every_star_of_a_class_lies_in_its_corners` (800 IMF places by
  700 log ages: every star lies in its class's corners, bar newborn white dwarfs within 10 Myr of their birth, at most
  1 in 100,000). Seen red with the fine grid removed (743 points outside) and with no band widening (4 outside).
- The class checks in `y1_tests.rs` read `params.state` at solar metals, as the class rule does (`at()` uses the star's
  own [Fe/H]).
- Tried and dropped: a per-star faint bound before the system is complete (pruned almost nothing and lost 18 stars,
  white dwarfs with bright companions), as Y5p found.
- Fudge rows F34 and F35 updated.

## Single-cell reads (CI's WebKit harness timed out)

Every `Stars::cell` read makes its own walk, and each walk built the corner grid again (0.5 s native): 20 cells
took 10.2 s against 0.34 s on main. The grid is now kept per session by settings and time (`Corners::kept`, last
four): 20 cells 0.8 s, the first read after loading 0.5 s once (main: 38 ms). The cosmos test suite went from 294 s
to 58 s. A coarser grid (half the IMF cells) only saved a third of that and failed the corners gate, so it was not
taken.

## Follow-up: three sky steps

`SKY_STEPS` 4, 5.5, 6.5 (was 4, 6.5): Alex 19 Dec, "fading in over time is fine as long as it is a background task. It
should look like your eyes adjusting". Most of the naked-eye sky shows after the 5.5 step (about a third of the 6.5
read), the faintest stars follow; each step fades up from its arrival (`eyeAdapts`).
