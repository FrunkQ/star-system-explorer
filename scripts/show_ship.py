"""How the Avocet is drawn: the elegant light drop ship (starship-parts), sister to the brutal Dunlin.

Alex, 2 Jan 2027: "Build another elegant dropship - slightly "show off"". A smooth white hull over black tiles, a long glass
canopy, arched wings like a bird's, and bare metal that shines. Its forward engines stand closer in than its after ones, so
their flames pass under the wings' arches, clear of everything; round each nozzle is a hoop that slides down to be its foot.

Metres at the size drop_ship.py works in (the pack makes both smaller by the same share): x from its stern, y to starboard,
z up.
"""
import math

from drop_ship import LEG_KNEEL, LEG_TALL, PIVOT, POD_LONG, body, both, drum, quad, ring, shape, size

R, LONG = 5.0, 42.0
# The share every part's outlines are kept in.
WIDE = 6.2
# x, half-width, top, bottom.
LINES = [(0, 2.6, 2.3, -0.7), (2, 3.65, 2.85, -1.35), (5, 4.7, 3.3, -1.95), (8, 5.25, 3.55, -2.3), (13, 5.55, 3.75, -2.55), (18, 5.55, 3.8, -2.6), (26, 5.1, 3.6, -2.5),
         (30, 4.45, 3.05, -2.3), (33, 3.75, 2.42, -2.08), (36, 2.9, 1.62, -1.8), (39, 1.95, 0.72, -1.47), (41, 1.15, 0.05, -1.1), (42, 0.45, -0.35, -0.8)]
PARTS = {"tail": (0, 8), "tank": (8, 18.4), "hold": (26.4, 3.6), "cabin": (30, 6), "nose": (36, 6)}
POD_R = 1.3
# Where its engines stand: the forward pair close in, the after pair far out. (stern of the pod, out from the middle)
PODS = {"fore": (25.6, 7.5), "aft": (6.4, 12.7)}
LEG_DOWN, LEG_LONG, LEG_R = 1.5, 3.1, 1.95


def lines(x):
    """Half-width, top and bottom there, by a smooth curve through the lines."""
    k = max(0, min(len(LINES) - 2, next((i for i in range(len(LINES) - 1) if x <= LINES[i + 1][0]), len(LINES) - 2)))
    (x0, *p), (x1, *q) = LINES[k], LINES[k + 1]
    slope = lambda i, j: (LINES[min(i + 1, len(LINES) - 1)][j] - LINES[max(i - 1, 0)][j]) / (LINES[min(i + 1, len(LINES) - 1)][0] - LINES[max(i - 1, 0)][0])
    h, t = x1 - x0, (x - x0) / (x1 - x0)
    return [(2 * t**3 - 3 * t**2 + 1) * a + (t**3 - 2 * t**2 + t) * h * slope(k, j) + (3 * t**2 - 2 * t**3) * b + (t**3 - t**2) * h * slope(k + 1, j) for j, (a, b) in enumerate(zip(p, q), 1)]


def outline(x, grow=0.0, n=20, lower=False):
    """A rounded back over a flatter belly; its widest line runs low."""
    w, top, low = lines(x)
    w, top, low = w + grow, top + grow, low - grow
    mid = low + 0.34 * (top - low)
    out = []
    for i in range(n):
        a = 2 * math.pi * (i + 0.5) / n
        c, s = math.cos(a), math.sin(a)
        if lower and s > 0:
            continue
        m = 2 / (2.15 if s > 0 else 2.7)
        out.append((w * math.copysign(abs(c) ** m, c), mid + ((top - mid) if s > 0 else (mid - low)) * math.copysign(abs(s) ** m, s)))
    return out


def smooth(*rows, tone=None):
    return {**body(*rows, tone=tone), "smooth": True}


def steps(x0, x1, n):
    return [x0 + (x1 - x0) * i / n for i in range(n + 1)]


