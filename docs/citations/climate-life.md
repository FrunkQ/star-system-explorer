# Citations: climate and life

**Applied (cite/climate-life PR):** physics P1 (methane lifetime 9.6 → 9.1 yr) and P2 (hydrogen escape 1.3e16 → 6.7e15 mol O2 a year per unit CH4; the old figure was mol H2), metadata M1, M2, M3, M5, M6. Still open: P3 (the air box reads energy caps, not phosphorus-limited production: the cause of about 51% O2 on land worlds), a separate PR with the kernel thread; M4, M7, M8 wait on a read. Rows below record the state found before the fixes.


Scope: `crates/sse-atoms/src/climate.rs`, `packs/base-physics/flows/planet-climate.json` (and its copy in `packs/base-physics/pack.json`), `crates/sse-life/src/*`, `packs/base-life/pack.json`, `packs/base-atlas/pack.json` + `scripts/build-base-atlas.py`, HZ limits found elsewhere (`packs/base-time/pack.json`, `crates/sse-formation/src/early.rs`), handover logs L0 to L2, C2, life and weather design.

**Network note.** WebSearch worked throughout. WebFetch worked for 8 pages, then the shared session budget ran out ("100 per hour, shared by every agent") and every later fetch was refused. So the statuses below separate:
- **verified**: I read the publisher or index page (URL given), or the paper itself.
- **exists (search)**: a search returned the exact title at a publisher or index URL, but I could not open the page. The metadata (volume, page, DOI) and the number used are **not** confirmed beyond that.
- **unverified**: not checked, or checked only against my own memory. Memory is stated as memory and never counted as verification.

Status key: verified / corrected-metadata / corrected-physics / unverified / textbook.

## A. Climate and atmosphere atoms (`crates/sse-atoms/src/climate.rs`)

| Where | Reference as written (short) | Relied on (number/relation as used in code) | Status | What was checked |
|---|---|---|---|---|
| climate.rs:9 (CK) | Catling and Kasting 2017, CUP, chapters 2 and 4, doi:10.1017/9781139020558 | General source for insolation, T_eq, grey greenhouse, scale height, surface pressure, Jeans parameter | unverified (DOI from memory; chapter numbers not checked) | Not fetched (budget). The DOI looks like the right form for this book. The chapter pointers need checking against the table of contents. |
| climate.rs:10 (SEAGER) | Seager 2010, Exoplanet Atmospheres, Princeton, section 3.1 (redistribution factor) | f = 1/4 (whole sphere), 1/2 (day side), 2/3 (no redistribution, substellar) | unverified (section number); physics textbook | The f values are standard (f = 2/3 is the "instant re-radiation" value of Burrows et al. and Seager). Not fetched. |
| climate.rs:11 (PIERRE) | Pierrehumbert 2010, Principles of Planetary Climate, CUP, sections 2.7 and 8.7, doi:10.1017/CBO9780511780783 | Grey Eddington surface temperature | unverified; the section numbers are suspect | From memory, the grey-gas radiative-equilibrium model is in chapter 4 (radiative transfer in temperature-stratified atmospheres), and chapter 8 is about atmospheric evolution. 2.7 and 8.7 do not obviously hold the grey model. Check against the ToC before keeping them. DOI form looks right. |
| atom sse.climate.insolation | (CK) | S = L/(4πd²); test: 1361 W/m² at 1 AU | textbook | Inverse-square law. The 1361 W/m² comes from L_sun (IAU 2015 B3 nominal 3.828e26 W). `crates/sse-atoms/src/tests.rs:328` cites Kopp and Lean 2011 (GRL 38, L01706) and IAU 2015 B3: not fetched; the value is standard. The science text gives orbit-averaged flux as larger by 1/√(1−e²): this is correct for the time-averaged flux at fixed a. |
| atom sse.climate.equilibrium_temperature | (CK, SEAGER) | T_eq = (f S (1−A)/σ)^¼; σ from consts | textbook | Checked by hand: S = 1361, A = 0.306 gives 254.0 K, matching the NASA fact sheet value quoted in the flow test. Mars 209.8 K and Venus 226.6 K are also consistent. The NASA fact sheet pages were not fetched. |
| atom sse.climate.grey_surface_temperature, climate.rs:78 | (CK, PIERRE) | T_s = T_eq (1 + ¾τ)^¼; text "Earth needs τ ≈ 0.83; Venus about 125" | textbook (relation); quoted τ values are slightly off | Eddington grey relation (CK ch. 2 style, from memory). Recomputed: with T_eq = 254.0 K (the value the flow and tests use), 288 K needs τ = 0.870. τ = 0.83 needs T_eq = 255 K. With τ = 0.83 the flow gives 286.7 K, which only just passes its 288 ± 1.5 test. For Venus (737 K, T_eq 226.6 to 232 K), τ = 134 to 148, not 125. Text fix in the fixes file; the code is fine. |
| atom sse.atmosphere.scale_height | (CK) | H = kT/(μ m_u g); air 28.97 | textbook | Standard. μ(air) = 28.97 is correct. |
| atom sse.atmosphere.surface_pressure | (CK) | P = M g/(4πR²) | textbook | Standard thin-shell hydrostatics. |
| atom sse.atmosphere.jeans_parameter, climate.rs:145-147 | CK; Chamberlain and Hunten 1987, Theory of Planetary Atmospheres, 2nd edn, Academic Press | λ = GMm/(kTr); "below ~1.5 pours away, above ~30 stays for Gyr"; "flux falls roughly as λ e^(−λ)" | textbook; one text slip | The Jeans flux is Φ = n v₀/(2√π) (1+λ) e^(−λ), so it goes as **(1+λ)** e^(−λ), not λ e^(−λ) (they differ at small λ). The blow-off value λ ≈ 1.5 and the retention value of a few tens are the usual rules of thumb. The book is a real 1987 2nd edition (from memory; not fetched). |
| packs/base-physics/flows/planet-climate.json tests | "NASA fact sheet" | S 1361, 586.2, 2601.3 W/m²; T_bb 254.0, 209.8, 226.6 K | unverified (fact sheet not fetched); internally consistent | Recomputed from L_sun and a: all match within the stated tolerances. |

## A2. Air that ages (AG1, AG2, AG4; `crates/sse-air`, formula files `atmosphere`, `climate`, `interior`, `surface`)

