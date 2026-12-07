"""Heat capacities of gases and the sulphuric acid row (package VC1, track RC: the air's
own heat capacity for every dry adiabat, and sulphuric acid as a cloud that condenses).

Every gas the climate mixes into an air gets `thermal.cp_ideal_gas`: Cp of the ideal gas
in J mol-1 K-1 from 100 to 1000 K, read from the NIST-JANAF tables (Chase 1998) as
printed. The kernel interpolates in T and holds the end rows; a one-atom gas needs no
table (Cp = 5/2 R, which JANAF prints for every noble gas). The dry adiabat cools air by
g / cp, so cp sets how fast an air cools with height: a carbon dioxide air at Venus's
surface takes about 50 J/mol/K, not the 29 of a two-atom gas.

The sulphuric acid row is worked out from JANAF H-075 (crystal and liquid) and H-076
(gas), so no per-kilogram number is typed:
  triple_point_k       the crystal to liquid transition row, 283.456 K.
  latent_vaporisation  delta-f H(gas) - delta-f H(liquid) at 298.15 K.
  latent_fusion        the step in H - H(298.15) between the two transition rows.
  triple_point_pa      the liquid's vapour pressure at 298.15 K, exp(-(delta-f G(gas) -
                       delta-f G(liquid)) / RT) bar, carried to the triple point with the
                       latent heat above (Clausius-Clapeyron).
The vapour curve below the triple point is the solid's, latent heat vaporisation plus
fusion. Read 7 Dec 2026 from the fetched text, so all are unverified until checked
against the tables themselves.
"""

R = 8.314462618  # J mol-1 K-1 (CODATA 2018, the sheet's constant)

SOURCES = {
    "nist-janaf-gases": (
        "Chase, M. W. 1998, NIST-JANAF Thermochemical Tables, 4th edition, J. Phys. Chem. Ref. Data Monograph 9: "
        "ideal-gas Cp from 100 to 1000 K for N2 (N-023), O2 (O-029), H2O (H-064), CO2 (C-095), CH4 (C-067), "
        "CO (C-093), H2 (H-050), NH3 (H-083), SO2 (O-034); sulphuric acid crystal and liquid (H-075) and gas (H-076): "
        "transition at 283.456 K, H - H(298.15) -12.727 and -2.016 kJ/mol at the transition, delta-f H -813.989 (liquid) "
        "and -735.129 kJ/mol (gas), delta-f G -689.918 (liquid) and -653.366 kJ/mol (gas) at 298.15 K",
        None, "https://janaf.nist.gov/", "unverified"),
    "crc-h2so4": (
        "Haynes, W. M. (ed.) 2016, CRC Handbook of Chemistry and Physics, 97th edition, physical constants of "
        "inorganic compounds: sulfuric acid, density 1.8302 g/cm3 at 25 C",
        None, None, "unverified"),
}

T = [100.0, 200.0, 298.15, 400.0, 500.0, 600.0, 700.0, 800.0, 1000.0]
# gas: (JANAF table, Cp at each T above, J/K/mol)
CP = {
    "n2": ("N-023", [29.104, 29.107, 29.124, 29.249, 29.580, 30.110, 30.754, 31.433, 32.697]),
    "o2": ("O-029", [29.106, 29.126, 29.376, 30.106, 31.091, 32.090, 32.981, 33.733, 34.870]),
    "h2o": ("H-064", [33.299, 33.349, 33.590, 34.262, 35.226, 36.325, 37.495, 38.721, 41.268]),
    "co2": ("C-095", [29.208, 32.359, 37.129, 41.325, 44.627, 47.321, 49.564, 51.434, 54.308]),
    "ch4": ("C-067", [33.258, 33.473, 35.639, 40.500, 46.342, 52.227, 57.794, 62.932, 71.795]),
    "co": ("C-093", [29.104, 29.108, 29.142, 29.342, 29.794, 30.443, 31.171, 31.899, 33.183]),
    "h2": ("H-050", [28.154, 27.447, 28.836, 29.181, 29.260, 29.327, 29.441, 29.624, 30.205]),
    "nh3": ("H-083", [33.284, 33.757, 35.652, 38.716, 42.048, 45.293, 48.354, 51.235, 56.491]),
    "so2": ("O-034", [33.526, 36.372, 39.878, 43.493, 46.576, 49.049, 50.961, 52.434, 54.484]),
}
# Sulphuric acid's gas Cp (H-076), 298.15 to 600 K.
H2SO4_CP = [(298.15, 83.761), (400.0, 97.833), (500.0, 108.076), (600.0, 115.661)]

