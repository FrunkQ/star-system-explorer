# SSE4 close-in planet formation: one design judged on the whole population

8 Dec 2026. Thread "Design formation that matches real planets" (Fable, design only). Track letters: CF.
Measured on branch `claude/project-thread-r0zb8v` at 7f2c5cb5 (the re-keyed draws, with the orbit-crossing fix and
the F4/F10 fixes merged in). Probe code and every trial's knobs are in project files at `sse4/formation-design/`.

Nothing in the repo was changed. No test or limit was touched.

**ACCEPTED by Alex, 9 Dec 2026 12:49 UTC** ("Yes to all otherwsie", message cmsg_01GfHXPYo5jriztTyorb19BHG6zRL1F9yAkwbihS4m6waF,
answering the coordinator's summary in which this design's section 9 was item B). All four questions in section 9
stand as recommended: (1) formation is judged on the one scoreboard, rows it cannot yet meet are logged, not
asserted; (2) one pull request and one universe change, two at most, after the re-key; (3) a hump made of
water-rich worlds is accepted if the cited physics gives it, and said so on "How it formed"; (4) a close-in host
share under 25 percent with every constant cited is logged and shipped as the track's named shortfall. Builder:
thread "Fix lost small bodies and giant counts".

## 1. The answer in one page

1. **The radius-gap hump is a symptom. The fault is the whole close-in population.** Measured over 2,000 Sun-like
   systems, the model gives a close-in planet over 1 Earth mass (period under 100 days) to about 12 to 16 percent of
   stars; Kepler says about 30 percent or more. The ones it does make are two to three times too heavy (most are 8 to
   16+ Earth masses; real ones are mostly 3 to 8) and carry five to ten times too much gas (15 to 33 percent; real
   ones 1 to 5). Hot Jupiters (7 percent against about 1), the wide period ratios (2.5 to 2.9 against about 2) and
   the missing hump all follow from those three numbers.
2. **Five tuned constants are standing in for physics that is missing**, and each hides another's error:
   one viscosity of 0.01 used for everything; an envelope cooling time set 10 times outside its published range
   (`KH_COEFF_YR`); a 50-fold brake on giant migration (`TYPE_II_REDUCTION`); a hand-set water-line trap
   (`TRAP_MASS`); a halved torque (`TYPE_I_REDUCTION`). Three more outcomes are drawn where they should be worked
   out: which resonance a pair lands in, whether a chain breaks (a flat 90 percent), and how much gas an impact
   removes (a flat 10 to 50 percent, uncited).
3. **The design is one chain of eight cited mechanisms** (section 5), each a quick sum per planet per step, none
   iterative: two viscosities; one torque law read from the disc; a pebble supply worked out from the disc; one
   envelope law kept as a state from first gas to today; resonance capture by rate; chain breaking by stability;
   impact stripping by a published law; one mass-to-radius door that knows water worlds.
4. **I tried the central pieces on the population before writing this** (section 6, 16 runs of 10,000 systems).
   Honest result: no single change, and no combination I tried, reaches every target. But the lever map is now
   measured, and two results are strong: (a) replacing the tuned cooling time by one envelope law kept as a state
   puts giants at 12 percent, hot Jupiters at 1.5 percent and the +0.3 dex metal ratio at 2.3, all on target, with
   no tuned constant; (b) the cooling coefficient in the code (`LC_COEFF` 0.02) does not match the paper it cites.
5. **The open risk is the share of stars with close-in planets.** Every trial left it between 7 and 24 percent.
   The mass is there (about 60 Earth masses of pebbles per system fall into the star unused); the model's pebble
   supply and embryo rules are sketches. Package CF4 owns this and is the one I cannot promise.
6. **Size: 6 to 9 builder days in eight packages, landed as one pull request and one golden move**, after the
   re-key pull request. The earlier estimate of 3 to 5 days did not include the low host share.
7. **What quick sums cannot match** is listed plainly in section 7, with the logged shortfall each leaves.

Questions for Alex are in section 9 (four, each with a recommendation).

## 2. What the model makes today

One run, every target at once. Sun-like, solar metals, period under 100 days unless said. "Growth" is the end of
the gas disc; "final" is after the violent phase and envelope loss.