def hull(x0, x1, n):
    return smooth(*[(x, outline(x)) for x in steps(x0, x1, n)])


def strake(x0=12.0, x1=40.5, drop=0.0, thick=0.3):
    """The sharp edge that runs from beside the nose back into the wings."""
    rows = []
    for x in steps(x0, x1, 14):
        w, top, low = lines(x)
        out = w + 0.25 + 1.55 * max(0, math.sin(math.pi * min(1, (x1 - x) / 26))) ** 1.5
        z = low + 0.34 * (top - low) - drop
        rows.append((x, [(-out, z), (0, z - thick), (out, z), (0, z + (thick if not drop else 0.02))]))
    return body(*rows)


def plank(a, b, lift=0.0, thin=1.0, lap=0.12):
    """One straight piece of a wing between two of its ribs, each (y, z, front edge, back edge, thickness): swept, sharp at both edges."""
    d = (b[0] - a[0], b[1] - a[1])
    l = math.hypot(*d)
    # Each piece runs on a little into the next, or the bend between two opens a crack down to the tiles.
    if lap:
        k = lap / l
        a, b = [[p + (p - q) * k for p, q in zip(u, v)] for u, v in ((a, b), (b, a))]
    n = (-d[1] / l, d[0] / l)
    at = lambda u: [p + (q - p) * u for p, q in zip(a, b)]
    shapely = lambda f: max(0.06, 4 * f * (1 - f)) ** 0.6
    xs = sorted({a[2], a[3], b[2], b[3], *[r[3] + (r[2] - r[3]) * k for r in (a, b) for k in (0.12, 0.3, 0.55, 0.8, 0.93)]})
    rows = []
    for x in xs:
        # The share of its width that is inside both edges here.
        lo, hi = 0.0, 1.0
        for e, s in ((2, 1), (3, -1)):
            g0, g1 = s * (a[e] - x), s * (b[e] - x)
            if g0 < 0 and g1 < 0:
                lo, hi = 1, 0
            elif g0 < 0:
                lo = max(lo, -g0 / (g1 - g0))
            elif g1 < 0:
                hi = min(hi, g0 / (g0 - g1))
        if hi - lo < 0.0:
            continue
        if hi - lo < 0.015:
            lo, hi = (lo, lo + 0.015) if lo < 0.5 else (hi - 0.015, hi)
        c = []
        for u, side in ((lo, -1), (hi, -1), (hi, 1), (lo, 1)):
            y, z, f, t, th = at(u)
            h = 0.5 * th * shapely(min(1, max(0, (x - t) / (f - t)))) * thin
            c.append((y + n[0] * (side * h + lift), z + n[1] * (side * h + lift)))
        rows.append((x, c))
    keep = [rows[0]]
    for r in rows[1:]:
        if r[0] - keep[-1][0] > 0.05:
            keep.append(r)
    return smooth(*keep)


WING = [(3.3, 1.5, 23.5, 3.0, 1.3), (4.7, 2.9, 21.0, 2.6, 1.0), (6.2, 3.75, 18.6, 2.9, 0.8), (7.8, 4.05, 16.6, 3.5, 0.66), (9.3, 3.7, 15.1, 4.3, 0.6), (10.6, 2.65, 13.9, 5.4, 0.6), (11.45, 1.1, 12.9, 6.7, 0.7), (11.7, -0.5, 12.2, 7.8, 0.8)]
FORE = [(2.9, 0.3, 34.5, 26.3, 0.9), (4.4, 1.15, 33.0, 26.8, 0.7), (5.7, 1.1, 32.0, 27.4, 0.62), (6.5, 0.0, 31.3, 27.6, 0.7)]
TAIL = [(1.7, 1.7, 8.5, 1.2, 0.6), (2.5, 3.3, 6.6, 0.8, 0.5), (3.5, 4.9, 4.4, 0.0, 0.4), (4.9, 6.3, 1.6, -1.2, 0.3)]


