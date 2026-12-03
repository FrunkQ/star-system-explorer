"""What colours a giant's air beyond its gases and clouds (TC1, the weather pack's `weather_giants.colourants`).

The colour sum draws a colourant from its `material`'s refractive index on this sheet (Mie, sse-light's
column). This module adds the rows the colourants need that no other module holds:

- `sulfur-haze`: orthorhombic S8, the haze a temperate giant's hydrogen sulphide becomes (Gao et al. 2017).
  Gao et al. took its index from Fuller, Downing and Querry 1998 (Handbook of Optical Constants of Solids III),
  shown only as a figure (their figure 3); the handbook could not be reached here, so the table below is an
  estimate of that curve's shape from what Gao et al. state (k rising steeply below 0.45 um, scattering only
  beyond it, n near 2) and the well-known yellow of sulphur. It is marked estimate, with a fudge row
  (giant colourants), until the handbook's numbers are read.
- `ph3` and `p2h4`: phosphine, the gas Saturn's upper haze is made from, and diphosphine, that haze's leading
  candidate (Fouchet et al. 2009, as Sromovsky et al. 2019 and 2021 use it). Diphosphine's index is known only as a
  real part, 1.74 at 195 K (Wohlfarth 2008, as Sromovsky et al. 2019 quote it). Its absorption is not measured in
  the laboratory; k is the imaginary index Sanz-Requena et al. 2019 retrieve for Saturn's upper tropospheric haze
  from HST/WFC3 (table 3, region 1 at 60 N: 225 to 937 nm, with their fitted particle radius 0.15 um), the haze this
  material stands for. Their real index was held at 1.43, not fitted; Wohlfarth's 1.74 is kept, as Sromovsky et al.
  2021 also found it fit slightly better. Fudge row (giant colourants) until diphosphine's own k is measured.
- `optical.visible_clear` on gases that absorb only in the ultraviolet, so the colour sum can say "clear in visible
  light" instead of "no data". Each is unverified until its cross-section paper is read.
"""

U = "unverified"
E = "authored"  # a documented stand-in (docs/fudges.md)

SOURCES = {
    "fuller1998": ("Fuller, K. A., Downing, H. D. and Querry, M. R. 1998, Orthorhombic sulfur (alpha-S), in Handbook of Optical Constants of Solids III, ed. E. D. Palik, Academic Press, 899; as plotted by Gao et al. 2017, figure 3", None, None, U),
    "gao2017": ("Gao, P., Marley, M. S., Zahnle, K., Robinson, T. D. and Lewis, N. K. 2017, AJ 153, 139: sulfur hazes in giant exoplanet atmospheres, impacts on reflected light spectra", "10.3847/1538-3881/aa5fab", None, "verified"),
    "crc-sulfur": ("Haynes, W. M. (ed.) 2016, CRC Handbook of Chemistry and Physics, 97th edition, physical constants of inorganic compounds: sulfur (rhombic), density 2.07 g/cm3", None, None, U),
    "vandaele2009": ("Vandaele, A. C., Hermans, C. and Fally, S. 2009, J. Quant. Spectrosc. Radiat. Transfer 110, 2115: Fourier transform measurements of SO2 absorption cross sections, 227 to 420 nm", "10.1016/j.jqsrt.2009.05.006", None, U),
    "wu1998": ("Wu, C. Y. R. and Chen, F. Z. 1998, J. Quant. Spectrosc. Radiat. Transfer 60, 17: temperature-dependent photoabsorption cross sections of H2S, 160 to 260 nm", "10.1016/S0022-4073(97)00151-6", None, U),
    "sromovsky2019": ("Sromovsky, L. A., Baines, K. H. and Fry, P. M. 2020, Icarus 344, 113398: Saturn's south polar cloud composition and structure inferred from 2006 Cassini/VIMS spectra and ISS images", "10.1016/j.icarus.2019.113398", None, "verified"),
    "sromovsky2021": ("Sromovsky, L. A., Baines, K. H. and Fry, P. M. 2021, Icarus 362, 114409: evolution of Saturn's north polar color and cloud structure between 2012 and 2017 from Cassini VIMS and ISS", "10.1016/j.icarus.2021.114409", None, "verified"),
    "wohlfarth2008": ("Wohlfarth, C. 2008, Refractive index of diphosphine, in Landolt-Boernstein III/47, Optical Constants, Springer; as quoted by Sromovsky et al. 2019, section 3.4.2", None, None, U),
    "crc-ph3": ("Haynes, W. M. (ed.) 2016, CRC Handbook of Chemistry and Physics, 97th edition, physical constants of inorganic compounds: phosphine (boiling point -87.75 C) and diphosphine (density 1.01 g/cm3)", None, None, U),
    "sanzrequena2019": ("Sanz-Requena, J. F., Perez-Hoyos, S., Sanchez-Lavega, A., del Rio-Gaztelurrutia, T. and Irwin, P. G. J. 2019, Icarus 333, 22: hazes and clouds in a singular triple vortex in Saturn's atmosphere from HST/WFC3 multispectral imaging, table 3", "10.1016/j.icarus.2019.05.037", None, "verified"),
    "chen1991": ("Chen, F., Judge, D. L., Wu, C. Y. R., Caldwell, J., White, H. P. and Wagener, R. 1991, J. Geophys. Res. 96, 17519: high-resolution, low-temperature photoabsorption cross sections of C2H2, PH3, AsH3 and GeH4", "10.1029/91JE01687", None, U),
}

