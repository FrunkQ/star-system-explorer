# GA1: each galaxy's own spiral arms

Built 23 Dec 2026, thread "Give each galaxy its own spiral arms". Kernel change; the core golden moves.

## The fault
Every galaxy had two arms at 12 degrees, 0.6 strong, turning at 25 km/s/kpc: envelope defaults, whatever the galaxy.
Ellipticals and irregulars were drawn with them too.

## The rule
`crates/sse-cosmos/src/arms.rs` reads a galaxy's disc every half Gyr where its own pull is strongest (2.2 scale lengths)
and runs four new blocks. No galaxy type is ever asked for.

| Block | From | Gives |
|---|---|---|
| `sse.galaxy.arm_pattern` | rotation speed and its slope, mass on each square metre | number of arms and pitch, by swing amplification (Michikoshi and Kokubo 2014, 2016; D'Onghia 2015) |
| `sse.galaxy.disc_random_speed` | disc mass and height | the thin and the thick disc stars' random speed (Bershady et al. 2010) |
| `sse.galaxy.disc_stability` | both star layers, cold gas | Q of a layered, thick disc (Romeo and Falstad 2013) |
| `sse.galaxy.arm_contrast` | Q, star formation, cold gas | strength in gas and new stars |

Strength is two limits joined. Q sets the greatest height arms reach (Fujii et al. 2011). Arms also heat the disc, so
the height that lasts is where that heating equals the cooling by star birth and by gas losing its turbulence (Sellwood
and Carlberg 1984). With no gas the second limit is zero and the arms fade. The gas then answers the stars' arms by a
power of 3.5 (Meidt et al. 2021).

Arms follow the disc half a Gyr late, which is about how long they take to grow, and turn by the sum of the disc's own past
turning. So an inked merger never changes the arms before its date.

The rings give the shape of the gas and stars; the galaxy gives the amount (fudge GA1-ring-gas).

## Measured
440 galaxies grown with their merger trees, today. "Arms" means a contrast of 0.05 or more.

| Type | Galaxies | With arms | Contrast (16th, middle, 84th) |
|---|---|---|---|
| Barred | 286 | 80% | 0.01, 0.34, 0.58 |
| Disc | 79 | 18% | 0, 0, 0.07 |
| Lenticular | 21 | 5% (one) | 0 |
| Irregular | 31 | none | 0 |
| Elliptical | 23 | none | 0 |

Of the 243 with arms: two arms 53%, three 28%, four 12%, more 7%. Smith et al. 2026 (Euclid) find 60 to 70% and 15 to 20%.
Pitch 25, 27 and 29 degrees (16th, middle, 84th); Yu and Ho 2020 find peaks at 12 and 23. Contrast among those with arms is
0.38 in the middle; PHANGS discs (Querejeta et al. 2024) have about 0.4.

## What is off
- Pitch has too little spread and no tightly wound group. The theory gives 22 degrees for a flat rotation curve.
- Few spirals more than 6 Gyr ago: discs then are light and thick in this model.
- Only 18% of unbarred discs have arms. Most galaxies are flagged barred (65%), by the same disc weight that makes arms, so
  this may share a cause with the bar excess in the audit `bulge-shares-2026-12-23`.
- Arms are one smooth pattern for a whole disc. No spurs, no Local Arm.

## Tried and dropped
- Strength from one swing of cloud noise (D'Onghia et al. 2013, linear): 0.08 in the middle, five times too weak.
- Q alone: gasless lenticulars kept arms.
- One star layer 300 pc high for all: a disc half stirred up by mergers then kept its arms.
- Reading today's rotation curve for the past: an inked merger changed the arms before its date
  (`g6_ink_a_merger_reproduces_from_its_manifest` caught it).

## Also changed
- `EnvelopeParams` loses `arms`, `pitch_deg`, `pattern_kms_kpc`, `arm_contrast`; gains `arm_scale` (1 as worked out, 0 none)
  and `arm_least` (weaker arms are not drawn or counted as crossed).
- `Galaxy` gains `growth` (not sent); `GalaxyEnvelope` gains `arms`. Both are widely built.
- The nested event draw (`event_tree`) skipped the arms in any box over 2 kpc. Arms are now up to 15 kpc apart, so counts near
  the Sun came out a quarter off. A point now feels the arms wherever the lattice is fine enough to tell one from the next.
- `galaxy_chart`: `arms` may be empty; new `arm_pitch_deg`, `bar_half_kpc`, `bar_angle_deg` (the bar as it was drawn before,
  fudge GA1-bar-length).

## Tests
`arms_tests.rs`: galaxies of one web differ and ellipticals and irregulars have none; a disc with no cold gas, or with every
star stirred up, loses its arms. Both seen red with the old fixed arms put back. `g4_tests` now asks for the galaxy's own contrast.

## Goldens
Everything that reads gas, young stars, supernovae or the night sky in a galaxy moves, for this one reason. The four blocks'
`reach/G` entries are new.

## Left for their own packages
- Rings and galaxy keep two gas budgets (fudge GA1-ring-gas; branch `claude/project-thread-5pob8l`).
- An elliptical's leftover disc is laid flat. The kernel already counts nearly all its stars as stirred up by mergers, but no
  height goes above 900 pc.

## Checked
Whole Rust suite, the 2,189 screen tests and `tests/ui/galaxy.e2e.mjs` in Chromium. The home galaxy (Kestrel's) is a barred
spiral with two open arms. True on a real graphics card is queued for Alex's PC.
