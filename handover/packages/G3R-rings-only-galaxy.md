# G3R: the galaxy is the sum of its rings

Thread "Make rings the galaxy's only star formation" (8 Dec 2026). Alex: "Do it right!" (full refactor). Branch
`claude/project-thread-5pob8l`, off the re-roll branch `claude/project-thread-4rhxgj`.

## What changed

- **One star formation law.** The galaxy steps its rings (`rings::DiscGas`) every ring step; its gas, stars,
  star formation and metals are the rings' sums. The bathtub law (Kennicutt 1998 on the whole disc) is gone.
  Rings form stars by a molecular law: H2 share from midplane pressure (Blitz and Rosolowsky 2006), 2 Gyr H2
  depletion shortening as (1+z)^-0.62 (Tacconi et al. 2018).
- **Discs grow and stars move.** Gas lands in an exponential disc of Mo, Mao and White's lambda / sqrt 2 R_vir(t);
  stars migrate by implicit diffusion (Frankel et al. 2018), one operator for the galaxy and for star draws. The
  disc's scale length is measured off its stars (half their mass-weighted mean radius).
- **Hot halo and cooling.** Cosmic baryons and returning wind gas join a hot reservoir. It cools inside the radius
  where the cooling time, (3/2) n k T / (n_e n_t Lambda_N), equals the dynamical time (Henriques et al. 2015
  S3 to S7; Sutherland and Dopita 1993 CIE table, `cooling.rs`). The tuned hot factor 1/(1+(M/5e11)^2) and the
  tuned quench rule, which together capped every 1e12 to 3e12 halo near 3.5e10 stars, are gone.
- **Black holes.** Radio mode in Croton et al. 2006's form heats a settled hot halo only; k_agn 5e-5 is the one
  fitted number (fudge register). Quasar mode (Croton eq. 8) feeds in mergers and in disc instability.
- **Bars.** A stellar disc above V_max^2 3 R_d / G moves its excess to the bulge (Guo et al. 2011; Henriques 2015
  S1.13), which feeds the hole as a merger of that share (Croton et al. 2016). Without this, black holes grew only
  in major mergers and quiet massive haloes never quenched (cosmic star formation 4.5x high today).
- **Winds.** Henriques 2015 S18 reheating loading on the dark halo's NFW V_max replaces the tuned (v/200)^-2 law;
  reincorporation 3e10 yr x 1e10 / M_vir (their Table S1) replaces the tuned 60 Gyr.
- **Yields.** Weinberg, Andrews and Freudenburg 2017 (Kroupa IMF): oxygen 0.015, core-collapse iron 0.0012, Ia
  iron 0.0017 at 0.77 per event. Kroupa 2001 yields with stars to 100 suns (Vincenzo et al. 2016, y_O 0.034) were
  tried and dropped: they make [alpha/Fe] +0.3 at solar metallicity.
- **Disc heights by age** (from the re-roll work): the vertical heating law lives in `EnvelopeParams`; core collapse
  sits at the young stars' Gaussian height.
- **Locality.** Places in the disc are read in `Galaxy::frame_kpc`, the measured disc as it is with no authored
  edits, so an edit changes nothing before it (G6).

## Numbers (medians of three histories, `GalaxyParams::default()`)

Stars over halo mass against Behroozi et al. 2019:

| Halo | 1e10.5 | 1e11 | 1e11.5 | 1e12 | 1e12.5 | 1e13 | 1e14 |
|---|---|---|---|---|---|---|---|
| Model | 0.0026 | 0.0078 | 0.021 | 0.034 | 0.020 | 0.0093 | 0.0064 |
| Behroozi | 0.002 | 0.005 | 0.015 | 0.03 | 0.025 | 0.016 | 0.004 |

A 1e12 halo grows about 3.2e10 stars, as abundance matching says a typical one does; the Milky Way (6e10) sits
about 0.3 dex above the median. Milky Way-mass star formation today is 2.4 to 4.8 suns a year (the Milky Way's is
1.65, Licquia and Newman 2015).

## Bugs found on the way

- The cooling radius was 2x too big: the cooling time had left out n_e n_t (checked against the L-Galaxies code's
  0.28086 factor).
- An authored merger changed events before it, because places were read in the edited galaxy's present disc.

## Open gaps (not hidden)

