"""What high air takes in of its star's light (package HA1), on each gas's own row as
`optical.starlight`, and how much ozone an air with oxygen makes under five kinds of star, on
ozone's row as `made_under`.

`bands`: methane, carbon dioxide and water vapour, in twelve bands from blue to the far end of a
star's heat, each cut in six parts by strength. Made from HITRAN's lines by
handover/packages/HA1-data/star-bands.py; methane bluer than 1,000 nm from its own measured
table, already on the sheet.

`ultraviolet`: ozone in the three bands of ultraviolet the star rows give, and in visible light.
`splits`: what of oxygen's own ultraviolet splits it, in six narrow bands, with what ozone takes
of each: the light that makes ozone, and how deep it gets.
"""
import csv
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "handover/packages/HA1-data"

SOURCES = {
    "hitran-2024-stars": (
        "Gordon, I. E. et al. 2026, The HITRAN2024 molecular spectroscopic database, JQSRT 353, 109807: lines of the "
        "commonest CH4, CO2 and H2O from 1,900 to 12,400 cm-1, read 1 Jan 2027",
        "10.1016/j.jqsrt.2026.109807", "https://hitran.org/lbl/", "verified"),
    "heays2017": (
        "Heays, A. N., Bosman, A. D. and van Dishoeck, E. F. 2017, Photodissociation and photoionisation of atoms and "
        "molecules of astrophysical interest, A&A 602, A105: cross-sections of O2 and O3, read 1 Jan 2027 from the copy "
        "kept with Wogan's photochem models",
        "10.1051/0004-6361/201628742", "https://arxiv.org/abs/1701.04459", "verified"),
    "thuillier2004": (
        "Thuillier, G. et al. 2004, Solar irradiance reference spectra for two solar active levels, Adv. Space Res. 34, "
        "256: the quiet Sun (ATLAS 1), which weighs each band of ultraviolet",
        "10.1016/j.asr.2002.12.004", "https://doi.org/10.1016/j.asr.2002.12.004", "unverified"),
    "kozakis2022": (
        "Kozakis, T., Mendonca, J. M. and Buchhave, L. A. 2022, Is ozone a reliable proxy for molecular oxygen? I, "
        "A&A 665, A156: ozone over each square metre against oxygen under five stars (equation 19, Table 3) and "
        "their ultraviolet where the world gets Earth's light (Table 4)",
        "10.1051/0004-6361/202244164", "https://arxiv.org/abs/2208.09415", "verified"),
}

EDGES_NM = [410.0, 700.0, 850.0, 1000.0, 1150.0, 1300.0, 1500.0, 1850.0, 2150.0, 2600.0, 3100.0, 4000.0, 5200.0]
# How much of a band each of its six parts holds, weakest first.
PARTS = [0.5, 0.2, 0.15, 0.1, 0.04, 0.01]


def parted(k):
    """A band's table in its six parts, each the mean of its stretch of the sorted table."""
    k = sorted(k)
    n = len(k)

    def read(x):
        x = min(max(x * n - 0.5, 0.0), n - 1.0)
        i = min(int(x), n - 2)
        return k[i] + (k[i + 1] - k[i]) * (x - i)

    out, a = [], 0.0
    for part in PARTS:
        out.append(sum(read(a + part * (j + 0.5) / 40) for j in range(40)) / 40)
        a += part
    return out


def read(name):
    return [r for r in csv.reader((DATA / name).open()) if r and not r[0].startswith("#")]


def apply(substances):
    rows = {x["id"]: x for x in substances}
    table = next(a for a in rows["ch4"]["optical"]["absorption"] if a["kind"] == "table")
    bands = list(zip(EDGES_NM, EDGES_NM[1:]))
    # Bluer than the lines reach, a gas with no table of its own takes nothing.
    kept = {}
    for gas, a, b, *k in read("star-bands.csv"):
        kept.setdefault(gas, {})[float(a), float(b)] = [float(x) for x in k]
    for a, b in bands:
        if a < 1000.0:
            kept["ch4"][a, b] = [float("%.3g" % v) for v in parted([s for l, s in zip(table["lambda_nm"], table["sigma"]["v"]) if a <= l < b])]
    for gas, at in kept.items():
        rows[gas].setdefault("optical", {})["starlight"] = {
            "kind": "bands", "edges_nm": EDGES_NM, "parts": PARTS,
            "k": {"unit": "m2", "v": [at.get(b, [0.0] * len(PARTS)) for b in bands], "src": "hitran-2024-stars"},
            "src": "hitran-2024-stars", "check": "verified",
            "note": "twelve bands of a star's light, each in six parts by strength, in air of 3 hPa (handover/packages/HA1-data/star-bands.py)",
        }
    uv = [[float(x) for x in r[1:]] for r in read("ozone.csv") if r[0] == "o3"]
    splits = [[float(x) for x in r[1:]] for r in read("ozone.csv") if r[0] == "o2"]
    stars = [[float(x) for x in r[1:]] for r in read("ozone.csv") if r[0] == "star"]
    substances.append({
        "id": "o3", "formula": {"o": 3}, "names": {"physics": "ozone", "plain": "ozone", "story": "ozone"},
        "optical": {"starlight": {
            "kind": "ultraviolet", "bands_nm": [r[:2] for r in uv], "k": {"unit": "m2", "v": [r[2] for r in uv], "src": "heays2017"},
            "middle_nm": [r[3] for r in uv],
            "src": "heays2017", "also": ["thuillier2004"], "check": "verified",
            "note": "mean over each band as the quiet Sun shines in it",
        }},
        "made_under": {
            "star_k": [r[0] for r in stars], "src": "kozakis2022",
            "column": {"unit": "m-2", "v": [[float("%.4g" % (x * 1.0e4)) for x in r[1:7]] for r in stars], "src": "kozakis2022",
                       "note": "a to f of a x^5 + b x^4 + c x^3 + d x^2 + e x + f, x the base-10 logarithm of oxygen's share of the air"},
            "ultraviolet": {"unit": "1", "v": [r[7:10] for r in stars], "src": "kozakis2022",
                            "note": "share of the star's light in each of ozone's three bands of ultraviolet, shortest first"},
            "src": "kozakis2022", "check": "verified",
        },
    })
    rows["o2"].setdefault("optical", {})["starlight"] = {
        "kind": "splits", "lambda_nm": [r[0] for r in splits],
        "k": {"unit": "m2", "v": [r[1] for r in splits], "src": "heays2017"}, "shade": {"unit": "m2", "v": [r[2] for r in splits], "src": "heays2017"},
        "weight": {"unit": "1", "v": [r[3] for r in splits], "src": "heays2017"},
        "src": "heays2017", "also": ["thuillier2004"], "check": "verified",
        "note": "what oxygen takes of the light that splits it, what ozone takes of the same light, and the splitting each band does in clear sky against the strongest",
    }
