# GE7, first part: far galaxies show their collisions

Design: History editing, section 5B. A galaxy whose history has not been worked out is drawn as a small picture by rule.
It now carries the marks of its own last collisions: a ring, a burst of new stars, or a side left heavier. Nothing is
sprinkled at random and there is no baked sheet of pictures.

## Kernel
- `aftermath.rs`: follows only the heavy members of the galaxy's own merger tree (0.03 of it or more as they fell in), by
  the code and keyed draws of the full history, and names what it finds: `ring`, `starburst`, `merger remnant` or `quiet`.
- Op `galaxy_aftermath {address, at_gyr?}`. A galaxy already worked out, or one a hand has edited, answers from its own
  whole history, so on a second visit it is itself.
- Over 400 galaxies of 1e11 to 5e12 solar masses: 20 merger remnants, 1 ring, 379 quiet; the quick label was the full one
  for all 400. About 46 ms a galaxy against 140, and next to nothing for one with no heavy member.
- `pulled arms` and `warped` were tried and dropped: light members cause them, so the quick reading misses some.

## Drawing (`galaxy-types.ts`, `Nearby.svelte`)
- The marks go through the close picture's own rules (`scarsAt`, `ringsAt`, `brightnessAt`), so far and near agree.
- Galaxies nearby, in True, asks for the 24 widest discs in the background, behind everything a person waits on, at the
  time their light left them, and draws each again when its marks arrive.

## Known limits
- A heavier side is hard to see at this size: its light differs by a third at most, as close up.
- Dwarfs and ellipticals carry no marks: these three need a disc.

## Goldens
New lines in `areas/scene.jsonl` only.

## Tests
`the_far_label_is_the_full_one` (200 galaxies, `aftermath_tests.rs`); the two GE7 tests in `galaxy-types.test.ts`, one in
`galaxies-nearby.test.ts`; `cluster.e2e.mjs` in True.

## Next
After the star streams fix: shells and torn dwarfs, close up first; then here, with the label on `scene_node`'s summary.
