#!/usr/bin/env python3
"""Build packs/base-reference/pack.json, the master data sheet's first wave (track MP, package MP2).

Shape agreed with the kernel thread (design section 4): tables under provides.reference
(constants, elements, isotopes, substances, mixtures, sources). Every value is
{"v": number, "unit": "<SI text>", "src": "<source id>"}, plus "check" (the citations
register's status for that number: verified, unverified, authored), "at_k" / "at_pa" for
the conditions, and "note". Substances carry no molar mass: the reader works it out from
the formula and the element weights.

Inputs: this file (constants, isotopes, substances, mixtures, sources) and
handover/packages/MP2-data/elements.csv (118 elements: IUPAC 2021 weights, Lodders 2021
protosolar abundances). Run from the repo root:

    python3 scripts/build-base-reference.py          # writes the pack
    python3 scripts/build-base-reference.py --check  # exits 1 if the pack is stale

Python 3 standard library only. The output is sorted and stable, so a rerun with no input
change gives the same bytes.
"""
import csv
import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "packs/base-reference/pack.json"
ELEMENTS_CSV = ROOT / "handover/packages/MP2-data/elements.csv"
ORIGINS_CSV = ROOT / "handover/packages/MP2-data/origins.csv"

sys.path.insert(0, str(Path(__file__).resolve().parent))
import element_origins  # noqa: E402
import water_phases  # noqa: E402
import element_affinity  # noqa: E402
import propellant_rows  # noqa: E402
import nuclear_rows  # noqa: E402
import isotope_shares  # noqa: E402
import material_rows  # noqa: E402
import solid_rows  # noqa: E402
import thermal_rows  # noqa: E402
import conductivity_rows  # noqa: E402
import liquid_rows  # noqa: E402
import optical_rows  # noqa: E402
import band_rows  # noqa: E402
import photo_rows  # noqa: E402
import emission_rows  # noqa: E402
import melt_rows  # noqa: E402
import colourant_rows  # noqa: E402
import io_rows  # noqa: E402
import dust_rows  # noqa: E402
import shrink_rows  # noqa: E402
import gas_heat_rows  # noqa: E402
import line_rows  # noqa: E402
import pair_rows  # noqa: E402
import starlight_rows  # noqa: E402
import gas_in_water_rows  # noqa: E402
import kept_liquid_rows  # noqa: E402
import mix_rows  # noqa: E402
import solution_rows  # noqa: E402

JULIAN_YEAR_S = 31557600.0


def val(v, unit, src, check="verified", **extra):
    d = {"v": v, "unit": unit, "src": src}
    if check != "verified":
        d["check"] = check
    d.update(extra)
    return d


