"""The everyday vehicles of a base, each kind in more than one style, for the base maker to park where they are used
(packages/renderer/src/base-vehicles.ts) and for anyone to put down and drive.

Kinds: buggy, bus, truck, tanker, dumper, crane. Styles: `plain` (alloy frames and orange cabs of the next century),
`retro` (the future as it was drawn in the 1950s: teardrops, bubbles, chrome and fins) and `soviet` (plate and barrel,
big lamps, few curves, built to be mended with a hammer). A kind's sizes and figures are the same in every style; only the
look differs. Everything is of our own drawing: no vehicle from a film or a game, no real maker's truck, no marks.
"""
import math

from vehicle_kit import SQUARE, around, box, form, hull, loft, paint, rods, tilted, tube, wheel
from working_vehicles import CRAFT, WORK, ball, lie, mesh, step

WHY = "ours: a base's everyday vehicle"
G = {"material": "glass-dark"}
# Bright trim: polished alloy. A true mirror shows only black sky where there is no air.
CHROME = paint("#dcdfe1", "paint-aluminium")

PLAIN = {"frame": paint("#7f8387"), "skin": paint("#d9722c"), "second": paint("#dedcd3"), "dark": paint("#2a2c30"), "metal": paint("#a9abad", "truss-metal"), "load": paint("#3f6f9c")}
RETRO = {"frame": paint("#c9cbc8", "paint-aluminium"), "skin": paint("#efe6d0"), "second": paint("#4fa09b"), "dark": paint("#7c3b33"), "metal": CHROME, "load": paint("#d8b04a")}
SOVIET = {"frame": paint("#41453a"), "skin": paint("#66704a", "paint-tank"), "second": paint("#8a4a30"), "dark": paint("#25272a"), "metal": paint("#80847f", "steel-bare"), "load": paint("#9a8f6c", "paint-tank")}
LOOKS = {"plain": PLAIN, "retro": RETRO, "soviet": SOVIET}

# Whatever paint the works had that year.
DEPOT = {"tanker": "#5d7480", "dumper": "#8f8b78", "crane": "#6f7466"}


def soviet(kind):
    return {**SOVIET, "skin": paint(DEPOT[kind], "paint-tank")} if kind in DEPOT else SOVIET


# A kind's frame: length, half width, axles, wheel (y, z, wide, radius), what it carries and does.
KINDS = {
    "buggy": {"L": 4.4, "R": 1.55, "xs": (0.8, 3.5), "wheel": (1.0, -0.22, 0.34, 0.46), "crew": 2, "loads": 0.4, "turn": 4.0, "store": 4.0e8, "t": (0.5, 0.3, 0.12), "wheel_t": 0.025, "watts": 5.0e3, "speed": 11.0},
    "bus": {"L": 8.4, "R": 1.95, "xs": (1.3, 4.2, 7.0), "wheel": (1.2, -0.4, 0.46, 0.66), "crew": 12, "loads": 1.5, "turn": 7.5, "store": 5.0e9, "t": (2.6, 1.1, 2.8), "wheel_t": 0.08, "watts": 2.0e4, "speed": 12.5, "room": True},
    "truck": {"L": 8.0, "R": 1.95, "xs": (1.1, 2.7, 6.6), "wheel": (1.2, -0.4, 0.46, 0.66), "crew": 2, "loads": 12.0, "turn": 7.5, "store": 5.0e9, "t": (2.6, 1.2, 1.4), "wheel_t": 0.08, "watts": 2.0e4, "speed": 12.5},
    "tanker": {"L": 8.6, "R": 1.95, "xs": (1.2, 2.8, 7.2), "wheel": (1.2, -0.4, 0.46, 0.66), "crew": 2, "loads": 10.0, "turn": 8.0, "store": 5.0e9, "t": (2.7, 1.2, 2.2), "wheel_t": 0.08, "watts": 2.0e4, "speed": 12.5},
    "dumper": {"L": 7.6, "R": 2.3, "xs": (1.5, 5.9), "wheel": (1.45, -0.35, 0.75, 0.95), "crew": 1, "loads": 25.0, "turn": 8.0, "store": 8.0e9, "t": (6.0, 1.4, 4.2), "wheel_t": 0.3, "watts": 6.0e4, "speed": 9.0},
    "crane": {"L": 9.4, "R": 2.0, "xs": (1.2, 3.2, 7.3), "wheel": (1.25, -0.4, 0.5, 0.7), "crew": 2, "loads": 15.0, "turn": 9.0, "store": 5.0e9, "t": (5.0, 1.3, 4.5), "wheel_t": 0.1, "watts": 2.4e4, "speed": 8.0},
}
W2 = {"buggy": 0.72, "bus": 1.18, "truck": 1.18, "tanker": 1.18, "dumper": 1.35, "crane": 1.19}
# Where the cab starts, from the tail.
CAB = {"buggy": 1.3, "bus": 6.1, "truck": 5.9, "tanker": 6.3, "dumper": 5.3, "crane": 6.7}
CAB_H = {"buggy": 1.3, "bus": 2.0, "truck": 2.0, "tanker": 2.0, "dumper": 2.2, "crane": 1.7}


def rail(L, z=0.0, r=0.03):
    return [[0, 0, z], [L, 0, z], r]


def round_(cuts, **kw):
    """A smooth body through cuts of (x, half width, half height, middle z)."""
    return hull([(x, [w, h], {"off": [0, z]}) for x, w, h, z in cuts], curved=True, **kw)


# --- Frames ------------------------------------------------------------------------------------------------------------------
def plain_frame(kind):
    c, k, w = PLAIN, KINDS[kind], W2[kind]
    L, (y, z, W, R), xs = k["L"], k["wheel"], k["xs"]
    in_ = min(0.62, w - 0.3)
    legs = [q for x in xs for q in ([[x - 0.6 * R, in_, 0.0], [x, y, z], 0.05], [[x + 0.6 * R, in_, 0.0], [x, y, z], 0.05], [[x, y - 0.1, z], [x, y + 0.05, z], 0.13])]
    guard = lambda x: hull([(0, [W / 2 + 0.05, 0.02]), (0.5 * R, [W / 2 + 0.05, 0.02], {"off": [0, 0.42 * R]}), (1.9 * R, [W / 2 + 0.05, 0.02], {"off": [0, 0.42 * R]}), (2.4 * R, [W / 2 + 0.05, 0.02])], outline=SQUARE, at=[x - 1.2 * R, y + W / 2, z + 0.82 * R], aim=[1, 0, 0], mirror="y", **c["dark"])
    return form(L, k["R"], [
        box(0.0, L, in_ - 0.12, in_ + 0.1, -0.16, 0.12, mirror="y", **c["frame"]),
        box(0.12, L - 0.1, -w, w, 0.12, 0.2, **c["frame"]),
        rods([*legs, *([[x, -in_, -0.05], [x, in_, -0.05], 0.05] for x in xs), *([[x, in_, 0.05], [x, y + 0.3 * W, z + 1.23 * R], 0.028] for x in xs)], 0.05, mirror="y", **c["metal"]),
        *[guard(x) for x in xs],
        box(L - 0.02, L + 0.12, -w, w, -0.2, 0.12, **{"material": "hazard-stripes"}),
        box(-0.05, 0.06, -w, w, -0.14, 0.16, **{"material": "hazard-stripes"}),
    ], [], WHY)


