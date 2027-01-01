"""Working vehicles of our own for other worlds, each shaped by the ground and the air it works in. Six so far:

Badger (no air, dust), Marmot (no air, long trips) and Walrus (ice, deep cold) and Tortoise (heavy worlds) go in the base
set, Mole (Mars) in Starship to Mars: craft, Capybara (jungle, rivers) in Another Bug Hunt. Each pack's builder calls
`of(names, fig)` for its parts and designs. All sizes and figures are ours, for play. Looks (`form`) change no figure.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from vehicle_kit import around, box, ends, form, held, hubs, hull, loft, paint, pt, railed, rods, solids, tilted, tube, wheel  # noqa: E402

SIZE = {"law": "fixed", "stretch": False, "widen": False, "src": "comes in one size (ours)"}
OURS = "ours: a working vehicle of this size"
WHITE, GREY, DARK = paint("#dedcd3"), paint("#7f8387"), paint("#2a2c30")
ORANGE, YELLOW = paint("#c8642a"), paint("#d3a02c")
ALLOY = paint("#a9abad", "truss-metal")
GOLD = paint("#b08a45", "film-gold")
SILVER = paint("#c4c5c4", "film-silver")
FELT = paint("#d6d3c8", "felt-white")
GLASS = {"material": "glass-dark"}
RUBBER = paint("#26272a")
STRIPES = {"material": "hazard-stripes"}
STEEL = paint("#9a9c9e", "steel-bare")


def ball(at, r, n=8, **kw):
    """A round tank, its poles up and down."""
    st = [(r * (1 - math.cos(math.pi * i / n)), max(0.02 * r, r * math.sin(math.pi * i / n))) for i in range(n + 1)]
    return hull(st, curved=True, at=[at[0], at[1], at[2] - r], aim=[0, 0, 1], **kw)


def lie(x0, x1, y, z, r, cap=0.35, **kw):
    """A tank with round ends lying along the vehicle."""
    c = cap * r
    L = x1 - x0
    return hull([(0, 0.35 * r), (0.3 * c, 0.75 * r), (c, r), (L - c, r), (L - 0.3 * c, 0.75 * r), (L, 0.35 * r)], curved=True, at=[x0, y, z], aim=[1, 0, 0], **kw)


def step(n, dx=0, dy=0, dz=0):
    return {"n": n, "step": [dx, dy, dz]}


def arms(xs, y0, y1, z0, z1, r):
    """A sprung arm from the frame down to each wheel, and the hub's drum."""
    return [q for x in xs for q in ([[x - 0.45, y0, z0], [x, y1, z1], r], [[x + 0.45, y0, z0], [x, y1, z1], r], [[x, y1 - 0.12, z1], [x, y1 + 0.06, z1], 2.6 * r])]


# --- Badger: digs the soil of an airless world and bakes the oxygen out of it ------------------------------------------------
BA_X, BA_Y, BA_Z = (1.3, 4.3, 7.3), 1.25, -0.35


def badger_chassis():
    return form(9.0, 2.0, [
        box(0.2, 8.4, 0.62, 0.84, -0.16, 0.16, mirror="y", **GREY),
        box(0.3, 7.2, -1.12, 1.12, 0.16, 0.26, **WHITE),
        box(1.9, 6.4, -0.6, 0.6, -0.42, 0.14, **SILVER),
        rods(arms(BA_X, 0.75, BA_Y, 0.0, BA_Z, 0.055), 0.05, mirror="y", **ALLOY),
        box(0.12, 0.3, -1.12, 1.12, -0.12, 0.26, **STRIPES),
        # Dust guards, bent over each wheel: in no air thrown dust flies in clean arcs and lands on everything.
        hull([(0, [0.42, 0.02]), (0.42, [0.42, 0.02], {"off": [0, 0.24]}), (1.18, [0.42, 0.02], {"off": [0, 0.24]}), (1.6, [0.42, 0.02])], outline=[[-1, 1], [1, 1], [1, -1], [-1, -1]], at=[0.5, 1.58, 0.42], aim=[1, 0, 0], mirror="y", array=[step(3, 3.0)], **ORANGE),
        rods([[[x, 1.1, 0.2], [x, 1.5, 0.6], 0.03] for x in (0.95, 1.65, 3.95, 4.65, 6.95, 7.65)], 0.03, mirror="y", **ALLOY),
        # The arms that hold the digging drum out ahead, and their rams.
        rods([[[7.4, 0.73, 0.1], [8.9, 1.28, 0.2], 0.09], [[8.9, 1.28, 0.2], [9.5, 1.28, -0.1], 0.08], [[7.0, 0.73, 0.5], [8.5, 1.12, 0.26], 0.05], [[7.0, 0.73, 0.15], [7.0, 0.73, 0.52], 0.06]], 0.06, mirror="y", **YELLOW),
    ], [], OURS)


def badger_works():
    return form(9.0, 2.0, [
        # The furnace: a lagged pot, its collar, and the mirror over it that gathers the sun.
        hull([(0, 0.55), (0.2, 0.78, {"hard": True}), (1.35, 0.78, {"hard": True}), (1.6, 0.5), (1.75, 0.5)], at=[4.0, 0, 0.26], aim=[0, 0, 1], **GOLD),
        hull([(0, 0.84), (0.12, 0.84)], at=[4.0, 0, 0.62], aim=[0, 0, 1], array=[step(2, 0, 0, 0.72)], **GREY),
        # The hopper, and the belt that carries soil up to it.
        hull([(0, [0.3, 0.3]), (0.7, [0.72, 0.62]), (0.95, [0.72, 0.62])], outline=[[-1, 1], [1, 1], [1, -1], [-1, -1]], at=[5.35, 0, 1.0], aim=[0, 0, 1], **ORANGE),
        tilted([8.8, 0, 0.25], [-1.42, 0, 0.7], 3.5, 0.74, 0.16, **DARK),
        tilted([8.8, 0.42, 0.3], [-1.42, 0, 0.7], 3.5, 0.06, 0.34, mirror="y", **YELLOW),
        # The spout that drops baked soil behind.
        tilted([3.3, 0, 0.75], [-1, 0, -0.18], 3.7, 0.5, 0.3, **STEEL),
        rods([[[4.0, 0, 2.0], [4.0, 0.9, 1.9], 0.05], [[4.0, 0.9, 1.9], [2.2, 0.9, 1.5], 0.05], [[4.0, -0.9, 1.4], [2.2, -0.9, 1.4], 0.05], [[4.0, -0.7, 1.4], [4.0, -0.9, 1.4], 0.05], [[6.4, 0.5, 0.2], [6.3, 0.42, 1.55], 0.04], [[6.4, -0.5, 0.2], [6.3, -0.42, 1.55], 0.04],
              [[4.9, 0.6, 0.2], [5.1, 0.5, 1.3], 0.05], [[4.9, -0.6, 0.2], [5.1, -0.5, 1.3], 0.05], [[4.3, 0.5, 1.6], [4.3, 0.5, 2.78], 0.045], [[4.3, -0.5, 1.6], [4.3, -0.5, 2.78], 0.045]], 0.05, **ALLOY),
        # Its mirror: a shallow dish of bright film turned to a low sun.
        hull([(0, 0.12), (0.06, 0.6), (0.2, 1.1), (0.36, 1.45)], curved=True, ends=[None, "open"], at=[4.35, 0, 2.85], aim=[0.75, 0, 0.65], **SILVER),
    ], [], OURS)