def wings(tiles=False):
    """Both pairs of wings: each is what holds its engine's pin. Or the tiles under them."""
    out = []
    for ribs in (WING, FORE):
        for a, b in zip(ribs, ribs[1:]):
            out += both(plank(a, b, *((-0.1, 0.96, 0) if tiles else ())))
    return out


def pins():
    """The round bosses the engines turn on, at the wings' ends."""
    out = []
    for k, r in (("fore", FORE), ("aft", WING)):
        x, y = PODS[k]
        out += both(drum(x + PIVOT, 0, 0.95, r[-1][0] - 0.35, y - 1.0)) + both(drum(x + PIVOT, 0, 0.62, y - 1.25, y - 0.7, "trim"))
    return out


def fins():
    return [p for a, b in zip(TAIL, TAIL[1:]) for p in both(plank(a, b, lap=0))]


def canopy():
    """One long drop of dark glass let into its back, in two metal bands."""
    rows = []
    for x in steps(29.2, 39.4, 14):
        u = (x - 29.2) / 10.2
        w, top, _ = lines(x)
        f = max(0.02, math.sin(math.pi * u ** 0.85)) ** 0.6
        half, up = min(1.75 * f, 0.8 * w), 0.62 * f
        z = top - 0.28 - 0.1 * (1 - f)
        rows.append((x, [(half * math.cos(math.pi * i / 9), z - 0.3 + (up + 0.55) * math.sin(math.pi * i / 9)) for i in range(10)]))
    return smooth(*rows, tone="dark")


def trim():
    """Bright metal let into the skin: a line down its back to the fins, the rims of its doors and its nose cap."""
    top = lambda x: lines(x)[1]
    out = [body(*[(x, quad(-0.2, 0.2, top(x) - 0.3, top(x) + 0.12)) for x in steps(1.0, 25.4, 12)])]
    out.append(smooth(*[(x, outline(x, 0.035)) for x in [*steps(40.9, 41.9, 4), 42.06]]))
    # The upper port's collar, and a band round the stern.
    out.append(body((26.6, ring(12, 1.9, 0, lines(26.6)[1] - 0.11, high=0.14)), (29.4, ring(12, 1.9, 0, lines(29.4)[1] - 0.07, high=0.14))))
    out.append(smooth((-0.12, outline(0, -0.1)), (0.25, outline(0.25, 0.06)), (0.7, outline(0.7, 0.06))))
    return out


def hold():
    return [hull(26.4, 30, 3)]


def docks(scale, deep=1.2, proud=0.3):
    top, low = lines(28)[1:]
    return [{"id": i, "place": "port", "size_m": 0.8, "lines": ["air", "people", "power"], "at": [round((28 - PARTS["hold"][0]) * scale, 6), 0, round(h, 6)], "facing": [0, 0, f]}
            for i, h, f in (("top", scale * top + proud - deep, 1), ("belly", scale * (low - 0.2) - proud + deep, -1))]


def tiles():
    """Black tiles over all that meets the air: belly, edges and the undersides of the wings."""
    return [smooth(*[(x, outline(x, 0.2, lower=True)) for x in [*steps(0.3, 40.8, 24), 41.9]]), strake(drop=0.1), *wings(tiles=True)]


def pod():
    """A polished drop of an engine: its bell first, its case, its bands and its pointed cap."""
    L = POD_LONG
    bell = [(0, 1.05), (0.05, 1.01), (0.11, 0.9), (0.18, 0.72), (0.25, 0.5), (0.31, 0.36)]
    out = [body(*[(a * L, ring(16, r)) for a, r in bell], tone="trim")]
    case = [(0.27, 0.8), (0.3, 0.95), (0.37, 1.1), (0.48, 1.2), (0.6, 1.2), (0.72, 1.08), (0.83, 0.86), (0.92, 0.56)]
    out.append(smooth(*[(a * L, ring(16, r)) for a, r in case]))
    # The three tubes the hoop's rods slide in.
    for a in HOOP_RODS:
        y, z = 1.33 * math.cos(a), 1.33 * math.sin(a)
        out.append(body((0.5, ring(8, 0.17, y, z)), (2.9, ring(8, 0.17, y, z)), tone="trim"))
    return out


