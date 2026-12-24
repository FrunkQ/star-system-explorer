# GH2b: dwarf galaxies lose their stars as fast as in simulations

Track GH, 24 Dec 2026, by the render engine thread. Alex asked whether torn dwarfs are really as rare as we drew them (24 Dec).
Heavy companions reached the centre nearly whole: of those with over 10⁸ M☉ of stars that ended in the last 5 Gyr, 1 was torn
apart and 114 merged. The cause was in how a satellite loses mass (`crates/sse-cosmos/src/infall.rs`, fudge F46).

## What was wrong, and what it does now
| Before | Now |
|---|---|
| Mass left on the satellite's own clock, a full turn (2π √(r³/GM)) | A quarter of a turn in the host, π/2 √(r³/GM), the clock SatGen's law is written with (Jiang et al. 2021, doi:10.1093/mnras/staa4034; Monzon et al. 2026, doi:10.33232/001c.160221) |
| The tidal radius left out the satellite's own turning round the host | King's (1962, doi:10.1086/108756) term v_t²/v_c² is in |
| What was left kept the shape it fell in with | It loosens as it is stripped, by Green and van den Bosch's (2019, doi:10.1093/mnras/stz2767) fit to simulations |
| Its own stars and gas did not help hold it together | They do, up to half its mass |
| Repeated heating by the host's disc tore a satellite apart once it matched the satellite's binding | A pass frees part and never all: a satellite heated by a hundred times its binding can still keep a fifth of its mass (van den Bosch et al. 2018, doi:10.1093/mnras/stx2956). It is torn apart only below a thousandth of its mass |

The strength α goes from 0.55 to 1.0. It is fitted to 50 simulated single dwarfs (van den Bosch et al. 2018, Table 1), not to
any count of streams: 0.55 leaves an rms error of 0.27 there, 0.8 gives 0.14, 1.0 gives 0.09 and 1.2 gives 0.15.

## Against simulations
| | Before | Now | Simulated |
|---|---|---|---|
| Single dwarfs on circles, rms error in the share kept | 0.56 | 0.09 | |
| Mass kept since redshift 0.32, median | 0.95 | 0.58 | 0.5 (van den Bosch 2017, doi:10.1093/mnras/stx520) |
| Mass kept since redshift 1, median | 0.86 | 0.24 | 0.1 (same) |
| Living satellites with under 90 % of their stars left | 4 % | 20 % | 20 to 30 % (Riley et al. 2026, doi:10.48550/arXiv.2610.37328) |
| Living satellites with under 50 % left | 0 % | 5 % | 5 to 10 % (same) |

The first three are tests, in `gh2_tests.rs`. The two mass-loss tests fail on the old code.

## What changes in the sky
In 296 sample galaxies of four test universes:
- Companions of over 10⁸ M☉ of stars that ended in the last 5 Gyr: 65 torn apart, 34 merged.
- 95 galaxies are marked with a torn dwarf or shells from afar, against about one in twenty before.
- Streams outside three scale lengths that a survey to 28 mag per square arcsecond would reach: 51 % of galaxies, 33 % at 27.
  Surveys see 9 to 12 % near 28.65, simulations 10 to 30 % at 28.5. Ours counts a galaxy when the thickest part of one stream is
  bright enough, which is more generous than finding it by eye. **Ours may now be more common than surveys see.** Nothing was
  tuned to these numbers.
- Shells are rare (1 of the 95), where simulations find them common. Open.

## Two faults the new physics brought out
- `galaxy.rs`: stars shed in the last slice before the date a galaxy is read at were never added to its halo. They are now.
- `infall.rs`: the host's pull was tabled from the first member's infall on, so an orbit turned slightly on who else was
  followed. Slices now fall on fixed dates, and a far galaxy's companions move exactly as in its full history.
- `aftermath.rs`: far galaxies follow members of 0.03 of the host or more. The biggest hosts turn little of their gas into stars,
  so lighter members show round them: 19 were missed in 50 hosts of 5 × 10¹² M☉. Any member of 1.5 × 10¹⁰ M☉ or more is now
  followed too, and all 200 test galaxies agree with their full history. A far galaxy of 10¹² M☉ takes 17 % longer to read, one of
  5 × 10¹² about six times as long (0.38 s natively).

## Tried and left out
Drawing infall orbits from Jiang et al. 2015's full distribution (doi:10.1093/mnras/stv053, Table 2) hardly changed any figure
above, so the simpler range stays.

## Cost
0.21 µs a step against 0.16. One 10¹² M☉ host at Survey level takes 1.24 s natively against 0.92.

## Still open (F46)
Stars leaving by measured tidal tracks (Errani et al. 2022), a flattened disc, the full distribution of infall orbits, and a
satellite counted as merged when it flies fast through the middle.
