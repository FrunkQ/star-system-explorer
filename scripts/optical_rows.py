"""Optical constants of condensates for the renderer's bands, clouds, hazes and
ground stains (package MP33, asked by the giant-bands and plumes threads).

Shape: optical.refractive_index = {kind table, lambda_nm, n, k, src}; the
absorption coefficient follows as alpha = 4 pi k / lambda.

  titan-tholin   organic haze made by a DC discharge through 90 % N2 and
                 10 % CH4 at 0.2 mbar, room temperature (Khare et al. 1984,
                 Table I, 0.26 to 2.42 micron)

  jsc-mars-1, mms-2, mgs-1  Mars dust simulants (palagonitic JSC Mars-1,
                 Enhanced Mojave Mars Simulant, Mars Global Simulant): k from
                 200 to 2000 nm retrieved from reflectance with n fixed at 1.5
                 (Martikainen et al. 2023, Table 3, shape GRS1); package MP34

  troilite       FeS at 300 K on two crystal axes (Kranhold et al. 2026)
  hematite       Fe2O3, 250 to 1000 nm (Sokolik and Toon 1999)
  basalt, limonite  260 to 2000 nm (Egan and Hilgeman 1979)
  magnetite      Fe3O4, 310 to 1230 nm (Schlegel et al. 1979)
  lunar-soil-*   reflectance factor (i 30, e 0) of Apollo soils: mature highland
                 62231 (Pieters 1999), mature, submature and immature mare
                 10084, 71501, 12030, and mature low-titanium mare 15041 (LSCC,
                 Taylor et al. 2001; 15041 read from RELAB's 15041Kdata.txt on
                 9 Dec 2026, the <45 micron column)

The Table I values were read on 24 Nov 2026 from the text layer of the
HITRAN aerosol archive's copy of the paper, which drops the minus sign of
each exponent: k is printed as a mantissa and an exponent b with k = a x 10^-b
(the paper's own text gives k near 4e-4 at 1.5 micron and a few hundredths in
the visible, which fixes the sign). Unverified until checked against the
page image (page 133).
"""

SOURCES = {
    "khare1984": ("Khare, B. N., Sagan, C., Arakawa, E. T., Suits, F., Callcott, T. A. and Williams, M. W. 1984, Icarus 60, 127: optical constants of organic tholins produced in a simulated Titanian atmosphere, from soft X-ray to microwave frequencies; Table I, n and k = a 10^b (n to +/-0.05, k to +/-30 %)", "10.1016/0019-1035(84)90142-8", "https://hitran.org/data/Aerosols/Aerosols%20data%20from%20previous%20HITRAN/Aerosols-2016/papers/khare_tholins_1984.pdf", "unverified"),
}

SOURCES["martikainen2023"] = ("Martikainen, J., Munoz, O., Jardiel, T., Gomez Martin, J. C., Peiteado, M., Willame, Y., Penttila, A., Muinonen, K., Wurm, G. and Becker, T. 2023, ApJS 268, 47: optical constants of Martian dust analogs at UV-visible-near-infrared wavelengths; Table 3, k for shape GRS1 with n = 1.5 (k is insensitive to n between 1.4 and 1.6, Table 4)", "10.3847/1538-4365/acf0be", "https://scattering.iaa.es/sites/default/files/media/downloads/2023_Martikainen.pdf", "unverified")
SOURCES["dabrowska2015"] = ("Dabrowska, D. D., Munoz, O., Moreno, F., Ramos, J. L., Martinez-Frias, J. and Wurm, G. 2015, Icarus 250, 83: scattering matrices of martian dust analogs at 488 nm and 647 nm; Table 1 lists the Martian dust index of Wolff et al. 2009 (1.495 + 0.012 to 0.008i at 488 nm, 1.5 + 0.002 to 0.001i at 647 nm)", "10.1016/j.icarus.2014.11.024", "https://old-scattering.iaa.csic.es/site_media/download/DabrowskaetalIcarus2015.pdf", "unverified")

SOURCES["kranhold2026"] = ("Kranhold et al. 2026, Astronomy and Astrophysics: optical constants of pyrrhotites and troilite, UV to far infrared (title not printed where read); troilite FeS at 300 K, E parallel to x and to z, from the Jena Database of Optical Constants for Cosmic Dust files troilite_FeS_300K_ex.txt and _ez.txt (wl_um, n, k)", "10.1051/0004-6361/202659441", "https://www2.astro.uni-jena.de/Laboratory/OCDB/sulfides_2026.html", "unverified")

# Troilite FeS at 300 K (Kranhold et al. 2026, Jena OCDB files): micron, n_ex, k_ex, n_ez, k_ez, as printed.
TROILITE = [
    (0.25, 1.92, 1.41, 1.87, 1.50), (0.30, 2.04, 1.36, 1.98, 1.45), (0.35, 2.08, 1.37, 2.00, 1.49),
    (0.40, 2.09, 1.45, 2.02, 1.62), (0.45, 2.10, 1.56, 2.07, 1.79), (0.50, 2.13, 1.70, 2.17, 1.97),
    (0.55, 2.19, 1.85, 2.31, 2.13), (0.60, 2.27, 2.00, 2.47, 2.28), (0.65, 2.37, 2.13, 2.64, 2.39),
    (0.70, 2.47, 2.26, 2.82, 2.47), (0.774, 2.64, 2.43, 3.08, 2.54),
]

SOURCES["sokolik-toon1999"] = ("Sokolik, I. N. and Toon, O. B. 1999, Journal of Geophysical Research 104(D8), 9423-9444: incorporation of mineralogical composition into models of the radiative properties of mineral aerosol from UV to IR wavelengths; hematite n and k as compiled there, read from the University of Waterloo Natural Phenomena Simulation Group's files riHm.txt and ecHm.txt (interpolated to 1 nm, 212 to 1001 nm) on 24 Nov 2026; crystal orientation not stated", None, "https://www.npsg.uwaterloo.ca/data/sand.php", "unverified")

# Hematite Fe2O3 (Sokolik and Toon 1999 via NPSG files): nm, n, k, as printed.
HEMATITE = [
    (250, 1.853, 1.311), (300, 2.234, 1.213), (350, 2.354, 1.078), (400, 2.686, 1.245), (450, 3.063, 0.9663),
    (500, 3.147, 0.6541), (550, 3.203, 0.4903), (600, 3.12, 0.1565), (650, 2.962, 0.07494), (700, 2.868, 0.04628),
    (800, 2.756, 0.03242), (900, 2.716, 0.03529), (1000, 2.69, 0.02602),
]

