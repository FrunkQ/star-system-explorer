# GW0: measure the web's signal (track GW)

Design: `handover/design/SSE4-galaxies-fed-by-the-web-design.md` (accepted by Alex 9 Dec 2026), section 11.
Thread "Make rings the galaxy's only star formation" (the GW builder). No golden moves: nothing reads the door yet.

## What was built

- `sse-cosmos/src/supply.rs`: the pure door `supply::web_numbers(haloes, cache, halo)`. Shells of 1/64 to 8 times
  the halo's mass round its starting point; for each, the linear overdensity and the tidal eigenvalues (the web's
  octaves, interpolated in ln R between the two either side: fudge row `supply-octave-interpolation`). From them:
  the Borzyszkowski et al. 2017 walk (section 3.5, eqs. 3 and 4, read at source: a shell joins when it first
  reaches 1.686, only while e = (lambda1 - lambda3) / (2 delta) < 0.5), its stall and half-mass dates, the next
  shell's ellipticity and growth margin delta - (lambda1 - lambda3) in units of sigma(M), the T-web class at
  about 2 Mpc, and the drift.
- `gw0_tests.rs`: purity (alone, shared cache, reverse order give the same numbers) and the ignored report
  `gw0_report` over the 125 cells round the origin (`cargo test -p sse-cosmos --release -- gw0 --include-ignored --nocapture`).

## Measured (9 Dec 2026, seed gw0, 1,292 haloes above 1e10.5)

| Mass | n | walk reaches 1.686 by today | walk z_half, ln(1+z) | Correa median ln(1+z) |
|---|---|---|---|---|
| 1e10.5 to 1e11.5 | 1127 | 36% | 0.44 | 0.89 |
| 1e11.5 to 1e12.5 | 147 | 30% | 0.61 | 0.80 |
| 1e12.5 to 1e13.5 | 18 | 44% | 0.65 | 0.72 |

Growth margin of the next shell out, by T-web class at 2 Mpc (small haloes; the same pattern at every mass):

| Class | n | margin median (sigma) | share shear-dominated (margin below 0) |
|---|---|---|---|
| Sheet | 128 | -0.46 | 100% |
| Filament | 683 | -0.08 | 65% |
| Knot | 316 | +0.39 | 0% |

- Margin against the cell's overdensity (small haloes): Spearman 0.28, so it carries more than the cell's density.
- No void class appears at 2 Mpc with the test world's T-web threshold (Hahn's 0); the pack's void share (0.77)
  sets a different threshold. GW1 reads the class with the pack's settings.
- Satellites today: 12 of 1,354 catalogued haloes above 3e10 lie inside a bigger one's R_200c (about 1%; in
  simulations 10 to 20% of haloes are subhaloes). Places inside a cell are keyed peaks of six random points.
- Share of a cell's matter in catalogued haloes, cells sorted by overdensity in groups of 41 (mean delta_l -1.77,
  -0.66, +0.40) and the two densest (+1.45): 0.006, 0.41, 0.56, 0.30. Only two cells in the last group, so it is a
  hint, not a trend: the budget cap charges each halo its bin's top mass, so a few big haloes can use up a dense
  cell's budget early. For GW1's closure rows.
- Cost: 1.0 to 1.9 ms a halo natively with a shared cell cache (the design guessed 0.3 ms). Not measured in wasm.

## Decision: the fallback of design section 4.1

The literal stall clock cannot be wired on this catalogue. Haloes are placed on keyed candidate points, not on the
walk's collapsed peaks, so at their own places only a third of them have collapsed by today at all, and the walk's
half-mass dates come out far later than Correa's. Wiring the walk would re-earn neither the mass function nor the
formation times.

The tide's signal is real and has the design's signs: shear-dominated places (sheets, thick filaments) keep the next
matter out, knots let it in. So GW1 takes the fallback:

1. Keep Correa's curve family for the mass line.
2. Delete the tuned `formation_environment` and replace the random half of `formation_scatter`: the halo's rank in
   growth margin, among haloes of its mass, picks its place in the published spread of formation times (low margin:
   formed early, stalled; high: still fed). Rank is taken within half-dex mass bins over the cell and its 26
   neighbours, so it is the same in any order.
3. The residual keyed scatter makes up the published total. What share of the spread the tide explains needs a
   source (Paranjape, Hahn and Sheth 2018 and Ramakrishnan et al. 2019 measure tidal anisotropy against formation
   time and concentration at fixed mass); GW1 reads them and writes the fudge row.
4. No hard stall date: "stalled" is a flag (margin below zero) on the history, not a date.

Open for GW1: the catalogue's places (a halo on its walk's peak would make the stall clock usable; design question
3, "rebuild the catalogue from the web's peaks", was deferred by Alex); satellites as pins; the budget cap.

## GW1 step 1 (built 9 Dec, on the rings branch)

`formation_environment` (tuned 0.3 per unit overdensity) is gone. `formation_tide_share` (0.3, fudge row
`halo-formation-tide-share`, an estimate) sets the share of each halo's formation deviate that comes from the web:
the shear on the next shell out, lambda1 - lambda3 over sigma(2 M), ranked against a Gaussian field's shears (20,000
fixed Doroshkevich draws) and turned into a normal deviate (`supply::shear`, `supply::growth_deviate`). The growth
margin was tried first and dropped: it is negative wherever the field is underdense, so it made void haloes old,
against the published picture (and the web-light check that void galaxies are younger went red). Shear alone puts
knots and voids on the growing side and thick filaments and sheets on the stalled side, as the design says.
