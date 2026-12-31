"""A base's boats, and the dock they lie at (WC1), for the base maker to moor where there is liquid beside a base
(packages/renderer/src/base-shore.ts) and for anyone to put down on a sea, a lake or a river of any liquid.

Kinds: launch (small and open), workboat (a crane and a deck) and ferry (people and loads across). Styles as the ground
vehicles' (styled_vehicles.py): `plain`, `retro` and `soviet`. How deep one sits is never written here: it follows from its
mass, how much of the surface it covers and what the liquid weighs, so every hull is deep enough for methane, which holds up
less than half what water does. All of our own drawing and sizes: no real maker's boat, no film's, no marks.
"""
import math

from styled_vehicles import CHROME, G, PLAIN, RETRO, SOVIET, YEAR, rail, round_
from vehicle_kit import SQUARE, box, ends, form, hull, lights, loft, paint, pt, rods, solids, tilted, tube
from working_vehicles import SIZE, ball, step

WHY = "ours: a base's own boat"
STRIPES = {"material": "hazard-stripes"}
ROPE = paint("#b9a274", "felt-white")
RUBBER = paint("#1f2022")
LOOKS = {"plain": PLAIN, "retro": RETRO, "soviet": SOVIET}

# Length, half beam, how deep the hull is and how much of that is under its drawn line, m; tonnes of hull and works; share
# of length by beam it covers at the surface; crew, load t, motor W, top speed m/s, stored J.
KINDS = {
    "launch": {"L": 5.6, "B": 1.05, "deep": 0.95, "keel": 0.3, "t": (0.85, 0.15), "fill": 0.72, "crew": 2, "loads": 0.5, "watts": 1.5e4, "speed": 7.0, "store": 4.0e8},
    "workboat": {"L": 11.5, "B": 2.0, "deep": 2.1, "keel": 0.75, "t": (11.0, 5.0), "fill": 0.8, "crew": 3, "loads": 8.0, "watts": 9.0e4, "speed": 5.5, "store": 1.0e10},
    "ferry": {"L": 18.0, "B": 3.2, "deep": 2.4, "keel": 0.9, "t": (38.0, 16.0), "fill": 0.88, "crew": 2, "loads": 40.0, "watts": 2.0e5, "speed": 6.0, "store": 3.0e10},
}
FULL = [[-1, 1], [1, 1], [0.97, 0.1], [0.8, -0.72], [0.3, -1], [-0.3, -1], [-0.8, -0.72], [-0.97, 0.1]]
VEE = [[-1, 1], [1, 1], [0.93, 0.0], [0.62, -0.62], [0, -1], [-0.62, -0.62], [-0.93, 0.0]]


def shell(cuts, outline=FULL, **kw):
    """A boat's hull through cuts of (x, half beam, bottom, gunwale)."""
    return hull([(x, [b, (z1 - z0) / 2], {"off": [0, (z0 + z1) / 2]}) for x, b, z0, z1 in cuts], outline=outline, **kw)


def lines(kind, sheer=0.0, stern=0.92, bow=0.06):
    """The cuts of a kind's hull: `sheer` is how much its bow and stern rise, m."""
    k = KINDS[kind]
    L, B, z0 = k["L"], k["B"], -k["keel"]
    z1 = z0 + k["deep"]
    return [(0.0, stern * B, z0 + 0.12 * k["deep"], z1 + 0.35 * sheer), (0.18 * L, 0.99 * B, z0, z1), (0.55 * L, B, z0, z1), (0.76 * L, 0.84 * B, z0 + 0.03 * k["deep"], z1 + 0.3 * sheer), (0.9 * L, 0.5 * B, z0 + 0.14 * k["deep"], z1 + 0.7 * sheer), (L, bow * B, z0 + 0.42 * k["deep"], z1 + sheer)]


def strake(cuts, lift=0.0, thick=0.05, out=0.05):
    """A rubbing strip along a hull's edge, one side; the other is mirrored."""
    return [[[a[0], a[1] + out - 0.02, a[3] - 0.1 + lift], [b[0], b[1] + out - 0.02, b[3] - 0.1 + lift], thick] for a, b in zip(cuts, cuts[1:])]