SOURCES["egan-hilgeman1979"] = ("Egan, W. G. and Hilgeman, T. W. 1979, Optical Properties of Inhomogeneous Materials: Applications to Geology, Astronomy, Chemistry, and Engineering, Academic Press; basalt and limonite n and k as read from the University of Waterloo Natural Phenomena Simulation Group's files riBas/ecBas and riLim/ecLim (185 to 2500 and 185 to 2600 nm) on 24 Nov 2026; no sample description on the page", None, "https://www.npsg.uwaterloo.ca/data/sand.php", "unverified")
SOURCES["schlegel1979"] = ("Schlegel, A., Alvarado, S. F. and Wachter, P. 1979, Journal of Physics C: Solid State Physics 12, 1157-1164: optical properties of magnetite (Fe3O4); n and k as read from the University of Waterloo Natural Phenomena Simulation Group's files riMag.txt and ecMag.txt (interpolated to 1 nm, 310 to 1230 nm) on 24 Nov 2026", None, "https://www.npsg.uwaterloo.ca/data/sand.php", "unverified")

# Egan and Hilgeman 1979 via NPSG files, rows as printed (the files' own wavelengths): nm, n, k.
BASALT = [
    (260, 1.644, 0.002692), (300, 1.644, 0.002692), (355, 1.634, 0.002399), (400, 1.621, 0.002239), (466, 1.611, 0.001995),
    (500, 1.613, 0.00195), (566, 1.599, 0.001698), (600, 1.609, 0.001738), (666, 1.597, 0.001698), (700, 1.597, 0.001738),
    (817, 1.595, 0.00195), (907, 1.595, 0.002455), (1000, 1.593, 0.00302), (1500, 1.59, 0.002455), (2000, 1.589, 0.003311),
]
LIMONITE = [
    (260, 2.15, 0.007079), (300, 2.282, 0.00955), (355, 2.33, 0.0123), (400, 2.528, 0.02239), (466, 2.544, 0.02399),
    (500, 2.513, 0.01698), (566, 2.4, 0.004786), (600, 2.35, 0.004169), (666, 2.228, 0.003388), (700, 2.2, 0.00309),
    (817, 2.146, 0.003162), (907, 2.122, 0.003802), (1000, 2.108, 0.003802), (1500, 2.045, 0.00263), (2000, 2.03, 0.002455),
]
# Schlegel et al. 1979 via NPSG files: nm, n, k.
MAGNETITE = [
    (310, 2.103, 0.6236), (350, 2.179, 0.7265), (400, 2.233, 0.874), (450, 2.186, 1.015), (500, 2.169, 1.051),
    (550, 2.164, 1.1), (600, 2.152, 1.153), (650, 2.164, 1.191), (700, 2.125, 1.243), (800, 2.05, 1.27),
    (900, 1.938, 1.212), (1000, 1.939, 1.109), (1230, 2.082, 0.9478),
]
MINERALS = [
    ("basalt", BASALT, "egan-hilgeman1979", ("basalt", "basalt", "dark volcanic rock"),
     "the commonest volcanic rock on the rocky planets; grey-black and only faintly coloured",
     "rock sample as measured by Egan and Hilgeman; no sample or locality named where read"),
    ("limonite", LIMONITE, "egan-hilgeman1979", ("limonite (hydrous ferric oxides, mostly goethite)", "yellow-brown rust", "ochre"),
     "the yellow-brown rust of weathered iron-bearing rock; absorbs violet and blue",
     "limonite is the general term for hydrous ferric oxides, mostly goethite (the NPSG page, after Roberts et al. 1990)"),
    ("magnetite", MAGNETITE, "schlegel1979", ("magnetite (Fe3O4)", "black iron oxide", "lodestone"),
     "the black, magnetic iron oxide of black sands and lodestones; absorbs strongly at every colour",
     "single-crystal values; the files read run from 310 to 1230 nm"),
]

SOURCES["pieters1999-62231"] = ("Pieters, C. M. (about 1999; venue not printed on the copy read): the Moon as a spectral calibration standard enabled by lunar samples, the Clementine example; Table 2, reflectance of mature Apollo 16 soil 62231 at the Clementine UVVIS wavelengths, i = 30, e = 0, as used in the USGS Clementine mosaics. Read from the PDS Geosciences copy on 25 Nov 2026", None, "https://pds-geosciences.wustl.edu/Lunar/mk88-l-120cvf-3-rdr-120color-v1/mkls_0001/document/pieter99.pdf", "unverified")
SOURCES["taylor2001-lscc"] = ("Taylor, L. A., Pieters, C. M., Morris, R. V., Keller, L. P. and McKay, D. S. 2001, Journal of Geophysical Research 106(E11), 27985: lunar mare soils, space weathering and the major effects of surface-correlated nanophase Fe. Lunar Soil Characterization Consortium reflectance-factor spectra (i = 30, e = 0, 300 to 2600 nm), bulk <45 micron column, read from RELAB's files nnnnnKdata.txt on 25 Nov 2026", None, "https://sites.brown.edu/relab/lscc/", "unverified")
SOURCES["wu2024-ce5"] = ("Wu, Y. Z., Chai, Y. M., Lu, Y., Chen, X. J., Wang, W. W. and Jin, Q. 2024, Astronomy and Astrophysics 682, A112: visible and near-infrared spectral results of Chang'E-5 surficial and subsurface soils; Table 1 lists the Is/FeO maturity of the LSCC Apollo soils (<45 micron, from Taylor et al. 2001) and the classes immature < 30, submature 30 to 60, mature > 60 (Morris 1976, 1978)", "10.1051/0004-6361/202347577", None, "unverified")

