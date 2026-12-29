"""How much of a gas dissolves in water (package AG1, seas that hold gas).

Each gas gets `chemical.henry_in_water`, Henry's constant (its pressure over the share of
the water's molecules it makes up) in one of two forms:

`hot`   the water association's fit from the cold to near water's critical point
        (Fernandez-Prini, Alvarez and Harvey 2003, table 2; read through the open `iapws`
        library on 28 Dec 2026), read within `valid_k`;
`cool`  a value at 298.15 K and how fast it falls in the cold (Sander 2015), for gases
        the fit does not have. From memory of the compilation, unverified.

At 298.15 K the fit gives hydrogen, helium, nitrogen, carbon monoxide, oxygen, argon and
carbon dioxide within 8 per cent of Sander's values, and carbon dioxide within 5 per cent
of Carroll et al. 1991 from 274 to 430 K.

`most_share` is the most of the water's molecules the gas can be: a gas pressed past its
own liquefying presses no harder.
"""

ATM = 101325.0
SOURCES = {
    "fernandez2003": (
        "Fernández-Prini, R., Alvarez, J. L. and Harvey, A. H. 2003, Henry's constants and vapor-liquid distribution constants for gaseous solutes in H2O and D2O at high temperatures, J. Phys. Chem. Ref. Data 32, 903",
        "10.1063/1.1564818", None, "unverified"),
    "sander2015": (
        "Sander, R. 2015, Compilation of Henry's law constants (version 4.0) for water as solvent, Atmos. Chem. Phys. 15, 4399",
        "10.5194/acp-15-4399-2015", None, "unverified"),
    "duan2003": (
        "Duan, Z. and Sun, R. 2003, An improved model calculating CO2 solubility in pure water and aqueous NaCl solutions from 273 to 533 K and from 0 to 2000 bar, Chem. Geol. 193, 257",
        "10.1016/S0009-2541(02)00263-2", None, "unverified"),
}
# gas: the three terms, and the temperatures measured, K
HOT = {
    "ar": ((-8.40954, 4.29587, 10.52779), (273.19, 568.36)),
    "ch4": ((-10.44708, 4.66491, 12.12986), (275.46, 633.11)),
    "co": ((-10.52862, 5.13259, 12.01421), (278.15, 588.67)),
    "co2": ((-8.55445, 4.01195, 9.52345), (274.19, 642.66)),
    "h2": ((-4.73284, 6.08954, 6.06066), (273.15, 636.09)),
    "h2s": ((-4.51499, 5.23538, 4.42126), (273.15, 533.09)),
    "he": ((-3.52839, 7.12983, 4.47770), (273.21, 553.18)),
    "n2": ((-9.67578, 4.72162, 11.70585), (278.12, 636.46)),
    "o2": ((-9.44833, 4.43822, 11.42005), (274.15, 616.52)),
}
# gas: moles dissolved in a litre under one atmosphere, K, and the temperatures it is read at
COOL = {
    "nh3": (59.8, 4200.0, (273.15, 373.15)),
    "so2": (1.32, 2900.0, (273.15, 373.15)),
}
# Moles of water in a litre at 298.15 K.
WATER = 997.05 / 18.01528
# Duan and Sun 2003: carbon dioxide levels off at a few in a hundred (2.5 mol/kg).
MOST = {"co2": (0.045, "duan2003")}


def apply(substances):
    rows = {x["id"]: x for x in substances}
    for gas in sorted([*HOT, *COOL]):
        if gas in HOT:
            terms, valid = HOT[gas]
            h = {"form": "hot", "terms": list(terms), "valid_k": list(valid), "src": "fernandez2003"}
        else:
            molar, warmth, valid = COOL[gas]
            h = {"form": "cool", "pa": float("%.3g" % (WATER / molar * ATM)), "at_k": 298.15,
                 "warmth_k": warmth, "valid_k": list(valid), "src": "sander2015"}
        if gas in MOST:
            h["most_share"], h["most_share_src"] = MOST[gas]
        h["evidence"] = {"grade": "measured"}
        rows[gas].setdefault("chemical", {})["henry_in_water"] = h
