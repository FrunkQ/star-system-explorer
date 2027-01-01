#!/usr/bin/env python3
"""Where the Solar System's moons are at any date: packs/base-sol/motion/moons.json (track MP, moons in their places).

Each moon is an ellipse whose size, place, stretch and tilt are written as short sums of waves in time (`sse.moons/1`,
read by crates/sse-time/src/moons.rs), fitted to JPL's own numerical ephemerides as NAIF publishes them (SPK files).
They are mirrored openly by the USGS with its ISIS data, which is where this reads them from:
  https://asc-isisdata.s3.us-west-2.amazonaws.com/usgs_data/<path in KERNELS below>

The fit, for each moon:
  frame    the pole its orbit turns about (its Laplace plane's), found from how the orbit's own pole circles it
  a        its mean distance
  lambda   its mean longitude: a straight line (and a curve for Phobos, which the tides are speeding up), plus waves
  z        its stretch, e exp(i longitude of the closest point); a row may turn with the moon itself (`k` = 1), which
           is how an oblate planet's pull shows
  zeta     its tilt, tan(i/2) exp(i longitude of the node)
Pluto's moons, and only they, have no good SPK there: theirs are set from JPL Horizons places (the three dates kept in
tests/fixtures/sol/moons-horizons.json) with published periods.

  pip install spiceypy numpy
  python3 scripts/build-sol-moons.py --kernels DIR [--only io,europa] [--samples DIR]   fit, and write the table
  python3 scripts/build-sol-moons.py --check                                            exit 1 if it is malformed
"""
import json, math, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "packs", "base-sol", "motion", "moons.json")
HORIZONS = os.path.join(ROOT, "tests", "fixtures", "sol", "moons-horizons.json")
TAU = 2 * math.pi
YEAR = 365.25
J2000 = 2451545.0
OBLIQUITY = math.radians(84381.448 / 3600)  # ECLIPJ2000, as SPICE and Horizons define it

KERNELS = {
    "mar097": ("base/kernels/spk/mar097.bsp", "jacobson-lainey2014"),
    "jup310": ("juno/kernels/tspk/jup310.bsp", "jpl-jup310"),
    "sat425": ("base/kernels/spk/sat425.bsp", "jpl-sat425"),
    "sat393": ("base/kernels/spk/sat393.bsp", "jpl-sat393"),
    "070815AP_RE_90165_14363": ("cassini/kernels/spk/070815AP_RE_90165_14363.bsp", "jpl-cassini-rocks"),
    "ura111": ("base/kernels/spk/ura111.bsp", "jacobson2014-uranus"),
    "nep081": ("base/kernels/spk/nep081.bsp", "jacobson2009-neptune"),
}
# moon: (NAIF id, its planet's, kernel, its period in days, planet)
MOONS = {
    "phobos": (401, 499, "mar097", 0.3189, "mars"), "deimos": (402, 499, "mar097", 1.2624, "mars"),
    "io": (501, 599, "jup310", 1.769, "jupiter"), "europa": (502, 599, "jup310", 3.551, "jupiter"),
    "ganymede": (503, 599, "jup310", 7.155, "jupiter"), "callisto": (504, 599, "jup310", 16.69, "jupiter"),
    "mimas": (601, 699, "sat425", 0.942, "saturn"), "enceladus": (602, 699, "sat425", 1.370, "saturn"),
    "tethys": (603, 699, "sat425", 1.888, "saturn"), "dione": (604, 699, "sat425", 2.737, "saturn"),
    "rhea": (605, 699, "sat425", 4.518, "saturn"), "titan": (606, 699, "sat425", 15.945, "saturn"),
    "iapetus": (608, 699, "sat425", 79.33, "saturn"),
    "pan": (618, 699, "070815AP_RE_90165_14363", 0.575, "saturn"),
    "daphnis": (635, 699, "070815AP_RE_90165_14363", 0.594, "saturn"),
    "atlas": (615, 699, "sat393", 0.602, "saturn"), "prometheus": (616, 699, "sat393", 0.613, "saturn"),
    "pandora": (617, 699, "sat393", 0.629, "saturn"), "janus": (610, 699, "sat393", 0.695, "saturn"),
    "epimetheus": (611, 699, "sat393", 0.695, "saturn"),
    "ariel": (701, 799, "ura111", 2.52, "uranus"), "umbriel": (702, 799, "ura111", 4.144, "uranus"),
    "titania": (703, 799, "ura111", 8.706, "uranus"), "oberon": (704, 799, "ura111", 13.463, "uranus"),
    "miranda": (705, 799, "ura111", 1.413, "uranus"), "triton": (801, 899, "nep081", 5.877, "neptune"),
}
# Waves of one family, each a whole number of times the first (years, how many): a moon whose longitude does not run
# as a few clean waves. Janus and Epimetheus change places every four years; the three ring shepherds are jostled
# without a pattern, so theirs is only a smooth curve through what the ephemeris has.
FAMILY = {"janus": (8.01, 30), "epimetheus": (8.01, 30), "atlas": (130.0, 30), "prometheus": (130.0, 30), "pandora": (130.0, 30)}
# Sidereal periods, days, and the turning of the closest point, degrees a day. Charon: Brozovic et al. 2015. The four
# small ones: Showalter and Hamilton 2015 (periods); the turning is Nix's 5.25 years and Hydra's 14.3 (JPL's plu017),
# and for Styx and Kerberos Nix's scaled by distance to the -7/2, as a close pair's pull has it.
PLUTO = {"charon": (6.387221, 0.0), "styx": (20.16155, 0.299), "nix": (24.85463, 0.188), "kerberos": (32.16756, 0.103), "hydra": (38.20177, 0.0689)}