Alex's yes of 9 Dec (time box: one more day, then land with gaps logged) covers landing these. No test was
narrowed; each red below stays red in its test until the owner closes it.

- **Disc metals about 0.25 dex low near the Sun, radial gradient too flat** (-0.02 against -0.06 dex/kpc), and
  what follows from it: the Sun's age-mates at -0.28 (Wielen 1996 -0.17), solar gas 4.57 Gyr ago only near the
  centre, no green band 5 Gyr ago, the patch clock's fit (tau at its 100 Gyr cap). Measured cause: the gas the hot
  halo drops back is the disc's own wind gas (Henriques loading about 7 at this mass, back within 0.3 Gyr), so it
  lands at 0.7 solar over an exponential of the halo's landing scale (5.2 kpc today against a measured stellar disc
  of 2.2 kpc); the outer disc sits on that floor (-0.22) and the local enrichment on top is small. Tried and
  reverted: a radial gas inflow growing with radius (Yates et al. 2021, 0.6 km/s per kpc: gradient -0.020 to
  -0.022), and Henriques 2015's full reheat-to-hot-halo plus energy-driven ejection (S20, S21: dwarfs starve,
  M*/Mh at 1e10.5 falls to 3e-4). Owner: GW1 (supply from the web): fresh gas arriving cold along filaments lands
  pristine and outside in, which is the missing low-metal floor; re-measure after it.
- **Big quiet haloes stay star-forming** (the biggest web galaxy, 5e13, SFR 20; a single 1e12.5 history flickers):
  black holes reach 0.1 to 0.2% of their bulges (Kormendy and Ho 2013: about 0.5%) because the median smooth
  histories carry no major mergers to feed them. Owner: GW1 (one merger tree with dated mergers).
- **Baryonic Tully-Fisher slope** 2.93 (test wants above 3; McGaugh 2012 and Lelli et al. 2016 measure 3.85;
  it was 3.04 with the old fixed gas-disc ratio, so the model's slope was already low). The gas disc is now
  measured off the rings and comes out 2.3 to 3.5 times the stars' scale, so less gas sits inside 5 stellar scale
  lengths. Same cause as the metals: the halo's landing scale is wider than the stars' (owner GW1).
- **Gaia-Sausage-like meal**: the host's gas metals drop to 0.83 of their value at the meal (test wants below 0.8);
  the host's gas at 3.8 Gyr is about 1.9e10.
- **After merging the field draw branch** (new draws, so new single realisations): the test galaxy's core-collapse
  rate is 4.77 per century (band to 4.5; it forms stars about twice as fast as the Milky Way, which sits below the
  main sequence), and the share of stars born elsewhere is 7.8%, 7.5%, 38% at 1e11, 1e12, 1e13 (Rodriguez-Gomez et
  al. 2016: a few per cent, 10 to 20%, about half). Both are single galaxies standing in for the Milky Way and for
  a population; GW2's Milky Way-like home (stars 5 to 7e10, quiet since 8 Gyr) and GW1's tree-fed arrivals are the
  owners.
- Kernel test `our_galaxy_s_satellites_are_its_surviving_subhaloes`: the 1.5 r200 bound is the splashback radius
  in R_200m units applied to r_200c. The published bound is about 2.5 r_200c (Gill et al. 2005); a limit change is
  Alex's call.

Speed: the bar check's concentration bisected the halo's history 3,600 times every ring step (95% of a galaxy's
time); it now reads one 129-point table per ask. A fed galaxy takes about 0.5 s instead of 5 s natively, and gh3's
leading-arm population test (300 fed galaxies) about 2 minutes instead of 23.

Closed on 9 Dec: the ex-situ share. Its test averaged six hosts a mass, and one big merger moves a host's share by
tens of per cent, so the means sat within noise (0.078 against 0.075). With 24 hosts a mass (limits unchanged) it
reads 6.9%, 11% and 47% at 1e11, 1e12 and 1e13 (Rodriguez-Gomez et al. 2016: a few per cent, 10 to 20%, about half).

Closed in the time box: satellites. Their grip on their gas (Gunn and Gott) used a fixed gas-disc ratio of 2;
the galaxy now keeps its gas disc's measured scale (`GalaxyState::gas_kpc`, read by infall's grip and the
structure block; the ratio stays only as the fallback for states without it). 109 of 125 small survivors now stop
forming stars (was 64; Wetzel, Tollerud and Weisz 2015: nearly all).