def badger_tanks():
    return form(9.0, 2.0, [
        ball([1.0, 0.62, 0.86], 0.56, mirror="y", **WHITE),
        ball([2.25, 0.62, 0.86], 0.56, mirror="y", **WHITE),
        hull([(0, 0.575), (0.07, 0.575)], at=[1.0, 0.62, 0.82], aim=[0, 0, 1], mirror="y", array=[step(2, 1.25)], **paint("#3f6f9c")),
        # Black panels that shed the furnace's heat, edge on to the ground.
        box(0.5, 2.75, 1.22, 1.25, 0.4, 1.75, mirror="y", material="radiator-black"),
        rods([[[0.5, 1.23, 0.4], [0.5, 1.23, 1.75]], [[2.75, 1.23, 0.4], [2.75, 1.23, 1.75]], [[0.5, 1.23, 1.75], [2.75, 1.23, 1.75]], [[0.5, 1.23, 0.4], [2.75, 1.23, 0.4]], [[1.62, 1.23, 0.4], [1.62, 1.23, 1.75]]], 0.03, mirror="y", **WHITE),
        # Its eyes: a mast at one corner, and aerials.
        rods([[[6.9, 0.95, 0.26], [6.9, 0.95, 2.5], 0.05], [[6.9, 0.75, 2.5], [6.9, 1.15, 2.5], 0.05], [[0.45, -0.95, 0.2], [0.45, -0.95, 3.0], 0.015], [[6.9, -0.95, 0.26], [6.9, -0.95, 1.2], 0.05]], 0.03, **WHITE),
        box(6.78, 7.08, 0.68, 1.22, 2.5, 2.74, **WHITE),
        hull([(0, 0.07), (0.05, 0.07)], at=[7.07, 0.82, 2.62], array=[step(2, 0, 0.26)], ends=[None, "dark-opening"], **DARK),
    ], [], OURS)


def badger_drum():
    """A hollow drum of scoops: it turns and swallows soil, and turns back to let it out."""
    W, R = 2.4, 0.62
    return form(W, R, [
        hull([(0, 0.46), (W, 0.46)], **STEEL),
        hull([(0, 0.5), (0.05, 0.5)], array=[step(5, (W - 0.05) / 4)], **YELLOW),
        *[tilted([0.06 + i * 0.6, 0, 0.44], [1, 0.0, 0], 0.5, 0.05, 0.36, array=[around(6)], **DARK) for i in range(4)],
        hull([(-0.12, 0.12), (W + 0.12, 0.12)], **GREY),
    ], [], OURS)


# --- Marmot: a cabin for weeks away from base, with no air outside --------------------------------------------------------------
MA_X, MA_Y, MA_Z = (1.15, 3.6, 6.05), 1.2, -0.45


def marmot_chassis():
    return form(7.2, 1.9, [
        box(0.2, 7.0, 0.5, 0.72, -0.18, 0.08, mirror="y", **GREY),
        box(0.35, 6.7, -1.05, 1.05, 0.06, 0.16, **GREY),
        # Each wheel's arm, and a stay out to its guard.
        rods(arms(MA_X, 0.65, MA_Y, -0.05, MA_Z, 0.055) + [[[x, 0.7, 0.04], [x, 1.5, 0.31], 0.03] for x in (1.15, 3.6, 6.05)], 0.05, mirror="y", **ALLOY),
        box(1.6, 5.4, -0.45, 0.45, -0.36, 0.06, **GOLD),
        hull([(0, [0.38, 0.02]), (0.35, [0.38, 0.02], {"off": [0, 0.2]}), (0.95, [0.38, 0.02], {"off": [0, 0.2]}), (1.3, [0.38, 0.02])], outline=[[-1, 1], [1, 1], [1, -1], [-1, -1]], at=[0.5, 1.5, 0.12], aim=[1, 0, 0], mirror="y", array=[step(3, 2.45)], **DARK),
        # A step under the side door, and a winch in the nose.
        box(6.85, 7.15, -0.6, 0.6, -0.14, 0.1, **ORANGE),
        hull([(0, 0.09), (0.7, 0.09)], at=[7.2, -0.35, -0.02], aim=[0, 1, 0], **STEEL),
        rods([[[2.38, 1.05, 0.0], [2.38, 1.45, -0.35]], [[2.78, 1.05, 0.0], [2.78, 1.45, -0.35]], [[2.38, 1.45, -0.35], [2.78, 1.45, -0.35]], [[2.38, 1.25, -0.17], [2.78, 1.25, -0.17]]], 0.025, mirror="y", **ALLOY),
    ], [], OURS)


def marmot_cabin():
    ring = 0.32
    return form(7.2, 1.9, [
        loft((0.75, 0.95, 0.3, 1.95), (0.95, 1.18, 0.16, 2.2), (5.6, 1.18, 0.16, 2.2), (6.5, 1.12, 0.2, 1.72), (7.0, 0.9, 0.34, 1.1), corner=ring, **WHITE),
        # Glass from knee to brow, so the driver sees the ground close in front.
        hull([(0, [0.78, 0.03]), (0.98, [0.7, 0.03])], outline=[[-1, 1], [1, 1], [1, -1], [-1, -1]], at=[6.93, 0, 1.17], aim=[-0.5, 0, 0.62], **GLASS),
        box(5.35, 6.05, 1.13, 1.2, 1.0, 1.55, mirror="y", **GLASS),
        box(3.2, 3.9, 1.13, 1.2, 1.2, 1.55, mirror="y", **GLASS),
        # The side door, and bands that hold the shell.
        box(2.15, 3.0, 1.12, 1.215, 0.3, 1.8, mirror="y", **ORANGE),
        loft((0, 1.2, 0.14, 2.22), (0.08, 1.2, 0.14, 2.22), corner=ring, array=[step(3, 1.95)], at=[1.2, 0, 0], **GREY),
        box(6.55, 6.62, -0.03, 0.03, 0.9, 1.7, **DARK),
        # Shutters rolled up over the glass for a solar storm.
        hull([(0, 0.11), (1.5, 0.11)], at=[6.02, -0.75, 2.05], aim=[0, 1, 0], **SILVER),
    ], [], OURS)


