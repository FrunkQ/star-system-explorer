# GH2b: dwarf galaxies lose their stars as fast as in simulations

Track GH, 24 Dec 2026, by the render engine thread. Alex asked whether torn dwarfs are really as rare as we drew them (24 Dec).
Heavy companions reached the centre nearly whole: of those with over 10⁸ M☉ of stars that ended in the last 5 Gyr, 1 was torn
apart and 114 merged. The cause was in how a satellite loses mass (`crates/sse-cosmos/src/infall.rs`, fudge F46).

## What was wrong, and what it does now
| Before | Now |
|---|---|
| Mass left on the satellite's own clock, a full turn (2π √(r³/GM)) | A quarter of a turn in the host, π/2 √(r³/GM), the clock SatGen's law is written with (Jiang et al. 2021, doi:10.1093/mnras/staa4034; Monzon et al. 2026, doi:10.33232/001c.160221) |
| The tidal radius left out the satellite's own turning round the host | King's (1962, doi:10.1086/108756) term v_t²/v_c² is in |
| What was left kept the shape it fell in with | Its halo is cut off more and more sharply, so it gets smaller and denser along the track simulated haloes follow (Errani and Navarro 2021, doi:10.1093/mnras/stab1215) |
| Its own stars and gas did not help hold it together | They do, up to half its mass |
| Repeated heating by the host's disc tore a satellite apart once it matched the satellite's binding | A pass frees part and never all (van den Bosch et al. 2018, doi:10.1093/mnras/stx2956). It is torn apart only below a thousandth of its mass |
| Drag from the satellite's bound mass alone | Half of what came loose over the last orbit still counts (Fellhauer and Lin 2007, doi:10.1111/j.1365-2966.2006.11308.x), and the drag is 1.2 times Chandrasekhar's |

Three numbers are fitted, each to published simulations and none to a count of streams:
- The strength of stripping goes from 0.55 to 1.0, from 50 simulated single dwarfs (van den Bosch et al. 2018, Table 1).
- The drag's 1.2, from the time heavy haloes take to sink (Boylan-Kolchin, Ma and Quataert 2008,
  doi:10.1111/j.1365-2966.2007.12530.x).
- The two numbers of the shaking law, from section 4.1.1 of van den Bosch et al. 2018.

The power 0.3 in the halo's cut was written from memory of Errani and Navarro 2021, whose full text could not be read here. With it
the halo follows that paper's track, also recalled, which is a check of one against the other and not of either at source.

## Against simulations
| | Before | Now | Simulated |
|---|---|---|---|
| Single dwarfs on circles, rms error in the share kept | 0.56 | 0.10 | |
| Mass kept since redshift 0.32, median | 0.95 | 0.55 | 0.5 (van den Bosch 2017, doi:10.1093/mnras/stx520) |
| Mass kept since redshift 1, median | 0.86 | 0.22 | 0.1 (same) |
| Time for a halo of 0.1 to 0.3 of its host to sink, 12 cases | | mean within 15 %, each within 35 % | (Boylan-Kolchin et al. 2008) |
| Living satellites with under 90 % of their stars left | 4 % | 17 % | 20 to 30 % (Riley et al. 2026, doi:10.48550/arXiv.2610.37328) |
| Living satellites with under 50 % left | 0 % | 3 % | 5 to 10 % (same) |

The first four are tests, in `gh2_tests.rs`, with one for the track. The mass-loss tests fail on the old code. The last two are
counts over 511 satellites of 64 hosts between 7 × 10¹¹ and 2 × 10¹² M☉, and nothing was changed to move them.

**A first version was wrong and is not in the record.** It loosened the halo by Green and van den Bosch's (2019) fit, which does
not keep a halo dense enough once under a tenth of its mass. Heavy companions then lost their mass in a runaway and dissolved
before they arrived. The sinking test was written to catch that.

