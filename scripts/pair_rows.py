"""Heat taken by gas molecules in pairs, as they collide (package AG1).

Nitrogen and hydrogen have no bands of their own in the infrared, but two molecules
colliding do. It is what warms Titan. HITRAN's collision-induced absorption section gives
each pair's coefficient, line by line, in cm5 per molecule squared; this keeps ten bands of
it at four temperatures, on the gas's own row as `optical.absorption` of kind `pair`, the
shape sse-light reads.

The rows are in handover/packages/AG1-data/pairs.csv, made from HITRAN's files by

    python3 scripts/pair_rows.py --from <folder of .cia files>

A band's number is the square of the mean root of the coefficient over it, weighed by a
black body's light: the mean that gets the depth of a band part clear and part shut most
nearly right. A temperature HITRAN does not reach takes its nearest.
"""
import csv
import math
from pathlib import Path

ROWS = Path(__file__).resolve().parent.parent / "handover/packages/AG1-data/pairs.csv"

SOURCES = {
    "hitran-cia": (
        "Karman, T. et al. 2019, Update of the HITRAN collision-induced absorption section, Icarus 328, 160: "
        "N2-N2 (2021 file), N2-CH4, N2-H2, CO2-H2, CO2-CH4 (2024), H2-CH4 (2011) and H2-H2 (2018, equilibrium hydrogen), CH4-CH4 (2011), "
        "read 27 Dec 2026",
        "10.1016/j.icarus.2019.02.034", "https://hitran.org/cia/", "verified"),
}

# gas, partner, HITRAN's file
PAIRS = [
    ("n2", "n2", "N2-N2_2021.cia"),
    ("n2", "ch4", "N2-CH4_2024.cia"),
    ("n2", "h2", "N2-H2_2024.cia"),
    ("h2", "h2", "H2-H2_eq_2018.cia"),
    ("h2", "ch4", "H2-CH4_eq_2011.cia"),
    ("ch4", "ch4", "CH4-CH4_2011.cia"),
    ("co2", "h2", "CO2-H2_2024.cia"),
    ("co2", "ch4", "CO2-CH4_2024.cia"),
]
# Band middles, cm-1: a band ends half way to the next, the first at none.
MIDDLES = [50.0, 150.0, 250.0, 350.0, 450.0, 550.0, 675.0, 875.0, 1250.0, 2200.0]
T = [50.0, 110.0, 220.0, 400.0]
HC_K = 1.438776877  # cm K, second radiation constant
# Colder than this a black body's light is too blue-poor to weigh the high bands by.
WEIGH_K = 60.0


def edges():
    return [0.0] + [(a + b) / 2 for a, b in zip(MIDDLES, MIDDLES[1:])] + [1.5 * MIDDLES[-1] - 0.5 * MIDDLES[-2]]


def read_cia(path):
    """HITRAN's blocks as {temperature: [(lowest, highest, wavenumbers, coefficients)]}."""
    out = {}
    lines = iter(path.read_text(errors="replace").splitlines())
    for head in lines:
        lo, hi, n, t = head[20:].split()[:4]
        rows = [next(lines).split()[:2] for _ in range(int(n))]
        out.setdefault(float(t), []).append((float(lo), float(hi), [float(r[0]) for r in rows], [max(float(r[1]), 0.0) for r in rows]))
    return out


def at(xs, ys, x):
    from bisect import bisect_right
    if not xs[0] <= x <= xs[-1]:
        return 0.0
    i = min(max(bisect_right(xs, x) - 1, 0), len(xs) - 2)
    return ys[i] + (ys[i + 1] - ys[i]) * (x - xs[i]) / (xs[i + 1] - xs[i])


def banded(path):
    blocks = read_cia(path)
    # Temperatures at which the far infrared, where a pair mostly absorbs, was measured.
    temps = sorted(t for t, b in blocks.items() if any(lo < 300.0 for lo, *_ in b))
    e = edges()

    def row(t):
        out = []
        for lo, hi in zip(e, e[1:]):
            s = w = 0.0
            for k in range(60):
                nu = lo + (hi - lo) * (k + 0.5) / 60
                c = max(at(b[2], b[3], nu) for b in blocks[t])
                g = nu**3 / math.expm1(HC_K * nu / max(t, WEIGH_K))
                s, w = s + g * math.sqrt(c), w + g
            out.append((s / w) ** 2)
        return out

    rows = []
    for t in T:
        i = min(range(len(temps)), key=lambda j: abs(temps[j] - t))
        a, b = (i, i) if temps[i] == t or not temps[0] < t < temps[-1] else ((i, i + 1) if temps[i] < t else (i - 1, i))
        u = 0.0 if a == b else (t - temps[a]) / (temps[b] - temps[a])
        rows.append([x + (y - x) * u for x, y in zip(row(temps[a]), row(temps[b]))])
    return rows


def apply(substances):
    rows = {x["id"]: x for x in substances}
    kept = {}
    for r in csv.reader(ROWS.open()):
        if r and not r[0].startswith("#"):
            kept.setdefault((r[0], r[1]), []).append([float(x) for x in r[2:]])
    for (gas, partner), at_t in kept.items():
        assert [r[0] for r in at_t] == T and all(len(r) == len(MIDDLES) + 1 for r in at_t), (gas, partner)
        rows[gas].setdefault("optical", {}).setdefault("absorption", []).append({
            "id": f"{gas}.pairs-with-{partner}", "kind": "pair", "partner": partner, "averaged": "bands",
            # Wavelengths rise, so the bands run from the shortest.
            "lambda_nm": [float("%.6g" % (1.0e7 / nu)) for nu in reversed(MIDDLES)],
            "k": {"unit": "m5", "v": [list(reversed(r[1:])) for r in at_t]},
            "at_k": T, "valid_k": [T[0], T[-1]], "src": "hitran-cia", "check": "verified",
            "note": "ten bands of HITRAN's collision-induced absorption (scripts/pair_rows.py)",
        })


def main():
    import sys
    if len(sys.argv) != 3 or sys.argv[1] != "--from":
        sys.exit("python3 scripts/pair_rows.py --from <folder of .cia files>")
    out = ["# gas, partner, temperature K, then m5 per molecule squared in bands about these wavenumbers (cm-1): " + " ".join("%g" % x for x in MIDDLES)]
    for gas, partner, name in PAIRS:
        for t, r in zip(T, banded(Path(sys.argv[2]) / name)):
            out.append(",".join([gas, partner, "%g" % t] + ["%.3g" % (x * 1.0e-10) for x in r]))
    ROWS.write_text("\n".join(out) + "\n")


if __name__ == "__main__":
    main()