Also closed: C/O (0.35 to 0.44) with a prompt carbon channel from massive stars (Boyea, Johnson and
Weinberg 2025 best fit; see rings.rs yield_cn_cc).

## 13 Dec: what the Milky Way checks and the metals have in common (measured)

Alex 13 Dec: fix every red on this branch, one PR. Two measurements decide the order.

- **An early-forming halo alone does not make a Milky Way.** At 1.0 to 1.3e12, moving formation earlier (Correa
  shift -0.9 to +0.3) moves stars from 2.2 to 6.0e10, but today's star formation stays 3.3 to 4.0 a year and gas
  2.0 to 2.4e10 (Milky Way 1.65 a year, about 1.2e10 gas). So a Milky Way-like home by stars fixes the stars, not the
  supernova rate, the Sun's sky or the glow.
- **Today's star formation and the flat metals share one cause: the winds.** Henriques 2015's loading (about 7 at
  this mass) returns its gas within 0.3 Gyr, so the disc is fed about seven times its star formation in recycled,
  metal-rich gas. Tried: Muratov et al. 2015's FIRE loading (2.9 (1+z)^1.3 (V_c/60)^-1, ^-3.3 below 60 km/s). The
  metals come right (gradient -0.030, the Sun's age-mates -0.04, solar gas 4.57 Gyr ago at 6 kpc), but stars form
  faster (Milky Way mass: 6.7 a year) and 1e11 haloes make 2.7 times Behroozi's stars. Reverted.
- Next: the winds package. The loading must be one published law at every mass, and the radio mode's one fitted
  number refitted with it (fudge row 0330). It is checked against the stellar-to-halo relation, the cosmic star
  formation history, the mass-metallicity relation and the gradient together, then the Milky Way-like home.

## 13 Dec (evening): Henriques 2015's whole supernova feedback; the Milky Way's gradient is rare

- **Budget at Milky Way mass (measured).** Today the hot halo holds 8e10 suns at 0.67 solar and cools 31 a year onto
  the disc; winds at eta about 7 send 28 a year back up. The disc is fed a metal-rich fountain, so the landing gas
  is 0.7 solar and the outer disc cannot be diluted: that is the flat gradient.
- **Built: Henriques et al. 2015 S18 to S22 as one set.** Reheated gas goes to the hot halo; the supernova energy
  reheating leaves over (eps_halo 0.62 (0.5 + (V_vir/100)^-0.8) at most 1, v_SN 630 km/s) lifts hot gas out of the
  halo, back on gamma 30 Gyr x 1e10/M_h. Reionisation: Gnedin 2000's baryon share (alpha 2) with Okamoto et al.
  2008's filtering mass (the L-Galaxies table `input/Mc.txt`, 6.5e9 h^-1 today) on a cumulative baryon budget. The
  tuned preventive term (fudge 0320) is gone: with ejection it double-counted small haloes (1e10.5: 3e-4 against
  Behroozi's 2e-3). Now: 1e10.5 9e-4, 1e11 3.2e-3, 1e12 0.030; satellites 125 of 125 quenched; MZR, SFRD pass.
- **Moved by it.** Ex-situ share 0.088 at 1e11 against 0.063 at 1e12 (was 0.069, 0.112): the old 1e11 hosts held
  8e-3 of their halo in stars (2.6x Behroozi), so the old satellites of 1e12 hosts were overmassive. Rodriguez-Gomez
  et al. 2016 give about 10% at Milky Way mass and in-situ dominance below a few 1e11 suns; the strict order at
  the low end is the test's own. Milky Way black hole: the merger-less stand-in median 1e12 halo has 8.5e5 suns
  (was 1.4e6); with real merger trees (24 hosts) 2.6e6 to 3.7e7 (Sgr A* 4.3e6).
- **The Milky Way's gradient is rare.** 40 histories of a 1e12 halo give -0.017 to -0.026 dex/kpc (about -0.05 per
  scale length), typical of Milky Way-mass discs in MaNGA (Boardman et al. 2020: flatter than the Milky Way in
  physical units). Lian et al. 2023 (arXiv 2306.14100): the Milky Way's outer -0.052 with an inner rise is matched
  by about 1% of MaNGA and 3% of TNG50 look-alikes. Asked Alex whether the median galaxy is judged against the
  surveys with the Milky Way's own numbers as logged rows.