def pod_trim():
    """Its bright parts: the pointed cap, two bands and the pin it turns on."""
    L = POD_LONG
    out = [smooth(*[(a * L, ring(16, r)) for a, r in ((0.915, 0.6), (0.95, 0.42), (0.98, 0.22), (1.0, 0.05))])]
    out += [body((a * L, ring(16, r)), ((a + 0.03) * L, ring(16, r + d))) for a, r, d in ((0.35, 1.12, 0.03), (0.7, 1.15, -0.05))]
    out.append(drum(PIVOT, 0, 0.62, -1.28, 1.28))
    return out


HOOP_RODS = [math.radians(a) for a in (45, 90, 135)]


def pod_tiles():
    """Tiles under an engine, and under the hoop round its bell: shells open at the top."""
    half = lambda r: [(r * math.cos(math.radians(a)), r * math.sin(math.radians(a))) for a in range(190, 351, 16)]
    L = POD_LONG
    return [smooth((0, half(1.8)), (0.45, half(1.8)), (0.9, half(1.55)), (1.6, half(1.25)), (2.3, half(1.24)), (0.48 * L, half(1.31)), (0.6 * L, half(1.31)), (0.72 * L, half(1.19)), (0.83 * L, half(0.97)), (0.92 * L, half(0.66)))]


def leg():
    """The hoop: it lies round the nozzle in flight and slides down past it to stand on, with the flame going out through it."""
    out = []
    n = 12
    for i in range(n):
        a, b = (2 * math.pi * (i + k) / n for k in (0, 1))
        p = lambda r, t: (r * math.cos(t), r * math.sin(t))
        out.append(body((0.08, [p(1.24, a), p(1.5, a), p(1.5, b), p(1.24, b)]), (0.36, [p(1.24, a), p(1.56, a), p(1.56, b), p(1.24, b)])))
    for a in HOOP_RODS:
        y, z = 1.33 * math.cos(a), 1.33 * math.sin(a)
        out.append(body((0.2, ring(8, 0.11, y, z)), (3.0, ring(8, 0.11, y, z))))
    # Four small feet, splayed.
    for a in (45, 135, 225, 315):
        c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
        out.append(body((-0.5, ring(6, 0.3, 1.56 * c, 1.56 * s)), (-0.36, ring(6, 0.3, 1.54 * c, 1.54 * s)), (0.2, ring(6, 0.13, 1.38 * c, 1.38 * s))))
    return out