# --- Launches ----------------------------------------------------------------------------------------------------------------
def launch_hull(s):
    c, k = LOOKS[s], KINDS["launch"]
    L, B = k["L"], k["B"]
    if s == "retro":
        cuts = lines("launch", sheer=0.1, stern=0.7, bow=0.03)
        return form(L, 1.4, [
            # A varnished runabout: long foredeck, two cockpits, a chrome cutwater.
            shell(cuts, VEE, **c["skin"]),
            shell([(x if i else 0.02, 0.97 * b, z1 - 0.03, z1 + 0.05) for i, (x, b, _, z1) in enumerate(cuts)], SQUARE, **c["dark"]),
            box(1.0, 1.75, -0.7, 0.7, 0.66, 0.73, **paint("#1d1b1a")), box(2.3, 3.05, -0.72, 0.72, 0.66, 0.73, **paint("#1d1b1a")),
            rods([*strake(cuts, 0.02, 0.028), [[L - 0.02, 0, 0.1], [L + 0.05, 0, 0.78], 0.035], [[4.0, 0, 0.74], [5.1, 0, 0.78], 0.02], rail(L, 0.5, 0.01)], 0.02, mirror="y", **CHROME),
        ], [], WHY)
    if s == "soviet":
        cuts = lines("launch", sheer=0.12, stern=0.95, bow=0.3)
        return form(L, 1.4, [
            # Riveted plate, square at both ends, with old tyres down its sides.
            shell(cuts, FULL, **c["skin"]),
            box(0.3, 4.4, -0.86, 0.86, 0.6, 0.68, **c["frame"]),
            box(0.1, 4.7, 0.9, 1.0, 0.6, 0.86, mirror="y", **c["skin"]),
            hull([(0, 0.3), (0.12, 0.3)], at=[0.9, B - 0.03, 0.42], aim=[0, 1, 0], mirror="y", array=[step(3, 1.35)], **RUBBER),
            rods([*strake(cuts, 0.0, 0.045), [[5.2, 0.12, 0.7], [5.2, 0.12, 0.98], 0.05], rail(L, 0.4, 0.02)], 0.03, mirror="y", **c["dark"]),
        ], [], WHY)
    cuts = lines("launch", sheer=0.06, stern=0.96, bow=0.42)
    return form(L, 1.4, [
        shell(cuts, FULL, **c["skin"]),
        box(0.35, 4.6, -0.8, 0.8, 0.6, 0.67, **c["second"]),
        # A fat fender all round, as a boat that bumps into things wants.
        rods([*strake(cuts, 0.04, 0.11, 0.06), [[0.02, 0.0, 0.62], [0.02, 1.0, 0.62], 0.11]], 0.1, mirror="y", **c["dark"]),
        shell([(4.55, 0.7, 0.62, 0.82), (5.2, 0.42, 0.64, 0.8), (5.5, 0.2, 0.66, 0.76)], SQUARE, **c["second"]),
        rods([rail(L, 0.4, 0.01)], 0.01, **c["metal"]),
    ], [], WHY)


