"""How warm a gas's own lines keep a world, HITRAN's lines summed one by one.

The check the two numbers a band of `scripts/line_rows.py` are held to (the test
`gases_with_lines_of_their_own_hold_heat_in` in `crates/sse-air`). The same air, layers and
balance as pairs-summed.py beside it, in steps of 0.05 cm-1 to 2,700 cm-1, each line a
Lorentz curve cut 25 cm-1 from its middle and no narrower than two steps. The rest of the
air is oxygen, which takes no heat. Needs numpy and the files line_rows.py reads:

    python3 handover/packages/AG1-data/lines-summed.py <folder of HITRAN lines> [case]
"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "scripts"))
from line_rows import ATM_PA, REF_K  # noqa: E402
from pair_rows import HC_K  # noqa: E402

H, C, K, NA, SB = 6.62607015e-34, 2.99792458e8, 1.380649e-23, 6.02214076e23, 5.670374e-8
KG = {"nh3": 0.0170305, "co": 0.0280101, "so2": 0.0640638, "h2s": 0.0340809, "o2": 0.0319988}
HEAT = {"nh3": 35.1, "co": 29.1, "so2": 39.9, "h2s": 34.2, "o2": 29.4}
D = 0.05
NU = np.arange(D, 2700.0, D)
LAYERS = 16


def read(folder, gas):
    rows = np.nan_to_num(np.genfromtxt(Path(folder) / f"{gas}.lines", delimiter=","), nan=0.5)
    q = {int(a): float(b) for a, b in (r.split() for r in (Path(folder) / f"{gas}.q").read_text().splitlines() if r.strip())}
    return rows, q


def curve(lines, t, p):
    """What a molecule takes at each colour, cm2."""
    (nu, s, low, gamma, n), q = lines[0].T, lines[1]
    s = s * q[int(REF_K)] / np.interp(t, list(q), list(q.values())) * np.exp(-HC_K * low * (1 / t - 1 / REF_K))
    s = s * np.expm1(-HC_K * nu / t) / np.expm1(-HC_K * nu / REF_K)
    keep = s > s.max() * 1e-6
    a = np.maximum(gamma * (REF_K / t) ** n * p / ATM_PA, 2 * D)
    out, wing = np.zeros_like(NU), int(25 / D)
    for v, x, w in zip(nu[keep], s[keep], a[keep]):
        m = int(v / D)
        i, j = max(m - wing, 0), min(m + wing, len(NU))
        out[i:j] += x * w / np.pi / ((NU[i:j] - v) ** 2 + w * w)
    return out


def glow(t):
    return 100 * D * 2 * np.pi * H * C * C * (NU * 100) ** 3 / np.expm1(H * C * NU * 100 / (K * t))


def ground(lines, gas, share, bare, pa, g):
    heat = share * HEAT[gas] + (1 - share) * HEAT["o2"]
    kg = (share * KG[gas] + (1 - share) * KG["o2"]) / NA
    edge = pa * np.linspace(0, 1, LAYERS + 1) ** 2
    mid, dp = (edge[1:] + edge[:-1]) / 2, np.diff(edge)
    at = bare * 1.2
    for _ in range(3):
        # The curves at the warmth so far, then the warmth under those curves.
        layers = lambda t: np.maximum(t * (mid / pa) ** (8.314 / heat), bare * 2**-0.25)
        tau = [curve(lines, t, p) * 1e-4 * share * x / (kg * g) for t, p, x in zip(layers(at), mid, dp)]
        clear = np.exp(-1.66 * np.vstack([np.zeros(len(NU)), np.cumsum(tau, 0)]))
        lo, hi = bare, bare * 4
        for _ in range(16):
            m = (lo + hi) / 2
            t = layers(m)
            out = glow(m) @ clear[-1] + sum(glow(t[i]) @ (clear[i] - clear[i + 1]) for i in range(LAYERS))
            lo, hi = (m, hi) if out + SB * m**4 - glow(m).sum() < SB * bare**4 else (lo, m)
        was, at = at, lo
        if abs(at - was) < 1.0:
            break
    return at


CASES = [
    ("nh3", 1e-5, 255.0, 1e5, 9.8),
    ("nh3", 1e-3, 255.0, 1e5, 9.8),
    ("nh3", 1e-1, 200.0, 1e5, 9.8),
    ("co", 1.0, 255.0, 1e6, 9.8),
    ("so2", 1e-4, 255.0, 1e5, 9.8),
    ("so2", 1e-1, 255.0, 1e4, 3.7),
    ("h2s", 1e-2, 255.0, 1e5, 9.8),
]
if __name__ == "__main__":
    for i, (gas, share, bare, pa, g) in enumerate(CASES):
        if len(sys.argv) < 3 or int(sys.argv[2]) == i:
            print(gas, share, bare, "K bare,", pa, "Pa,", g, "m/s2:", round(ground(read(sys.argv[1], gas), gas, share, bare, pa, g), 1), "K", flush=True)
