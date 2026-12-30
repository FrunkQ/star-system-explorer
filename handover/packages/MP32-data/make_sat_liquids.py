"""Make sat-liquids.csv: saturated-liquid density, viscosity and surface tension
of the sea liquids, read through CoolProp (open-source implementation of the
reference correlations NIST's WebBook uses). Run on a machine with CoolProp
installed; the sheet builder reads only the CSV, never CoolProp.

    python make_sat_liquids.py > sat-liquids.csv

Temperatures run from the triple point to 0.95 of the critical temperature in
eight equal steps (nine rows a fluid). Values are printed to 6 significant
figures. The correlation behind each column is named per fluid by CoolProp's
BibTeX keys, written into the CSV's first comment lines.
"""
import math

import CoolProp
import CoolProp.CoolProp as CP

FLUIDS = [("h2o", "Water"), ("ch4", "Methane"), ("c2h6", "Ethane"), ("nh3", "Ammonia"),
          ("n2", "Nitrogen"), ("he", "Helium"), ("co2", "CarbonDioxide"), ("ar", "Argon"),
          ("c3h8", "Propane"), ("so2", "SulfurDioxide")]
STEPS = 8
# CoolProp has no viscosity for sulphur dioxide. The VDI Heat Atlas (2010, part D3.1) gives the saturated liquid's by
# the PPDS9 equation; these are its coefficients A to E as the library chemicals 1.5.2 carries them. Perry's Chemical
# Engineers' Handbook (8th ed., table 2-313) agrees within 5 % over its range, 225 to 400 K.
PPDS9 = {"so2": (11.30591, 4.76771, 588.187, -978.88, 0.00000014)}


def ppds9(t, a, b, c, d, e):
    """Pa s: E exp(A X^(1/3) + B X^(4/3)) with X = (C - T) / (T - D)."""
    x = (c - t) / (t - d)
    return e * math.exp(a * x ** (1 / 3) + b * x ** (4 / 3))


def g(x):
    return float("%.6g" % x)


print("# CoolProp %s; columns: substance,t_k,p_pa,density_kg_m3,viscosity_pa_s,surface_tension_n_m" % CoolProp.__version__)
for sid, f in FLUIDS:
    keys = [CP.get_BibTeXKey(f, k) for k in ("EOS", "VISCOSITY", "SURFACE_TENSION")]
    if sid in PPDS9:
        keys[1] = "VDI-PPDS9"
    print("# %s %s eos=%s viscosity=%s surface_tension=%s t_triple=%s t_crit=%s" % (
        sid, f, keys[0], keys[1], keys[2], g(CP.PropsSI("Ttriple", f)), g(CP.PropsSI("Tcrit", f))))
print("substance,t_k,p_pa,density_kg_m3,viscosity_pa_s,surface_tension_n_m")
for sid, f in FLUIDS:
    t0, tc = CP.PropsSI("Ttriple", f), CP.PropsSI("Tcrit", f)
    t0 = max(t0, CP.PropsSI("Tmin", f))
    for i in range(STEPS + 1):
        t = round(t0 + (0.95 * tc - t0) * i / STEPS, 2)
        if i == 0:
            t = round(t0 + 0.005, 2)  # just above the triple point, inside every correlation's range
        row = [ppds9(t, *PPDS9[sid]) if k == "V" and sid in PPDS9 else CP.PropsSI(k, "T", t, "Q", 0, f)
               for k in ("P", "D", "V", "I")]
        print(",".join([sid, repr(t)] + [repr(g(x)) for x in row]))