def launch_works(s):
    c, k = LOOKS[s], KINDS["launch"]
    L = k["L"]
    motor = lambda **kw: [hull([(0, [0.2, 0.17]), (0.12, [0.24, 0.24]), (0.42, [0.22, 0.24]), (0.56, [0.14, 0.14])], outline=SQUARE, at=[-0.42, 0, 0.86], **kw), rods([[[-0.2, 0, 0.8], [-0.2, 0, -0.42], 0.06], [[-0.34, 0, -0.42], [0.0, 0, -0.42], 0.08], [[-0.12, 0, 0.62], [0.2, 0, 0.66], 0.05], rail(L, 0.6, 0.012)], 0.05, **c["dark"])]
    if s == "retro":
        return form(L, 1.4, [
            tilted([3.1, 0, 0.72], [-0.3, 0, 0.34], 0.5, 1.5, 0.03, **G),
            box(1.02, 1.3, -0.66, 0.66, 0.7, 1.02, **c["second"]), box(2.32, 2.6, -0.68, 0.68, 0.7, 1.02, **c["second"]),
            # Twin fins, and a jet for a tail light.
            hull([(0, [0.02, 0.24], {"off": [0, 0.22]}), (0.25, [0.035, 0.2], {"off": [0, 0.18]}), (1.0, [0.015, 0.02])], outline=SQUARE, at=[0.0, 0.62, 0.68], aim=[1, 0, 0], mirror="y", **c["second"]),
            hull([(0, 0.1), (0.1, 0.16), (0.7, 0.16), (0.95, 0.05)], curved=True, at=[-0.12, 0, 0.72], ends=["dark-opening", None], **CHROME),
            rods([[[2.95, 0.35, 0.74], [2.72, 0.35, 0.98], 0.02], [[4.9, 0, 0.8], [4.9, 0, 1.2], 0.012], rail(L, 0.55, 0.012), [[0.15, 0, 0.5], [0.05, 0, -0.32], 0.05]], 0.02, mirror="y", **CHROME),
        ], [], WHY)
    if s == "soviet":
        return form(L, 1.4, [
            *motor(**c["second"]),
            # A wheelhouse like a sentry box with one great lamp, and a drum of fuel.
            loft((2.3, 0.5, 0.64, 2.05), (3.2, 0.5, 0.64, 2.05), corner=0.08, **c["skin"]),
            box(2.24, 3.3, -0.58, 0.58, 2.05, 2.12, **c["frame"]),
            box(3.17, 3.22, -0.4, 0.4, 1.4, 1.85, **G), box(2.45, 3.0, 0.48, 0.52, 1.4, 1.85, mirror="y", **G),
            hull([(0, 0.27), (0.8, 0.27)], at=[1.2, 0.35, 0.67], aim=[0, 0, 1], **c["load"]),
        ], [], WHY)
    return form(L, 1.4, [
        *motor(**c["second"]),
        # A wheel stand under a hoop, two benches and a box of tools.
        box(2.6, 3.0, -0.35, 0.35, 0.65, 1.45, nose=(-0.35, 0.35, 0.65, 1.3), **c["second"]),
        tilted([2.92, 0, 1.38], [-0.16, 0, 0.5], 0.46, 0.8, 0.02, **{"material": "glass-clear"}),
        box(1.2, 1.6, -0.78, 0.78, 0.66, 1.0, **c["dark"]), box(3.6, 4.2, -0.5, 0.5, 0.66, 1.02, **c["load"]),
        rods([[[0.7, 0.82, 0.62], [0.8, 0.78, 2.0], 0.035], [[0.8, 0.78, 2.0], [0.8, 0, 2.06], 0.035], [[0.8, 0.3, 2.04], [0.8, 0.3, 2.5], 0.012], [[1.9, 0.9, 0.62], [1.9, 0.9, 0.95]], [[1.9, 0.9, 0.95], [4.3, 0.88, 0.95]], [[4.3, 0.88, 0.95], [4.3, 0.84, 0.62]], rail(L, 0.55, 0.012)], 0.022, mirror="y", **c["metal"]),
    ], [], WHY)


# --- Workboats ---------------------------------------------------------------------------------------------------------------
def workboat_hull(s):
    c, k = LOOKS[s], KINDS["workboat"]
    L, B = k["L"], k["B"]
    deck = k["deep"] - k["keel"]
    cuts = lines("workboat", sheer=0.45 if s == "soviet" else 0.3, stern=0.95, bow=0.2 if s == "soviet" else 0.36)
    return form(L, 2.6, [
        shell(cuts, FULL, **(paint("#7d3a2a", "paint-tank") if s == "soviet" else c["skin"])),
        shell([(x if i else -0.03, 1.005 * b + 0.01, z1 - 0.55, z1 + 0.02) for i, (x, b, _, z1) in enumerate(cuts)], SQUARE, **(c["frame"] if s == "soviet" else c["dark"])),
        box(0.2, 8.6, -B + 0.2, B - 0.2, deck - 0.02, deck + 0.06, **c["frame"]),
        hull([(0, 0.36), (0.16, 0.36)], at=[1.2, B - 0.02, deck - 0.42], aim=[0, 1, 0], mirror="y", array=[step(6, 1.3)], **RUBBER),
        # Two propellers in rings under the stern, and the rudders behind them.
        hull([(0, 0.42), (0.34, 0.42)], at=[-0.05, 0.85, -0.36], mirror="y", ends=["dark-opening", "open"], **c["metal"]),
        rods([*strake(cuts, 0.05, 0.07), [[0.2, B - 0.2, deck], [0.2, B - 0.2, deck + 0.9], 0.03], [[0.2, B - 0.2, deck + 0.9], [6.6, B - 0.15, deck + 0.9], 0.03], *([[x, B - 0.17, deck], [x, B - 0.17, deck + 0.9], 0.03] for x in (1.8, 3.4, 5.0, 6.6)), [[10.4, 0.35, deck + 0.2], [10.4, 0.35, deck + 0.7], 0.1], rail(L, 0.4, 0.03)], 0.03, mirror="y", **c["metal"]),
    ], [], WHY)