| Measure | Model today | Observed | Source |
|---|---|---|---|
| Stars with a planet over 1 Earth mass inside 100 days | 12% final, 16% growth | 30 +- 3% (inside 400 d, over 1 Earth radius) | Zhu et al. 2018, ApJ 860, 101 |
| Close-in cores by mass (2,000 stars): 1-2 / 2-4 / 4-8 / 8-16 / 16+ | 51 / 47 / 53 / 177 / 171 | peaked near 4 Earth masses | Rogers and Owen 2021, MNRAS 503, 1526 |
| Gas share of those cores | 0.4% / 1.8% / 4.6% / 23% / 33% | typically about 4% at birth, 1 to 3% today | Rogers and Owen 2021; Owen and Wu 2017, ApJ 847, 29 |
| Close-in planets over 4 Earth radii | 342 of about 500 | under about 10% of them | Fulton et al. 2017, AJ 154, 109 |
| Hump against valley (2.6-3.0 against 1.8-2.4 Earth radii) | about 1.1, on 4 to 5 planets a bin | about 2 | Fulton and Petigura 2018, AJ 156, 264 |
| Hot Jupiters (inside 0.1 AU) | 7% (10% in one sample of 200) | 0.4 to 1.2% | Wright et al. 2012, ApJ 753, 160; Howard et al. 2012, ApJS 201, 15 |
| Giants inside 10 AU | 24% | 10 to 20% | Cumming et al. 2008, PASP 120, 531; Fulton et al. 2021, ApJS 255, 14 |
| Giants at +0.3 dex / at -0.3 dex | 1.8 times more / 2.8 times fewer | 2.3 times (4 times by Fischer and Valenti) | Johnson et al. 2010, PASP 122, 905; Fischer and Valenti 2005, ApJ 622, 1102 |
| Giants at 1.6 solar masses | 1.24 times solar | 1.4 to 1.8 times | Johnson et al. 2010 |
| Giants at 0.4 solar masses | 0.11 times solar | about 0.4 times | Johnson et al. 2010 |
| Core of a giant, median | 28 Earth masses | about 10 to 20 | Jupiter and Saturn interiors; Bitsch et al. 2019, A&A 623, A88 |
| Median neighbour period ratio | 2.55 to 2.85 | 1.9 to 2.2 | Fabrycky et al. 2014, ApJ 790, 146 |
| Median spacing, mutual Hill radii | 39 | about 20 | Weiss et al. 2018, AJ 155, 48; Pu and Wu 2015, ApJ 807, 44 |
| Pairs near a first-order resonance (mature) | 6 to 11% | 15 +- 2% (70% when young) | Dai et al. 2024, AJ 168, 239 |
| Systems with no small-body cloud | 0 in 200 | debris seen round about 20% (a floor) | Eiroa et al. 2013, A&A 555, A11 |

Why the period ratio belongs on this list: at a fixed spacing in Hill radii, two 15 Earth-mass planets sit 2.1 to 2.5
apart in period and two 5 Earth-mass planets sit 1.7 apart. Kepler's 20 Hill radii and ratio 2 together mean pairs of
about 8 Earth masses each. The model's wide ratios are the heavy cores seen another way, made worse because the new
crossing rule (thread "Fix orbits pumped past their valid range") rightly removes the tight pairs.

Where the solids go, mean per Sun-like system, 153 Earth masses in all (trial run, published constants): fell into
the star as pebbles 61; sublimated ices 23; held in pebble rings 22; left in the bands 26; in bodies 21. Inner
embryos start at 0.002 to 0.05 Earth masses, catch about 1 percent of the passing pebbles, and are cut off when the
first outer core isolates at about 1 Myr. They end at 0.0 to 0.5 Earth masses. Every close-in planet over 2 Earth
masses is an outer core carried in.

## 3. The cause chain

1. **One viscosity, 0.01, does four jobs.** It evolves the disc (reasonable) and also sets the pebble isolation
   mass, the gap depth and the migration brake. Measured midplane turbulence is 1e-4 to 1e-3 (Pinte et al. 2016,
   ApJ 816, 25; Dullemond et al. 2018, ApJL 869, L46; Villenave et al. 2022, ApJ 930, 11; review Rosotti 2023, New
   Astron. Rev. 96, 101674). At 0.01 Bitsch's isolation mass is 31 Earth masses at the water line and 60 to 150 at 4 to
   12 AU, so cores never isolate where they are born; they grow until migration carries them to wherever the
   isolation mass has fallen to their own, 8 to 30 Earth masses.