def retro_frame(kind):
    c, k, w = RETRO, KINDS[kind], W2[kind]
    L, (y, z, W, R), xs = k["L"], k["wheel"], k["xs"]
    # Every wheel under its own teardrop, joined to the body by a wing.
    spat = lambda x: hull([(0, [0.05, 0.05]), (0.5 * R, [0.3 * W + 0.05, 0.34 * R]), (1.3 * R, [0.5 * W + 0.09, 0.62 * R]), (2.0 * R, [0.5 * W + 0.09, 0.66 * R]), (2.6 * R, [0.42 * W + 0.05, 0.5 * R]), (2.95 * R, [0.2 * W, 0.2 * R])], curved=True, at=[x - 1.75 * R, y + W / 2, z + 0.62 * R], aim=[1, 0, 0], mirror="y", **c["second"])
    return form(L, k["R"], [
        round_([(0.0, 0.25 * w, 0.12, 0.1), (0.12 * L, 0.72 * w, 0.24, 0.06), (0.4 * L, 0.86 * w, 0.3, 0.03), (0.8 * L, 0.84 * w, 0.3, 0.03), (0.95 * L, 0.6 * w, 0.22, 0.04), (L, 0.2 * w, 0.08, 0.05)], **c["skin"]),
        *[spat(x) for x in xs],
        rods([q for x in xs for q in ([[x - 0.3 * R, 0.4 * w, 0.0], [x, y, z], 0.06], [[x + 0.3 * R, 0.4 * w, 0.0], [x, y, z], 0.06], [[x, y - 0.12, z], [x, y + 0.05, z], 0.12])], 0.05, mirror="y", **c["metal"]),
        # A chrome spear down each side, and a bumper like a smile.
        rods([[[0.12 * L, 0.74 * w, 0.1], [0.4 * L, 0.88 * w, 0.06], 0.03], [[0.4 * L, 0.88 * w, 0.06], [0.8 * L, 0.86 * w, 0.06], 0.035], [[0.8 * L, 0.86 * w, 0.06], [0.96 * L, 0.6 * w, 0.05], 0.03], [[0.9 * L, 0.35 * w, 0.0], [1.02 * L, 0.35 * w, -0.17], 0.035], [[0.98 * L, 0.75 * w, -0.14], [1.02 * L, 0.35 * w, -0.17], 0.055], [[1.02 * L, 0.35 * w, -0.17], [1.02 * L, 0, -0.17], 0.055], [[0.98 * L, 0.75 * w, -0.14], [0.94 * L, 0.86 * w, -0.1], 0.05]], 0.035, mirror="y", **c["metal"]),
    ], [], WHY)


def soviet_frame(kind):
    c, k, w = soviet(kind), KINDS[kind], W2[kind]
    L, (y, z, W, R), xs = k["L"], k["wheel"], k["xs"]
    in_ = min(0.55, w - 0.3)
    return form(L, k["R"], [
        box(0.0, L, in_ - 0.09, in_ + 0.09, -0.24, 0.12, mirror="y", **c["frame"]),
        # Axles as thick as a leg, and a coil over each end.
        rods([q for x in xs for q in ([[x, 0, z], [x, y + 0.05, z], 0.085], [[x, 0.5 * in_, z], [x, 0.9 * in_, z], 0.17], [[x - 0.9 * R, in_, -0.05], [x, 0.7 * y, z], 0.045])], 0.05, mirror="y", **c["dark"]),
        # Flat iron guards with the corners knocked down.
        *[hull([(0, [W / 2 + 0.07, 0.018], {"off": [0, -0.28 * R]}), (0.4 * R, [W / 2 + 0.07, 0.018]), (2.0 * R, [W / 2 + 0.07, 0.018]), (2.4 * R, [W / 2 + 0.07, 0.018], {"off": [0, -0.28 * R]})], outline=SQUARE, at=[x - 1.2 * R, y + W / 2, z + 1.2 * R], aim=[1, 0, 0], mirror="y", **c["skin"]) for x in xs],
        # A girder for a bumper, with tow hooks.
        box(L - 0.04, L + 0.16, -w - 0.12, w + 0.12, -0.22, 0.06, **c["dark"]),
        rods([[[L + 0.14, 0.5 * w, -0.08], [L + 0.3, 0.5 * w, -0.08], 0.035], [[L + 0.3, 0.5 * w, -0.08], [L + 0.3, 0.5 * w, 0.06], 0.035], [[0.0, 0, -0.08], [-0.2, 0, -0.08], 0.06]], 0.04, mirror="y", **c["second"]),
        box(0.12, L - 0.1, -w, w, 0.12, 0.17, **c["frame"]),
    ], [], WHY)


# --- Cabs --------------------------------------------------------------------------------------------------------------------
def plain_cab(kind):
    c, k, w, x0, h = PLAIN, KINDS[kind], W2[kind], CAB[kind], CAB_H[kind]
    L = k["L"]
    b, t = 0.2, 0.2 + h
    x1, m = L - 0.05, 0.2 + 0.46 * h
    if kind == "buggy":
        # Open: a tub, two seats, a hoop and a shelf of screens.
        return form(L, k["R"], [
            loft((x0, 0.68, b, 0.62), (2.6, 0.7, b, 0.62), (x1 - 0.1, 0.55, b, 0.5), corner=0.15, **c["skin"]),
            box(1.5, 1.98, 0.1, 0.56, 0.5, 0.72, mirror="y", **c["dark"]),
            tilted([1.52, 0.33, 0.66], [-0.22, 0, 1], 0.72, 0.44, 0.1, mirror="y", **c["dark"]),
            rods([[[x0 + 0.05, 0.66, 0.3], [x0 + 0.1, 0.62, 1.62]], [[x0 + 0.1, 0.62, 1.62], [x0 + 0.1, 0, 1.68]], [[x0 + 0.1, 0.62, 1.62], [2.5, 0.6, 1.6]], [[2.5, 0.6, 1.6], [3.15, 0.62, 0.6]], [[2.5, 0.6, 1.6], [2.5, 0, 1.64]], rail(L, 0.18, 0.02)], 0.032, mirror="y", **c["metal"]),
            tilted([2.95, 0, 0.62], [-0.35, 0, 0.4], 0.42, 1.0, 0.05, **c["second"]),
            tilted([3.12, 0, 0.66], [-0.36, 0, 0.62], 0.62, 1.12, 0.02, **{"material": "glass-clear"}),
        ], [], WHY)
    slope = [-(x1 - (x1 - 0.75)), 0, t - m]
    return form(L, k["R"], [
        loft((x0, w - 0.04, b, t), (x1 - 0.8, w - 0.04, b, t), (x1 - 0.02, w - 0.1, b, m), (x1 + 0.06, w - 0.14, b, b + 0.4), corner=0.14, **c["skin"]),
        hull([(0, [w - 0.24, 0.03]), (0.92 * math.hypot(slope[0], slope[2]), [w - 0.3, 0.03])], outline=SQUARE, at=[x1 - 0.02, 0, m + 0.06], aim=slope, **G),
        box(x1 - 1.35, x1 - 0.72, w - 0.09, w - 0.01, m, t - 0.22, mirror="y", nose=(w - 0.09, w - 0.01, m, t - 0.42), **G),
        box(x0 + 0.02, x1 - 0.5, -w + 0.1, w - 0.1, t - 0.02, t + 0.06, **c["second"]),
        loft((x1 - 0.5, w - 0.02, b + 0.02, b + 0.34), (x1 + 0.1, w - 0.1, b + 0.02, b + 0.34), corner=0.2, **c["second"]),
        rods([[[x0 + 0.3, 0.8 * w, t], [x0 + 0.3, 0.8 * w, t + 1.3], 0.012], [[x1 - 0.9, -0.8 * w, t + 0.14], [x1 - 0.9, 0.8 * w, t + 0.14], 0.035], [[x1 - 0.9, 0.7 * w, t], [x1 - 0.9, 0.7 * w, t + 0.14]], [[x1 - 0.55, w - 0.04, m + 0.3], [x1 - 0.4, w + 0.24, m + 0.35], 0.02], [[x1 - 0.4, w + 0.24, m + 0.1], [x1 - 0.4, w + 0.24, m + 0.5], 0.05], rail(L, 0.15, 0.02)], 0.025, mirror="y", **c["metal"]),
    ], [], WHY)