def workboat_works(s):
    c, k = LOOKS[s], KINDS["workboat"]
    L = k["L"]
    d = k["deep"] - k["keel"]
    house = [loft((6.9, 1.35, d, d + 1.2), (9.3, 1.25, d, d + 1.2), corner=0.05 if s == "soviet" else 0.15, **c["second" if s == "plain" else "load"]),
             loft((7.1, 1.15, d + 1.15, d + 2.9), (8.5, 1.12, d + 1.15, d + 2.9), (8.85, 1.08, d + 1.15, d + 2.0), corner=0.05 if s == "soviet" else 0.15, **(c["skin"] if s == "plain" else paint("#cfc9b4", "paint-tank"))),
             box(6.95, 8.9, -1.25, 1.25, d + 2.88, d + 3.0, **c["frame"]),
             loft((7.3, 1.17, d + 1.95, d + 2.65), (8.5, 1.145, d + 1.95, d + 2.65), (8.68, 1.0, d + 2.0, d + 2.5), corner=0.05, **G)]
    boom = [[4.4, 0, d + 1.5], [1.0, 0, d + 3.6]]
    return form(L, 2.6, [
        *house,
        # A crane on a post, its hook over the open deck, and what it last picked up.
        hull([(0, 0.32), (1.3, 0.26), (1.7, 0.3)], at=[4.6, 0, d], aim=[0, 0, 1], **(paint("#d3a02c") if s == "plain" else c["second"])),
        box(1.6, 3.0, -1.1, 0.5, d + 0.06, d + 1.0, **c["load"] if s == "plain" else paint("#8b7750", "felt-white")),
        rods([[*boom, 0.14], [[4.6, 0, d + 0.9], [2.9, 0, d + 2.4], 0.07], [[1.0, 0, d + 3.6], [1.0, 0, d + 1.9], 0.015], [[1.0, 0, d + 1.9], [1.0, 0, d + 1.65], 0.08]], 0.05, **(paint("#d3a02c") if s == "plain" else c["second"])),
        rods([[[7.3, 0, d + 3.0], [7.3, 0, d + 5.0], 0.05], [[7.3, -0.6, d + 4.4], [7.3, 0.6, d + 4.4], 0.03], [[7.0, -0.8, d + 2.9], [7.0, -0.8, d + 4.1], 0.13], [[8.3, 0.5, d + 3.0], [8.3, 0.5, d + 3.35], 0.05], [[8.3, 0.1, d + 3.35], [8.3, 0.9, d + 3.35], 0.07], rail(L, d + 0.02, 0.03)], 0.03, **c["metal" if s == "plain" else "dark"]),
    ], [], WHY)