2. **The water-line trap holds 3 to 15 Earth-mass cores still while they grow**, so what leaves is always heavy.
3. **Heavy cores take gas as mass to the power 1.7**, so a core 2.5 times too heavy holds about 5 times too large a
   gas share. Parked at the inner edge with 25 to 33 percent gas, many tip into runaway: the hot Jupiters.
4. **With cores this heavy, a published cooling time would turn every one into a giant**, so the cooling time was
   pushed to 1e11 years (published 1e8 to 1e10), and giant cores come out at 28 Earth masses.
5. **With gaps this shallow (viscosity 0.01), giants migrate fast**, so a 50-fold brake was added.

The radius-gap test passed before the re-key on 4 or 5 planets a bin.

## 4. The tests: honest, by construction, luck, missing

Nothing here is a request to change a test; that is Alex's call (question 1).

| Check | Verdict | Why |
|---|---|---|
| `growth_tests::population_of_10000_systems`: giants 7.5 to 30% | Honest, loose | A real population claim; passes at 24%. Counted before the violent phase. |
| Same: metal ratios 1.5 to 3.5 each way | Honest | 1.8 up, 2.8 down. Fischer and Valenti's steeper law would fail the up side. |
| Same: M dwarfs under half of solar | Honest but one-sided | Passes at 0.11; the real figure is about 0.4. The shortfall is invisible. |
| Same: F/A stars at least 1.15 times | Honest, fragile | 1.24 here; set three standard errors under the model by the thread that fixed F4. |
| Same: 70% of compact multis chained at the end of the gas | By construction | The resonance is a draw and the orbit is snapped to it. 41 of 42 here; only 2% of stars qualify. |
| Same: super-Earth peak over 3 times the valley | Passes for the wrong reason | The valley is empty because nearly everything above 1.6 Earth radii is missing or above 4. |
| Same: hump over 1.1 times the valley | Luck | 4 to 5 planets a bin. It reads radii before the violent phase and ignores the 342 planets above 4 Earth radii. |
| `violent_tests::population_spacing_and_eccentricities`: period ratio 1.6 to 2.6 | Honest, and failing honestly | 2.55 to 2.85. The cited range is 1.9 to 2.2; the test already allows more. |
| Same: Hill spacing 15 to 40 | On the edge | 39 to 40 against Kepler's 20. |
| Same: under 25% of chains survive | By construction | `CHAIN_BREAK_FRACTION` 0.9 is drawn. |
| Same: multis' eccentricity 0.005 to 0.06 | Circular | `RESIDUAL_E` is "calibrated on Kepler multis". |
| Same: giants' mean eccentricity | Mostly by construction | A Rayleigh 0.3 is drawn from the paper it is tested against. |
| `leftovers_tests::most_systems_keep_small_bodies`, books closing | Honest, absolute | Keep. |
| Hot Jupiter rate | Missing | Nothing asserts it, though a constant's comment says it was calibrated on it. |
| Share of stars with close-in planets, planets per system | Missing | The largest single miss has no check. |
| Core mass and gas share of close-in planets | Missing | The cause of the hump has no check; only its symptom has. |
| Hot Neptune desert, cold Neptunes, young systems in resonance | Missing | |

## 5. The design

One rule for all of it: **a planet's mass, orbit and envelope are states carried forward step by step; every rate
is a published formula of the local disc and the planet; nothing is drawn where it can be worked out, and nothing
reads a planet's age since birth.** All of it stays inside the existing 80-step loop in `growth.rs`, the event
cascade in `violent.rs` and one stepped loss in `early.rs`. Growth costs about 1.5 ms a system today and stays at
a few ms.

Each constant below goes in the block's editable inputs with its citation; any number chosen inside a published
range gets a fudge register row saying so.