def retro_cab(kind):
    c, k, w, x0, h = RETRO, KINDS[kind], W2[kind], CAB[kind], CAB_H[kind]
    L = k["L"]
    span = L - x0
    top = 0.12 + 0.5 * h
    if kind == "buggy":
        return form(L, k["R"], [
            round_([(0.5, 0.2, 0.12, 0.42), (1.1, 0.62, 0.3, 0.4), (2.2, 0.7, 0.36, 0.36), (3.3, 0.6, 0.3, 0.3), (4.1, 0.34, 0.18, 0.24), (4.36, 0.1, 0.06, 0.22)], **c["second"]),
            ball([2.05, 0, 0.92], 0.66, n=10, **{"material": "glass-clear"}),
            hull([(0, 0.7), (0.07, 0.72), (0.12, 0.66)], curved=True, at=[2.05, 0, 0.68], aim=[0, 0, 1], **CHROME),
            box(1.72, 2.12, 0.06, 0.42, 0.66, 0.84, mirror="y", **c["dark"]),
            tilted([1.74, 0.24, 0.8], [-0.2, 0, 1], 0.5, 0.34, 0.1, mirror="y", **c["dark"]),
            rods([[[3.6, 0, 0.5], [4.25, 0, 0.32], 0.03], [[2.05, 0, 1.56], [2.05, 0, 2.1], 0.012], [[2.05, 0, 2.08], [2.05, 0, 2.14], 0.045], rail(L, 0.1, 0.02)], 0.02, **CHROME),
        ], [], WHY)
    return form(L, k["R"], [
        # A round nose like an airliner's, and one bubble the crew sit under.
        round_([(x0, 0.9 * w, 0.4 * h, top), (x0 + 0.3 * span, 0.94 * w, 0.44 * h, top), (x0 + 0.62 * span, 0.86 * w, 0.38 * h, 0.92 * top), (x0 + 0.88 * span, 0.52 * w, 0.24 * h, 0.76 * top), (L + 0.05, 0.12 * w, 0.06 * h, 0.66 * top)], **c["skin"]),
        round_([(x0 + 0.18 * span, 0.2 * w, 0.06 * h, top + 0.36 * h), (x0 + 0.32 * span, 0.6 * w, 0.26 * h, top + 0.24 * h), (x0 + 0.55 * span, 0.68 * w, 0.3 * h, top + 0.17 * h), (x0 + 0.76 * span, 0.52 * w, 0.24 * h, 0.95 * top + 0.08 * h), (x0 + 0.9 * span, 0.2 * w, 0.08 * h, 0.82 * top + 0.05 * h)], **G),
        # Ribs over the glass, the chrome nose and its whiskers.
        hull([(0, 0.2), (0.07, 0.27), (0.14, 0.2)], curved=True, at=[L - 0.07, 0, 0.66 * top], **CHROME),
        rods([[[L - 0.02, 0.12, 0.66 * top], [x0 + 0.72 * span, 0.76 * w, 0.8 * top], 0.028], [[x0 + 0.72 * span, 0.76 * w, 0.8 * top], [x0, 0.93 * w, 0.86 * top], 0.028], rail(L, 0.1, 0.02)], 0.03, mirror="y", **CHROME),
        round_([(x0, 0.91 * w, 0.08, 0.6 * top), (x0 + 0.35 * span, 0.95 * w, 0.1, 0.6 * top), (x0 + 0.66 * span, 0.84 * w, 0.08, 0.6 * top)], **c["second"]),
        tube([L - 0.5, 0.52 * w, 0.52 * top], [1, 0, 0], 0.5, 0.13, 0.19, mirror="y", **CHROME),
    ], [], WHY)