# --- Ferries -----------------------------------------------------------------------------------------------------------------
def ferry_hull(s):
    c, k = LOOKS[s], KINDS["ferry"]
    L, B = k["L"], k["B"]
    d = k["deep"] - k["keel"]
    if s == "retro":
        cuts = lines("ferry", sheer=0.35, stern=0.55, bow=0.05)
        return form(L, 3.8, [
            shell(cuts, VEE, **c["skin"]),
            shell([(x if i else -0.03, 1.012 * b + 0.01, z1 - 0.62, z1 - 0.38) for i, (x, b, _, z1) in enumerate(cuts)], SQUARE, **c["second"]),
            shell([(x, 0.96 * b, z1 - 0.02, z1 + 0.06) for x, b, _, z1 in cuts], SQUARE, **c["dark"]),
            hull([(0, 0.5), (0.4, 0.5)], at=[-0.1, 1.0, -0.35], mirror="y", ends=["dark-opening", "open"], **CHROME),
            rods([*strake(cuts, 0.06, 0.05), *([[a[0], 0.94 * a[1], a[3] + 0.95], [b[0], 0.94 * b[1], b[3] + 0.95], 0.025] for a, b in zip(cuts, cuts[1:])), *([[x, 0.94 * b, z1], [x, 0.94 * b, z1 + 0.95], 0.02] for x, b, _, z1 in cuts), rail(L, 0.4, 0.03)], 0.03, mirror="y", **CHROME),
        ], [], WHY)
    # A flat deck to drive onto, a ramp at the bow, square at both ends.
    cuts = [(0.0, 0.97 * B, -0.35, d), (0.12 * L, B, -k["keel"], d), (0.84 * L, B, -k["keel"], d), (0.94 * L, B, -0.3, d), (L, 0.98 * B, 0.7, d)]
    return form(L, 3.8, [
        shell(cuts, SQUARE, **c["skin"]),
        box(-0.04, L - 0.2, -B - 0.05, B + 0.05, d - 0.42, d - 0.12, **c["dark"]),
        box(0.3, L - 0.4, -B + 0.55, B - 0.55, d, d + 0.06, **c["frame"]),
        box(L - 0.35, L - 0.05, -B + 0.4, B - 0.4, d, d + 0.08, nose=(-B + 0.4, B - 0.4, d, d + 0.08), **STRIPES),
        tilted([L - 0.05, 0, d + 0.02], [0.55, 0, 1.0], 2.1, 2 * B - 1.2, 0.12, **c["metal"]),
        hull([(0, 0.55), (0.4, 0.55)], at=[-0.1, 1.9, -0.28], mirror="y", ends=["dark-opening", "open"], **c["metal"]),
        rods([[[0.2, B - 0.12, d + 1.0], [L - 1.2, B - 0.12, d + 1.0], 0.035], [[0.2, B - 0.12, d + 0.55], [L - 1.2, B - 0.12, d + 0.55], 0.025], *([[0.2 + 2.1 * i, B - 0.12, d], [0.2 + 2.1 * i, B - 0.12, d + 1.0], 0.035] for i in range(9)), rail(L, 0.4, 0.03)], 0.03, mirror="y", **c["metal"]),
    ], [], WHY)


def ferry_works(s):
    c, k = LOOKS[s], KINDS["ferry"]
    L = k["L"]
    d = k["deep"] - k["keel"]
    if s == "retro":
        return form(L, 3.8, [
            # One long glasshouse with a white roof, and a bridge like a teardrop on top.
            loft((2.6, 1.9, d + 0.05, d + 1.0), (4.0, 2.5, d + 0.05, d + 1.05), (11.5, 2.4, d + 0.05, d + 1.05), (14.2, 1.2, d + 0.05, d + 0.9), corner=0.12, **c["skin"]),
            loft((3.0, 1.85, d + 0.95, d + 2.2), (4.2, 2.4, d + 1.0, d + 2.25), (11.2, 2.3, d + 1.0, d + 2.25), (13.6, 1.1, d + 0.9, d + 1.7), corner=0.2, **G),
            loft((2.2, 1.9, d + 2.2, d + 2.4), (4.2, 2.65, d + 2.24, d + 2.46), (11.6, 2.5, d + 2.24, d + 2.46), (13.2, 1.3, d + 2.1, d + 2.26), corner=0.3, **c["second"]),
            round_([(7.6, 0.3, 0.2, d + 2.8), (8.6, 1.2, 0.62, d + 3.0), (10.2, 1.15, 0.62, d + 3.0), (11.4, 0.3, 0.2, d + 2.7)], **c["skin"]),
            round_([(9.0, 1.22, 0.2, d + 3.12), (10.2, 1.18, 0.2, d + 3.12), (11.2, 0.45, 0.16, d + 3.0)], **G),
            # A funnel with a wing on it: it smokes nothing.
            hull([(0, [0.75, 0.36]), (1.9, [0.6, 0.3], {"off": [0.5, 0]})], sides=14, at=[5.6, 0, d + 2.4], aim=[0, 0, 1], **c["dark"]),
            rods([[[4.0, 2.42, d + 1.62], [11.3, 2.34, d + 1.62], 0.03], [[8.6, 0, d + 3.6], [8.2, 0, d + 5.6], 0.05], [[8.35, 0.7, d + 4.9], [8.35, 0, d + 5.0], 0.03], rail(L, d + 0.1, 0.03)], 0.03, mirror="y", **CHROME),
        ], [], WHY)
    return form(L, 3.8, [
        # The bridge stands to one side on legs, so that a truck can drive the whole deck.
        loft((1.0, 0.75, d, d + 2.6), (5.4, 0.75, d, d + 2.6), corner=0.12, at=[0, 2.35, 0], **c["second"]),
        loft((2.2, 1.5, d + 2.6, d + 4.6), (4.6, 1.5, d + 2.6, d + 4.6), (5.1, 1.42, d + 2.6, d + 3.6), corner=0.12, at=[0, 1.7, 0], **c["skin"]),
        loft((2.4, 1.53, d + 3.55, d + 4.3), (4.6, 1.52, d + 3.55, d + 4.3), (4.86, 1.35, d + 3.6, d + 4.1), corner=0.05, at=[0, 1.7, 0], **G),
        box(2.0, 5.0, 0.1, 3.3, d + 4.58, d + 4.72, **c["second"]),
        box(8.2, 11.0, -1.4, 1.0, d + 0.06, d + 1.7, **c["load"]), box(11.6, 13.2, -1.2, 1.2, d + 0.06, d + 1.2, **paint("#d3a02c")),
        rods([[[2.6, 0.35, d], [2.6, 0.35, d + 2.7], 0.1], [[4.4, 0.35, d], [4.4, 0.35, d + 2.7], 0.1], [[2.6, 1.7, d + 4.7], [2.6, 1.7, d + 6.6], 0.06], [[2.6, 0.9, d + 5.9], [2.6, 2.5, d + 5.9], 0.04], [[3.6, 1.2, d + 4.7], [3.6, 1.2, d + 5.1], 0.06], [[3.6, 0.6, d + 5.1], [3.6, 1.8, d + 5.1], 0.08], *([[1.4 + 1.1 * i, 3.12, d + 0.9], [1.4 + 1.1 * i, 3.12, d + 1.0], 0.22] for i in range(4)), rail(L, d + 0.05, 0.03)], 0.04, **c["metal"]),
        tilted([8.15, -1.2, d + 0.3], [0, 1, 0], 2.0, 0.05, 1.1, **c["frame"]),
    ], [], WHY)