# ---------------------------------------------------------------- sources
# id -> (text, doi, url, register status). The register is docs/citations/matter-reference.md.
SOURCES = {
    "karkoschka1994": ("Karkoschka, E. 1994, Icarus 111, 174: spectrophotometry of the Jovian planets and Titan at 300 to 1000 nm, the methane spectrum (absorption coefficients at the giants' temperatures, Table VIII); read as served by the MPI-Mainz UV/VIS Spectral Atlas (Keller-Rudek, H. et al. 2013, Earth Syst. Sci. Data 5, 365, doi:10.5194/essd-5-365-2013), every 5 nm of its 1 nm table: handover/packages/ND2-data/ch4-karkoschka1994.csv", "10.1006/icar.1994.1139", "https://uv-vis-spectral-atlas-mainz.org/uvvis/cross_sections/Alkanes+alkyl%20radicals/Alkanes/CH4_Karkoschka(1994)_125-128K_406-1000nm.txt", "verified"),
    "nist-handbook-na": ("NIST Handbook of Basic Atomic Spectroscopic Data (Sansonetti, J. E. and Martin, W. C. 2005, J. Phys. Chem. Ref. Data 34, 1559), sodium, strong lines of Na I: wavelengths (air, A) and transition probabilities Aki; oscillator strengths here are worked out from Aki and the levels' statistical weights", "10.1063/1.1800011", "https://physics.nist.gov/PhysRefData/Handbook/Tables/sodiumtable3.htm", "verified"),
    "nist-handbook-k": ("NIST Handbook of Basic Atomic Spectroscopic Data (Sansonetti, J. E. and Martin, W. C. 2005, J. Phys. Chem. Ref. Data 34, 1559), potassium, strong lines of K I: wavelengths (air, A) and transition probabilities Aki; oscillator strengths here are worked out from Aki and the levels' statistical weights", "10.1063/1.1800011", "https://physics.nist.gov/PhysRefData/Handbook/Tables/potassiumtable3.htm", "verified"),
    "allard2023": ("Allard, N. F., Myneni, K., Blakely, J. N. and Guillon, G. 2023, A&A 674, A171: temperature and density dependence of line profiles of sodium perturbed by helium; half-widths of the D1 and D2 lines, eqs. 11 and 12", "10.1051/0004-6361/202346215", None, "verified"),
    "allard2024": ("Allard, N. F., Kielkopf, J. F., Myneni, K. and Blakely, J. N. 2024, A&A 683, A188: new theoretical study of potassium perturbed by He and a comparison to laboratory spectra; half-widths of the D1 and D2 lines, eqs. 2 and 3", "10.1051/0004-6361/202348711", None, "verified"),
    "abel2012": ("Abel, M., Frommhold, L., Li, X. and Hunt, K. L. C. 2012, J. Chem. Phys. 136, 044319: infrared absorption by collisional H2-He complexes at temperatures up to 9000 K and frequencies from 0 to 20 000 cm-1; computed, read from the HITRAN collision-induced absorption file H2-He_2011.cia (Richard, C. et al. 2012, J. Quant. Spectrosc. Radiat. Transf. 113, 1276), every 10 nm from 500 to 1000 nm at 17 of its 334 temperatures (handover/packages/ND2-data/h2-he-hitran2011.csv)", "10.1063/1.3676405", "https://hitran.org/data/CIA/main/H2-He_2011.cia", "verified"),
    "barklem2016": ("Barklem, P. S. and Collet, R. 2016, A&A 588, A96: partition functions and equilibrium constants for diatomic molecules and atoms of astrophysical interest; hydrogen's dissociation energy (table 2), its partition function (table 6) and equilibrium constant (table 7) as printed at 100, 5000 and 10000 K", "10.1051/0004-6361/201526961", None, "verified"),
    "huber1979": ("Huber, K. P. and Herzberg, G. 1979, Molecular Spectra and Molecular Structure IV. Constants of Diatomic Molecules, Van Nostrand Reinhold: hydrogen's vibration and rotation constants in its ground state", "10.1007/978-1-4757-0961-2", None, "unverified"),
    "nist-cccbdb": ("NIST Computational Chemistry Comparison and Benchmark Database, Release 22 (May 2022), list of experimental static dipole polarizabilities (in cubic angstroms; most from Olney, Cann, Cooper and Brion 1997, Chem. Phys. 223, 59)", None, "https://cccbdb.nist.gov/pollistx.asp", "verified"),
    "fray2009": ("Fray, N. and Schmitt, B. 2009, Planet. Space Sci. 57, 2053: sublimation of ices of astrophysical interest, a bibliographic review (recommended fits ln P[bar] = A0 + sum A_i / T^i; water by Feistel and Wagner 2007). Coefficients read from Lisse et al. 2021's reproduction of the table (SOM Table 2); which fit covers which range checked against each ice's triple point", "10.1016/j.pss.2009.09.011", None, "verified"),
    "lisse2021": ("Lisse, C. M. et al. 2021, Icarus 356, 114072: on the origin and thermal stability of Arrokoth's and Pluto's ices; Supplementary Online Material Table 2 reproduces Fray and Schmitt 2009's sublimation fits", None, "https://ntrs.nasa.gov/api/citations/20210019502/downloads/Supplementary%20Online%20Material%2020210019502.pdf", "verified"),
    "ame2020": ("Wang, M., Huang, W. J., Kondev, F. G., Audi, G. and Naimi, S. 2021, Chinese Phys. C 45, 030003: the AME 2020 atomic mass evaluation (II), tables", "10.1088/1674-1137/abddaf", None, "unverified"),
    "leachman2009": ("Leachman, J. W., Jacobsen, R. T., Penoncello, S. G. and Lemmon, E. W. 2009, J. Phys. Chem. Ref. Data 38, 721: fundamental equations of state for parahydrogen, normal hydrogen and orthohydrogen", "10.1063/1.3160306", None, "unverified"),
    "schmidt-wagner1985": ("Schmidt, R. and Wagner, W. 1985, Fluid Phase Equilibria 19, 175: a new form of the equation of state for pure substances and its application to oxygen", "10.1016/0378-3812(85)87016-3", None, "unverified"),
    "richardson2014": ("Richardson, I. A., Leachman, J. W. and Lemmon, E. W. 2014, J. Phys. Chem. Ref. Data 43, 013103: fundamental equation of state for deuterium", "10.1063/1.4864752", None, "unverified"),
    "coolprop2014": ("Bell, I. H., Wronski, J., Quoilin, S. and Lemort, V. 2014, Ind. Eng. Chem. Res. 53, 2498: CoolProp, pure and pseudo-pure fluid property evaluation (MIT licence; its saturated-liquid density fits to the equations of state, dev/fluids/*.json)", "10.1021/ie4033999", "https://github.com/CoolProp/CoolProp", "unverified"),
    "nist-compositions": ("NIST Physical Measurement Laboratory, Atomic Weights and Isotopic Compositions pages: relative atomic masses of Be-9, B-10, B-11, O-17, F-19, Ne-20, Ne-21 and Ne-22; NIST's H-1 (1.007 825 032 23) is one digit off AME2020's in the last place, so these read as AME2016 values", None, "https://physics.nist.gov/cgi-bin/Compositions/stand_alone.pl?ele=B&ascii=html&isotype=some", "unverified"),
    "nist-sp811": ("Thompson, A. and Taylor, B. N. 2008, Guide for the Use of the International System of Units (SI), NIST Special Publication 811, 2008 edition, Appendix B.8 and B.9: foot 0.3048 m, inch 0.0254 m, mile 1609.344 m, mile per hour 0.44704 m/s, minute 60 s, litre 1e-3 m3, tonne 1e3 kg, ton of TNT 4.184e9 J and the thermochemical calorie 4.184 J (all exact); t/degC = (t/degF - 32)/1.8; the pound, 0.45359237 kg exactly by the 1959 international yard and pound agreement, is printed to 7 digits there, and the US gallon is 231 cubic inches", "10.6028/NIST.SP.811e2008", "https://www.nist.gov/pml/special-publication-811/nist-guide-si-appendix-b-conversion-factors/nist-guide-si-appendix-b9", "verified"),
    "codata2018": ("Tiesinga, E., Mohr, P. J., Newell, D. B. and Taylor, B. N. 2021, Rev. Mod. Phys. 93, 025010: CODATA recommended values of the fundamental physical constants, 2018", "10.1103/RevModPhys.93.025010", None, "verified"),
    "si2019": ("The International System of Units (SI), 9th edition 2019, BIPM: the seven defining constants are exact (CODATA 2018 Table I)", None, "https://www.bipm.org/en/publications/si-brochure", "verified"),
    "iau2015b3": ("Prša, A. et al. 2016, AJ 152, 41: nominal values for selected solar and planetary quantities, IAU 2015 Resolution B3", "10.3847/0004-6256/152/2/41", None, "verified"),
    "iau2012b2": ("IAU 2012 Resolution B2: re-definition of the astronomical unit of length, 149 597 870 700 m exactly", None, "https://www.iau.org/static/resolutions/IAU2012_English.pdf", "unverified"),
    "iau2015b2": ("IAU 2015 Resolution B2: the parsec is 648000/π au", None, "https://www.iau.org/static/resolutions/IAU2015_English.pdf", "unverified"),
    "iupac2021": ("Prohaska, T. et al. 2022, Pure Appl. Chem. 94, 573: standard atomic weights of the elements 2021 (IUPAC Technical Report)", "10.1515/pac-2019-0603", None, "verified"),
    "lodders2021": ("Lodders, K. 2021, Space Sci. Rev. 217, 44: relative atomic solar system abundances, mass fractions, and atomic masses of the elements and their isotopes (Table 3, proto-solar columns)", "10.1007/s11214-021-00825-8", None, "verified"),
    "slyuta1997": ("Slyuta, E. N. and Voropaev, S. A. 1997, Icarus 129, 401: gravitational deformation in shaping asteroids and small satellites; the yield strength a body needs to keep a non-equilibrium figure, read from the shapes of bodies in the transition: icy Mimas and Hyperion 0.38 to 1.4 MPa at 70 K, Proteus 1.62 MPa at 30 to 40 K, Pallas and Ceres 16.0 to 60.2 MPa (abstract)", "10.1006/icar.1997.5776", None, "verified"),
    "lodders2003": ("Lodders, K. 2003, ApJ 591, 1220: solar system abundances and condensation temperatures of the elements", "10.1086/375492", None, "verified"),
    "oberg2011": ("Öberg, K. I., Murray-Clay, R. and Bergin, E. A. 2011, ApJL 743, L16: the effects of snowlines on C/O in planetary atmospheres (H2O 135 K, CO2 47 K, CO 20 K)", "10.1088/2041-8205/743/1/L16", None, "unverified"),
    "nubase2020": ("Kondev, F. G., Wang, M., Huang, W. J., Naimi, S. and Audi, G. 2021, Chinese Phys. C 45, 030001: the NUBASE2020 evaluation of nuclear physics properties", "10.1088/1674-1137/abddae", None, "verified"),
    "dye2012": ("Dye, S. T. 2012, Geo-neutrinos and the radioactive power of the Earth, Rev. Geophys. 50, RG3007: the heat each isotope leaves in the rock, its table of isotopes", None, "https://arxiv.org/abs/1111.6099", "verified"),
    "ruedas2017": ("Ruedas, T. 2017, Geochem. Geophys. Geosyst. 18, 3530: radioactive heat production of six geologically important nuclides", "10.1002/2017GC006997", None, "verified"),
    "kita2013": ("Kita, N. T. et al. 2013, Meteoritics and Planetary Science 48, 1383: 26Al-26Mg isotope systematics of the first solids in the early solar system", "10.1111/maps.12141", None, "verified"),
    "lewis1969": ("Lewis, J. S. 1969, Icarus 10, 365: the clouds of Jupiter and the NH3-H2O and NH3-H2S systems (the NH4SH equilibrium constant)", "10.1016/0019-1035(69)90091-8", None, "unverified"),
    "nist-webbook": ("NIST Chemistry WebBook, NIST Standard Reference Database 69 (phase-change data and thermochemistry per substance)", None, "https://webbook.nist.gov/chemistry/", "textbook"),
    "pdg-gas": ("Particle Data Group, Atomic and Nuclear Properties of Materials: gas refractive indices (n-1) at 0 °C, 1 atm, 589.3 nm, from Kaye and Laby", None, "https://pdg.lbl.gov/2023/AtomicNuclearProperties/explain_gas.html", "verified"),
    "kaye-laby": ("Kaye and Laby, Tables of Physical and Chemical Constants, section 2.5.7 refractive index of gases (online edition, NPL; now offline)", None, "https://pdg.lbl.gov/2023/AtomicNuclearProperties/explain_gas.html", "unverified"),
    "peck-reeder1972": ("Peck, E. R. and Reeder, K. 1972, J. Opt. Soc. Am. 62, 958: dispersion of air", "10.1364/JOSA.62.000958", None, "unverified"),
    "bodhaine1999": ("Bodhaine, B. A., Wood, N. B., Dutton, E. G. and Slusser, J. R. 1999, J. Atmos. Oceanic Technol. 16, 1854: on Rayleigh optical depth calculations (King factors)", "10.1175/1520-0426(1999)016<1854:ORODC>2.0.CO;2", None, "verified"),
    "dick2019": ("Dick, J. M. 2019, CHNOSZ: thermodynamic calculations and diagrams for geochemistry, Frontiers in Earth Science 7, 180: its OBIGT database of free energies and enthalpies of formation at 298.15 K (read in the copy pychnosz 1.5.5 carries; dissolved species mostly from Shock and Helgeson 1988 and Shock et al. 1989, 1997, gases from Wagman et al. 1982)", "10.3389/feart.2019.00180", None, "verified"),
    "convention": ("Elements in their standard state and the hydrogen ion at unit activity have zero free energy and enthalpy of formation by convention", None, "https://goldbook.iupac.org/", "textbook"),
    "nssdca-sun": ("NASA NSSDCA Sun fact sheet: sidereal rotation period 25.38 days (the Carrington rotation)", None, "https://nssdc.gsfc.nasa.gov/planetary/factsheet/sunfact.html", "unverified"),
    "mcdonough-sun1995": ("McDonough, W. F. and Sun, S.-s. 1995, Chemical Geology 120, 223: the composition of the Earth (CI chondrite and pyrolite columns; read from two machine-readable reproductions, handover/packages/MP-affinity-data)", "10.1016/0009-2541(94)00140-4", None, "unverified"),
    "palme-oneill2014": ("Palme, H. and O'Neill, H. St. C. 2014, Cosmochemical estimates of mantle composition, Treatise on Geochemistry 2nd edition vol. 3, 1: CI chondrite hydrogen and oxygen (read from the pyrolite package's copy)", "10.1016/B978-0-08-095975-7.00201-1", None, "unverified"),
    "mcdonough2003": ("McDonough, W. F. 2003, Compositional model for the Earth's core, Treatise on Geochemistry vol. 2, 547, Table 4 (read from the GERM reservoir database's copy)", "10.1016/B0-08-043751-6/02015-6", "https://earthref.org/GERMRD/34/", "unverified"),
    "rudnick-gao2003": ("Rudnick, R. L. and Gao, S. 2003, Composition of the continental crust, Treatise on Geochemistry vol. 3, 1, Table 11, bulk crust (read from the pyrolite package's copy, checked against the 2014 edition)", "10.1016/B0-08-043751-6/03016-4", None, "unverified"),
    "nssdca-earth": ("NASA NSSDCA Earth fact sheet (volumetric mean radius 6371.000 km)", None, "https://nssdc.gsfc.nasa.gov/planetary/factsheet/earthfact.html", "verified"),
    "nssdca-moon": ("NASA NSSDCA Moon fact sheet (mass 0.07346e24 kg, mean radius 1737.4 km, semi-major axis 0.3844e6 km)", None, "https://nssdc.gsfc.nasa.gov/planetary/factsheet/moonfact.html", "verified"),
    "nssdca-jupiter": ("NASA NSSDCA Jupiter fact sheet (volumetric mean radius 69911 km)", None, "https://nssdc.gsfc.nasa.gov/planetary/factsheet/jupiterfact.html", "verified"),
    "cgpm1901": ("3rd CGPM 1901, Resolution 2: standard acceleration of gravity 980.665 cm/s2", None, "https://www.bipm.org/en/committees/cg/cgpm/3-1901/resolution-2", "textbook"),
    "cgpm1954": ("10th CGPM 1954, Resolution 4: standard atmosphere 101 325 Pa", None, "https://www.bipm.org/en/committees/cg/cgpm/10-1954/resolution-4", "textbook"),
    "carnahan2021": ("Carnahan, E. et al. 2021, New insights into temperature-dependent ice properties, Earth Planet. Sci. Lett. 563, 116886: ice Ih conductivity k = 612/T, 30 to 273 K", "10.1016/j.epsl.2021.116886", None, "verified"),
    "lineweaver2010": ("Lineweaver, C. H. and Norman, M. 2010, Proc. 9th Australian Space Science Conference: the potato radius, rock and ice yield strengths (calibrated stand-in; docs/fudges.md)", None, "https://arxiv.org/abs/1004.1091", "unverified"),
    "atom-isotropic": ("A spherically symmetric atom has no anisotropic polarisability, so its King correction factor is exactly 1 (Bodhaine et al. 1999 discussion of depolarisation)", "10.1175/1520-0426(1999)016<1854:ORODC>2.0.CO;2", None, "textbook"),
    "mastin2009": ("Mastin, L. G. et al. 2009, J. Volcanol. Geotherm. Res. 186, 10: eruption column heights, magma at 2500 kg/m3 dense-rock equivalent", "10.1016/j.jvolgeores.2009.01.008", None, "verified"),
    "moritz2000": ("Moritz, H. 2000, J. Geodesy 74, 128: Geodetic Reference System 1980 (Earth's angular velocity 7 292 115e-11 rad/s)", "10.1007/s001900050278", None, "verified"),
    "asplund2009": ("Asplund, M., Grevesse, N., Sauval, A. J. and Scott, P. 2009, ARA&A 47, 481: the chemical composition of the Sun (protosolar Z = 0.0142, present-day photosphere 0.0134)", "10.1146/annurev.astro.46.060407.145222", None, "unverified"),
    "bouvier2010": ("Bouvier, A. and Wadhwa, M. 2010, Nature Geoscience 3, 637: the age of the Solar System redefined by the oldest Pb-Pb age of a meteoritic inclusion (4568.2 Myr)", "10.1038/ngeo941", None, "unverified"),
    "chandrasekhar1931": ("Chandrasekhar, S. 1931, ApJ 74, 81: the maximum mass of ideal white dwarfs (1.44 solar masses is the usual figure for a carbon-oxygen core, mu_e = 2, with Coulomb corrections)", "10.1086/143324", None, "textbook"),
    "eakins2010": ("Eakins, B. W. and Sharman, G. F. 2010, Volumes of the World's Oceans from ETOPO1, NOAA National Geophysical Data Center (1.335e9 km3, mean depth 3688 m)", None, "https://www.ngdc.noaa.gov/mgg/global/etopo1_ocean_volumes.html", "unverified"),
    "dupont-kevlar2017": ("DuPont 2017, Kevlar aramid fiber technical guide, Table II-1: typical properties of Kevlar 29 and 49 yarns (Kevlar 49 straight-test yarn 3,000 MPa, resin-impregnated strand 3,600 MPa, density 1.44 g/cm3; typical values, not specifications)", None, "https://www.r-g.de/wiki/images/e/ec/Td_en_Kevlar_guide.pdf", "verified"),
    "fiberline-zylon": ("Fiber-Line, Zylon PBO datasheet (fibre made by Toyobo): high-modulus grade breaking tenacity 42.0 g/d, specific gravity 1.56; typical values, not a specification. Toyobo's own technical information gives 5.8 GPa", None, "https://automotive.polyone.com/sites/default/files/2021-06/fl.us-.datasheet-zylonr-pbo.pdf", "verified"),
    "yu2000": ("Yu, M.-F., Lourie, O., Dyer, M. J., Moloni, K., Kelly, T. F. and Ruoff, R. S. 2000, Science 287, 637: strength and breaking mechanism of multiwalled carbon nanotubes under tensile load (outer shells broke at 11 to 63 GPa)", "10.1126/science.287.5453.637", None, "unverified"),
    "carrier1991": ("Carrier, W. D., Olhoeft, G. R. and Mendell, W. 1991, Physical properties of the lunar surface, in Lunar Sourcebook (eds. Heiken, G. H., Vaniman, D. T. and French, B. M.), Cambridge University Press, chapter 9", None, "https://www.lpi.usra.edu/publications/books/lunar_sourcebook/", "unverified"),
    "wong2008": ("Wong, J. Y. 2008, Theory of Ground Vehicles, 4th edition, Wiley", None, "https://www.wiley.com/en-us/Theory+of+Ground+Vehicles%2C+4th+Edition-p-9780470170380", "unverified"),
    "fassett2014": ("Fassett, C. I. and Thomson, B. J. 2014, JGR Planets 119, 2255: crater degradation on the lunar maria read as topographic diffusion, about 5.5 m2 per Myr (the abstract: ~5.5 m2/Myr; docs/citations/surfaces.md)", "10.1002/2014JE004698", "https://ui.adsabs.harvard.edu/abs/2014JGRE..119.2255F", "verified"),
    "turcotte2014": ("Turcotte, D. L. and Schubert, G. 2014, Geodynamics, 3rd edition, Cambridge University Press (typical crust 2700, mantle 3300 and sediment 2300 kg/m3 of its worked problems)", "10.1017/CBO9780511843877", None, "unverified"),
    "wallace-hobbs2006": ("Wallace, J. M. and Hobbs, P. V. 2006, Atmospheric Science: An Introductory Survey, 2nd edition, Academic Press (dry air c_p = 1004 J/kg/K)", "10.1016/C2009-0-00034-8", None, "unverified"),
    "nssdca-venus": ("NASA NSSDCA Venus fact sheet (atmosphere 96.5% CO2, 3.5% N2 by volume)", None, "https://nssdc.gsfc.nasa.gov/planetary/factsheet/venusfact.html", "unverified"),
    "nssdca-mars": ("NASA NSSDCA Mars fact sheet (atmosphere 95.1% CO2, 2.59% N2, 1.94% Ar, 0.16% O2, 0.06% CO by volume)", None, "https://nssdc.gsfc.nasa.gov/planetary/factsheet/marsfact.html", "unverified"),
    "niemann2005": ("Niemann, H. B. et al. 2005, Nature 438, 779: Titan's atmosphere from the Huygens probe (5.65% methane by volume near the surface)", "10.1038/nature04122", None, "unverified"),
    "crc-handbook": ("Haynes, W. M. (ed.) 2016, CRC Handbook of Chemistry and Physics, 97th edition, CRC Press (quartz 2650 kg/m3)", "10.1201/9781315380476", None, "unverified"),
    "ussa1976": ("U.S. Standard Atmosphere 1976, NOAA/NASA/USAF (sea-level dry-air composition by volume)", None, "https://ntrs.nasa.gov/citations/19770009539", "verified"),
    "kobayashi2020": ("Kobayashi, C., Karakas, A. I. and Lugaro, M. 2020, ApJ 900, 179: the origin of elements from carbon to uranium (half of C, N and F from AGB stars; half of the iron-peak elements from Type Ia supernovae; the r-process shortfall)", "10.3847/1538-4357/abae65", None, "verified"),
    "johnson-origins": ("Johnson, J. A., Origin of the Elements in the Solar System: periodic table colour-coded by origin (Ohio State University, CC BY-SA 4.0; the six-source legend)", None, "https://www.astronomy.ohio-state.edu/johnson.3064/nucleo/index.html", "verified"),
    "bisterzo2014": ("Bisterzo, S. et al. 2014, ApJ 787, 10: Galactic chemical evolution and solar s-process abundances, dependence on the 13C-pocket structure (s-process percentages per isotope, Kr to Bi)", "10.1088/0004-637X/787/1/10", None, "verified"),
    "kasen2017": ("Kasen, D. et al. 2017, Nature 551, 80: origin of the heavy elements in binary neutron-star mergers from a gravitational-wave event (the GW170817 kilonova)", "10.1038/nature24453", None, "verified"),
    "abbott2017": ("Abbott, B. P. et al. (LIGO and Virgo) 2017, Phys. Rev. Lett. 119, 161101: GW170817, observation of gravitational waves from a binary neutron star inspiral", "10.1103/PhysRevLett.119.161101", None, "verified"),
    "fields2020": ("Fields, B. D., Olive, K. A., Yeh, T.-H. and Young, C. 2020, JCAP 03, 010: Big-Bang nucleosynthesis after Planck (primordial helium and the lithium problem)", None, "https://arxiv.org/abs/1912.01132", "verified"),
    "planck2018": ("Planck Collaboration 2020, A&A 641, A6: Planck 2018 results VI, cosmological parameters. Table 2, last column (TT,TE,EE+lowE+lensing+BAO, 68% limits): Omega_b h2 0.02242 +- 0.00014, Omega_c h2 0.11933 +- 0.00091, n_s 0.9665 +- 0.0038, H0 67.66 +- 0.42, Omega_Lambda 0.6889 +- 0.0056, Omega_m 0.3111 +- 0.0056, Omega_m h2 0.14240 +- 0.00087, sigma8 0.8102 +- 0.0060, age 13.787 +- 0.020 Gyr. Section 2.1: one massive neutrino of 0.06 eV", "10.1051/0004-6361/201833910", "https://www.aanda.org/articles/aa/full_html/2020/09/aa33910-18/T2.html", "verified"),
    "fixsen2009": ("Fixsen, D. J. 2009, ApJ 707, 916: the temperature of the cosmic microwave background (2.72548 +- 0.00057 K)", "10.1088/0004-637X/707/2/916", None, "verified"),
    "mangano2005": ("Mangano, G. et al. 2005, Nucl. Phys. B 729, 221: relic neutrino decoupling including flavour oscillations (N_eff 3.046; Omega_nu h2 = sum of neutrino masses / 93.14 eV)", "10.1016/j.nuclphysb.2005.09.041", None, "verified"),
    "chevallier2001": ("Chevallier, M. and Polarski, D. 2001, Int. J. Mod. Phys. D 10, 213: accelerating universes with scaling dark matter (w = w0 + wa (1 - a))", "10.1142/S0218271801000822", None, "verified"),
    "linder2003": ("Linder, E. V. 2003, Phys. Rev. Lett. 90, 091301: exploring the expansion history of the universe (the w0, wa form)", "10.1103/PhysRevLett.90.091301", None, "verified"),
    "schneider2012": ("Schneider, A. et al. 2012, MNRAS 424, 684: non-linear evolution of cosmological structures in warm dark matter models (the half-mode mass)", "10.1111/j.1365-2966.2012.21252.x", None, "verified"),
    "irsic2017": ("Iršič, V. et al. 2017, Phys. Rev. D 96, 023522: new constraints on the free-streaming of warm dark matter from Lyman-alpha forest data", "10.1103/PhysRevD.96.023522", None, "verified"),
    "nadler2021": ("Nadler, E. O. et al. 2021, Phys. Rev. Lett. 126, 091101: constraints on dark matter properties from observations of Milky Way satellite galaxies", "10.1103/PhysRevLett.126.091101", None, "verified"),
    "rocha2013": ("Rocha, M. et al. 2013, MNRAS 430, 81: cosmological simulations with self-interacting dark matter I, constant-density cores and substructure", "10.1093/mnras/sts514", None, "verified"),
    "harvey2015": ("Harvey, D. et al. 2015, Science 347, 1462: the nongravitational interactions of dark matter in colliding galaxy clusters", "10.1126/science.1261381", None, "verified"),
    "kaplinghat2016": ("Kaplinghat, M., Tulin, S. and Yu, H.-B. 2016, Phys. Rev. Lett. 116, 041302: dark matter halos as particle colliders", "10.1103/PhysRevLett.116.041302", None, "verified"),
    "hui2017": ("Hui, L., Ostriker, J. P., Tremaine, S. and Witten, E. 2017, Phys. Rev. D 95, 043541: ultralight scalars as cosmological dark matter", "10.1103/PhysRevD.95.043541", None, "verified"),
    "clowe2006": ("Clowe, D. et al. 2006, ApJ 648, L109: a direct empirical proof of the existence of dark matter (the Bullet Cluster)", "10.1086/508162", None, "verified"),
    "boran2018": ("Boran, S. et al. 2018, Phys. Rev. D 97, 041501: GW170817 falsifies dark matter emulators", "10.1103/PhysRevD.97.041501", None, "verified"),
    "des2025": ("DES Collaboration (Abbott, T. M. C. et al.) 2025, Phys. Rev. D 112, 083535: Dark Energy Survey year 3, cosmological constraints from cluster abundances, weak lensing and galaxy clustering", "10.1103/3dzh-d8f5", None, "verified"),
    "vijaykumar2021": ("Vijaykumar, A., Kapadia, S. J. and Ajith, P. 2021, Phys. Rev. Lett. 126, 141104: constraints on the time variation of the gravitational constant using gravitational-wave observations of binary neutron stars", "10.1103/PhysRevLett.126.141104", None, "verified"),
    "sakstein2026": ("Sakstein, J. and Desmond, H. 2026, arXiv:2610.04048: stars would remember a recent gravitational transition, testing G-step resolutions of the Hubble tension with red dwarfs (excluded at 3.1 and 4.0 sigma)", None, "https://arxiv.org/abs/2610.04048", "verified"),
    "mcgaugh2016": ("McGaugh, S. S., Lelli, F. and Schombert, J. M. 2016, Phys. Rev. Lett. 117, 201101: radial acceleration relation in rotationally supported galaxies", "10.1103/PhysRevLett.117.201101", None, "verified"),
    "randall2008": ("Randall, S. W. et al. 2008, ApJ 679, 1173: constraints on the self-interaction cross section of dark matter from the Bullet Cluster", "10.1086/587859", None, "verified"),
    "desi2024": ("DESI Collaboration (Adame, A. G. et al.) 2025, JCAP 02, 021: DESI 2024 VI, cosmological constraints from baryon acoustic oscillations", "10.1088/1475-7516/2025/02/021", None, "verified"),
    "irwin2022-hazy": ("Irwin, P. G. J., Teanby, N. A., Fletcher, L. N., Toledo, D., Orton, G. S., Wong, M. H. et al. 2022, J. Geophys. Res. Planets 127, e2022JE007189: Hazy Blue Worlds, a holistic aerosol model for Uranus and Neptune, including dark spots (tables 2 to 4: the aerosol layers' depths, sizes and retrieved imaginary indices)", None, "https://doi.org/10.1029/2022JE007189", "verified"),
    "braude2020": ("Braude, A. S., Irwin, P. G. J., Orton, G. S. and Fletcher, L. N. 2020, Icarus 338, 113589: colour and tropospheric cloud structure of Jupiter from MUSE/VLT, retrieving a universal chromophore (table 3, retrieved imaginary index of the chromophore)", None, "https://arxiv.org/abs/1912.00918", "verified"),
    "fudge-register": ("SSE4 fudge register: an authored stand-in kept because no measured value fits (reason in docs/fudges.md)", None, "https://github.com/FrunkQ/star-system-explorer/blob/main/docs/fudges.md", "authored"),
}

# ---------------------------------------------------------------- constants
G = 6.67430e-11
GM_SUN = 1.3271244e20
GM_EARTH = 3.986004e14
GM_JUP = 1.2668653e17
AU = 149597870700.0
K_B = 1.380649e-23
N_A = 6.02214076e23
H = 6.62607015e-34
C = 299792458.0
PI = math.pi
E_CHARGE = 1.602176634e-19
M_E = 9.1093837015e-31
EPS0 = 8.8541878128e-12
SIGMA = 2 * PI**5 * K_B**4 / (15 * H**3 * C**2)