def soviet_cab(kind):
    c, k, w, x0, h = soviet(kind), KINDS[kind], W2[kind], CAB[kind], CAB_H[kind]
    L = k["L"]
    if kind == "buggy":
        # A bath of riveted plate with a wheel, two iron seats and one great lamp.
        return form(L, k["R"], [
            loft((x0 - 0.1, 0.66, 0.17, 0.78), (2.7, 0.7, 0.17, 0.78), (2.75, 0.7, 0.17, 0.66), (3.9, 0.62, 0.17, 0.6), (4.2, 0.55, 0.2, 0.42), corner=0.08, **c["skin"]),
            box(1.45, 1.92, 0.08, 0.54, 0.62, 0.86, mirror="y", **c["second"]),
            tilted([1.45, 0.31, 0.8], [-0.12, 0, 1], 0.62, 0.46, 0.05, mirror="y", **c["second"]),
            hull([(0, 0.2), (0.1, 0.25, {"hard": True}), (0.26, 0.25)], at=[3.55, 0, 0.86], ends=[None, "paint-white"], **c["dark"]),
            rods([[[2.72, 0.64, 0.7], [2.62, 0.6, 1.38], 0.03], [[2.62, 0.6, 1.38], [2.62, 0, 1.38], 0.03], [[3.65, 0, 0.55], [3.65, 0, 0.7], 0.05], [[1.2, 0.6, 0.7], [1.2, 0.6, 1.5], 0.035], [[1.2, 0.6, 1.5], [1.2, 0, 1.5], 0.035], [[0.35, 0.55, 0.2], [0.35, 0.55, 2.4], 0.01], rail(L, 0.12, 0.03)], 0.03, mirror="y", **c["dark"]),
            tilted([2.74, 0.31, 0.78], [-0.1, 0, 0.56], 0.55, 0.54, 0.02, mirror="y", **G),
            tilted([2.95, 0.0, 0.64], [1, 0, -0.03], 0.75, 0.05, 0.05, array=[step(1)], **c["dark"]),
        ], [], WHY)
    t = 0.17 + h
    m = 0.17 + 0.52 * h
    x1 = L - 0.02
    nose = 0.4 if kind == "dumper" else 0.75
    return form(L, k["R"], [
        # The cab stands up straight; the works sit in a bonnet before it, or under it.
        loft((x0, w - 0.05, 0.17, t - 0.12), (x0 + 0.12, w - 0.02, 0.17, t), (x1 - nose - 0.1, w - 0.02, 0.17, t), (x1 - nose, w - 0.06, 0.17, t - 0.14), corner=0.1, **c["skin"]),
        loft((x1 - nose - 0.05, 0.62 * w, 0.17, m - 0.12), (x1 - 0.06, 0.58 * w, 0.17, m - 0.2), (x1 + 0.02, 0.5 * w, 0.22, m - 0.3), corner=0.2, **c["skin"]),
        # Two flat panes under an iron brow.
        tilted([x1 - nose + 0.005, 0.46 * w, m + 0.02], [-0.02, 0, 1], t - m - 0.3, 0.76 * w, 0.03, mirror="y", **G),
        box(x1 - nose - 0.04, x1 - nose + 0.24, -w + 0.06, w - 0.06, t - 0.24, t - 0.18, nose=(-w + 0.06, w - 0.06, t - 0.32, t - 0.27), **c["dark"]),
        hull([(0, 0.24), (0.05, 0.24)], at=[x0 + 0.48 * (x1 - nose - x0), w - 0.05, m + 0.22], aim=[0, 1, 0], mirror="y", **G),
        hull([(0, 0.3), (0.06, 0.3)], at=[x0 + 0.48 * (x1 - nose - x0), w - 0.08, m + 0.22], aim=[0, 1, 0], mirror="y", **c["metal"]),
        # Lamps like dustbins, a stove pipe and a ladder.
        hull([(0, 0.12), (0.14, 0.23, {"hard": True}), (0.3, 0.23)], at=[x1 - 0.28, 0.82 * w, 0.42], mirror="y", **c["dark"]),
        rods([[[x0 + 0.1, -w - 0.08, 0.2], [x0 + 0.1, -w - 0.08, t + 0.7], 0.075], [[x0 + 0.1, -w - 0.08, t + 0.66], [x0 - 0.12, -w - 0.08, t + 0.82], 0.075], [[x0 + 0.9, w - 0.1, t - 0.1], [x0 + 0.9, w - 0.1, t + 1.7], 0.012], [[x1 - nose - 0.1, w + 0.03, 0.2], [x1 - nose - 0.1, w + 0.03, m], 0.02], [[x1 - nose - 0.42, w + 0.03, 0.2], [x1 - nose - 0.42, w + 0.03, m], 0.02], *([[x1 - nose - 0.42, w + 0.03, 0.35 + 0.27 * i], [x1 - nose - 0.1, w + 0.03, 0.35 + 0.27 * i], 0.015] for i in range(3)), rail(L, 0.0, 0.03)], 0.03, **c["dark"]),
    ], [], WHY)


# --- What each carries --------------------------------------------------------------------------------------------------------
def load_buggy(s):
    c, k = LOOKS[s], KINDS["buggy"]
    L = k["L"]
    if s == "retro":
        # A fin, and an engine that glows for show.
        return form(L, k["R"], [
            hull([(0, [0.03, 0.05]), (0.5, [0.045, 0.32], {"off": [0, 0.24]}), (0.62, [0.045, 0.36], {"off": [0, 0.3]}), (1.15, [0.02, 0.04])], outline=SQUARE, at=[0.12, 0.5, 0.55], aim=[1, 0, 0], mirror="y", **c["second"]),
            hull([(0, 0.13), (0.12, 0.2), (0.9, 0.22), (1.15, 0.08)], curved=True, at=[0.1, 0, 0.62], ends=["dark-opening", None], **CHROME),
            rods([[[0.35, 0.5, 0.35], [0.35, 0.5, 0.7], 0.03], rail(L, 0.08, 0.02)], 0.02, mirror="y", **CHROME),
        ], [], WHY)
    boxes = [box(0.25, 0.85, 0.06, 0.62, 0.3, 0.72, mirror="y", **c["second"]), box(0.9, 1.18, -0.6, 0.6, 0.3, 0.56, **c["load"])]
    if s == "soviet":
        boxes += [hull([(0, 0.16), (0.9, 0.16)], at=[0.55, -0.45, 0.9], aim=[0, 1, 0], **c["load"]), tilted([0.0, 0.0, 0.42], [1, 0, 0], 0.2, 0.7, 0.5, **c["skin"])]
    else:
        boxes += [hull([(0, 0.04), (0.04, 0.2), (0.1, 0.32)], curved=True, ends=[None, "open"], at=[0.5, 0.35, 1.72], aim=[-0.4, 0.2, 0.9], **c["second"])]
    return form(L, k["R"], [*boxes, rods([[[0.12, 0.66, 0.2], [0.12, 0.66, 0.6]], [[0.12, 0.66, 0.6], [1.2, 0.66, 0.6]], [[0.12, 0.66, 0.6], [0.12, 0, 0.6]], [[0.5, 0.35, 0.7], [0.5, 0.35, 1.74], 0.02], rail(L, 0.12, 0.02)] if s == "plain" else [[[0.12, 0.66, 0.2], [0.12, 0.66, 0.6]], [[0.12, 0.66, 0.6], [1.2, 0.66, 0.6]], [[0.12, 0.66, 0.6], [0.12, 0, 0.6]], rail(L, 0.12, 0.02)], 0.025, mirror="y", **c["metal"])], [], WHY)


