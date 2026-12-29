"""Heat taken by gases with lines of their own: ammonia, carbon monoxide, sulphur dioxide
and hydrogen sulphide (package AG1).

HITRAN gives each line's strength and width. A band of many lines shuts by two numbers
(Malkmus 1967): `k`, what a molecule takes on the mean where the gas is thin, and `width`,
how much of the band its lines cover for each pascal of air that broadens them. This keeps
both in the ten bands of scripts/pair_rows.py at five temperatures, on the gas's own row as
`optical.absorption` of kind `lines`.

The rows are in handover/packages/AG1-data/lines.csv, made from HITRAN's files by

    python3 scripts/line_rows.py --from <folder>

where the folder has, for each gas, `<gas>.lines` (nu,sw,elower,gamma_air,n_air up to 2,700
cm-1, from https://hitran.org/lbl/) and `<gas>.q`, its partition sums.

A band here is wide, and its lines crowd in parts of it. So each 25 cm-1 is worked out by
itself and their light let through is averaged as a black body shines. `k` is the plain mean,
right where the gas is thin; `width` is what best matches that average from there to thick and
from 0.1 to 10 bar.

HITRAN's lines are for air near room temperature and leave out the faint ones that shine
only in hot gas: past about 500 K the rows let out too much heat. Widths are for air, not
for the gas's own molecules.
"""
import csv
import math
from pathlib import Path

from pair_rows import HC_K, MIDDLES, WEIGH_K, edges

ROWS = Path(__file__).resolve().parent.parent / "handover/packages/AG1-data/lines.csv"

SOURCES = {
    "hitran-2024": (
        "Gordon, I. E. et al. 2026, The HITRAN2024 molecular spectroscopic database, JQSRT 353, 109807: lines of the "
        "commonest NH3, CO, SO2 and H2S up to 2,700 cm-1, read 28 Dec 2026",
        "10.1016/j.jqsrt.2026.109807", "https://hitran.org/lbl/", "verified"),
}

GASES = ["nh3", "co", "so2", "h2s"]
T = [110.0, 220.0, 300.0, 400.0, 600.0]
REF_K = 296.0
ATM_PA = 101325.0
STEP = 25.0  # cm-1
TRUST_K = 500.0


def shut(k, width_pa, u, p):
    """Depth of a band of random lines (Malkmus 1967)."""
    w = width_pa * p
    return 0.5 * w * (math.sqrt(1.0 + 4.0 * k * u / w) - 1.0) if w > 0.0 else 0.0


def parts(lines, q, t):
    """Mean strength and width of each 25 cm-1, {index: (k, width per Pa)}."""
    sums = {}
    scale = q[int(REF_K)] / q[int(t)]
    for nu, s, low, gamma, n in lines:
        s *= scale * math.exp(-HC_K * low * (1 / t - 1 / REF_K)) * math.expm1(-HC_K * nu / t) / math.expm1(-HC_K * nu / REF_K)
        a = gamma * (REF_K / t) ** n / ATM_PA
        got = sums.setdefault(int(nu / STEP), [0.0, 0.0])
        got[0] += s
        got[1] += math.sqrt(s * a)
    # cm2 to m2; the width is what a crowd of strong lines asks of Malkmus's law.
    return {i: (s / STEP * 1.0e-4, 4.0 * r * r / (s * STEP)) for i, (s, r) in sums.items() if s > 0.0}