CONSTANTS = [
    # Constants of nature (CODATA 2018). The seven SI defining constants are exact.
    ("c", "speed of light in vacuum", val(C, "m s-1", "si2019", exact=True)),
    ("h", "Planck constant", val(H, "J s", "si2019", exact=True)),
    ("hbar", "reduced Planck constant", val(1.054571817e-34, "J s", "codata2018", note="CODATA 2018 published figure"), "h / (2 pi)"),
    ("e", "elementary charge", val(E_CHARGE, "C", "si2019", exact=True)),
    ("k_B", "Boltzmann constant", val(K_B, "J K-1", "si2019", exact=True)),
    ("N_A", "Avogadro constant", val(N_A, "mol-1", "si2019", exact=True)),
    ("R_gas", "molar gas constant", val(N_A * K_B, "J mol-1 K-1", "si2019"), "N_A k_B"),
    ("sigma_SB", "Stefan-Boltzmann constant", val(5.670374419e-8, "W m-2 K-4", "codata2018", note="CODATA 2018 published figure; the worked-out value agrees to 3e-11"), "2 pi^5 k_B^4 / (15 h^3 c^2)"),
    ("a_rad", "radiation density constant", val(4 * SIGMA / C, "J m-3 K-4", "si2019"), "4 sigma_SB / c"),
    ("G", "Newtonian constant of gravitation", val(G, "m3 kg-1 s-2", "codata2018", "unverified", uncertainty=1.5e-15)),
    ("m_e", "electron mass", val(M_E, "kg", "codata2018", "unverified")),
    ("m_p", "proton mass", val(1.67262192369e-27, "kg", "codata2018", "unverified")),
    ("m_n", "neutron mass", val(1.67492749804e-27, "kg", "codata2018", "unverified")),
    ("m_u", "atomic mass constant", val(1.66053906660e-27, "kg", "codata2018", "unverified")),
    ("alpha", "fine-structure constant", val(7.2973525693e-3, "1", "codata2018", "unverified")),
    ("eps0", "vacuum electric permittivity", val(EPS0, "F m-1", "codata2018", "unverified")),
    ("mu0", "vacuum magnetic permeability", val(1.25663706212e-6, "N A-2", "codata2018", "unverified")),
    ("R_inf", "Rydberg constant", val(10973731.568160, "m-1", "codata2018", "unverified")),
    ("a0", "Bohr radius", val(5.29177210903e-11, "m", "codata2018", "unverified")),
    ("sigma_T", "Thomson cross section", val(6.6524587321e-29, "m2", "codata2018", "unverified")),
    ("b_wien", "Wien wavelength displacement constant", val(2.897771955e-3, "m K", "codata2018", "unverified")),
    # Units and conventions.
    ("au", "astronomical unit", val(AU, "m", "iau2012b2", "unverified", exact=True)),
    ("pc", "parsec", val(AU * 648000 / PI, "m", "iau2015b2", "unverified"), "au 648000 / pi"),
    ("yr_julian", "Julian year", val(JULIAN_YEAR_S, "s", "iau2012b2", "textbook", exact=True)),
    ("ly", "light year", val(C * JULIAN_YEAR_S, "m", "iau2012b2", "textbook"), "c yr_julian"),
    ("day", "day", val(86400.0, "s", "si2019", exact=True)),
    ("atm", "standard atmosphere", val(101325.0, "Pa", "cgpm1954", "textbook", exact=True)),
    ("g0", "standard acceleration of gravity", val(9.80665, "m s-2", "cgpm1901", "textbook", exact=True)),
    ("T0C", "zero degrees Celsius", val(273.15, "K", "si2019", exact=True)),
    # Reference objects (IAU 2015 B3 nominal values are exact conversion factors).
    ("GM_sun", "nominal solar mass parameter", val(GM_SUN, "m3 s-2", "iau2015b3", exact=True)),
    ("M_sun", "solar mass", val(GM_SUN / G, "kg", "iau2015b3"), "GM_sun / G"),
    ("R_sun", "nominal solar radius", val(6.957e8, "m", "iau2015b3", exact=True)),
    ("L_sun", "nominal solar luminosity", val(3.828e26, "W", "iau2015b3", exact=True)),
    ("T_sun", "nominal solar effective temperature", val(5772.0, "K", "iau2015b3", exact=True)),
    ("P_rot_sun", "solar sidereal rotation period (Carrington)", val(25.38 * 86400.0, "s", "nssdca-sun", "unverified", note="25.38 days; the surface turns faster at the equator and slower near the poles")),
    ("S_sun", "nominal total solar irradiance", val(1361.0, "W m-2", "iau2015b3", exact=True)),
    ("Z_sun", "protosolar metal mass fraction", val(0.0142, "1", "asplund2009", "unverified", note="the Sun's metals at its birth; today's photosphere reads 0.0134")),
    ("age_sun", "age of the Sun (oldest solids)", val(4568.2e6 * 365.25 * 86400.0, "s", "bouvier2010", "unverified", note="4568.2 Myr, the Pb-Pb age of the oldest calcium-aluminium-rich inclusion")),
    ("GM_earth", "nominal Earth mass parameter", val(GM_EARTH, "m3 s-2", "iau2015b3", exact=True)),
    ("M_earth", "Earth mass", val(GM_EARTH / G, "kg", "iau2015b3"), "GM_earth / G"),
    ("R_earth_equatorial", "nominal Earth equatorial radius", val(6.3781e6, "m", "iau2015b3", exact=True)),
    ("R_earth_polar", "nominal Earth polar radius", val(6.3568e6, "m", "iau2015b3", exact=True)),
    ("R_earth_mean", "Earth volumetric mean radius", val(6.371e6, "m", "nssdca-earth")),
    ("GM_jup", "nominal Jupiter mass parameter", val(GM_JUP, "m3 s-2", "iau2015b3", exact=True)),
    ("M_jup", "Jupiter mass", val(GM_JUP / G, "kg", "iau2015b3"), "GM_jup / G"),
    ("R_jup_equatorial", "nominal Jupiter equatorial radius", val(7.1492e7, "m", "iau2015b3", exact=True)),
    ("R_jup_polar", "nominal Jupiter polar radius", val(6.6854e7, "m", "iau2015b3", exact=True)),
    ("R_jup_mean", "Jupiter volumetric mean radius", val(6.9911e7, "m", "nssdca-jupiter")),
    ("omega_earth", "Earth's angular velocity (sidereal rotation)", val(7.292115e-5, "rad s-1", "moritz2000")),
    ("V_ocean_earth", "volume of Earth's ocean", val(1.335e18, "m3", "eakins2010", "unverified")),
    ("depth_ocean_earth", "mean depth of Earth's ocean", val(3688.0, "m", "eakins2010", "unverified")),
    ("M_ocean_earth", "mass of Earth's ocean", val(1.4e21, "kg", "eakins2010", "unverified", note="1.335e18 m3 at about 1030 kg/m3, to two figures")),
    ("M_ch", "Chandrasekhar mass", val(1.44, "M_sun", "chandrasekhar1931", "textbook")),
    ("M_moon", "Moon mass", val(7.346e22, "kg", "nssdca-moon")),
    ("R_moon", "Moon mean radius", val(1.7374e6, "m", "nssdca-moon")),
    ("a_moon", "Moon semi-major axis", val(3.844e8, "m", "nssdca-moon")),
]


# ---------------------------------------------------------------- the Cosmos group (DM1)
# Galaxy histories design section 3.2. The measured parameters of the universe, moved here from
# packs/base-cosmology (its tuned model numbers stay there). Planck 2018 VI table 2, last column.
# The kernel reads these through the constants handle (sse_core::constants::Cosmos), whose
# compiled values must equal these bit for bit, so an unedited sheet changes no hash.
H_PLANCK = 0.6766
OMEGA_B = 0.04897      # Omega_b h2 0.02242 / h2 = 0.048975, to four figures as G1 has always used it
OMEGA_NU = 0.0014072   # one 0.06 eV neutrino: Omega_nu h2 = 0.06 / 93.14 = 0.000644, / h2
OMEGA_M = 0.3111       # Planck's own derived Omega_m (it includes the 0.06 eV neutrino)
OMEGA_C = 0.2607228    # Omega_m - Omega_b - Omega_nu; Planck's Omega_c h2 / h2 is 0.26067, inside its 0.0020
T_CMB = 2.7255
N_EFF = 3.046
THEORY_DM = ("The amount is measured through gravity alone (the cosmic background, lensing, clusters); no dark matter "
             "particle has been detected. A detection, or a theory of gravity that needed none, would change the picture.")
THEORY_DE = ("The amount is measured through the expansion (supernovae, the cosmic background, baryon acoustic "
             "oscillations); what it is is unknown. A measured change in w, which DESI's 2024 and 2025 results lean "
             "towards, would change the picture.")


def omega_r():
    return 2.473e-5 * (T_CMB / 2.7255) ** 4 * (1 + 0.2271073177 * N_EFF) / H_PLANCK ** 2


def cos(id_, name, value, derived=None, mark=None, note=None):
    row = {"id": id_, "name": name, "group": "cosmos", "value": value}
    if derived:
        row["derived_from"] = derived
    if mark:
        row["mark"] = "theoretical"
        row["mark_note"] = mark
    if note:
        row["note"] = note
    return row


def cosmos():
    om_l = 1 - OMEGA_M - omega_r()
    pc = AU * 648000 / PI
    h_si = 67.66 * 1000 / (1e6 * pc)
    rho_l = om_l * 3 * h_si ** 2 * C ** 2 / (8 * PI * G)
    return [
        cos("H0", "Hubble constant", val(67.66, "km s-1 Mpc-1", "planck2018", uncertainty=0.42),
            note="In km/s per megaparsec, as astronomers quote it; H0_si is the same rate per second."),
        cos("H0_si", "Hubble constant per second", val(h_si, "s-1", "planck2018"), "H0 1000 / (1e6 pc)"),
        cos("Omega_b", "ordinary matter today, Omega_b", val(OMEGA_B, "1", "planck2018", uncertainty=0.0003),
            note="Planck's Omega_b h2 0.02242 +- 0.00014 divided by h2, to four figures."),
        cos("Omega_c", "dark matter today, Omega_c", val(OMEGA_C, "1", "planck2018", uncertainty=0.002), mark=THEORY_DM,
            note="Cold dark matter: Planck's Omega_m less ordinary matter and neutrinos, so the three sum to its 0.3111. "
                 "Planck's own Omega_c h2 0.11933 +- 0.00091 gives 0.26067, inside the uncertainty."),
        cos("Omega_nu", "massive neutrinos today, Omega_nu", val(OMEGA_NU, "1", "mangano2005", "unverified", also=["planck2018"]),
            note="Planck's base model has one neutrino of 0.06 eV; Omega_nu h2 = sum of masses / 93.14 eV."),
        cos("Omega_m", "all matter today, Omega_m", val(OMEGA_M, "1", "planck2018", uncertainty=0.0056),
            "Omega_b + Omega_c + Omega_nu"),
        cos("dm_per_ordinary", "dark matter per ordinary matter", val(OMEGA_C / OMEGA_B, "1", "planck2018"),
            "Omega_c / Omega_b"),
        cos("f_b", "cosmic baryon share", val(OMEGA_B / OMEGA_M, "1", "planck2018"), "Omega_b / Omega_m",
            note="The share of every halo's matter that is ordinary: what each galaxy's gas supply reads."),
        cos("sigma8", "fluctuation size on 8 Mpc/h, sigma_8", val(0.8102, "1", "planck2018", uncertainty=0.006)),
        cos("n_s", "tilt of the primordial spectrum, n_s", val(0.9665, "1", "planck2018", uncertainty=0.0038)),
        cos("T_cmb", "cosmic background temperature today", val(T_CMB, "K", "fixsen2009", "unverified", uncertainty=0.00057)),
        cos("N_eff", "effective number of neutrino species", val(N_EFF, "1", "mangano2005", "unverified"),
            note="The Standard Model prediction; Planck finds 2.99 +- 0.17 with BAO."),
        cos("Omega_r", "radiation today, Omega_r", val(omega_r(), "1", "fixsen2009", also=["mangano2005"]),
            "2.473e-5 (T_cmb / 2.7255)^4 (1 + 0.2271073177 N_eff) / (H0 / 100)^2",
            note="Photons from the background temperature, plus 7/8 (4/11)^(4/3) per neutrino species."),
        cos("Omega_Lambda", "dark energy today, Omega_Lambda", val(om_l, "1", "planck2018"), "1 - Omega_m - Omega_r",
            mark=THEORY_DE, note="Worked out for a flat universe. Planck: 0.6889 +- 0.0056."),
        cos("w0", "dark energy pressure today, w0", val(-1.0, "1", "chevallier2001", also=["linder2003", "planck2018"]),
            mark=THEORY_DE, note="Pressure over density; -1 is a cosmological constant. w = w0 + wa (1 - a)."),
        cos("wa", "drift of dark energy pressure, wa", val(0.0, "1", "chevallier2001", also=["linder2003", "desi2024"]),
            mark=THEORY_DE, note="0 is a cosmological constant. Read from DM2 on; until then the expansion uses w = -1."),
        cos("rho_Lambda", "dark energy density", val(rho_l, "J m-3", "planck2018"),
            "Omega_Lambda 3 H0_si^2 c^2 / (8 pi G)"),
        cos("m_wdm", "dark matter warmth: thermal relic mass", val(0.0, "keV", "schneider2012", also=["irsic2017", "nadler2021"]),
            mark=THEORY_DM, note="0 is cold dark matter, with no cut-off. A mass in keV gives a smallest halo size "
                                 "(the half-mode mass); today's limits say heavier than about 5 to 6.5 keV. Read from DM5 on."),
        cos("sigma_dm", "dark matter self-interaction per mass", val(0.0, "m2 kg-1", "rocha2013", also=["harvey2015", "randall2008", "kaplinghat2016"]),
            mark=THEORY_DM, note="0 is collisionless. A cross-section gives haloes a core; clusters limit it to under "
                                 "about 0.5 cm2/g (5e-5 m2/kg). Read from DM5 on."),
        cos("m_fdm", "fuzzy (ultra-light) dark matter particle mass", val(0.0, "eV", "hui2017"), mark=THEORY_DM,
            note="0 is off. Listed, not wired: it would give both a cut-off and a solid core."),
    ]


# Page groups of the Constants page: names and notes for people and Orac.
GROUPS = [
    {"id": "nature", "name": "Constants of nature", "about": "What the universe gives."},
    {"id": "convention", "name": "Definitions and conventions", "about": "Exact by agreement: c in SI, the astronomical unit, the Julian year, the IAU's nominal Sun."},
    {"id": "factor", "name": "Conversion factors", "about": "Pure arithmetic from the rows above."},
    {"id": "cosmos", "name": "Cosmos",
     "about": "The measured parameters of the universe. Dark matter and dark energy are marked theoretical: their amounts are measured through gravity, their nature is unknown. Change one and the cosmos chain follows: expansion, growth, the web, halo counts, every galaxy's gas supply.",
     "notes": [
         {"text": "SSE4 takes the particle route: dark matter is an unseen particle that adds mass. It does not offer gravity that changes at low acceleration (MOND and its relatives). The web, the count of haloes and the growth of galaxies are built on dark matter, and no agreed theory of altered gravity replaces all three: colliding clusters show the mass sitting apart from the gas, and the neutron-star merger of 2017 ruled out the whole class of theories where gravity waves and light travel at different speeds.", "src": "clowe2006", "also": ["boran2018"]},
         {"text": "The standard picture keeps passing new tests: counts of 16,000 galaxy clusters agree with the cosmic background's parameters. Gravity's strength has not changed over time where it can be tested: a neutron-star merger bounds the change in G, and red dwarfs, which would remember a jump in G, rule out the recent 4% and 11% steps proposed to ease the Hubble tension. Those test G changing with time, a different idea from MOND.", "src": "des2025", "also": ["vijaykumar2021", "sakstein2026"]},
         {"text": "Kept as a check: the tight link between ordinary matter and rotation speed in galaxies, which haloes must reproduce.", "src": "mcgaugh2016"},
         {"text": "Energy is conserved for a bound object, not for the expanding universe as a whole, so the sheet's ledgers are mass per co-moving region and energy per bound system.", "src": "planck2018"},
     ]},
]