def load_bus(s):
    c, k, w = LOOKS[s], KINDS["bus"], W2["bus"]
    L, x1 = k["L"], CAB["bus"]
    if s == "retro":
        h, mid = 0.44 * CAB_H["bus"], 0.12 + 0.5 * CAB_H["bus"]
        return form(L, k["R"], [
            round_([(0.1, 0.16 * w, 0.12 * h, mid + 0.2 * h), (0.8, 0.6 * w, 0.66 * h, mid + 0.1 * h), (2.0, 0.88 * w, 0.94 * h, mid), (3.4, 0.92 * w, h, mid), (x1 + 0.05, 0.91 * w, 0.92 * h, mid)], **c["skin"]),
            # One ribbon of window from end to end.
            round_([(1.0, 0.72 * w, 0.16, mid + 0.3 * h), (2.0, 0.9 * w, 0.2, mid + 0.26 * h), (3.4, 0.945 * w, 0.21, mid + 0.26 * h), (x1 + 0.03, 0.935 * w, 0.2, mid + 0.26 * h)], **G),
            round_([(0.9, 0.62 * w, 0.08, 0.55 * mid), (2.0, 0.86 * w, 0.1, 0.6 * mid), (3.4, 0.93 * w, 0.1, 0.6 * mid), (x1 + 0.03, 0.92 * w, 0.09, 0.6 * mid)], **c["second"]),
            # Fins, and the pipes of an engine that hums.
            hull([(0, [0.03, 0.03]), (0.55, [0.05, 0.62], {"off": [0, 0.6]}), (0.75, [0.05, 0.66], {"off": [0, 0.62]}), (2.6, [0.02, 0.04])], outline=SQUARE, at=[0.05, 0, mid + 0.6 * h], aim=[1, 0, 0], **c["second"]),
            hull([(0, [0.03, 0.03]), (0.4, [0.04, 0.3], {"off": [0, 0.26]}), (1.5, [0.02, 0.03])], outline=SQUARE, at=[0.1, 0.62 * w, mid], aim=[1, 0, 0], mirror="y", **c["second"]),
            hull([(0, 0.13), (0.1, 0.19), (1.2, 0.19), (1.5, 0.08)], curved=True, at=[-0.02, 0.42 * w, 0.5 * mid], mirror="y", ends=["dark-opening", None], **CHROME),
            rods([[[2.6, 0.6 * w, mid + 0.8 * h], [5.4, 0.6 * w, mid + 0.8 * h], 0.022], [[3.2, 0, mid + h], [3.2, 0, mid + h + 0.7], 0.014], [[3.2, 0, mid + h + 0.7], [3.2, 0, mid + h + 0.78], 0.06], rail(L, 0.1, 0.02)], 0.02, mirror="y", **CHROME),
        ], [], WHY)
    if s == "soviet":
        r, zc = 1.02, 1.28
        return form(L, k["R"], [
            # A pressure barrel with hoops, laid on the frame, and portholes with bolts round them.
            hull([(0, 0.55), (0.1, 0.8), (0.3, r, {"hard": True}), (5.75, r, {"hard": True}), (5.98, 0.8)], at=[0.12, 0, zc], **c["skin"]),
            hull([(0, r + 0.05), (0.1, r + 0.05)], at=[0.5, 0, zc], array=[step(5, 1.28)], **c["frame"]),
            hull([(0, 0.27), (0.09, 0.27), (0.1, 0.22)], at=[1.18, r - 0.09, zc + 0.24], aim=[0, 1, 0.15], mirror="y", array=[step(4, 1.28)], **c["metal"]),
            hull([(0, 0.2), (0.115, 0.2)], at=[1.18, r - 0.09, zc + 0.24], aim=[0, 1, 0.15], mirror="y", array=[step(4, 1.28)], **G),
            # The hatch behind with its hand wheel, boxes along the sills, bags on the roof.
            hull([(0, 0.52), (0.08, 0.52), (0.12, 0.44)], at=[0.12, 0, zc], aim=[-1, 0, 0], **c["second"]),
            box(1.0, 5.6, 0.86, 1.2, 0.17, 0.62, mirror="y", **c["load"]),
            lie(1.4, 3.6, 0.36, zc + r + 0.22, 0.24, mirror="y", **c["load"]),
            rods([[[0.7, 0.75, zc + r + 0.05], [5.5, 0.75, zc + r + 0.05]], [[0.7, 0.75, zc + r + 0.05], [0.7, 0.6, zc + r - 0.25]], [[5.5, 0.75, zc + r + 0.05], [5.5, 0.6, zc + r - 0.25]], [[3.1, 0.75, zc + r + 0.05], [3.1, 0.6, zc + r - 0.25]], [[0.7, 0.75, zc + r + 0.05], [0.7, 0, zc + r + 0.05]], [[5.5, 0.75, zc + r + 0.05], [5.5, 0, zc + r + 0.05]], [[-0.04, 0.16, zc], [-0.12, 0.16, zc]], [[-0.12, 0.2, zc - 0.2], [-0.12, 0.2, zc + 0.2]], [[-0.12, 0.2, zc + 0.2], [-0.12, 0, zc + 0.24]], [[-0.12, 0.2, zc - 0.2], [-0.12, 0, zc - 0.24]], rail(L, 0.0, 0.03)], 0.025, mirror="y", **c["dark"]),
        ], [], WHY)
    t = 2.35
    return form(L, k["R"], [
        loft((0.12, w - 0.2, 0.3, t - 0.2), (0.32, w - 0.02, 0.2, t), (x1 - 0.12, w - 0.02, 0.2, t), (x1 + 0.02, w - 0.06, 0.22, t - 0.1), corner=0.2, **c["second"]),
        box(0.75, 1.65, w - 0.08, w, 1.3, 1.85, mirror="y", array=[step(5, 1.04)], **G),
        box(0.4, x1 - 0.1, w - 0.07, w + 0.015, 0.72, 0.98, mirror="y", **c["skin"]),
        loft((0, w + 0.03, 0.16, t + 0.04), (0.09, w + 0.03, 0.16, t + 0.04), corner=0.2, at=[0.45, 0, 0], array=[step(3, 2.6)], **c["frame"]),
        # The way in is behind, a lock of its own; cool panels and a dish on the roof.
        box(-0.02, 0.2, -0.5, 0.5, 0.25, 2.0, **c["skin"]),
        box(1.2, 4.6, -0.75, 0.75, t + 0.06, t + 0.13, **{"material": "radiator-white"}),
        hull([(0, 0.05), (0.05, 0.22), (0.13, 0.38)], curved=True, ends=[None, "open"], at=[5.3, 0.4, t + 0.42], aim=[-0.4, 0.3, 0.85], **c["second"]),
        rods([[[5.3, 0.4, t - 0.05], [5.3, 0.4, t + 0.44], 0.035], [[0.6, -0.85, t - 0.05], [0.6, -0.85, t + 1.6], 0.014], *([[x, y, t - 0.05], [x, y, t + 0.08]] for x in (1.4, 4.4) for y in (-0.6, 0.6)), [[-0.02, -0.62, 0.2], [-0.02, -0.62, 1.9]], [[-0.02, 0.62, 0.2], [-0.02, 0.62, 1.9]], rail(L, 0.16, 0.02)], 0.025, **c["metal"]),
    ], [], WHY)


