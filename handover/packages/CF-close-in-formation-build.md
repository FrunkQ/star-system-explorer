# CF0 to CF7: close-in formation judged on the whole population

Thread "Build formation that matches real planets", branch `claude/project-thread-g27c5t` (on top of
the field draw branch `claude/project-thread-r0zb8v`). Design: `handover/design/SSE4-close-in-formation-design.md`
(accepted by Alex 9 Dec 2026: one scoreboard with logged-short rows, one PR and one universe change,
a water-rich hump accepted if the physics gives it, a host share under 25% logged rather than tuned).

The board is `crates/sse-formation/src/scoreboard.rs` (`formation_scoreboard`): 2,000 Sun-like systems
through growth, the violent phase and early life, and 2,000 more per comparison population through
growth. `SB_N` sets the count.

## CF0: the board

- 22 rows, each with its observed range and source; three must hold (books close, no world inside its
  star, at most 10% of systems without small bodies). Each must-hold row was seen red with its cause
  present: books_close caught a real leak (below), no_world_inside_its_star went to 31 with the star's
  radius scaled 20 times, systems_without_small_bodies was seen red in RR2 (F10).
- Found and fixed: an embryo that could not gather half its seed mass dropped what it had gathered
  instead of leaving it in the band (`grow`, step 1). One Sun-like system in 2,000 lost solids.
- The sub-Neptune hump check in `growth_tests::population_of_10000_systems` is now the board's
  `radius_gap_hump` row, logged (Alex 9 Dec). Nothing else was loosened.
- Sources checked against the papers for this package: Zhu et al. 2018 (30 +- 3%, 3.0 +- 0.3 planets
  inside 400 days over 1 Earth radius), Weiss et al. 2018 (about 20 mutual Hill radii most common),
  Dai et al. 2024 (15 +- 2% of mature pairs near first-order resonance), Wright et al. 2012
  (1.2 +- 0.38% hot Jupiters, P under 10 days), Mazeh et al. 2016 (Neptune desert). Fabrycky et al.
  2014 and Steffen and Hwang 2015 quote no median period ratio: the 1.9 to 2.2 range is a reading of
  their histograms and the row says so (`violent_tests` cites a median from them that they do not give).

## CF1: two viscosities, one torque, the inner edge from the star's spin

- `DiscParams.alpha_turb` (3e-4, inside Rosotti 2023's 1e-4 to 1e-3) sets pebble isolation, gap depth
  and corotation saturation; `alpha` (0.01) still carries the disc's mass.
- Migration is Paardekooper, Baruteau and Kley 2011's torque (Lindblad plus both corotation parts with
  their saturation), divided by Kanagawa et al. 2018's gap depth, in substeps of at most 5 percent of
  the orbit. Removed: `TYPE_I_REDUCTION`, `TYPE_II_REDUCTION` (the 50-fold giant brake) and
  `TRAP_MASS` with the water-line special case.
- The inner edge is the corotation radius of the young star's spin, keyed: Herbst et al. 2002's Orion
  peaks at about 8 and 2 days (two thirds slow at 0.25 solar masses and up; fast only below), 0.15 dex
  wide (read off their figure, register row). Lee and Chiang 2017 for the truncation.

## CF2: one envelope kept as a state

- Lee and Chiang 2015 eq. 20 (dusty, gas-rich): GCR = 0.16 (f/3) (t/1 Myr)^0.4 (0.02/Z)^0.4 (M/5)^1.7,
  f 3, 2, 1.8 at 0.1, 1, 5 AU. The code's old 0.02 was a third of their gas-poor value and an eighth
  of the gas-rich one. Lee and Chiang 2016's fitted (Sigma/Sigma_MMEN)^0.12 for the thinning disc.