# ---------------------------------------------------------------- units (design section 7A.6)
# (id, symbol, name, measures, group, factor_from formula | ("v", value, src), offset)
UNITS = [
    ("one", "", "one", "dimensionless", "si-base", ("v", 1.0, "si2019")),
    ("m", "m", "metre", "length", "si-base", ("v", 1.0, "si2019")),
    ("kg", "kg", "kilogram", "mass", "si-base", ("v", 1.0, "si2019")),
    ("s", "s", "second", "time", "si-base", ("v", 1.0, "si2019")),
    ("a", "A", "ampere", "current", "si-base", ("v", 1.0, "si2019")),
    ("k", "K", "kelvin", "temperature", "si-base", ("v", 1.0, "si2019")),
    ("mol", "mol", "mole", "amount", "si-base", ("v", 1.0, "si2019")),
    ("cd", "cd", "candela", "luminous_intensity", "si-base", ("v", 1.0, "si2019")),
    ("n", "N", "newton", "force", "si-named", ("v", 1.0, "si2019")),
    ("pa", "Pa", "pascal", "pressure", "si-named", ("v", 1.0, "si2019")),
    ("j", "J", "joule", "energy", "si-named", ("v", 1.0, "si2019")),
    ("w", "W", "watt", "power", "si-named", ("v", 1.0, "si2019")),
    ("hz", "Hz", "hertz", "frequency", "si-named", ("v", 1.0, "si2019")),
    ("t", "T", "tesla", "magnetic_field", "si-named", ("v", 1.0, "si2019")),
    ("km", "km", "kilometre", "length", "working", ("v", 1e3, "si2019")),
    ("au", "au", "astronomical unit", "length", "working", "au"),
    ("pc", "pc", "parsec", "length", "working", "au 648000 / pi"),
    ("ly", "ly", "light year", "length", "working", "c yr_julian"),
    ("r_sun", "R☉", "solar radius", "length", "working", "R_sun"),
    ("r_earth", "R⊕", "Earth radius (equatorial)", "length", "working", "R_earth_equatorial"),
    ("r_jupiter", "RJ", "Jupiter radius (equatorial)", "length", "working", "R_jup_equatorial"),
    ("m_sun", "M☉", "solar mass", "mass", "working", "M_sun"),
    ("m_earth", "M⊕", "Earth mass", "mass", "working", "M_earth"),
    ("m_jupiter", "MJ", "Jupiter mass", "mass", "working", "M_jup"),
    ("h", "h", "hour", "time", "working", ("v", 3600.0, "si2019")),
    ("day", "d", "day", "time", "working", "day"),
    ("yr", "yr", "Julian year", "time", "working", "yr_julian"),
    ("myr", "Myr", "million years", "time", "working", "1e6 yr_julian"),
    ("gyr", "Gyr", "billion years", "time", "working", "1e9 yr_julian"),
    ("degc", "°C", "degree Celsius", "temperature", "working", ("v", 1.0, "si2019"), 273.15),
    ("l_sun", "L☉", "solar luminosity", "power", "working", "L_sun"),
    ("w_m2", "W/m²", "watt per square metre", "flux", "working", ("v", 1.0, "si2019")),
    ("bar", "bar", "bar", "pressure", "working", ("v", 1e5, "si2019")),
    ("atm", "atm", "standard atmosphere", "pressure", "working", "atm"),
    ("ev", "eV", "electronvolt", "energy", "working", "e"),
    ("gee", "g", "standard gravity", "acceleration", "working", "g0"),
    ("degree", "°", "degree of arc", "angle", "working", "pi / 180"),
    ("arcsec", "″", "arcsecond", "angle", "working", "pi / 648000"),
    ("m_s", "m/s", "metre per second", "velocity", "working", ("v", 1.0, "si2019")),
    ("km_s", "km/s", "kilometre per second", "velocity", "working", ("v", 1e3, "si2019")),
    # A rocket's specific impulse in seconds is its exhaust speed over standard gravity (RK1).
    ("isp_s", "s (Isp)", "second of specific impulse", "velocity", "working", "g0"),
    ("m_s2", "m/s²", "metre per second squared", "acceleration", "working", ("v", 1.0, "si2019")),
    ("kg_m3", "kg/m³", "kilogram per cubic metre", "density", "working", ("v", 1.0, "si2019")),
    ("g_cm3", "g/cm³", "gram per cubic centimetre", "density", "working", ("v", 1e3, "si2019")),
    ("ut", "µT", "microtesla", "magnetic_field", "working", ("v", 1e-6, "si2019")),
    ("gauss", "G", "gauss", "magnetic_field", "working", ("v", 1e-4, "si2019")),
    ("a_m2", "A m²", "ampere square metre", "magnetic_moment", "working", ("v", 1.0, "si2019")),
    # MP31 (for ED1a): the rest of the working units the units engine reads.
    ("min", "min", "minute", "time", "working", ("v", 60.0, "nist-sp811")),
    ("kyr", "kyr", "thousand years", "time", "working", "1e3 yr_julian"),
    ("r_moon", "R☾", "Moon radius", "length", "working", "R_moon"),
    ("m_moon", "M☾", "Moon mass", "mass", "working", "M_moon"),
    ("ocean_earth", "Earth oceans", "mass of Earth's oceans", "mass", "working", "M_ocean_earth"),
    ("tonne", "t", "tonne", "mass", "working", ("v", 1e3, "nist-sp811")),
    ("litre", "L", "litre", "volume", "working", ("v", 1e-3, "nist-sp811")),
    ("m3", "m³", "cubic metre", "volume", "working", ("v", 1.0, "si2019")),
    ("km3", "km³", "cubic kilometre", "volume", "working", ("v", 1e9, "si2019")),
    ("m2", "m²", "square metre", "area", "working", ("v", 1.0, "si2019")),
    ("km2", "km²", "square kilometre", "area", "working", ("v", 1e6, "si2019")),
    ("s_earth", "S⊕", "Earth's sunlight", "flux", "working", "S_sun"),
    ("arcmin", "′", "arcminute", "angle", "working", "pi / 10800"),
    ("percent", "%", "percent", "dimensionless", "working", ("v", 0.01, "si2019")),
    ("ppm", "ppm", "part per million", "dimensionless", "working", ("v", 1e-6, "si2019")),
    ("tnt_tonne", "t TNT", "tonne of TNT", "energy", "working", ("v", 4.184e9, "nist-sp811")),
    # Imperial and US units: last in the click order, never a default. Worked out
    # from the exact foot, inch and pound; psi and lb/ft3 also use standard gravity.
    ("mi", "mi", "mile", "length", "imperial", ("v", 1609.344, "nist-sp811")),
    ("ft", "ft", "foot", "length", "imperial", ("v", 0.3048, "nist-sp811")),
    ("lb", "lb", "pound", "mass", "imperial", ("v", 0.45359237, "nist-sp811")),
    ("degf", "°F", "degree Fahrenheit", "temperature", "imperial", ("v", 0.5555555555555556, "nist-sp811"), 255.3722222222222),
    ("psi", "psi", "pound-force per square inch", "pressure", "imperial", ("v", 6894.757293168361, "nist-sp811")),
    ("mph", "mph", "mile per hour", "velocity", "imperial", ("v", 0.44704, "nist-sp811")),
    ("lb_ft3", "lb/ft³", "pound per cubic foot", "density", "imperial", ("v", 16.018463373960138, "nist-sp811")),
    ("ft3", "ft³", "cubic foot", "volume", "imperial", ("v", 0.028316846592, "nist-sp811")),
    ("gal", "gal", "US gallon", "volume", "imperial", ("v", 0.003785411784, "nist-sp811")),
    ("sq_mi", "mi²", "square mile", "area", "imperial", ("v", 2589988.110336, "nist-sp811")),
]

CONVENTION_IDS = {"au", "yr_julian", "day", "atm", "g0", "T0C", "GM_sun", "R_sun", "L_sun", "T_sun", "S_sun",
                  "GM_earth", "R_earth_equatorial", "R_earth_polar", "GM_jup", "R_jup_equatorial", "R_jup_polar"}
FACTOR_IDS = {"pc", "ly"}


for _k, _v in water_phases.SOURCES.items():
    assert _k not in SOURCES, _k
    SOURCES[_k] = _v


def units():
    out = []
    for u in UNITS:
        uid, sym, name, measures, group, f = u[:6]
        row = {"id": uid, "symbol": sym, "name": name, "measures": measures, "group": group}
        if isinstance(f, tuple):
            row["factor"] = {"v": f[1], "src": f[2]}
        else:
            row["factor_from"] = f
        if len(u) > 6:
            row["offset"] = u[6]
        out.append(row)
    return out


# ---------------------------------------------------------------- isotopes
def iso(id_, element, a, half_life_yr=None, src="nubase2020", check="unverified", **extra):
    row = {"id": id_, "element": element, "a": a}
    if half_life_yr is None:
        row["stable"] = True
    else:
        row["half_life_s"] = val(half_life_yr * JULIAN_YEAR_S, "s", src, check, note="year taken as the Julian year")
    row.update(extra)
    return row


ISOTOPES = [
    # The heat producers the code reads today (sse-atoms heat.rs; Ruedas 2017, checked in the citations pass).
    iso("u238", "u", 238, 4.468e9, "ruedas2017", "verified", daughter="pb206",
        share_today=val(0.9929, "1", "ruedas2017", note="mass share of the element today"),
        decay_heat_w_per_kg=val(9.513e-5, "W kg-1", "dye2012")),
    iso("u235", "u", 235, 7.04e8, "ruedas2017", "verified", daughter="pb207",
        share_today=val(0.00711, "1", "ruedas2017", note="mass share of the element today"),
        decay_heat_w_per_kg=val(5.6847e-4, "W kg-1", "dye2012")),
    iso("th232", "th", 232, 1.405e10, "nubase2020", "unverified", daughter="pb208", note="ENSDF 14.05 Gyr as the code holds; Ruedas 2017 lists 14.0 Gyr",
        share_today=val(1.0, "1", "ruedas2017"),
        decay_heat_w_per_kg=val(2.628e-5, "W kg-1", "dye2012")),
    iso("k40", "k", 40, 1.248e9, "ruedas2017", "verified", daughter="ar40 ca40",
        share_today=val(1.19e-4, "1", "ruedas2017", note="mass share of the element today"),
        decay_heat_w_per_kg=val(2.847e-5, "W kg-1", "dye2012")),
    iso("al26", "al", 26, 7.17e5, "ruedas2017", "verified", daughter="mg26",
        share_at_sun_birth=val(5.25e-5, "1", "kita2013", note="26Al/27Al by number in the first solids"),
        decay_heat_w_per_kg=val(0.3583, "W kg-1", "ruedas2017")),
    # Fuels.
    # Masses of the light isotopes the fuels use: AME2020 atomic masses, in u.
    iso("h1", "h", 1, mass=val(1.00782503224, "u", "ame2020")),
    iso("h2", "h", 2, mass=val(2.01410177812, "u", "ame2020")),
    iso("h3", "h", 3, 12.32, daughter="he3", mass=val(3.01604928132, "u", "ame2020")),
    iso("he3", "he", 3, mass=val(3.01602932197, "u", "ame2020")),
    iso("he4", "he", 4, mass=val(4.00260325413, "u", "ame2020")), iso("li6", "li", 6), iso("li7", "li", 7),
    # Stable references and clocks.
    iso("c12", "c", 12), iso("c13", "c", 13), iso("c14", "c", 14, 5700.0, daughter="n14"),
    iso("n14", "n", 14), iso("n15", "n", 15), iso("o16", "o", 16), iso("o18", "o", 18),
    # The rest of the stable isotopes from H to Ne (MP29), so every protosolar
    # share in Lodders 2021 Table 4 has a row; masses as NIST lists them.
    iso("be9", "be", 9, mass=val(9.012183065, "u", "nist-compositions", "unverified")),
    iso("b10", "b", 10, mass=val(10.01293695, "u", "nist-compositions", "unverified")),
    iso("b11", "b", 11, mass=val(11.00930536, "u", "nist-compositions", "unverified")),
    iso("o17", "o", 17, mass=val(16.9991317565, "u", "nist-compositions", "unverified")),
    iso("f19", "f", 19, mass=val(18.99840316273, "u", "nist-compositions", "unverified")),
    iso("ne20", "ne", 20, mass=val(19.9924401762, "u", "nist-compositions", "unverified")),
    iso("ne21", "ne", 21, mass=val(20.993846685, "u", "nist-compositions", "unverified")),
    iso("ne22", "ne", 22, mass=val(21.991385114, "u", "nist-compositions", "unverified")),
    iso("be10", "be", 10, 1.387e6, daughter="b10"),
    iso("cl36", "cl", 36, 3.01e5, daughter="ar36"),
    iso("fe60", "fe", 60, 2.62e6, daughter="ni60"),
    iso("i129", "i", 129, 1.61e7, daughter="xe129"),
    iso("hf182", "hf", 182, 8.9e6, daughter="w182"),
    iso("pu244", "pu", 244, 8.13e7, daughter="fission"),
    iso("rb87", "rb", 87, 4.97e10, daughter="sr87"),
    iso("sm147", "sm", 147, 1.06e11, daughter="nd143"),
    iso("u234", "u", 234, 2.455e5, daughter="th230"),
    iso("th230", "th", 230, 7.54e4, daughter="ra226"),
    iso("ra226", "ra", 226, 1600.0, daughter="rn222"),
    iso("rn222", "rn", 222, 3.8235 / 365.25, daughter="po218"),
    iso("pb206", "pb", 206), iso("pb207", "pb", 207), iso("pb208", "pb", 208),
]

# ---------------------------------------------------------------- substances
REF_T = 298.15


def gibbs(dg, dh, src):
    return {"dgf": val(dg * 1000.0, "J mol-1", src, at_k=REF_T), "dhf": val(dh * 1000.0, "J mol-1", src, at_k=REF_T)}


def substance(id_, formula, physics, plain=None, story=None, charge=0, **groups):
    row = {"id": id_, "formula": formula}
    if charge:
        row["charge"] = charge
    row["names"] = {"physics": physics, "plain": plain or physics, "story": story or plain or physics}
    for k in ("phases", "thermal", "mechanical", "optical", "chemical", "cosmochemical"):
        if k in groups:
            row[k] = groups[k]
    return row


def gas_optics(n589, king, src_n, check_n="verified", king_src="bodhaine1999", king_check="verified"):
    return {
        "refractivity_589nm": val(n589, "1", src_n, check_n, at_k=273.15, at_pa=101325.0),
        "king_factor": {"fit": "a + b lambda^-2 + c lambda^-4, lambda in um", "coeffs": king, "src": king_src, **({} if king_check == "verified" else {"check": king_check})},
    }


def band_table(id_, csv_name, at_k, valid_k, src, note):
    """A measured absorption band (ND2 row shape, agreed 23 Nov): cross-section per molecule by wavelength."""
    lam, sig = [], []
    for line in (ROOT / "handover/packages/ND2-data" / csv_name).read_text().splitlines():
        if not line or line.startswith("#") or line.startswith("wavelength"):
            continue
        a, b = line.split(",")
        lam.append(float(a))
        sig.append(float(b))
    return {"id": id_, "kind": "table", "lambda_nm": lam, "sigma": {"v": sig, "unit": "m2"},
            "at_k": at_k, "t_exponent": 0.0, "valid_k": valid_k, "src": src, "note": note}


def pair_table(id_, partner, csv_name, src, note):
    """Light two gases take together while they collide: one row of coefficients (m5) for each temperature."""
    rows = [x.split(",") for x in (ROOT / "handover/packages/ND2-data" / csv_name).read_text().splitlines()
            if x and not x.startswith("#")]
    return {"id": id_, "kind": "pair", "partner": partner, "lambda_nm": [float(r[0]) for r in rows[1:]],
            "k": {"v": [[float(r[i]) for r in rows[1:]] for i in range(1, len(rows[0]))], "unit": "m5"},
            "at_k": [float(h[1:]) for h in rows[0][1:]], "src": src, "note": note}


H2_K = [100.0, 200.0, 300.0, 500.0, 1000.0, 1500.0, 2000.0, 2500.0, 3000.0, 3500.0, 4000.0, 4500.0, 5000.0, 6000.0, 7000.0, 8000.0, 10000.0]


def diatomic_partition(temps, d0, we, wexe, weye, be, ae, de, spin_even, spin_odd):
    """How many states a two-atom molecule has open at each temperature: its rotation and vibration levels summed up to
    where it breaks (constants in cm-1), the nuclei's own spin weight divided out."""
    c2 = 1.438776877
    out = []
    for t in temps:
        total, ground = 0.0, None
        for v in range(40):
            x = v + 0.5
            g = we * x - wexe * x * x + weye * x ** 3
            ground = g if ground is None else ground
            b, last = be - ae * x, -1.0
            for j in range(100):
                jj = j * (j + 1)
                e = g - ground + b * jj - de * jj * jj
                if e <= last or e > d0:
                    break
                last = e
                total += (2 * j + 1) * (spin_odd if j % 2 else spin_even) * math.exp(-c2 * e / t)
            if we - 2 * wexe * (x + 0.5) + weye * (3 * x * x + 3 * x + 1.25) <= 0:
                break
        out.append(float(f"{total:.5g}"))
    return out


def widened_by(gas, half_width_1e20, t_exponent, src, valid_k):
    """A line's widening by one gas from its published half-width at half depth, w = a 1e-20 n T^x cm-1 (n per cm3),
    as damping per neighbour at 1000 K: 4 pi c w, in m3 s-1."""
    w_cm = half_width_1e20 * 1e-20 * 1000.0 ** t_exponent
    return {"perturber": gas, "gamma_per_n": val(float(f"{4 * PI * C * 100 * w_cm * 1e-6:.5g}"), "m3 s-1", src),
            "t_exponent": t_exponent, "at_k": 1000.0, "valid_k": valid_k}


def resonance_line(id_, air_angstrom, a_ki, g_upper, g_lower, src, note, broadening=()):
    """A resonance line from its transition probability: f = A eps0 m_e c lambda^2 g_u / (2 pi e^2 g_l)."""
    lam = air_angstrom * 1e-10
    f = a_ki * EPS0 * M_E * C * lam * lam * g_upper / (2 * PI * E_CHARGE * E_CHARGE * g_lower)
    return {"id": id_, "kind": "line", "lambda_nm": air_angstrom / 10.0, "f": round(f, 4), "lower_ev": 0.0,
            "gamma_rad_s": a_ki, **({"broadening": list(broadening)} if broadening else {}), "src": src,
            "note": note + f" f worked out from Aki = {a_ki:.3e} s-1 and g_u/g_l = {g_upper}/{g_lower}; radiative damping is that Aki (the upper level's only decay). Widened by helium as Allard et al. computed it, by any other gas as Unsöld's estimate gives. Both are for the line's core in thin gas (under about 1e26 helium per m3): in the crowded air of a white dwarf the far wings are not of this shape, and wait for unified profiles."}


