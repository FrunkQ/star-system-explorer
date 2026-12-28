# Status: Star census (B2 to B6)

Owner thread for B3 (stellar remnants): "Build white dwarfs and pulsars" (from 29 Nov 2026). B2, B4, B5 and B6 have no owner yet; their rows are here so nothing is planned twice (systems audit 29 Nov, question 8). B1 (one body) is the proven core's (`status/proven-core.md`).

Design: `handover/design/SSE4-star-census.md` sections 2 to 4 (catalogue, one-body rule, order). The white dwarf half of ND1 (`handover/design/SSE4-new-physics-demo.md` section 3) rides inside B3: facts only, no colour, so the coloured white dwarf showcase stays Orac's to build. Pulsar and magnetar fields are MF11 (`handover/design/SSE4-magnetic-fields-design.md`); their pictures are XO10 to XO12 (`status/exotic-objects.md`).

Rules this track keeps: physics in formula blocks with sources; published tables only as a cited fallback with a fudge row; class is a label read off facts and never fed back; every figure written before 1 Dec 2026 is unverified (paper search out) and listed below for checking.

## B3 remnants

| Package | State | Needs |
|---|---|---|
| B3a white dwarf surfaces: hydrogen layer at birth with the last thermal pulse drawn from the seed; which gas is on top as it cools (float-up, dilution, mixing); metals from a belt raining in (from the pollution event's date); carbon dredged up; pressure and density where the light leaves; D type read off those facts (DA, DB, DO, DQ, DZ, DC and their extra letters). Op `read_white_dwarf`, area golden `remnants` | **done** 29 Nov, PR 798 (log `handover/packages/B3a.md`); its five blocks run through the physics in force, no Rust copies | none |
| B3b white dwarf cooling by core: the core make-up from the core mass (`sse.remnant.core_ion_mass`: helium 4, carbon-oxygen 13.7, oxygen-neon 17) in Mestel's law (`sse.remnant.mestel_cooling`), closing F-S23; the life line and the night sky share it. Crystallisation and its latent heat (the Gaia Q branch), Debye cooling and black dwarfs past 10^15 yr with TP9 left in F-S37 | built 1 Dec (log `handover/packages/B3b.md`), on a branch; moves six core lines, so it lands in its core lane turn | the core lane |
| B3c neutron stars, part 1: radius (one measured value, a stand-in for an equation of state table) and moment of inertia (`sse.remnant.neutron_star_inertia`); birth spin and field drawn from the seed (F-NS1); magnetic dipole spin-down (`sse.remnant.dipole_spindown`: P, Pdot, power, characteristic age, light cylinder); the death line (`sse.remnant.death_line`). Op `read_neutron_star`, area `remnants`. MF11 part 1 | **done** 1 Dec, PR 810 (log `handover/packages/B3c.md`) | none |
| B3c part 2a: glitches (`sse.pulsar.glitch`, exotic objects 4.3): the rate from the superfluid's share of the spin lost, sizes from one log-normal (F-NS2), dated per year-long bin from the seed; `read_neutron_star` takes `glitches {from_myr, years}` | **done** 1 Dec, PR 833 (log `handover/packages/B3c.md`) | none |
| B3c part 2b: magnetars: a share born with a magnetar field (F-NS3); field decay by Hall drift (`sse.remnant.field_decay`); bursts and giant flares from the field's lost energy (`sse.magnetar.burst_rate`), listed with `bursts {from_myr, years, min_energy_j}`. MF11 magnetar half | **done** 1 Dec, PR 848 (log `handover/packages/B3c.md`) | none; the activity event list, pictures and a flare's reach are XO12 |
| B3d recycled pulsars: a fed neutron star in a pair spun up to the spin equilibrium line (`sse.remnant.magnetosphere`, `sse.remnant.accretion_spin_up`) with its field buried (`sse.remnant.field_burial`, F-NS4); joined into `pair.rs` (BX track, coordinator's go-ahead 1 Dec); MF11 part 2 | **done** 1 Dec, PR 868 (log `handover/packages/B3d.md`) | none |
| B3e facts on the star's row: the white dwarf's atmosphere facts and the neutron star's spin and field on `star.*` and `atmosphere.*` so every reader (class atlas, Data sheet, light) sees them; the class atlas gains DA to DZ and pulsar kinds | the white dwarf half is built (27 Dec 2026, ND5): its air is on the star's own row (`atmosphere.composition.*`, photosphere pressure and density). The neutron star half and the atlas kinds wait; they move core lines | B3a, B3c; the core lane |
| B3f stellar black hole spin from the collapse and from feeding (XO7's spin) | later | B3c |

Ruled 29 Nov (Alex, 21:03 and 21:15): the white dwarf surface processes run only on white dwarfs (switched on by the life line's degenerate remnant phase, a physical state, not the class), since on other stars they make no visible difference; the photosphere, settling and rubble blocks would already work on any star if a real need appears. In the end every white dwarf piece is to live in general equation blocks with no private Rust, shippable as a pack that can be removed, so the Orac demo (no rush) can rebuild it from the paper with ours kept as the answer. Keep new white dwarf pieces easy to lift into such a pack.

Already built by other tracks, so not B3's: supernova and nova events (BX2 part 2 kicks, BX4 novae, type Ia and X-ray binaries, TF1 and TF2 galaxy events). Nebulae round remnants are track O (`read_nebulae`).

## B2, B4, B5, B6 (no owner)

| Package | State | Same work under another name |
|---|---|---|
| B2 evolved stars: horizontal branch, AGB, carbon and S stars, Wolf-Rayet, LBV, variables by instability strip | not started | XO19 (pulsating stars, PR 780), XO14 (winds) |
| B4 binaries fed back: blue stragglers, CVs, X-ray binaries, microquasars, TZOs, sdB, R CrB | partly, as BX1 to BX5 (`status/binaries.md`) | BX track |
| B5 birth and first stars: protostars, Pop III, dark stars, quasi-stars | not started | G track's early universe |
| B6 deep time and exotics: black dwarfs, iron stars, exotic EOS pack | not started | TP9, TP10 |

## Figures to check after the paper search returns (1 Dec 2026)

B3a: Renedo et al. 2010 and Romero et al. 2019 (hydrogen layer 1e-4 at 0.6 solar masses, about 3 dex per solar mass); Iben 1984 and Blöcker 2001 (a fifth leave late in the pulse cycle); Herwig et al. 1999, Bédard et al. 2023 (residual hydrogen to 1e-17); Rolland, Bergeron and Fontaine 2018, Bédard et al. 2022 (the surface-needs table); Koester 2009, Koester, Gänsicke and Farihi 2014 (mixed mass and sinking time table); Zuckerman et al. 2003 and 2010 (calcium thresholds); Pelletier et al. 1986, Dufour et al. 2005 (carbon line and threshold); Bonsor, Mustill and Wyatt 2011, Mustill et al. 2018 (one percent over 1 Gyr); the opacity table (order of magnitude, against Bergeron, Saumon and Wesemael 1995 and Kowalski and Saumon 2006); Bergeron et al. 2011 and Sion et al. 1983 (11000 K and 45000 K line limits).

B3d: Ghosh and Lamb 1979 (disc edge at half the Alfvén radius); Shibazaki et al. 1989 (burial mass 1e-4 solar masses). B3c: Goldreich and Reisenegger 1992, Cumming, Arras and Zweibel 2004, Viganò et al. 2013 (Hall time 1e4 yr at 1e15 G, kept 1e13 G); Kaspi and Beloborodov 2017 (a tenth born magnetars, burst share one half); Olausen and Kaspi 2014 (birth field 3e14 G); Cheng et al. 1996 and Göğüş et al. 2000 (slope 1.66); Hurley et al. 2005 and Palmer et al. 2005 (largest flare); Link, Epstein and Lattimer 1999 (1.4 percent superfluid share); Espinoza et al. 2011 and Lyne et al. 2000 (glitch sizes and healing); Lattimer and Schutz 2005 (inertia fit 0.237, 4.2, 90); Miller et al. 2021 and Riley et al. 2021 (12.4 km); Faucher-Giguère and Kaspi 2006 (300 ± 150 ms, log B 12.65 ± 0.55 G); Chen and Ruderman 1993 (death line 0.17e12 G s^-2); the 10 ms birth floor.