- The envelope's mass is the state: each step its clock is worked back from the present envelope,
  core and gas, so a growing core keeps its envelope and starts cooling it again. Runaway at GCR 0.5
  (their criterion), then as fast as the envelope contracts (Ida and Lin 2004's adopted
  1e9 (M/M_earth)^-3 yr, eq. 34) and the disc supplies through the gap. Removed: `LC_COEFF`, the
  tuned `KH_COEFF_YR` 1e11 and the second law after isolation.
- Not built: the pebble-heating pause. The rewound clock already holds back a core that is still growing.

## CF3: after the gas

- Boil-off (Owen and Wu 2016): as the disc clears the envelope shrinks until the planet, at Lopez and
  Fortney's youngest tabulated age (100 Myr), fits inside 0.1 of its Bondi radius G M / (2 c_s^2), the
  sound speed at the planet's equilibrium temperature (they use the local disc gas: register row).
- High-energy loss stepped to 5 Gyr (Owen and Wu 2017 eq. 19 and 22): L_HE = 10^-3.5 L_sun (M/M_sun)
  for 100 Myr then (t/100 Myr)^-1.5; efficiency 0.1 (v_esc / 15 km/s)^-2 (eq. 31, which they normalised
  on the observed valley: register row). Replaces the one-shot energy test and the flat EFFICIENCY.
- Impacts strip by Schlichting, Sari and Yalinewich 2015's adiabatic law, X = 0.4x + 1.8x^2 - 1.2x^3,
  x = v_imp m / (v_esc M). Replaces the uncited 10 to 50 percent draw (the draw stays, unused, so no
  other draw moves).
- Not built: Biersteker and Schlichting 2019's thermal loss after an impact.
- Close-in 4 to 8 Earth-mass planets now leave the violent phase with 18% gas (median) and keep about 3%
  after 5 Gyr (median of those kept, radius about 2.9 Earth radii): growth still hands over too much gas.

## CF6: one mass-to-radius door (done before CF4, so the radius rows read true while CF4 is judged)

- `early::world_radius` is the only radius: Zeng et al. 2016 rock and iron, swollen by water by Zeng et
  al. 2019's f = 1 + 0.55x - 0.14x^2, plus Lopez and Fortney 2014's envelope; giants by Chen and Kipping
  2017's slopes (M^0.589 below 0.414 Jupiter masses, M^-0.044 above) anchored on Jupiter (register row:
  no heating by the star). `early_life` and the violent phase's encounter radius both use it; the flat
  "half its water fraction" and the flat 11.2 Earth radii are gone.
- Not built: steam over hot water worlds (Aguichine et al. 2021). Their fit form is eq. 29,
  log R = a log M + b + exp(-d (log M + c)), but the coefficients are only on Zenodo
  (doi:10.5281/zenodo.4552188), which this sandbox cannot reach. A session that can fetch it should add
  them as an editable table with a register row.
- What fills the valley and the over-4 bin (2,000 Sun-like systems, inside 100 days, 1 Earth mass up):
  1.8 to 2.4 Earth radii: 85 planets, mean core 7.4 Earth masses, 59 water-rich, mostly bare; over 4:
  101 planets, mean core 9.5, 80 water-rich, all keeping about 15% of their mass as gas (they leave the
  disc with 24%). Boil-off does not bite on them (0.1 Bondi radius is about 9 Earth radii at 1000 K for
  10 Earth masses), as Owen and Wu 2016 also find for heavy cores. The excess is gas taken in the disc by
  cores that sit at 10 to 15 days for millions of years: CF4 (when inner cores form) and CF5 (chains
  breaking into impacts after the gas) are the remaining levers.

## CF5 (first half): capture by rate

- A converging pair is caught in the first first-order resonance it crosses (2:1 to 6:5) only if their
  relative migration time is at least Ogihara and Kobayashi 2013's t_crit = C (M1/M_earth)^-4/3
  (M_star/M_sun)^4/3 T_K (eq. 6, C from Table 2 by resonance and mass ratio; the switch is sharp at low
  eccentricity, so no draw). Otherwise it goes on to the next, or meets the Gladman merge. The 25/50/25
  draw of 2:1, 3:2, 4:3 per embryo is gone.