FS = "fray2009"


def fs_fit(coeffs, lo, hi, note=None):
    """A Fray and Schmitt 2009 sublimation fit, ln P[bar] = A0 + sum A_i / T^i."""
    d = {"fit": "fray-schmitt-2009", "coeffs": coeffs, "valid_k": [lo, hi], "src": FS, "also": ["lisse2021"]}
    if note:
        d["note"] = note
    return d


KING_ONE = ("fudge-register", "authored")  # King factor 1: molecular depolarisation not yet tabulated
T = "dick2019"
NIST = "nist-webbook"

# ND2 part 2a: what van der Waals widening reads. Polarisability volumes (Å³, NIST CCCBDB) of the
# particles that crowd an atom; ionisation energies (eV, NIST Handbook) of the atoms whose lines widen.
POLARISABILITY_A3 = {"h2": 0.787, "he": 0.208, "n2": 1.710, "ch4": 2.448, "ar": 1.664, "h2o": 1.501}
IONISATION_EV = {"na": (5.139076, "nist-handbook-na", "41449.451 cm-1, Baugh et al. 1998"),
                 "k": (4.3406633, "nist-handbook-k", "35009.8140 cm-1, Sugar and Corliss 1985")}


def add_widening_figures(subs):
    for row in subs:
        sid = row["id"]
        if sid in POLARISABILITY_A3:
            row.setdefault("optical", {})["polarisability"] = val(POLARISABILITY_A3[sid] * 1e-30, "m3", "nist-cccbdb",
                                                                  note=f"{POLARISABILITY_A3[sid]} cubic angstroms, static, experimental")
        if sid in IONISATION_EV:
            v, src, note = IONISATION_EV[sid]
            row.setdefault("optical", {})["ionisation_energy"] = val(v, "eV", src, note=note)
    return subs


SUBSTANCES = [
    substance("h2o", {"h": 2, "o": 1}, "water", plain="water", story="water",
              phases={
                  "triple_point_k": val(273.16, "K", NIST),
                  "triple_point_pa": val(611.657, "Pa", NIST),
                  "latent_vaporisation": val(2.468e6, "J kg-1", NIST, "verified", at_k=288.0, note="from the slope of the NIST Antoine fit, 273-303 K row"),
                  "latent_fusion": val(3.3355e5, "J kg-1", "crc-handbook", "unverified", at_k=273.15, at_pa=101325.0, note="ice Ih to liquid, 6.009 kJ/mol"),
                  "density_liquid": val(1000.0, "kg m-3", NIST, "verified", at_k=277.0),
                  "density_solid": val(917.0, "kg m-3", "crc-handbook", "unverified", at_k=273.15, note="ice Ih"),
                  "vapour_pressure": {"fit": "feistel-wagner-2007", "coeffs": [273.16, 611.657, 20.9969665107897, 3.72437478271362, -13.9205483215524, 29.6988765013566, -40.1972392635944, 29.7880481050215, -9.13050963547721], "valid_k": [50.0, 273.16], "src": FS, "also": ["lisse2021"], "note": "ln(P/Pt) = 1.5 ln(T/Tt) + (1 - Tt/T) sum e_i (T/Tt)^i; coeffs [Tt, Pt Pa, e0..e6]"},
                  # MP18: every phase of water, its boundaries, triple points and the phase_at table (scripts/water_phases.py)
                  **water_phases.build(),
              },
              thermal={"conductivity_solid": {"fit": "k = a / T", "coeffs": [612.0], "valid_k": [100.0, 273.15], "unit": "W m-1 K-1", "src": "carnahan2021"}},
              optical={**gas_optics(2.56e-4, [1.0, 0.0, 0.0], "kaye-laby", "unverified", *KING_ONE), "condensed_colour_rgb": val([0.95, 0.95, 0.97], "1", "fudge-register", "authored")},
              chemical={"states": {"liquid": gibbs(-237.18, -285.83, T)}}),
    substance("co2", {"c": 1, "o": 2}, "carbon dioxide", plain="carbon dioxide", story="carbon dioxide",
              phases={
                  "triple_point_k": val(216.58, "K", NIST),
                  "triple_point_pa": val(518500.0, "Pa", NIST),
                  "latent_sublimation": val(573000.0, "J kg-1", NIST, at_k=195.0, note="25.2 kJ/mol"),
                  "density_solid": val(1560.0, "kg m-3", NIST, "unverified"),
                  "vapour_pressure": fs_fit([18.61, -4154.0, 1.041e5], 194.7, 216.58, "CO2-2"),
                  "vapour_pressure_low": fs_fit([14.76, -2571.0, -7.781e4, 4.325e6, -1.207e8, 1.350e9], 40.0, 194.7, "CO2-1"),
              },
              optical={**gas_optics(4.49e-4, [1.15, 0.0, 0.0], "pdg-gas"), "condensed_colour_rgb": val([0.97, 0.97, 1.0], "1", "fudge-register", "authored")},
              chemical={"states": {"gas": gibbs(-394.36, -393.51, T), "dissolved": gibbs(-385.97, -413.8, T)}},
              cosmochemical={"ice_line_k": val(47.0, "K", "oberg2011", "unverified")}),
    substance("ch4", {"c": 1, "h": 4}, "methane",
              phases={
                  "triple_point_k": val(90.67, "K", NIST, "unverified", note="NIST lists 90.69 K"),
                  "triple_point_pa": val(11690.0, "Pa", NIST),
                  "latent_vaporisation": val(531000.0, "J kg-1", NIST, at_k=99.5, note="8.519 kJ/mol"),
                  "density_liquid": val(450.0, "kg m-3", NIST, "unverified", at_k=90.7),
                  "density_solid": val(494.0, "kg m-3", "fudge-register", "unverified", note="methane ice as the climate's sand grain (Telfer et al. 2018 use it); not read from a measurement"),
                  "vapour_pressure": fs_fit([10.51, -1110.0, -4341.0, 1.035e5, -7.910e5], 20.0, 90.67, "CH4-1"),
              },
              optical={**gas_optics(4.44e-4, [1.0, 0.0, 0.0], "kaye-laby", "unverified", *KING_ONE), "condensed_colour_rgb": val([0.9, 0.9, 0.95], "1", "fudge-register", "authored"),
                       "absorption": [band_table("ch4.visible-bands", "ch4-karkoschka1994.csv", 126.5, [100.0, 300.0], "karkoschka1994",
                                                 "The methane bands that colour Uranus and Neptune and darken the giants in the red, measured from the giants' own spectra at their temperatures (125 to 128 K). Sampled every 5 nm from a 1 nm table, so narrow band edges are smoothed; near-zero values are the table's floor.")]},
              chemical={"states": {"gas": gibbs(-50.72, -74.81, T), "dissolved": gibbs(-34.06, -87.57, T)}}),
    substance("nh3", {"n": 1, "h": 3}, "ammonia",
              phases={
                  "triple_point_k": val(195.4, "K", NIST, "unverified", note="the climate pack holds 194.95 K, the melting point"),
                  "triple_point_pa": val(6060.0, "Pa", NIST),
                  "latent_sublimation": val(1832000.0, "J kg-1", NIST, note="31.2 kJ/mol"),
                  "density_solid": val(820.0, "kg m-3", NIST, "unverified"),
                  "vapour_pressure": fs_fit([15.96, -3537.0, -3.310e4, 1.742e6, -2.995e7], 15.0, 195.4, "NH3-1"),
              },
              optical={**gas_optics(3.76e-4, [1.0, 0.0, 0.0], "pdg-gas", "verified", *KING_ONE), "condensed_colour_rgb": val([0.98, 0.96, 0.9], "1", "fudge-register", "authored")}),
    substance("n2", {"n": 2}, "nitrogen",
              phases={
                  "triple_point_k": val(63.14, "K", NIST),
                  "triple_point_pa": val(12520.0, "Pa", NIST),
                  "latent_vaporisation": val(200000.0, "J kg-1", NIST, at_k=77.0, note="5.6 kJ/mol"),
                  "density_liquid": val(800.0, "kg m-3", NIST, "unverified", at_k=77.0, note="808 kg/m3 at 77 K"),
                  "density_solid": val(1027.0, "kg m-3", "fudge-register", "unverified", note="alpha nitrogen ice near 20 K, from memory; not read"),
                  "vapour_pressure": fs_fit([8.514, -458.4, -1.987e4, 4.800e5, -4.524e6], 35.61, 63.14, "N2-2, beta nitrogen"),
                  "vapour_pressure_low": fs_fit([12.40, -807.4, -3926.0, 6.297e4, -4.633e5, 1.325e6], 20.0, 35.61, "N2-1, alpha nitrogen"),
              },
              optical={**gas_optics(2.98e-4, [1.034, 3.17e-4, 0.0], "kaye-laby", "unverified"), "condensed_colour_rgb": val([0.97, 0.97, 0.97], "1", "fudge-register", "authored")},
              chemical={"states": {"gas": gibbs(0.0, 0.0, "convention")}}),
    substance("o2", {"o": 2}, "oxygen",
              phases={
                  "density_liquid": val(1141.2, "kg m-3", "schmidt-wagner1985", "unverified", at_k=90.188, also=["coolprop2014"],
                                        note="saturated liquid at its normal boiling point; CoolProp's fit gives 1141.20"),
              },
              optical=gas_optics(2.71e-4, [1.096, 1.385e-3, 1.448e-4], "kaye-laby", "unverified"),
              chemical={"states": {"gas": gibbs(0.0, 0.0, "convention"), "dissolved": gibbs(16.54, -12.13, T)}}),
    substance("ar", {"ar": 1}, "argon",
              phases={
                  "triple_point_k": val(83.81, "K", NIST, "unverified"),
                  "triple_point_pa": val(68900.0, "Pa", NIST, "unverified"),
                  "density_solid": val(1616.0, "kg m-3", "fudge-register", "unverified", note="from memory; not read"),
                  "vapour_pressure": fs_fit([10.69, -893.2, -3567.0, 6.574e4, -4.280e5], 21.0, 83.81, "Ar-1"),
              },
              optical={**gas_optics(2.81e-4, [1.0, 0.0, 0.0], "kaye-laby", "unverified", king_src="atom-isotropic"), "condensed_colour_rgb": val([0.97, 0.97, 0.97], "1", "fudge-register", "authored")}),
    substance("h2", {"h": 2}, "hydrogen",
              phases={
                  # Normal hydrogen, saturated liquid at 1 atm; CoolProp's fit to the same equation gives 70.87.
                  "density_liquid": val(70.85, "kg m-3", "leachman2009", "unverified", at_k=20.369, also=["coolprop2014"],
                                        note="normal hydrogen at its normal boiling point"),
              },
              optical={**gas_optics(1.32e-4, [1.0, 0.0, 0.0], "kaye-laby", "unverified", *KING_ONE),
                       "absorption": [pair_table("h2.he-pair", "he", "h2-he-hitran2011.csv", "abel2012",
                                                 "Hydrogen molecules take light while helium atoms bump into them, red light far more than blue. It grows with both densities, so it counts in the crowded air of cool stars and hardly at all in thin air. Between two temperatures below about 1500 K the straight line used can be well off where the light taken is least; from 2000 K it is within about 6% on average. Hydrogen with hydrogen is not here: HITRAN's table of it stops at 1000 nm, redder than the eye sees.")]},
              chemical={"states": {"gas": gibbs(0.0, 0.0, "convention"), "dissolved": gibbs(17.72, -4.18, T)},
                        "dissociation": {
                            "into": ["h", "h"],
                            "energy": val(4.478007, "eV", "barklem2016"),
                            "parts_weight": val(4.0, "1", "barklem2016", note="two hydrogen atoms, each with two ways for its electron to spin"),
                            "partition": {"at_k": H2_K, "v": diatomic_partition(H2_K, 36118.0, 4401.213, 121.336, 0.8129, 60.853, 3.062, 0.0471, 0.25, 0.75),
                                          "src": "huber1979", "check": "computed", "also": ["barklem2016"],
                                          "note": "hydrogen's levels summed here from its constants, spins of the nuclei divided out; within 0.5% of Barklem and Collet's printed values at 100, 5000 and 10000 K"},
                        }}),
    substance("he", {"he": 1}, "helium", optical=gas_optics(3.5e-5, [1.0, 0.0, 0.0], "kaye-laby", "unverified", king_src="atom-isotropic")),
    # Fusion fuels (hull tanks, ship ranges). Formulas name the isotope, so the molar mass is the isotope's own.
    substance("d2", {"h2": 2}, "deuterium", "heavy hydrogen",
              phases={"density_liquid": val(163.5, "kg m-3", "coolprop2014", "computed", at_k=23.31, also=["richardson2014"],
                                            note="normal deuterium at its normal boiling point, computed by CoolProp from Richardson et al. 2014, whose equation of state is good to about 3% for saturated liquid density (the 0.17% is only CoolProp's ancillary fit to that equation)")}),
    substance("he3", {"he3": 1}, "helium-3",
              phases={"density_liquid": val(59.0, "kg m-3", "fudge-register", "unverified", at_k=3.19,
                                            note="about 59 kg/m3 at its 3.19 K boiling point; from memory, not read: check against a helium-3 equation of state")}),
    substance("ne", {"ne": 1}, "neon", optical=gas_optics(6.71e-5, [1.0, 0.0, 0.0], "pdg-gas", "verified", king_src="atom-isotropic")),
    substance("na", {"na": 1}, "sodium vapour", "sodium as a gas", "sodium vapour",
              optical={"absorption": [
                  resonance_line("na.d2", 5889.950, 6.16e7, 4, 2, "nist-handbook-na", "Sodium's D2 line (3s to 3p 3/2), air wavelength.",
                                 [widened_by("he", 0.099, 0.3987, "allard2023", [150.0, 10000.0])]),
                  resonance_line("na.d1", 5895.924, 6.14e7, 2, 2, "nist-handbook-na", "Sodium's D1 line (3s to 3p 1/2), air wavelength.",
                                 [widened_by("he", 0.063, 0.4018, "allard2023", [150.0, 10000.0])]),
              ]}),
    substance("k", {"k": 1}, "potassium vapour", "potassium as a gas", "potassium vapour",
              optical={"absorption": [
                  resonance_line("k.d2", 7664.8991, 3.79e7, 4, 2, "nist-handbook-k", "Potassium's D2 line (4s to 4p 3/2), air wavelength.",
                                 [widened_by("he", 0.1203, 0.395, "allard2024", [150.0, 3000.0])]),
                  resonance_line("k.d1", 7698.9645, 3.74e7, 2, 2, "nist-handbook-k", "Potassium's D1 line (4s to 4p 1/2), air wavelength.",
                                 [widened_by("he", 0.1159, 0.341, "allard2024", [150.0, 3000.0])]),
              ]}),
    substance("kr", {"kr": 1}, "krypton"),
    substance("xe", {"xe": 1}, "xenon"),
    # PU7: sulphur dioxide freezes, melts and boils like any other volatile. The solid's curve is Fray and Schmitt's,
    # which meets the equation of state's triple point within 4 %; the latent heats follow from those two.
    substance("so2", {"s": 1, "o": 2}, "sulphur dioxide",
              phases={
                  "triple_point_k": val(197.7, "K", "gao2016-so2", "unverified", note="NIST's WebBook lists 197.64 K"),
                  "triple_point_pa": val(1666.14, "Pa", "gao2016-so2", "unverified", note="SSHADE lists 16.7 mbar"),
                  "critical_point_k": val(430.64, "K", "gao2016-so2", "unverified"),
                  "latent_vaporisation": val(4.443e5, "J kg-1", "gao2016-so2", "unverified", at_k=197.7),
                  "density_liquid": val(1627.9, "kg m-3", "gao2016-so2", "unverified", at_k=197.7, note="saturated liquid at the triple point"),
                  "density_solid": val(1980.0, "kg m-3", "sshade-so2", "unverified", at_k=77.0),
                  "vapour_pressure": fs_fit([15.60, -3508.0, -9.401e4, 4.152e6, -6.946e7], 90.0, 197.7, "SO2-1; Lisse et al. print A1 as -3.5.08x10+3, read here as -3.508e3, which meets the triple point (1729 against 1666 Pa) and is about twice Wagman 1979's law at Io's 110 K. The fit's lower limit is not printed there: 90 K is taken, about Io's coldest ground, and the slope is held below it"),
              },
              optical={**gas_optics(6.86e-4, [1.0, 0.0, 0.0], "kaye-laby", "unverified", *KING_ONE), "condensed_colour_rgb": val([0.97, 0.97, 0.97], "1", "fudge-register", "authored", note="white: its frost is clear in the visible (mixture so2-frost)")}),
    substance("co", {"c": 1, "o": 1}, "carbon monoxide",
              phases={
                  "triple_point_k": val(68.13, "K", NIST, "unverified"),
                  "triple_point_pa": val(15370.0, "Pa", NIST, "unverified"),
                  "density_solid": val(929.0, "kg m-3", "fudge-register", "unverified", note="from memory; not read"),
                  "vapour_pressure": fs_fit([10.25, -748.2, -5843.0, 3.939e4], 61.55, 68.13, "CO-2, beta carbon monoxide"),
                  "vapour_pressure_low": fs_fit([10.43, -721.3, -1.074e4, 2.341e5, -2.392e6, 9.478e6], 14.0, 61.55, "CO-1, alpha carbon monoxide"),
              },
              optical={**gas_optics(3.38e-4, [1.0, 0.0, 0.0], "kaye-laby", "unverified", *KING_ONE), "condensed_colour_rgb": val([0.97, 0.97, 0.97], "1", "fudge-register", "authored")},
              chemical={"states": {"gas": gibbs(-137.17, -110.52, T)}},
              cosmochemical={"ice_line_k": val(20.0, "K", "oberg2011", "unverified")}),
    # P1 (giants' decks from the mix): hydrogen sulfide as a volatile, so its ice can make a cloud. The
    # solid's curve is Clausius-Clapeyron from the triple point with Giauque and Blue's sublimation heat
    # (25.4 kJ/mol from 164 to 187 K, as NIST lists it); Clark et al. 1951 find 22.5 kJ/mol near 135 K, so
    # the curve is a little steep below about 150 K (docs/fudges.md, giants' decks from the mix).
    substance("h2s", {"h": 2, "s": 1}, "hydrogen sulfide",
              phases={
                  "triple_point_k": val(187.66, "K", NIST, "unverified", note="Goodwin 1983 as NIST lists it (Giauque and Blue 1936: 187.61 K)"),
                  "triple_point_pa": val(23200.0, "Pa", NIST, "unverified", note="0.232 bar, Goodwin 1983 as NIST lists it"),
                  "latent_vaporisation": val(19.5 / 0.034081 * 1000.0, "J kg-1", NIST, "unverified", at_k=200.0, note="19.5 kJ/mol, Dykyj et al. 1999 as NIST lists it"),
                  "latent_sublimation": val(25.4 / 0.034081 * 1000.0, "J kg-1", NIST, "unverified", at_k=175.0, note="25.4 kJ/mol, Giauque and Blue 1936 as NIST lists it"),
                  "density_solid": val(1120.0, "kg m-3", "fudge-register", "unverified", note="from memory; not read"),
                  "vapour_pressure": {"fit": "clausius-clapeyron", "coeffs": [23200.0, 187.66, 25400.0], "valid_k": [164.0, 187.66], "src": NIST, "check": "unverified",
                                      "note": "anchored at the triple point with Giauque and Blue's 25.4 kJ/mol (their data 164 to 187 K); below 164 K an extrapolation"},
              },
              optical={"condensed_colour_rgb": val([0.97, 0.97, 0.97], "1", "fudge-register", "authored", note="H2S ice is white in visible light: the condensates thermochemical models predict for the giants are all white there, and the giants' colour comes from a separate chromophore (West et al. 1986, as quoted by Anguiano-Arteaga et al. 2026); fresh NH4SH ice is colourless and only yellows and browns after irradiation (Loeffler et al. 2016). Authored like the other condensed colours until measured n, k rows are on the sheet")},
              chemical={"states": {"dissolved": gibbs(-27.92, -37.66, T)}}),
    # P1: a cloud that is not one gas freezing but two reacting into a solid, NH3 + H2S -> NH4SH(s). It forms
    # where the two partial pressures' product passes the equilibrium constant, log10 K[atm^2] = A - B / T
    # (Lewis 1969, valid about 180 to 300 K per Carlson et al. 1987).
    substance("nh4sh", {"n": 1, "h": 5, "s": 1}, "ammonium hydrosulfide",
              phases={
                  "density_solid": val(1170.0, "kg m-3", "fudge-register", "unverified", note="from memory; not read"),
                  "condenses_from": {"gases": ["nh3", "h2s"], "fit": "log10-kp-atm2", "coeffs": [14.82, 4705.0], "valid_k": [180.0, 300.0], "src": "lewis1969", "check": "unverified",
                                     "note": "log10(p_NH3 p_H2S / atm^2) = 14.82 - 4705 / T at equilibrium with the solid; the same as Atreya et al. 1999's ln K = 34.150 - 10834 / T"},
              },
              optical={"condensed_colour_rgb": val([0.97, 0.97, 0.97], "1", "fudge-register", "authored", note="NH4SH ice (the giants' middle cloud) is white in visible light: the condensates thermochemical models predict for the giants are all white there, and the giants' colour comes from a separate chromophore (West et al. 1986, as quoted by Anguiano-Arteaga et al. 2026); fresh NH4SH ice is colourless and only yellows and browns after irradiation (Loeffler et al. 2016). Authored like the other condensed colours until measured n, k rows are on the sheet")}),
    substance("h+", {"h": 1}, "hydrogen ion", charge=1, chemical={"states": {"dissolved": gibbs(0.0, 0.0, "convention")}}),
    substance("hco3-", {"h": 1, "c": 1, "o": 3}, "bicarbonate", charge=-1, chemical={"states": {"dissolved": gibbs(-586.94, -689.93, T)}}),
    substance("hs-", {"h": 1, "s": 1}, "bisulfide", charge=-1, chemical={"states": {"dissolved": gibbs(11.97, -16.11, T)}}),
    substance("s", {"s": 1}, "sulfur", chemical={"states": {"solid": gibbs(0.0, 0.0, "convention")}}),
    substance("so4-2", {"s": 1, "o": 4}, "sulfate", charge=-2, chemical={"states": {"dissolved": gibbs(-744.46, -909.6, T)}}),
    substance("nh4+", {"n": 1, "h": 4}, "ammonium", charge=1, chemical={"states": {"dissolved": gibbs(-79.45, -133.26, T)}}),
    substance("no2-", {"n": 1, "o": 2}, "nitrite", charge=-1, chemical={"states": {"dissolved": gibbs(-32.22, -104.6, T)}}),
    substance("no3-", {"n": 1, "o": 3}, "nitrate", charge=-1, chemical={"states": {"dissolved": gibbs(-110.91, -206.81, T)}}),
    substance("fe+2", {"fe": 1}, "ferrous iron", charge=2, chemical={"states": {"dissolved": gibbs(-91.5, -92.26, T)}}),
    substance("fe+3", {"fe": 1}, "ferric iron", charge=3, chemical={"states": {"dissolved": gibbs(-17.24, -49.58, T)}}),
    substance("acetate-", {"c": 2, "h": 3, "o": 2}, "acetate", charge=-1, chemical={"states": {"dissolved": gibbs(-369.32, -486.01, T)}}),
    substance("glucose", {"c": 6, "h": 12, "o": 6}, "glucose", chemical={"states": {"dissolved": gibbs(-912.53, -1261.89, T)}}),
    substance("ethanol", {"c": 2, "h": 6, "o": 1}, "ethanol", chemical={"states": {"dissolved": gibbs(-180.92, -287.73, T)}}),
    # The oxides of rock analyses (element inventory: a rock-riding element's
    # condensation.oxide names one, so a block can bind rock's oxygen).
    substance("sio2", {"si": 1, "o": 2}, "silicon dioxide", plain="silica"),
    substance("tio2", {"ti": 1, "o": 2}, "titanium dioxide"),
    substance("al2o3", {"al": 2, "o": 3}, "aluminium oxide", plain="alumina"),
    substance("cr2o3", {"cr": 2, "o": 3}, "chromium(III) oxide"),
    substance("feo", {"fe": 1, "o": 1}, "iron(II) oxide"),
    substance("mno", {"mn": 1, "o": 1}, "manganese(II) oxide"),
    substance("mgo", {"mg": 1, "o": 1}, "magnesium oxide", plain="magnesia"),
    substance("cao", {"ca": 1, "o": 1}, "calcium oxide", plain="lime"),
    substance("na2o", {"na": 2, "o": 1}, "sodium oxide"),
    substance("k2o", {"k": 2, "o": 1}, "potassium oxide"),
    substance("p2o5", {"p": 2, "o": 5}, "phosphorus pentoxide"),
    substance("nio", {"ni": 1, "o": 1}, "nickel(II) oxide"),
    substance("ch2o", {"c": 1, "h": 2, "o": 1}, "organic carbon (one sixth of glucose)", plain="organic matter",
              chemical={"states": {"dissolved": gibbs(-152.09, -210.32, T)}}),
]