SOURCES = [
    {"id": "jacobson-lainey2014", "text": "Jacobson, R. A. and Lainey, V. 2014, Planet. Space Sci. 102, 35: Martian satellite orbits and ephemerides (MAR097)", "doi": "10.1016/j.pss.2013.06.003", "status": "unverified"},
    {"id": "jpl-jup310", "text": "Jacobson, R. A. 2013, JUP310: JPL satellite ephemeris file release for the Galilean moons, NAIF, NASA/JPL", "url": "https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/satellites/", "status": "unverified"},
    {"id": "jpl-sat425", "text": "Jacobson, R. A. 2018, SAT425: JPL satellite ephemeris file release for Saturn's main moons, NAIF, NASA/JPL", "url": "https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/satellites/", "status": "unverified"},
    {"id": "jpl-sat393", "text": "Jacobson, R. A. 2016, SAT393: JPL satellite ephemeris file release for Saturn's small inner moons, NAIF, NASA/JPL", "url": "https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/satellites/", "status": "unverified"},
    {"id": "jpl-cassini-rocks", "text": "Cassini navigation team 2007, Rocks ephemeris 070815AP_RE_90165_14363 (Saturn's small moons, Pan and Daphnis), NAIF, NASA/JPL", "url": "https://naif.jpl.nasa.gov/pub/naif/CASSINI/kernels/spk/", "status": "unverified"},
    {"id": "jacobson2014-uranus", "text": "Jacobson, R. A. 2014, AJ 148, 76: The orbits of the Uranian satellites and rings, the gravity field of the Uranian system, and the orientation of the pole of Uranus (URA111)", "doi": "10.1088/0004-6256/148/5/76", "status": "unverified"},
    {"id": "jacobson2009-neptune", "text": "Jacobson, R. A. 2009, AJ 137, 4322: The orbits of the Neptunian satellites and the orientation of the pole of Neptune (NEP081)", "doi": "10.1088/0004-6256/137/5/4322", "status": "unverified"},
    {"id": "brozovic2015", "text": "Brozovic, M. et al. 2015, Icarus 246, 317: The orbits and masses of satellites of Pluto", "doi": "10.1016/j.icarus.2014.03.015", "status": "unverified"},
    {"id": "showalter-hamilton2015", "text": "Showalter, M. R. and Hamilton, D. P. 2015, Nature 522, 45: Resonant interactions and chaotic rotation of Pluto's small moons", "doi": "10.1038/nature14469", "status": "unverified"},
    {"id": "jpl-horizons", "text": "JPL Horizons on-line ephemeris system, NASA/JPL, read 12 Dec 2026", "url": "https://ssd.jpl.nasa.gov/horizons/", "status": "verified"},
]


def to_frame(pole):
    """The turn that takes z to `pole` by the shortest way, columns x, y, z (crates/sse-kernel uses the same one)."""
    x, y, z = pole / np.linalg.norm(pole)
    k = 1 / (1 + z)
    return np.array([[1 - k * x * x, -k * x * y, x], [-k * x * y, 1 - k * y * y, y], [-x, -y, z]])