def marmot_gear():
    return form(7.2, 1.9, [
        # Two suits hung on the outside, entered through their backs, so that no dust comes in.
        hull([(0, [0.27, 0.36]), (0.28, [0.27, 0.36]), (0.36, [0.2, 0.3])], outline=[[-1, 1], [1, 1], [1, -1], [-1, -1]], at=[0.76, 0.5, 1.25], aim=[-1, 0, 0], mirror="y", **FELT),
        ball([0.3, 0.5, 1.72], 0.19, mirror="y", **GOLD),
        rods([[[0.42, 0.24, 1.42], [0.22, 0.12, 0.95], 0.08], [[0.42, 0.76, 1.42], [0.22, 0.88, 0.95], 0.08], [[0.34, 0.38, 0.95], [0.32, 0.36, 0.3], 0.1], [[0.34, 0.62, 0.95], [0.32, 0.64, 0.3], 0.1]], 0.08, mirror="y", **FELT),
        # The roof: radiators, a rack of boxes, a dish and an aerial.
        box(1.4, 3.6, 0.12, 1.0, 2.3, 2.34, mirror="y", **WHITE),
        box(3.9, 4.6, -0.75, -0.1, 2.24, 2.55, **ORANGE),
        hull([(0, 0.06), (0.05, 0.25), (0.13, 0.42)], curved=True, ends=[None, "open"], at=[4.3, 0.55, 2.72], aim=[-0.5, 0.3, 0.8], **WHITE),
        rods([[[4.3, 0.55, 2.2], [4.3, 0.55, 2.74], 0.04], [[5.2, -0.9, 2.1], [5.2, -0.9, 3.7], 0.014], [[1.4, 0.12, 2.2], [1.4, 0.12, 2.32]], [[3.6, 0.12, 2.2], [3.6, 0.12, 2.32]], [[1.4, -0.12, 2.2], [1.4, -0.12, 2.32]], [[3.6, -0.12, 2.2], [3.6, -0.12, 2.32]],
              [[5.72, -0.85, 2.2], [5.72, 0.85, 2.2], 0.045], [[0.18, -0.95, 0.12], [0.18, 0.95, 0.12], 0.04], [[0.18, 0.95, 0.12], [0.7, 0.95, 0.12]], [[0.18, -0.95, 0.12], [0.7, -0.95, 0.12]]], 0.025, **ALLOY),
        box(1.4, 3.6, 0.12, 1.0, 2.341, 2.35, mirror="y", material="panel-black"),
    ], [], OURS)


# --- Walrus: crosses the ice of cold moons without melting in --------------------------------------------------------------------
WA_X, WA_Y, WA_Z = (1.3, 4.0, 7.9, 10.6), 1.3, -0.7


def walrus_chassis():
    return form(12.0, 2.4, [
        # Two bodies on one bending joint, held high over the ice.
        box(0.3, 5.1, 0.55, 0.8, -0.18, 0.1, mirror="y", **GREY),
        box(6.9, 11.7, 0.55, 0.8, -0.18, 0.1, mirror="y", **GREY),
        rods([*arms(WA_X[:2], 0.7, WA_Y, 0.0, WA_Z, 0.075), *arms(WA_X[2:], 0.7, WA_Y, 0.0, WA_Z, 0.075)], 0.07, mirror="y", **ALLOY),
        hull([(0, 0.24), (2.2, 0.24)], at=[4.9, 0, -0.04], **STEEL),
        rods([[[5.0, 0.6, 0.0], [7.0, 0.32, 0.0], 0.07], [[5.0, 0.6, 0.0], [6.0, 0.46, 0.0], 0.1]], 0.07, mirror="y", **STEEL),
        # A toothed blade that rasps a way through ridges.
        hull([(0, [1.75, 0.08]), (0.35, [1.75, 0.05], {"off": [-0.0, 0.0]}), (0.85, [1.7, 0.05])], outline=[[-1, 1], [1, 1], [1, -1], [-1, -1]], at=[12.45, 0, -0.85], aim=[-0.25, 0, 1], **YELLOW),
        tilted([12.42, -1.6, -0.82], [0.5, 0, -1], 0.24, 0.12, 0.06, array=[step(9, 0, 0.4)], **STEEL),
        rods([[[11.6, 0.68, -0.05], [12.36, 0.9, -0.5], 0.08], [[11.6, 0.68, 0.05], [12.3, 0.9, -0.15], 0.055]], 0.06, mirror="y", **GREY),
    ], [], OURS)


def walrus_shell():
    c = 0.3
    red = paint("#b4472b")
    return form(12.0, 2.4, [
        loft((6.75, 1.2, 0.3, 2.2), (6.95, 1.42, 0.1, 2.5), (10.3, 1.42, 0.1, 2.5), (11.2, 1.34, 0.14, 1.75), (11.85, 1.15, 0.24, 1.15), corner=c, **red),
        loft((0.2, 1.2, 0.3, 2.1), (0.4, 1.42, 0.1, 2.4), (5.05, 1.42, 0.1, 2.4), (5.25, 1.2, 0.3, 2.2), corner=c, **red),
        # Belts of white lagging, thick as a mattress.
        loft((0, 1.47, 0.05, 2.45), (0.5, 1.47, 0.05, 2.45), corner=c, at=[0.75, 0, 0], array=[step(3, 1.75)], **FELT),
        loft((0, 1.47, 0.05, 2.55), (0.5, 1.47, 0.05, 2.55), corner=c, at=[7.15, 0, 0], array=[step(2, 1.75)], **FELT),
        # Folds of the passage between them.
        loft((0, 0.75, 0.35, 1.95), (0.09, 0.9, 0.22, 2.08), (0.18, 0.75, 0.35, 1.95), corner=c, at=[5.2, 0, 0], array=[step(9, 0.175)], **DARK),
        # Small windows: glass leaks heat.
        hull([(0, [0.5, 0.035]), (0.5, [0.46, 0.035])], outline=[[-1, 1], [1, 1], [1, -1], [-1, -1]], at=[11.03, 0.58, 1.88], aim=[-0.66, 0, 0.56], mirror="y", **GLASS),
        box(9.75, 10.2, 1.38, 1.45, 1.35, 1.8, mirror="y", **GLASS),
        box(7.75, 8.6, 1.38, 1.47, 0.3, 1.95, mirror="y", **YELLOW),
    ], [], OURS)


def walrus_gear():
    return form(12.0, 2.4, [
        # The warm heart: a pot of decaying metal on the tail, its fins carrying heat away from the ice.
        hull([(0, 0.42), (0.12, 0.5), (1.1, 0.5), (1.22, 0.42)], at=[-0.05, 0, 0.72], aim=[0, 0, 1], **GREY),
        tilted([-0.05, 0, 0.78], [0, 0, 1], 1.05, 0.03, 1.7, array=[{"n": 5, "step_deg": 36, "about": [0, 0, 1], "through": [-0.05, 0, 0]}], **DARK),
        # Roof: lamp bar, hatch, ice cores in their tubes, a dish under a dome.
        rods([[[10.2, -1.2, 2.72], [10.2, 1.2, 2.72], 0.05], [[10.2, 1.0, 2.4], [10.2, 1.0, 2.72]], [[10.2, -1.0, 2.4], [10.2, -1.0, 2.72]], [[7.2, 1.1, 2.4], [7.2, 1.1, 4.6], 0.018], [[0.7, -1.1, 2.3], [0.7, -1.1, 3.9], 0.018]], 0.035, **ALLOY),
        ball([8.6, 0, 2.55], 0.52, **WHITE),
        hull([(0, 0.42), (0.16, 0.42), (0.22, 0.34)], at=[9.6, -0.5, 2.48], aim=[0, 0, 1], **YELLOW),
        hull([(0, 0.13), (3.2, 0.13)], at=[1.2, -0.55, 2.56], array=[step(5, 0, 0.275)], **STEEL),
        box(1.6, 1.75, -0.8, 0.8, 2.36, 2.74, array=[step(2, 2.2)], **GREY),
        hull([(0, 0.13), (0.1, 0.15)], at=[10.2, -0.9, 2.72], array=[step(4, 0, 0.6)], **WHITE),
    ], [], OURS)


# --- Tortoise: carries loads where everything weighs two or three times as much ------------------------------------------------------
TO_X, TO_Y, TO_Z = tuple(round(1.0 + 1.5 * i, 3) for i in range(8)), 1.55, -0.2