**A. Two viscosities.** `DiscParams` gains `alpha_turb` beside `alpha`. Transport `alpha` keeps evolving the disc.
`alpha_turb` sets the isolation mass (Bitsch et al. 2018, already coded), the gap depth and migration brake
(Kanagawa et al. 2018, already coded) and corotation saturation (C). Start with one cited value, 3e-4; a per-disc
spread only if the scoreboard needs it, with a citation and a register row. Removes: the reason for
`TYPE_II_REDUCTION` (at 1e-4 to 1e-3 Kanagawa's own formula slows a Jupiter to millions of years).

**B. Pebble supply from the disc.** Today the flux is the gas accretion rate times the solid fraction, and the
Stokes number is 0.1 everywhere. Replace with Lambrechts and Johansen 2014's drift front (A&A 572, A107, eq. 14:
the flux is what the outward-moving growth front sweeps up, falling slowly as t^-1/3) and a Stokes number from
drift and fragmentation limits (Birnstiel et al. 2012, A&A 539, A148), which is smaller for bare silicate inside
the water line. Embryo seeds: the largest body the streaming instability gives at that place (Liu et al. 2020,
A&A 638, A88) instead of `0.01 sqrt(r)` clamped. This is the package that decides how many stars get close-in
planets, and whether inner rocky embryos can grow before the first outer core isolates (Lambrechts et al. 2019,
A&A 627, A83, find a sharp switch between Mars-sized embryos and super-Earths as the flux doubles).

**C. One torque law.** Paardekooper, Baruteau and Kley 2011 (MNRAS 410, 293): Lindblad plus corotation, saturating
with `alpha_turb` and thermal diffusion, slopes read off the disc, divided by Kanagawa's gap depth. Already
written and saved (`reroll-faults/paardekooper-torque.patch`). Removes `TYPE_I_REDUCTION`, `TRAP_MASS` and the
water-line special case: any trap is where the law's torque changes sign. In my runs the full law and plain
Lindblad differ little at low turbulence, as they should (corotation is saturated above about 1 Earth mass).
The inner edge stops being one number: it is the star's corotation radius from a keyed spin period (T Tauri
stars spin in 1 to 10 days; Lee and Chiang 2017, ApJ 842, 40, show this spread makes Kepler's fall-off inside 10
days), not 0.08 AU for every Sun.

**D. One envelope, kept as a state.** Lee and Chiang 2015 (ApJ 811, 41) used once, from first gas to runaway:
the envelope cools and grows at the rate their scaling gives for its present core mass, envelope mass, local
temperature and dust; it stops cooling while pebbles heat it; runaway begins when gas reaches half the core
(their stated criterion), after which supply through the gap limits it as now (Tanigawa and Tanaka 2016).
In closed form: keep a cooling clock per world and rescale it when the core grows so the envelope mass stays
continuous. Removes `KH_COEFF_YR` and the second, different law after isolation. Gas-poor case from Lee and
Chiang 2016 (ApJ 817, 90). **The builder must take the coefficient and the temperature and dust exponents from
the paper's equations:** the code's 0.02 gives a 7 Earth-mass core 750 Myr to run away, and the paper says
such cores run away within 10 Myr in a gas-rich disc. I could not read the numbered equations from here
(reference to check); 0.06 is my recollection and is what trial 13 used.

**E. Resonance capture by rate.** Which first-order resonance a converging pair lands in follows from how fast
they close against the resonance's strength (Ogihara and Kobayashi 2013, ApJ 775, 34; Batygin 2015, MNRAS 451,
2589): slow pairs stop at 2:1, fast pairs pass to 3:2 and 4:3. One comparison per pair. Removes the 25/50/25
draw.

**F. After the gas: one ordered pass on the same envelope state**, each step writing its loss to the world's
ledger with its cause:
1. *Boil-off* as the disc's pressure goes (Owen and Wu 2016, ApJ 817, 107; Ginzburg, Schlichting and Sari 2016,
   ApJ 825, 29): a closed-form cap on what a core of that mass and temperature can hold. The earlier thread ruled
   boil-off out for 8 to 16 Earth-mass cores, which is right; it matters for the 3 to 8 Earth-mass cores this
   design makes.
2. *Chains break by stability, not a coin.* A chain's chance and date follow from how many planets it has and how
   heavy they are (Matsumoto and Ogihara 2020, ApJ 893, 43; Pichierri and Morbidelli 2020, MNRAS 494, 4950;
   Goldberg, Batygin and Morbidelli 2022, Icarus 388, 115206). Target: Dai et al. 2024's 70, 24 and 15 percent of
   pairs near resonance at under 100 Myr, 0.1 to 1 Gyr and older. Removes `CHAIN_BREAK_FRACTION` and the flat 1 to
   100 Myr draw. The crossing rule the orbits thread added stays as it is.
3. *Impacts strip by a law.* Schlichting, Sari and Yalinewich 2015 (Icarus 247, 81) give the lost share from
   impactor momentum over target momentum; Biersteker and Schlichting 2019 (MNRAS 485, 4454) add the heat that
   follows. Removes the uncited 10 to 50 percent.