# Lunar soils, reflectance factor at i = 30, e = 0: (id, physics name, plain, sample, maturity, Is/FeO or None, src, rows nm -> r).
LUNAR_SOILS = [
    ("lunar-soil-mature-highland", "mature lunar highland soil (Apollo 16, 62231)", "Moon dust (highlands)", "62231", "mature", None, "pieters1999-62231",
     [(414.9, 0.1077), (753.3, 0.1776), (898.8, 0.1893), (951.5, 0.1941), (1000.4, 0.2004)]),
    ("lunar-soil-mature-mare", "mature lunar mare soil (Apollo 11, 10084)", "Moon dust (maria)", "10084", "mature", 88.0, "taylor2001-lscc",
     [(400, 0.043507), (450, 0.048341), (500, 0.052659), (550, 0.057191), (600, 0.061273), (650, 0.065615), (700, 0.069243), (750, 0.072632), (900, 0.079021), (1000, 0.081303)]),
    ("lunar-soil-mature-mare-low-ti", "mature low-titanium lunar mare soil (Apollo 15, 15041)", "Moon dust (pale maria)", "15041", "mature", None, "taylor2001-lscc",
     [(400, 0.044043), (450, 0.051160), (500, 0.057992), (550, 0.065089), (600, 0.071176), (650, 0.077201), (700, 0.082081), (750, 0.086666), (900, 0.091691), (1000, 0.097257)]),
    ("lunar-soil-submature-mare", "submature lunar mare soil (Apollo 17, 71501)", "Moon dust (young maria)", "71501", "submature", 44.0, "taylor2001-lscc",
     [(400, 0.044713), (450, 0.050048), (500, 0.054586), (550, 0.059588), (600, 0.063925), (650, 0.068261), (700, 0.072944), (750, 0.076743), (900, 0.083770), (1000, 0.086709)]),
    ("lunar-soil-immature-mare", "immature lunar mare soil (Apollo 12, 12030)", "fresh Moon dust", "12030", "immature", 20.0, "taylor2001-lscc",
     [(400, 0.10514), (450, 0.11845), (500, 0.12714), (550, 0.13629), (600, 0.14455), (650, 0.15286), (700, 0.16113), (750, 0.16827), (900, 0.15721), (1000, 0.16071)]),
]

# Martikainen et al. 2023 Table 3 (GRS1, n = 1.5): nm, k for JSC Mars-1, MMS-2, MGS-1, as printed.
MARTIKAINEN = [
    (250, 0.001308, 0.000704, 0.000493), (300, 0.001296, 0.000751, 0.000431), (350, 0.001170, 0.000773, 0.000357),
    (400, 0.000926, 0.000849, 0.000311), (450, 0.000742, 0.000819, 0.000300), (500, 0.000666, 0.000788, 0.000300),
    (550, 0.000571, 0.000658, 0.000302), (600, 0.000498, 0.000292, 0.000300), (650, 0.000468, 0.000243, 0.000315),
    (700, 0.000452, 0.000205, 0.000323), (800, 0.000510, 0.000202, 0.000394), (900, 0.000620, 0.000236, 0.000571),
    (1000, 0.000721, 0.000184, 0.000596), (1500, 0.001036, 0.000227, 0.000685), (2000, 0.001192, 0.000287, 0.000880),
]
MARS_SIMULANTS = [
    ("jsc-mars-1", "JSC Mars-1 palagonitic tephra (Mars dust simulant)", "Mars dust simulant (JSC Mars-1)", "red Mars dust"),
    ("mms-2", "Enhanced Mojave Mars Simulant (MMS-2)", "Mars soil simulant (Mojave)", "Mars soil"),
    ("mgs-1", "Mars Global Simulant (MGS-1)", "Mars soil simulant (global)", "Mars soil"),
]
# PQ6: the grain diameter, micron, each k was retrieved at: twice the measured effective radius of the 20 to 40 micron
# sieved powder (Martikainen et al. 2023 Table 2: 17.64, 18.02, 20.78). A k retrieved at one grain size reproduces the
# measured reflectance only at that size, so a view drawing these rows draws them at it (read 1 Dec 2026).
MARS_SIMULANT_GRAIN_UM = {"jsc-mars-1": 35.3, "mms-2": 36.0, "mgs-1": 41.6}

# Khare et al. 1984 Table I as read: (micron, k mantissa, k exponent b, n), k = a 10^-b.
KHARE = [
    (0.2638, 1.8, 1, 1.68), (0.2952, 1.5, 1, 1.66), (0.3263, 1.3, 1, 1.64), (0.3542, 1.1, 1, 1.63),
    (0.3874, 9.1, 2, 1.66), (0.4133, 7.6, 2, 1.69), (0.4428, 6.0, 2, 1.72), (0.5635, 2.3, 2, 1.70),
    (0.6888, 8.8, 3, 1.68), (0.8731, 2.4, 3, 1.66), (1.016, 1.0, 3, 1.65), (1.148, 6.4, 4, 1.65),
    (1.192, 5.2, 4, 1.65), (1.357, 4.2, 4, 1.64), (1.381, 4.1, 4, 1.64), (1.802, 4.0, 4, 1.64),
    (1.813, 4.2, 4, 1.64), (1.823, 4.4, 4, 1.64), (1.873, 5.2, 4, 1.63), (2.019, 7.2, 4, 1.63),
    (2.214, 8.9, 4, 1.63), (2.393, 8.0, 4, 1.62), (2.403, 8.5, 4, 1.62), (2.422, 1.2, 3, 1.62),
]


SOURCES["protopapa2015"] = ("Protopapa, S., Grundy, W. M., Tegler, S. C. and Bergonio, J. M. 2015, Icarus (arXiv:1503.00703): absorption coefficients of the methane-nitrogen binary ice system, implications for Pluto; section 3.1 takes the real index of methane ice n0 = 1.32 at 15800 cm-1 from Trotta 1996", None, "https://arxiv.org/abs/1503.00703", "unverified")
SOURCES["quirico-sshade-n2"] = ("Quirico, E., Schmitt, B. and Grundy, W. 1992, near-IR optical constants spectra of alpha and beta N2 ices at different temperatures, SSHADE/GhoSST dataset (linked to Grundy et al. 1993, Icarus 105, 254); its analysis note holds the real index constant at the visible value n = 1.23", "10.26302/SSHADE/EXPERIMENT_BS_20120925_001", "https://sshade.eu/data/SPECTRUM_BS_20120925_005/details", "unverified")


SOURCES["warren-brandt2008"] = ("Warren, S. G. and Brandt, R. E. 2008, Journal of Geophysical Research 113, D14220: optical constants of ice from the ultraviolet to the microwave, a revised compilation (ice Ih at -7 C, 43 nm to 2 m). Read from the printable table IOPtable_2008.pdf on 24 Nov 2026", "10.1029/2007JD009744", "https://atmos.uw.edu/ice_optical_constants/", "unverified")

