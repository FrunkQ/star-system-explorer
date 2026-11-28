# GZ15c: the neighbourhood kept between reads

Asked 28 Nov by the coordinator for the crash zoom thread, after GZ15b. GZ15b showed that light is only about a quarter of a sky read's cost. The rest is making the halo cells (about 7 s here) and growing each galaxy (about 6 s). Only the full-reach read can stand in for Galaxies nearby, so the saving has to come from not doing that work twice.

## What
- `cosmos.rs` keeps one world's neighbourhood in memory: its halo cells by index, and its catalogued haloes' grown galaxies by the whole halo.
  - A world is keyed by its seed, its universe, and the cosmology, web, halo and galaxy settings.
  - Reading another world drops the lot.
  - Nothing is written to a file or the record.
- `galaxies_seen` (the sky and Galaxies nearby) and the `halo_cell` op read through it (`halo_cell_kept`, `galaxy_kept`).
- Each kept thing is a pure function of its key, so keeping it changes no answer. This is the same rule as the kernel's existing kept cosmology, fed galaxies and home choices. No golden moves.

## Measured (cloud container, seed "t", galaxies only)
| Read | Time |
|---|---|
| First sky read, lit | 21 s |
| The same read again | 8 s (the light and dust work) |
| Then light off (GZ15b) | 3.3 s |

## Tests
`gz15c_tests` (1) reads the lit sky, the dark sky and a halo cell in one kernel, then the lit sky again. Each answer is compared with the same read on a fresh thread, where nothing is kept yet, and they must match exactly.

## Left
- No memory cap beyond one world. A full reach is about fifty cells and four thousand galaxies, so the size is bounded by the sky's reach. If a phone shows pressure, drop the grown galaxies first. FL7's warm-up rule ("ditch quickly if memory is needed elsewhere") applies.
- A warm-up (FL7) can ask a light-off read in the background before the journey, so the full picture is then quick.