| Where | Reference as written (short) | Relied on (number/relation as used in code) | Status | What was checked |
|---|---|---|---|---|
| `sse.atmosphere.diffusion_limited_escape` | Zahnle, Gacesa and Catling 2019, arXiv 1809.06960 | eqs. A.43 and A.44: the limit as a law, 3.0e13 per cm² per s on Earth at 200 K | verified | read in full text; the block gives A.44's figure from A.43 |
| `sse.atmosphere.rock_uptake`, `sse.atmosphere.land_runoff` | Graham and Pierrehumbert 2020, arXiv 2004.14058 | eq. 40 and table 1 | verified | read in full text |
| `sse.atmosphere.rock_uptake` | Maher and Chamberlain 2014 | the law Graham and Pierrehumbert start from | unverified | through Graham and Pierrehumbert only |
| `sse.atmosphere.land_runoff` | Priestley and Taylor 1972 | evaporation factor 1.26 | unverified | known value; paper not opened |
| `sse.atmosphere.carbonate_return` | Foley and Smye 2018, arXiv 1712.03614 | eq. 20, breakdown at 835.5 K; section 2.3 | verified | read in full text; the speed of burial comes from the heat engine |
| `sse.heat.plate_speed_by_warmth` | Foley 2015, arXiv 1509.00427 | eq. 17, plate speed against ground warmth | verified | read in full text; the law under it is Foley and Bercovici 2014, not opened |
| `sse.heat.plates_move` | Korenaga 2013 | water weakens a lid so that it breaks | unverified | known review, not opened; the three limits are the surface pack's own |
| `sse.atmosphere.plate_carbon` | Foley 2015, arXiv 1509.00427; Tajika and Matsui 1992 | eqs. 1 to 6 and 25, table 2: half given back at arcs, 0.32 at ridges, melting from 70 km | verified | Foley read in full text; Tajika and Matsui not opened |
| `sse.atmosphere.lid_carbon` | Foley and Smye 2018, arXiv 1712.03614 | eqs. 24 and 29, table 1: a tenth erupts | verified | read in full text |
| `sse.atmosphere.seafloor_uptake` | Foley 2015, arXiv 1509.00427; Sleep, Zahnle and Neuhoff 2001; Mills et al. 2014 | eqs. 7, 25, 30 and 31: 1.75e12 mol a year today | verified | Foley read in full text; the other two not opened |
| `sse.melt.carbon_held` | Guimond et al. 2021, arXiv 2108.13438; Holloway et al. 1992; Grott et al. 2011; Frost 1991 | eqs. 3 to 6 and their constants | verified | Guimond read in full text; the older three not opened |
| `sse.atmosphere.water_splits` | Zahnle et al. 2020, arXiv 2001.00095; Kasting 1990 | table 2: 2.5e12 photons from 170 to 185 nm, a young Sun's 4 times that | verified | Zahnle read in full text; Kasting not opened |
| `optical.absorption` of kind `pair` on the data sheet (`scripts/pair_rows.py`) | Karman et al. 2019, HITRAN collision-induced absorption | the coefficients of eight pairs | verified | read from HITRAN's own files, 27 Dec 2026; title, volume and page checked on OpenAlex |
| `optical.absorption` of kind `lines` on the data sheet (`scripts/line_rows.py`) | Gordon et al. 2026, HITRAN2024, doi:10.1016/j.jqsrt.2026.109807 | lines of NH3, CO, SO2 and H2S up to 2,700 cm-1, with their partition sums | verified | read from hitran.org 28 Dec 2026; the site asks for this citation and names no other terms (its pages searched the same day) |
| `sse.gas.line_band_depth` | Malkmus 1967, doi:10.1364/JOSA.57.000323 | depth of a band of random lines | unverified | known law, paper not opened; held to HITRAN's lines summed one by one (`handover/packages/AG1-data/lines-summed.py`) |
| `crates/sse-air/src/tests.rs` | McKay, Pollack and Courtin 1991, doi 10.1126/science.11538492 | Titan's gases warm it by 21 K, its haze cools it by 9 | verified for the figures | from the abstract; not used to set anything |
| `sse.climate.clear_level`, `sse.climate.held_heat_depth`, `sse.gas.black_body_glow` | Pierrehumbert 2010, Principles of Planetary Climate | radiating levels, skin temperature, slant path 1.66, grey air, Planck's law | unverified | textbook relations; book not opened |
| `sse.climate.wet_air_ceiling` | Goldblatt et al. 2013; Wordsworth and Pierrehumbert 2013, arXiv 1306.3266 | a mostly steam sky sheds 282 W/m² however hot; thick CO2 does not boil a sea by itself | second verified, first unverified | the second read in full text |
| `sse.climate.churning_ceiling` | Robinson and Catling 2014, arXiv 1312.6859 | thick airs churn from near 0.1 bar | verified | title, DOI and the 0.1 bar from the abstract |
| `sse.interior.redox_after_gas` | Kress and Carmichael 1991 | exponent 0.196 of ferric over ferrous on oxygen fugacity | unverified | a later paper gives the refit as 0.20; the equation itself not seen |
| `sse.atmosphere.hydrogen_wind` | Hunten, Pepin and Walker 1987 | heavier gas dragged along by hydrogen's wind | unverified | known law; paper not opened |
| `sse.ocean.gas_in_hot_water` | Fernández-Prini, Alvarez and Harvey 2003 | eq. 1 and table 2: Henry's constants of nine gases in water, cold to near its critical point | unverified | the terms read through the open `iapws` library, 28 Dec 2026; within 8% of Sander 2015 at 298 K; paper not opened |
| `sse.activity.age_as_the_sun` | Skumanich 1972 | spin slows as the square root of age, so liveliness goes by age over churning time squared | unverified | from memory; paper not opened |
| `sse.activity.age_as_the_sun`, its check | Wheatley et al. 2017, arXiv 1605.01564 | TRAPPIST-1: hard light 6 to 9 parts in 10,000 of all its light | verified | abstract read, 28 Dec 2026 |
| `sse.activity.age_as_the_sun`, its check | Ribas et al. 2016, arXiv 1608.06813 | Proxima Centauri's hard light at its planet | verified | table 2 read, 28 Dec 2026 |
| `sse.ocean.gas_in_cool_water` | Sander 2015 | van 't Hoff form; ammonia 59.8 mol/L/atm and 4,200 K, sulphur dioxide 1.32 and 2,900 K | unverified | from memory of the compilation |
| `sse.ocean.sea_holds_gas` | Duan and Sun 2003 | the levelling off under pressure, 4.5% of molecules | unverified | from memory of their table, within about a quarter; paper not opened |
| `sse.ocean.sea_holds_gas` | Kite and Ford 2018, arXiv 1801.00748 | a deep sea sets how much carbon dioxide stays aloft | unverified | named for the idea; no figure taken |
| `sse.atmosphere.birth_nitrogen` | Bergin et al. 2015, arXiv 1507.04756; Lodders 2021; Mumma and Charnley 2011 | table S1: C/N 45 to 56 in L and LL chondrites; nitrogen over carbon in CI chondrites; ammonia in comets' ice | verified | Bergin read in full text; the other two not opened |

## B. Box B: budget (`crates/sse-life/src/budget.rs`, `packs/base-life` `life_budget`)