def tortoise_chassis():
    return form(13.0, 2.6, [
        # Two deep beams and a rib at each axle; nothing stands on a leg.
        box(0.2, 12.4, 0.75, 1.15, -0.3, 0.32, mirror="y", **YELLOW),
        box(0.3, 12.3, -2.3, 2.3, 0.4, 0.56, **GREY),
        rods([[[x, -1.5, TO_Z], [x, 1.5, TO_Z], 0.14] for x in TO_X], 0.14, **STEEL),
        box(0.4, 12.2, -0.72, 0.72, -0.34, 0.38, **DARK),
        box(0.05, 0.3, -2.3, 2.3, 0.1, 0.56, **STRIPES),
        box(0.3, 9.6, 2.24, 2.36, 0.36, 0.72, mirror="y", **YELLOW),
        hull([(0, 0.05), (0.14, 0.05)], at=[0.8, 2.36, 0.54], aim=[0, 1, 0], mirror="y", array=[step(8, 1.2)], **DARK),
    ], [], OURS)


def tortoise_cab():
    c = 0.35
    return form(13.0, 2.6, [
        # The driver lies down to work: the cab is a wedge no higher than a table over the deck.
        loft((9.9, 1.9, 0.5, 1.55), (10.2, 2.15, 0.45, 1.75), (11.4, 2.15, 0.45, 1.7), (12.9, 1.8, 0.1, 0.75), corner=c, **WHITE),
        hull([(0, [0.72, 0.035]), (0.72, [0.7, 0.035])], outline=[[-1, 1], [1, 1], [1, -1], [-1, -1]], at=[12.52, 0.85, 1.02], aim=[-0.82, 0, 0.55], mirror="y", **GLASS),
        box(10.5, 11.2, 2.08, 2.18, 0.95, 1.4, mirror="y", **GLASS),
        box(12.2, 13.05, -1.6, 1.6, -0.25, 0.2, nose=(-1.4, 1.4, -0.1, 0.16), **STRIPES),
        # Cooling louvres and the pumps for its rams, between cab and load.
        box(9.72, 9.92, -1.9, 1.9, 0.56, 1.45, **DARK),
        box(9.66, 9.74, -1.85, 1.85, 0.66, 0.72, array=[step(6, 0, 0, 0.13)], **STEEL),
        hull([(0, 0.35), (0.12, 0.35), (0.18, 0.28)], at=[10.75, 0, 1.72], aim=[0, 0, 1], **YELLOW),
        rods([[[10.3, 1.5, 1.7], [10.3, 1.5, 2.6], 0.02], [[10.3, -1.5, 1.7], [10.3, -1.5, 2.6], 0.02], [[10.2, -1.7, 1.85], [10.2, 1.7, 1.85], 0.05]], 0.03, **ALLOY),
    ], [], OURS)


def tortoise_load():
    return form(13.0, 2.6, [
        box(0.5, 3.3, -2.05, 2.05, 0.6, 1.9, **paint("#3f6f9c")),
        box(3.5, 6.3, -2.05, 2.05, 0.6, 1.9, **ORANGE),
        box(0.56, 0.68, 2.03, 2.1, 0.66, 1.84, mirror="y", array=[step(9, 0.32)], **paint("#345c82")),
        box(3.56, 3.68, 2.03, 2.1, 0.66, 1.84, mirror="y", array=[step(9, 0.32)], **paint("#a8521f")),
        lie(6.55, 9.45, 1.0, 1.35, 0.76, mirror="y", **WHITE),
        box(6.9, 7.1, -1.9, 1.9, 0.56, 1.0, array=[step(2, 1.8)], **DARK),
        rods([[[x, 2.12, 0.56], [x, 2.12, 1.95]] for x in (1.0, 2.8, 4.0, 5.8)] + [[[x, -2.12, 0.56], [x, -2.12, 1.95]] for x in (1.0, 2.8, 4.0, 5.8)] + [[[x, -2.12, 1.95], [x, 2.12, 1.95]] for x in (1.0, 2.8, 4.0, 5.8)], 0.035, **DARK),
        hull([(0, 0.79), (0.09, 0.79)], at=[7.2, 1.0, 1.35], mirror="y", array=[step(2, 1.6)], **DARK),
    ], [], OURS)


# --- Mole: finds buried ice on Mars and makes a ship's fuel of it ---------------------------------------------------------------------
MO_X, MO_Y, MO_Z = (1.3, 4.6, 7.9), 1.35, -0.4


def mole_chassis():
    return form(9.2, 2.2, [
        box(0.2, 9.0, 0.62, 0.86, -0.18, 0.16, mirror="y", **GREY),
        box(0.3, 8.9, -1.2, 1.2, 0.16, 0.26, **WHITE),
        rods(arms(MO_X, 0.76, MO_Y, 0.0, MO_Z, 0.06), 0.05, mirror="y", **ALLOY),
        box(8.9, 9.1, -1.2, 1.2, -0.14, 0.26, **STRIPES),
        box(0.12, 0.3, -1.2, 1.2, -0.14, 0.26, **STRIPES),
        # Feet that come down to hold it still while it drills.
        hull([(0, 0.32), (0.06, 0.32, {"hard": True}), (0.1, 0.09), (0.95, 0.09)], at=[2.95, 1.42, -1.12], aim=[0, 0, 1], mirror="y", array=[step(2, 3.3)], **YELLOW),
        rods([[[2.95, 0.7, 0.1], [2.95, 1.42, 0.0], 0.08], [[6.25, 0.7, 0.1], [6.25, 1.42, 0.0], 0.08]], 0.08, mirror="y", **YELLOW),
        box(1.9, 7.4, -0.55, 0.55, -0.4, 0.14, **SILVER),
    ], [], OURS)


def mole_derrick():
    x, w, z0, z1, n = 7.0, 0.42, 0.26, 6.2, 7
    dz = (z1 - z0) / n
    c = [(x - w, -w), (x + w, -w), (x + w, w), (x - w, w)]
    legs = [[[a, b, z0], [a, b, z1], 0.04] for a, b in c]
    cross = [[[*c[i], z0 + k * dz], [*c[(i + 1) % 4], z0 + (k + 1) * dz], 0.02] for k in range(n) for i in range(4)]
    return form(9.2, 2.2, [
        rods(legs + cross, 0.03, **ORANGE),
        # The string of pipe, the head that turns it, and the wheel at the top.
        rods([[[x, 0, -1.15], [x, 0, 6.0], 0.075], [[x, 0, -1.2], [x, 0, -0.7], 0.14], [[x, 0, -0.1], [x, 0, 0.4], 0.24]], 0.07, **STEEL),
        box(x - 0.36, x + 0.36, -0.36, 0.36, 3.5, 4.3, **YELLOW),
        hull([(0, 0.3), (0.05, 0.24), (0.11, 0.24), (0.16, 0.3)], at=[x, -0.08, 6.35], aim=[0, 1, 0], **DARK),
        box(x - 0.5, x + 0.5, -0.5, 0.5, 6.16, 6.24, **GREY),
        # Spare pipe in its rack beside the mast, and the back stay.
        hull([(0, 0.065), (3.0, 0.065)], at=[7.75, 0.75, 0.3], aim=[0, 0, 1], array=[step(5, 0, -0.17)], **STEEL),
        rods([[[5.0, 0.6, 0.3], [x - w, 0.4, 4.4], 0.045], [[5.0, -0.6, 0.3], [x - w, -0.4, 4.4], 0.045], [[5.0, 0.6, 0.3], [5.9, 0.5, 2.0], 0.075], [[5.0, -0.6, 0.3], [5.9, -0.5, 2.0], 0.075]], 0.05, **ALLOY),
        box(7.62, 7.88, -0.1, 0.95, 1.7, 1.8, **GREY),
    ], [], OURS)


