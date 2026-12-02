# FH1 to FH3, FH8 and FH9 (first cut): the view from inside a giant

Status: built Dec 2026 by the thread "Build the views from inside a giant". Design: `design/SSE4-from-here-design.md`.

## What was built
- **FH2, light down a column** (`crates/sse-light/src/descent.rs`): the two-stream adding method by wavelength, with each layer's own glow by Kirchhoff's law. Three new blocks in `packs/base-physics/formulas/light.json`: `sse.light.layer_glow` (E = (1 − R − T) π B), `sse.light.beam_through` (Beer–Lambert for the star's beam) and `sse.light.seen_in_the_dark` (sunlight in lux, Johnson 1954; the dark-adapted eye's floor, from Dey et al. 2020). It names no world, gas or cloud. Tests: `descent_tests.rs`.
- **FH1 and FH3, the column and its named levels** (`crates/sse-kernel/src/from_here.rs`, weather want `from_here`): a giant's column from 1 mbar to the 1000 bar column bottom, cut 12 to a decade plus every deck edge. It uses the weather's adiabat, the decks from the mix at the station (`giant_colour::Book`, shared with the colour sum, no second copy), gas absorption from `gas::pass` at each layer's own temperature and density, and hydrostatic heights anchored at 1 bar. Named levels: top, deck tops and bases, the 20 °C level (bisected), last light, first glow, where measured data ends, where the column ends. Ground worlds are refused (`no_column`); they keep their standing view.
- **FH8 and FH9, the view** (`packages/renderer/src/from-here.ts`, `packages/views/surface/src/GoDown.svelte`): a giant's Surface opens "Go down". A sounding line with the named levels and deck hatching, ▲ ▼ between levels, a sinking camera (sped up, instant under reduced motion), drag to look about, time of day and latitude, As lit and Long exposure. The air is even sideways, so the sky is a table of lines of sight by elevation and angle from the star. Decks are billows whose mean cover is the kernel's.

## Results (Jupiter, latitude 5)
- 22 bar at about 415 K and −124 km, against the Galileo probe's 429 K and −133 km (Seiff et al. 1998). The 20 °C level is at 7.1 bar. First glow about 560 bar.
- Only the ammonia ice deck (0.57 to 0.73 bar) and the chromophore show, because the fixture air has no h2s or h2o (the "each giant its own air" work, P3, brings them).
- **No last light above 1000 bar**, and deep views come out blue (200 bar) or pink (700 bar, long exposure). H2, He and NH3 have no visible absorption rows on the sheet (no collision-induced H2 absorption), so daylight is only scattered, never eaten. This is honest to the sheet and wrong for Jupiter; the fix is the missing rows, not tuning.
- The methane bands run past their measured 300 K below about 8 bar: "measured data ends" is marked there as a soft mark. The hard end is the column bottom at 1000 bar (the adiabat is ideal gas; dense hydrogen needs a real equation of state).

## Goldens
- New area `tests/contract/areas/from-here.json` and `tests/golden/areas/from-here.jsonl`: the new want, Jupiter and Mars.
- Reach: three new block files under `tests/golden/reach/G/`.
- Core `tests/golden/contract.jsonl`: one line, the weather bad_want message now lists `from_here` (core lane slot from the coordinator).

## Fudges
`docs/fudges/0260-light-rendering-and-sound-1-fudges/`: FH2-two-streams, FH1-haze-heights, FH8-star-height, FH8-light-about, FH9-billows, FH-dark-threshold, FH-deep-absorbers (no hydrogen pair absorption on the sheet yet; HITRAN could not be reached from the session).

## Not done
GPU volume tier (shafts, towers); the Eye exposure (needs FH5); the rail's "Go down" label (FH12); a column under ground worlds' air; H2 pair absorption rows.