| Where | Reference as written (short) | Relied on | Status | What was checked |
|---|---|---|---|---|
| budget.rs:143-148 | CODATA constants | h, c, k_B, σ, Wien b = 2.897771955e-3 m K, year 3.15576e7 s | textbook | Exact SI values (2019 SI) and CODATA 2018 σ and b. All correct. |
| budget.rs:150-167 band_fraction | Planck law | Simpson integral of B_λ(T) over the band × π/(σT⁴) | textbook | Correct normalisation (π B_λ integrated gives σT⁴). The tests check that the 400-700 nm share is 0.34 to 0.40 for a 500 nm peak. |
| pack:442 j_per_g_carbon = 39900 | "about 479 kJ per mole CH2O … standard free energy of photosynthesis" | 39 900 J per g C | textbook (consistent) | ΔG° of glucose formation is about 2870 kJ/mol, i.e. 478 kJ per mol C, i.e. 39.9 kJ per g C. Correct. |
| pack:443 window_k lower 253 K | Clarke et al. 2013 | 253 K | exists (search) | Search found "A low temperature limit for life on Earth" (Clarke et al., PLoS ONE 2013) at UEA (https://research-portal.uea.ac.uk/en/publications/a-low-temperature-limit-for-life-on-earth/). From memory, its limit is about −20 °C (cells vitrify); page not opened. No DOI is given in the pack. |
| pack:443 window_k upper 395 K | Takai et al. 2008, Methanopyrus kandleri strain 116 | 395 K (122 °C) | exists (search) | ADS bibcode 2008PNAS..10510949T, title "Cell proliferation at 122 °C and isotopically heavy CH4 production by a hyperthermophilic methanogen under high-pressure cultivation" (https://ui.adsabs.harvard.edu/abs/2008PNAS..10510949T/abstract). 122 °C = 395.15 K. Correct. No DOI is given in the pack. |
| pack:444 min_water_activity 0.585 | Stevenson et al. **2015** | 0.585 | **corrected-metadata** | Search: the 0.585 result is "Aspergillus penicillioides differentiation and cell division at 0.585 water activity", Environmental Microbiology, PubMed 27871132 (https://pubmed.ncbi.nlm.nih.gov/27871132/). That is Stevenson et al. 2017 (Environ. Microbiol. 19, 687; volume and page from memory). The 2015 Stevenson paper (ISME J, "Is there a common water-activity limit for the three domains of life?") gives about 0.61. The number is right; the year is wrong. |
| pack:445 max_dose 1e6 mSv/yr | Daly 2009 | 1000 Sv/yr (about 0.11 Gy/h) | unverified | From memory, Daly 2009 (Nat. Rev. Microbiol. 7, 237) says D. radiodurans grows under about 60 Gy/h. So 0.1 Gy/h is a conservative cap, which matches the wording "within". Not fetched. |
| pack:446 light_efficiency 0.006 | Field et al. 1998, 105 Gt C/yr | 0.6% of 400-700 nm light stored as fixed carbon | exists (search); value derived, not quoted | Search found "Primary production of the biosphere: integrating terrestrial and oceanic components", Science 281, 237 (marineinfo, bionumbers). From memory: 104.9 Pg C/yr (ocean 48.5, land 56.4). Field does not quote 0.6%; it is a derived global mean. Recomputed: 56.4 Pg C × 39.9 kJ/g over the PAR reaching land comes to about 0.6%, so the number is self-consistent. Give the DOI 10.1126/science.281.5374.237 (from memory). |
| budget_tests.rs:49, L1a.md:33 | Field 1998 "ocean 48.5, land 56.4" | test ranges | exists (search) | As above. |
| pack:447 c_per_donor | Widdel et al. 1993; Canfield et al. 2006; Kharecha et al. 2005; McCollom and Amend 2005 | 4 Fe²⁺ per C (0.25); 2 H₂ per C (0.5); 0.1, 0.2, 0.01 yields | textbook (stoichiometry); unverified (citations) | 4Fe²⁺ + CO₂ + 11H₂O → CH₂O + 4Fe(OH)₃ + 8H⁺ and 2H₂ + CO₂ → CH₂O + H₂O are standard. The chemolithotroph and methanogen yields are stated as order-of-magnitude. None of the papers was fetched. |
| scenario.rs:86-88, L1a.md:47 | Canfield, Rosing and Bjerrum 2006 (table 12): Fe-based 1.7 to 5.0e14 mol C/yr | Fixture fe2 1e15 mol/yr | unverified | Not fetched. Phil. Trans. R. Soc. B 361, 1819 (from memory). |
| pack:448 reuse 1000 ocean / 46 land | Benitez-Nelson 2000; Cleveland et al. 2013 | P recycling factors | unverified | Benitez-Nelson 2000 (Earth-Sci. Rev. 51, 109) and Cleveland et al. 2013 (PNAS 110, 12733, "Patterns of new versus recycled primary production in the terrestrial biosphere") are from memory. I could not confirm the "46" figure. |
| pack:449 c_per_p | Redfield 1958; Cleveland and Liptzin 2007 | 106 water, 1000 land plants, 186 soil | partly unverified | 106:16:1 is usually credited to Redfield, Ketchum and Richards 1963; Redfield 1958 (Am. Sci. 46, 205) gave the ratio idea. Soil 186:13:1 is Cleveland and Liptzin 2007 (Biogeochemistry 85, 235), from memory. The "about 1000:1 in land plants" is not what that paper is known for; foliar C:P is about 1200:1 in McGroddy et al. 2004. Check the attribution. |
| pack:450 residence_yr | Bar-On et al. 2018; Field 1998; Hoehler and Jørgensen 2013 | ocean-sunlit 0.05 yr, land 10 yr, deep crust 1000 yr | exists (search) for Bar-On; numbers partly suspect | Search found Bar-On, Phillips and Milo 2018, "The biomass distribution on Earth", PNAS 115, 6506 (PMC6016768; bionumbers: plants about 80% of the total). From memory, Bar-On give 550 Gt C total and 450 Gt C plants (consistent with land 10 yr = 450/56). The "about 6 Gt C" is Bar-On's **total marine** biomass, not marine producers (about 1 Gt C, memory). The 0.05 yr is within days to weeks either way. Flagged, not changed. |
| budget.rs:384-387 | Bar-On et al. 2018 | Earth 550 Gt C; class thresholds | exists (search) | As above. The class thresholds are a pack-style choice (fudge register). |
| pack:451 transfer_efficiency 0.1 | Lindeman 1942; Pauly and Christensen 1995 | 10% | unverified (classic) | Lindeman 1942 (Ecology 23, 399) and Pauly and Christensen 1995 (Nature 374, 255) give about 10% (memory). |
| pack:452 low_power_levels 2 | Catling et al. 2005 | anaerobic about 1/10 of the energy | unverified | Catling, Glein, Zahnle and McKay 2005, Astrobiology 5, 415 (memory). |
| pack `life_budget.maintenance.laboratory_w_per_cmol`, `ea_j_mol` (LE1) | Tijhuis, van Loosdrecht and Heijnen 1993, Biotechnology and Bioengineering 42, 509 | 4.5 kJ per C-mol per hour (1.25 W) at 298 K, activation energy 69.4 kJ per mol | unverified | moved from `life_gradients` unchanged; recalled, paper search out until 1 Dec 2026 |
| pack `life_budget.maintenance.starved_w_per_cmol` (LE1) | LaRowe and Amend 2015, Frontiers in Microbiology 6:718; Hoehler and Jørgensen 2013, Nature Reviews Microbiology 11, 83 | basal power about 1e-20 W per cell, at about 1e-14 g C per cell: 1.2e-5 W per C-mol | unverified | LaRowe and Amend was read on 19 Nov for the evolution design; this per-cell figure and the cell carbon were not re-read |
| pack `life_budget.maintenance.thinnest_life_gc_m3` (LE1) | D'Hondt et al. 2009, PNAS 106, 11651; Kallmeyer et al. 2012, PNAS 109, 16213 | about 1e3 cells per cm³ in South Pacific Gyre sediment, at about 1e-14 g C per cell | unverified | recalled |
| `ledger.rs` `petela` (LE2) | Petela 1964, Journal of Heat Transfer 86, 187 | exergy share of black-body radiation 1 − 4/3 x + 1/3 x⁴, x = T₀/T_source; about 0.93 for sunlight at 288 K | unverified | the formula is textbook (Petela's); the test checks 0.93 and 0.87 |
| pack `life_budget.sizes` (LE3) | Damuth 1981, Nature 290, 699; Kleiber 1932, Hilgardia 6, 315; Gillooly et al. 2001, Science 293, 2248 | numbers fall as M^-3/4 within a level; B = b0 M^3/4 exp(-E/kT) | unverified | recalled |
| pack `life_budget.sizes.b0_w` (LE3) | Hemmingsen 1960, Reports of the Steno Memorial Hospital 9 (as quoted by Peters 1983) | 4.1, 0.14 and 0.018 W kg^-3/4 (warm-blooded at 39 C, cold-blooded and single cells at 20 C) | unverified | recalled |
| `biosphere_tests.rs` land grazers (LE3) | Bar-On, Phillips and Milo 2018, PNAS 115, 6506 | land mammals about 0.17 Gt C (livestock 0.1, people 0.06, wild 0.007); animals about 15% carbon by wet mass | unverified | recalled; the check is a factor of ten either way |
| pack `life_history.spread` (LE4) | Fisher 1937, Annals of Eugenics 7, 355; Skellam 1951, Biometrika 38, 196; Savage et al. 2004, American Naturalist 163, 429; Okubo 1971, Deep-Sea Research 18, 789; Clark et al. 1998, BioScience 48, 13 | v = 2 sqrt(r D); r_max about 1 a day for a cell; ocean eddy mixing about 1e3 m^2/s; trees moved 100 to 1000 m a year | unverified | recalled |

## C. Boxes C to E: history (`life_history`)

| Where | Reference as written (short) | Relied on | Status | What was checked |
|---|---|---|---|---|
| pack:664 origin_rate | Rosing 1999; Ohtomo et al. 2014 | tuned rate 0.0018/Myr | unverified; tuned (fudge) | Science 283, 674 and Nature Geosci. 7, 25 (memory). The rate is tuned, as the pack says. |
| pack:665 settings | Russell and Martin 2004; Lane 2015; Damer and Deamer 2020; Chyba and Sagan 1992; Hazen and Sverjensky 2010 | relative weights | unverified | Weights only; nothing numeric is taken from these papers. |
| pack:666 population_exponent 0.25 | Lynch 2007 | 0.25 | unverified; tuned | The pack itself says 0.25 is a choice. |
| pack:667, biosphere.rs:380 activation 0.65 eV | Gillooly et al. 2001 | E = 0.65 eV, k_B = 8.617333e-5 eV/K | unverified (paper); constant textbook | Gillooly et al. 2001 (Science 293, 2248) is about metabolic rate. Generation and development time is Gillooly et al. 2002 (Nature 417, 70). Both give about 0.6 to 0.7 eV (memory). k_B in eV/K is correct. |
| pack:668 rates | Tice and Lowe 2004; Lyons et al. 2014; Knoll 2014; Sperling et al. 2013; Kenrick et al. 2012 | tuned waiting times | unverified; tuned | Dates only: 3.4 Ga, 2.4 Ga, about 1.8 Ga, Ediacaran. These are standard (memory). |
| pack:670 recovery_myr 10 | Kirchner and Weil 2000 | 10 Myr | unverified | Nature 404, 177 (memory): about 10 Myr lag. |
| scenario.rs:171-249 Earth timeline | Lyons et al. 2014; dates of GOE, Huronian, Sturtian, end-Permian, end-K | 2100, 2170, 3853, 4318, 4504 Myr after formation | textbook (dates) | These convert to 2.47, 2.40, 0.717, 0.252 and 0.066 Ga. All are consistent with standard ages (Sturtian onset 717 Ma, P-T 251.9 Ma, K-Pg 66.0 Ma). |
| scenario.rs:296-313 world physics | "Williams, NASA planetary fact sheets" | g, air density, day, tilt | unverified (fact sheets not fetched); values look right | Earth 9.81 and 1.225; Mars 3.71 and 0.020; Titan 1.352 and 5.4; Venus 8.87 and 65; Europa day 85.2 h; Titan 382.7 h; Venus solar day 2802 h. All agree with memory of the fact sheets. |

## D. Box F: biosphere traits (`biosphere.rs`)

| Where | Reference as written (short) | Relied on | Status | What was checked |
|---|---|---|---|---|
| biosphere.rs:345, L1c.md:34 | Kiang et al. 2007 | photon-flux peak λ = 3.670e6 nm K / Teff | textbook (constant); see pack:701 for the Kiang page | The peak of photon radiance per unit wavelength is at λT = 3669.7 μm K. Correct. |
| biosphere.rs:134, L1c.md:37 | Koch et al. 2004 | tallest tree 130 m × g⊕/g | unverified | Nature 428, 851, "The limits to tree height", predicted a maximum of about 122 to 130 m (memory). The 1/g scaling is a sketch (fudge register). |
| biosphere.rs:132-133 | none | land animal 7e4 kg × g^−3; flyer 250 kg × (ρ/1.225)^1.5 g^−3.5 | no source (fudge) | 7e4 kg is about a large sauropod and 250 kg about Quetzalcoatlus, but no scaling source is cited. See the fudges file. |
| biosphere.rs:310 | none | dry mass = C / 0.5 | textbook | Biomass is about 50% carbon by dry mass. |

## E. Box H: air box (`feedback.rs`, `life_feedback`) — feeds the oxygen history

| Where | Reference as written (short) | Relied on | Status | What was checked |
|---|---|---|---|---|
| pack:738, feedback.rs:11 | Catling and Claire 2005, doi:10.1016/j.epsl.2005.06.013 | Oxygen as a source and sink balance | **verified** | Read https://faculty.washington.edu/dcatling/papers_mine/Catling2005-EPSL.pdf. EPSL 237, 1-20, DOI matches. |
| feedback.rs:66-69 reductant_mol_yr 3e12 | (Catling and Claire 2005) | 3e12 mol O₂-eq/yr today | **verified** | Same PDF: volcanic and metamorphic reducing gases about 1/6 of the sinks, about 3 Tmol O₂/yr. |
| feedback.rs:71 weathering_pal 6.5e12 | (Holland 1978; Bolton et al. 2006) | 6.5e12 mol/yr at PAL | verified as a derived value, with a caveat | Catling and Claire 2005 give the modern sources as organic burial 10.0 ± 3.3 and pyrite burial 7.8 ± 4.0 Tmol O₂/yr, with oxidative weathering about 15 Tmol/yr. The box has no pyrite source, so 6.5e12 is about the organic-only balance (10 − 3). That is defensible only if the box's burial term reproduces about 10 Tmol/yr for Earth. It does not, for the reason in the next row. |
| feedback.rs:67 burial_fraction 0.001 | (implied) | 0.1% of oxygenic production | consistent with sources **only if applied to real NPP** | 10 Tmol C/yr (Catling and Claire 2005) against Field's about 8.7e15 mol C/yr NPP is 0.0011. But `history.rs:524-526` passes **energy caps by metabolism** (`HabitatBudget::by_metabolism`, set before the phosphorus cap at `budget.rs:320`), not realised production. Earth's ocean oxygenic cap is about 118 Gt C/yr (light-limited) against realised production of 38 (nutrient-limited). See the physics fixes. |
| feedback.rs:72 pal_mol 3.78e19, :65 air_mol 1.8e20 | (Catling and Claire 2005) | O₂ inventory; moles of air | **verified** (O₂); textbook (air) | The PDF gives the atmosphere's O₂ as about 3.8e7 Tmol = 3.8e19 mol. Air: 5.15e18 kg / 0.02897 kg/mol = 1.78e20 mol. |
| pack:739, feedback.rs:54-56 escape_mol_yr_per_f 1.3e16 | Catling, Zahnle and McKay 2001, doi:10.1126/science.1061976 | 1.3e16 "mol O₂-equivalent a year per unit CH4 mixing ratio" | **corrected-physics** (factor 2) | ADS (https://ui.adsabs.harvard.edu/abs/2001Sci...293..839C/abstract): Science 293, 839, DOI matches. The relation, from Catling and Claire 2005 eq. 4 (PDF above): Φ = 2.5e13 f_T(H₂) H₂ molecules cm⁻² s⁻¹, with f_T = f_H₂ + 2 f_CH₄ + … For f_CH₄ = 1 that is 5e13 H₂ cm⁻² s⁻¹ × 5.10e18 cm² × 3.156e7 s / N_A = **1.34e16 mol H₂/yr**. Losing 2 H₂ (4 H) leaves 1 O₂ (net 2H₂O → O₂ + 4H↑), so this is **6.7e15 mol O₂-eq/yr**. The code's 1.3e16 is the H₂ figure labelled as O₂. **L2-feed (27 Nov 2026, branch):** the setting is gone; the box runs the block `sse.atmosphere.diffusion_limited_escape` (2.5e13 f_T cm⁻² s⁻¹ over the world's area, two H₂ to one O₂), 6.68e15 mol O₂-eq a year per unit f_CH₄ for Earth. |
| pack:740 | Holland 2002, doi:10.1016/S0016-7037(02)00950-X; Kump and Barley 2007, doi:10.1038/nature06058 | "Declining reducing gas flux as the interior cools sets the timing"; exp decline, τ 2000 Myr | **corrected-metadata** (claim wording); τ is a stand-in | Holland: GCA 66(21), 3811-3826, DOI matches (https://nosamsresearch.whoi.edu/node/2118). Its mechanism is a gradual change in the **composition (oxidation state)** of volcanic and hydrothermal gases, not interior cooling. Kump and Barley: Nature 448, 1033-1036, DOI matches (https://ideas.repec.org/a/nat/nature/v448y2007i7157d10.1038_nature06058.html). Its mechanism is a **shift from submarine to subaerial volcanism** with continental stabilisation about 2.5 Ga. Neither gives τ = 2000 Myr. |
| pack:741 | Goldblatt, Lenton and Watson 2006, doi:10.1038/nature05169 | Bistability (cited for context; nothing numeric used) | **verified** | https://ideas.repec.org/a/nat/nature/v443y2006i7112d10.1038_nature05169.html: Nature 443, 683-686, DOI matches. |
| pack:742, feedback.rs:43-45 weathering ∝ √(O₂/PAL) | Holland 1978 (book); Bolton, Berner and Petsch 2006, doi:10.2475/ajs.306.8.575 | exponent 0.5 | exists (search); attribution doubtful | Search found "The weathering of sedimentary organic matter as a control on atmospheric O2: II. Theoretical modeling", AJS 306 (ajsonline.org/article/61619), but I could not open it to check the DOI string. From memory, Bolton et al. find kerogen weathering **largely insensitive** to O₂ above a few % PAL (erosion-limited), which argues against √O₂. The usual source for (O₂/PAL)^0.5 is the COPSE model (Bergman, Lenton and Watson 2004, AJS 304, 397; memory). Holland 1978 is a real book (memory). Status of the exponent: unverified. |
| pack:743, feedback.rs:57-58 land_weathering_factor 4 | Berner 1997, doi:10.1126/science.276.5312.544 | weathering × 4 with land plants; co2_rel = 1/4 | exists (search); the co2_rel mapping is a fudge | Search found "The Rise of Plants and Their Effect on Weathering and Atmospheric CO2" (scilit; EPA HERO). Volume 276, 544 from memory. A plant factor of about 4 (GEOCARB f_E) is plausible (memory). Setting CO₂ = 1/factor ignores the temperature feedback (fudge register). |
| pack:744, feedback.rs:75 ch4_life_oxic_yr 9.6 | Prather, Holmes and Hsu 2012, doi:10.1029/2012GL051440: "about 9.6 yr" | τ_CH₄ = 9.6 yr | **corrected-physics** | Read https://myweb.fsu.edu/cdholmes/pubs/prather2012.pdf. GRL 39, L09803, DOI matches. Present-day **total atmospheric lifetime 9.1 ± 0.9 yr** (Table 1, abstract; Table A2 9.14 yr). Tropospheric OH lifetime 11.2 ± 1.3 yr; stratosphere 120 yr; soil 150 yr; perturbation lifetime 12.4 yr. 9.6 is not in the paper. |
| pack:744 ch4_life_anoxic_yr 1000 | Pavlov et al. 2000, doi:10.1029/1999JE001134 | 1000 yr | exists (search) for the paper; the number is unverified | Search found "Greenhouse warming by CH4 in the atmosphere of early Earth" (EarthRef ERR 61317; PSU Pure). JGR 105(E5), 11981 from memory. I did not see the 1000 yr figure; anoxic lifetimes of order 10³ to 10⁴ yr are typical (memory). |
| feedback.rs:73 decay_methane_oxic 0.0025 vs signatures.rs:107 0.005 | Reeburgh 2007 (pack:702: "about 0.5%") | 0.25% in box H, 0.5% in box I | inconsistent (fudge); unverified | The two boxes use different shares for the same thing. Reeburgh 2007 (Chem. Rev. 107, 486, "Oceanic methane biogeochemistry") was not fetched. From memory, Reeburgh gives a global CH₄ budget (about 600 Tg CH₄/yr total, including anthropogenic), not a share of NPP. 0.5% matches total emissions over NPP; 0.25% matches natural emissions. |
| feedback.rs:300-303 | none | oxygenated = O₂ ≥ 1% for 200 Myr | definition (fudge) | A choice, not physics. |

## F. Box I: signatures (`signatures.rs`, `life_signatures`)

| Where | Reference as written (short) | Relied on | Status | What was checked |
|---|---|---|---|---|
| pack:697 | Meadows et al. 2018, Astrobiology 18, 630 | context, false positives | unverified (memory: correct) | Not fetched. Title from memory: "Exoplanet biosignatures: understanding oxygen as a biosignature in the context of its environment". DOI 10.1089/ast.2017.1727 (memory). |
| pack:698 | Krissansen-Totton, Olson and Catling 2018, Sci. Adv. 4, eaao5747 | O₂-CH₄ disequilibrium (LR 20 is a choice) | unverified (memory: correct) | Not fetched. DOI 10.1126/sciadv.aao5747 (memory). |
| pack:699 | Luger and Barnes 2015, Astrobiology 15, 119 | abiotic O₂ round M dwarfs; m_dwarf_teff 3900 K | unverified (memory: correct) | Not fetched. DOI 10.1089/ast.2014.1231 (memory). The 3900 K cut is a choice. |
| pack:700 | Seager, Turner, Schafer and Ford 2005, Astrobiology 5, 372 | red edge at 700 nm for the Sun | unverified (memory: correct) | Not fetched. DOI 10.1089/ast.2005.5.372 (memory). |
| pack:701 | Kiang et al. 2007, Astrobiology 7, **222**: "the red edge shifts with the host star" | edge_nm = 700 √(5772/Teff) | **corrected-metadata** (page); the √ law is a fudge | Search shows two papers: Part I (Kiang, Siefert, Govindjee and Blankenship, "Review of Earth organisms", Astrobiology 7, 222) and Part II (Kiang, Segura, Tinetti et al., "Coevolution with other stars and the atmosphere on extrasolar worlds", arXiv astro-ph/0701391; https://arxiv.org/abs/astro-ph/0701391). The star-dependent claim is Part II, Astrobiology 7, 252 (page from memory). Neither paper gives the √(5772/Teff) scaling. |
| pack:702 | Reeburgh 2007, Chem. Rev. 107, 486 | 0.5% of production as CH₄ | unverified; see section E | |
| pack:703 | Kasting 2005, Precambrian Res. 137, 119 | Archean CH₄ 100 to 1000 ppm (test range) | unverified (memory: correct) | "Methane and climate during the Precambrian era" (memory). Consistent with the ADS abstract of Catling et al. 2001 (10² to 10³ ppmv), which I did read. |
| signatures.rs:103 ch4_ppm_per_gc_yr 4.5e-15 | (calibrated to Earth) | ppm per g C/yr | consistent with τ = 9.6 | Steady state: (1/12.011) × τ / 1.8e20 × 1e6 = 4.44e-15 for τ = 9.6 yr, 4.21e-15 for 9.1 yr. L1d.md says it is calibrated to 1.9 ppm, so it is a fit, not a citation. |
| signatures.rs:100 o2_per_earth_production 0.21 | (sketch) | O₂ = 0.21 × production/1e17 | fudge | Linear O₂ against production; box H's air box is not used here (L2.md says so). |

## G. Habitability and gas-mix thresholds (`scripts/build-base-atlas.py`, `packs/base-atlas`)

| Where | Reference as written (short) | Relied on | Status | What was checked |
|---|---|---|---|---|
| build-base-atlas.py:232-235 | none cited | pp O₂ 0.16 to 0.5 bar; pp CO₂ ≤ 0.005 bar (shirt-sleeve), ≤ 0.05 bar (filter mask); 263 to 313 K; 0.3 to 1.5 g; dose ≤ 20 mSv/yr | unverified; needs sources | From memory: 0.5 bar of O₂ is the usual chronic pulmonary-toxicity threshold. 0.005 bar CO₂ is the 5000 ppm 8-hour occupational limit (OSHA PEL, ACGIH TLV). 20 mSv/yr is the ICRP occupational average limit (ICRP 103). 0.16 bar O₂ is about 2000 m altitude equivalent. The gravity band has no physiological source. A filter mask cannot remove CO₂, so that profile is a fiction (fudges file). Candidate sources: ICRP Publication 103 (2007); NASA-STD-3001 Vol. 2 (atmosphere ppO₂ and ppCO₂ limits). |
| build-base-atlas.py:143-150 | "Sudarsky class I to V" | T_eq bands 150/350/900/1400/2200 K | unverified | Sudarsky, Burrows and Pinto 2000, ApJ 538, 885 (memory): class I < 150 K; class II water clouds around 250 K; class III clear ≥ 350 K; class IV 900 to 1500 K; class V ≥ 1500 K (memory). The atlas's IV/V boundary of 1400 K may be 1500 K in the paper. Check. |
| build-base-atlas.py:152-153 | none | brown dwarf > 13 M_J = 4130 M⊕ | textbook | 13 × 317.8 = 4131. Deuterium-burning limit (Spiegel, Burrows and Milsom 2011 give 11.4 to 14 M_J; memory). |
| build-base-atlas.py:204-205 | "proposed, not yet confirmed" | hycean | unverified, uncited | Should cite Madhusudhan, Piette and Constantinou 2021, ApJ 918, 1 (memory). |
| packs/base-time/pack.json:44 | Kopparapu et al. 2013: moist 1.015, runaway about 1.06; 1.1 used (Wolf and Toon 2015) | runaway_greenhouse_flux = 1.1 | corrected-physics (19 Nov): Kopparapu 2013 table 3 gives 1.0512 and its section 3.1 text 1.06; Kopparapu 2014 ApJL 787 L29 table 1 corrects this to 1.107 for 1 Earth mass (0.99 at 0.1, 1.188 at 5). early.rs now interpolates the 2014 values by mass; the base-time 1.1 is cited to 2014. GD2 (26 Dec 2026): the 2014 values are one block, `sse.climate.runaway_flux`, which every caller reads; base-time's own number is gone. | Search found "Habitable Zones around Main-sequence Stars: New Estimates" (VPL, arXiv 1301.6674). From memory: the original 2013 table gives runaway 1.0385 and moist 1.0146 for the Sun. The 2013 erratum (ApJ 770, 82) revised the runaway value to about 1.05. Kopparapu et al. 2014 (ApJL 787, L29) give runaway 1.107 for 1 M⊕. So "1.06" fits none exactly, and 1.1 matches the 2014 1-M⊕ runaway value better than Wolf and Toon. Wolf and Toon 2015 (JGR Planets 120, 1176; memory): moist-greenhouse onset at about 1.19 S⊙ (unchecked). Needs a fetch. |
| crates/sse-formation/src/early.rs:33, :248 | Kopparapu et al. 2013, ApJ 765, 131: runaway near 1.06 | runaway = 1.06 | corrected-physics (19 Nov): Kopparapu 2013 table 3 gives 1.0512 and its section 3.1 text 1.06; Kopparapu 2014 ApJL 787 L29 table 1 corrects this to 1.107 for 1 Earth mass (0.99 at 0.1, 1.188 at 5). early.rs now interpolates the 2014 values by mass; the base-time 1.1 is cited to 2014. | Same issue. DOI 10.1088/0004-637X/765/2/131 is used in a UI test (packages/ui-contract/test/reference.test.ts:13) and matches memory. |

## H. Weather design (`handover/design/SSE4-weather-design.md`) — no code values yet

| Where | Reference as written (short) | Relied on | Status | What was checked |
|---|---|---|---|---|
| weather design:19 | Kaspi and Showman 2015, ApJ 804 | circulation regimes | unverified (marked "existence checked" in the doc) | ApJ 804, 60 (memory). |
| weather design:26 | Yang, Cowan and Abbot 2013, ApJL 771, L45 | substellar cloud shield | unverified (marked "existence checked") | Matches memory. |
| weather design:50-52 | Brueshaber, Sayanagi and Dowling 2019; O'Neill, Emanuel and Flierl 2015; Adriani et al. 2018 Nature 555; Godfrey 1988 Icarus; Barbosa Aguiar et al. 2010 Icarus 206, 755 | polar regimes, cyclone counts 8+1 and 5+1, hexagon | unverified | From memory: Adriani 2018 is Nature 555, 216; Godfrey 1988 is Icarus 76, 335; Brueshaber 2019 is Icarus 323, 46; O'Neill 2015 is Nat. Geosci. 8, 523. None fetched. |

## ATMOS. Advice on a world's air (`crates/sse-kernel/src/atmos.rs`, op `atmosphere_advice`)

| Where | Reference as written (short) | Relied on | Status | What was checked |
|---|---|---|---|---|
| `AdviceParams.lifetimes` methane-oxidation | Prather, Holmes and Hsu 2012, doi:10.1029/2012GL051440 | methane lasts 9.1 ± 0.9 yr in today's air | verified (metadata, row in section E) | the same figure as box H's `ch4_life_oxic_yr` |
| `AdviceParams.lifetimes` knallgas | Novelli et al. 1999, JGR 104, 30427, doi:10.1029/1999JD900788 | hydrogen lasts about 2 yr in today's air (soil uptake and OH) | unverified (memory) | Crossref not reachable from the build container on 24 Nov |
| `AdviceParams.lifetimes` co-oxidation | Novelli, Masarie and Lang 1998, JGR 103, 19015, doi:10.1029/98JD01366 | carbon monoxide lasts about two months (OH) | unverified (memory) | as above; the two-month figure is textbook (Seinfeld and Pandis) |
| `AdviceParams.escape_flux` | Hunten 1973, J. Atmos. Sci. 30, 1481, doi:10.1175/1520-0469(1973)030<1481:TEOLGF>2.0.CO;2; the 2.5e13 f of Catling and Kasting 2017 | diffusion-limited escape about 2.5e13 H2 molecules per cm² per s per unit mixing ratio on Earth | unverified (memory) | consistent with box H's corrected 6.7e15 mol a year per unit mixing ratio (2.5e13 × Earth's area × a year) |
| `AdviceParams.carbon_per_hydrogen` | Hirschmann and Dasgupta 2009, Chemical Geology 262, 4, doi:10.1016/j.chemgeo.2009.02.008 | the bulk silicate Earth's C/H by mass 0.99 ± 0.42, used only when a world has no formation run | unverified (memory) | as above |

## AIR-PASTE. What a pasted air needs (`packages/ui-contract/src/air.ts`, parity audit P4, row A8)
| Where | Reference as written (short) | Relied on (number/relation as used in code) | Status | What was checked |
|---|---|---|---|---|
| air.ts `TOP_PA` | Robinson and Catling 2014, Nature Geoscience 7, 12, doi:10.1038/ngeo2020 | A tropopause near 0.1 bar in thick atmospheres (Earth, Titan, the giants), used as the top of the weather where a pasted gas is asked whether it condenses | unverified (already cited by base-surface for the same 0.1 bar; not re-read here) | The figure as base-surface uses it; the skin temperature T_eff/2^(1/4) beside it is the textbook grey-air limit (fudge AIR-PASTE-1) |

## PQ13. Giant storms and their red (`crates/sse-weather/src/giants.rs`, `packs/base-weather`, `packs/base-reference`)

| Where | Reference as written (short) | Relied on | Status | What was checked |
|---|---|---|---|---|
| `weather_giants.ovals` size | Simon et al. 2018, AJ 155, 151, doi 10.3847/1538-3881/aaae01 | Great Red Spot about 16,300 km long in 2017, shrinking in length and width | verified | abstract read through Consensus (shrink rates 0.194 and 0.048 degrees a year); the 16,300 km and aspect 1.36 are from a secondary summary of the same Hubble record, not re-read in the paper |
| `weather_giants.ovals` size | Simon et al. 2024, Planet. Sci. J., doi 10.3847/psj/ad71d1 | the Great Red Spot is still larger than its latitude band, the jets deflecting round it | verified | full-text excerpt read through Consensus |
| `weather_giants.ovals.min_rossby` | Mitchell et al. 1981, JGR 86, 8751, doi 10.1029/JA086iA10p08751 | vortex Rossby numbers 0.45 (Great Red Spot) and 0.33 (white oval BC) | verified | full-text excerpt read through Consensus (section on vorticity, Table 3) |
| `chromophore.held_tau_1um`, `held_fill_years` | Anguiano-Arteaga et al. 2026, Icarus, doi 10.1016/j.icarus.2026.117008 | GRS chromophore column about 25 ug/cm2, optical depth 2.15 at 900 nm (their benchmark from Anguiano-Arteaga et al. 2021); build-up no faster than about 7 years, reference run settling after about 11 | verified | full text read through Consensus (sections 2.3 and 3, Table 2) |
| `chromophore.held_tau_1um` | Anguiano-Arteaga et al. 2021, JGR Planets, doi 10.1029/2021je006996 | the 900 nm optical depth, as quoted by the 2026 paper | unverified | not read directly |
| `h2s`, `nh4sh` condensed colour | West et al. 1986, as quoted by Anguiano-Arteaga et al. 2026; Loeffler et al. 2016 | the giants' predicted condensates are white in visible light; NH4SH colours only after irradiation | unverified | read only as quoted in Anguiano-Arteaga et al. 2026 |
| `sse.light.add_layer` (P2) | Liu and Weng 2006, J. Atmos. Sci. 63, 3459, doi 10.1175/jas3808.1 | the adding method for diffuse layers, R = R1 + T1^2 R2 / (1 - R1 R2) | verified | abstract read through Consensus |
| `sse.light.gas_column_between` (P2) | Catling and Kasting 2017, CUP, doi 10.1017/9781139020558 | hydrostatic isothermal air: the column between two heights is the pressure difference over m g | unverified | standard result; the book's chapter not read (only the publisher's blurb is in Consensus) |
| `sse_light::column` asymmetry 0.85 and 0.7 (P2) | Hansen and Travis 1974, Space Sci. Rev. 16, 527, doi 10.1007/BF00168069 | asymmetry of cloud droplets about 0.85, haze about 0.7 | unverified | as the renderer's weather layer cites it; not re-read |
| `chromophore` refractive index (PQ13) | Braude et al. 2020, Icarus 338, 113589, arXiv 1912.00918 | table 3: retrieved imaginary index of Jupiter's chromophore at 450 to 950 nm (0.2 um column: 0.038 at 450 nm to 0.0069 at 650 nm), real index fixed at 1.4 | verified | table read verbatim from the arXiv PDF; a retrieval from the NEB, not a laboratory measurement |

## OC1. Ocean currents (`crates/sse-climate/src/ocean.rs`, `packs/base-climate` `ocean`)

| Where | Reference as written (short) | Relied on | Status | What was checked |
|---|---|---|---|---|
| `ocean.rs` `layout` | Sverdrup 1947 | interior meridional transport = curl(tau) / (rho beta) per metre of basin | textbook | the Sverdrup balance as in Vallis 2017 ch. 19; units checked |
| `ocean.rs` `layout` | Stommel 1948 | the return flow is a boundary current on the west side of the basin (the side the spin's beta puts it) | textbook | westward intensification, sign of beta |
| `ocean.rs` `layout` | Munk 1950 | boundary width scales as (A_h / beta)^(1/3), so (beta_ref / beta)^(1/3) from an observed width | textbook | exponent |
| `ocean.rs` `stress` | Charnock 1955 | sea roughness z0 = alpha u*^2 / g, alpha 0.011 | unverified | value as commonly quoted (0.011 to 0.018) |
| `ocean.rs` `Gyres` lambda | Haney 1971 | sea-air exchange coefficient = sensible + latent (dq_sat/dT) + longwave slope | unverified | form only |
| `ocean.rs` Ekman cells (off) | Held 2001; Klinger and Marotzke 2000 | shallow overturning under the easterlies carries the tropics' heat | unverified | coded, switched off (fudge OC1-tropics) |
| `ocean` eddy K | Marshall and Radko 2003 | mesoscale eddy diffusivity order 1000 m2/s | unverified | order of magnitude |
| `ocean_tests.rs` | Trenberth and Caron 2001 | ocean heat transport about 1 to 1.5 PW at 20 to 30 N, falling to under 0.5 PW by 60 N | unverified | test band 0.2 to 1.5 PW |
| fudge OC1-gaps | Czaja and Marshall 2006 | Atlantic overturning carries about 0.5 PW north | unverified | quoted as the gap's size only |

## OC3. Currents right round the world (`packs/base-physics/formulas/ocean.json` `sse.ocean.round_current`, `sse.ocean.round_steering`)

Read on 30 Dec 2026 through Consensus (abstracts, and full text where it served it), not at the publishers.

| Where | Reference as written (short) | Relied on | Status | What was checked |
|---|---|---|---|---|
| `round_current` | Marshall, Ambaum, Maddison, Munday and Novak 2017 | eddies hold the shear of a wind-driven round current at a stratification over f limit, so more wind does not make it faster; bottom friction sets the rest | exists (search) | the abstract's eddy saturation and frictional control |
| `round_current` | Johnson and Bryden 1989 | eddies hand the wind's stress to the floor: tau = rho f^2 K shear / N^2 | exists (search) | the relation, by units and sign |
| `round_current` `eddy_fading`, `eddy_grip` | Mak, Maddison, Marshall and Munday 2018 | eddy energy fades at 1e-7 per second; alpha of order 0.1 | exists (search) | both numbers as given there |
| `round_current` `ridge_drag` | Donohue, Tracey, Watts, Chidichimo and Chereskin 2016 | 173.3 Sv through Drake Passage, 45.6 of it barotropic | exists (search) | both numbers in the abstract |
| `round_current` | Munk and Palmen 1951 | the wind's stress is taken up mostly by pressure on ridges | exists (search) | the argument, not the paper's own page |
| `round_current` `drift_share` | Wu 1975 | surface drift about 3.5% of the wind | exists (search) | the number |
| `round_steering` | Killworth and Hughes 2002; Krupitsky, Kamenkovich, Naik and Cane 1996 | an equivalent-barotropic current follows f/F, F the depth its flow fills | exists (search) | the form; our straight-line profile of speed with depth is our own |
| `ocean_cover_tests.rs` | Marshall, Ferreira, Campin and Enderton 2007 | an ocean with no land runs in zonal jets, west and east by latitude | exists (search) | the abstract |
| `life_pigments` (VG1) | Kiang et al. 2007, Astrobiology 7, 252 | pigments follow the photon flux at the ground | exists (PubMed) | |
| `life_pigments` | Arp et al. 2020, Science 368, 1490 | pigments sit on the spectrum's steep flanks, which steadies supply | exists (PubMed) | |
| `life_pigments` | DasSarma and Schwieterman 2021, Int. J. Astrobiology 20(3) | retinal pigments and an early purple Earth | exists (search) | published online 2018 |
| `life_pigments` | Meador and Weaver 1980, J. Atmos. Sci. 37, 630 | two-stream deep layer | exists (search) | |
| `life_pigments` | Terashima et al. 2009, Plant Cell Physiol. 50, 684 | green light is folded through a leaf and mostly taken | abstract read | |
| `life_plants` (VG4) | McMahon 1973, Science 179, 1201 | height against thickness follows elastic buckling | exists (PubMed) | the quarter is from the abstract's subject, page not read |
| `sse.life.leaf_layers` (VG4) | Monsi and Saeki 2005 (translation of 1953), Annals of Botany 95, 549 | light fades exponentially through leaf layers | exists (PubMed 15661751) | page not read |
| `life_plants`, `sse.life.leaf_layers` | Horn 1971, Adaptive Geometry of Trees; Givnish 2020, American Naturalist, doi:10.1086/708498 | many thin layers in bright light, one in dim | confirmed by reviews (book not read); Horn's reason disputed | Givnish: Horn's model favours one layer in any light on growth per unit spent; other gains may still favour many |
| `life_plants` | Kuuluvainen 1992, Oikos 65, 275 | narrow crowns for a low sun, broad for a high one | abstract read | |
| `life_plants` | Wright et al. 2017, Science 357, 917 | leaf size follows water, warmth and frost | exists (PubMed) | |
| `life_living` (VG2) | Dong et al. 2022, Frontiers in Earth Science, doi:10.3389/feart.2021.777467 | loess slopes are nearly all under 30 degrees | passage read | only `slope_full_deg`; the 60 degrees where cover ends has no source (fudge VG2-living-cover) |

## Counts

| | count |
|---|---|
| References and quoted constants or relations checked (rows) | 64 |
| verified (page read) | 9 (Prather metadata, Catling and Claire 2005 ×3 numbers, Catling et al. 2001, Holland 2002 metadata, Kump and Barley metadata, Goldblatt 2006, and the escape relation) |
| textbook | 14 |
| exists (search only) | 11 |
| corrected-metadata | 4 (Stevenson 2015→2017; Kiang page 222→252 / Part II; Holland and Kump-Barley claim wording; grey-τ and Jeans comment text) |
| corrected-physics | 3 (CH₄ lifetime 9.6→9.1 yr; H-escape coefficient 1.3e16→6.7e15 mol O₂/yr; box H fed energy caps instead of realised production, which is the 51% O₂ cause) |
| unverified | the rest (about 25), mostly blocked by the fetch budget |
