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

## T1c (8 Dec 2026): pairs secular change brings to cross

### The fault
After T1b, light inner worlds still ran away: over 150 generated Sun-like systems, a 0.008 Earth-mass world
in a flat system went to e 0.69 and tilt "180" (the asin of an overflowing y), sunlike 36 put a world on a
hyperbolic orbit (an n-body window wrote back e 6.5, a < 0 and did not mark it lost), and sunlike 112 and
85 reached e 0.99 and 1.03.

### The cause
- **The pumping is real.** Sunlike 36 integrated directly (`nbody::Window`, 2 Myr, no secular sums): its
  inner worlds tilt to 20 to 33 degrees and two worlds reach e 0.66 and 0.67, as the secular theory says.
- **Formation handed on systems that cross.** The violent phase judged each pair by today's orbits only.
  Secular change then brings pairs to cross: 60 of 150 sunlike systems held such a pair when their worlds'
  eccentricities are taken at their secular reach. Past a crossing secular theory has no meaning; the "180
  degree tilt" is the linear theory carrying the angular momentum through zero.
- The exact own-rate pull (below) removes a series artefact but on its own does not stop the runaways.

### What changed
- `secular.rs` moved to `sse-formation` (re-exported as `sse_time::secular`) so formation can ask it.
- `SelfTable`: the own-rate shift from each ring at all orders (ring potential by the AGM, averaged over
  the orbit in x^2 and y^2, 33 nodes), replacing the fourth-order series that diverged past e ~ 0.5.
  Nodes are even in x and y (crowded at small e and tilt; even steps in x^2 overstated Venus's own rate).
  Tables are kept on one grid in ln(rho) (steps of 0.01, blended between neighbours), shared by every
  system, so formation's population runs build each grid point once.
- `Secular::reach`, `tilt_reach`, `line_up_years`, `shares`.
- Formation (`violent.rs`): each world draws its pericentre, node and inclination when the violent phase
  starts (by id, stream `formation.upheaval.v1`; the inclination scale moved there), and `next_pair` treats
  a pair apart today but within 2 sqrt(3) mutual Hill radii at its secular reach as unstable once its modes
  line up (half the beat of each world's two largest modes), then collides or scatters it by the usual
  Safronov rule. The angles go on to the ageing engine through `Protoplanet.angles` (worlds that came
  another way, and pinned worlds, still draw theirs by address).
- Ageing (`epoch.rs`): no 0.99 clamp; an orbit secular change carries past e = 1 falls into the star
  (event `engulfed`, its own text); a window that ends with a world unbound marks it lost (event `unbound`).
  `Secular::advance` no longer reads a tilt from an overflowing y.

### Results
- Crossing at secular reach: 60 of 150 sunlike systems before, 1 after (sunlike 61, inside Gladman's limit at 2.8 Hill radii but
  not crossing); 1,177 worlds before, 1,027 after.
- Ageing 150 sunlike systems to their end: largest e 0.77 (a world at 234 au after the white dwarf's
  widening), largest tilt 54 degrees (a 0.004 Earth-mass world at 0.14 au); no radial or turned-over orbit.

- Solar System modes: g2 7.45 arcsec/yr against Brouwer and van Woerkom's 7.34 (inside the 2 percent
  gate); the rest move by under 1 percent.
- Cost: the formation suite takes about 12 minutes (its population tests now ask secular theory at every
  pair judgement).

### Goldens
Core: 27 lines of `tests/golden/contract.jsonl` (generated systems lose worlds that secular change brings
to cross, and keep different angles). Areas: `small-bodies.jsonl`, `world-stack.jsonl`. Crate goldens:
formation (upheaval, pipeline, leftovers), time, time-generated, surface, traveller-codes.

### Gates
- `generated_tests::secular_change_never_makes_orbits_cross`: 100 sunlike systems as formation hands them
  on; no pair crosses at its secular reach, reach e < 0.9, tilt reach < 90 degrees. Red on the old rule
  (sunlike 3: worlds 2 and 3 cross).
- `secular_tests::ring_potential_is_the_direct_sum`, `all_order_averages_start_as_the_fourth_order_terms`.

### Open
- The crossing date is an estimate of when the phases first add up, not read from the analytic path.
- Tilt pumping of tiny inner worlds to about 50 degrees is kept: the n-body integrator shows it too.

## T1c, part 2 (8 Dec 2026): judge the pair, and a phase-free settling

- **Pairs, not worlds.** The first T1c rule judged each world at its own largest eccentricity. Neighbours
  share modes and swing together, so that overstated crossings: the median period ratio of the formation
  population (`population_spacing_and_eccentricities`) went from 2.11 to 2.61 against Kepler's 1.9 to 2.2.
  Two orbits cross (to first order in e) only where |a_o e_o - a_i e_i| passes a_o - a_i; `Secular::
  pair_reach` gives its largest value, each mode's share added in size, and `violent.rs` judges the pair by
  it. Population median now 2.134 (growth alone leaves 2.00); the gate checks the same pair condition.
- **Phase-free settling.** `Secular::new` started its mean-square passes from the present e and tilt, so
  every rebuild depended on where the orbits were in their cycle. The ageing engine rebuilds the modes at
  every step, and that walked a 0.01 Earth-mass world (sunlike 3, 0.197 au) to e 0.87, where the theory
  with fixed modes never takes it past 0.27. The passes now start from the linear answer (sizes of modes
  only): four plain passes, then the running mean. Twelve sunlike systems aged: largest e 0.55, tilt 41.
- **Mercury's check, ruled by Alex 10 Dec 2026 (card: "Split the check (same 2%)").** With the own-rate
  shifts, s1 read -5.0955 against Brouwer and van Woerkom's -5.20 (2.01 percent; main already 1.98). Their
  theory is linear in the tilts; without the shifts every s mode agrees to 0.2 to 0.6 percent. So
  `solar_system_secular_frequencies` now compares `Secular::linear` (first order plus relativity) with
  them for the s modes, same 2 percent; the g modes stay on the full model. The shift itself is checked by
  `tilt_shift_follows_cos_i`: a light world tilted against a distant ring slows as cos I (Kozai 1962),
  within 0.15 percent at 5, 20 and 40 degrees (1 percent allowed).

## T1c, part 3 (10 Dec 2026): the star's tides, and one set of angles

Two checks failed on the field draw branch once its draws came in.
- **A world driven to the star's tides.** `secular_change_never_makes_orbits_cross` read e 0.927 at its
  reach: sunlike 23's 0.13 Earth-mass world at 0.44 au, driven by the giants' modes with no neighbour
  crossed, so the pair rule had nothing to say. At that e its pericentre is 0.032 au, inside the 0.05 au
  where the star's tides circularise an orbit (Ford and Rasio 2006, `CIRC_Q_AU`). The violent phase now
  takes, as one more kind of event, the first world whose pericentre at its secular reach comes inside
  `CIRC_Q_AU` (dated by its modes' line-up time): it is circularised at a (1 - e^2) (event
  `Circularised`), the angular momentum it gave up goes back to the most massive other world (secular
  change only moves it between orbits), and the orbit energy lost is heat. The check now reads e 0.71.
- **One set of angles.** `adopt_age_and_read_back_a_system` read an obliquity swing of 6 to 72 degrees for a
  world of u:home/sys:5. The climate's orbit track (`sse-kernel/src/ice_ages.rs`) drew its own
  inclinations (uniform up to 3 degrees), nodes and perihelia because "formation does not publish them";
  formation now does, and judged the system stable with its own. `sse_surface::Orbit` carries formation's
  `angles`, and the track reads them (drawing only for worlds that came another way). The swing is now
  inside the 30 degree check.