HULLS = {"launch": launch_hull, "workboat": workboat_hull, "ferry": ferry_hull}
WORKS = {"launch": launch_works, "workboat": workboat_works, "ferry": ferry_works}
WORD = {"launch": "launch", "workboat": "workboat", "ferry": "ferry"}
JOB = {"launch": "boat", "workboat": "workboat", "ferry": "ferry"}

ABOUT = {
    "coot": ("Coot", "launch", "plain", "A small open boat with a fender all the way round. It takes two people and their samples out and back, on water or on anything else that lies in a lake."),
    "beaver": ("Beaver", "workboat", "plain", "A wheelhouse, a crane and an open deck. It lays pipes and moorings, and fetches back whatever fell in."),
    "hippo": ("Hippo", "ferry", "plain", "A flat deck with a ramp at the bow and its bridge out to one side, so that a truck can drive on at one end. It sits low and is never in a hurry."),
    "tern": ("Tern", "launch", "retro", "A varnished runabout with a chrome bow, two cockpits and a fin on each side. Goggles are kept in the locker."),
    "cygnet": ("Cygnet", "ferry", "retro", "A long glasshouse on a white hull, with a bridge like a teardrop and a funnel that smokes nothing at all."),
    "utka": ("Utka", "launch", "soviet", "Riveted plate, old tyres down both sides and a wheelhouse like a sentry box. The name means duck."),
    "bobr": ("Bobr", "workboat", "soviet", "A rust red hull with a crane on it that was meant for something else. The name means beaver, and it has moved more than one river."),
}
ALL = list(ABOUT)


def lamps(kind, style):
    k = KINDS[kind]
    d = k["deep"] - k["keel"]
    if kind == "launch":
        return [(3.2, 0.0, 2.25)] if style == "soviet" else [(k["L"] - (0.6 if style == "retro" else 0.4), 0.0, 0.8 if style == "retro" else 0.86)]
    if kind == "workboat":
        return [(8.35, 0.2, d + 3.35), (8.35, 0.8, d + 3.35)]
    return [(11.2, 0.0, d + 3.2)] if style == "retro" else [(3.65, 0.75, d + 5.1), (3.65, 1.65, d + 5.1)]