# ---------------------------------------------------------------- mixtures
MIXTURES = [
    {"id": "dry-air", "names": {"physics": "dry air", "plain": "air", "story": "air"},
     "recipe": {"n2": 0.78084, "o2": 0.209476, "ar": 0.00934, "co2": 0.000314, "ne": 1.818e-5, "he": 5.24e-6, "ch4": 2e-6, "kr": 1.14e-6, "h2": 5e-7, "xe": 8.7e-8}, "by": "volume", "src": "ussa1976", "check": "unverified",
     "note": "molar mass is worked out from the recipe (the 1976 table gives 28.9644 g/mol); CO2 has risen since 1976",
     "optical": {"refractivity_589nm": val(2.926e-4, "1", "peck-reeder1972", "unverified", at_k=273.15, at_pa=101325.0), "dispersion": "peck-reeder",
                 "king_factor": {"fit": "a + b lambda^-2 + c lambda^-4, lambda in um", "coeffs": [1.0469, 0.0, 0.0], "src": "bodhaine1999"}},
     "density": val(1.225, "kg m-3", "ussa1976", at_k=288.15, at_pa=101325.0, note="sea level in the standard atmosphere"),
     "thermal": {"heat_capacity": val(1004.0, "J kg-1 K-1", "wallace-hobbs2006", "unverified", note="at constant pressure, near 300 K")}},
    {"id": "giant-air", "names": {"physics": "hydrogen-helium envelope", "plain": "giant-planet air", "story": "giant air"},
     "recipe": {"h2": 0.86, "he": 0.14}, "by": "volume", "src": "fudge-register", "check": "authored",
     "note": "the weather pack's giant air at 0.0023 kg/mol; the reader's worked-out molar mass replaces it",
     "thermal": {"heat_capacity": val(12000.0, "J kg-1 K-1", NIST, "unverified", note="by mass from hydrogen near 300 K and helium (5193); colder hydrogen holds less")}},
    # PQ13: the giants' red colouring. Its index is a retrieval from Jupiter's own spectra, not a laboratory
    # measurement: Carlson et al. 2016 measured the laboratory compound, but its numbers are only in figures.
    {"id": "chromophore", "names": {"physics": "Jovian red chromophore (photolysed ammonia with acetylene)", "plain": "giant-planet red colouring", "story": "red cloud stain"},
     "recipe": {}, "by": "mass", "src": "braude2020", "check": "verified",
     "note": "the red colour-carrier in Jupiter's clouds; its make-up is unknown (Carlson et al. 2016 propose photolysed ammonia reacting with acetylene)",
     "optical": {"refractive_index": {
         "lambda_nm": [350.0, 400.0, 450.0, 500.0, 550.0, 600.0, 650.0, 700.0, 750.0, 800.0, 850.0, 900.0, 950.0],
         "n": [1.4] * 13,
         "k": [0.068, 0.0474, 0.033, 0.023, 0.016, 0.0107, 0.0077, 0.0081, 0.0078, 0.0065, 0.0091, 0.0083, 0.007],
         "src": "braude2020", "retrieved_radius_um": 0.05, "size_variance": 0.05,
         "note": "k: Braude et al. 2020 table 3, their chosen universal solution (chromophore radius 0.05 um over a cloud of index 1.42 and radius 1 um); index and radius were found together, so the haze is drawn at 0.05 um with the weather's chromophore mass held (they find the mass robust to the radius and in agreement with Sromovsky et al. 2017); retrieved from the North Equatorial Belt's limb darkening with Carlson et al. 2016 as the prior, so it is a fit to Jupiter, not a laboratory measurement. n: held at 1.4, the value they fixed at 700 nm. Below 450 nm (their table starts there) k is carried on log-linearly at their own 450 to 500 nm slope (0.033 over 0.023 for each 50 nm: 0.0474 at 400 nm, 0.068 at 350 nm), as Sromovsky et al. 2017 carried Carlson's index; it was held at the 450 nm row before 13 Dec 2026, which left the colour too weak in violet for its green against Hubble's OPAL maps (sol_tests `jupiters_belts_and_zones_stand_against_hubble`); the 850 nm bump may be a methane-band artefact, as they say"}}},
    # L4: the haze Uranus and Neptune hold where their methane condenses (Irwin et al. 2022's Aerosol-2), the layer
    # that sets how pale each is. Its index is a retrieval from the two worlds' own spectra.
    {"id": "ice-giant-haze", "names": {"physics": "methane-condensation haze (Aerosol-2)", "plain": "ice giant haze", "story": "ice giant haze"},
     "recipe": {}, "by": "mass", "src": "irwin2022-hazy", "check": "verified",
     "note": "photochemical haze from the stratosphere held where methane condenses on it, near 1.5 bar on Uranus and 2 bar on Neptune; its make-up is unknown",
     "optical": {"refractive_index": {
         "lambda_nm": [400.0, 500.0, 600.0, 700.0, 800.0],
         "n": [1.4] * 5,
         "k": [1.37e-3, 1.48e-3, 5.7e-4, 1.80e-3, 3.19e-3],
         "src": "irwin2022-hazy", "retrieved_radius_um": 0.6, "size_variance": 0.3,
         "note": "k: Irwin et al. 2022 tables 3 and 4, Aerosol-2, the mean of Uranus's and Neptune's 'Mean 1' imaginary indices at each wavelength (Uranus 1.61e-3, 1.35e-3, 9.65e-4, 1.37e-3, 4.89e-3; Neptune 1.13e-3, 1.61e-3, 1.76e-4, 2.22e-3, 1.48e-3 at 0.4 to 0.8 um): least absorbing from 0.4 to 0.6 um, as they say. n: held at 1.4, the value they fixed for every layer. Radius 0.6 um, their Uranus sample inside the 0.3 to 0.8 um both worlds span (Neptune's 0.68); gamma size spread of variance 0.3, as they fit it"}}},
    # L4: the deep haze Uranus and Neptune hold where hydrogen sulphide condenses (Irwin et al. 2022's Aerosol-1),
    # and the same darkened, as they fit dark spots.
    {"id": "ice-giant-deep-haze", "names": {"physics": "hydrogen sulphide ice and haze (Aerosol-1)", "plain": "ice giant deep haze", "story": "ice giant deep haze"},
     "recipe": {}, "by": "mass", "src": "irwin2022-hazy", "check": "verified",
     "note": "H2S ice condensed on photochemical haze below about 5 bar on Uranus and Neptune, so not a conservative scatterer",
     "optical": {"refractive_index": {
         "lambda_nm": [400.0, 500.0, 600.0, 700.0, 800.0],
         "n": [1.4] * 5,
         "k": [3.87e-5, 6.5e-6, 3.75e-4, 1.26e-3, 6.71e-4],
         "src": "irwin2022-hazy", "retrieved_radius_um": 0.05, "size_variance": 0.05,
         "note": "k: Irwin et al. 2022 tables 3 and 4, Aerosol-1, the mean of Uranus's and Neptune's 'Mean 1' imaginary indices at each wavelength (Uranus 6.73e-5, 1.10e-6, 2.96e-4, 1.39e-3, 2.12e-4; Neptune 1.00e-5, 1.19e-5, 4.54e-4, 1.13e-3, 1.13e-3 at 0.4 to 0.8 um): least absorbing near 0.4 to 0.5 um, as they say. n 1.4 and radius 0.05 um with a gamma spread of variance 0.05, as they fix them"}}},
    {"id": "darkened-deep-haze", "names": {"physics": "darkened hydrogen sulphide ice and haze (dark spot)", "plain": "darkened deep haze", "story": "darkened deep haze"},
     "recipe": {}, "by": "mass", "src": "irwin2022-hazy", "check": "verified",
     "note": "the deep haze inside an ice giant's dark spot, its particles darkened",
     "optical": {"refractive_index": {
         "lambda_nm": [400.0, 800.0],
         "n": [1.4, 1.4],
         "k": [1.0e-3, 1.0e-3],
         "src": "irwin2022-hazy", "retrieved_radius_um": 0.05, "size_variance": 0.05,
         "note": "Irwin et al. 2022 section 5: dark spots fitted by setting Aerosol-1's imaginary index to 0.001 at all wavelengths inside the spot (their prior, not a retrieval), which shows the spot at 467 and 547 nm and not at longer wavelengths"}}},
    # L4: the giants' main cloud as Braude et al. 2020 retrieved it, so the colour column scatters it as the
    # particles they fitted (Mie over their size spread), not as a stand-in white sheet.
    {"id": "main-cloud", "names": {"physics": "main tropospheric cloud (retrieved)", "plain": "main cloud", "story": "main cloud"},
     "recipe": {}, "by": "mass", "src": "braude2020", "check": "verified",
     "note": "the thick global cloud near 1.4 bar under Jupiter's ammonia ice; its make-up is uncertain (ammonia ice best fits its index; Irwin et al. 2026 suggest water ice mixed in)",
     "optical": {"refractive_index": {
         "lambda_nm": [450.0, 950.0],
         "n": [1.42, 1.42],
         "k": [1.0e-9, 1.0e-9],
         "src": "braude2020", "retrieved_radius_um": 1.0, "size_variance": 0.05,
         "note": "Braude et al. 2020 table 4, their chosen universal solution: cloud real index 1.42 (ammonia ice; 1.6 and above fit poorly, section 4.2) and effective radius 1 um, gamma size spread of variance 0.05; the imaginary index stays at their 1e-9 prior, a conservative cloud. n held flat across the visible"}}},
    {"id": "surface-rock", "names": {"physics": "generic silicate rock", "plain": "rock", "story": "rock"},
     "recipe": {}, "by": "mass", "density": val(3500.0, "kg m-3", "fudge-register", "authored"),
     "yield_strength": val(1.54e8, "Pa", "lineweaver2010", "unverified", note="calibrated so rock rounds at about 300 km")},
    {"id": "surface-ice", "names": {"physics": "water ice with some rock", "plain": "ice", "story": "ice"},
     "recipe": {"h2o": 1.0}, "by": "mass", "density": val(930.0, "kg m-3", "fudge-register", "authored", note="pure ice Ih is 917 kg/m3 (water's density_solid)"),
     "yield_strength": val(5.6e6, "Pa", "lineweaver2010", "unverified", note="calibrated so ice rounds at about 200 km"),
     "melting_point": val(273.15, "K", NIST, note="at low pressure")},
    {"id": "crust-rock", "names": {"physics": "continental crust rock", "plain": "crust rock", "story": "rock"},
     "recipe": {}, "by": "mass", "density": val(2700.0, "kg m-3", "turcotte2014", "unverified"),
     "thermal_conductivity": val(2.5, "W m-1 K-1", "turcotte2014", "unverified", note="typical of the continental crust's granites and gneisses near the surface (about 2 to 3); read by the life suite's deep-crust warming")},
    {"id": "mantle-rock", "names": {"physics": "upper mantle rock", "plain": "mantle rock", "story": "deep rock"},
     "recipe": {}, "by": "mass", "density": val(3300.0, "kg m-3", "turcotte2014", "unverified")},
    {"id": "sediment", "names": {"physics": "compacted sediment", "plain": "sediment", "story": "sediment"},
     "recipe": {}, "by": "mass", "density": val(2300.0, "kg m-3", "turcotte2014", "unverified")},
    {"id": "venus-air", "names": {"physics": "carbon dioxide atmosphere (Venus)", "plain": "thick carbon dioxide air", "story": "furnace air"},
     "recipe": {"co2": 0.965, "n2": 0.035}, "by": "volume", "src": "nssdca-venus", "check": "unverified",
     "thermal": {"heat_capacity": val(1100.0, "J kg-1 K-1", NIST, "unverified", note="carbon dioxide near 700 K")}},
    {"id": "mars-air", "names": {"physics": "thin carbon dioxide atmosphere (Mars)", "plain": "thin carbon dioxide air", "story": "thin air"},
     "recipe": {"co2": 0.9525, "n2": 0.0259, "ar": 0.0194, "o2": 0.0016, "co": 0.0006}, "by": "volume", "src": "nssdca-mars", "check": "unverified",
     "note": "carbon dioxide taken as 95.25% (the fact sheet's 95.1% plus the traces it leaves out) so the recipe sums to one",
     "thermal": {"heat_capacity": val(750.0, "J kg-1 K-1", NIST, "unverified", note="carbon dioxide near 210 K")}},
    {"id": "titan-air", "names": {"physics": "nitrogen-methane atmosphere (Titan)", "plain": "nitrogen and methane air", "story": "cold haze air"},
     "recipe": {"n2": 0.9435, "ch4": 0.0565}, "by": "volume", "src": "niemann2005", "check": "unverified",
     "thermal": {"heat_capacity": val(1040.0, "J kg-1 K-1", NIST, "unverified", note="nitrogen near 94 K")}},
    {"id": "quartz-sand", "names": {"physics": "quartz sand", "plain": "sand", "story": "sand"},
     "recipe": {}, "by": "mass", "density": val(2650.0, "kg m-3", "crc-handbook", "unverified", note="grain density, not bulk")},
    # Materials that carry load: strength for weight is tensile strength over density (FT1, limit 7).
    {"id": "steel-wire", "names": {"physics": "high-strength steel wire", "plain": "steel cable", "story": "steel"},
     "recipe": {}, "by": "mass", "density": val(7850.0, "kg m-3", "fudge-register", "unverified", note="textbook carbon steel; from memory, not read"),
     "tensile_strength": val(2.0e9, "Pa", "fudge-register", "unverified", note="drawn high-carbon wire is about 1.8 to 2.2 GPa; from memory, not read")},
    {"id": "aramid", "names": {"physics": "aramid fibre (Kevlar 49 yarn)", "plain": "aramid fibre", "story": "aramid"},
     "recipe": {}, "by": "mass", "density": val(1440.0, "kg m-3", "dupont-kevlar2017"),
     "tensile_strength": val(3.0e9, "Pa", "dupont-kevlar2017", note="yarn, straight test; a resin-impregnated strand reaches 3.6 GPa")},
    {"id": "pbo-fibre", "names": {"physics": "PBO fibre (Zylon HM)", "plain": "PBO fibre", "story": "Zylon"},
     "recipe": {}, "by": "mass", "density": val(1560.0, "kg m-3", "fiberline-zylon", note="specific gravity 1.56"),
     "tensile_strength": val(5.8e9, "Pa", "fiberline-zylon", note="42.0 g/d times specific gravity 1.56 is 5.8 GPa, as Toyobo quotes")},
    {"id": "carbon-nanotube", "names": {"physics": "multiwalled carbon nanotube (best measured shell)", "plain": "carbon nanotube", "story": "nanotube"},
     "recipe": {}, "by": "mass", "density": val(1340.0, "kg m-3", "fudge-register", "unverified", note="1.3 to 1.4 g/cm3 is usually quoted; not read from a paper"),
     "tensile_strength": val(6.3e10, "Pa", "yu2000", "unverified", note="the strongest of the measured outer shells; no cable this strong has been made")},
    {"id": "magma-dre", "names": {"physics": "magma, dense-rock equivalent", "plain": "magma", "story": "magma"},
     "recipe": {}, "by": "mass", "density": val(2500.0, "kg m-3", "mastin2009")},
]
# The six formation materials (sse-formation disc.rs and leftovers.rs).
for gid, name, t_k, t_src, rho, share in [
    ("formation-metal", "iron and nickel", 1400.0, "lodders2003", 7800.0, 0.0018),
    ("formation-rock", "silicates and oxides", 1400.0, "lodders2003", 3000.0, 0.0035),
    ("formation-carbon", "refractory carbon and organics", 500.0, "fudge-register", 2000.0, 0.0010),
    ("formation-water", "water ice", 135.0, "oberg2011", 1000.0, 0.0045),
    ("formation-co2", "carbon dioxide ice", 47.0, "oberg2011", 1500.0, 0.0008),
    ("formation-co", "carbon monoxide ice", 20.0, "oberg2011", 900.0, 0.0022),
]:
    MIXTURES.append({
        "id": gid, "names": {"physics": name, "plain": name, "story": name}, "recipe": {}, "by": "mass",
        "cosmochemical": {
            "condenses_below_k": val(t_k, "K", t_src, "verified" if t_src == "lodders2003" else ("authored" if t_src == "fudge-register" else "unverified")),
            "share_of_solar_gas": val(share, "1", "fudge-register", "authored", note="split of protosolar Z by carrier (Asplund 2009, Oberg 2011)"),
        },
        "density": val(rho, "kg m-3", "fudge-register", "authored"),
    })
