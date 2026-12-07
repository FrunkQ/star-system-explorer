# T1b: secular change kept inside its range

Status: built 7 Dec 2026 (thread "Fix orbits pumped past their valid range"). Kernel track, crate `sse-time`.

## The fault
The field draw branch (`claude/project-thread-r0zb8v`) failed
`generated_tests::sunlike_systems_lose_their_inner_worlds`: u:f0/sys:9/body:7, a 0.14 Earth-mass world at
10.3 au, was pumped by Laplace-Lagrange to e 0.99 and the giant swallowed it at perihelion. Main already did
the same to small inner worlds (e 0.99, tilts to 137 degrees in sun-like system 7); the old draws simply
never put such a world where the test looks.

## The cause
Two things, both in the theory rather than the draws:
1. **Relativity was missing.** At 0.15 au relativity advances a perihelion by about 5 arcsec/yr, as fast
   as the secular modes themselves; without it the inner worlds sat on the giants' modes and were pumped
   (Mercury's own story: Laskar and Gastineau 2009).
2. **First-order theory has no own-rate shift.** Body 7's free rate sat 10 percent from a giant's mode
   (0.36 against 0.39 arcsec/yr). A linear theory answers that with a forced amplitude that grows without
   bound; the real problem detunes itself as e grows, because a world's own rate depends on its e and tilt
   (the second fundamental model of resonance, Henrard and Lemaitre 1983). And e, I are not the variables
   that keep the angular momentum deficit, so nothing stopped e passing 1 except the 0.99 clamp.

## What changed (`crates/sse-time/src/secular.rs`)
- Poincare's canonical variables (x^2 = 2 (1 - sqrt(1 - e^2)), y^2 = 2 sqrt(1 - e^2)(1 - cos I)): the
  deficit is kept exactly and e cannot pass 1. At small e this is the old theory.
- `gr_precession`: 3 (GM)^(3/2) / (c^2 a^(5/2) (1 - e^2)) on each A_jj, c from the sheet in force.
- `ring_terms`: the fourth-order self terms of a circular ring on an eccentric (c2, c4) or tilted (d2, d4)
  orbit, from the ring potential's first four radial derivatives in one trapezoid sum; the tilt uses
  Laplace's equation for the vertical derivatives. Derived here; c2 and d2 equal the classical
  (1/8) alpha b1 to 1e-9, c4 and d4 equal direct orbit averages (no series) to 3 percent.
- `Secular::new` takes each world's own eccentricity rate at its mean squared x over the cycle, and the
  tilt terms by pair at the mean squared mutual tilt, so the invariable plane keeps zero frequency. The
  means are settled by 12 running-mean passes from the present orbits (plain repetition swings about a
  resonance; 12 and 24 passes agree to under a tenth). Fudge row `secular-self-detuning`.

## Results
- Twelve generated Sun-like systems aged to their end: largest e 0.77 and tilt 44 degrees (both a tiny
  world at 0.16 au), against e 0.76 and tilt 137 degrees before. Body 7 on the field draw branch peaks
  at e 0.66 and survives; its test passes there and fails with this change removed.
- Solar System modes: g1 5.88 arcsec/yr (Brouwer and van Woerkom's Newtonian 5.46 plus relativity's
  0.43); the others move by under 2 percent.
- Cost: one more trapezoid sum per pair and 13 eigen-solves instead of 1 per step.

## Gates
- `secular_tests::ring_terms_match_laplace_lagrange`, `ring_terms_fourth_order_against_direct_averages`.
- `secular_tests::secular_change_keeps_the_angular_momentum_deficit`: red on the old code (2 percent
  drift in one step).
- `generated_tests::secular_change_keeps_worlds_in_range` (no world radial, e < 0.9, or turned over,
  tilt < 90 degrees): red on the old code (tilt 136.7).
- `tests::solar_system_secular_frequencies`: g1's reference is now Brouwer and van Woerkom plus
  relativity (42.98 arcsec per century, Clemence 1947); same 2 percent tolerance.

## Goldens
`tests/golden/time.json` and `tests/golden/time-generated.json` move (area goldens): every secular step
now carries relativity and the own-rate terms. One core golden line moves: `tests/golden/contract.jsonl`
line 164, the surface survey of u:kestrel/sys:40/body:2, whose ice-age tilt range is read from the same
theory (largest tilt 6.579 to 6.585 degrees, smallest 3.441 to 3.436). Merged in its place in the core
golden queue.

## Open
- A world whose orbit comes to cross a neighbour's is still carried by secular theory; really it would be
  scattered or collide. A crossing hand-off (a scattering step, as formation's violent phase) is the next
  piece; row `secular-self-detuning` says so.
- Past e or tilt of about 0.5 the fourth-order series is itself out of range; it bounds the resonance but
  does not trace it exactly there.