def mole_works():
    return form(9.2, 2.2, [
        # Water in the lagged tank, methane and oxygen in the bright ones, and the reactors that turn one into the others.
        lie(0.45, 3.1, 0.62, 0.9, 0.56, mirror="y", **FELT),
        hull([(0, 0.58), (0.08, 0.58)], at=[1.0, 0.62, 0.9], mirror="y", array=[step(2, 1.45)], **paint("#3f6f9c")),
        hull([(0, 0.2), (0.1, 0.27), (1.5, 0.27), (1.6, 0.2)], at=[3.5, -0.72, 0.28], aim=[0, 0, 1], array=[step(3, 0, 0.72)], **GOLD),
        lie(0.7, 2.9, 0.0, 1.78, 0.4, **STEEL),
        # A fan box that draws in the thin air for its carbon dioxide.
        box(4.0, 4.85, -1.05, 1.05, 0.28, 1.75, **WHITE),
        hull([(0, 0.4), (0.06, 0.4)], at=[4.4, 1.05, 1.05], aim=[0, 1, 0], mirror="y", ends=[None, "dark-opening"], **GREY),
        rods([[[3.5, y, 1.86], [3.5, y, 2.05]] for y in (-0.72, 0, 0.72)] + [[[3.5, -0.72, 2.05], [3.5, 0.72, 2.05]], [[3.5, 0, 2.05], [2.7, 0, 2.05]], [[4.4, 0.7, 1.7], [4.4, 0.7, 2.3]], [[4.4, 0.7, 2.3], [3.5, 0.5, 2.05]], [[1.8, 0.0, 1.3], [1.8, 0.0, 1.5], 0.07], [[4.75, -0.9, 1.7], [4.75, -0.9, 3.9], 0.016]], 0.045, **ALLOY),
        # The drum of cable that brings power from the base.
        hull([(0, 0.44), (0.06, 0.44, {"hard": True}), (0.07, 0.3), (0.5, 0.3), (0.51, 0.44, {"hard": True}), (0.57, 0.44)], at=[8.45, -1.1, 0.72], aim=[0, 1, 0], **ORANGE),
    ], [], OURS)


# --- Capybara: jungle, mud and rivers, in thick wet air --------------------------------------------------------------------------------
CA_X, CA_Y, CA_Z = (1.4, 3.1, 5.0, 6.7), 1.15, -0.35


def capybara_hull():
    green, cream = paint("#50633f"), paint("#d9d2b4")
    side = [[-0.8, 1], [0.8, 1], [1, 0.2], [0.72, -1], [-0.72, -1], [-1, 0.2]]
    b = lambda *cuts, **kw: hull([(x, [w, (z1 - z0) / 2], {"off": [0, (z0 + z1) / 2]}) for x, w, z0, z1 in cuts], outline=side, **kw)
    return form(8.6, 1.9, [
        # A boat below, a truck above: the bow rides over logs and pushes water aside.
        b((0.1, 1.05, -0.1, 0.85), (0.5, 1.2, -0.42, 0.95), (6.4, 1.2, -0.42, 0.95), (7.8, 1.05, 0.0, 0.95), (8.6, 0.55, 0.5, 0.9), **green),
        loft((0.45, 1.08, 0.9, 1.9), (0.7, 1.15, 0.9, 2.1), (5.3, 1.15, 0.9, 2.1), (6.35, 1.08, 0.9, 1.55), (6.9, 1.02, 0.9, 1.0), corner=0.16, **cream),
        hull([(0, [0.45, 0.03]), (0.95, [0.43, 0.03])], outline=[[-1, 1], [1, 1], [1, -1], [-1, -1]], at=[6.36, 0.5, 1.6], aim=[-1.05, 0, 0.55], mirror="y", **GLASS),
        box(4.3, 5.1, 1.1, 1.175, 1.35, 1.85, mirror="y", **GLASS),
        box(1.0, 1.75, 1.1, 1.175, 1.35, 1.85, mirror="y", array=[step(3, 0.95)], **GLASS),
        # A fender of rope along the water line.
        rods([[[0.4, 1.26, 0.55], [6.5, 1.26, 0.55]], [[6.5, 1.26, 0.55], [7.9, 1.05, 0.62]], [[7.9, 1.05, 0.62], [8.6, 0.55, 0.74]]], 0.06, mirror="y", **paint("#9a8a5e", "felt-white")),
        # Two water jets under the stern.
        hull([(0, 0.24), (0.1, 0.27), (0.45, 0.27)], at=[-0.12, 0.55, 0.12], mirror="y", ends=["dark-opening", None], **STEEL),
        rods(arms(CA_X, 0.8, CA_Y, 0.0, CA_Z, 0.06), 0.06, mirror="y", **DARK),
    ], [], OURS)


def capybara_gear():
    cage = [[[8.35, 0.9, 0.7], [7.3, 1.02, 1.35]], [[7.3, 1.02, 1.35], [5.45, 1.05, 2.3]], [[5.45, 1.05, 2.3], [0.7, 1.05, 2.3]], [[0.7, 1.05, 2.3], [0.35, 1.1, 0.95]],
            [[4.0, 1.05, 2.3], [4.0, 1.15, 2.0]], [[2.3, 1.05, 2.3], [2.3, 1.15, 2.0]], [[7.3, 1.02, 1.35], [6.9, 1.05, 0.95]]]
    return form(8.6, 1.9, [
        # Bars that turn branches and creepers up and over.
        rods([[*c, 0.035] for c in cage], 0.035, mirror="y", **DARK),
        rods([[[8.35, -0.9, 0.7], [8.35, 0.9, 0.7], 0.045], [[7.3, -1.02, 1.35], [7.3, 1.02, 1.35]], [[5.45, -1.05, 2.3], [5.45, 1.05, 2.3]], [[4.0, -1.05, 2.3], [4.0, 1.05, 2.3]], [[2.3, -1.05, 2.3], [2.3, 1.05, 2.3]], [[0.7, -1.05, 2.3], [0.7, 1.05, 2.3]],
              [[8.35, 0.0, 0.7], [7.3, 0.0, 1.35]], [[7.3, 0.0, 1.35], [5.45, 0, 2.3], 0.02]], 0.035, **DARK),
        # The snorkel, tall enough for a river in flood, with its rain cap.
        rods([[[5.6, -1.2, 0.9], [5.6, -1.2, 3.0], 0.09], [[5.6, -1.2, 3.0], [5.6, -1.2, 3.18], 0.17]], 0.09, **DARK),
        # On the roof: stores under a sheet, a rolled boat, spare wheel, fuel cans.
        loft((2.5, 0.75, 2.32, 2.62), (2.7, 0.85, 2.32, 2.78), (3.7, 0.85, 2.32, 2.72), (3.9, 0.75, 2.32, 2.58), corner=0.3, **paint("#6b6446", "felt-white")),
        hull([(0, 0.2), (1.8, 0.2)], at=[4.35, -0.9, 2.52], aim=[0, 1, 0], curved=False, **ORANGE),
        hull([(0, 0.35), (0.04, 0.55), (0.12, 0.62), (0.28, 0.62), (0.36, 0.55), (0.4, 0.35)], at=[1.55, 0, 2.32], aim=[0, 0, 1], curved=True, **RUBBER),
        box(0.06, 0.36, 0.42, 0.72, 0.95, 1.5, mirror="y", **paint("#8a3a28")),
        tilted([8.25, -0.4, 0.62], [1, 0, 0.1], 0.3, 0.3, 0.3, **DARK),
    ], [], OURS)


