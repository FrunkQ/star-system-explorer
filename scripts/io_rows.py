"""Io's plume colours (L5, the rings round its vents): the two coatings a sulphur volcano lays besides yellow S8.

- `so2-frost`: sulphur dioxide frozen out of a plume's gas, the white rings and bright plains of Io. Its real index
  in the visible is 1.50 (Schmitt et al. 1994, the SSHADE optical constants of SO2 crystal at 125 K, which hold the
  visible value constant through the near infrared). Its visible absorption is not on the sheet: SO2 ice is clear
  in visible light, with a very sharp edge at 330 nm, a reflectance minimum near 280 nm and a weaker band at 350 nm
  (Carlson et al. 2007, Io after Galileo ch. 9, section 9.2.3, from Nash et al. 1980 and Hapke et al. 1981). The k
  below is an estimate drawn to those band places, not a measured table (fudge row l5-io-plume-k).
- `sulfur-short-chain`: the red ring a sulphur-rich plume lays (Pele's): S2 gas from the vent (Spencer et al. 2000)
  condenses as short chains, S3 and S4, metastable and red until they relax to yellow S8 (Carlson et al. 2007,
  section 9.2.2, from Meyer et al. 1972: S3 a diffuse band centred at 400 nm reaching about 500 nm; S4 a band centred
  near 530 nm, absorbing from about 460 to 590 nm). n is alpha sulphur's estimated index (colourant_rows S8_N); k is
  an estimate drawn to those band places with an authored strength (same fudge row), until a measured table is read.
"""

U = "unverified"
E = "authored"  # a documented stand-in (docs/fudges.md)

SOURCES = {
    "schmitt1994": ("Schmitt, B., de Bergh, C., Lellouch, E., Maillard, J.-P., Barbe, A. and Doute, S. 1994, Icarus 111, 79: identification of three absorption bands in the 2-um spectrum of Io; optical constants of SO2 crystal at 125 K in SSHADE/GhoSST, doi 10.26302/SSHADE/EXPERIMENT_BS_20130124_002, whose real part is held at the visible value n = 1.50", "10.1006/icar.1994.1134", "https://sshade.eu/data/SPECTRUM_BS_20130124_002", U),
    "carlson2007-io": ("Carlson, R. W., Kargel, J. S., Doute, S., Soderblom, L. A. and Dalton, J. B. 2007, Io's surface composition, in Io after Galileo, ed. R. M. C. Lopes and J. R. Spencer, Springer-Praxis, ch. 9: section 9.2.2 (sulphur allotropes S3 at 400 nm, S4 near 530 nm, after Meyer et al. 1972) and 9.2.3 (SO2 frost's sharp edge at 330 nm, minimum near 280 nm, weak band at 350 nm)", None, "https://lasp.colorado.edu/mop/files/2018/07/Chapter-9.pdf", U),
    "spencer2000": ("Spencer, J. R., Jessup, K. L., McGrath, M. A., Ballester, G. E. and Yelle, R. 2000, Science 288, 1208: discovery of gaseous S2 in Io's Pele plume", "10.1126/science.288.5469.1208", None, U),
}

# SO2 frost: n 1.50 throughout; k clear in the visible, rising through the 330 nm edge to the 280 nm minimum.
SO2_NM = [260.0, 280.0, 300.0, 320.0, 330.0, 340.0, 350.0, 360.0, 380.0, 400.0, 500.0, 600.0, 700.0, 900.0]
SO2_N = [1.50] * len(SO2_NM)
SO2_K = [5.0e-3, 1.0e-2, 3.0e-3, 5.0e-4, 5.0e-5, 5.0e-6, 1.0e-5, 3.0e-6, 3.0e-7, 1.0e-7, 1.0e-7, 1.0e-7, 1.0e-7, 1.0e-7]

# Short-chain sulphur: S3's band at 400 nm (to about 500 nm) and S4's at 530 nm (460 to 590 nm), clear in the red.
# Peak k 0.01: a few-micron grain of it is opaque in its bands (alpha = 4 pi k / lambda, about 2.4e5 per metre at
# 530 nm), as the deep red of Pele's ring needs; the strength is the authored part.
SS_NM = [380.0, 400.0, 420.0, 440.0, 460.0, 480.0, 500.0, 530.0, 560.0, 590.0, 610.0, 630.0, 650.0, 700.0, 800.0, 950.0]
SS_K = [0.012, 0.010, 0.008, 0.006, 0.006, 0.007, 0.009, 0.010, 0.008, 0.003, 8.0e-4, 2.0e-4, 5.0e-5, 1.0e-5, 2.0e-6, 1.0e-6]


def apply(mixtures, s8_nm, s8_n):
    """Return the two new mixture rows (alpha sulphur's estimated n, interpolated to the red row's wavelengths)."""
    assert all(m["id"] not in ("so2-frost", "sulfur-short-chain") for m in mixtures)
    assert SO2_NM == sorted(SO2_NM) and SS_NM == sorted(SS_NM)

    def s8_n_at(nm):
        if nm <= s8_nm[0]:
            return s8_n[0]
        for i in range(1, len(s8_nm)):
            if nm <= s8_nm[i]:
                t = (nm - s8_nm[i - 1]) / (s8_nm[i] - s8_nm[i - 1])
                return round(s8_n[i - 1] + t * (s8_n[i] - s8_n[i - 1]), 3)
        return s8_n[-1]

    frost = {
        "id": "so2-frost",
        "names": {"physics": "sulphur dioxide frost", "plain": "white volcanic frost", "story": "volcano snow"},
        "recipe": {}, "by": "mass",
        "note": "SO2 frozen out of a volcano's plume: Io's white rings and bright plains (Carlson et al. 2007)",
        "optical": {"refractive_index": {
            "kind": "table", "lambda_nm": SO2_NM, "n": SO2_N, "k": SO2_K, "src": "carlson2007-io", "check": E, "at_k": 125.0,
            "note": "n 1.50, the visible value of SO2 crystal at 125 K (Schmitt et al. 1994, SSHADE, src schmitt1994); k an estimate drawn to the band places Carlson et al. 2007 give (sharp edge at 330 nm, minimum near 280 nm, weak band at 350 nm), clear in the visible; not a measured table (fudge register, l5-io-plume-k)"}},
    }
    red = {
        "id": "sulfur-short-chain",
        "names": {"physics": "short-chain sulphur (S3 and S4)", "plain": "red sulphur", "story": "red brimstone"},
        "recipe": {"s": 1.0}, "by": "mass",
        "note": "the red sulphur a plume's S2 gas condenses as (Spencer et al. 2000), metastable and relaxing to yellow S8 (Carlson et al. 2007): Pele's red ring",
        "optical": {"refractive_index": {
            "kind": "table", "lambda_nm": SS_NM, "n": [s8_n_at(x) for x in SS_NM], "k": SS_K, "src": "carlson2007-io", "check": E,
            "note": "n alpha sulphur's estimated index (src fuller1998, as sulfur-haze); k an estimate drawn to the band places Carlson et al. 2007 give after Meyer et al. 1972 (S3 centred at 400 nm reaching 500 nm, S4 near 530 nm from 460 to 590 nm) with an authored peak of 0.01; not a measured table (fudge register, l5-io-plume-k)"}},
    }
    return [frost, red]