def load_truck(s):
    c, k, w = LOOKS[s], KINDS["truck"], W2["truck"]
    L, x1 = k["L"], CAB["truck"]
    if s == "soviet":
        crate = paint("#8b7750", "felt-white")
        return form(L, k["R"], [
            # Drop sides of ribbed plate, drums and crates, and a sheet lashed over the last of it.
            box(0.1, x1 - 0.2, -w - 0.02, w + 0.02, 0.18, 0.3, **c["frame"]),
            box(0.1, x1 - 0.2, w - 0.04, w + 0.03, 0.3, 0.86, mirror="y", **c["skin"]),
            box(0.3, 0.4, w + 0.02, w + 0.08, 0.2, 0.88, mirror="y", array=[step(8, 0.72)], **c["frame"]),
            box(0.08, 0.14, -w, w, 0.3, 0.86, **c["skin"]),
            hull([(0, 0.3), (0.05, 0.32), (0.4, 0.3), (0.45, 0.32), (0.85, 0.3)], at=[0.55, -0.72, 0.3], aim=[0, 0, 1], array=[step(3, 0.68), step(3, 0, 0.7)], **c["second"]),
            box(2.6, 3.7, -1.0, 0.9, 0.3, 1.3, **crate),
            loft((3.8, 0.7, 0.3, 1.2), (4.0, 1.05, 0.3, 1.45), (5.3, 1.05, 0.3, 1.35), (5.55, 0.7, 0.3, 1.15), corner=0.35, **c["load"]),
            rods([[[x, 1.16, 0.85], [x, 0.98, 1.42], 0.012] for x in (4.2, 4.9)] + [[[x, 0.98, 1.42], [x, 0, 1.5], 0.012] for x in (4.2, 4.9)] + [[[x, 1.0, 0.3], [x, 1.0, 1.32], 0.02] for x in (2.65, 3.65)] + [rail(L, 0.0, 0.03)], 0.02, mirror="y", **c["dark"]),
        ], [], WHY)
    return form(L, k["R"], [
        box(0.05, x1 - 0.15, -w - 0.03, w + 0.03, 0.2, 0.34, **c["frame"]),
        box(0.35, 2.75, -1.08, 1.08, 0.36, 1.75, **c["load"]),
        box(0.42, 0.52, 1.06, 1.12, 0.42, 1.7, mirror="y", array=[step(8, 0.32)], **paint("#345c82")),
        box(3.0, 4.2, -1.05, 1.05, 0.36, 1.15, **c["second"]),
        lie(4.35, 5.6, 0.5, 0.82, 0.44, mirror="y", **c["second"]),
        box(3.35, 3.85, -0.6, 0.6, 1.15, 1.5, **c["skin"]),
        rods([[[x, 1.14, 0.3], [x, 1.14, 1.22]] for x in (3.1, 4.1)] + [[[x, 1.14, 1.22], [x, 0, 1.22]] for x in (3.1, 4.1)] + [[[x1 - 0.22, 0.95, 0.3], [x1 - 0.22, 0.95, 2.0], 0.045], [[x1 - 0.22, 0.95, 2.0], [x1 - 0.22, 0, 2.0], 0.045], [[x1 - 0.22, 0.95, 1.1], [x1 - 0.22, 0, 1.1]], rail(L, 0.1, 0.02)], 0.022, mirror="y", **c["metal"]),
    ], [], WHY)


def load_tanker(s):
    c, k, w = LOOKS[s], KINDS["tanker"], W2["tanker"]
    L, x1 = k["L"], CAB["tanker"]
    if s == "retro":
        return form(L, k["R"], [
            # One silver drop of fuel, with a belt and fins.
            round_([(0.05, 0.08, 0.08, 1.25), (0.9, 0.55, 0.55, 1.2), (2.2, 0.98, 0.96, 1.24), (3.9, 1.1, 1.06, 1.28), (5.3, 0.92, 0.88, 1.24), (x1 - 0.05, 0.36, 0.36, 1.2)], **c["load"]),
            hull([(0, [1.12, 1.08]), (0.12, [1.13, 1.09]), (0.24, [1.12, 1.08])], curved=True, at=[3.7, 0, 1.28], **CHROME),
            hull([(0, [0.9, 0.88]), (0.08, [0.95, 0.93])], at=[1.98, 0, 1.23], **CHROME),
            hull([(0, [0.03, 0.03]), (0.5, [0.05, 0.5], {"off": [0, 0.46]}), (0.7, [0.05, 0.52], {"off": [0, 0.46]}), (2.0, [0.02, 0.03])], outline=SQUARE, at=[0.1, 0, 1.6], aim=[1, 0, 0], **c["dark"]),
            hull([(0, [0.03, 0.03]), (0.5, [0.05, 0.4], {"off": [0, 0.36]}), (0.7, [0.05, 0.42], {"off": [0, 0.36]}), (1.8, [0.02, 0.03])], outline=SQUARE, at=[0.1, 0.2, 1.1], aim=[1, 0.0, 0], mirror="y", **c["dark"]),
            hull([(0, 0.3), (0.1, 0.34), (0.2, 0.22)], curved=True, at=[3.8, 0, 2.3], aim=[0, 0, 1], **CHROME),
            rods([[[1.6, 0.5, 0.2], [1.8, 0.55, 0.7], 0.07], [[4.6, 0.6, 0.2], [4.5, 0.6, 0.7], 0.07], [[2.2, 0.95, 0.35], [5.2, 0.95, 0.35], 0.05], [[2.6, 0.95, 0.35], [2.6, 0.7, 0.75], 0.03], [[4.6, 0.95, 0.35], [4.6, 0.7, 0.75], 0.03], rail(L, 0.1, 0.02)], 0.05, mirror="y", **CHROME),
        ], [], WHY)
    if s == "soviet":
        return form(L, k["R"], [
            hull([(0, 0.6), (0.1, 0.94, {"hard": True}), (5.7, 0.94, {"hard": True}), (5.8, 0.6)], at=[0.25, 0, 1.22], **c["load"]),
            hull([(0, 0.985), (0.09, 0.985)], at=[0.75, 0, 1.22], array=[step(6, 0.95)], **c["frame"]),
            box(0.9, 1.15, -0.9, 0.9, 0.17, 0.7, array=[step(3, 1.95)], **c["frame"]),
            # A box of taps, two humps to fill it by, and a pump someone has painted red.
            hull([(0, 0.34), (0.3, 0.34, {"hard": True}), (0.34, 0.26)], at=[1.9, 0, 2.08], aim=[0, 0, 1], array=[step(2, 2.4)], **c["frame"]),
            box(-0.05, 0.3, -0.55, 0.55, 0.2, 0.95, **c["second"]),
            hull([(0, 0.13), (3.4, 0.13)], at=[1.2, 1.12, 0.42], mirror="y", **c["dark"]),
            hull([(0, 0.2), (0.4, 0.2)], at=[-0.08, 0.3, 0.55], aim=[-1, 0, 0], array=[step(1)], **paint("#9c2f22")),
            rods([[[1.0, 0.34, 2.2], [5.4, 0.34, 2.2], 0.03], [[1.0, 0.34, 2.2], [1.0, 0.34, 2.05]], [[5.4, 0.34, 2.2], [5.4, 0.34, 2.05]], [[0.05, 0.22, 0.9], [0.05, 0.22, 2.2]], *([[0.05, 0.22, 1.1 + 0.27 * i], [0.05, 0, 1.1 + 0.27 * i]] for i in range(5)), [[0.05, 0.22, 2.2], [1.0, 0.34, 2.2]], rail(L, 0.0, 0.03)], 0.022, mirror="y", **c["dark"]),
        ], [], WHY)
    return form(L, k["R"], [
        lie(0.3, 6.05, 0.58, 0.86, 0.58, mirror="y", **c["second"]),
        hull([(0, 0.6), (0.1, 0.6)], at=[1.0, 0.58, 0.86], mirror="y", array=[step(4, 1.4)], **c["load"]),
        lie(0.7, 5.6, 0.0, 1.68, 0.46, **c["second"]),
        hull([(0, 0.48), (0.1, 0.48)], at=[1.0, 0, 1.68], array=[step(4, 1.4)], **c["load"]),
        box(0.02, 0.32, -0.85, 0.85, 0.22, 0.9, **c["skin"]),
        hull([(0, 0.16), (0.05, 0.2), (0.16, 0.2)], at=[0.02, 0.42, 0.55], aim=[-1, 0, 0], mirror="y", **c["dark"]),
        rods([[[1.0, 0.4, 2.2], [5.4, 0.4, 2.2]], [[1.0, 0.4, 2.2], [1.0, 0.4, 1.9]], [[5.4, 0.4, 2.2], [5.4, 0.4, 1.9]], [[3.2, 0.4, 2.2], [3.2, 0.4, 1.9]], [[0.2, 0.3, 0.9], [0.2, 0.3, 2.0], 0.05], [[0.2, 0.3, 2.0], [0.8, 0.2, 1.75], 0.05], [[0.5, 1.2, 0.3], [5.8, 1.2, 0.3], 0.04], rail(L, 0.15, 0.02)], 0.025, mirror="y", **c["metal"]),
    ], [], WHY)


