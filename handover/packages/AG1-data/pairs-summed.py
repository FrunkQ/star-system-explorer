"""How warm pairs of molecules keep a world, HITRAN's whole curves summed colour by colour.

The check the ten bands of `crates/sse-air/src/pairs.rs` are held to (its test
`pairs_of_molecules_hold_heat_in`). An air on its own adiabat under still air at the skin
temperature, 40 layers, 2 cm-1 steps to 3,000 cm-1, the slant path 1.66; the ground is as
warm as it must be for the heat that gets out to equal what the bare ground would give off.
Needs numpy and HITRAN's .cia files (https://hitran.org/cia/):

    python3 handover/packages/AG1-data/pairs-summed.py <folder of .cia files>
"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "scripts"))
from pair_rows import PAIRS, read_cia  # noqa: E402

H, C, K, NA, SB = 6.62607015e-34, 2.99792458e8, 1.380649e-23, 6.02214076e23, 5.670374e-8
KG = {"n2": 0.0280134, "ch4": 0.0160425, "h2": 0.00201588, "co2": 0.0440095}
NU = np.arange(1.0, 3000.0, 2.0)


def curves(folder):
    out = []
    for a, b, name in PAIRS:
        blocks = read_cia(Path(folder) / name)
        ts = sorted(t for t, bl in blocks.items() if t <= 1000 and any(lo < 300 for lo, *_ in bl))
        rows = [np.max([np.interp(NU, x, y, left=0, right=0) for _, _, x, y in blocks[t]], axis=0) for t in ts]
        out.append((a, b, np.log(ts), np.log(np.array(rows) + 1e-60)))
    return out


def take(ts, rows, t):
    x = np.clip(np.log(t), ts[0], ts[-1])
    i = min(max(int(np.searchsorted(ts, x)) - 1, 0), len(ts) - 2)
    u = (x - ts[i]) / (ts[i + 1] - ts[i])
    return np.exp(rows[i] * (1 - u) + rows[i + 1] * u)


def glow(t):
    return 400 * np.pi * H * C * C * (NU * 100) ** 3 / np.expm1(H * C * NU * 100 / (K * t))


def gets_out(pairs, air, ground, bare, pa, g, n=40):
    heat = sum(x * (34 if a == "ch4" else 29.1) for a, x in air.items())
    kg = sum(KG[a] * x for a, x in air.items()) / NA
    edge = pa * np.linspace(0, 1, n + 1) ** 2
    mid, dp = (edge[1:] + edge[:-1]) / 2, np.diff(edge)
    t = np.maximum(ground * (mid / pa) ** (8.314 / heat), bare * 2**-0.25)
    tau = np.zeros((n, len(NU)))
    for i in range(n):
        dense = mid[i] / (K * t[i])
        dz = dp[i] / (dense * kg * g)
        for a, b, ts, rows in pairs:
            if a in air and b in air:
                tau[i] += take(ts, rows, t[i]) * 1e-10 * air[a] * air[b] * dense**2 * dz
    clear = np.exp(-1.66 * np.vstack([np.zeros(len(NU)), np.cumsum(tau, 0)]))
    out = glow(ground) @ clear[-1] + sum(glow(t[i]) @ (clear[i] - clear[i + 1]) for i in range(n))
    return out + SB * ground**4 - glow(ground).sum()


def ground(pairs, air, bare, pa, g):
    lo, hi = bare, bare * max(1.01, 1.2 * (pa / 1e3) ** 0.29)
    for _ in range(24):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if gets_out(pairs, air, mid, bare, pa, g) < SB * bare**4 else (lo, mid)
    return lo


if __name__ == "__main__":
    P = curves(sys.argv[1])
    for air, bare, pa, g in [
        ({"n2": 0.984, "ch4": 0.015, "h2": 0.001}, 82.0, 1.467e5, 1.352),
        ({"n2": 1.0}, 85.0, 3e5, 9.8),
        ({"n2": 1.0}, 150.0, 3e6, 9.8),
        ({"n2": 0.9, "h2": 0.1}, 160.0, 1e6, 9.8),
        ({"h2": 1.0}, 163.0, 1e6, 17.0),
    ]:
        print(air, bare, "K bare,", pa, "Pa:", round(ground(P, air, bare, pa, g), 1), "K")