# --- The armoured carrier of Starship parts (build-starship-parts.py): what its plain blocks leave out -------------------------------------
def carrier_look():
    skin = paint("#565b4b")
    flank = [[-0.8, 1], [0.8, 1], [1, -0.4], [0.86, -1], [-0.86, -1], [-1, -0.4]]
    cut = lambda *cs, ring, **kw: hull([(x, [w, (z1 - z0) / 2], {"off": [0, (z0 + z1) / 2]}) for x, w, z0, z1 in cs], outline=ring, **kw)
    post = [[-0.82, 1], [0.82, 1], [1, -1], [-1, -1]]
    return form(8.0, 1.45, [
        cut((0.08, 0.93, -0.45, 0.14), (0.5, 0.93, -0.62, 0.14), (7.0, 0.93, -0.62, 0.14), (7.95, 0.93, 0.0, 0.14), ring=[[-1, 1], [1, 1], [0.9, -1], [-0.9, -1]], **paint("#3d4137")),
        cut((0.0, 1.36, 0.12, 0.98), (0.25, 1.45, 0.12, 1.12), (5.5, 1.45, 0.12, 1.15), (7.35, 1.3, 0.12, 0.62), (7.95, 1.16, 0.12, 0.46), ring=flank, **skin),
        cut((0.7, 0.98, 1.1, 1.36), (1.0, 0.98, 1.1, 1.52), (3.5, 0.98, 1.1, 1.52), (4.1, 0.9, 1.1, 1.18), ring=post, **skin),
        # Plates bolted over the flanks, with gaps between them.
        tilted([0.45, 1.44, 0.53], [1, 0, 0], 0.92, 0.07, 0.4, mirror="y", array=[step(5, 1.0)], **skin),
        # Glass a hand thick: a slit each side of the bow plate, and three down each side of the command post.
        tilted([6.36, 0.52, 0.955], [-0.73, 0, 0.21], 0.6, 0.8, 0.06, mirror="y", **GLASS),
        box(1.2, 1.62, 0.84, 0.955, 1.26, 1.4, mirror="y", array=[step(3, 0.8)], **GLASS),
        # Two round hatches and the ramp behind.
        hull([(0, 0.4), (0.07, 0.4), (0.11, 0.33)], at=[1.65, 0, 1.5], aim=[0, 0, 1], **paint("#474b3f")),
        box(-0.06, 0.02, -0.8, 0.8, 0.16, 0.94, **paint("#474b3f")),
    ], [], "ours: the carrier of plain blocks, its plates, glass and hatches drawn")


def carrier_fittings():
    bar = paint("#2f322d")
    return form(8.0, 1.45, [
        # Rails to climb by, tow bars, the brush bar over the lamps and aerials.
        rods([[[0.5, 1.3, 1.22], [3.4, 1.3, 1.22]], [[0.5, 1.3, 1.22], [0.5, 1.24, 1.08]], [[1.95, 1.3, 1.22], [1.95, 1.24, 1.08]], [[3.4, 1.3, 1.22], [3.4, 1.24, 1.08]],
              [[7.85, 0.75, 0.1], [8.12, 0.75, 0.34], 0.03], [[8.12, 0.75, 0.34], [7.8, 0.75, 0.66], 0.03], [[8.12, 0.75, 0.34], [8.12, 1.1, 0.34], 0.03], [[8.12, 1.1, 0.34], [7.75, 1.12, 0.6], 0.03]], 0.018, mirror="y", **bar),
        rods([[[0.9, 0.75, 1.5], [0.9, 0.75, 3.6], 0.012], [[0.9, -0.75, 1.5], [0.9, -0.75, 3.1], 0.012], [[-0.03, -0.62, 0.3], [-0.12, -0.62, 0.3]], [[-0.03, 0.62, 0.3], [-0.12, 0.62, 0.3]], [[-0.12, -0.62, 0.3], [-0.12, 0.62, 0.3]]], 0.022, **bar),
        # Guards over the wheels, and stowage strapped along them.
        box(0.25, 7.3, 1.2, 1.5, 0.1, 0.16, mirror="y", nose=(1.2, 1.42, 0.1, 0.16), **bar),
        box(3.55, 4.6, 1.12, 1.42, 1.02, 1.34, mirror="y", **paint("#4a4e42")),
        hull([(0, 0.15), (1.3, 0.15)], at=[4.75, -0.62, 1.3], aim=[0, 1, 0], **paint("#77704f", "felt-white")),
        # Exhaust for the cooling air, louvred, and tow hooks.
        box(4.95, 5.02, 0.3, 1.0, 1.12, 1.2, mirror="y", array=[step(5, 0.13)], **bar),
        # Its yellow marks: a bar round the bow, and a square each side.
        tilted([7.32, 0, 0.665], [-1.82, 0, 0.53], 0.22, 1.9, 0.02, **paint("#c99a2e")),
        hull([(0, 0.13), (0.06, 0.13), (0.1, 0.09)], at=[7.7, 0.5, -0.12], aim=[1, 0, -0.1], mirror="y", **STEEL),
    ], [], "ours: what is bolted to the carrier")


mesh = lambda W, R, n=6: wheel(W, R, tyre=paint("#8f9194", "truss-metal"), hub=paint("#b9bab8", "truss-metal"), cleats=26, cleat=0.02, cleat_wide=0.07, slant=0.35, rim=0.86, spokes=n, disc=0.6, cap="#c8642a", cleat_colour="#6d7074", why=OURS)
spiked = lambda W, R: wheel(W, R, seat=0.02, tyre=paint("#3a3d42"), hub=paint("#d3a02c"), cleats=22, cleat=0.05, cleat_wide=0.05, bulge=0.06, rim=0.7, disc=0.6, cleat_colour="#b9bbbd", why=OURS)
heavy = lambda W, R: wheel(W, R, tyre=RUBBER, hub=paint("#6b6e72"), cleats=24, cleat=0.012, cleat_wide=0.03, rim=0.6, disc=0.7, why=OURS)
drill = lambda W, R: wheel(W, R, tyre=paint("#a3a5a6", "paint-aluminium"), hub=paint("#6b6e72"), cleats=26, cleat=0.02, cleat_wide=0.05, slant=0.3, bulge=0.05, rim=0.84, spokes=8, disc=0.6, cap="#c8642a", cleat_colour="#7c7f82", why=OURS)
mud = lambda W, R: wheel(W, R, tyre=RUBBER, hub=paint("#d9d2b4"), cleats=16, cleat=0.035, cleat_wide=0.09, slant=0.5, bulge=0.12, rim=0.6, disc=0.7, cap="#50633f", cleat_colour="#2d2e31", why=OURS)

