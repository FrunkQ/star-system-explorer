# Citations: master data sheet (track MP)

Sources the master data sheet (`packs/base-reference`, design `handover/design/SSE4-matter-pack-design.md`
section 11) will cite. The design's DOIs were written from memory; each row says what was read to check it
(21 Nov 2026, MP2). A sheet row's `src` names the id in the first column.

"verified (metadata)" here means the DOI resolves to the work named: either a page that states the DOI was read,
or a search result showed the DOI's own landing page under that title. Numbers are checked row by row as the
sheet is filled, and each sheet row records that check.

## A. Works the sheet cites

| Id | Reference | Relied on | Status | Checked |
|---|---|---|---|---|
| codata2018 | Tiesinga, E., Mohr, P. J., Newell, D. B. and Taylor, B. N. 2021, Rev. Mod. Phys. 93, 025010: CODATA recommended values of the fundamental physical constants, 2018. doi:10.1103/RevModPhys.93.025010 | every constant of nature | verified (metadata) | DOI landing page title at link.aps.org/doi/10.1103/RevModPhys.93.025010; NIST PDF at physics.nist.gov/cuu/pdf/RevModPhys.93.025010.pdf |
| iau2015b3 | Prša, A. et al. 2016, AJ 152, 41: Nominal values for selected solar and planetary quantities, IAU 2015 Resolution B3. doi:10.3847/0004-6256/152/2/41 | nominal Sun, Earth and Jupiter values and GM | verified (metadata) | ADS 2016AJ....152...41P; arXiv 1605.09788 |
| iupac2021 | Prohaska, T. et al. 2022, Pure Appl. Chem. 94, 573: Standard atomic weights of the elements 2021 (IUPAC Technical Report). doi:10.1515/pac-2019-0603 | atomic weights of all elements; molar masses worked out from formulas | verified (metadata) | De Gruyter landing page for doi:10.1515/pac-2019-0603; USGS record 70236140 |
| lodders2021 | Lodders, K. 2021, Space Sci. Rev. 217, 44: Relative atomic solar system abundances, mass fractions, and atomic masses of the elements and their isotopes. doi:10.1007/s11214-021-00825-8 | element and isotope abundances | verified (metadata) | Springer landing page link.springer.com/article/10.1007/s11214-021-00825-8 |
| lodders2003 | Lodders, K. 2003, ApJ 591, 1220: Solar system abundances and condensation temperatures of the elements. doi:10.1086/375492 | 50% condensation temperatures | verified (metadata) | ADS 2003ApJ...591.1220L; doi.org/10.1086/375492 |
| slyuta1997 | Slyuta, E. N. and Voropaev, S. A. 1997, Icarus 129, 401: Gravitational deformation in shaping asteroids and small satellites. doi:10.1006/icar.1997.5776 | yield strengths of rock and ice over geological time (formation-rock and formation-water `yield_strength`) | verified (abstract) | Consensus search 2 Dec 2026 |
| wood2019 | Wood, B. J., Smythe, D. J. and Harrison, T. 2019 (authors not yet read from the page), Am. Mineral. 104, 844: The condensation temperatures of the elements: a reappraisal. doi:10.2138/am-2019-6852CCBY | updated condensation temperatures | verified (metadata) | De Gruyter landing page for the DOI; MSA open-access PDF AM104P0844 |
| kobayashi2020 | Kobayashi, C., Karakas, A. I. and Lugaro, M. 2020, ApJ 900, 179: The origin of elements from carbon to uranium. doi:10.3847/1538-4357/abae65 | which process makes each element (galaxy rings' groups) | verified (metadata) | IOP landing page for the DOI; ADS 2020ApJ...900..179K |
| rudnick2014 | Rudnick, R. L. and Gao, S. 2014, Composition of the continental crust, chapter 3.01 in Treatise on Geochemistry, 2nd edn, vol. 4, pp. 1-51, Elsevier. doi:10.1016/B978-0-08-095975-7.00301-6 | crust composition (granite and crust mixtures) | unverified (DOI) | author PDF (geol.umd.edu/~rudnick/PDF/Rudnick_Gao_Treatise.pdf) shows chapter 3.01 by Rudnick and Gao, which fits the DOI's "00301" suffix; the DOI itself was not seen on any page read |
| fray2009 | Fray, N. and Schmitt, B. 2009, Planet. Space Sci. 57, 2053-2080: Sublimation of ices of astrophysical interest, a bibliographic review. doi:10.1016/j.pss.2009.09.011 | vapour-pressure fits of the ices (MP3, W8): N2 (two), CO (two), CO2 (two), CH4, NH3, Ar, and water by Feistel and Wagner 2007 | verified (coefficients) | coefficients read from Lisse et al. 2021 SOM Table 2 (lisse2021); the paper itself is behind a bot check on HAL. Pressure unit (bar) and which fit covers which range worked out by passing each through its own triple point (all within 3 %); the lower ends of the ranges are from memory |
| hp2011 | Holland, T. J. B. and Powell, R. 2011, J. Metamorph. Geol. 29, 333-383: An improved and extended internally consistent thermodynamic dataset for phases of petrological interest. doi:10.1111/j.1525-1314.2010.00923.x | mineral formation energies, densities, heat capacities | verified (metadata) | running footer of the article PDF (pages.uoregon.edu mirror) |
| hitran2020 | Gordon, I. E. et al. 2022, JQSRT 277, 107949: The HITRAN2020 molecular spectroscopic database. doi:10.1016/j.jqsrt.2021.107949 | gas absorption bands | verified (metadata) | ODU Digital Commons record chemistry_fac_pubs/219 |
| adams2008 | Adams, F. C. 2008, JCAP 08, 010: Stars in other universes, stellar structure with different fundamental constants. doi:10.1088/1475-7516/2008/08/010 | which blocks follow a changed constant (design section 7A) | verified (metadata) | arXiv 0807.3697 abstract page, which gives the DOI |
| nist-webbook | NIST Chemistry WebBook, SRD 69. https://webbook.nist.gov/chemistry/ | gas phase points, formation enthalpies | textbook | standard reference database; per-substance pages checked when each row is filled |
| stephan2021-ice | Stephan, K., Ciarniello, M., Poch, O., Schmitt, B., Haack, D. and Raponi, A. 2021, Minerals 11, 1328: VIS-NIR/SWIR spectral properties of H2O ice depending on particle size and surface temperature. doi:10.3390/min11121328; data SSHADE/CSS doi:10.26302/SSHADE/EXPERIMENT_OP_20201223_001 | `water-ice-fine` and `water-ice-coarse` reflectance, 450 to 1000 nm at 100 K (MP37) | verified (metadata) | DOI resolves to the MDPI article (vol. 11, issue 12, article 1328, CC BY); numbers copied from SSHADE's plot files for spectra SPECTRUM_OP_20201223_301 and _304, 26 Nov 2026; viewing geometry (i 0, e 30) read from the SSHADE spectrum page |
| crc-concentrative | CRC Handbook of Chemistry and Physics, "Concentrative properties of aqueous solutions" (after Wolf, A. V. 1966, Aqueous Solutions and Body Fluids, Hoeber): freezing point depression against mass percent, ammonia 0.5 to 30 %, sodium chloride 0.5 to 22 % | the measured liquidus of the sheet's water-ammonia and salt-water solutions (sea mixtures) | unverified | read 10 Dec 2026 from a copy of the table; not yet against a printed edition |
| marion2012 | Marion, G. M., Kargel, J. S., Catling, D. C. and Lunine, J. I. 2012, Icarus 220, 932: modeling ammonia-ammonium aqueous chemistries in the Solar System's icy bodies. doi:10.1016/j.icarus.2012.06.016 | the ammonia-water eutectic (ice and ammonia dihydrate) at 176.2 K and 28.4 mol/kg NH3, quoting Kargel et al. 1991 | unverified | read 10 Dec 2026 from the authors' PDF (faculty.washington.edu/dcatling) |
| robinson-stokes1959 | Robinson, R. A. and Stokes, R. H. 1959, Electrolyte Solutions, 2nd edn, Butterworths, appendix 8.10 | NaCl's osmotic coefficient 0.93 for the ideal-solution law with several solutes | unverified | as the brine block cites it |

## A2. Further sources the first-wave sheet cites

| Id | Reference | Relied on | Status | Checked |
|---|---|---|---|---|
| lisse2021 | Lisse, C. M. et al. 2021, Icarus 356, 114072: On the origin and thermal stability of Arrokoth's and Pluto's ices; Supplementary Online Material. https://ntrs.nasa.gov/api/citations/20210019502/downloads/Supplementary%20Online%20Material%2020210019502.pdf | SOM Table 2 reproduces Fray and Schmitt 2009's fits | verified (table read) | SOM PDF read 21 Nov 2026; volume and article number from memory |
| si2019 | SI Brochure, 9th edition 2019, BIPM. https://www.bipm.org/en/publications/si-brochure | the seven exact defining constants | verified (values) | CODATA 2018 Table I read verbatim: c, h, e, k, N_A exact values |
| nubase2020 | Kondev, F. G. et al. 2021, Chinese Phys. C 45, 030001: the NUBASE2020 evaluation. doi:10.1088/1674-1137/abddae | half-lives beyond the heat producers | verified (metadata); values unverified | CPC landing page for the DOI in search results |
| iau2012b2 | IAU 2012 Resolution B2 (au = 149 597 870 700 m). https://www.iau.org/static/resolutions/IAU2012_English.pdf | astronomical unit | unverified | URL from memory; the value matches every code copy (MP0) |
| iau2015b2 | IAU 2015 Resolution B2 (parsec = 648000/π au). https://www.iau.org/static/resolutions/IAU2015_English.pdf | parsec | unverified | as stated in the Prša 2016 summary read; resolution not read |
| oberg2011 | Öberg, Murray-Clay and Bergin 2011, ApJL 743, L16. doi:10.1088/2041-8205/743/1/L16 | ice lines 135, 47, 20 K | unverified | DOI from memory; already in orbits-formation register as "from memory" |
| peck-reeder1972 | Peck, E. R. and Reeder, K. 1972, JOSA 62, 958: dispersion of air. doi:10.1364/JOSA.62.000958 | dry-air refractivity 2.926e-4 | unverified | DOI from memory |
| bodhaine1999 | Bodhaine, B. A. et al. 1999, J. Atmos. Oceanic Technol. 16, 1854. doi:10.1175/1520-0426(1999)016<1854:ORODC>2.0.CO;2 | King factors for N2, O2, CO2, air | verified | carried from the light register |
| atom-isotropic | King factor 1 for a spherically symmetric atom (Ar, He, Ne) | King factor | textbook | physics: an isotropic polarisability gives no depolarisation |
| thauer1977 | Thauer, Jungermann and Decker 1977, Bacteriol. Rev. 41, 100. https://pmc.ncbi.nlm.nih.gov/articles/PMC413997 | free energies and enthalpies of formation | verified (metadata) | PMC record in search results; values carried from base-life |
| ussa1976 | U.S. Standard Atmosphere 1976. https://ntrs.nasa.gov/citations/19770009539 | dry-air composition | verified (metadata); recipe unverified | NTRS record in search results |
| lineweaver2010 | Lineweaver, C. H. and Norman, M. 2010: the potato radius, a lower minimum size for dwarf planets. https://arxiv.org/abs/1004.1091 | rock and ice yield strengths | verified (metadata) | arXiv PDF 1004.1091 in search results under that title |
| dupont-kevlar2017 | DuPont 2017, Kevlar aramid fiber technical guide, Table II-1. https://www.r-g.de/wiki/images/e/ec/Td_en_Kevlar_guide.pdf | aramid density and tensile strength | verified | Kevlar 49 yarn 3,000 MPa (strand 3,600 MPa), 1.44 g/cm3, read 23 Nov 2026 |
| fiberline-zylon | Fiber-Line, Zylon PBO datasheet (Toyobo fibre). https://automotive.polyone.com/sites/default/files/2021-06/fl.us-.datasheet-zylonr-pbo.pdf | PBO density and tensile strength | verified | HM 42.0 g/d, specific gravity 1.56, read 23 Nov 2026; 5.8 GPa worked out and matches Toyobo |
| yu2000 | Yu, M.-F. et al. 2000, Science 287, 637. doi:10.1126/science.287.5453.637 | carbon nanotube tensile strength | unverified | 11 to 63 GPa as summarised; abstract not read |
| nssdca-earth, -moon, -jupiter | NASA NSSDCA planetary fact sheets | mean radii, Moon mass and distance | textbook | standard fact sheets; values match the MP0 canonical column |
| cgpm1901, cgpm1954 | CGPM resolutions on standard gravity and the standard atmosphere | g0, atm | textbook | exact by definition |
| fudge-register | docs/fudges.md | authored stand-ins | authored | each authored value says why in the fudge register |
| moritz2000 | Moritz, H. 2000, J. Geodesy 74, 128: Geodetic Reference System 1980. doi:10.1007/s001900050278 | Earth's angular velocity 7.292115e-5 rad/s | verified (value) | GRS80's defining constant, as every geodesy text gives it; DOI from memory |
| chandrasekhar1931 | Chandrasekhar, S. 1931, ApJ 74, 81. doi:10.1086/143324 | Chandrasekhar mass 1.44 solar masses | textbook | the usual quoted figure (mu_e = 2 with corrections); DOI from memory |
| eakins2010 | Eakins, B. W. and Sharman, G. F. 2010, Volumes of the World's Oceans from ETOPO1, NOAA NGDC. https://www.ngdc.noaa.gov/mgg/global/etopo1_ocean_volumes.html | ocean volume 1.335e9 km3, mean depth 3688 m | unverified | URL and figures from memory; they match the values the code typed (MP22 step 4) |
| turcotte2014 | Turcotte, D. L. and Schubert, G. 2014, Geodynamics, 3rd edition. doi:10.1017/CBO9780511843877 | crust 2700, mantle 3300, sediment 2300 kg/m3 | unverified | the round values of the book's problems, from memory |
| crc-handbook | Haynes, W. M. (ed.) 2016, CRC Handbook of Chemistry and Physics, 97th edition. doi:10.1201/9781315380476 | quartz grain density 2650 kg/m3 | unverified | textbook figure, from memory |
| wallace-hobbs2006 | Wallace, J. M. and Hobbs, P. V. 2006, Atmospheric Science, 2nd edition. doi:10.1016/C2009-0-00034-8 | dry air c_p 1004 J/kg/K | unverified | textbook figure; DOI from memory |
| nssdca-venus, -mars | NASA NSSDCA Venus and Mars fact sheets | atmosphere recipes by volume | unverified | fact sheet figures from memory; Mars CO2 taken as 95.25% so the recipe sums to one |
| niemann2005 | Niemann, H. B. et al. 2005, Nature 438, 779. doi:10.1038/nature04122 | Titan's near-surface methane 5.65% | unverified | from memory |
| huebner1992 | Huebner, W. F., Keady, J. J. and Lyon, S. P. 1992, Astrophys. Space Sci. 195, 1: solar photo rates for planetary atmospheres and atmospheric pollutants. doi:10.1007/BF00644558 | `photochemistry.lifetime_1au` of h2o (8.3e4 s), co2 (5.0e5 s), co (1.3e6 s), quiet Sun at 1 au; read by the ice ground block and the comets | unverified | recalled survey values at two figures, as the ice ground (rate 1.2e-5 per second) and small-bodies pack had them; the paper's tables not read (Consensus closed until 1 Dec 2026) |
| storey2014, storey2000, sii-aa2025, verner1996, badnell2015, nist-asd-ion | as written on the sheet's sources (moved from `packs/base-light`, PR 588) | `optical.emission` on rows `o+2` ([O III] 495.9 and 500.7 nm) and `s+` ([S II] 671.6 and 673.1 nm): collision strengths, weights, Einstein A, decay shares, ion energies and the S II balance fit, read by the nebula block | unverified | moved unchanged from the light pack (SN2); values as PR 588 read them |
| brandt-chapman2004 | Brandt, J. C. and Chapman, R. D. 2004, Introduction to Comets, 2nd edn, CUP. doi:10.1017/CBO9781139165327 | `optical.emission` on rows `co+` (about 426 nm) and `h2o+` (about 615 nm), the colour of a comet's ion tail | unverified | textbook figures at three places, as the renderer had typed them |

## A3. Where each element was made (origin shares and stories)

| Id | Reference | Relied on | Status | Checked |
|---|---|---|---|---|
| kobayashi2020 | Kobayashi, Karakas and Lugaro 2020, ApJ 900, 179. doi:10.3847/1538-4357/abae65 | group statements for C, N, F (about half AGB) and the iron peak (about half Type Ia); the r-process shortfall | verified (text) | arXiv 2008.04660 introduction and abstract read verbatim |
| johnson-origins | Johnson, J. A., Origin of the Elements in the Solar System (CC BY-SA 4.0). https://www.astronomy.ohio-state.edu/johnson.3064/nucleo/index.html | the six-source legend | verified (page) | page and the SDSS blog post (2017-01-09) read; shares exist only as image areas, no data |
| bisterzo2014 | Bisterzo, S. et al. 2014, ApJ 787, 10. doi:10.1088/0004-637X/787/1/10 | heavy-element s-process shares | unverified (values) | ar5iv read to the introduction (weak s about 10% of Sr; LEPP about 8% Sr, 18% Y and Zr); the per-element table was not reached; VizieR J/ApJ/787/10 holds it |
| kasen2017 | Kasen, D. et al. 2017, Nature 551, 80. doi:10.1038/nature24453 | a neutron-star merger making heavy elements, seen once | verified (metadata) | DOI in the RePEc record in search results |
| abbott2017 | Abbott, B. P. et al. 2017, PRL 119, 161101. doi:10.1103/PhysRevLett.119.161101 | GW170817 | verified (metadata) | ADS 2017PhRvL.119p1101A |
| fields2020 | Fields, Olive, Yeh and Young 2020, JCAP 03, 010. https://arxiv.org/abs/1912.01132 | primordial helium; the lithium problem | verified (metadata) | arXiv record under that title |

## A4. Water's phases (MP18)

| Id | Reference | Relied on | Status | Checked |
|---|---|---|---|---|
| iapws2011-meltsub | IAPWS R14-08(2011); Wagner, Riethmann, Feistel and Harvey 2011, J. Phys. Chem. Ref. Data 40, 043103. doi:10.1063/1.3657937 | melting curves of Ih, III, V, VI and VII; sublimation of Ih; the four liquid triple points | verified | release text read (iapws.org MeltSub download); all six check values reproduce |
| iapws1992-sat | IAPWS SR1-86(1992); Wagner and Pruss 1993, J. Phys. Chem. Ref. Data 22, 783. doi:10.1063/1.555926 | boiling curve, critical point, saturated liquid density at 273.16 K | verified | NIST reprint read; check values at 273.16 K and 373.1243 K reproduce (a5 = -15.9618719) |
| frank2004 | Frank, Fei and Hu 2004, Geochim. Cosmochim. Acta 68, 2781 | ice VII melting above 585 K (Simon fit, 3 to 60 GPa) | verified (fit) | paper read (cfa.harvard.edu copy); Table 2 points reproduce; DOI not printed in that copy |
| lin2005 | Lin et al. 2005, Geophys. Res. Lett. 32, L11306. doi:10.1029/2005GL022499 | break in the melting curve near 35 GPa; ice VII to X at 60 GPa, 300 K (quoting Goncharov 1999) | verified | paper read |
| journaux2020 | Journaux et al. 2020, JGR Planets 125, e2019JE006176. doi:10.1029/2019JE006176 | compression of ices III, V, VI (Table 3) | verified (values) | arXiv 1907.09598 read; DOI from the journal citation (not printed in the arXiv copy) |
| chaplin-lsbu | Chaplin, Water Structure and Science (LSBU): phase diagram and ice phases pages | solid-solid triple points; densities, ordering of every ice | verified (secondary) | pages read; each triple point names a primary paper there, not yet read one by one |
| wikipedia-ice-phases | Wikipedia, Phases of ice | cross-check only | verified (secondary) | read 22 Nov 2026 |
| salzmann2019 | Salzmann 2019, J. Chem. Phys. 150, 060901. doi:10.1063/1.5085163 | ices XVI, XVII; amorphous ices; hydrogen order | verified | UCL copy read; it holds no triple-point table |
| millot2019 | Millot et al. 2019, Nature 569, 251. doi:10.1038/s41586-019-1114-6 | fcc superionic ice XVIII at 100-400 GPa, 2000-3000 K; ionic conductivity above 100 S/cm | verified (abstract) | abstract read; body paywalled |
| millot2018 | Millot et al. 2018, Nature Physics 14, 297. doi:10.1038/s41567-017-0017-4 | superionic melting near 5000 K at 190 GPa | unverified | not read; the point is recalled |
| cheng2021 | Cheng, Bethkenhagen, Pickard and Hamel 2021, arXiv:2103.09035 (Nature Physics 17, 1228) | bcc below about 75 GPa; onset near 2000 K; melting 3250 K at 100 GPa | verified (text) | arXiv read; boundaries only in figures; journal DOI not printed |
| haldemann2020 | Haldemann, Alibert, Mordasini and Benz 2020, A&A 643, A105 (AQUA) | ice VI-VII fit as a cross-check | verified (text) | arXiv 2009.10098 read; its melting fits came through garbled and are not used |
| redmer2011 | Redmer, Mattsson, Nettelmann and French 2011, Icarus 211, 798. doi:10.1016/j.icarus.2010.08.008 | ionic-fluid edge; ionic water conductivity | unverified | not read; recalled |
| mattsson2006 | Mattsson and Desjarlais 2006, PRL 97, 017801. doi:10.1103/PhysRevLett.97.017801 | ionic-fluid edge | unverified | not read; recalled |
| recalled | (none) | pure water's conductivity, 5.5e-6 S/m at 25 C | unverified | textbook figure, to read from a source |

## A5. The Cosmos group (DM1)

Galaxy histories design section 3.2 (`handover/design/SSE4-galaxy-histories-design.md`). Checked 22 Nov 2026:
metadata from api.crossref.org/works/<doi> (first author, year, journal, volume, page and title all as cited);
Planck's numbers read from the journal's own Table 2 page.

| Id | Reference | Relied on | Status | Checked |
|---|---|---|---|---|
| planck2018 | Planck Collaboration 2020, A&A 641, A6: Planck 2018 results VI, cosmological parameters. doi:10.1051/0004-6361/201833910 | H0, Omega_b, Omega_c, Omega_m, sigma8, n_s, Omega_Lambda (check) | verified (numbers) | aanda.org full_html/2020/09/aa33910-18/T2.html, last column (TT,TE,EE+lowE+lensing+BAO): Omega_b h2 0.02242, Omega_c h2 0.11933, n_s 0.9665, H0 67.66, Omega_Lambda 0.6889, Omega_m 0.3111, Omega_m h2 0.14240, sigma8 0.8102. One 0.06 eV neutrino (section 2.1, arXiv text). **Correction to the design:** its Omega_c 0.2621 with Omega_c h2 0.1200 is the lensing-only column; the column the cosmology has always used gives 0.2607 |
| fixsen2009 | Fixsen, D. J. 2009, ApJ 707, 916. doi:10.1088/0004-637X/707/2/916 | T_cmb 2.7255 K | verified (metadata) | Crossref; the value is from memory |
| mangano2005 | Mangano, G. et al. 2005, Nucl. Phys. B 729, 221. doi:10.1016/j.nuclphysb.2005.09.041 | N_eff 3.046; Omega_nu h2 = sum of masses / 93.14 eV | verified (metadata); numbers unverified | Crossref. Planck's abstract quotes 3.046 as the Standard Model prediction |
| chevallier2001 | Chevallier, M. and Polarski, D. 2001, Int. J. Mod. Phys. D 10, 213. doi:10.1142/S0218271801000822 | the w0, wa form | verified (metadata) | Crossref |
| linder2003 | Linder, E. V. 2003, Phys. Rev. Lett. 90, 091301. doi:10.1103/PhysRevLett.90.091301 | the w0, wa form | verified (metadata) | Crossref |
| desi2024 | DESI Collaboration (Adame, A. G. et al.) 2025, JCAP 02, 021: DESI 2024 VI. doi:10.1088/1475-7516/2025/02/021 | evolving dark energy is argued | verified (metadata) | Crossref |
| schneider2012 | Schneider, A. et al. 2012, MNRAS 424, 684. doi:10.1111/j.1365-2966.2012.21252.x | half-mode mass (warm dark matter) | verified (metadata) | Crossref |
| irsic2017 | Iršič, V. et al. 2017, Phys. Rev. D 96, 023522. doi:10.1103/PhysRevD.96.023522 | warm dark matter limit | verified (metadata) | Crossref; the 5 to 6.5 keV figures are from the design, unverified |
| nadler2021 | Nadler, E. O. et al. 2021, Phys. Rev. Lett. 126, 091101. doi:10.1103/PhysRevLett.126.091101 | warm dark matter limit | verified (metadata) | Crossref |
| rocha2013 | Rocha, M. et al. 2013, MNRAS 430, 81. doi:10.1093/mnras/sts514 | self-interaction gives a core | verified (metadata) | Crossref |
| harvey2015 | Harvey, D. et al. 2015, Science 347, 1462. doi:10.1126/science.1261381 | cluster limit on self-interaction | verified (metadata) | Crossref |
| randall2008 | Randall, S. W. et al. 2008, ApJ. doi:10.1086/587859 | cluster limit on self-interaction | verified | Crossref: ApJ 679, 1173 (2008), matches |
| kaplinghat2016 | Kaplinghat, M., Tulin, S. and Yu, H.-B. 2016, Phys. Rev. Lett. 116, 041302. doi:10.1103/PhysRevLett.116.041302 | velocity-dependent self-interaction | verified (metadata) | Crossref |
| hui2017 | Hui, L. et al. 2017, Phys. Rev. D 95, 043541. doi:10.1103/PhysRevD.95.043541 | fuzzy dark matter | verified (metadata) | Crossref |
| clowe2006 | Clowe, D. et al. 2006, ApJ 648, L109. doi:10.1086/508162 | the particle route: mass apart from gas | verified (metadata) | Crossref |
| boran2018 | Boran, S. et al. 2018, Phys. Rev. D 97, 041501. doi:10.1103/PhysRevD.97.041501 | the particle route: GW170817 | verified (metadata) | Crossref |
| des2025 | DES Collaboration (Abbott, T. M. C. et al.) 2025, Phys. Rev. D 112, 083535. doi:10.1103/3dzh-d8f5 | the standard picture passes new tests | verified (metadata) | Crossref; the "16,000 clusters" figure is from the design, unverified |
| vijaykumar2021 | Vijaykumar, A., Kapadia, S. J. and Ajith, P. 2021, Phys. Rev. Lett. 126, 141104. doi:10.1103/PhysRevLett.126.141104 | G has not changed with time | verified (metadata) | Crossref (title: binary neutron stars) |
| sakstein2026 | Sakstein, J. and Desmond, H. 2026, arXiv:2610.04048 | red dwarfs rule out recent steps in G | verified | arXiv abstract page: steps excluded at 3.1 and 4.0 sigma |
| mcgaugh2016 | McGaugh, S. S., Lelli, F. and Schombert, J. M. 2016, Phys. Rev. Lett. 117, 201101. doi:10.1103/PhysRevLett.117.201101 | the check on haloes (radial acceleration relation) | verified (metadata) | Crossref |
| karkoschka1994 | Karkoschka, E. 1994, Icarus 111, 174. doi:10.1006/icar.1994.1139 | methane absorption in the visible (ND2) | verified | values read 24 Nov from the MPI-Mainz Spectral Atlas copy of the 1 nm table (its page names the paper, 125 to 128 K, and the conversion 3.72e-25 m2 per km-1 amagat-1); every 5 nm kept in handover/packages/ND2-data/ch4-karkoschka1994.csv |
| nist-handbook-na | NIST Handbook of Basic Atomic Spectroscopic Data, sodium table 3. doi:10.1063/1.1800011 | sodium D lines (ND2) | verified | page read 24 Nov: 5889.950 A, Aki 0.616e8 s-1; 5895.924 A, Aki 0.614e8 s-1; f worked out (0.641, 0.320, the textbook values) |
| nist-cccbdb | NIST CCCBDB Release 22, experimental polarizabilities. https://cccbdb.nist.gov/pollistx.asp | polarisability volumes of h2 (0.787 Å³), he (0.208), n2 (1.710), ch4 (2.448), ar (1.664), h2o (1.501) for van der Waals widening (ND2 part 2a) | verified | page read 24 Nov; most rows cite Olney, Cann, Cooper and Brion 1997 |
| allard2023 | Allard, N. F., Myneni, K., Blakely, J. N. and Guillon, G. 2023, A&A 674, A171, doi:10.1051/0004-6361/202346215 (arXiv:2305.06079) | half-widths of sodium's lines by helium: 0.063e-20 n T^0.4018 (D1) and 0.099e-20 n T^0.3987 (D2) cm⁻¹, n per cm³, 150 to 10000 K (ND5) | verified | eqs. 11 and 12 and table B.1 read in the arXiv copy, 27 Dec 2026; good below about 1e20 helium per cm³ |
| allard2024 | Allard, N. F., Kielkopf, J. F., Myneni, K. and Blakely, J. N. 2024, A&A 683, A188, doi:10.1051/0004-6361/202348711 (arXiv:2403.03059) | half-widths of potassium's lines by helium: 0.1159e-20 n T^0.341 (D1) and 0.1203e-20 n T^0.395 (D2), 150 to 3000 K (ND5) | verified | eqs. 2 and 3 and table B1 read in the arXiv copy, 27 Dec 2026 |
| abel2012 | Abel, M., Frommhold, L., Li, X. and Hunt, K. L. C. 2012, J. Chem. Phys. 136, 044319, doi:10.1063/1.3676405 | light H₂ and He take together while they collide, 500 to 1000 nm, 200 to 9900 K (ND5) | verified | HITRAN's file H2-He_2011.cia downloaded 27 Dec 2026 and thinned; its reference 7 in HITRAN's readme is this paper. The paper itself was not read |
| barklem2016 | Barklem, P. S. and Collet, R. 2016, A&A 588, A96, doi:10.1051/0004-6361/201526961 (arXiv:1602.03304) | H₂'s dissociation energy 4.478007 eV; partition function 0.667129, 50.7619 and 194.871 at 100, 5000 and 10000 K; log equilibrium constant 6.5979 (Pa) at 5000 K (ND5) | verified | tables 2, 6 and 7 read in the arXiv copy, 27 Dec 2026; the full tables at CDS were not reached |
| huber1979 | Huber, K. P. and Herzberg, G. 1979, Constants of Diatomic Molecules, doi:10.1007/978-1-4757-0961-2 | H₂'s vibration and rotation constants (4401.213, 121.336, 0.8129, 60.853, 3.062, 0.0471 cm⁻¹) (ND5) | first two verified, the rest from memory | the first two are printed in Barklem and Collet's table 2; summed together all six give that paper's partition function within 0.5% at three temperatures |
| nist-handbook-na, nist-handbook-k (ionisation) | NIST Handbook sodium and potassium table 1 | ionisation energies 5.139076 eV (Na I, Baugh et al. 1998) and 4.3406633 eV (K I, Sugar and Corliss 1985) (ND2 part 2a) | verified | pages read 24 Nov; no uncertainty printed |
| nist-handbook-k | NIST Handbook of Basic Atomic Spectroscopic Data, potassium table 3. doi:10.1063/1.1800011 | potassium resonance lines (ND2) | verified | page read 24 Nov: 7664.8991 A, Aki 0.379e8 s-1; 7698.9645 A, Aki 0.374e8 s-1; f worked out (0.668, 0.332) |

## B. The four "from memory" gas refractivities

`packs/base-light/pack.json` gases, note: "Ammonia, sulphur dioxide, carbon monoxide and neon: refractivity
from Kaye and Laby at 589 nm (from memory, verify)". The pack uses 0 °C and 1 atm. The Particle Data Group's
gas pages take their indices from Kaye and Laby (dry gas, 0 °C, 1 atm, 589.3 nm; PDG explain_gas.html, 2023).

| Gas | Pack value (n-1) | Source read | Status |
|---|---|---|---|
| ammonia | 3.76e-4 | PDG "Ammonia (NH3)", index of refraction (STP, Na D) 376 ×10⁻⁶ (pdg.lbl.gov/2010/AtomicNuclearProperties/HTML_PAGES/108.html) | verified |
| neon | 6.7e-5 | PDG "Neon gas (Ne)", 67.1 ×10⁻⁶ (pdg.lbl.gov/2010/AtomicNuclearProperties/HTML_PAGES/010.html) | verified; the sheet holds 6.71e-5 |
| carbon monoxide | 3.38e-4 | no page with a value reached (PDG's CO page not found; Wikipedia's data page has none) | unverified |
| sulphur dioxide | 6.86e-4 | no page with a value reached; Cuthbertson and Cuthbertson's paper on gaseous NO, SO2 and SO3 refractivity found by title only | unverified |

Cross-check: PDG's carbon dioxide page gives 449 ×10⁻⁶, the same as the light pack's carbon dioxide row
(4.49e-4), so the pack and PDG use the same conditions.