# RW16a: what the formation rock and ice hold, for the small-body designer's "what it would take" (sse-small takes.rs).
# Recalled, not read: fudge SB-strength-sheet in docs/fudges.md.
_STRENGTH = {
    "formation-rock": {
        "tensile_strength": val(1.0e6, "Pa", "fudge-register", "unverified", note="rock at the scale of a small asteroid, about 1 MPa (Holsapple 2007, Icarus 187, 500); laboratory samples are ten times stronger, large bodies weaker; recalled, not read"),
        "compressive_strength": val(1.0e8, "Pa", "fudge-register", "unverified", note="chondritic and basaltic rock about 100 MPa; recalled, not read"),
        "yield_strength": val(4.0e7, "Pa", "slyuta1997", "authored", note="what rock holds against its own weight over geological time, the middle of 16 to 60 MPa read from the shapes of Pallas and Ceres; sets the round size (sse-small round_km, fudge SB-round-mix)"),
        "rubble_cohesion": val(25.0, "Pa", "fudge-register", "unverified", note="van der Waals cohesion among the fine grains of a rubble pile, tens of pascals (Sanchez and Scheeres 2014, Meteorit. Planet. Sci. 49, 788); recalled, not read"),
    },
    "formation-water": {
        "tensile_strength": val(1.0e5, "Pa", "fudge-register", "unverified", note="water ice at the scale of a small body, about a tenth of rock's (Holsapple 2007); recalled, not read"),
        "compressive_strength": val(1.0e7, "Pa", "fudge-register", "unverified", note="cold water ice about 10 MPa; recalled, not read"),
        "yield_strength": val(1.0e6, "Pa", "slyuta1997", "authored", note="what ice holds against its own weight over geological time at about 70 K, the middle of 0.38 to 1.4 MPa read from the shapes of Mimas and Hyperion; colder ice is stronger (Proteus 1.62 MPa at 30 to 40 K), not yet weighed; sets the round size (sse-small round_km, fudge SB-round-mix)"),
    },
}
for _id, _kv in _STRENGTH.items():
    next(x for x in MIXTURES if x["id"] == _id).update(_kv)


# ---------------------------------------------------------------- elements
ORIGINS = element_origins.load(ORIGINS_CSV)
AFFINITY = element_affinity.load()


# RK1 part 1: propellants (scripts/propellant_rows.py).
for _k, _v in propellant_rows.SOURCES.items():
    assert _k not in SOURCES, _k
    SOURCES[_k] = _v
_new, _add, _mix = propellant_rows.rows(val)
for _id, _formula, _physics, _plain, _groups in _new:
    assert all(x["id"] != _id for x in SUBSTANCES), _id
    SUBSTANCES.append(substance(_id, _formula, _physics, _plain, **_groups))
for _id, _groups in _add.items():
    _row = next(x for x in SUBSTANCES if x["id"] == _id)
    for _g, _kv in _groups.items():
        for _k, _v in _kv.items():
            assert _k not in _row.setdefault(_g, {}), (_id, _k)
            _row[_g][_k] = _v
MIXTURES += _mix

# RK1 part 2: nuclear reactions and U-235's fission split (scripts/nuclear_rows.py).
for _k, _v in nuclear_rows.SOURCES.items():
    assert _k not in SOURCES, _k
    SOURCES[_k] = _v
next(i for i in ISOTOPES if i["id"] == "u235")["fission_thermal"] = nuclear_rows.fission_u235(val)

# Protosolar isotope shares (scripts/isotope_shares.py, for MP8c): Lodders 2021
# Table 4; every stable isotope from H to Ne has a row (MP29).
ISOTOPE_SHARES_WAITING = isotope_shares.apply(ISOTOPES, val)
assert not ISOTOPE_SHARES_WAITING, ISOTOPE_SHARES_WAITING

# Solid propellants and RP-1's heating value (scripts/solid_rows.py, for RS's real engines).
for _k, _v in solid_rows.SOURCES.items():
    assert _k not in SOURCES, _k
    SOURCES[_k] = _v
_solids, _rp1 = solid_rows.rows(val)
for _m in _solids:
    assert all(x["id"] != _m["id"] for x in MIXTURES), _m["id"]
    MIXTURES.append(_m)
next(x for x in MIXTURES if x["id"] == "rp-1").update(_rp1)

# YD17a: reactant mixes, the one table of what burns, splits, fuses, decays, annihilates or is
# only thrown (scripts/mix_rows.py; parts yard design section 19). They replace the four fuel-
# mixtures and the old reactions table.
for _k, _v in mix_rows.SOURCES.items():
    assert _k not in SOURCES, _k
    SOURCES[_k] = _v
for _id, _formula, _physics, _plain, _groups in mix_rows.substances(val):
    assert all(x["id"] != _id for x in SUBSTANCES), _id
    SUBSTANCES.append(substance(_id, _formula, _physics, _plain, **_groups))
for _id, _el, _a, _hl, _mass, _daughter in mix_rows.ISOTOPES:
    assert all(i["id"] != _id for i in ISOTOPES), _id
    ISOTOPES.append(iso(_id, _el, _a, _hl, **({"daughter": _daughter} if _daughter else {}), mass=val(_mass, "u", "ame2020")))
for _id, _mass in mix_rows.MASSES.items():
    _row = next(i for i in ISOTOPES if i["id"] == _id)
    assert "mass" not in _row, _id
    _row["mass"] = val(_mass, "u", "ame2020")
next(i for i in ISOTOPES if i["id"] == "pu239")["fission_thermal"] = {
    "total": val(207.06, "MeV", "sher-beck1981-pu239", note="all of it, neutrinos included"),
    "split": {"neutrinos": val(7.14, "MeV", "sher-beck1981-pu239", note="leave the reactor unseen")},
}
# Kerosene is a refinery cut, not one molecule: the surrogate's formula lets a mix balance it and
# work its heat of formation from its net heating value.
next(x for x in MIXTURES if x["id"] == "rp-1")["formula"] = {"c": 11.8, "h": 23.0}
_G0 = next(c for c in CONSTANTS if c[0] == "g0")[2]["v"]
def _const(k):
    return next(c for c in CONSTANTS if c[0] == k)[2]["v"]


MIXES = mix_rows.mixes(val, lambda m: next(x for x in MIXTURES if x["id"] == m)["isp_theoretical"]["v"], _G0,
                       lambda i: next(x for x in ISOTOPES if x["id"] == i)["mass"]["v"], _const("c"), _const("e"), _const("m_u"))

# RK10: the Bands table (scripts/band_rows.py).
for _k, _v in band_rows.SOURCES.items():
    assert _k not in SOURCES, _k
    SOURCES[_k] = _v

# RK1 part 3: hot-structure, fuel and shield materials (scripts/material_rows.py).
for _k, _v in material_rows.SOURCES.items():
    assert _k not in SOURCES, _k
    SOURCES[_k] = _v
for _m in material_rows.rows(val, {c[0]: c[2]["v"] for c in CONSTANTS}):
    assert all(x["id"] != _m["id"] for x in MIXTURES), _m["id"]
    MIXTURES.append(_m)

# MP27: heat, melt and boil values for hull skins (scripts/thermal_rows.py, for
# RK12's burn-through), molar NIST-JANAF values turned per kilogram with the
# elements table's atomic weights.
for _k, _v in thermal_rows.SOURCES.items():
    assert _k not in SOURCES, _k
    SOURCES[_k] = _v
with open(ELEMENTS_CSV, newline="") as _f:
    _weights = {r["id"]: float(r["atomic_weight"]) for r in csv.DictReader(_f) if r["atomic_weight"]}
for _m in thermal_rows.apply(MIXTURES, _weights, val):
    assert all(x["id"] != _m["id"] for x in MIXTURES), _m["id"]
    MIXTURES.append(_m)

# MP30: electrical conductivity for the magnetic field ledger (scripts/conductivity_rows.py).
for _k, _v in conductivity_rows.SOURCES.items():
    assert _k not in SOURCES, _k
    SOURCES[_k] = _v
for _m in conductivity_rows.apply(MIXTURES, val, {c[0]: c[2]["v"] for c in CONSTANTS}["T0C"]):
    assert all(x["id"] != _m["id"] for x in MIXTURES), _m["id"]
    MIXTURES.append(_m)

# MP32: sea liquids for the climate thread (scripts/liquid_rows.py): liquid optics and
# saturated-liquid density, viscosity and surface tension.
for _k, _v in liquid_rows.SOURCES.items():
    assert _k not in SOURCES, _k
    SOURCES[_k] = _v
liquid_rows.apply(SUBSTANCES, math.pi, val)
# YD17a: the heats of formation the reactant mixes need (after every substance is in).
for _id, _state, _j, _src in mix_rows.DHF:
    _row = next(x for x in SUBSTANCES if x["id"] == _id)
    _st = _row.setdefault("chemical", {}).setdefault("states", {}).setdefault(_state, {})
    assert "dhf" not in _st, (_id, _state)
    _st["dhf"] = val(_j, "J mol-1", _src, "unverified", at_k=REF_T)

# MP33: optical constants of condensates for bands, hazes and ground stains (scripts/optical_rows.py).
for _k, _v in optical_rows.SOURCES.items():
    assert _k not in SOURCES, _k
    SOURCES[_k] = _v
for _m in optical_rows.apply(MIXTURES):
    MIXTURES.append(_m)
# MP36: alpha sulphur's reflectance and Venus cloud acid (scripts/optical_rows.py, sulphur_rows).
for _m in optical_rows.sulphur_rows(MIXTURES):
    MIXTURES.append(_m)
optical_rows.apply_ices(SUBSTANCES, val)
# HF4b.0: the rock rows the melt and lid blocks read (scripts/melt_rows.py).
for _k, _v in melt_rows.SOURCES.items():
    assert _k not in SOURCES, _k
    SOURCES[_k] = _v
melt_rows.apply(MIXTURES, val)
# TC1: what colours a giant's air beyond its gases and clouds (scripts/colourant_rows.py).
for _k, _v in colourant_rows.SOURCES.items():
    assert _k not in SOURCES, _k
    SOURCES[_k] = _v
colourant_rows.apply(MIXTURES, val, SUBSTANCES)
# L5: Io's plume colours, SO2 frost and red short-chain sulphur (scripts/io_rows.py).
for _k, _v in io_rows.SOURCES.items():
    assert _k not in SOURCES, _k
    SOURCES[_k] = _v
