"""How much of a star's light methane, carbon dioxide and water vapour take in, from HITRAN's lines.

Writes star-bands.csv beside it, which `scripts/starlight_rows.py` puts on the data sheet:

    python3 handover/packages/HA1-data/star-bands.py <folder of HITRAN lines>

The folder has `<gas>_<first wavenumber>.csv` for ch4, co2 and h2o (nu,sw,gamma_air,gamma_self,
n_air,elower of the commonest kind of each, 1,900 to 12,400 cm-1, from https://hitran.org/lbl/).

Each line is a Voigt curve in air of 3 hPa, where starlight warms the high air of the worlds
measured, laid every 0.001 cm-1 and cut 10 cm-1 from its middle. In each band what a molecule
takes is put in order, weakest first, and averaged over six parts of the band: a band's few
strong lines are used up high above the many weak ones. Needs numpy and scipy.
"""
import glob
import sys
from pathlib import Path

import numpy as np
from scipy.signal import oaconvolve
from scipy.special import wofz

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "scripts"))
from pair_rows import HC_K  # noqa: E402
from starlight_rows import EDGES_NM, PARTS  # noqa: E402

AT_PA = 300.0
# gas: kelvin it is worked out at, grams a mole, how its partition sum grows with warmth,
# and its low vibrations (cm-1, how many of each).
GASES = {
    "ch4": (150.0, 16.0313, 1.5, ()),
    "co2": (200.0, 43.9898, 1.0, ((667.4, 2), (1333.0, 1), (2349.0, 1))),
    "h2o": (220.0, 18.0106, 1.5, ()),
}
LOW, HIGH, STEP, WING, SLAB = 1900, 12400, 0.001, 10.0, 250
REF_K, ATM_PA = 296.0, 101325.0
AMU, K_B, C = 1.66053907e-27, 1.380649e-23, 2.99792458e8


def vibrating(modes, t):
    return np.prod([(1.0 - np.exp(-HC_K * nu / t)) ** -n for nu, n in modes])


def spectrum(folder, gas):
    """cm2 a molecule at every step of wavenumber."""
    t, grams, grows, modes = GASES[gas]
    files = sorted(glob.glob(f"{folder}/{gas}_*.csv"))
    nu, s, wide, _, fall, low = np.concatenate([np.loadtxt(f, delimiter=",", ndmin=2) for f in files]).T
    s = s * (REF_K / t) ** grows * vibrating(modes, REF_K) / vibrating(modes, t)
    s = s * np.exp(-HC_K * low * (1 / t - 1 / REF_K)) * np.expm1(-HC_K * nu / t) / np.expm1(-HC_K * nu / REF_K)
    grid = np.arange(LOW, HIGH, STEP)
    out = np.zeros_like(grid)
    x = np.arange(-WING, WING + STEP / 2, STEP)
    for a in range(LOW, HIGH, SLAB):
        here = (nu >= a) & (nu < a + SLAB)
        whole = s[here].sum()
        if whole <= 0.0:
            continue
        lorentz = (s[here] * wide[here] * (REF_K / t) ** fall[here]).sum() / whole * AT_PA / ATM_PA
        doppler = (a + SLAB / 2) * np.sqrt(K_B * t / (grams * AMU)) / C
        curve = np.real(wofz((x + 1j * lorentz) / (doppler * 2**0.5))) / (doppler * (2 * np.pi) ** 0.5)
        sticks = np.bincount(np.round((nu[here] - a) / STEP).astype(int), s[here], minlength=round(SLAB / STEP) + 1)
        laid = oaconvolve(sticks, curve)
        at = round((a - WING - LOW) / STEP)
        lo, hi = max(0, -at), min(len(laid), len(out) - at)
        out[at + lo : at + hi] += laid[lo:hi]
    return grid, out


def parted(k):
    k = np.sort(k)
    ends = np.round(np.cumsum([0.0, *PARTS]) * len(k)).astype(int)
    return [k[a:b].mean() * 1.0e-4 for a, b in zip(ends, ends[1:])]


def main():
    out = ["# gas, band from and to (nm), then m2 a molecule in six parts of it holding these shares, weakest first: " + " ".join("%g" % p for p in PARTS)]
    for gas in GASES:
        grid, k = spectrum(sys.argv[1], gas)
        for a, b in zip(EDGES_NM, EDGES_NM[1:]):
            # Bluer than this HITRAN's lines are not whole.
            if a < 1000.0:
                continue
            here = (grid >= 1.0e7 / b) & (grid < 1.0e7 / a)
            out.append(",".join([gas, "%g" % a, "%g" % b] + ["%.3g" % v for v in parted(k[here])]))
    (Path(__file__).parent / "star-bands.csv").write_text("\n".join(out) + "\n")


if __name__ == "__main__":
    main()