def sample(name, kernels, cache):
    """Times (days from J2000 TDB) and states (km, km/s, J2000 ecliptic) about five times a lap over the kernel's span."""
    keep = cache and os.path.join(cache, name + ".npz")
    if keep and os.path.exists(keep):
        d = np.load(keep)
        return d["t"], d["s"]
    import spiceypy as sp
    i, centre, f, lap, _ = MOONS[name]
    path = os.path.join(kernels, f + ".bsp")
    sp.kclear()
    sp.furnsh(path)
    cover = sp.spkcov(path, i)
    a, b = sp.wnfetd(cover, 0)[0] + 2 * 86400, sp.wnfetd(cover, sp.wncard(cover) - 1)[1] - 2 * 86400
    if name == "phobos":
        a, b = -50 * YEAR * 86400, 50 * YEAR * 86400
    t = np.arange(a, b, lap / 5.3137 * 86400)
    s = np.array([sp.spkez(i, float(u), "ECLIPJ2000", "NONE", centre)[0] for u in t])
    if keep:
        np.savez(keep, t=t / 86400, s=s)
    return t / 86400, s


def elements(s, mu, R):
    """Distance, mean longitude, stretch and tilt (see the top) of states about a pole."""
    r, v = s[:, :3] @ R, s[:, 3:] @ R
    rn = np.linalg.norm(r, axis=1)
    h = np.cross(r, v)
    H = h / np.linalg.norm(h, axis=1)[:, None]
    a = 1 / (2 / rn - (v ** 2).sum(1) / mu)
    ev = np.cross(v, h) / mu - r / rn[:, None]
    c = 1 / (1 + H[:, 2])
    q, p = H[:, 0] * c, -H[:, 1] * c
    w = 1 / (1 + p * p + q * q)
    f = np.stack([(1 + p * p - q * q) * w, 2 * p * q * w, -2 * q * w], 1)
    g = np.stack([2 * p * q * w, (1 - p * p + q * q) * w, 2 * p * w], 1)
    k, hh = (ev * f).sum(1), (ev * g).sum(1)
    X, Y = (r * f).sum(1), (r * g).sum(1)
    B = np.sqrt(1 - k * k - hh * hh)
    be = 1 / (1 + B)
    F = np.arctan2(hh + ((1 - hh * hh * be) * Y - hh * k * be * X) / (a * B), k + ((1 - k * k * be) * X - hh * k * be * Y) / (a * B))
    return a, np.unwrap(F - k * np.sin(F) + hh * np.cos(F)), k + 1j * hh, p + 1j * q


def place(a, lam, z, ze, R):
    k, h = z.real, z.imag
    F = np.array(lam, float)
    for _ in range(8):
        F = F - (F - k * np.sin(F) + h * np.cos(F) - lam) / (1 - k * np.cos(F) - h * np.sin(F))
    be = 1 / (1 + np.sqrt(1 - k * k - h * h))
    c, s = np.cos(F), np.sin(F)
    X, Y = a * ((1 - h * h * be) * c + h * k * be * s - k), a * ((1 - k * k * be) * s + h * k * be * c - h)
    p, q = ze.real, ze.imag
    w = 1 / (1 + p * p + q * q)
    return np.stack([X * (1 + p * p - q * q) * w + Y * 2 * p * q * w, X * 2 * p * q * w + Y * (1 - p * p + q * q) * w, -2 * q * w * X + 2 * p * w * Y], 1) @ R.T