4. *XUV loss stepped in time* with a shrinking radius (Owen and Wu 2017), saved as
   `reroll-faults/integrated-envelope-loss.patch`. Add their efficiency falling with escape speed, and Jackson et
   al. 2012's saturation by star type in place of one value for every star.

**G. One mass-to-radius door.** Today `early.rs` and `violent.rs` each have a copy, water adds a flat "half its
mass fraction", and every giant is 11.2 Earth radii. One function: rock and iron (Zeng et al. 2016); water
mantles (Zeng et al. 2019, PNAS 116, 9723); steam over hot water worlds (Aguichine et al. 2021, ApJ 914, 84, a
published table: cited, editable fallback with a register row); hydrogen envelopes (Lopez and Fortney 2014);
giants by mass and heat. A water-rich core of 5 to 10 Earth masses with no hydrogen is 2.0 to 2.6 Earth radii:
on the hump.

**H. One scoreboard.** `scoreboard_probe.rs` (project files) grown into the formation crate's population check:
every row of section 2 from one run through the real pipeline (growth, violent phase, envelope loss, radius),
each with its source and range, counts large enough to mean something (2,000 Sun-like systems give about 500
close-in planets today; the hump rows need bins of 50 or more, so 5,000 when the population is right), and at
least one absolute row (books close; no planet inside the star). Each row is either *must hold* or *logged short*
(printed, with a register row). It replaces no test without Alex's word.

What this deliberately does not add: orbit integration, disc rings and substructure, per-system iteration to a
target, or any special case for the Solar System.

## 6. What the trials showed

Growth stage, 2,000 systems per group, Sun-like solar unless said. Giants and hot Jupiters as shares of stars;
"hosts" is stars with a planet over 1 Earth mass inside 100 days; core counts are 2-4 / 4-8 / 8-16 / 16+ Earth
masses with mean gas share of the 4-8 group. Targets: giants 0.10 to 0.20, hot 0.004 to 0.012, hosts 0.3 or more,
cores mostly 2-8 with gas under 0.05, +0.3 dex ratio about 2.3.

| # | Trial | Giants | Hot | Hosts | Cores 2-4/4-8/8-16/16+ | Gas 4-8 | +0.3 dex |
|---|---|---|---|---|---|---|---|
| 0 | Today | 0.237 | 0.070 | 0.157 | 47/53/177/171 | 0.046 | 1.8 |
| 1 | Turbulence 1e-4, cooling 1e9, no giant brake; today's torque and trap | 0.427 | 0.000 | 0.02 (final) | none carried in | - | - |
| 2 | Full torque, turbulence 1e-4, cooling 1e9 | 0.411 | 0.025 | 0.070 | 48/77/28/0 | 0.075 | 1.4 |
| 3 | Same, turbulence 1e-3 | 0.469 | 0.133 | 0.098 | 70/118/125/2 | 0.072 | 1.4 |
| 4 | Turbulence 1e-4, cooling 1e10 | 0.198 | 0.015 | 0.077 | 64/91/34/0 | 0.125 | 1.7 |
| 5 | Turbulence 1e-4, cooling 1e11 | 0.049 | 0.001 | 0.092 | 66/99/77/0 | 0.068 | 2.7 |
| 6 | Turbulence 3e-4, cooling 1e10 | 0.208 | 0.038 | 0.120 | 99/177/92/0 | 0.133 | 1.7 |
| 7 | Turbulence 3e-4, cooling 1e11 | 0.061 | 0.002 | 0.154 | 136/230/268/0 | 0.059 | 2.4 |
| 8 | Turbulence 1e-3, cooling 1e10 | 0.251 | 0.085 | 0.151 | 108/235/218/3 | 0.099 | 1.7 |
| 9 | Turbulence 1e-3, cooling 1e11 | 0.081 | 0.005 | 0.222 | 146/391/624/7 | 0.051 | 2.4 |
| 10 | As 9, Lindblad only | 0.076 | 0.003 | 0.235 | 285/559/433/1 | 0.053 | 2.3 |
| 11 | Envelope as a state (D), coefficient 0.02, turbulence 3e-4 | 0.022 | 0.000 | 0.157 | 148/230/280/24 | 0.061 | 3.8 |
| 12 | Same, turbulence 1e-3 | 0.029 | 0.000 | 0.226 | 151/364/665/78 | 0.052 | 3.9 |
| **13** | **Envelope as a state, coefficient 0.06, turbulence 3e-4** | **0.117** | **0.015** | 0.141 | 123/205/176/0 | 0.159 | **2.3** |
| 14 | Same, turbulence 1e-3 | 0.154 | 0.026 | 0.204 | 134/326/437/8 | 0.122 | 2.1 |
| 15 | As 13, pebble flux doubled | 0.180 | 0.071 | 0.165 | 101/150/164/1 | 0.126 | 2.0 |
| 16 | As 13, Lindblad only | 0.120 | 0.010 | 0.125 | 107/175/111/0 | 0.165 | 2.2 |