# name: what it is. `body`: its parts in one frame, the first carrying the wheels: (id, name, look, tonnes). `lamps`: (x, y, z).
CRAFT = {
    "badger": {
        "name": "Badger oxygen digger", "size": (9.0, 2.0), "crew": 0, "year": 2060, "loads": 3.0, "turn": 7.0, "store": 2.5e9,
        "about": "For worlds with dust and no air. A drum of scoops swallows the soil, a belt lifts it to a furnace heated by a mirror and the sun, and the oxygen baked out of it fills four round tanks. It drives itself, at a walk, and leaves clean baked sand behind.",
        "body": [("chassis", "its frame", badger_chassis, 4.2), ("works", "its furnace and belt", badger_works, 3.1), ("tanks", "its tanks and mast", badger_tanks, 1.6)],
        "wheels": (BA_X, BA_Y, BA_Z, 0.55, 0.75, mesh, 0.09, 6.0e3, 2.5), "lamps": [(7.1, 0.95, 0.42), (7.1, -0.95, 0.42)],
        "more": [("drum", "its digging drum", badger_drum, 0.8, 2.4, 0.62, [9.5, -1.2, -0.1], [0, 1, 0])],
    },
    "marmot": {
        "rail": 0.11,
        "name": "Marmot long-range rover", "size": (7.2, 1.9), "crew": 4, "year": 2045, "loads": 1.0, "turn": 6.0, "store": 4.0e9, "room": True,
        "about": "For long trips where there is no air, or air nobody can breathe. Four people live in it for three weeks. Their suits hang outside on its tail and are climbed into through the back, so the dust stays outside too.",
        "body": [("chassis", "its frame", marmot_chassis, 2.0), ("cabin", "its cabin", marmot_cabin, 2.6), ("gear", "its suits and roof", marmot_gear, 0.6)],
        "wheels": (MA_X, MA_Y, MA_Z, 0.45, 0.65, mesh, 0.06, 1.0e4, 5.6), "lamps": [(6.98, 0.72, 0.42), (6.98, -0.72, 0.42), (5.75, 0.6, 2.3), (5.75, -0.6, 2.3)],
    },
    "walrus": {
        "rail": 0.0,
        "name": "Walrus ice crawler", "size": (12.0, 2.4), "crew": 6, "year": 2070, "loads": 3.0, "turn": 9.0, "store": 2.0e10, "room": True,
        "about": "For the ice of far cold moons, at 100 kelvin and below. Two lagged bodies bend in the middle over ridges, wheels bite with steel bars, and a blade of teeth rasps a road. It stands high, and its warm heart sits on its tail, so that it never melts itself in.",
        "body": [("chassis", "its two frames", walrus_chassis, 7.0), ("shell", "its cabins", walrus_shell, 8.0), ("gear", "its heat source and roof", walrus_gear, 2.5)],
        "wheels": (WA_X, WA_Y, WA_Z, 0.9, 0.9, spiked, 0.28, 2.5e4, 6.9), "lamps": [(11.75, 0.8, 0.62), (11.75, -0.8, 0.62), (10.3, 0.9, 2.72), (10.3, 0.3, 2.72), (10.3, -0.3, 2.72), (10.3, -0.9, 2.72)],
    },
    "tortoise": {
        "rail": 0.0,
        "name": "Tortoise heavy hauler", "size": (13.0, 2.6), "crew": 2, "year": 2065, "loads": 40.0, "turn": 14.0, "store": 3.0e10, "room": True,
        "about": "For worlds that pull two or three times as hard as Earth. Sixteen wheels under two deep beams share out the weight, the load rides low, and the two drivers lie on their backs in a wedge of a cab. Nothing on it is high enough to fall far.",
        "body": [("chassis", "its beams and deck", tortoise_chassis, 14.0), ("cab", "its cab", tortoise_cab, 4.0), ("load", "its load", tortoise_load, 6.0)],
        "wheels": (TO_X, TO_Y, TO_Z, 0.7, 0.62, heavy, 0.3, 5.0e4, 8.3), "lamps": [(12.95, 1.0, 0.45), (12.95, -1.0, 0.45)],
    },
    "mole": {
        "name": "Mole ice driller", "size": (9.2, 2.2), "crew": 0, "year": 2031, "loads": 6.0, "turn": 7.5, "store": 1.5e9,
        "about": "It walks out from the base on its own, stands on four feet, and drills to the ice buried under Mars. The water it melts and the carbon dioxide it draws from the air leave it as methane and oxygen, a ship's fuel. A drum of cable brings power behind it.",
        "body": [("chassis", "its frame and feet", mole_chassis, 4.0), ("derrick", "its mast and drill", mole_derrick, 1.8), ("works", "its tanks and reactors", mole_works, 3.0)],
        "wheels": (MO_X, MO_Y, MO_Z, 0.55, 0.78, drill, 0.12, 8.0e3, 2.8), "lamps": [(9.1, 0.95, 0.38), (9.1, -0.95, 0.38)],
    },
    "capybara": {
        "name": "Capybara river truck", "size": (8.6, 1.9), "crew": 10, "year": 2100, "loads": 2.0, "turn": 8.0, "store": 6.0e9, "room": True,
        "about": "Half boat, half truck, for jungle and rivers under thick wet air. Eight mud wheels, a hull that floats, bars that turn the branches over the roof, and a snorkel for the days the river comes to it.",
        "body": [("hull", "its hull and cabin", capybara_hull, 6.0), ("gear", "its bars and roof", capybara_gear, 0.9)],
        "wheels": (CA_X, CA_Y, CA_Z, 0.5, 0.68, mud, 0.16, 3.0e4, 22.0), "lamps": [(8.05, 0.62, 0.95), (8.05, -0.62, 0.95), (5.55, 0.6, 2.36), (5.55, -0.6, 2.36)],
    },
}


def lamp_look(L, R):
    return form(L, R, [hull([(0, 0.45 * R), (0.45 * L, R), (L, R)], **DARK), hull([(0.94 * L, 0.84 * R), (1.04 * L, 0.78 * R)], **paint("#f4f2ea"))], [], "ours: a round lamp in a dark case")