# Ice Ih at 266 K (Warren and Brandt 2008 printable table): micron, mre, mim, as printed.
# Below 400 nm the table prints mim as "<2.0E-11", an upper limit; it is held at 2e-11 here.
WATER_ICE = [
    (0.25, 1.3509, 2.0e-11), (0.30, 1.3339, 2.0e-11), (0.35, 1.3249, 2.0e-11), (0.40, 1.3194, 2.365e-11),
    (0.45, 1.3157, 9.239e-11), (0.50, 1.3130, 5.889e-10), (0.55, 1.3110, 2.289e-9), (0.60, 1.3094, 5.730e-9),
    (0.65, 1.3080, 1.430e-8), (0.70, 1.3069, 2.900e-8), (0.80, 1.3049, 1.340e-7), (0.90, 1.3032, 4.200e-7),
    (1.00, 1.3015, 1.620e-6), (1.25, 1.2971, 1.290e-5), (1.504, 1.2916, 5.373e-4), (2.00, 1.2744, 1.640e-3),
]


# ---- MP36 (26 Nov 2026): sulphur and sulphuric acid, read in Claude's built-in browser on the owner's PC.

SOURCES["usgs-splib05a-sulfur"] = ("Clark, R. N., Swayze, G. A., Wise, R., Livo, K. E., Hoefen, T. M., Kokaly, R. F. and Sutley, S. J. 2003, USGS Digital Spectral Library splib05a, U.S. Geological Survey Open File Report 03-395: Sulfur GDS94 Reagent (reagent-grade sulfur, 100.0 wt% S by XRF, EM, ICP and wet chemistry; XRD an excellent match to JCPDS 8-247, orthorhombic alpha sulfur), Beckman spectrometer, absolute reflectance (AREF), 0.2 to 3.0 micron, copy of splib04a record 4655; read from ASCII/M/sulfur_gds94.6449.asc on 26 Nov 2026. The same sample is in splib07a (Kokaly et al. 2017, doi 10.5066/F7RR1WDJ), which was not reachable", "10.3133/ofr03395", "https://pubs.usgs.gov/of/2003/ofr-03-395/DESCRIPT/M/sulfur_gds94.html", "unverified")

# Sulfur GDS94 (splib05a): micron, absolute reflectance, as printed in the file (a subset of its 480 rows, no
# interpolation). The edge from 400 to 500 nm is what makes sulphur yellow.
SULFUR = [
    (0.301100, 0.043083), (0.349100, 0.039812), (0.375600, 0.035516), (0.399100, 0.038383), (0.411100, 0.052676),
    (0.421800, 0.082898), (0.430800, 0.129409), (0.439800, 0.199652), (0.448800, 0.293738), (0.459300, 0.419398),
    (0.469300, 0.521653), (0.479300, 0.596548), (0.489300, 0.660415), (0.499300, 0.706290), (0.519300, 0.747353),
    (0.549300, 0.782221), (0.599300, 0.813806), (0.649700, 0.826077), (0.700200, 0.830333), (0.801500, 0.831607),
    (0.904000, 0.822905), (1.000000, 0.811604), (1.498500, 0.790156), (2.005000, 0.790152), (2.496000, 0.806615),
]

SOURCES["palmer-williams1975"] = ("Palmer, K. F. and Williams, D. 1975, Applied Optics 14, 208-219: optical constants of sulfuric acid; application to the clouds of Venus? Real and imaginary indices of 25 to 95.6 wt% H2SO4 at 300 K, 400 to 27800 cm-1. Read on 26 Nov 2026 from two copies that agree: the Aerosol Refractive Index Archive files H2SO4_75%_300K_R_Palmer_1975.ri and H2SO4_84.5%_300K_R_Palmer_1975.ri (k printed NaN where not measured), and HITRAN's palmer_williams_h2so4.dat (k printed 0.00E+00 there)", "10.1364/AO.14.000208", "https://eodg.atm.ox.ac.uk/ARIA/data?Acids/Sulphuric/", "unverified")