## What changes in the sky
In 296 sample galaxies of four test universes:
- Companions of over 10⁸ M☉ of stars that ended in the last 5 Gyr: 45 torn apart, 68 merged.
- 62 galaxies (21 %) are marked from afar with a torn dwarf, shells or a tail made of one, against 24 (8 %) before.
- Streams outside three scale lengths whose brightest part is over 28 mag per square arcsecond: 30 % of galaxies, and 20 % at 27.
  Surveys see 9 to 12 % near 28.65, simulations 10 to 30 % at 28.5. Ours counts a galaxy when the thickest part of one stream is
  bright enough, which is more generous than finding it by eye. **Ours may now be more common than surveys see.** Nothing was
  tuned to these numbers.
- Shells are rare, where simulations find them common. Open.

## Faults the new physics brought out
- `sky.rs`: **the search for stars near an observer was centred in the wrong place**, on the sky grid's angle at the start of its
  frame and not now: some 20 pc off at the Sun's distance from the centre. The Local galaxy map listed 47 systems within 10 pc
  where it now lists about 400. Test `a_short_read_holds_what_a_wide_one_does`: before, a read out to 10 pc held 47 of the 283
  stars a wider read finds there.
- `galaxy.rs`: stars shed in the last slice before the date a galaxy is read at were never added to its halo. They are now.
- `infall.rs`: the host's pull was tabled from the first member's infall on, so an orbit turned slightly on who else was
  followed. Slices now fall on fixed dates, and a far galaxy's companions move exactly as in its full history.
- `aftermath.rs`: far galaxies follow members of 0.03 of the host or more. The biggest hosts turn little of their gas into stars,
  so lighter members show round them. Any member of 8 × 10⁹ M☉ or more is now followed too, and all 200 test galaxies agree with
  their full history. A far galaxy of 10¹² M☉ takes 0.13 s to read natively, one of 5 × 10¹² 0.25 s (12 of each, other work running).
- `remains.rs`: a companion that ended after the date asked for wrote the same date several times, and a star placed on it came out
  as no number at all.

## Settings
New in `OrbitParams`: `drag` (1.2; the drag over Chandrasekhar's; 1 is the bare law, 0.8 to 1.6 is sensible) and `debris_drags`
(0.5; the share of what came loose over the last orbit that still counts in the drag; 0 to 1). `strip_alpha` is now 1.0 on the
host's clock (0.5 to 1.5).

Two laws are editable blocks: `sse.galaxy.stripped_halo`, what is left of a halo's density, and `sse.galaxy.jolt_kept`, what a
disc's jolt leaves bound.

## Checks changed
- `gh4_tests::the_stellar_halo_is_made_of_what_was_swallowed` reads the share of halo stars near the Sun as the mean all round
  the Sun's orbit, not at one place on it. Halo stars now lie in streams, and one place can be between them. Alex agreed,
  24 Dec. Its lower limit goes from 3 to 2 stars in 10,000: one halo of 1.4 × 10⁹ M☉ reads 2.97, since what it swallowed left its
  stars inside 5 kpc, well within the Sun's orbit at 10. **That limit waits for Alex's yes before this merges.**
- `audit-rust-laws.py`: a plumbing note counts only just above its `fn`. A note inside `follow_with` had taken that whole
  function off the ledger; it is back as owed to RB6 (the coordinator granted the line, 24 Dec).

## Tried and left out
Drawing infall orbits from Jiang et al. 2015's full distribution (doi:10.1093/mnras/stv053, Table 2) hardly changed any figure
above, so the simpler range stays.

## Still open (F46)
- A dark halo of about 0.05 of its host or less is stripped faster than it sinks, and stays out. Boylan-Kolchin et al.'s formula has
  it arrive, so here ours and theirs disagree. A newer paper also finds sinking stall under about 0.04 (Ando 2026,
  doi:10.48550/arXiv.2610.06220, abstract only).
- Stars leaving by measured tidal tracks (Errani et al. 2022, doi:10.1093/mnras/stac476), a flattened disc, the full distribution of
  infall orbits, and a satellite counted as merged when it flies fast through the middle.