def of(names, fig, prefix=""):
    """The parts and designs of these vehicles, as a pack holds them. `fig(value, unit, why)` writes a figure the pack's way."""
    out, made = [], []

    def part(pid, name, kind, L, R, shape_form, points, figures, year, **shape):
        body = solids(shape_form, kind == "habitat") if shape.get("hint") != "lathe" else None
        out.append({"id": f"{prefix}{pid}", "name": name, "kind": kind, "alone": False, "figures": figures, "points": points,
                    "shape": {"hint": "box", "length_m": L, "radius_m": R, **({"span_m": 2 * R, "solids": body} if body else {}), "shape_src": "ours", **shape},
                    "scale": SIZE, "form": shape_form, "year": year, "year_src": "ours: when such a thing might first be built"})
        return out[-1]

    out.append({"id": f"{prefix}vehicle-lamp", "name": "Vehicle headlamp", "kind": "light", "alone": False, "points": [pt("mount", "behind", [0, 0, 0], [-1, 0, 0], 0.2)],
                "figures": {"flux_lm": fig(4000.0, "lm", "ours: a good LED driving lamp"), "beam_deg": fig(30.0, "deg", "ours: a driving lamp's spread"), "efficacy_lm_w": fig(120.0, "lm W-1", "ours: LEDs of today")}, "light": {"flux_lm": 4000.0, "beam_deg": 30.0, "efficacy_lm_w": 120.0},
                "shape": {"hint": "lathe", "length_m": 0.16, "radius_m": 0.13, "profile": [[0.0, 0.5], [0.5, 1.0], [1.0, 1.0]], "shape_src": "ours"}, "scale": SIZE, "year": 2030, "year_src": "ours",
                "form": lamp_look(0.16, 0.13)})
    for slug in names:
        c = CRAFT[slug]
        (L, R), short = c["size"], c["name"].split()[0]
        xs, y, z, W, Rw, look, wheel_t, watts, speed = c["wheels"]
        # A fifth entry of a body: figures of its own, and how wide it is where it is wider than the rest (a wing). One that moves by itself in flight has no rail down the middle.
        rest = [(f"{slug}-{k}", what, railed(f(), c.get("rail", 0.2)) if i and not own else f(), t, own[0] if own else {}) for i, (k, what, f, t, *own) in enumerate(c["body"])]
        for i, (pid, what, shape, t, own) in enumerate(rest):
            figures = {"mass_t": fig(t, "t", "ours: about what such works weigh in light alloy"), **{k: fig(*v) for k, v in own.get("figures", {}).items()}}
            points = ends(L, 0.8)
            if i == 0:
                points += hubs([(x, y, z) for x in xs])
                figures.update(load_t=fig(c["loads"], "t", "ours: what it carries"))
                if c["turn"]:
                    figures.update(turn_radius_m=fig(c["turn"], "m", "ours: about its own length round"))
                if c["store"]:
                    figures.update(store_j=fig(c["store"], "J", "ours: hydrogen and oxygen through fuel cells, or its own heat source"))
                points += [pt(k, "port", at, facing) for k, _, _, _, _, _, at, facing, *_ in c.get("more", [])]
            roomy = "room" in c and i == c.get("roomy", 0 if len(rest) == 2 else 1)
            if roomy:
                figures["volume_m3"] = fig(round(sum(held(b, L, R) for b in solids(shape, True)), 6), "m3", "worked out from its outlines")
            p = part(pid, f"{short}, {what}", "habitat" if roomy else "truss", own.get("L", L), own.get("R", R), shape, points, figures, c["year"])
            p["alone"] = i == 0
        wheel_id, wheel_name = c.get("shares", (f"{slug}-wheel", f"{short}, a wheel with its own motor"))
        # Vehicles of one style on one size of wheel share it.
        if not any(p["id"] == prefix + wheel_id for p in out):
            part(wheel_id, wheel_name, "legs", W, Rw, look(W, Rw), [pt("hub", "behind", [0, 0, 0], [-1, 0, 0])],
             {"mass_t": fig(wheel_t, "t", "ours: what it stands on, and its strut")} if not watts else {"mass_t": fig(wheel_t, "t", "ours: a rim, its tread, a motor and an arm"), "drive_w": fig(watts, "W", "ours: enough for a steep slope at a crawl"), "geared_m_s": fig(speed, "m s-1", f"ours: {speed * 3.6:.0f} km/h at most, by its gears"), "efficiency": fig(0.8, "1", "ours: an electric motor and its gears")},
             c["year"], hint="lathe", look="wheel", profile=[[0.0, 0.7], [0.03, 0.95], [0.15, 1.0], [0.85, 1.0], [0.97, 0.95], [1.0, 0.7], [1.0, 0.0]])
        for k, what, f, t, l, r, _, _, *own in c.get("more", []):
            if any(p["id"] == f"{prefix}{slug}-{k}" for p in out):
                continue
            if own:
                # A rotor: two crossed bars in the views that draw no form.
                bars = [{"stations": [{"at": a, "corners": [[-y, -z], [y, -z], [y, z], [-y, z]]} for a in (0.3, 0.7)]} for y, z in ((1.0, 0.04), (0.04, 1.0))]
                part(f"{slug}-{k}", f"{short}, {what}", "truss", l, r, f(), [pt("hub", "behind", [0, 0, 0], [-1, 0, 0])], {"mass_t": fig(t, "t", "ours: about what blades of that size weigh"), **{n: fig(*v) for n, v in own[0].items()}}, c["year"], solids=bars)
                continue
            part(f"{slug}-{k}", f"{short}, {what}", "truss", l, r, f(), [pt("hub", "behind", [0, 0, 0], [-1, 0, 0])], {"mass_t": fig(t, "t", "ours: steel, to last")}, c["year"], hint="lathe", profile=[[0.0, 0.8], [1.0, 0.8]])
        first = f"{slug}-{c['body'][0][0]}"
        build = [{"key": "chassis", "part": prefix + first}]
        build += [{"key": k, "part": f"{prefix}{slug}-{k}", "on": "chassis", "place": "front", "sink_m": L} for k, *_ in c["body"][1:]]
        build += [{"key": f"wheel-{i + 1}", "part": f"{prefix}{wheel_id}", "on": "chassis", "place": "port", "point": f"w{i + 1}", "sym": "wheels"} for i in range(2 * len(xs))]
        build += [{"key": k, "part": f"{prefix}{slug}-{k}", "on": "chassis", "place": "port", "point": k} for k, *_ in c.get("more", [])]
        build += [{"key": f"lamp-{i + 1}", "part": f"{prefix}vehicle-lamp", "on": "chassis", "place": "front", "sink_m": round(L - x, 4), "ring_m": round(math.hypot(ly, lz), 4), "clock_deg": round(math.degrees(math.atan2(-ly, lz)) % 360, 3)} for i, (x, ly, lz) in enumerate(c["lamps"])]
        made.append({"format": "sse.design/1", "id": f"{prefix}{slug}", "name": c["name"], "class": "vehicle", "about": c["about"], "vehicle": {"moves": c.get("moves", "rolls")},
                     "made": {"build": {"format": "sse.build/1", "name": c["name"], **({"crew": c["crew"]} if c["crew"] else {}), "parts": build}}})
    return out, made


# What the base maker parks each of them for (`base_vehicles`; the jobs are base-ships `base_design.fleet`): its jobs, its
# look, words of a spot it `suits` and words it `needs` before it is used at all.
WORK = {
    "badger": {"jobs": ["soil"], "look": "any", "needs": ["airless"]},
    "marmot": {"jobs": ["survey"], "look": "any", "needs": ["airless"]},
    "walrus": {"jobs": ["survey"], "look": "any", "needs": ["ice"], "suits": ["ice", "ice"]},
    "tortoise": {"jobs": ["haul"], "look": "any", "needs": ["heavy"], "suits": ["heavy", "heavy", "heavy"]},
    "mole": {"jobs": ["soil"], "look": "any", "needs": ["cold", "dry", "thin"], "suits": ["thin"]},
    "capybara": {"jobs": ["survey"], "look": "any", "needs": ["wet"], "suits": ["wet"]},
}


def parked(names, prefix=""):
    """How a pack tells the base maker which of its vehicles do what, and the ground each takes, length by width, m."""
    return [{"id": f"{prefix}{n}", **WORK[n], "size_m": CRAFT[n].get("ground") or [CRAFT[n]["size"][0], round(2 * (CRAFT[n]["wheels"][1] + CRAFT[n]["wheels"][3]), 2)]} for n in names]