# Palmer and Williams 1975 at 300 K: cm-1, n, k for 75 wt% and for 84.5 wt%, as printed in the ARIA files, every
# row from 4000 cm-1 (2.5 micron) up to the last with a measured k.
H2SO4_75 = [
    (4000, 1.344, 0.00376), (4100, 1.352, 0.00297), (4200, 1.358, 0.00241), (4300, 1.362, 0.00209), (4400, 1.367, 0.00186),
    (4500, 1.37, 0.00167), (4600, 1.374, 0.00154), (4700, 1.377, 0.00143), (4800, 1.38, 0.00135), (4900, 1.382, 0.0013),
    (5000, 1.384, 0.00126), (5100, 1.386, 0.00124), (5200, 1.388, 0.00111), (5300, 1.389, 0.000796), (5400, 1.391, 0.000595),
    (5500, 1.392, 0.000537), (5600, 1.393, 0.000486), (5700, 1.394, 0.000424), (5800, 1.396, 0.000361), (5900, 1.397, 0.000314),
    (6000, 1.398, 0.000272), (6100, 1.398, 0.000234), (6200, 1.399, 0.000202), (6300, 1.4, 0.000176), (6400, 1.402, 0.000155),
    (6500, 1.403, 0.000138), (6600, 1.403, 0.000125), (6700, 1.404, 0.000117), (6800, 1.405, 0.00011), (6900, 1.406, 0.000102),
    (7000, 1.406, 8.78e-05), (7100, 1.407, 6.16e-05), (7200, 1.408, 3.89e-05), (7300, 1.409, 2.59e-05), (7400, 1.41, 1.98e-05),
    (7500, 1.41, 1.59e-05), (7600, 1.411, 1.27e-05), (7700, 1.411, 1.05e-05), (7800, 1.412, 8.93e-06), (7900, 1.413, 7.75e-06),
    (8000, 1.413, 6.94e-06), (8200, 1.415, 5.63e-06), (8400, 1.416, 4.95e-06), (8600, 1.416, 4.05e-06), (8800, 1.417, 2.46e-06),
    (9000, 1.418, 1.84e-06), (9200, 1.419, 1.6e-06), (9400, 1.42, 1.5e-06), (9600, 1.421, 1.48e-06), (9800, 1.421, 1.52e-06),
    (10000, 1.422, 1.53e-06), (10200, 1.422, 1.41e-06), (10400, 1.423, 1.03e-06), (10600, 1.423, 6.05e-07), (10800, 1.424, 3.62e-07),
    (11000, 1.424, 2.84e-07), (11200, 1.425, 2.33e-07), (11400, 1.425, 2.02e-07), (11600, 1.425, 1.83e-07), (11800, 1.426, 1.58e-07),
    (12000, 1.426, 1.24e-07), (12200, 1.427, 9.98e-08), (12400, 1.427, 8.79e-08), (12600, 1.427, 8.46e-08), (12800, 1.427, 8.39e-08),
    (13000, 1.427, 8.2e-08), (13200, 1.427, 7.84e-08), (13400, 1.427, 6.83e-08), (13600, 1.427, 4.8e-08), (13800, 1.427, 3.58e-08),
    (14000, 1.427, 2.79e-08), (14250, 1.428, 2.07e-08),
]
H2SO4_845 = [
    (4000, 1.358, 0.00338), (4100, 1.363, 0.00279), (4200, 1.368, 0.00243), (4300, 1.374, 0.00213), (4400, 1.378, 0.00194),
    (4500, 1.382, 0.00169), (4600, 1.384, 0.00156), (4700, 1.388, 0.00144), (4800, 1.39, 0.00134), (4900, 1.392, 0.00128),
    (5000, 1.392, 0.00119), (5100, 1.394, 0.0011), (5200, 1.396, 0.000961), (5300, 1.397, 0.000758), (5400, 1.398, 0.000626),
    (5500, 1.399, 0.000566), (5600, 1.4, 0.000499), (5700, 1.401, 0.000444), (5800, 1.402, 0.000376), (5900, 1.403, 0.000321),
    (6000, 1.404, 0.000276), (6100, 1.404, 0.000232), (6200, 1.405, 0.000195), (6300, 1.406, 0.000167), (6400, 1.407, 0.000141),
    (6500, 1.408, 0.000122), (6600, 1.409, 0.000109), (6700, 1.41, 9.41e-05), (6800, 1.41, 8.13e-05), (6900, 1.411, 6.95e-05),
    (7000, 1.411, 5.62e-05), (7100, 1.412, 3.8e-05), (7200, 1.413, 2.61e-05), (7300, 1.413, 2.01e-05), (7400, 1.414, 1.53e-05),
    (7500, 1.415, 1.36e-05), (7600, 1.416, 1.12e-05), (7700, 1.416, 9.5e-06), (7800, 1.416, 8.06e-06), (7900, 1.417, 6.88e-06),
    (8000, 1.418, 6.0e-06), (8200, 1.419, 4.72e-06), (8400, 1.42, 3.85e-06), (8600, 1.422, 3.01e-06), (8800, 1.422, 2.17e-06),
    (9000, 1.423, 1.77e-06), (9200, 1.424, 1.6e-06), (9400, 1.425, 1.52e-06), (9600, 1.425, 1.46e-06), (9800, 1.426, 1.37e-06),
    (10000, 1.427, 1.19e-06), (10200, 1.427, 9.67e-07), (10400, 1.428, 7.51e-07), (10600, 1.428, 4.97e-07), (10800, 1.429, 3.49e-07),
    (11000, 1.429, 2.73e-07), (11200, 1.43, 2.15e-07), (11400, 1.43, 1.7e-07), (11600, 1.431, 1.48e-07), (11800, 1.432, 1.29e-07),
    (12000, 1.432, 1.07e-07), (12200, 1.432, 8.94e-08), (12400, 1.432, 7.51e-08), (12600, 1.433, 6.57e-08), (12800, 1.433, 6.09e-08),
    (13000, 1.434, 4.9e-08), (13200, 1.434, 3.92e-08), (13400, 1.434, 3.09e-08), (13600, 1.435, 2.34e-08), (13800, 1.435, 1.73e-08),
    (14000, 1.435, 1.14e-08),
]
# Real index only, where the paper gives no k (the acid is clear there): cm-1, n at 75 %, n at 84.5 %.
H2SO4_N_VISIBLE = [(14250, 1.428, 1.436), (18000, 1.431, 1.438), (22250, 1.432, 1.442), (24500, 1.438, 1.448), (27800, 1.452, 1.463)]


def _nm(wavn):
    return round(1.0e7 / wavn, 1)


def sulphur_rows(mixtures):
    """MP36: alpha sulphur's measured reflectance and Venus cloud acid's n and k."""
    U = "unverified"
    out = []
    lam = [round(um * 1000.0, 1) for um, _ in SULFUR]
    r = [v for _, v in SULFUR]
    assert lam == sorted(lam) and all(0.0 < x < 1.0 for x in r)
    # Yellow: dark in the violet, bright past 500 nm, with the edge between.
    at = dict(zip(lam, r))
    assert at[399.1] < 0.05 and at[549.3] > 0.75 and at[448.8] < 0.5 * at[549.3]
    assert all(m["id"] != "sulfur" for m in mixtures)
    out.append({
        "id": "sulfur", "names": {"physics": "orthorhombic alpha sulphur (S8)", "plain": "yellow sulphur", "story": "brimstone"},
        "recipe": {}, "by": "mass",
        "note": "the stable yellow form of sulphur at room temperature; volcanic sulphur on Io and on hot dry worlds starts as this (other forms, made hot or quenched, are orange to red and are not on the sheet yet)",
        "optical": {"reflectance": {
            "kind": "table", "lambda_nm": lam, "r": r,
            "quantity": "absolute reflectance", "at_k": 293.0,
            "src": "usgs-splib05a-sulfur", "check": U,
            "note": "laboratory spectrum of reagent-grade sulphur powder (USGS sample Sulfur GDS94); grain size and viewing geometry not printed; room temperature, about 293 K (the library's lab, not stated in the file); interpolate linearly, hold the ends",
        }},
    })
    for mid, rows, col, wt in (("sulfuric-acid-75", H2SO4_75, 1, 75.0), ("sulfuric-acid-84p5", H2SO4_845, 2, 84.5)):
        lam = [_nm(w) for w, _, _ in reversed(rows)]
        n = [x for _, x, _ in reversed(rows)]
        k = [x for _, _, x in reversed(rows)]
        assert lam == sorted(lam) and len(set(lam)) == len(lam) and all(x > 0.0 for x in k)
        # Clear in the red, absorbing towards 2.5 micron (the O-H band edge).
        assert k[-1] > 1.0e4 * k[0] and all(1.3 < x < 1.5 for x in n)
        vis = [(_nm(r0[0]), r0[col]) for r0 in reversed(H2SO4_N_VISIBLE)]
        assert all(m["id"] != mid for m in mixtures)
        out.append({
            "id": mid,
            "names": {"physics": "sulphuric acid, %g wt%% H2SO4 in water" % wt, "plain": "sulphuric acid droplets", "story": "acid cloud"},
            "recipe": {}, "by": "mass",
            "note": "the stuff of Venus's clouds (75 to 85 wt% acid); clear and colourless in the visible, so the clouds look pale yellow-white only because of what else they hold",
            "optical": {
                "refractive_index": {
                    "kind": "table", "lambda_nm": lam, "n": n, "k": k,
                    "src": "palmer-williams1975", "check": U, "at_k": 300.0,
                    "note": "bulk liquid at 300 K, 700 to 2500 nm, every row with a measured k; the paper gives no k shorter than about 700 nm (the acid is transparent there); alpha = 4 pi k / lambda",
                },
                "n_visible": {
                    "kind": "table", "lambda_nm": [x for x, _ in vis], "n": [x for _, x in vis],
                    "src": "palmer-williams1975", "check": U, "at_k": 300.0,
                    "note": "real index only, 360 to 702 nm, where the paper prints no k",
                },
            },
        })
    return out