def fit(at, lo, hi, t):
    """The two numbers of a wide band, from its parts' light let through."""
    each = []
    n = max(round((hi - lo) / (STEP / 5)), 1)
    for j in range(n):
        nu = lo + (hi - lo) * (j + 0.5) / n
        each.append((nu**3 / math.expm1(HC_K * nu / max(t, WEIGH_K)), at.get(int(nu / STEP), (0.0, 0.0))))
    whole = sum(g for g, _ in each)
    crowd = {}
    for g, kw in each:
        crowd[kw] = crowd.get(kw, 0.0) + g / whole
    mean = sum(g * k for (k, _), g in crowd.items())
    # Less than this and a whole Venus of it would not shut the band.
    if mean < 1.0e-32:
        return 0.0, 0.0
    grid = [(10.0 ** (e / 2.0) / mean, p) for e in range(-2, 13) for p in (1.0e4, 1.0e5, 1.0e6)]
    # How deep the band is as a whole. Where it lets heat out from goes by that
    # depth's logarithm, so that is what is matched, down to a last thousandth.
    true = [-math.log(max(sum(g * math.exp(-shut(k, w, u, p)) for (k, w), g in crowd.items()), 1.0e-3)) for u, p in grid]
    seen = [(u, p, x) for (u, p), x in zip(grid, true) if 0.1 < x < 6.9]
    # Never more than thin: its lines never crowd.
    if not seen:
        return mean, 1.0

    def miss(w):
        return sum(math.log(shut(mean, w, u, p) / x) ** 2 for u, p, x in seen)

    y, reach = -5.0, 3.0
    while reach > 0.004:
        y = min((miss(10.0 ** (y + b * reach / 4)), y + b * reach / 4) for b in range(-4, 5))[1]
        reach /= 2.0
    return mean, 10.0**y


def banded(folder, gas):
    q = {int(a): float(b) for a, b in (r.split() for r in (folder / f"{gas}.q").read_text().splitlines() if r.strip())}
    # A line without a number for its width's fall takes the usual half.
    lines = [tuple(float(x) if x not in ("#", "") else 0.5 for x in r) for r in csv.reader((folder / f"{gas}.lines").open())]
    e = edges()
    out = []
    for t in T:
        at = parts(lines, q, t)
        out.append([fit(at, lo, hi, t) for lo, hi in zip(e, e[1:])])
    return out


def apply(substances):
    rows = {x["id"]: x for x in substances}
    kept = {}
    for r in csv.reader(ROWS.open()):
        if r and not r[0].startswith("#"):
            kept.setdefault(r[0], {}).setdefault(r[1], []).append([float(x) for x in r[2:]])
    for gas, both in kept.items():
        for at_t in both.values():
            assert [r[0] for r in at_t] == T and all(len(r) == len(MIDDLES) + 1 for r in at_t), gas
        rows[gas].setdefault("optical", {}).setdefault("absorption", []).append({
            "id": f"{gas}.lines", "kind": "lines", "averaged": "bands",
            # Wavelengths rise, so the bands run from the shortest.
            "lambda_nm": [float("%.6g" % (1.0e7 / nu)) for nu in reversed(MIDDLES)],
            "k": {"unit": "m2", "v": [list(reversed(r[1:])) for r in both["k"]]},
            "width": {"unit": "Pa^-1", "v": [list(reversed(r[1:])) for r in both["width"]]},
            "at_k": T, "valid_k": [T[0], TRUST_K], "src": "hitran-2024", "check": "verified",
            "note": "two numbers for each of ten bands, from HITRAN's lines (scripts/line_rows.py); uncertain past 500 K, where hot lines are missing",
        })


def main():
    import sys
    if len(sys.argv) != 3 or sys.argv[1] != "--from":
        sys.exit("python3 scripts/line_rows.py --from <folder of HITRAN lines>")
    out = ["# gas, number, temperature K, then k (m2 per molecule) or width (per Pa) in bands about these wavenumbers (cm-1): " + " ".join("%g" % x for x in MIDDLES)]
    for gas in GASES:
        rows = banded(Path(sys.argv[2]), gas)
        for i, name in enumerate(("k", "width")):
            for t, r in zip(T, rows):
                out.append(",".join([gas, name, "%g" % t] + ["%.3g" % x[i] for x in r]))
    ROWS.write_text("\n".join(out) + "\n")


if __name__ == "__main__":
    main()
