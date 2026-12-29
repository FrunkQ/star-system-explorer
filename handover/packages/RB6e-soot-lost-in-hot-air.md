# RB6e: soot lost in a growing world's hot air

Found by the air and seas thread: made rocky worlds were about 13 per cent carbon, which gave them hundreds of times
Venus's carbon dioxide.

## Cause

Not a double count, and not a wrong birth mix: `sse.disc.solids_mix` holds 0.216 per cent of the gas in carbon of all
kinds, against about 0.24 for the Sun, and soot at 16 per cent of dry dust is what comets show. Two losses were missing.

1. **A growing world kept every gram of soot it caught.** Its own gas is hot. Tars break into light gases between 325 and
   425 K (90 per cent of the carbon) and bare carbon burns at 1,100 K; the gases mix back out to the disc (Johansen et al.
   2021, Gail and Trieloff 2017). New blocks `sse.growth.air_floor_temperature` (Piso and Youdin 2014, eq. 21b) and
   `sse.growth.pebble_survival`. In a disc below 120 K the vapour stays in (Bizzarro, Johansen and Dorn 2025).
2. **Burnt soot came back** when the disc cooled, as if it were frost. It does not (Li et al. 2021):
   `Group::returns_from_vapour`.

Nothing is tuned: every number is a paper's. A check on the two blocks together: an Earth's air burns the last of the
soot (1,100 K) at just under 0.2 Earth masses, where Johansen et al. find it too.

## Before and after

400 made systems of every kind of star, worlds with less gas than solids. Carbon as a share of the solids, in per cent:
one in ten below, the middle, one in ten above.

| World, Earth masses | Water | Worlds | Before | After |
|---|---|---|---|---|
| 0.001 to 0.03 | under 1% | 278, 287 | 0.00, 5.37, 15.20 | 0.00, 0.23, 5.74 |
| 0.001 to 0.03 | 1% or more | 67, 69 | 5.58, 8.99, 13.03 | 4.43, 7.49, 12.19 |
| 0.03 to 0.1 | under 1% | 218, 228 | 0.00, 7.12, 14.73 | 0.00, 0.10, 1.64 |
| 0.03 to 0.1 | 1% or more | 264, 270 | 5.46, 7.22, 10.86 | 4.19, 6.85, 8.69 |
| 0.1 to 0.3 | under 1% | 123, 106 | 0.00, 9.06, 15.06 | 0.00, 0.00, 1.17 |
| 0.1 to 0.3 | 1% or more | 346, 345 | 5.44, 7.01, 9.87 | 4.44, 6.69, 8.53 |
| 0.3 to 2 | under 1% | 87, 87 | 0.00, 11.79, 15.53 | 0.00, 0.00, 0.28 |
| 0.3 to 2 | 1% or more | 428, 422 | 5.47, 7.03, 9.65 | 2.68, 6.70, 8.46 |
| 2 to 10 | under 1% | 34, 30 | 4.28, 13.62, 17.77 | 0.00, 0.00, 0.06 |
| 2 to 10 | 1% or more | 163, 177 | 5.82, 7.73, 9.84 | 0.19, 6.97, 8.63 |

For scale: bulk Earth 0.07 (McDonough 2003), ordinary chondrites about 0.3, CI chondrites 3 to 4, comet dust about 28.

- Of dry worlds of 0.3 to 2 Earths between 0.8 and 3 AU the middle one has 0.09 per cent carbon.
- Inside about 0.8 AU most dry worlds that size have none at all. Gail and Trieloff find the same for Mercury's zone. What
  carbon such a world has must come later, from belts stirred up after the gas goes.
- Worlds built by collisions (no piece as big as half) follow their pieces, since the pieces lost it first; there are too
  few in the sample (about 25) for a table of their own.
- Icy worlds barely change: they grew where the disc was below 120 K.

## Tried and left out: ice, and a law for the shelter

Falling water, carbon dioxide and carbon monoxide ice should boil off in the same air. Two ways were built on 27 Dec 2026
and neither is in. Giants are the share of systems with one inside 10 AU, over 8,000 systems of each star; the test
`population_of_10000_systems` wants the last column at 1.15 or more. Each ratio is give or take 0.04.