def apply_ices(substances, val):
    """Visible real index of the Pluto and Triton ices, on the substance rows."""
    by_id = {s["id"]: s for s in substances}
    by_id["ch4"]["optical"]["n_solid"] = val(1.32, "1", "protopapa2015", "unverified", at_place="methane ice, 15800 cm-1 (633 nm)", note="real index of methane ice in the visible; its visible k is not on the sheet yet")
    by_id["n2"]["optical"]["n_solid"] = val(1.23, "1", "quirico-sshade-n2", "unverified", at_place="nitrogen ice, visible", note="real index of nitrogen ice in the visible, held constant through the near infrared in the SSHADE optical constants")
    lam = [round(r[0] * 1000.0, 1) for r in WATER_ICE]
    assert lam == sorted(lam)
    by_id["h2o"]["optical"]["refractive_index_solid"] = {
        "kind": "table", "lambda_nm": lam, "n": [r[1] for r in WATER_ICE], "k": [r[2] for r in WATER_ICE],
        "src": "warren-brandt2008", "check": "unverified", "at_k": 266.15,
        "note": "ordinary ice Ih at -7 C; k below 400 nm is an upper limit (printed as <2.0E-11); alpha = 4 pi k / lambda; ice is bluest where k is least",
    }


def apply(mixtures):
    """Return the new mixture rows."""
    U = "unverified"
    lam = [um * 1000.0 for um, _, _, _ in KHARE]
    assert lam == sorted(lam)
    k = [float("%.3g" % (a * 10.0 ** -b)) for _, a, b, _ in KHARE]
    # The visible absorbs far more than the near infrared: that is what makes the haze orange.
    assert k[6] > 50 * k[15]  # 443 nm against 1802 nm
    tholin = {
        "id": "titan-tholin",
        "names": {"physics": "Titan tholin (N2-CH4 discharge organics)", "plain": "Titan's orange haze stuff", "story": "tholin"},
        "recipe": {}, "by": "mass",
        "note": "a laboratory stand-in for Titan's organic haze and for the red-brown stains on icy worlds; real hazes differ with how they were made",
        "density": {"v": 1400.0, "unit": "kg m-3", "src": "fudge-register", "check": "authored",
                    "note": "laboratory tholins are about 1.3 to 1.5 g/cm3; not yet read from a paper (PQ10a)"},
        "optical": {"refractive_index": {
            "kind": "table", "lambda_nm": [round(x, 1) for x in lam], "n": [n for _, _, _, n in KHARE], "k": k,
            "src": "khare1984", "check": U, "at_k": 300.0,
            "note": "thin films and pellets of tholin from 0.9 N2 / 0.1 CH4 at 0.2 mbar, room temperature; alpha = 4 pi k / lambda",
        }},
    }
    assert all(m["id"] != tholin["id"] for m in mixtures)
    out = [tholin]
    lam_m = [float(r[0]) for r in MARTIKAINEN]
    assert lam_m == sorted(lam_m)
    for col, (mid, physics, plain, story) in enumerate(MARS_SIMULANTS, start=1):
        assert all(m["id"] != mid for m in mixtures)
        out.append({
            "id": mid, "names": {"physics": physics, "plain": plain, "story": story},
            "recipe": {}, "by": "mass",
            "note": "a laboratory stand-in for Martian dust and soil; Mars' airborne dust absorbs more (Wolff et al. 2009: k about 0.01 at 488 nm and 0.001 to 0.002 at 647 nm, via Dabrowska et al. 2015)",
            "optical": {"refractive_index": {
                "kind": "table", "lambda_nm": lam_m, "n": [1.5] * len(lam_m), "k": [r[col] for r in MARTIKAINEN],
                "src": "martikainen2023", "also": ["dabrowska2015"], "check": U,
                "grain_um": MARS_SIMULANT_GRAIN_UM[mid],
                "note": "k retrieved from the powder's reflectance with irregular grains (GRS1) and n fixed at 1.5; n is assumed, not measured; reproduces the measured reflectance only at grain_um, the sieved powder's grain diameter (twice its effective radius, Table 2); alpha = 4 pi k / lambda",
            }},
        })
    lam_t = [round(r[0] * 1000.0, 1) for r in TROILITE]
    troilite = {
        "id": "troilite", "names": {"physics": "troilite (FeS)", "plain": "iron sulphide", "story": "iron sulphide"},
        "recipe": {}, "by": "mass",
        "note": "the iron sulphide of meteorites and of the sulphide clouds of hot giants; dark and metallic in the visible",
        "optical": {
            "refractive_index": {
                "kind": "table", "lambda_nm": lam_t, "n": [r[1] for r in TROILITE], "k": [r[2] for r in TROILITE],
                "src": "kranhold2026", "check": U, "at_k": 300.0,
                "note": "light polarised along the crystal's x axis; the z axis is in refractive_index_ez; the files read stop at 774 nm",
            },
            "refractive_index_ez": {
                "kind": "table", "lambda_nm": lam_t, "n": [r[3] for r in TROILITE], "k": [r[4] for r in TROILITE],
                "src": "kranhold2026", "check": U, "at_k": 300.0,
                "note": "light polarised along the crystal's z axis",
            },
        },
    }
    assert all(m["id"] != "troilite" for m in mixtures)
    out.append(troilite)
    hem = [r[0] for r in HEMATITE]
    assert hem == sorted(hem)
    assert all(m["id"] != "hematite" for m in mixtures)
    out.append({
        "id": "hematite", "names": {"physics": "hematite (Fe2O3)", "plain": "rust-red iron oxide", "story": "red iron oxide"},
        "recipe": {}, "by": "mass",
        "note": "the ferric oxide that reddens Mars and desert dust; strong blue and green absorption, nearly clear past 600 nm",
        "optical": {"refractive_index": {
            "kind": "table", "lambda_nm": [float(x) for x in hem], "n": [r[1] for r in HEMATITE], "k": [r[2] for r in HEMATITE],
            "src": "sokolik-toon1999", "check": U,
            "note": "bulk crystal values as compiled by Sokolik and Toon 1999; orientation not stated; the files read stop at 1001 nm; alpha = 4 pi k / lambda",
        }},
    })
    for mid, physics, plain, sample, maturity, is_feo, src, rows in LUNAR_SOILS:
        lam = [float(r[0]) for r in rows]
        assert lam == sorted(lam) and all(0.0 < r[1] < 1.0 for r in rows)
        assert all(m["id"] != mid for m in mixtures)
        refl = {
            "kind": "table", "lambda_nm": lam, "r": [r[1] for r in rows],
            "quantity": "reflectance factor", "i_deg": 30.0, "e_deg": 0.0, "maturity": maturity,
            "src": src, "check": U,
            "note": "laboratory spectrum of Apollo soil %s, relative to a Lambertian surface; space weathering (nanophase iron) darkens and reddens soil as it matures; interpolate linearly, hold the ends" % sample,
        }
        if is_feo is not None:
            refl["maturity_index"] = {"v": is_feo, "unit": "1", "src": "wu2024-ce5", "check": U, "note": "Is/FeO of the <45 micron fraction (Taylor et al. 2001, via Wu et al. 2024 Table 1); immature < 30, submature 30 to 60, mature > 60"}
        out.append({
            "id": mid, "names": {"physics": physics, "plain": plain, "story": "regolith"},
            "recipe": {}, "by": "mass",
            "note": "the ground of an airless rocky world after long exposure to space: grey to the eye, a few to twenty per cent reflective, rising slowly towards the red",
            "optical": {"reflectance": refl},
        })
    for mid, rows, src, (physics, plain, story), note, tnote in MINERALS:
        lam = [float(r[0]) for r in rows]
        assert lam == sorted(lam) and len(set(lam)) == len(lam)
        assert all(m["id"] != mid for m in mixtures)
        out.append({
            "id": mid, "names": {"physics": physics, "plain": plain, "story": story},
            "recipe": {}, "by": "mass", "note": note,
            "optical": {"refractive_index": {
                "kind": "table", "lambda_nm": lam, "n": [r[1] for r in rows], "k": [r[2] for r in rows],
                "src": src, "check": U, "note": tnote + "; alpha = 4 pi k / lambda",
            }},
        })
    return out