What I take from it:

1. **The cooling law sets the giant rate**: 41, 20, 5 percent for cooling times of 1e9, 1e10, 1e11. It must
   therefore be a law with no free constant. Trial 13 is that: giants 11.7 percent, hot Jupiters 1.5 percent,
   +0.3 dex 2.3 times, giant cores 17 Earth masses. Three targets land together with nothing tuned.
2. **Lower turbulence does shrink cores** (16+ Earth-mass cores vanish, 2 to 8 becomes the largest group) **but
   also stalls migration**, so hosts fall. Turbulence trades core mass against host share; it cannot fix both.
3. **Hosts never passed 24 percent.** Doubling the pebble flux as a blunt test (15) barely moved hosts and tripled
   hot Jupiters, so "more pebbles" alone is not the answer; where and when embryos can use them is (B).
4. **Gas shares of 4 to 8 Earth-mass cores at the end of the disc are 5 to 16 percent.** Real ones start near 4
   percent after boil-off. So step F1 is needed, and the pebble-heating pause in D matters for cores that are
   still fed.
5. **Still off in trial 13**: -0.3 dex ratio 4.0 (too steep); M dwarfs 0.08 of solar (too few); F/A 2.4 times
   (too many; today 1.24 is too few). The isolation mass's scaling with star mass is flagged in the code as an
   extrapolation and is the first suspect.
6. Trials 2 to 16 read radii before the violent phase and before F and G exist, so their radius histograms mean
   little and I do not quote them. None showed a clean valley.

## 7. What quick sums cannot match, and the honest shortfall to log

| Cannot match | Why | Log as |
|---|---|---|
| Fine structure of period ratios (pile-ups just wide of 3:2 and 2:1) | Needs resonant dynamics with damping | Median, resonant share by age and Hill spacing matched; fine structure not attempted |
| Mutual inclinations and how many planets transit together | Needs orbit integration through the instability | Inclinations stay a cited draw |
| Singles against multis in eccentricity (0.3 against 0.05, Van Eylen et al. 2019) | Same | One eccentricity law by impact history; split not claimed |
| Whether the hump is water worlds or rock with hydrogen | The literature is split (Izidoro et al. 2022 and Burn et al. 2024 against Rogers and Owen 2021) | State what the model makes; question 3 |
| The valley's slope with period and star mass | Needs the detailed loss physics | Location and depth at Sun-like stars only |
| Edges of the hot Neptune desert | Roche overflow, tides and loss together | Count only: few 10 to 100 Earth-mass planets inside 5 days |
| Super-Earths and cold Jupiters found together (Zhu and Wu 2018) | Depends on rings and timing no smooth disc has | Report the model's figure; no gate |
| M dwarf giants at the observed rate | Likely needs disc masses and timescales the model does not draw by star mass | A scoreboard row marked short until CF4 and CF5 show otherwise |
| Disc rings and gaps seen by ALMA | Smooth similarity disc | One smooth disc; planetesimal rings only at the lines |
| Any single real system | It is a population model | Solar System stays a catalogue, not a formation target |

And one I cannot yet promise even though it should be reachable: **the host share**. If CF4 ends under 25 percent
with every constant cited, that is logged as the track's main shortfall and brought to Alex, not tuned away.

## 8. Build packages

Opus builder. Each package is run on the scoreboard and its line added to the package log; a package that makes
the board worse overall is stopped and reported, not tuned.