- Chains break by stability (rule agreed with the design thread 9 Dec): (a) more planets than Matsumoto
  and Ogihara 2020's critical number for the chain's tightest resonance (9 at 2:1, 7 at 3:2, 13 at 4:3,
  6 at 5:4, 7 at 6:5) breaks when the gas goes; (b) otherwise it breaks when a member has lost a tenth
  of its mass (their abstract: "a change of about 10% in planetary mass") to boil-off and starlight,
  dated by the same stepped sums as early life (`early::mass_loss_date`). Impacts from outside already
  unhook the member they hit. `CHAIN_BREAK_FRACTION` (a 90% coin) and its 1 to 100 Myr date draw are gone.
  (c), a hazard fitted to Dai et al. 2024, is not switched on.
- Result over 2,000 Sun-like systems: 1,692 have a chain; 150 break as the gas goes, 33 within 100 Myr,
  38 at 0.1 to 1 Gyr, 4 later, 1,467 never. So (a) and (b) break 13% of chains, where Dai et al. 2024's
  fall from 70% to 15% of pairs near resonance needs most to break. Reported to the design thread.

## CF5 (second half): rule (c), the fitted hazard

- The design thread's switch: (c) goes on only if the mature resonant share after (a) and (b) exceeds
  about 0.46. It read 0.70 (young 0.78, adolescent 0.72), so (c) is on: a chain that (a) and (b) leave
  standing breaks with probability `CHAIN_HAZARD_SHARE` 0.95, at a date log-uniform in
  `CHAIN_HAZARD_MYR` 30 to 3,000 Myr after the gas, keyed per system (`chain-hazard`). Fitted to Dai et
  al. 2024's system-level shares (86% under 100 Myr, 38% at 0.1 to 1 Gyr, 23% past 1 Gyr). Register row
  `cf-chain-ncrit` says so; the three `resonant_systems_*` rows are by construction, not evidence.
- Result: young 0.73, adolescent 0.50, mature 0.28. Cost: the violent phase's breaking is destructive,
  so hosts rise 0.33 to 0.45, planets per host fall 2.22 to 1.84, median period ratio 2.28 to 2.80,
  near-resonant pairs 0.20 to 0.12 (now in range).

## CF4: tried, made the board worse, reverted

- Lambrechts and Johansen 2014 pebble front flux with Birnstiel 2012 fragmentation-limited Stokes
  numbers, as designed. Whole package: hosts 0.17, planets per host 1.31, giants inside 10 au 0.07,
  metal-rich ratio 0.55, F/A ratio 1.0. Stokes number alone: hosts 0.84, hot Jupiters 12.5%, giants 29%.
  Worse on most rows, so stopped and reverted by the rule (a package that makes the board worse is
  stopped, not tuned). Patch kept at project file `sse4/formation-build/cf4-front-and-stokes.patch`.
- The old flux and Stokes number stay, each with its register row (0170, 0180) saying it is a sketch
  and what was tried. Liu 2020 seeds alone were not tried; the 0260 seed row is unchanged.

## CF7: register and the suite