# JANAF H-075 / H-076, kJ/mol.
TM = 283.456
H_CR_AT_TM, H_L_AT_TM = -12.727, -2.016
DFH_L, DFH_G = -813.989, -735.129
DFG_L, DFG_G = -689.918, -653.366


def _cp_table(rows, table):
    assert all(b[0] > a[0] for a, b in zip(rows, rows[1:]))
    # Every Cp lies above the one-atom value and below a generous ceiling (sulphuric acid reaches 14 R).
    assert all(2.5 * R < cp < 20.0 * R for _, cp in rows), table
    return {
        "kind": "table", "columns": ["t_k", "cp"], "units": ["K", "J mol-1 K-1"],
        "rows": [[t, cp] for t, cp in rows],
        "src": "nist-janaf-gases", "check": "unverified",
        "note": "ideal gas at 1 bar, JANAF table %s; interpolate linearly in T, hold the end rows" % table,
    }


def h2so4_row(val):
    """The sulphuric acid substance row (pure acid)."""
    import math
    l_vap = (DFH_G - DFH_L) * 1000.0  # J/mol at 298.15 K
    l_fus = (H_L_AT_TM - H_CR_AT_TM) * 1000.0
    p298 = math.exp(-(DFG_G - DFG_L) * 1000.0 / (R * 298.15)) * 1.0e5
    p_tp = p298 * math.exp(-l_vap / R * (1.0 / TM - 1.0 / 298.15))
    assert 70.0e3 < l_vap < 90.0e3 and 9.0e3 < l_fus < 12.0e3 and 1e-3 < p298 < 0.1 and p_tp < p298
    m_kg = (2 * 1.008 + 32.06 + 4 * 15.999) / 1000.0
    u = "unverified"
    return {
        "id": "h2so4", "formula": {"h": 2, "s": 1, "o": 4},
        "names": {"physics": "sulphuric acid", "plain": "sulphuric acid", "story": "acid"},
        "phases": {
            "triple_point_k": val(TM, "K", "nist-janaf-gases", u, note="crystal to liquid transition, H-075"),
            "triple_point_pa": val(float("%.4g" % p_tp), "Pa", "nist-janaf-gases", u,
                                   note="the liquid's vapour pressure at 298.15 K from delta-f G (gas - liquid), carried down with latent_vaporisation"),
            "latent_vaporisation": val(round(l_vap / m_kg, -2), "J kg-1", "nist-janaf-gases", u, at_k=298.15,
                                       note="%.3f kJ/mol, delta-f H (gas - liquid); falls with temperature (71 kJ/mol by 600 K), so the curve runs a little high in a hot air" % (l_vap / 1000.0)),
            "latent_fusion": val(round(l_fus / m_kg, -2), "J kg-1", "nist-janaf-gases", u, at_k=TM,
                                 note="%.3f kJ/mol" % (l_fus / 1000.0)),
            "vapour_pressure": {"fit": "clausius-clapeyron", "coeffs": [float("%.4g" % p_tp), TM, round(l_vap + l_fus, 1)],
                                "valid_k": [150.0, TM], "src": "nist-janaf-gases", "check": u,
                                "note": "the solid below the triple point: [p_ref Pa, t_ref K, latent heat J/mol] with vaporisation plus fusion"},
            "density_liquid": val(1830.2, "kg m-3", "crc-h2so4", u, at_k=298.15),
        },
        "thermal": {"cp_ideal_gas": _cp_table(H2SO4_CP, "H-076")},
        "optical": {"condensed_colour_rgb": val([0.95, 0.95, 0.97], "1", "fudge-register", "authored",
                                                note="clear droplets scatter white, as water's (Venus's yellow comes from what else the cloud holds)")},
        "note": "pure acid; real cloud droplets are acid in water (75 to 85 wt% on Venus), whose vapour pressure is lower",
    }


def apply(substances, val):
    rows = {x["id"]: x for x in substances}
    for gas, (table, cps) in sorted(CP.items()):
        assert len(cps) == len(T), gas
        rows[gas].setdefault("thermal", {})["cp_ideal_gas"] = _cp_table(list(zip(T, cps)), table)
    assert "h2so4" not in rows
    substances.append(h2so4_row(val))