| Pkg | What | Days | Removes |
|---|---|---|---|
| CF0 | Scoreboard H in the crate, through the real pipeline, rows as in section 2; baseline recorded. Each new row seen to go red with its cause removed. | 0.5 | - |
| CF1 | Two viscosities (A) and the full torque (C), inner edge from the star's spin | 1 | `TYPE_I_REDUCTION`, `TYPE_II_REDUCTION`, `TRAP_MASS` |
| CF2 | Envelope as one state (D), coefficients from the papers' equations, pebble-heating pause | 1 to 1.5 | `KH_COEFF_YR`, `LC_COEFF` as coded |
| CF3 | After the gas (F1, F3, F4): boil-off, impact law, stepped XUV, on the same state; radius check moved to after the violent phase | 1 to 1.5 | uncited impact loss; one-shot XUV |
| CF4 | Pebble supply, Stokes number and embryo seeds (B). Decision point on host share. | 1 to 2 | `PEBBLE_FLUX_PER_Z`, fixed `STOKES`, seed clamp |
| CF5 | Capture by rate (E) and chain breaking by stability (F2) | 1 to 1.5 | resonance draw, `CHAIN_BREAK_FRACTION` |
| CF6 | One mass-to-radius door (G) | 0.5 to 1 | two radius copies, flat giant radius |
| CF7 | Star-mass rows (isolation mass scaling, XUV by star type); register rows; engine map entries; design into `handover/design/` | 0.5 | - |

Order matters: CF1 and CF2 fix giants and hot Jupiters; CF3 makes the radius rows readable; CF4 is the risk and
comes after the rest can show it honestly; CF5 needs the lighter planets to judge period ratios.

**Landing.** Every package moves `tests/golden/contract.jsonl` and bumps the generator epoch, and a turn in the core
queue costs 2 to 5 hours. Eight turns would be a week of queue and eight different universes. So: one branch, one
pull request, one turn, one epoch bump, after the re-key pull request has merged. The formation crate's own suite
(about 12 minutes) and the scoreboard gate each package locally; the package log carries the board after each.
The branch merges main daily so the single re-bless at the end is small. If the queue is long when CF3 is done,
CF0 to CF3 can land as a first turn (giants, hot Jupiters and gas shares fixed; host share logged short) and CF4
to CF7 as a second. No more than two.

**Who.** The thread "Fix lost small bodies and giant counts" has the context, wrote two of the three patches this
design reuses, and was told at 12:20 to start a rebuild. Its brief (late gas-poor assembly plus impact stripping)
is steps D and F3 here; this design widens it. The coordinator decides whether it continues under this design or
a fresh builder takes it.

**Ties to open work.** The re-key pull request should not wait for this (the card on parking the hump check is
already with Alex; this design agrees with its recommendation). The orbits thread's crossing rule is kept and
its red period-ratio check is expected to come good at CF5, not before. F10's belts are untouched; the
small-body rows stay on the board so a change in leftover solids is seen.

## 9. Questions for Alex

1. **Judge formation on the one scoreboard, with rows the model cannot yet meet printed and logged instead of
   asserted?** Rows move from "logged short" to "must hold" as packages land, never back without your word. The
   hump check that passed by luck becomes a scoreboard row; nothing else is loosened. *Recommended: yes.*
2. **Land the rebuild as one pull request and one universe change (two at most), after the re-key?**
   *Recommended: yes.* The cost is a large diff reviewed once; the gain is days of queue and one epoch bump.
3. **If the physics makes the sub-Neptune hump out of water-rich worlds with little hydrogen, accept that?** The
   field is split and JWST has not settled it. The other reading (rocky cores with a few percent hydrogen) needs
   close-in planets to form dry, which this model does not do unless CF4 shows otherwise. *Recommended: accept
   whichever the cited physics gives, and say so on the world's "How it formed" card.*
4. **If the share of stars with close-in planets ends under 25 percent with every constant cited, log it and
   ship?** *Recommended: yes, as the track's named shortfall, with the levers not yet tried listed.* The
   alternative is a calibrated flux multiplier with a register row; I would rather not.

## 10. Files

- `sse4/formation-design/scoreboard_probe.rs`: the scoreboard (full pipeline), the fast growth-stage board, and a
  probe of where a system's solids go. Drop into `crates/sse-formation/src/`, add `mod scoreboard_probe;` under
  `cfg(test)`, run with `--ignored --nocapture`; `SB_N` sets systems per group.
- `sse4/formation-design/probe-knobs.patch`: the trial code (the saved torque patch plus knobs read from the
  environment and the envelope clock). Probe quality, not for merging.
- `sse4/formation-design/trial-results.md`: raw output of the runs in section 6.
- `sse4/reroll-faults/`: the earlier thread's findings and three patches.