# ---- MP37 (26 Nov 2026): water ice ground, read in Claude's built-in browser on the owner's PC.
# The USGS splib05a frost (H2O-Ice GDS136, grown on a 77 K cold finger, ASCII/L/h2o_ice_gds136.9212.asc) was
# opened first: its file prints every row below 859 nm as deleted (asterisks), so it gives no visible colour.

SOURCES["stephan2021-ice"] = ("Stephan, K., Ciarniello, M., Poch, O., Schmitt, B., Haack, D. and Raponi, A. 2021, Minerals 11, 1328: VIS-NIR/SWIR spectral properties of H2O ice depending on particle size and surface temperature (CC BY). Pure ice grains (spherical ~70 um sprayed into liquid nitrogen; irregular ~300, ~680, ~1060, ~1360 um crushed and sieved from a slowly frozen slab) at 70 to 220 K under vacuum, behind sapphire windows, measured with the SHINE spectro-gonio radiometer (IPAG) at incidence 0, emergence 30, phase 30 degrees, calibrated against Spectralon (0.40 to 1.10 micron). Data: SSHADE/CSS experiment EXPERIMENT_OP_20201223_001 (Stephan, Ciarniello, Poch, Haack and Raponi 2019, doi 10.26302/SSHADE/EXPERIMENT_OP_20201223_001), spectra SPECTRUM_OP_20201223_301 (~70 um spherical, 100 K) and SPECTRUM_OP_20201223_304 (~680 um irregular, 100 K), read from SSHADE's plot files /plot/<spectrum>/1.micron.json.gz on 26 Nov 2026", "10.3390/min11121328", "https://www.sshade.eu/data/experiment/EXPERIMENT_OP_20201223_001", "unverified")

# Stephan 2021 at 100 K: micron, reflectance factor (i 0, e 30), rounded to 6 places from the SSHADE file. The file's
# visible part starts at 450 nm and is sampled every 50 nm; its 450 nm point is the noisiest (it swings by about 0.1
# from one temperature to the next in the same sample), so the colour rests mainly on 500 nm and longer.
WATER_ICE_FINE = [
    (0.45, 1.020175), (0.50, 0.982685), (0.55, 0.982494), (0.60, 0.975033), (0.65, 0.960795), (0.70, 0.955426),
    (0.75, 0.952003), (0.80, 0.940339), (0.85, 0.937319), (0.90, 0.915876), (0.95, 0.911070), (1.00, 0.860197),
]
WATER_ICE_COARSE = [
    (0.45, 0.795823), (0.50, 0.790779), (0.55, 0.813512), (0.60, 0.814476), (0.65, 0.825094), (0.70, 0.804172),
    (0.75, 0.799499), (0.80, 0.789402), (0.85, 0.790782), (0.90, 0.773320), (0.95, 0.769907), (1.00, 0.700926),
]