# --- The dock ----------------------------------------------------------------------------------------------------------------
DOCKS = {"dock-float": {"L": 8.0, "R": 1.5, "t": 6.0}, "dock-head": {"L": 8.0, "R": 2.5, "t": 10.0}, "dock-quay": {"L": 14.0, "R": 4.0, "t": 28.0}}
DOCK_DEEP, DOCK_KEEL = 0.95, 0.45
PLANK, TIMBER = paint("#8d8069", "felt-white"), paint("#4b4138", "felt-white")


def piles(xs, y, down=-7.0, up=2.0):
    """Posts driven into the bed that the floats slide up and down on."""
    return rods([[[x, y, down], [x, y, up], 0.16] for x in xs], 0.16, mirror="y", **paint("#6d7174", "steel-bare"))


def dock_part(pid):
    k = DOCKS[pid]
    L, R = k["L"], k["R"]
    top = DOCK_DEEP - DOCK_KEEL
    n = round(L / 0.5)
    base = [
        box(0.1, L - 0.1, -R + 0.15, R - 0.15, -DOCK_KEEL, top - 0.12, **paint("#5f666b", "paint-tank")),
        box(0.02, 0.44, -R, R, top - 0.12, top, array=[step(n, L / n)], **PLANK),
        box(0.0, L, R - 0.16, R + 0.04, top - 0.3, top + 0.03, mirror="y", **TIMBER),
    ]
    if pid == "dock-float":
        return form(L, R, [*base, piles([4.0], R + 0.14),
            rods([rail(L, top - 0.05, 0.03), *([[x, R - 0.3, top], [x, R - 0.3, top + 0.28], 0.07] for x in (1.6, 6.4)), *([[x, R - 0.46, top + 0.22], [x, R - 0.14, top + 0.22], 0.05] for x in (1.6, 6.4))], 0.05, mirror="y", **paint("#2a2c30"))], [], WHY)
    if pid == "dock-head":
        return form(L, R, [*base, piles([1.2, 6.8], R + 0.14),
            hull([(0, 0.26), (0.18, 0.3), (0.36, 0.26)], at=[2.2, R + 0.02, top - 0.28], aim=[0, 1, 0], mirror="y", array=[step(3, 1.8)], **RUBBER),
            box(6.2, 7.2, -0.6, 0.6, top, top + 0.8, **PLAIN["skin"]),
            rods([rail(L, top - 0.05, 0.03), [[5.6, 0, top], [5.6, 0, top + 4.2], 0.07], *([[x, R - 0.4, top], [x, R - 0.4, top + 0.34], 0.09] for x in (1.4, 4.0, 6.9)), [[L - 0.05, 0.3, -0.8], [L - 0.05, 0.3, top + 0.8], 0.03], *([[L - 0.05, 0.3, -0.6 + 0.3 * i], [L - 0.05, 0, -0.6 + 0.3 * i], 0.02] for i in range(5))], 0.05, mirror="y", **paint("#2a2c30"))], [], WHY)
    return form(L, R, [*base, piles([1.5, 7.0, 12.5], R + 0.14),
        # Room to work: a jib crane, boxes waiting to go and a hut for whoever minds it.
        hull([(0, 0.55), (0.3, 0.55), (0.35, 0.3), (3.2, 0.24)], at=[10.6, 0, top], aim=[0, 0, 1], **paint("#d3a02c")),
        box(1.2, 3.8, -2.6, -0.4, top, top + 2.3, **PLAIN["second"]),
        box(4.8, 7.2, 0.5, 2.7, top, top + 1.3, **PLAIN["load"]),
        rods([rail(L, top - 0.05, 0.03), [[9.2, 0, top + 3.15], [14.6, 0, top + 4.6], 0.14], [[10.6, 0, top + 3.1], [10.6, 0, top + 4.6], 0.1], [[10.6, 0, top + 4.6], [14.4, 0, top + 4.55], 0.02], [[14.4, 0, top + 4.5], [14.4, 0, top + 1.8], 0.015], [[14.4, 0, top + 1.8], [14.4, 0, top + 1.5], 0.09], *([[x, s * (R - 0.45), top], [x, s * (R - 0.45), top + 0.42], 0.13] for x in (1.0, 5.2, 9.0, 13.0) for s in (1, -1)), [[2.5, -1.5, top + 2.3], [2.5, -1.5, top + 4.6], 0.05]], 0.05, **paint("#3a3d41"))], [], WHY)