def load_dumper(s):
    c, k, w = soviet("dumper") if s == "soviet" else LOOKS[s], KINDS["dumper"], W2["dumper"]
    L, x1 = k["L"], CAB["dumper"]
    rock = {"material": "rock", "colour": "#6f675d"}
    tub = lambda **kw: hull([(x, [ww, (z1 - z0) / 2], {"off": [0, (z0 + z1) / 2]}) for x, ww, z0, z1 in ((-0.35, 1.5, 1.25, 1.75), (0.7, 1.75, 0.55, 2.1), (4.2, 1.75, 0.42, 2.2), (4.95, 1.75, 1.2, 2.3))], outline=[[-1, 1], [1, 1], [0.8, -1], [-0.8, -1]], **kw)
    heap = hull([(x, [ww, h], {"off": [0, z]}) for x, ww, h, z in ((-0.1, 0.9, 0.12, 1.72), (0.9, 1.5, 0.45, 2.05), (2.2, 1.6, 0.68, 2.2), (3.4, 1.55, 0.55, 2.2), (4.6, 1.1, 0.15, 2.15))], sides=9, **rock)
    ribs = box(0.55, 0.72, 1.5, 1.83, 0.7, 2.1, mirror="y", array=[step(4, 1.15)], tail=(1.5, 1.83, 0.7, 2.1), **c["frame"])
    lip = box(4.5, 6.6, -1.7, 1.7, 2.34, 2.46, **(c["skin"] if s == "soviet" else c["load"]))
    more = [ball([1.0 + i * 1.25, (-1) ** i * 0.55, 2.3], 0.42 - 0.05 * i, n=5, sides=6, **rock) for i in range(2)]
    return form(L, k["R"], [tub(**(c["second"] if s == "soviet" else paint("#d3a02c"))), heap, ribs, lip, *more,
        hull([(0, 0.11), (1.6, 0.11), (1.62, 0.07), (2.6, 0.07)], at=[4.6, 0.62, 0.1], aim=[-0.8, 0, 0.32], mirror="y", **c["metal"]),
        rods([[[0.5, 0.6, 0.12], [0.5, 0.6, 0.75], 0.1], [[5.0, 1.6, 2.3], [4.6, 1.6, 0.9], 0.05], rail(L, 0.0, 0.03)], 0.05, mirror="y", **c["dark"])], [], WHY)


def load_crane(s):
    c, k, w = soviet("crane") if s == "soviet" else LOOKS[s], KINDS["crane"], W2["crane"]
    L, xt = k["L"], 2.4
    far, foot, tip = L + 0.65, [xt + 0.35, 1.35], [L + 0.65, 2.62]
    # A wheel's axle across the boom's end, and the hook under it.
    hang = rods([[[far, -0.2, tip[1]], [far, 0.2, tip[1]], 0.06], [[far, 0, tip[1]], [far, 0, 1.25], 0.012], [[far, 0, 1.25], [far, 0, 1.0], 0.07], [[far, 0, 1.0], [far + 0.14, 0, 0.86], 0.035], [[far + 0.14, 0, 0.86], [far, 0, 0.76], 0.035], rail(L, 0.0, 0.03)], 0.02, **c["dark"])
    legs = rods([q for x in (0.35, 5.6) for q in ([[x, 0.6, 0.0], [x, 1.5, 0.02], 0.09], [[x, 1.5, 0.12], [x, 1.5, -0.55], 0.07], [[x, 1.5, -0.55], [x, 1.5, -0.6], 0.2])], 0.08, mirror="y", **(c["second"] if s != "plain" else paint("#d3a02c")))
    if s == "retro":
        return form(L, k["R"], [
            hull([(0, 1.0), (0.12, 1.06), (0.24, 1.0)], curved=True, at=[xt, 0, 0.3], aim=[0, 0, 1], **CHROME),
            round_([(0.3, 0.3, 0.2, 1.1), (1.0, 0.82, 0.58, 1.12), (2.2, 0.98, 0.68, 1.14), (3.1, 0.7, 0.5, 1.1), (3.5, 0.2, 0.15, 1.05)], **c["second"]),
            ball([2.5, -0.62, 1.5], 0.5, n=8, **G),
            # A boom like a swan's neck.
            hull([(0, [0.16, 0.24]), (1.6, [0.18, 0.34], {"off": [0, 0.42]}), (3.6, [0.14, 0.26], {"off": [0, 0.5]}), (5.4, [0.1, 0.17], {"off": [0, 0.3]}), (math.hypot(far - 2.6, 1.0), [0.07, 0.1])], curved=True, at=[2.6, 0.2, 1.6], aim=[far - 2.6, -0.2, 1.0], **c["skin"]),
            hull([(0, 0.24), (0.1, 0.24)], at=[far, -0.05, tip[1]], aim=[0, 1, 0], **CHROME), hang, legs,
        ], [], WHY)
    bw, bh = (0.3, 0.3) if s == "plain" else (0.34, 0.34)
    n = 10
    P = lambda t, a, b: [round(foot[0] + (tip[0] - foot[0]) * t, 3), round(a * bw * (1 - 0.55 * t), 3), round(foot[1] + (tip[1] - foot[1]) * t + b * bh * (1 - 0.6 * t), 3)]
    lattice = rods([[P(0, 1, b), P(1, 1, b), 0.035] for b in (1, -1)] + [[P(i / n, 1, -1 if i % 2 else 1), P((i + 1) / n, 1, 1 if i % 2 else -1), 0.018] for i in range(n)] + [[P(i / n, 1, 1), P((i + 1) / n, -1, 1), 0.016] for i in range(n)], 0.03, mirror="y", **(paint("#d3a02c") if s == "plain" else c["second"]))
    return form(L, k["R"], [
        hull([(0, 0.95), (0.2, 0.95)], at=[xt, 0, 0.18], aim=[0, 0, 1], **c["dark"]),
        loft((0.5, 0.95, 0.42, 1.35), (0.7, 1.05, 0.4, 1.5), (2.9, 1.05, 0.4, 1.5), (3.1, 0.95, 0.42, 1.2), corner=0.06 if s == "soviet" else 0.2, **c["skin"]),
        box(0.25, 0.95, -1.0, 1.0, 0.45, 1.3, **c["dark"]),
        # The crane driver's own box, beside the boom.
        loft((2.35, 0.36, 0.45, 2.1), (3.2, 0.36, 0.45, 2.1), (3.65, 0.34, 0.45, 1.3), corner=0.12, at=[0, -0.98, 0], **G),
        rods([[[1.2, 0.5, 1.4], [1.7, 0.35, 2.5], 0.05], [[1.9, 0.5, 1.4], [1.7, 0.35, 2.5], 0.05], [[1.7, 0.35, 2.5], [far, 0.12, tip[1] + 0.1], 0.012], [[1.7, 0.35, 2.5], [0.7, 0.35, 1.4], 0.016]], 0.03, mirror="y", **c["metal"]),
        lattice, hang, legs,
    ], [], WHY)