- New rows: `cf-alpha-turb`, `cf-lc16-depletion`, `cf-boil-off-temperature`, `cf-xuv-efficiency`,
  `cf-steam-worlds` (Turbet 2020's table could not be read reliably, so steam worlds are logged short;
  Aguichine 2021's coefficients sit on Zenodo, which this environment cannot reach), `cf-chain-ncrit`.
  Rewritten: 0140, 0150, 0170, 0180, 0190, 0200, 0210, 0220, 0250, 0330, 0520, 0530, 0560, and 0090.
- Multiplicity is the track's logged shortfall under Alex's question 4: about 1.8 to 2.2 planets per
  Kepler-like host against about 3.0. Every constant behind it is cited; it is logged, not tuned.
- Two existing checks go red and were not edited (loosening a check is Alex's call):
  `growth_tests::population_of_10000_systems` (giants at -0.3 dex: metal ratio 3.79 against 1.5 to 3.5)
  and `violent_tests::population_spacing_and_eccentricities` (giant mean eccentricity 0.107 against
  Kipping 2013's 0.12 to 0.35). The chains check passes (4 of 237 multis keep a chain).

## The board after each package (2,000 Sun-like systems; growth stage for the ratio rows)

| Row | Range | Before | CF1 | +CF2 | +CF3 | +CF6, CF5 (a, b) | Final, (c) on |
|---|---|---|---|---|---|---|---|
| kepler_like_hosts | 0.24-0.36 | 0.440 | 0.386 | 0.405 | 0.378 | 0.33 | 0.452 |
| planets_per_kepler_host | 2.4-3.6 | 1.53 | 1.76 | 1.56 | 1.56 | 2.22 | 1.84 |
| close_in_core_median (Me) | 2-8 | 15.0 | 7.5 | 6.6 | 6.6 | 6.3 | 6.7 |
| close_in_gas_share_4_to_8 | 0.005-0.04 | 0.005 | 0.000 | 0.000 | 0.006 | 0.020 | 0.012 |
| close_in_over_4_radii | 0-0.10 | 0.55 | 0.14 | 0.21 | 0.22 | 0.23 | 0.22 |
| radius_gap_hump | 1.5+ | 1.80 | 0.47 | 0.07 | 0.34 | 0.41 | 0.43 |
| radius_gap_peak | 1.5+ | 4.0 | 1.26 | 1.18 | 1.17 | 1.46 | 1.39 |
| hot_neptunes_per_star | 0-0.01 | 0.001 | 0.033 | 0.025 | 0.023 | 0.048 | 0.048 |
| hot_jupiters | 0.004-0.016 | 0.065 | 0.0045 | 0.032 | 0.031 | 0.041 | 0.042 |
| giants_inside_10_au | 0.10-0.20 | 0.220 | 0.056 | 0.118 | 0.122 | 0.113 | 0.113 |
| giant_core_median (Me) | 8-25 | 32.7 | 22.3 | 19.2 | 19.3 | 18.7 | 18.7 |
| giants_metal_rich | 1.5-3.5 | 1.78 | 2.53 | 1.84 | 1.84 | 2.03 | 2.03 |
| giants_metal_poor | 1.5-3.5 | 2.78 | 8.43 | 2.59 | 2.59 | 3.79 | 3.79 |
| giants_f_a_stars | 1.4-1.8 | 1.24 | 2.83 | 2.31 | 2.31 | 2.12 | 2.12 |
| giants_m_dwarfs | 0.25-0.6 | 0.11 | 0.00 | 0.07 | 0.07 | 0.04 | 0.04 |
| period_ratio_median | 1.9-2.2 | 6.27 | 2.44 | 3.04 | 3.09 | 2.28 | 2.80 |
| hill_spacing_median | 15-25 | 27.2 | 23.8 | 25.0 | 23.7 | 20.6 | 24.8 |
| pairs_near_resonance | 0.11-0.19 | 0.047 | 0.128 | 0.135 | 0.142 | 0.204 | 0.122 |
| resonant_systems young / adolescent / mature | 0.60-1 / 0.14-0.62 / 0.17-0.29 | | | | | 0.78 / 0.72 / 0.70 | 0.73 / 0.50 / 0.28 |

CF1 alone dropped giants (the tuned cooling time was still in), as the design expected; with CF2 the
giant rows, core masses and spacing are near or in range. Worse: the radius rows (the valley fills
with bare 4 to 8 Earth-mass water-rich cores: CF3's envelope loss and CF6's radius door own that),
hot Neptunes, and F/A stars now overshoot (CF7's isolation-mass scaling with star mass).