def peak(t, x):
    """The rate (radians a day) of the strongest wave in x."""
    n, dt = len(t), t[1] - t[0]
    win = np.hanning(n)
    N = 2 ** (int(np.ceil(np.log2(n))) + 1)
    w0 = np.fft.fftfreq(N, dt)[int(np.argmax(abs(np.fft.fft(x * win, N))))] * TAU
    a, b = w0 - TAU / (N * dt), w0 + TAU / (N * dt)
    size = lambda o: abs((x * win * np.exp(-1j * o * (t - t[n // 2]))).sum())
    for _ in range(36):
        c, e = b - 0.6180339887 * (b - a), a + 0.6180339887 * (b - a)
        a, b = (a, e) if size(c) > size(e) else (c, b)
    return (a + b) / 2


def waves(t, x, most, enough):
    """x as a level and up to `most` turning terms A exp(i w t), strongest first, until what is left is `enough`."""
    ws = [0.0]

    def solve(ws):
        M = np.exp(1j * np.outer(t, ws))
        A = np.linalg.lstsq(M, x, rcond=None)[0]
        return A, x - M @ A

    A, r = solve(ws)
    while len(ws) <= most and np.sqrt((abs(r) ** 2).mean()) > enough:
        ws = ws + [peak(t, r)]
        A, r = solve(ws)
        for _ in range(4):
            M = np.exp(1j * np.outer(t, ws))
            D = (1j * t[:, None] * M * A)[:, 1:]
            J = np.block([[M.real, -M.imag, D.real], [M.imag, M.real, D.imag]])
            sc = np.linalg.norm(J, axis=0) + 1e-300
            d = np.linalg.lstsq(J / sc, np.concatenate([r.real, r.imag]), rcond=1e-10)[0] / sc
            lim = 0.5 * TAU / (t[-1] - t[0])
            nw = [0.0] + list(np.array(ws[1:]) + np.clip(d[2 * len(ws):], -lim, lim))
            A2, r2 = solve(nw)
            if (abs(r2) ** 2).sum() >= (abs(r) ** 2).sum():
                break
            ws, A, r = nw, A2, r2
    return [(a, w) for a, w in zip(A, ws) if abs(a) > 2e-5]


def longitude(t, y, most, enough, curve, family):
    """y as a line (or a curve) and sine waves."""
    u = t / 2e4
    base = np.stack([np.ones(len(t)), u] + ([u * u] if curve else []), 1)
    n0 = base.shape[1]

    def solve(ws):
        M = np.hstack([base] + [np.stack([np.sin(w * t), np.cos(w * t)], 1) for w in ws])
        c = np.linalg.lstsq(M, y, rcond=1e-9)[0]
        return c, y - M @ c

    ws = [TAU / (family[0] * YEAR) * k for k in range(1, family[1] + 1)] if family else []
    c, r = solve(ws)
    while not family and len(ws) < most and np.sqrt((r * r).mean()) > enough:
        w = abs(peak(t, r.astype(complex)))
        if w < TAU / (1.2 * (t[-1] - t[0])):
            break
        ws = ws + [w]
        c, r = solve(ws)
        for _ in range(4):
            cols = [base]
            for w, p, q in zip(ws, c[n0::2], c[n0 + 1::2]):
                cols.append(np.stack([np.sin(w * t), np.cos(w * t), t * (p * np.cos(w * t) - q * np.sin(w * t))], 1))
            J = np.hstack(cols)
            sc = np.linalg.norm(J, axis=0) + 1e-300
            d = np.linalg.lstsq(J / sc, r, rcond=1e-9)[0] / sc
            lim = 0.5 * TAU / (t[-1] - t[0])
            nw = [w + float(np.clip(x, -lim, lim)) for w, x in zip(ws, d[n0 + 2::3])]
            c2, r2 = solve(nw)
            if (r2 * r2).sum() >= (r * r).sum():
                break
            ws, c, r = nw, c2, r2
    line = [c[0], c[1] / 2e4] + ([c[2] / 4e8] if curve else [])
    return line, [(math.hypot(p, q), math.atan2(q, p), w) for w, p, q in zip(ws, c[n0::2], c[n0 + 1::2]) if math.hypot(p, q) > 2e-5]


def blocks(x, m):
    k = len(x) // m
    return x[:k * m].reshape((k, m) + x.shape[1:]).mean(1)


def pole_of(t, s):
    """The pole the orbit's own pole circles (its Laplace plane's): the middle of that circle, over a few rounds."""
    h = np.cross(s[:, :3], s[:, 3:])
    m = max(1, len(t) // 2500)
    H = blocks(h / np.linalg.norm(h, axis=1)[:, None], m)
    H /= np.linalg.norm(H, axis=1)[:, None]
    T = blocks(t, m)
    mean = H.mean(0) / np.linalg.norm(H.mean(0))
    P, rate = mean, None
    for _ in range(6):
        X = H @ to_frame(P)
        x = -X[:, 1] / (1 + X[:, 2]) + 1j * X[:, 0] / (1 + X[:, 2])
        best = None
        tries = [s_ * TAU / (y * YEAR) for y in np.geomspace(0.3, 9000, 900) for s_ in (-1, 1)] if rate is None else [rate * k for k in np.linspace(0.9, 1.1, 161)]
        for o in tries:
            M = np.stack([np.ones(len(T)), np.exp(1j * o * T)], 1)
            A = np.linalg.lstsq(M, x, rcond=None)[0]
            left = (abs(x - M @ A) ** 2).sum()
            if best is None or left < best[0]:
                best = (left, o, A)
        _, rate, A = best
        c = A[0]
        P = to_frame(P) @ (np.array([2 * c.imag, -2 * c.real, 1 - abs(c) ** 2]) / (1 + abs(c) ** 2))
    tilt = math.degrees(2 * math.atan(abs(A[1])))
    # A tilt too small to circle anything, or a circle the span hardly turns: the mean pole.
    return P if 0.02 < tilt < 40 else mean


def fit(name, t, s):
    R = to_frame(pole_of(t, s))
    rn = np.linalg.norm(s[:, :3], axis=1)
    p = s[:, :3] @ R
    n = np.polyfit(t, np.unwrap(np.arctan2(p[:, 1], p[:, 0])), 1)[0] / 86400
    mu = n * n * rn.mean() ** 3
    a, lam, z, ze = elements(s, mu, R)
    m = max(1, len(t) // 12000)
    T = blocks(t, m)
    l1, l0 = np.polyfit(t, lam, 1)
    line, rows = longitude(T, blocks(lam - l0 - l1 * t, m), 16, 2e-4, name == "phobos", FAMILY.get(name))
    line[0] += l0
    line[1] += l1
    forced = (z * np.exp(-1j * lam)).mean()
    Z = waves(T, blocks(z - forced * np.exp(1j * lam), m), 3 if name in FAMILY else 5, 2e-4)
    I = waves(T, blocks(ze, m), 2 if name in FAMILY else 3, 2e-4)
    return {"a": a.mean(), "line": line, "L": rows, "Z": [(A, w, 0) for A, w in Z] + [(forced, 0.0, 1)], "I": I, "R": R, "span": (t[0], t[-1])}


def where(M, t):
    t = np.asarray(t, float)
    lam = sum(c * t ** k for k, c in enumerate(M["line"])) + sum((A * np.sin(w * t + p) for A, p, w in M["L"]), np.zeros(len(t)))
    z = sum((A * np.exp(1j * (w * t + k * lam)) for A, w, k in M["Z"]), np.zeros(len(t), complex))
    ze = sum((A * np.exp(1j * w * t) for A, w in M["I"]), np.zeros(len(t), complex))
    return place(M["a"], lam, z, ze, M["R"])


def apart(p, q):
    return np.degrees(np.arctan2(np.linalg.norm(np.cross(p, q), axis=1), (p * q).sum(1)))


def horizons(name):
    rows = json.load(open(HORIZONS))["moons"][name]
    return np.array([r[0] for r in rows["at"]]) - J2000, np.array([r[1:] for r in rows["at"]], float)


def pluto(name):
    """A moon of Pluto: a slowly turning ellipse through its three Horizons places, at its published period."""
    lap, turn = PLUTO[name]
    t, q = horizons(name)
    c = np.array(json.load(open(HORIZONS))["moons"][name]["pole"])
    R = to_frame(c)
    n, w = TAU / lap, math.radians(turn)
    flat = q @ R
    ang, far = np.arctan2(flat[:, 1], flat[:, 0]), np.linalg.norm(q, axis=1)
    lam0, k, h, a = ang[0] - n * t[0], 0.0, 0.0, far.mean()
    P = np.array([lam0, k, h, 1.0])
    model = lambda P: {"a": a * P[3], "line": [P[0], n], "L": [], "Z": [(P[1] + 1j * P[2], w, 0)], "I": [], "R": R}
    for _ in range(30):
        base = where(model(P), t)
        r = ((q - base) / a).ravel()
        J = np.stack([((where(model(P + d), t) - base) / a).ravel() / 1e-6 for d in np.eye(4) * 1e-6], 1)
        if name == "charon":
            J[:, 1:3] = 0  # its orbit is a circle to within a few km
        P = P + np.linalg.lstsq(J, r, rcond=1e-9)[0]
    M = model(P)
    M["span"] = (-35 * YEAR, 50 * YEAR)
    return M


def num(x, d=9):
    return float(f"{float(x):.{d}g}")


def entry(name, M, off, src, centre, about):
    z = lambda rows: [[num(abs(A)), num(np.angle(A), 9), num(w, 13), k] for A, w, k in rows if abs(A) > 2e-5]
    return {
        "id": "jpl-moons." + name, "body": name, "centre": centre, "about": about,
        "span": {"from_jd": round(M["span"][0] + J2000, 1), "to_jd": round(M["span"][1] + J2000, 1)},
        "off_deg": off, "src": src,
        "pole": [num(x, 12) for x in M["R"][:, 2]], "a_m": num(M["a"] * 1000, 10),
        "longitude": [num(M["line"][0] % TAU, 13)] + [num(x, 16) for x in M["line"][1:]],
        "waves": [[num(A), num(p, 9), num(w, 13)] for A, p, w in M["L"]],
        "stretch": z(M["Z"]), "tilt": z([(A, w, 0) for A, w in M["I"]]),
    }


def check():
    d = json.load(open(OUT))
    bad = [] if d["format"] == "sse.moons/1" else ["format"]
    for m in d["moons"]:
        if m["about"] not in ("centre", "inside") or abs(math.hypot(*m["pole"]) - 1) > 1e-9 or not m["a_m"] > 0:
            bad.append(m["id"])
        if any(len(r) != 3 for r in m["waves"]) or any(len(r) != 4 for r in m["stretch"] + m["tilt"]):
            bad.append(m["id"])
        if m["src"] not in {s["id"] for s in d["sources"]}:
            bad.append(m["id"] + " src")
    if {m["body"] for m in d["moons"]} != set(MOONS) | set(PLUTO):
        bad.append("the list of moons")
    sys.exit("moons.json: " + ", ".join(bad) if bad else 0)


def one(job):
    name, kernels, samples = job
    t, q = horizons(name)
    if name in PLUTO:
        M, src = pluto(name), "brozovic2015" if name == "charon" else "showalter-hamilton2015"
        own, centre, about = 0.0, "pluto", "centre" if name == "charon" else "inside"
    else:
        T, s = sample(name, kernels, samples)
        M, src, centre, about = fit(name, T, s), KERNELS[MOONS[name][2]][1], MOONS[name][4], "centre"
        i = np.linspace(0, len(T) - 1, min(len(T), 20000)).astype(int)
        own = float(np.sqrt((apart(where(M, T[i]), s[i, :3]) ** 2).mean()))
    new = apart(where(M, t), q)
    said = f"{name}: {own:.3f} deg rms from its ephemeris; from Horizons {[round(float(x), 3) for x in new]}; {len(M['L'])}+{len(M['Z'])}+{len(M['I'])} terms"
    return name, entry(name, M, num(max(own, float(new.max())), 2), src, centre, about), said


def main(argv):
    global np
    if "--check" in argv:
        check()
    import multiprocessing
    os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")  # each moon has a process of its own
    import numpy as np
    args = dict(zip(argv[::2], argv[1::2]))
    only = args["--only"].split(",") if "--only" in args else list(MOONS) + list(PLUTO)
    done = {m["body"]: m for m in json.load(open(OUT))["moons"]} if os.path.exists(OUT) else {}
    with multiprocessing.get_context("fork").Pool(4) as pool:
        for name, row, said in pool.imap_unordered(one, [(n, args.get("--kernels"), args.get("--samples")) for n in only]):
            done[name] = row
            print(said, flush=True)
    write(done)


def write(done):
    order = [n for n in list(MOONS) + list(PLUTO) if n in done]
    doc = {
        "format": "sse.moons/1",
        "about": "Where the Solar System's moons (all but ours, which has its own table) are at a date: for each, an ellipse whose place, stretch and tilt are short sums of waves, fitted to JPL's ephemerides by scripts/build-sol-moons.py. Angles in radians, times in days from J2000.0 TDB, on the J2000 ecliptic. off_deg is how far it may stand from JPL's newest: the larger of the fit's own rms and the worst of three JPL Horizons places it was not fitted to (Pluto's moons were). Saturn's three shepherds and its two moons that change places are jostled without a pattern, and theirs is the largest.",
        "frame": "j2000_ecliptic", "epoch_jd": J2000,
        "licence": "JPL's ephemerides are works of NASA/JPL published through NAIF for any use with credit; the files were read from the USGS ISIS data mirror.",
        "sources": SOURCES, "moons": [done[n] for n in order],
    }
    head = {k: v for k, v in doc.items() if k != "moons"}
    text = json.dumps(head, indent=1)[:-2] + ',\n "moons": [\n' + ",\n".join("  " + json.dumps(m, separators=(",", ":")) for m in doc["moons"]) + "\n ]\n}\n"
    open(OUT, "w").write(text)


if __name__ == "__main__":
    main(sys.argv[1:])