def ice_rows(mixtures):
    """MP37: measured reflectance of pure water ice grains, fine and coarse, at 100 K."""
    out = []
    cases = (
        ("water-ice-fine", WATER_ICE_FINE, 70.0, "spherical", "SPECTRUM_OP_20201223_301",
         {"physics": "water ice, fine grains (~70 micron)", "plain": "fresh frost", "story": "hoarfrost"},
         "fresh water ice of fine grains, as frost, new snow or freshly broken ice: the brightest ground there is, white with a faint blue"),
        ("water-ice-coarse", WATER_ICE_COARSE, 680.0, "irregular", "SPECTRUM_OP_20201223_304",
         {"physics": "water ice, coarse grains (~680 micron)", "plain": "coarse old ice", "story": "old ice"},
         "water ice of coarse grains, as sintered or recrystallised old ice: light travels further inside each grain, so it absorbs more and is a little greyer and bluer than frost"),
    )
    for mid, rows, um, shape, spec, names, note in cases:
        lam = [round(x * 1000.0, 1) for x, _ in rows]
        r = [v for _, v in rows]
        assert lam == sorted(lam) and len(set(lam)) == len(lam) and all(0.5 < x < 1.1 for x in r)
        assert all(m["id"] != mid for m in mixtures)
        out.append({
            "id": mid, "names": names, "recipe": {}, "by": "mass", "note": note,
            "optical": {"reflectance": {
                "kind": "table", "lambda_nm": lam, "r": r,
                "quantity": "reflectance factor", "i_deg": 0.0, "e_deg": 30.0, "at_k": 100.0,
                "grain_um": um, "grain_shape": shape,
                "src": "stephan2021-ice", "check": "unverified",
                "note": "laboratory spectrum of pure water ice grains at 100 K in vacuum (SSHADE %s), relative to a Lambertian surface; the file starts at 450 nm, and its 450 nm point is noisy; values above 1 are real for bright grains seen at this geometry; interpolate linearly, hold the ends" % spec,
            }},
        })
    fine = dict(zip(out[0]["optical"]["reflectance"]["lambda_nm"], out[0]["optical"]["reflectance"]["r"]))
    coarse = dict(zip(out[1]["optical"]["reflectance"]["lambda_nm"], out[1]["optical"]["reflectance"]["r"]))
    # Bigger grains are darker at every band (longer paths inside ice), and both fall towards the 1.03 micron band.
    assert all(coarse[k] < fine[k] for k in fine)
    assert fine[1000.0] < fine[550.0] and coarse[1000.0] < coarse[550.0]
    return out


# ---- PQ6b (1 Dec 2026): bare rock under air, read in Claude's built-in browser on the owner's PC.
# The airless rows above are soils gardened by micrometeorites; under air the small impactors burn up, so bare ground
# is rock. The only fresh basalt in splib05a; the library prints no chemical analysis of it (COMPOSITIONAL_ANALYSIS_TYPE
# None), so its FeO is not known.

SOURCES["usgs-splib05a-basalt"] = ("Clark, R. N., Swayze, G. A., Wise, R., Livo, K. E., Hoefen, T. M., Kokaly, R. F. and Sutley, S. J. 2003, USGS Digital Spectral Library splib05a, U.S. Geological Survey Open File Report 03-395: Basalt_fresh BR93-46B, a grey vesicular flow rock from the Newberry Mountains south-east of Barstow, California, measured on a fresh interior surface; XRD major anorthite, minor augite, quartz, tridymite and cristobalite; no chemical analysis; Beckman spectrometer, absolute reflectance (AREF), copy of splib01a record 87; read from ASCII/S/basalt_fresh_br93-46b.7481.asc and DESCRIPT/S/basalt_fresh_br93-46b.html on 1 Dec 2026", "10.3133/ofr03395", "https://pubs.usgs.gov/of/2003/ofr-03-395/DESCRIPT/S/basalt_fresh_br93-46b.html", "unverified")

# Basalt_fresh BR93-46B (splib05a): micron, absolute reflectance, the file's rows nearest each 25 to 50 nm step, as
# printed (no interpolation).
BASALT_FRESH = [
    (0.3991, 0.0685), (0.4248, 0.0735), (0.4488, 0.0766), (0.4753, 0.0797), (0.4993, 0.0834), (0.5253, 0.0875),
    (0.5493, 0.0917), (0.5753, 0.0969), (0.5993, 0.1017), (0.6251, 0.1045), (0.6497, 0.1070), (0.6762, 0.1100),
    (0.7002, 0.1116), (0.7505, 0.1139), (0.8015, 0.1155), (0.8510, 0.1128), (0.9040, 0.1087), (0.9490, 0.1035),
    (1.0000, 0.1013),
]


def rock_rows(mixtures):
    """PQ6b: measured reflectance of fresh basalt rock, the bare ground of a basaltic world under air."""
    lam = [round(um * 1000.0, 1) for um, _ in BASALT_FRESH]
    r = [v for _, v in BASALT_FRESH]
    assert lam == sorted(lam) and len(set(lam)) == len(lam) and all(0.05 < x < 0.15 for x in r)
    # Dark and grey, rising gently to the red, with augite's iron band starting past 850 nm.
    at = dict(zip(lam, r))
    assert at[549.3] < 0.1 and at[750.5] < 1.4 * at[549.3] and at[1000.0] < at[801.5]
    assert all(m["id"] != "basalt-fresh" for m in mixtures)
    return [{
        "id": "basalt-fresh", "names": {"physics": "fresh basalt (USGS BR93-46B)", "plain": "fresh dark lava rock", "story": "basalt"},
        "recipe": {}, "by": "mass",
        "note": "bare basaltic rock not yet weathered: dark grey, about a tenth reflective, a little redder than flat",
        "optical": {"reflectance": {
            "kind": "table", "lambda_nm": lam, "r": r,
            "quantity": "absolute reflectance",
            "src": "usgs-splib05a-basalt", "check": "unverified",
            "note": "laboratory spectrum of a fresh interior surface of a vesicular basalt flow (USGS sample BR93-46B); grain size and viewing geometry not printed; no chemical analysis, so its iron is not known; interpolate linearly, hold the ends",
        }},
    }]