References marked "to check" by the earlier thread (Izidoro et al. 2022, ApJL 939, L19) were confirmed to exist
and to say what is claimed: rocky planets near 1.4 Earth radii, water-rich near 2.4, giant impacts assumed to
strip hydrogen. Dai et al. 2024, Zhu et al. 2018 and Rogers and Owen 2021 were checked against their abstracts.
Every other citation is from memory and the builder verifies each against the paper before it enters a block,
as the citations register requires.

## 11. Amendments from the build (9 Dec 2026)

From the builder thread "Fix lost small bodies and giant counts", answered by the design thread. Not yet seen by Alex.

1. **The host share is not the miss; planets per host is.** Under Zhu et al. 2018's own definition (over 1 Earth
   radius, inside 400 days) the build gives 0.37 to 0.43 against 0.30. Planets per host is 1.6 to 1.9 against
   3.0 +- 0.3. Section 2's first row compared a narrower cut (over 1 Earth mass, inside 100 days) with Zhu's figure
   and overstated the gap. CF4's named risk, and question 4's shortfall, is now multiplicity.
2. **The period-ratio target is a histogram reading.** Fabrycky et al. 2014 and Steffen and Hwang 2015 give a broad
   peak between 1.5 and 2, not a median. The scoreboard row states the share of pairs between 1.5 and 2 beside the
   model's median; the citation in `violent_tests` claims a median the papers do not give (for Alex or the
   coordinator: a wording fix, not a loosening).
3. **F2, when a chain breaks.** Matsumoto, Nagasawa and Ida 2012 alone keeps nearly every 2:1 and 3:2 chain, so
   static stability cannot give Dai et al. 2024's fall. The rule, in order:
   a. *Too long for its spacing*: a chain with more planets than Matsumoto et al. 2012's critical number for its
      tightest resonance and mass breaks at once (date: gas end plus a keyed crossing time).
   b. *Its planets change mass*: a chain breaks when a member's mass has changed since the gas went by more than
      the threshold of Matsumoto and Ogihara 2020 (ApJ 893, 43; about a tenth, to check against the paper), by
      boil-off, stepped XUV loss or an impact from outside the chain. The date is when the stepped loss crosses the
      threshold, so breaking follows the star's XUV history and bare-rock chains stay whole. One mechanism, already
      computed by CF3.
   c. *Fallback*: for chains a and b leave standing, a break hazard in log time fitted to Dai et al. 2024's three
      points, with a fudge register row. If a and b alone give Dai's curve within its errors, c is switched off.
      While c is on, the resonant-share-by-age row is marked "by construction" on the scoreboard and is not evidence.
   `CHAIN_BREAK_FRACTION` goes either way: its replacement is at worst a cited curve with dates, not a flat coin.
4. **Steam worlds**: if Aguichine et al. 2021's coefficients cannot be fetched, use Turbet et al. 2020 (A&A 638,
   A41), whose fit is printed in the paper (to check); otherwise log steam as short and ship G without it.
5. **F2 as built (9 Dec 14:21)**: rules a and b alone break 13 percent of chains (Matsumoto and Ogihara 2020's
   "about 10 percent" threshold confirmed from the abstract). The board moved the right way (planets per host 1.89
   to 2.22, median period ratio 2.75 to 2.28, Hill spacing 20.6, mature pairs near resonance 0.204 against 0.11 to
   0.19). Rule c is decided on Dai et al. 2024's system-level figure, which the board did not yet carry: the share
   of multi-planet systems with at least one near-commensurable pair (86, 38, 23 percent by age). If the model's
   mature figure is within twice Dai's, c stays off and the row is logged as it reads; if not, c goes on, fitted
   to the system-level points, and both resonance rows are marked "by construction".
6. **CF4 stopped under the design's rule.** The drift-front flux with fragmentation-limited Stokes numbers made the
   board worse (hosts 0.43 to 0.17, +0.3 dex ratio inverted): the front sweeps a 30 AU disc in about 0.3 Myr.
   Stokes numbers alone overshoot (hot Jupiters 12.5 percent). B is not built. `PEBBLE_FLUX_PER_Z` and `STOKES`
   stay, each with a fudge register row saying they are sketches and what was tried. Seeds from Liu et al. 2020 may
   be tried alone as the last step; if the board does not improve they stay too. Multiplicity is logged short, as
   agreed in question 4. Patch kept at `sse4/formation-build/cf4-front-and-stokes.patch`.