DOCK_SAYS = {
    "dock-float": ("Dock float", "One length of a floating dock: a pontoon decked with planks, sliding on two posts, so that it goes up and down with whatever it floats on."),
    "dock-head": ("Dock head", "The end of a small dock: fenders, bollards, a ladder and a light."),
    "dock-quay": ("Quay", "The end of a working dock: a crane, a hut and room to stack what comes ashore."),
}


def of(fig, prefix=""):
    """The parts and designs of the boats and the dock, as a pack holds them. `fig(value, unit, why)` writes a figure the pack's way."""
    out, made = [], []

    def part(pid, name, L, R, shape, points, figures, year, alone=False):
        out.append({"id": f"{prefix}{pid}", "name": name, "kind": "truss", "alone": alone, "figures": figures, "points": points,
                    "shape": {"hint": "box", "length_m": L, "radius_m": R, "span_m": 2 * R, "solids": solids(shape), "shape_src": "ours"},
                    "scale": SIZE, "form": shape, "year": year, "year_src": "ours: when such a thing might first be built"})

    def floats(area, deep, keel):
        return {"waterplane_m2": fig(round(area, 2), "m2", "ours: how much of the surface it covers, from its length, beam and fullness"),
                "hull_deep_m": fig(deep, "m", "ours: from its bottom to its deck"), "hull_keel_m": fig(keel, "m", "ours: its bottom below the line its shape is drawn from")}

    for pid, (name, _) in DOCK_SAYS.items():
        k = DOCKS[pid]
        part(pid, name, k["L"], k["R"], dock_part(pid), ends(k["L"], 0.8), {"mass_t": fig(k["t"], "t", "ours: steel floats and timber, a quarter of a tonne for each square metre"), **floats(2 * k["R"] * k["L"], DOCK_DEEP, DOCK_KEEL)}, 2030)
    for slug, (name, kind, style, about) in ABOUT.items():
        k = KINDS[kind]
        L, B, R = k["L"], k["B"], {"launch": 1.4, "workboat": 2.6, "ferry": 3.8}[kind]
        part(f"{slug}-hull", f"{name}, its hull", L, R, HULLS[kind](style), ends(L), {
            "mass_t": fig(k["t"][0], "t", "ours: about what such a hull weighs, its motors and stores in it"), **floats(k["fill"] * 2 * B * L, k["deep"], k["keel"]),
            "load_t": fig(k["loads"], "t", "ours: what it carries"), "store_j": fig(k["store"], "J", "ours: hydrogen and oxygen through fuel cells"),
            "power_w": fig(k["watts"], "W", "ours: electric motors, enough for its top speed on water"), "top_speed_m_s": fig(k["speed"], "m s-1", f"ours: {k['speed'] * 3.6:.0f} km/h at most, on water"),
        }, YEAR[style], alone=True)
        part(f"{slug}-works", f"{name}, {'its motor and seats' if kind == 'launch' else 'its wheelhouse and crane' if kind == 'workboat' else 'its bridge and cabin'}", L, R, WORKS[kind](style), ends(L), {"mass_t": fig(k["t"][1], "t", "ours: about what such works weigh in light alloy")}, YEAR[style])
        title = f"{name} {WORD[kind]}"
        rows = [{"key": "hull", "part": f"{prefix}{slug}-hull"}, {"key": "works", "part": f"{prefix}{slug}-works", "on": "hull", "place": "front", "sink_m": L}]
        rows += [{"key": f"lamp-{i + 1}", "part": "vehicle-lamp", "on": "hull", "place": "front", "sink_m": round(L - x, 4), "ring_m": round(math.hypot(y, z), 4), "clock_deg": round(math.degrees(math.atan2(y, z)) % 360, 3)} for i, (x, y, z) in enumerate(lamps(kind, style))]
        made.append({"format": "sse.design/1", "id": f"{prefix}{slug}", "name": title, "class": "vehicle", "about": about, "vehicle": {"moves": "floats"},
                     "made": {"build": {"format": "sse.build/1", "name": title, "crew": k["crew"], "parts": rows}}})
    return out, made


def moored(prefix=""):
    """How a pack tells the base maker what each boat is for, and the room each takes, length by width, m."""
    return [{"id": f"{prefix}{slug}", "jobs": [JOB[kind]], "look": style, "size_m": [KINDS[kind]["L"], round(2 * KINDS[kind]["B"], 2)]} for slug, (_, kind, style, _) in ABOUT.items()]