| What is lost, and where it is sheltered | Giants, the Sun | Giants, 1.6 Suns | Ratio | Carbon in dry worlds near Earth's mass |
|---|---|---|---|---|
| Nothing | 22.9% | 29.3% | 1.28 | about 12% |
| **Soot, below 120 K (in the build)** | 21.7% | 27.4% | 1.26 | under 0.3% |
| Soot and ice, below 120 K | 19.6% | 22.1% | 1.13 | under 0.3% |
| Soot and ice, below 100 K | 16.6% | 12.5% | 0.75 | not measured |
| Soot and ice, below 140 K | 22.3% | 28.7% | 1.29 | not measured |
| Soot and ice, by how fast the air cools | 22.8% | 29.0% | 1.27 | 11% |

1. **The 120 K switch.** Many cores of future giants grow between 120 and 160 K and lost half of what fell on them. The
   switch was not moved to 140 K to pass, because no paper gives that number.
2. **The cooling law** (Kuwahara and Lambrechts 2026, A&A 707, A26, equations E.1 to E.3). Its limits were set before it was
   run: vapour is kept up to a cooling time of 300 and lost from 1,000, in units of the orbit over two pi. What would count
   against it was written down too: dry worlds near 1 AU no longer landing near Earth's 0.07 per cent. That is what
   happened. This model's discs are thin and warm inside 3 AU, so their gas cools quickly (about 30 at 1 AU and 17 at 3 AU,
   0.3 million years in, round the Sun), a still layer forms everywhere and every world keeps its soot. The block matched
   three of the paper's four worked cases (2,442 against 2,000; 247 against 200; 18 against 20) and missed one (287 against 50).

So the two published accounts disagree in this model's discs, and Earth's own carbon sides with the switch. The next thing
to look at is the discs themselves (gas column and opacity inside 3 AU, both in the fudge register), not this block. The
trial is in project files, `sse4/patches/ices-and-cooling-law-trial.bundle`.

The model carries no nitrogen or sulphur in solids, so there is nothing else to move.

## Checks

`growth_tests::dry_worlds_near_earths_mass_burn_off_their_soot` and `soot_does_not_return_from_vapour`, both red with the
fix taken out (11.9 per cent carbon; soot came back).

## Scoreboard

`scoreboard_tests::formation_scoreboard` prints, for five kinds of star, the planets close in (with each world's own
radius) and how long discs last, beside what surveys see. It is a logged row, run by hand, and gates nothing:
`cargo test --release -p sse-formation --lib formation_scoreboard -- --ignored --nocapture`.

With the soot change in, 250 lone stars of each kind, 28 December 2026 (seen in brackets where a survey gives it):

| Stars, Suns | Disc lasts, middle, Myr | 1 to 4 Earth radii, under 200 days | 20 to 200 days | Over 1 Earth radius, under 30 days |
|---|---|---|---|---|
| 0.08 to 0.35 | 0.64 (7.45) | 0.02 | 0.01 | 0.02 (1.10) |
| 0.35 to 0.6 | 1.28 (7.45) | 0.06 (2.5) | 0.04 | 0.04 |
| 0.6 to 0.85 | 1.83 | 0.08 | 0.06 | 0.15 |
| 0.85 to 1.1 | 1.75 (4.93) | 0.12 | 0.09 (0.46) | 0.18 |
| 1.1 to 3 | 1.85 (4.93) | 0.41 | 0.38 | 0.10 |

Known gaps, not from this change. Why they are not closed yet: project files,
`sse4/designs/SSE4-disc-on-published-laws-design.md`.

## Golden answers

15 lines of `contract.jsonl` move: 124, 125 and 127 (made systems), 353 (their bodies), and 291 to 294, 321, 323 to 325,
330, 352 and 366 by record hashes, two of them with one event. Area files small-bodies (6 lines) and world-stack (2), and
the four formation goldens (growth, upheaval, leftovers, pipeline).

| Line, world | Carbon before | After | First carbon dioxide before | After |
|---|---|---|---|---|
| 125, 1.00 AU, 1.0 Earth | 13.2% | 0.07% | 39,178 bar | 219 bar |
| 125, 0.68 AU, 0.17 Earth | 13.6% | 0.48% | 7,778 bar | 241 bar |
| 125, 1.3 AU, 0.8 to 0.7 Earth | 13.2% | 0.25% | 30,114 bar | 456 bar |
| 124, 0.6 AU, 1.4 to 1.3 Earth | 11.5% | none | 47,407 bar | none |
| 124, 1.5 AU, 0.7 Earth | 13.0% | 0.31% | 19,599 bar | 406 bar |
| 127, 1.00 AU, 1.0 Earth | 14.0% | 2.5% | 41,504 bar | 7,386 bar |
| 125, 2.3 AU, 3 Earths, icy | 8.5% | 7.1% | 31,529 bar | 24,246 bar |