for _m in io_rows.apply(MIXTURES, colourant_rows.S8_NM, colourant_rows.S8_N):
    MIXTURES.append(_m)
# Sea mixtures: solutions the substance door reads for a mixed sea's freezing point (scripts/solution_rows.py).
for _k, _v in solution_rows.SOURCES.items():
    assert _k not in SOURCES, _k
    SOURCES[_k] = _v
solution_rows.apply(MIXTURES, val)
# TX3: the grains of a system's drifting dust (scripts/dust_rows.py).
for _k, _v in dust_rows.SOURCES.items():
    assert _k not in SOURCES, _k
    SOURCES[_k] = _v
dust_rows.apply(MIXTURES, val)
# TX0: shrinking worlds and thin air from the ground (scripts/shrink_rows.py).
for _k, _v in shrink_rows.SOURCES.items():
    assert _k not in SOURCES, _k
    SOURCES[_k] = _v
shrink_rows.apply(MIXTURES, SUBSTANCES, val)
# Lifetimes of gases in sunlight, for the ice ground and the comets (scripts/photo_rows.py).
for _k, _v in photo_rows.SOURCES.items():
    assert _k not in SOURCES, _k
    SOURCES[_k] = _v
photo_rows.apply(SUBSTANCES, val)
# VC1: gases' heat capacities for the dry adiabat, and sulphuric acid as a cloud (scripts/gas_heat_rows.py).
for _k, _v in gas_heat_rows.SOURCES.items():
    assert _k not in SOURCES, _k
    SOURCES[_k] = _v
gas_heat_rows.apply(SUBSTANCES, val)
# AG1: heat taken by gas molecules in pairs (scripts/pair_rows.py).
for _k, _v in pair_rows.SOURCES.items():
    assert _k not in SOURCES, _k
    SOURCES[_k] = _v
pair_rows.apply(SUBSTANCES)
# AG1: heat taken by gases in lines of their own (scripts/line_rows.py).
for _k, _v in line_rows.SOURCES.items():
    assert _k not in SOURCES, _k
    SOURCES[_k] = _v
line_rows.apply(SUBSTANCES)
# HA1: what high air takes in of its star's light, and ozone (scripts/starlight_rows.py).
for _k, _v in starlight_rows.SOURCES.items():
    assert _k not in SOURCES, _k
    SOURCES[_k] = _v
starlight_rows.apply(SUBSTANCES)
# AG1: how much of a gas dissolves in water (scripts/gas_in_water_rows.py).
for _k, _v in gas_in_water_rows.SOURCES.items():
    assert _k not in SOURCES, _k
    SOURCES[_k] = _v
gas_in_water_rows.apply(SUBSTANCES)

# DS1: a tank's liquid as it is kept, for what it does spilled in a vacuum (scripts/kept_liquid_rows.py).
for _k, _v in kept_liquid_rows.SOURCES.items():
    SOURCES[_k] = _v
kept_liquid_rows.apply(SUBSTANCES, val)
# Lines ions give off: nebular forbidden lines and comet ion tails (scripts/emission_rows.py).
for _k, _v in emission_rows.SOURCES.items():
    assert _k not in SOURCES, _k
    SOURCES[_k] = _v
emission_rows.apply(SUBSTANCES)
# MP37: water ice ground, fine and coarse grains (scripts/optical_rows.py, ice_rows).
for _m in optical_rows.ice_rows(MIXTURES):
    MIXTURES.append(_m)
# PQ6b: fresh basalt rock, the bare ground of a basaltic world under air (scripts/optical_rows.py, rock_rows).
for _m in optical_rows.rock_rows(MIXTURES):
    MIXTURES.append(_m)
# Downslope creep as topographic diffusion, one rate per process (sse.surface.creep_diffusivity): crater fading
# and slope wear read the same three. Rates are SI (m2 s-1); the notes give them per Myr as the papers do.
_MYR_S = 1e6 * 365.25 * 86400.0
for _id, _key, _v, _unit, _src, _check, _note in [
    ("lunar-soil-mature-mare", "creep_diffusivity", 5.5 / _MYR_S, "m2 s-1", "fassett2014", "verified",
     "5.5 m2 per Myr: lunar crater degradation read as diffusion, impact gardening on airless ground"),
    ("sediment", "creep_diffusivity", 5.0e4 / _MYR_S, "m2 s-1", "fudge-register", "authored",
     "5e4 m2 per Myr (0.05 m2 a year) while wet: set so a 10 km crater on a wet world loses most of its relief in about 100 Myr; hillslope soil creep alone is about 0.003 m2 a year (Roering et al. 1999)"),
    ("sediment", "air_creep_diffusivity", 100.0 / (_MYR_S * 1e5), "m2 s-1 Pa-1", "fudge-register", "authored",
     "100 m2 per Myr per bar of air: wind-driven creep and infill"),
]:
    _row = next(x for x in MIXTURES if x["id"] == _id)
    assert _key not in _row.setdefault("hillslope", {}), (_id, _key)
    _row["hillslope"][_key] = val(_v, _unit, _src, _check, note=_note)
# How each ground treats a wheel (GV2, blocks sse.drive.*): loose ground sinks and shears, rock and ice only grip or do
# not. The same two loose grounds as the creep above: what bombardment grinds where there is no air, what air and water
# lay down where there is.
_LOOSE = "a firm tyre's own loss, about 2% of the weight on it"
for _id, _src, _check, _note, _w in [
    ("lunar-soil-mature-mare", "carrier1991", "unverified",
     "the values recommended for driving on the Moon, table 9.14; read at second hand (arXiv:2610.30080), which warns of unit slips in the table's footnotes",
     (1400.0, 8.2e5, 1.0, 170.0, 0.700, 0.0178, 0.02)),
    ("sediment", "wong2008", "unverified", "dry sand, table 2.3",
     (990.0, 1.52843e6, 1.1, 1040.0, 0.532, 0.025, 0.02)),
    ("surface-rock", "wong2008", "unverified", "a tyre on dry stone: between dry concrete (0.8 to 0.9) and gravel (0.6), table 1.3",
     (0.0, 1.0e9, 1.0, 0.0, 0.7, 1.0e-5, 0.015)),
    ("surface-ice", "wong2008", "unverified", "a tyre on ice near its melting point, table 1.3; far colder ice grips better, and nothing here says how much",
     (0.0, 1.0e9, 1.0, 0.0, 0.1, 1.0e-5, 0.015)),
]:
    _row = next(x for x in MIXTURES if x["id"] == _id)
    _hard = _w[1] >= 1e9
    _row["wheels"] = {k: val(v, u, "fudge-register" if own else _src, "authored" if own else _check, note=n) for k, v, u, own, n in [
        ("sink_cohesive", _w[0], "N m-1", _hard, "it does not give" if _hard else "Bekker's k_c, at a metre deep: " + _note),
        ("sink_frictional", _w[1], "Pa", _hard, "so stiff that no wheel dents it" if _hard else "Bekker's k_phi, at a metre deep: " + _note),
        ("sink_exponent", _w[2], "1", _hard, "of no account where nothing sinks" if _hard else "Bekker's n: " + _note),
        ("ground_cohesion", _w[3], "Pa", _hard, "a tread does not stick to it" if _hard else _note),
        ("ground_friction", _w[4], "1", False, _note if _hard else "tangent of the angle of friction: " + _note),
        ("shear_slide", _w[5], "m", _hard, "it grips at once" if _hard else "Janosi and Hanamoto's K: " + _note),
        ("tyre_loss", _w[6], "1", not _hard, "a tyre rolling on a hard road, chapter 1" if _hard else _LOOSE),
    ]}


def elements():
    rows = []
    with open(ELEMENTS_CSV, newline="") as f:
        for r in csv.DictReader(f):
            row = {"id": r["id"], "symbol": r["symbol"], "name": r["name"], "z": int(r["z"])}
            if r["atomic_weight"]:
                w = {"v": float(r["atomic_weight"]), "unit": "1", "src": "iupac2021"}
                if r["weight_note"]:
                    w["note"] = r["weight_note"]
                row["atomic_weight"] = w
            else:
                row["no_standard_weight"] = True
            if r["n_protosolar_si1e6"]:
                ab = {"v": float(r["n_protosolar_si1e6"]), "unit": "atoms per 1e6 Si", "src": "lodders2021"}
                if r["n_sigma"] not in ("", "n/a"):
                    ab["sigma"] = float(r["n_sigma"])
                if r["check"]:
                    ab["check"] = "unverified"
                    ab["note"] = r["check"]
                row["abundance_protosolar"] = ab
            o = ORIGINS[row["id"]]
            row["origin"] = element_origins.origin_value(row["id"], o)
            row["origin_story"] = element_origins.story(row["id"], row["name"], o)
            element_affinity.apply(row, AFFINITY, val)
            rows.append(row)
    return rows


def build():
    consts = []
    for c in CONSTANTS:
        group = "convention" if c[0] in CONVENTION_IDS else ("factor" if c[0] in FACTOR_IDS else "nature")
        row = {"id": c[0], "name": c[1], "group": group, "value": c[2]}
        if len(c) > 3:
            # A mass worked out from a measured GM is checked against it, never recomputed after an
            # edit: doubling G is a what-if with the same masses and stronger gravity.
            row["checked_by" if c[0] in ("M_sun", "M_earth", "M_jup") else "derived_from"] = c[3]
        consts.append(row)
    consts += cosmos()
    sources = []
    for sid, (text, doi, url, status) in sorted(SOURCES.items()):
        s = {"id": sid, "text": text, "status": status}
        if doi:
            s["doi"] = doi
        if url:
            s["url"] = url
        sources.append(s)
    return {
        "format": "sse.pack/2",
        "id": "sse.base-reference",
        "version": "0.1.0",
        "kind": ["base-physics"],
        "kernel_range": "^0.1",
        "licence": "Apache-2.0",
        "provides": {
            "reference": {
                "about": "The master data sheet (track MP, design handover/design/SSE4-matter-pack-design.md): constants of nature, conventions, reference objects, elements, isotopes, substances and mixtures, each value with its source. Built by scripts/build-base-reference.py; MP2 first wave. A value without \"check\" is verified against its source; \"unverified\" means the source is named but the number was not read from it; \"authored\" is a documented stand-in (docs/fudges.md).",
                "constants": consts,
                "groups": GROUPS,
                "units": units(),
                "origin_legend": [{"id": k, "physics": v[0], "plain": v[1], "story": v[2]} for k, v in element_origins.SOURCE_NAMES.items()],
                "elements": photo_rows.apply_elements(elements(), val),
                "isotopes": ISOTOPES,
                "substances": add_widening_figures(SUBSTANCES),
                "mixtures": MIXTURES,
                "mixes": MIXES,
                "bands": band_rows.rows(val),
                "sources": sources,
            }
        },
    }


def validate(pack):
    ref = pack["provides"]["reference"]
    src_ids = {s["id"] for s in ref["sources"]}
    el_ids = {e["id"] for e in ref["elements"]}
    sub_ids = {s["id"] for s in ref["substances"]}
    errors = []

    def walk(o, where):
        if isinstance(o, dict):
            if "src" in o and isinstance(o["src"], str) and o["src"] not in src_ids:
                errors.append(f"{where}: unknown source {o['src']}")
            for extra in o.get("also", []) if isinstance(o.get("also"), list) else []:
                if extra not in src_ids:
                    errors.append(f"{where}: unknown source {extra}")
            for k, v in o.items():
                walk(v, f"{where}.{k}")
        elif isinstance(o, list):
            for i, v in enumerate(o):
                walk(v, f"{where}[{i}]")

    walk(ref, "reference")
    for e in ref["elements"]:
        ox = e.get("condensation", {}).get("oxide")
        if ox and ox not in sub_ids:
            errors.append(f"element {e['id']}: unknown oxide {ox}")
    for s in ref["substances"]:
        iso_mass = {i["id"] for i in ref["isotopes"] if "mass" in i}
        for el in s["formula"]:
            if el not in el_ids and el not in iso_mass:
                errors.append(f"substance {s['id']}: unknown element or isotope {el}")
    for m in ref["mixtures"]:
        for sid in m["recipe"]:
            if sid not in sub_ids:
                errors.append(f"mixture {m['id']}: unknown substance {sid}")
    for i in ref["isotopes"]:
        if i["element"] not in el_ids:
            errors.append(f"isotope {i['id']}: unknown element {i['element']}")
    for table in ("constants", "units", "elements", "isotopes", "substances", "mixtures", "mixes", "bands", "sources"):
        ids = [r["id"] for r in ref[table]]
        if len(ids) != len(set(ids)):
            errors.append(f"{table}: duplicate ids")
    for e in ref["elements"]:
        t = sum(e["origin"]["shares"].values())
        if abs(t - 1.0) > 1e-9:
            errors.append(f"element {e['id']}: origin shares sum to {t}")
        for k in e["origin"]["shares"]:
            if k not in element_origins.SOURCE_NAMES:
                errors.append(f"element {e['id']}: unknown origin {k}")
    errors += validate_phases(ref)
    if len(ref["elements"]) != 118:
        errors.append("elements: expected 118 rows")
    return errors


def validate_phases(ref):
    """MP17's load checks, run here too so a bad table never reaches the pack."""
    errors = []
    for sub in ref["substances"]:
        ph = sub.get("phases", {})
        if "forms" not in ph:
            continue
        sid = sub["id"]
        form_ids = [f["id"] for f in ph["forms"]]
        if len(form_ids) != len(set(form_ids)):
            errors.append(f"{sid}: duplicate phase ids")
        stable = {f["id"] for f in ph["forms"] if f["stability"] == "stable"}
        linked = {x["id"] for x in ref["sources"] if x.get("doi") or x.get("url")}
        grades = ("measured", "computed", "extrapolated", "convention")
        for f in ph["forms"]:
            if f["evidence"]["grade"] not in grades:
                errors.append(f"{sid}: {f['id']} has grade {f['evidence']['grade']}")
            if f["evidence"]["grade"] == "computed" and f["evidence"]["src"] not in linked:
                errors.append(f"{sid}: {f['id']} is computed but its source has no doi or url")
        for b in ph["boundaries"]:
            if b["evidence"]["grade"] not in grades:
                errors.append(f"{sid}: boundary {b['between']} has grade {b['evidence']['grade']}")
            if b["evidence"]["grade"] == "computed" and b["src"] not in linked:
                errors.append(f"{sid}: boundary {b['between']} is computed but its source has no doi or url")
        pairs = set()
        for b in ph["boundaries"]:
            for x in b["between"]:
                if x not in stable:
                    errors.append(f"{sid}: boundary names {x}, not a stable phase")
            pairs.add(tuple(sorted(b["between"])))
        for m in ph["meets"]:
            for x in m["phases"]:
                if x not in stable:
                    errors.append(f"{sid}: triple point names {x}")
            for a, b in ((0, 1), (0, 2), (1, 2)):
                pr = tuple(sorted((m["phases"][a], m["phases"][b])))
                if pr not in pairs:
                    errors.append(f"{sid}: triple point {m['phases']} has no boundary {pr}")
        fam = [m for m in ph["meets"] if set(m["phases"]) == {f"{sid}.ice_ih", f"{sid}.liquid", f"{sid}.vapour"}]
        if fam and (fam[0]["t_k"] != ph["triple_point_k"]["v"] or fam[0]["p_pa"] != ph["triple_point_pa"]["v"]):
            errors.append(f"{sid}: the solid-liquid-vapour triple point disagrees with phases.triple_point")
        t = ph["table"]
        n_p, n_t = t["log10_p_pa"]["n"], t["log10_t_k"]["n"]
        grid = water_phases.decode(t)
        if len(grid) != n_p or any(len(r) != n_t for r in grid):
            errors.append(f"{sid}: table does not decode to {n_p} x {n_t}")
            continue
        ids = t["phases"]
        used = set()
        for i in range(n_p):
            row = grid[i]
            for j, a in enumerate(row):
                used.add(a)
                for b in ([row[j + 1]] if j + 1 < n_t else []) + ([grid[i + 1][j]] if i + 1 < n_p else []):
                    if a != b and tuple(sorted((a, b))) not in pairs and not any(
                            tuple(sorted((a, c))) in pairs and tuple(sorted((c, b))) in pairs for c in stable):
                        # a phase thinner than one cell may sit between two that do not touch
                        errors.append(f"{sid}: table puts {a} next to {b} with no boundary between them (cell {i},{j})")
        for x in ids:
            if x not in stable:
                errors.append(f"{sid}: table phase {x} is not a stable form")
        for x in stable - used:
            errors.append(f"{sid}: stable phase {x} never appears in the table")
    return sorted(set(errors))[:40]


def main():
    pack = build()
    errors = validate(pack)
    if errors:
        print("\n".join(errors))
        sys.exit(1)
    text = json.dumps(pack, indent=1, ensure_ascii=False, allow_nan=False) + "\n"
    if "--check" in sys.argv:
        if not OUT.exists() or OUT.read_text() != text:
            print(f"{OUT.relative_to(ROOT)} is stale: run scripts/build-base-reference.py")
            sys.exit(1)
        print("base-reference pack is current")
        return
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(text)
    ref = pack["provides"]["reference"]
    print(f"wrote {OUT.relative_to(ROOT)}: " + ", ".join(f"{len(ref[t])} {t}" for t in ("constants", "elements", "isotopes", "substances", "mixtures", "sources")))


if __name__ == "__main__":
    main()