FRAMES = {"plain": plain_frame, "retro": retro_frame, "soviet": soviet_frame}
CABS = {"plain": plain_cab, "retro": retro_cab, "soviet": soviet_cab}
LOADS = {"buggy": load_buggy, "bus": load_bus, "truck": load_truck, "tanker": load_tanker, "dumper": load_dumper, "crane": load_crane}

ivory = lambda W, R: wheel(W, R, tyre=paint("#e4dcc6"), hub=CHROME, cleats=0, bulge=0.14, rim=0.62, disc=0.7, cap="#4fa09b", why=WHY)
iron = lambda W, R: wheel(W, R, tyre=paint("#7b7e78", "truss-metal"), hub=paint("#5c6146"), cleats=20, cleat=0.03, cleat_wide=0.05, slant=0.45, rim=0.84, spokes=10, disc=0.5, cap="#8a4a30", cleat_colour="#5b5e59", why=WHY)
WHEELS = {"plain": mesh, "retro": ivory, "soviet": iron}
WORD = {"buggy": "open buggy", "bus": "crew bus", "truck": "truck", "tanker": "tanker", "dumper": "dump truck", "crane": "crane"}
TREAD = {"plain": "wire mesh", "retro": "white", "soviet": "iron"}
YEAR = {"plain": 2045, "retro": 2050, "soviet": 2030}

ABOUT = {
    "hare": ("Hare", "buggy", "plain", "Two seats, a hoop to hold on to and a shelf behind for whatever broke today. Every base has a few by the door."),
    "camel": ("Camel", "bus", "plain", "Twelve people and their bags, out to the pad and back. It has its own air, its own lock behind, and a radiator for a roof."),
    "ox": ("Ox", "truck", "plain", "A flat bed with ties along both sides. It carries what a ship brought down to wherever it was meant to be."),
    "otter": ("Otter", "tanker", "plain", "Three tanks and a pump. It goes back and forth between the fuel tanks and the ships, and has right of way."),
    "rhino": ("Rhino", "dumper", "plain", "Twenty five tonnes of rock at a time, up out of the pit and over to the crusher, all day and all night."),
    "giraffe": ("Giraffe", "crane", "plain", "It puts its four feet down, swings round and lifts fifteen tonnes. New rooms go up wherever it has been."),
    "swallow": ("Swallow", "buggy", "retro", "Two seats under one glass bubble, a fin on each side and a good deal of chrome. The future as it was going to be, for two."),
    "swan": ("Swan", "bus", "retro", "A long white hull with one ribbon of window and a fin behind. Hats and gloves were expected."),
    "pelican": ("Pelican", "tanker", "retro", "One golden drop of fuel on six covered wheels. Somebody polishes it."),
    "stork": ("Stork", "crane", "retro", "A crane with a long curved neck and a glass blister for its driver, who has the best view on the base."),
    "zayats": ("Zayats", "buggy", "soviet", "A bath of iron plate with four wire wheels, two seats and one great lamp. The name means hare. It has been mended before and will be again."),
    "verblyud": ("Verblyud", "bus", "soviet", "A pressure barrel with portholes, hoops and a hand wheel on its hatch, laid on a truck. The name means camel, and it rides like one."),
    "byk": ("Byk", "truck", "soviet", "Drop sides, drums and crates, and a sheet lashed over the rest. The name means bull. It starts in any cold if hit in the right place."),
    "vydra": ("Vydra", "tanker", "soviet", "One hooped tank, two filling humps and a pump somebody painted red. The name means otter."),
    "nosorog": ("Nosorog", "dumper", "soviet", "A rust red tub of rock behind a cab with a stove pipe. The name means rhinoceros."),
    "zhuravl": ("Zhuravl", "crane", "soviet", "A lattice boom on a turning house of plate. The name means crane, the bird and the machine both, as it does in English."),
}


def cabs_lamps(kind, style):
    k, w = KINDS[kind], W2[kind]
    L = k["L"]
    if kind == "buggy":
        return [(3.8, 0.0, 0.86)] if style == "soviet" else [(L - (0.35 if style == "retro" else 0.12), 0.4, 0.4), (L - (0.35 if style == "retro" else 0.12), -0.4, 0.4)]
    top = 0.12 + 0.5 * CAB_H[kind]
    x, y, z = {"plain": (L + 0.02, 0.72 * w, 0.42), "retro": (L - 0.06, 0.52 * w, 0.52 * top), "soviet": (L - 0.02, 0.82 * w, 0.42)}[style]
    return [(x, y, z), (x, -y, z)]


for slug, (name, kind, style, about) in ABOUT.items():
    k = KINDS[kind]
    y, z, W, R = k["wheel"]
    body = [("chassis", "its frame", (lambda f=FRAMES[style], q=kind: f(q)), k["t"][0]), ("cab", "its cab", (lambda f=CABS[style], q=kind: f(q)), k["t"][1]), ("load", {"bus": "its cabin", "crane": "its crane", "tanker": "its tanks", "dumper": "its tub", "truck": "its bed", "buggy": "its rack"}[kind], (lambda f=LOADS[kind], q=style: f(q)), k["t"][2])]
    CRAFT[slug] = {
        "name": f"{name} {WORD[kind]}", "size": (k["L"], k["R"]), "crew": k["crew"], "year": YEAR[style], "loads": k["loads"], "turn": k["turn"], "store": k["store"], "about": about,
        **({"room": k["room"], "roomy": 2} if "room" in k else {}), "rail": 0.0,
        "body": body, "wheels": (k["xs"], y, z, W, R, WHEELS[style], k["wheel_t"], k["watts"], k["speed"]), "lamps": cabs_lamps(kind, style),
        **({"shares": (f"{style}-truck-wheel", f"Truck wheel, {TREAD[style]}, with its own motor")} if W == KINDS["truck"]["wheel"][2] else {}),
    }
    WORK[slug] = {"jobs": {"buggy": ["crew", "survey", "guard"], "bus": ["bus"], "truck": ["haul"], "tanker": ["fuel"], "dumper": ["dig"], "crane": ["build"]}[kind], "look": style}

# Which pack holds which: the plain set and enough of the other two for any base go in the base set, the rest where they suit.
BASE = ["hare", "camel", "ox", "otter", "rhino", "giraffe", "swallow", "swan", "zayats", "byk", "vydra"]
SPACE_OPERA = ["pelican", "stork"]
FOR_ALL_MANKIND = ["verblyud", "nosorog", "zhuravl"]