# Estimated orthorhombic sulphur index (see the module note): n falls from about 2.3 at 0.4 um to 2.0 in the red;
# k falls from a strong edge in the violet to transparency by 0.5 um.
S8_NM = [380.0, 400.0, 420.0, 440.0, 460.0, 480.0, 500.0, 550.0, 600.0, 700.0, 800.0, 950.0]
S8_N = [2.35, 2.30, 2.25, 2.20, 2.16, 2.13, 2.11, 2.07, 2.04, 2.01, 1.99, 1.97]
S8_K = [0.05, 0.02, 0.006, 0.0015, 3.0e-4, 5.0e-5, 1.0e-5, 2.0e-6, 1.0e-6, 1.0e-6, 1.0e-6, 1.0e-6]

# Diphosphine (see the module note): n is Wohlfarth's 1.74 throughout; k Sanz-Requena et al. 2019's retrieval for Saturn's haze.
P2H4_NM = [225.0, 336.0, 410.0, 502.0, 547.0, 689.0, 727.0, 750.0, 889.0, 937.0]
P2H4_N = [1.74] * len(P2H4_NM)
P2H4_K = [6.0e-3, 1.6e-2, 2.6e-2, 8.0e-3, 3.0e-3, 1.3e-3, 5.0e-4, 5.0e-4, 5.0e-4, 5.0e-4]

# Gases whose absorption lies wholly in the ultraviolet: what the colour sum may call clear in visible light.
VISIBLE_CLEAR = {
    "h2s": ("wu1998", "absorbs below about 260 nm only"),
    "ph3": ("chen1991", "absorbs below about 235 nm only"),
    "so2": ("vandaele2009", "absorbs below about 320 nm, its tail fading by 400 nm (a faint yellowing in very thick columns is left out)"),
}


def apply(mixtures, val, substances=None):
    """Add the colourant rows, in place."""
    assert not any(m["id"] == "sulfur-haze" for m in mixtures)
    mixtures.append({
        "id": "sulfur-haze",
        "names": {"physics": "orthorhombic sulphur (S8) haze", "plain": "sulphur haze", "story": "yellow sulphur smog"},
        "recipe": {"s": 1.0},
        "by": "mass",
        "src": "gao2017",
        "check": E,
        "note": "the yellow haze a temperate giant's hydrogen sulphide becomes in starlight (Gao et al. 2017)",
        "density": val(2070.0, "kg m-3", "crc-sulfur", U, note="rhombic sulphur"),
        "optical": {"refractive_index": {
            "lambda_nm": S8_NM, "n": S8_N, "k": S8_K, "src": "fuller1998", "check": E,
            "note": "an estimate of Fuller et al. 1998's curve as Gao et al. 2017 plot and describe it (k rising below 0.45 um from vibrational modes, scattering beyond, n near 2); not read from the handbook's table (fudge register, giant colourants)"}},
    })
    if substances is not None:
        assert not any(s.get("id") in ("ph3", "p2h4") for s in substances)
        substances.append({
            "id": "ph3",
            "formula": {"p": 1, "h": 3},
            "names": {"physics": "phosphine", "plain": "phosphine", "story": "phosphine"},
            "phases": {"boiling_point_k": val(185.4, "K", "crc-ph3", U, note="at one atmosphere")},
        })
        substances.append({
            "id": "p2h4",
            "formula": {"p": 2, "h": 4},
            "names": {"physics": "diphosphine (P2H4)", "plain": "phosphorus haze", "story": "phosphorus haze"},
            "phases": {"density_solid": val(1010.0, "kg m-3", "crc-ph3", U, note="the liquid's density, standing in for the solid")},
            "optical": {"refractive_index": {
                "lambda_nm": P2H4_NM, "n": P2H4_N, "k": P2H4_K, "src": "sanzrequena2019", "check": E,
                "note": "n 1.74 at 195 K (Wohlfarth 2008, as Sromovsky et al. 2019 quote it); k as Sanz-Requena et al. 2019 retrieve it for Saturn's upper tropospheric haze (table 3, region 1, 60 N; their n held at 1.43, their radius 0.15 um), the haze diphosphine is the leading candidate for; diphosphine's own k is not measured (fudge register, giant colourants)"}},
        })
    for s in substances or []:
        if s.get("id") in VISIBLE_CLEAR:
            src, note = VISIBLE_CLEAR[s["id"]]
            s.setdefault("optical", {})["visible_clear"] = {"v": True, "src": src, "check": U, "note": note}
