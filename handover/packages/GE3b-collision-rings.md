# GE3b, first part: collision rings

A companion that falls straight through a disc leaves a ring running outwards. The kernel has marked them since GH3, but
they never showed, and it marked far too many.

## Kernel
- Block `sse.galaxy.splash`: the disc's stars swing by √2 (m/M)(v_c/v) of their distance from the centre, worked from the
  impulse and epicyclic approximations for a flat rotation curve (Lynds and Toomre 1976; Struck 2010, abstract only).
- `infall.rs` `Pass` carries the companion's mass over the host's, both inside 2.2 disc scale lengths, and the orbital speed
  there over the companion's own. Before, the mark took the companion's whole halo over the disc alone.
- Half strength at 0.2 (was 0.05 of the old number): our choice, fudge GE3b-ring-strength.
- Over 441 galaxies in four universes, live rings stronger than 0.3 fall from 55 to 2, and over 0.6 from 12 to none.
  Collisional rings are about one galaxy in 10,000 in surveys, which see mostly bright galaxies; 2 in 441 is still more than
  that, from too small a sample to say by how much.

## Drawing (`galaxy-marks.ts`, `galaxy-light.ts`)
- Each of the disc's rings kept its own light, so a splash across the disc evened out. `carried` now moves light, dust and
  glowing gas from ring to ring; the whole is kept. New stars gather by the cube of what the gas does, as in the arms.

## Goldens
Two lines of the core golden (ring strengths in two galaxy charts), and the new block's reach file.

## Tests
`only_a_heavy_companion_splashes_a_ring` (`gh3_tests.rs`); "a splash's ring gathers the disc's light" (`galaxy-light.test.ts`,
red without `carried`).

## Next
Shells, merger remnants and torn dwarfs; each mark's fixture and shots face on and edge on; then GE7.