def parts(light, tile, lit, wall):
    """The Avocet's own parts at the light drop ship's size. `light` makes a part (build-starship-parts.py), `tile` is why tiles weigh what they do."""
    def like(kind, x0, length, radius, bodies, volume=False, ports=False, motion=None, points=()):
        solids = shape(bodies, x0, length, radius)
        v, a = map(sum, zip(*(size(b, length, radius) for b in solids)))
        ends = [{"id": "front", "place": "front", "size_m": 4.0, "lines": ["air", "people", "power", "propellant"], "at": [length, 0, 0], "facing": [1, 0, 0]},
                {"id": "behind", "place": "behind", "size_m": 4.0, "lines": ["air", "people", "power", "propellant"], "at": [0, 0, 0], "facing": [-1, 0, 0]}]
        # A tank's wall is the other drop ships' (`wall`: what its pressure and its metal are).
        return {"kind": kind, **(wall if kind == "tank" else {}), "figures": {**(wall["figures"] if kind == "tank" else {}), "volume_m3" if volume else "area_m2": {"v": v if volume else a}}, "points": [*(points or ends), *(docks(1) if ports else [])],
                "shape": {"length_m": length, "radius_m": radius, "solids": solids}, **({"motion": motion} if motion else {})}

    R1 = WIDE
    hull_ = {k: (a, n) for k, (a, n) in PARTS.items()}
    cell = lambda k, kind, n, **m: like(kind, hull_[k][0], hull_[k][1], R1, [hull(hull_[k][0], sum(hull_[k]), n)], **m)
    belly = like("shield", 0, LONG, R1, tiles())
    under = like("shield", 0, POD_LONG, 1.9, pod_tiles())
    turn = {"kind": "hinge", "axis": [0, 1, 0], "at": [PIVOT, 0, 0], "poses": {"astern": 0, "down": -90}}
    slide = {"kind": "slide", "axis": [-1, 0, 0], "poses": {"up": 0, "kneel": LEG_KNEEL, "down": LEG_DOWN, "tall": LEG_TALL}}
    return [
        light("avocet-tail", None, "Avocet tail tank", None, None, like=cell("tail", "tank", 6, volume=True)),
        light("avocet-tank", None, "Avocet tank", None, None, like=cell("tank", "tank", 9, volume=True)),
        light("avocet-hold", None, "Avocet hold", 2.2, "ours: the Dunlin's 1.3 t for a hold and the hull's main frame, and 0.9 t for the wings, their edges, the glass and the trim", like=cell("hold", "bay", 3, volume=True, ports=True)),
        light("avocet-cabin", None, "Avocet cabin", None, None, like=cell("cabin", "habitat", 5, volume=True)),
        light("avocet-nose", None, "Avocet nose", None, None, like=cell("nose", "shell", 6)),
        light("avocet-wings", None, "Avocet wings", None, None, like=like("shell", 0, LONG, WIDE, [*wings(), *pins(), strake()])),
        light("avocet-fins", None, "Avocet tail fins", None, None, like=like("shell", 0, LONG, WIDE, fins())),
        light("avocet-trim", None, "Avocet gilding", None, None, like=like("decoration", 0, LONG, WIDE, trim())),
        light("avocet-glass", None, "Avocet canopy", None, None, like=like("decoration", 0, LONG, WIDE, [canopy(), body((-0.14, outline(0, -0.45)), (0.05, outline(0.05, -0.45)), tone="dark")])),
        light("avocet-pod-trim", None, "Avocet engine bands", None, None, like=like("decoration", 0, POD_LONG, 1.9, pod_trim())),
        light("avocet-tiles", None, "Avocet belly tiles", 0.01 * belly["figures"]["area_m2"]["v"] * lit**2 / 2, tile, like=belly),
        light("avocet-pod-tiles", None, "Avocet engine tiles", 0.01 * under["figures"]["area_m2"]["v"] * lit**2 / 2, tile, like=under),
        light("avocet-leg", None, "Avocet hoop foot", 0.06, "ours: four of them, a few hundredths of the landed weight together", like=like("legs", 0, LEG_LONG, LEG_R, leg(), motion=slide,
              points=[{"id": "root", "place": "hull", "size_m": 0.8, "lines": [], "at": [LEG_LONG / 2, 0, 0], "facing": [0, 0, 1]}])),
    ], like("engine", 0, POD_LONG, POD_R, pod(), motion=turn, points=[{"id": "mount", "place": "front", "size_m": 2 * POD_R, "lines": ["propellant", "power"], "at": [POD_LONG, 0, 0], "facing": [1, 0, 0]}])


