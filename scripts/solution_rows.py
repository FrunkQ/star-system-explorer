"""Sea mixtures (step 1 of the phase unification, thread "Check water-ammonia seas
work"): solutions on the mixtures table, read by the one substance door
(crates/sse-reference/src/substance.rs) for where a mixed sea starts to freeze.

Each row's `solution` block names its solvent (a substance row) and its solute
(a substance row, or a key with its own molar mass), the solute's van 't Hoff
factor and osmotic coefficient for the ideal-solution law, and, where it was
measured, the liquidus as freezing-point depression against solute mass
fraction, and the eutectic. Depressions are kept relative to the pure solvent so
the door lowers the solvent's own melting line at the sea's pressure.

Liquidus rows: CRC Handbook of Chemistry and Physics, "Concentrative properties of
aqueous solutions" (after Wolf 1966), read on 10 Dec 2026 from a copy of the table.
Ammonia-water eutectic (ice + ammonia dihydrate, the peritectic Marion et al. call it):
176.2 K at 28.4 mol/kg NH3 (Kargel et al. 1991 as quoted by Marion et al. 2012),
which is 32.6 % NH3 by mass. Unverified until the citation check reads the sources.
"""

SOURCES = {
    "crc-concentrative": ("CRC Handbook of Chemistry and Physics, 'Concentrative properties of aqueous solutions: density, refractive index, freezing point depression, and viscosity' (after Wolf, A. V. 1966, Aqueous Solutions and Body Fluids, Hoeber); freezing point depression against mass percent for ammonia and sodium chloride", None, None, "unverified"),
    "marion2012": ("Marion, G. M., Kargel, J. S., Catling, D. C. and Lunine, J. I. 2012, Icarus 220, 932: modeling ammonia-ammonium aqueous chemistries in the Solar System's icy bodies; the ice and ammonia dihydrate peritectic at 176.2 K with 28.4 mol/kg NH3 (Kargel et al. 1991)", "10.1016/j.icarus.2012.06.016", None, "unverified"),
    "robinson-stokes1959": ("Robinson, R. A. and Stokes, R. H. 1959, Electrolyte Solutions, 2nd edn, Butterworths, appendix 8.10 (osmotic coefficient of NaCl about 0.93 near 2 mol/kg)", None, None, "unverified"),
}

T_PURE = 273.15  # the table's pure water at 1 atm, from which it lists depressions
NH3_KG_MOL = 0.017031
NACL_KG_MOL = 0.05844

# (mass percent, freezing point depression in K)
NH3 = [(0.5, 0.55), (1, 1.14), (2, 2.32), (3, 3.53), (4, 4.78), (5, 6.08), (6, 7.43), (7, 8.95), (8, 10.34), (9, 11.90),
       (10, 13.55), (12, 17.13), (14, 21.13), (16, 25.63), (18, 30.70), (20, 36.42), (22, 43.36), (24, 51.38), (26, 60.77),
       (28, 71.66), (30, 84.06)]
NACL = [(0.5, 0.30), (1, 0.59), (2, 1.19), (3, 1.79), (4, 2.41), (5, 3.05), (6, 3.70), (7, 4.38), (8, 5.08), (9, 5.81),
        (10, 6.56), (12, 8.18), (14, 9.94), (16, 11.89), (18, 14.04), (20, 16.46), (22, 19.18)]

NH3_EUTECTIC_K = 176.2
NH3_EUTECTIC_MOLAL = 28.4


def _liquidus(rows):
    return {
        "kind": "table", "columns": ["solute_mass_fraction", "depression_k"], "units": ["1", "K"],
        "rows": [[0.0, 0.0]] + [[round(p / 100.0, 4), d] for p, d in rows],
        "src": "crc-concentrative", "check": "unverified",
        "note": "freezing point depression below the pure solvent's melting point, at 1 atm",
    }


def apply(mixtures, val):
    """Append the solution rows."""
    U = "unverified"
    w_e = NH3_EUTECTIC_MOLAL * NH3_KG_MOL / (1.0 + NH3_EUTECTIC_MOLAL * NH3_KG_MOL)
    rows = [
        {
            "id": "water-ammonia", "names": {"physics": "aqueous ammonia (H2O-NH3 solution)", "plain": "water-ammonia", "story": "ammonia water"},
            "recipe": {}, "by": "mass",
            "note": "ammonia keeps water liquid far below 273 K; an icy moon's or a cold world's sea can be this",
            "solution": {
                "solvent": "h2o", "solute": "nh3",
                "ions": val(1.0, "1", "crc-concentrative", U, note="a weak base: hardly splits"),
                "osmotic": val(1.0, "1", "crc-concentrative", U, note="ideal where the measured liquidus does not reach (several solutes at once)"),
                "liquidus": _liquidus(NH3),
                "eutectic": {
                    "solute_mass_fraction": val(round(w_e, 4), "1", "marion2012", U, note="28.4 mol/kg NH3"),
                    "depression_k": val(round(T_PURE - NH3_EUTECTIC_K, 2), "K", "marion2012", U, note="176.2 K: ice and ammonia dihydrate freeze together"),
                    "src": "marion2012",
                },
            },
        },
        {
            "id": "salt-water", "names": {"physics": "sodium chloride brine", "plain": "salt water", "story": "brine"},
            "recipe": {}, "by": "mass",
            "note": "Earth's sea is about 3.5 % salt by mass and freezes near 271 K",
            "solution": {
                "solvent": "h2o", "solute": "nacl",
                "solute_molar_kg": val(NACL_KG_MOL, "kg mol-1", "crc-handbook", U, note="NaCl"),
                "ions": val(2.0, "1", "robinson-stokes1959", U, note="Na+ and Cl-"),
                "osmotic": val(0.93, "1", "robinson-stokes1959", U, note="near 2 mol/kg"),
                "liquidus": _liquidus(NACL),
            },
        },
    ]
    for r in rows:
        assert all(x["id"] != r["id"] for x in mixtures), r["id"]
        mixtures.append(r)