def recipe(lit):
    """How the parts go together, at the light drop ship's size."""
    m = lambda v: round(v * lit, 6)
    whole = lambda k, p, clock=0, **c: {"key": k, "part": p, "on": "tank", "place": "hull", "clock_deg": clock, "along": round((LONG / 2 - 8) / PARTS["tank"][1], 9), "out_m": m(-2 * WIDE), **c}
    pearl, black, gold = "#F1EEE6", "#17181B", "#C08A32"
    out = [{"key": "tail", "part": "avocet-tail", "paint": pearl}]
    for a, b in (("tank", "tail"), ("hold", "tank"), ("cabin", "hold"), ("nose", "cabin")):
        out.append({"key": a, "part": f"avocet-{a}", "on": b, "place": "front", "paint": pearl})
    out += [whole("wings", "avocet-wings", paint=pearl, mass_in="hold"), whole("fins", "avocet-fins", paint=pearl), whole("trim", "avocet-trim", mass_in="hold", paint=gold), whole("glass", "avocet-glass", mass_in="hold", unlit=True), whole("tiles", "avocet-tiles", 180, paint=black),
            {"key": "dock-top", "part": "docking-port", "on": "hold", "place": "port", "point": "top", "mass_in": "hold"},
            {"key": "dock-belly", "part": "docking-port-sinking", "on": "hold", "place": "port", "point": "belly", "mass_in": "hold"}]
    for k, on, at in (("aft", "tail", 8), ("fore", "tank", PARTS["hold"][0])):
        for side, c in (("right", 90), ("left", 270)):
            e = f"engine-{k}-{side}"
            out += [{"key": e, "part": "avocet-pod", "on": on, "place": "front", "sink_m": m(at - PODS[k][0]), "ring_m": m(PODS[k][1]), "clock_deg": c, "paint": pearl},
                    {"key": f"plate-{k}-{side}", "part": "avocet-pod-tiles", "on": e, "place": "hull", "clock_deg": 180, "along": 0.5, "out_m": m(-POD_R - 1.9), "paint": black},
                    {"key": f"trim-{k}-{side}", "part": "avocet-pod-trim", "on": e, "place": "hull", "clock_deg": 0, "along": 0.5, "out_m": m(-POD_R - 1.9), "paint": gold, "mass_in": "hold"},
                    {"key": f"leg-{k}-{side}", "part": "avocet-leg", "paint": gold, "on": e, "place": "hull", "clock_deg": 90, "along": round(LEG_LONG / 2 / POD_LONG, 6), "out_m": m(-POD_R - LEG_R)}]
    out.append({"key": "magazine", "part": "uranium-magazine", "on": "hold", "place": "hull", "along": 0.5, "clock_deg": 70, "out_m": -1.85})
    return out


def planform():
    """What it shows the air belly first, seen from under: its hull and both pairs of wings, square metres at drop_ship.py's size."""
    wing = lambda ribs: sum(abs(b[0] - a[0]) * (a[2] - a[3] + b[2] - b[3]) / 2 for a, b in zip(ribs, ribs[1:]))
    xs = steps(0, LONG, 84)
    return sum((lines(a)[0] + lines(b)[0]) * (b - a) for a, b in zip(xs, xs[1:])) + 2 * (wing(WING) + wing(FORE))


LOOK = {"plate": "pearl", "tiles": "armour-tiles", "frames": "#C9A25A", "wear": 0, "fittings": False, "soot_m": 0, "bands": [], "number": None}


def states():
    sides = [f"{k}-{s}" for k in ("aft", "fore") for s in ("right", "left")]
    return [{"id": "space", "name": "In space", "poses": {}, "to": [{"state": "entry", "s": 12}]},
            {"id": "entry", "name": "Entry and climb", "poses": {"dock-belly": "in"}, "to": [{"state": "landed", "s": 12}, {"state": "space", "s": 12}]},
            {"id": "landed", "name": "Landing", "poses": {"dock-belly": "in", **{f"{p}-{q}": "down" for p in ("engine", "leg") for q in sides}}, "to": [{"state": "entry", "s": 12}, {"state": "boarding", "s": 8}]},
            # It kneels, and its belly port comes down to meet whoever is waiting.
            {"id": "boarding", "name": "Kneeling to board", "poses": {**{f"engine-{q}": "down" for q in sides}, **{f"leg-{q}": "kneel" for q in sides}}, "to": [{"state": "landed", "s": 8}]}]
