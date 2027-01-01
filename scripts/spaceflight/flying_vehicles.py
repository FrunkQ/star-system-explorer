"""Small craft flown by hand over the ground (GV3): helicopters, ornithopters and packs one person straps into.

Each is a working vehicle (working_vehicles.py) that stands on feet with no motor, and whose figures say what holds it up:
blades and wings (`blade_m2`, `disc_m2`, `tip_m_s`, `sweep_share`, `lift_coef`, `fly_w`, `merit`) or jets (`jet_n`,
`exhaust_m_s`, `burn_t`). Whether one leaves the ground is worked out on the spot from the air and the pull there
(packs/base-physics, sse.fly.*), so the same craft that flies on one world only sits on another; `check()` works the same
sums here for the world each was drawn for. A rotor turns about its own length (`turns_hz`: as fast as reads well on a
screen, not its true speed), a wing beats about its hinge (`beats_hz`, `swing`: true ones). Frame: x tail to nose, y left,
z up. Everything is of our own drawing: nothing from a film, a book or a game, and no real maker's craft.
"""
import math

from vehicle_kit import around, box, form, hull, loft, paint, plate, rods, tube
from working_vehicles import CRAFT, WORK, lie

WHY = "ours: a small craft flown by hand"
G = {"material": "glass-dark"}
DARK, STEEL, ALLOY = paint("#25272a"), paint("#a9abad", "truss-metal"), paint("#c9cbc8", "paint-aluminium")
BLADE = paint("#2c2e31", "carbon-composite")


def round_(cuts, **kw):
    """A smooth body through cuts of (x, half width, half height, middle z)."""
    return hull([(x, [w, h], {"off": [0, z]}) for x, w, h, z in cuts], curved=True, **kw)


def pad(W, R):
    """A foot: a short round bobbin on its side, that stands and does not drive."""
    return form(W, R, [hull([(0, 0.8 * R), (0.1 * W, R), (0.9 * W, R), (W, 0.8 * R)], **DARK), hull([(-0.1 * W, 0.4 * R), (1.05 * W, 0.4 * R)], **STEEL)], [], WHY)


def tyre(W, R):
    return form(W, R, [hull([(0, 0.8 * R), (0.2 * W, R), (0.8 * W, R), (W, 0.8 * R)], curved=True, **DARK), hull([(-0.1 * W, 0.45 * R), (1.03 * W, 0.45 * R)], **ALLOY)], [], WHY)


def rotor(l, R, n, chord, look=BLADE, tip=None, hub=STEEL, twist=80):
    """Blades round a hub; its own x is the shaft."""
    c = chord / 2
    root = max(0.05 * R, 0.6 * l)
    blade = lambda a, b, **k: hull([(a, [c, 0.09 * c]), (b, [0.86 * c, 0.06 * c])], at=[0.6 * l, 0, 0], aim=[0, 0, 1], roll_deg=twist, array=[around(n)], **k)
    b = [hull([(0, 0.3 * l), (0.45 * l, 0.35 * l, {"hard": True}), (0.46 * l, 0.6 * l, {"hard": True}), (0.8 * l, 0.6 * l), (l, 0.2 * l)], **hub),
         rods([[[0.6 * l, 0, 0], [0.6 * l, 0, 1.6 * root], max(0.012, 0.12 * c)]], max(0.012, 0.12 * c), array=[around(n)], **hub),
         blade(1.3 * root, 0.9 * R if tip else R, **look)]
    if tip:
        b.append(blade(0.9 * R - 0.01, R, **tip))
    return form(l, R, b, [], WHY)


def spins(hz):
    return {"turns_hz": (hz, "Hz", "ours: as fast as reads well on a screen; its true speed would seem to stand still")}


def air(n, R, chord, tip, watts, *, lift=0.85, merit=0.72, share=1 / 3, hz=2.6, drag=0.0, many=1):
    """What blades hold up: `n` of them on each of `many` rotors that share the power."""
    return {"blade_m2": (round(n * R * chord, 4), "m2", "worked out: blades times their length and width"), "disc_m2": (round(math.pi * R * R, 3), "m2", "worked out: the circle they sweep"),
            "tip_m_s": (tip, "m s-1", "ours: as real blades of that size turn"), "sweep_share": (share, "1", "worked out: a turning blade is slow at its root, so a third of the lift of one all as fast as its tip"),
            "lift_coef": (lift, "1", "ours: the most a blade like it is worked at"), "fly_w": (watts / many, "W", "ours: what its motors give its blades"), "merit": (merit, "1", "ours: how near a perfect rotor real ones come"), **spins(hz)}


# --- Heron: the plain helicopter ---------------------------------------------------------------------------------------------
def heron_body():
    skin, white = paint("#d9722c"), paint("#dedcd3")
    return form(11.0, 1.6, [
        round_([(5.0, 0.35, 0.45, 1.05), (6.0, 1.0, 0.95, 0.62), (7.5, 1.12, 1.05, 0.52), (9.2, 1.08, 1.0, 0.45), (10.3, 0.82, 0.68, 0.22), (10.85, 0.4, 0.32, 0.02), (11.0, 0.08, 0.08, -0.05)], **white),
        round_([(5.4, 0.7, 0.35, 1.42), (6.2, 0.75, 0.42, 1.62), (8.4, 0.7, 0.42, 1.66), (9.3, 0.4, 0.2, 1.42)], **skin),
        hull([(0.2, [0.13, 0.17], {"off": [0, 1.2]}), (5.4, [0.36, 0.44], {"off": [0, 1.05]})], curved=True, **skin),
        # Tail: a fin swept up, a level plane with its ends, and a skid below.
        loft((0.0, 0.05, 1.9, 2.5), (0.75, 0.07, 1.1, 1.5), (1.2, 0.05, 1.05, 1.2), **white),
        box(0.7, 1.35, -1.25, 1.25, 1.18, 1.25, **white),
        box(0.6, 1.4, 1.22, 1.28, 0.95, 1.55, mirror="y", **skin),
        # The glass: windscreen, chin and doors.
        round_([(9.2, 1.1, 0.74, 0.76), (10.2, 0.9, 0.58, 0.5), (10.78, 0.54, 0.34, 0.18)], **G),
        box(6.5, 7.6, 1.07, 1.15, 0.55, 1.12, mirror="y", **G),
        box(7.9, 9.1, 1.05, 1.13, 0.5, 1.12, mirror="y", **G),
        # Air in, burnt gas out, and the mast.
        hull([(0, 0.22), (0.5, 0.24)], at=[8.5, 0.42, 1.78], mirror="y", ends=[None, "dark-opening"], **DARK),
        hull([(0, 0.17), (0.7, 0.13)], at=[5.75, 0.5, 1.72], aim=[-0.9, 0.4, 0.1], mirror="y", ends=[None, "dark-opening"], **STEEL),
        hull([(0, 0.3), (0.22, 0.16), (0.62, 0.11)], at=[7.7, 0, 1.95], aim=[0, 0, 1], **STEEL),
        rods([[[6.3, 0.7, -0.1], [6.3, 1.1, -0.6], 0.05], [[9.7, 0.5, -0.1], [9.7, 1.1, -0.6], 0.05], [[0.8, 0, 1.2], [0.55, 0, 0.55], 0.03], [[2.4, 0, 1.2], [2.4, 0, 1.75], 0.012]], 0.04, mirror="y", **ALLOY),
        rods([[[6.3, 0.9, -0.35], [9.7, 0.8, -0.35], 0.05]], 0.05, mirror="y", **DARK),
    ], [], WHY)


# --- Strekoza: two rotors on one mast, Soviet ------------------------------------------------------------------------------------
def strekoza_body():
    skin, belly, steel = paint("#66704a", "paint-tank"), paint("#7d97a0", "paint-tank"), paint("#80847f", "steel-bare")
    return form(9.4, 1.8, [
        loft((3.2, 1.0, -0.2, 1.75), (4.4, 1.25, -0.5, 1.9), (7.7, 1.25, -0.5, 1.9), (8.7, 1.1, -0.42, 1.2), (9.3, 0.72, -0.25, 0.55), corner=0.28, **skin),
        loft((4.2, 1.12, -0.62, -0.3), (7.9, 1.12, -0.62, -0.3), (8.9, 0.8, -0.5, -0.2), corner=0.2, **belly),
        rods([[[0.5, 0.7, 1.35], [4.2, 0.8, 1.3], 0.17]], 0.17, mirror="y", **skin),
        # Two engines on its shoulders, each with a sand catcher like a mushroom.
        lie(4.3, 7.2, 0.62, 2.15, 0.4, mirror="y", **skin),
        hull([(0, 0.3), (0.12, 0.42), (0.4, 0.36), (0.5, 0.1)], curved=True, at=[7.2, 0.62, 2.15], mirror="y", **steel),
        hull([(0, 0.26), (0.5, 0.2)], at=[4.5, 0.85, 2.2], aim=[-0.6, 0.8, 0.0], mirror="y", ends=[None, "dark-opening"], **steel),
        # Flat panes in a heavy frame, round side windows.
        loft((7.75, 1.0, 0.9, 1.95), (8.74, 0.88, 0.5, 1.27), **G),
        loft((8.72, 0.72, 0.1, 0.72), (9.33, 0.5, 0.0, 0.38), **G),
        rods([[[7.72, 0.02, 1.82], [8.8, 0.02, 1.14], 0.05], [[8.78, 1.0, 0.52], [8.78, 0.0, 0.62], 0.05], [[7.9, 1.06, 0.7], [8.85, 0.95, 0.5], 0.04]], 0.05, mirror="y", **skin),
        hull([(0, 0.24), (0.06, 0.22)], at=[4.95, 1.22, 0.85], aim=[0, 1, 0], mirror="y", array=[{"n": 3, "step": [0.95, 0, 0]}], **G),
        # One tall mast for both, with the rods that tilt the blades.
        hull([(0, 0.4), (0.3, 0.2), (2.05, 0.13)], at=[5.9, 0, 1.85], aim=[0, 0, 1], **steel),
        rods([[[4.4, 0.9, -0.4], [4.4, 1.45, -0.75], 0.07], [[8.0, 0.8, -0.4], [8.0, 1.45, -0.75], 0.07], [[4.4, 1.1, 0.4], [4.4, 1.45, -0.6], 0.05]], 0.06, mirror="y", **steel),
        # A short tail: on two booms, a level plane and two big fins.
        box(0.35, 1.5, -1.6, 1.6, 1.3, 1.42, **skin),
        loft((0.0, 0.06, 0.75, 2.75), (1.55, 0.07, 0.95, 2.35), at=[0, 1.6, 0], mirror="y", **skin),
    ], [], WHY)


# --- Fruit bat: beats its way through thick air --------------------------------------------------------------------------------------
def bat_body():
    skin, pale = paint("#4a4038"), paint("#c7a878")
    return form(6.4, 1.0, [
        round_([(0.9, 0.12, 0.14, 0.42), (2.2, 0.42, 0.46, 0.36), (3.8, 0.62, 0.62, 0.32), (5.2, 0.52, 0.5, 0.26), (6.1, 0.26, 0.24, 0.12), (6.4, 0.05, 0.05, 0.06)], **skin),
        round_([(3.9, 0.46, 0.34, 0.66), (4.7, 0.48, 0.42, 0.56), (5.5, 0.34, 0.28, 0.38), (5.9, 0.16, 0.12, 0.24)], **G),
        # The gear that drives the wings, and the two spars they hang on.
        box(2.3, 3.7, -0.5, 0.5, 0.66, 0.98, **STEEL),
        rods([[[1.5, 0.52, 0.86], [4.7, 0.52, 0.86], 0.05], [[2.4, 0.1, 0.8], [2.4, 0.52, 0.86], 0.05], [[3.6, 0.1, 0.8], [3.6, 0.52, 0.86], 0.05], [[4.6, 0.3, 0.5], [4.6, 0.52, 0.86], 0.04], [[1.6, 0.2, 0.5], [1.6, 0.52, 0.86], 0.04]], 0.05, mirror="y", **ALLOY),
        # A tail of skin between three ribs.
        plate([[1.5, 0.1], [0.0, 1.05], [0.35, 0.0], [0.0, -1.05], [1.5, -0.1]], 0.44, 0.03, **pale),
        rods([[[1.5, 0.05, 0.44], [0.0, 1.05, 0.45], 0.025], [[1.5, 0, 0.44], [0.3, 0, 0.45], 0.025]], 0.025, mirror="y", **skin),
        rods([[[2.4, 0.3, 0.1], [2.2, 0.85, -0.62], 0.035], [[4.6, 0.3, 0.0], [4.8, 0.85, -0.62], 0.035], [[2.2, 0.85, -0.62], [4.8, 0.85, -0.62], 0.025]], 0.035, mirror="y", **ALLOY),
    ], [], WHY)


def bat_wing(s):
    def make():
        # Skin between long fingers, scalloped at the back, one sheet between each two so that each is a simple shape.
        root = [[4.6, 0.52], [1.6, 0.52]]
        tips = [[5.3, 2.7], [4.9, 5.9], [3.0, 6.3], [1.2, 4.6], [0.7, 2.4]]
        wrist = [5.2, 2.6]
        mid = lambda a, b, k=0.16: [(a[0] + b[0]) / 2 * (1 - k) + wrist[0] * k, (a[1] + b[1]) / 2 * (1 - k) + wrist[1] * k]
        sheets = [[wrist, tips[1], mid(tips[1], tips[2]), tips[2]], [wrist, tips[2], mid(tips[2], tips[3]), tips[3]], [wrist, tips[3], mid(tips[3], tips[4]), tips[4]], [root[0], wrist, tips[4], root[1]]]
        way = lambda o: [[x, s * y] for x, y in (o if s > 0 else reversed(o))]
        z = 0.86
        arm = [[[4.4, s * 0.52, z], [4.9, s * 1.5, z + 0.02], 0.07], [[4.9, s * 1.5, z + 0.02], [*[wrist[0], s * wrist[1]], z], 0.06], [[1.5, s * 0.52, z], [4.7, s * 0.52, z], 0.07], [[1.6, s * 0.52, z], [wrist[0], s * wrist[1], z], 0.035]]
        fingers = [[[wrist[0], s * wrist[1], z], [x, s * y, z], 0.03] for x, y in tips[1:]]
        return form(5.3, 6.35, [*[plate(way(o), z, 0.025, **paint("#b98f5e")) for o in sheets], rods(arm + fingers, 0.04, **paint("#3a322c"))], [], WHY)
    return make


def beats(L, hz, swing, y, z, s, area, half_span, tip, watts, lift, merit=0.6):
    return {"figures": {"blade_m2": (area, "m2", "worked out from its outline"), "disc_m2": (round(math.pi * half_span ** 2 / 2, 2), "m2", "worked out: half the circle its two wings reach"), "tip_m_s": (tip, "m s-1", "worked out from its beat and its reach"),
                        "sweep_share": (0.4, "1", "ours: a wing is still at each end of its beat and slow at its root, but broad"), "lift_coef": (lift, "1", "ours: a beating wing sheds a whirl that holds it up better than a still one"), "fly_w": (watts / 2, "W", "ours: what its motor gives this wing"), "merit": (merit, "1", "ours: beating wastes more than turning"),
                        "beats_hz": (s * hz, "Hz", "ours: its true beat; the right wing's is written backwards"), "swing": (swing, "1", "ours: how far it swings either way, radians"), "hinge_y_m": (s * y, "m", "from its drawing"), "hinge_z_m": (z, "m", "from its drawing")}, "R": half_span, "L": L}


# --- Gannet: the retro ornithopter -------------------------------------------------------------------------------------------------
CREAM, TEAL, CHROME, GOLD = paint("#efe6d0"), paint("#2f8f8a"), paint("#dcdfe1", "paint-aluminium"), paint("#d8b04a")


def gannet_body():
    return form(8.2, 1.2, [
        round_([(0.6, 0.1, 0.12, 0.6), (2.2, 0.5, 0.5, 0.5), (4.2, 0.86, 0.84, 0.42), (6.2, 0.82, 0.8, 0.4), (7.5, 0.48, 0.46, 0.34), (8.1, 0.1, 0.1, 0.3), (8.2, 0.02, 0.02, 0.3)], **CREAM),
        hull([(4.8, 0.55), (5.4, 0.72), (6.0, 0.62), (6.5, 0.3)], curved=True, at=[0, 0, 0.92], **{**G}),
        # Chrome: rings round the hull, a spear of a nose and a line along each side.
        hull([(0, 0.83), (0.12, 0.83)], at=[6.05, 0, 0.4], **CHROME),
        box(2.4, 5.9, 0.7, 0.9, 0.36, 0.46, tail=(0.44, 0.52, 0.42, 0.48), mirror="y", **GOLD),
        # Three tail feathers, one upright.
        plate([[1.7, 0.1], [0.0, 1.5], [-0.0, 0.7], [0.9, 0.0], [0.0, -0.7], [0.0, -1.5], [1.7, -0.1]], 0.58, 0.05, **TEAL),
        loft((0.0, 0.03, 0.9, 2.0), (1.0, 0.05, 0.7, 1.6), (2.0, 0.04, 0.7, 0.9), **TEAL),
        box(2.6, 5.2, -0.66, 0.66, 1.0, 1.3, **TEAL),
        rods([[[1.9, 0.68, 1.16], [5.6, 0.68, 1.16], 0.06], [[2.9, 0.2, 1.1], [2.9, 0.68, 1.16], 0.06], [[5.0, 0.2, 1.1], [5.0, 0.68, 1.16], 0.06], [[3.0, 0.4, -0.1], [2.8, 1.0, -0.8], 0.06], [[6.0, 0.4, -0.1], [6.2, 1.0, -0.8], 0.06]], 0.06, mirror="y", **CHROME),
    ], [], WHY)


def gannet_wing(s):
    def make():
        z, L = 1.16, 5.7
        bodies = []
        # Feathers of alloy, each a long rounded slat, spread like a hand.
        for i in range(6):
            t = i / 5
            root = (5.0 - 2.6 * t * 0.9, 1.0 + 0.45 * (1 - t))
            reach, turn = 5.3 - 2.3 * t, math.radians(8 + 34 * t)
            tip = (root[0] - reach * math.sin(turn), root[1] + reach * math.cos(turn))
            n = (math.cos(turn) * 0.3, math.sin(turn) * 0.3)
            o = [(root[0] + 0.6 * n[0], root[1] + 0.6 * n[1]), (tip[0] + n[0] + 0.35 * math.sin(turn), tip[1] + n[1] - 0.35 * math.cos(turn)), tip, (tip[0] - n[0] + 0.35 * math.sin(turn), tip[1] - n[1] - 0.35 * math.cos(turn)), (root[0] - 0.6 * n[0], root[1] - 0.6 * n[1])]
            o = [[round(x, 3), round(s * y, 3)] for x, y in (o if s < 0 else reversed(o))]
            bodies.append(plate(o, z - 0.05 * i / 5, 0.03, **(CREAM if i % 2 else TEAL)))
        cover = [[5.6, 0.68], [5.5, 2.6], [4.9, 3.1], [2.6, 1.7], [2.1, 0.68]]
        bodies.append(plate([[x, s * y] for x, y in (cover if s < 0 else reversed(cover))], z + 0.02, 0.09, **CREAM))
        bodies.append(rods([[[1.9, s * 0.68, z], [5.6, s * 0.68, z], 0.075], [[5.5, s * 0.7, z], [5.45, s * 2.7, z], 0.075], [[5.45, s * 2.7, z], [4.55, s * 6.4, z], 0.05]], 0.05, **CHROME))
        return form(L, 6.7, bodies, [], WHY)
    return make


# --- Packs: one person, standing, strapped to what lifts them -----------------------------------------------------------------------
def stand(extra, frame):
    """The frame of a pack: a step, a back, arms with the hand grips, and legs down to its feet."""
    return [rods([[[0.12, 0.3, -0.5], [0.12, 0.26, 0.9], 0.025], [[0.12, 0.3, -0.5], [0.03, 0.42, -0.72], 0.022], [[0.6, 0.28, -0.5], [0.9, 0.42, -0.72], 0.022], [[0.12, 0.3, -0.5], [0.62, 0.28, -0.5], 0.025], [[0.12, 0.27, 0.42], [0.62, 0.36, 0.38], 0.022], [[0.62, 0.36, 0.38], [0.64, 0.36, 0.5], 0.02], [[0.62, -0.28, -0.5], [0.62, 0.28, -0.5], 0.022], [[0.12, -0.26, 0.9], [0.12, 0.26, 0.9], 0.022]], 0.022, mirror="y", **frame),
            box(0.14, 0.66, -0.26, 0.26, -0.52, -0.49, **DARK), box(0.12, 0.2, -0.2, 0.2, 0.0, 0.8, **DARK), *extra]


def flea_body():
    white = paint("#e4e2da")
    return form(1.0, 0.75, stand([
        # Two round-ended tanks behind, a box of valves, and a jet out on each side aimed straight down.
        hull([(0, 0.04), (0.05, 0.13), (0.16, 0.17), (0.74, 0.17), (0.85, 0.13), (0.9, 0.04)], curved=True, at=[-0.02 + 0.02, 0.19, -0.1], aim=[0, 0, 1], mirror="y", **white),
        box(-0.12 + 0.12, 0.13, -0.16, 0.16, 0.765, 0.98, **paint("#d9722c")),
        rods([[[0.1, 0.1, 0.9], [0.3, 0.62, 0.86], 0.035]], 0.035, mirror="y", **STEEL),
        hull([(0, 0.04), (0.06, 0.045), (0.24, 0.1)], at=[0.3, 0.62, 0.88], aim=[0, 0, -1], mirror="y", ends=[None, "dark-opening"], **STEEL),
        rods([[[0.62, 0.36, 0.5], [0.62, 0.36, 0.56], 0.03]], 0.03, mirror="y", **paint("#d9722c")),
    ], ALLOY), [], WHY)


def cricket_body():
    return form(1.0, 0.75, stand([
        # One fat rocket on the back, all fins and chrome, and two small ones on its arms.
        hull([(0, 0.1), (0.12, 0.2), (0.6, 0.23), (1.05, 0.12), (1.25, 0.02)], curved=True, at=[0.0, 0, -0.2], aim=[0, 0, 1], **paint("#b8372b")),
        hull([(0, 0.14), (0.14, 0.09)], at=[0.0, 0, -0.32], aim=[0, 0, 1], ends=["dark-opening", None], **CHROME),
        box(-0.02 + 0.02, 0.05, 0.18, 0.5, -0.3, 0.1, mirror="y", **GOLD),
        rods([[[0.08, 0.1, 0.66], [0.3, 0.6, 0.72], 0.04]], 0.04, mirror="y", **CHROME),
        hull([(0, 0.09), (0.1, 0.055), (0.2, 0.08), (0.42, 0.09), (0.6, 0.01)], curved=True, at=[0.3, 0.62, 0.46], aim=[0, 0, 1], mirror="y", **CHROME),
    ], CHROME), [], WHY)


def bee_body():
    yellow = paint("#d9a93a")
    duct = [hull([(0, 0.50), (0.06, 0.53), (0.24, 0.50)], ends=["open", "open"], at=[0.2, 0.68, 0.7], aim=[0, 0, 1], mirror="y", **yellow),
            hull([(0, 0.46), (0.24, 0.465)], ends=["open", "open"], at=[0.2, 0.68, 0.7], aim=[0, 0, 1], mirror="y", **DARK)]
    return form(1.0, 1.25, stand([
        *duct,
        rods([[[0.2, 0.2, 0.74], [0.2, 1.16, 0.74], 0.02], [[-0.28 + 0.0, 0.68, 0.74], [0.68, 0.68, 0.74], 0.02], [[0.12, 0.26, 0.4], [0.2, 0.6, 0.72], 0.025]], 0.02, mirror="y", **STEEL),
        box(0.0, 0.14, -0.24, 0.24, 0.05, 0.8, **yellow),
        hull([(0, 0.05), (0.04, 0.09), (0.4, 0.09), (0.44, 0.05)], at=[0.05, -0.22, -0.12], aim=[0, 1, 0], **DARK),
    ], ALLOY), [], WHY)


# --- Crane fly: big slow blades for Mars -------------------------------------------------------------------------------------------
CF = 6.15  # how far each mast stands out, along and across


def cranefly_body():
    white, gold = paint("#dedcd3"), paint("#c4a15a", "film-gold")
    m = 2.25
    ends_ = [(m + a * CF, CF, 0.9) for a in (-1, 1)]
    arms = [[[m + a * 0.7, 0.6, 0.5], list(e), 0.07] for a, e in zip((-1, 1), ends_)] + [[[m + a * 0.6, 0.6, -0.35], [m + a * 3.3, 3.2, 0.68], 0.035] for a in (-1, 1)]
    return form(4.5, 1.5, [
        round_([(0.3, 0.3, 0.3, 0.2), (0.9, 0.72, 0.72, 0.18), (2.4, 0.86, 0.86, 0.16), (3.6, 0.74, 0.74, 0.12), (4.3, 0.34, 0.34, 0.04), (4.5, 0.08, 0.08, 0.0)], **white),
        round_([(2.7, 0.72, 0.6, 0.46), (3.5, 0.68, 0.58, 0.3), (4.15, 0.36, 0.32, 0.14)], **G),
        rods(arms, 0.06, mirror="y", **BLADE),
        hull([(0, 0.12), (0.45, 0.09)], at=[m - CF, CF, 0.72], aim=[0, 0, 1], mirror="y", array=[{"n": 2, "step": [2 * CF, 0, 0]}], **ALLOY),
        rods([[[m - CF, 0, 0.9], [m - CF, CF, 0.9], 0.02], [[m + CF, 0, 0.9], [m + CF, CF, 0.9], 0.02], [[m - CF, CF, 0.9], [m + CF, CF, 0.9], 0.02]], 0.02, mirror="y", **BLADE),
        # Cells for the sun on its back, foil round its battery, and long thin legs.
        box(0.9, 2.5, -0.6, 0.6, 0.98, 1.03, **paint("#1d2440", "glass-dark")),
        box(1.0, 3.0, -0.5, 0.5, -0.9, -0.55, **gold),
        rods([[[1.2, 0.5, -0.4], [-0.5, 2.6, -0.2], 0.03], [[-0.5, 2.6, -0.2], [-0.8, 2.9, -1.7], 0.025], [[3.3, 0.5, -0.4], [5.0, 2.6, -0.2], 0.03], [[5.0, 2.6, -0.2], [5.3, 2.9, -1.7], 0.025]], 0.028, mirror="y", **BLADE),
    ], [], WHY)


# --- Kingfisher: two rotors in line, for rain and trees ---------------------------------------------------------------------------------
def kingfisher_body():
    green, mud, cage = paint("#3e5145", "paint-tank"), paint("#6b5a44"), paint("#2c2e31")
    return form(12.4, 1.7, [
        loft((0.7, 0.7, 0.2, 1.9), (1.8, 1.2, -0.6, 1.9), (9.8, 1.2, -0.7, 1.75), (11.3, 1.05, -0.55, 1.35), (12.2, 0.6, -0.25, 0.5), corner=0.3, **green),
        # A hull like a boat's, for ground that is half water.
        loft((1.4, 0.7, -0.75, -0.3), (3.0, 1.15, -0.95, -0.4), (9.8, 1.15, -0.98, -0.4), (11.6, 0.6, -0.7, -0.2), corner=0.35, **mud),
        loft((1.0, 0.36, 1.7, 3.3), (2.9, 0.42, 1.7, 3.3), (4.0, 0.3, 1.7, 2.0), corner=0.3, **green),
        loft((9.0, 0.3, 1.5, 2.0), (9.6, 0.45, 1.5, 2.35), (10.6, 0.42, 1.3, 2.3), corner=0.3, **green),
        hull([(0, 0.32), (0.2, 0.18), (0.45, 0.12)], at=[2.0, 0, 3.25], aim=[0, 0, 1], **STEEL),
        hull([(0, 0.32), (0.2, 0.18), (0.45, 0.12)], at=[10.1, 0, 2.28], aim=[0, 0, 1], **STEEL),
        loft((10.6, 1.0, 0.5, 1.62), (11.32, 0.95, 0.4, 1.43), (12.06, 0.68, 0.1, 0.72), **G),
        box(4.4, 5.3, 1.17, 1.24, 0.5, 1.15, mirror="y", array=[{"n": 4, "step": [1.3, 0, 0]}], **G),
        lie(1.0, 3.1, 0.72, 2.35, 0.34, mirror="y", **green),
        hull([(0, 0.3), (0.08, 0.3)], at=[3.1, 0.72, 2.35], mirror="y", ends=[None, "dark-opening"], **DARK),
        # Bars that turn branches from its nose, and a net of them along its side.
        rods([[[12.35, 0.5, -0.4], [11.4, 1.15, 1.4], 0.03], [[12.35, 0.5, -0.4], [12.35, -0.02, -0.4], 0.03], [[3.9, 1.3, 0.2], [9.4, 1.3, 0.2], 0.035], [[3.9, 1.3, 0.2], [3.9, 1.1, -0.3], 0.03], [[9.4, 1.3, 0.2], [9.4, 1.1, -0.3], 0.03], [[3.2, 1.0, -0.5], [3.2, 1.5, -0.95], 0.07], [[9.4, 1.0, -0.5], [9.4, 1.5, -0.95], 0.07]], 0.03, mirror="y", **cage),
    ], [], WHY)


# --- Grasshopper: a platform to stand on over the Moon -------------------------------------------------------------------------------------
def grasshopper_body():
    foil, white, steel = paint("#c4a15a", "film-gold"), paint("#e6e5de"), STEEL
    return form(1.9, 1.2, [
        box(0.35, 1.55, -0.6, 0.6, -0.12, 0.0, **ALLOY),
        # Four tanks round the deck and one rocket under it.
        hull([(0, 0.05), (0.06, 0.18), (0.2, 0.23), (0.48, 0.23), (0.62, 0.18), (0.68, 0.05)], curved=True, at=[0.38, 0.62, -0.02], aim=[0, 0, 1], mirror="y", array=[{"n": 2, "step": [1.14, 0, 0]}], **foil),
        hull([(0, 0.09), (0.1, 0.05), (0.16, 0.07), (0.36, 0.2)], at=[0.95, 0, -0.12], aim=[0, 0, -1], ends=[None, "dark-opening"], **steel),
        # The rail, the hand controls and one round dial.
        rods([[[1.5, 0.45, 0.0], [1.42, 0.4, 1.05], 0.02], [[1.42, 0.4, 1.05], [1.42, 0.0, 1.05], 0.02], [[1.42, 0.4, 1.05], [1.0, 0.42, 1.0], 0.02], [[1.0, 0.42, 1.0], [0.98, 0.42, 1.12], 0.026], [[0.5, 0.45, 0.0], [0.5, 0.4, 1.0], 0.02], [[0.5, 0.4, 1.0], [1.0, 0.42, 1.0], 0.02], [[0.5, 0.4, 1.0], [0.5, 0.0, 1.0], 0.02]], 0.02, mirror="y", **white),
        hull([(0, 0.11), (0.05, 0.11)], at=[1.4, 0, 1.12], aim=[-0.8, 0, 0.5], **white),
        box(0.36, 0.5, -0.28, 0.28, 0.35, 0.95, **white),
        # Splayed legs.
        rods([[[0.45, 0.5, -0.08], [0.0, 1.0, -0.78], 0.028], [[1.45, 0.5, -0.08], [1.9, 1.0, -0.78], 0.028], [[0.9, 0.55, -0.1], [0.0, 1.0, -0.78], 0.018], [[1.0, 0.55, -0.1], [1.9, 1.0, -0.78], 0.018]], 0.024, mirror="y", **steel),
        hull([(0, 0.07), (0.14, 0.05)], at=[0.36, 0, 0.62], aim=[-1, 0, 0], array=[{"n": 2, "step": [0, 0, -0.18]}], **paint("#b8372b")),
    ], [], WHY)


def jets(n, exhaust, fuel_t, drag=0.6, steady=20.0):
    return {"jet_n": (n, "N", "ours: what its rockets push with together"), "exhaust_m_s": (exhaust, "m s-1", "ours: its fuel and oxidiser burnt in a small motor"), "burn_t": (fuel_t, "t", "ours: what its tanks hold"), "drag_m2": (drag, "m2", "ours: a person standing in the wind"), "steady_m_s": (steady, "m s-1", "ours: as fast as one would hold it steady by hand")}


def still(drag, steady):
    return {"drag_m2": (drag, "m2", "ours: how it lies to the wind"), "steady_m_s": (steady, "m s-1", "ours: as fast as it holds steady")}


UP, ONE = [0, 0, 1], (1.0, 0.75)
CRAFT.update({
    "heron": {
        "name": "Heron helicopter", "size": (11.0, 1.6), "crew": 8, "year": 2040, "loads": 0.9, "turn": 0, "store": 6.0e9, "room": True, "roomy": 0, "moves": "flies_on_air", "ground": [15.0, 12.6],
        "about": "The everyday helicopter of a world with air to beat. It carries eight, or their boxes, wherever there is no road yet. How well it climbs depends on the air: at home on Earth, eager where the pull is weaker, and no use at all in a vacuum.",
        "trim": 9.8, "body": [("hull", "its hull and tail", heron_body, 1.75)], "flight": still(2.2, 75.0),
        "wheels": ((6.3, 9.7), 1.1, -0.62, 0.2, 0.26, tyre, 0.025, 0, 0), "lamps": [(10.72, 0.3, -0.12), (10.72, -0.3, -0.12)],
        "more": [("rotor", "its rotor", lambda: rotor(0.35, 6.2, 4, 0.42, tip=paint("#d9722c")), 0.22, 0.35, 6.2, [7.7, 0, 2.5], UP, air(4, 6.2, 0.42, 210.0, 1.1e6)),
                 ("tail-rotor", "its tail rotor", lambda: rotor(0.18, 0.95, 4, 0.16), 0.02, 0.18, 0.95, [0.45, 0.13, 1.75], [0, 1, 0], spins(3.4))],
        "for": dict(g=9.81, r=1.225, p=101325.0),
    },
    "strekoza": {
        "name": "Strekoza helicopter", "size": (9.4, 1.8), "crew": 12, "year": 1985, "loads": 2.5, "turn": 0, "store": 1.6e10, "room": True, "roomy": 0, "moves": "flies_on_air", "ground": [14.5, 13.6],
        "about": "Dragonfly, in Russian. Two rotors on one mast turn opposite ways, so it needs no tail to speak of and will sit down on a roof, a deck or a clearing its own size. Heavy, loud and happy in the cold, with room for a dozen on canvas seats.",
        "trim": 9.4, "body": [("hull", "its hull and tail", strekoza_body, 4.4)], "flight": still(4.0, 65.0),
        "wheels": ((4.4, 8.0), 1.45, -0.8, 0.28, 0.34, tyre, 0.05, 0, 0), "lamps": [(9.15, 0.4, -0.34), (9.15, -0.4, -0.34)],
        "more": [("rotor-low", "its lower rotor", lambda: rotor(0.42, 6.7, 3, 0.5, tip=paint("#d8b04a")), 0.36, 0.42, 6.7, [5.9, 0, 2.6], UP, air(3, 6.7, 0.5, 210.0, 3.2e6, many=2)),
                 ("rotor-high", "its upper rotor", lambda: rotor(0.42, 6.7, 3, 0.5, tip=paint("#d8b04a")), 0.36, 0.42, 6.7, [5.9, 0, 3.75], UP, {**air(3, 6.7, 0.5, 210.0, 3.2e6, many=2, hz=-2.6), "disc_m2": (0.0, "m2", "it beats the same air as the one below")})],
        "for": dict(g=9.81, r=1.225, p=101325.0),
    },
    "bat": {
        "name": "Fruit Bat ornithopter", "size": (6.4, 1.0), "crew": 2, "year": 2090, "loads": 0.2, "turn": 0, "store": 2.0e8, "moves": "flies_on_air", "ground": [6.6, 13.0],
        "about": "Two seats under wings of skin on long carbon fingers. It beats them as a big bat would, a little over once a second. Thick air is what it wants: under a heavy sky with a light pull it floats up like a leaf, and on Earth it only just manages.",
        "body": [("body", "its body and tail", bat_body, 0.12), ("wing-left", "its left wing", bat_wing(1), 0.035, beats(5.3, 1.3, 0.6, 0.52, 0.86, 1, 13.5, 6.35, 31.0, 1.1e5, 1.7)), ("wing-right", "its right wing", bat_wing(-1), 0.035, beats(5.3, 1.3, 0.6, 0.52, 0.86, -1, 13.5, 6.35, 31.0, 1.1e5, 1.7))],
        "flight": still(0.9, 32.0), "wheels": ((2.2, 4.8), 0.85, -0.62, 0.1, 0.09, pad, 0.004, 0, 0), "lamps": [(6.2, 0.12, -0.02), (6.2, -0.12, -0.02)],
        "for": dict(g=9.81, r=1.225, p=101325.0),
    },
    "flea": {
        "name": "Flea rocket pack", "size": ONE, "crew": 1, "year": 2050, "loads": 0.16, "turn": 0, "store": 0, "moves": "flies_on_thrust", "ground": [1.4, 1.6],
        "about": "For one person in a suit, on a world with no air and a gentle pull. Step in, take the grips, and two small rockets lift you off the dust. On the Moon it carries fuel for several minutes; on Mars it only just gets up; on Earth it would not leave the ground.",
        "body": [("pack", "its frame and tanks", flea_body, 0.036)], "flight": jets(1300.0, 2300.0, 0.045),
        "wheels": ((0.03, 0.9), 0.42, -0.74, 0.06, 0.05, pad, 0.001, 0, 0), "lamps": [(0.11, 0.0, 0.93)],
        "for": dict(g=1.62, r=0.0, p=0.0),
    },
    "bee": {
        "name": "Bee fan pack", "size": (1.0, 1.25), "crew": 1, "year": 2055, "loads": 0.11, "turn": 0, "store": 1.3e8, "moves": "flies_on_air", "ground": [1.4, 2.6],
        "about": "Two fans in yellow rings, one at each shoulder, and a step to stand on. It wants air as thick as a living world's and lasts about half an hour. You will be heard coming.",
        "body": [("pack", "its frame and rings", bee_body, 0.062)], "flight": still(0.8, 22.0),
        "wheels": ((0.03, 0.9), 0.42, -0.74, 0.06, 0.05, pad, 0.001, 0, 0), "lamps": [(0.11, 0.0, 0.93)],
        "more": [("fan-left", "its left fan", lambda: rotor(0.12, 0.45, 6, 0.13), 0.004, 0.12, 0.45, [0.2, 0.68, 0.76], UP, air(6, 0.45, 0.13, 190.0, 1.1e5, merit=0.75, many=2, hz=2.2)),
                 ("fan-right", "its right fan", lambda: rotor(0.12, 0.45, 6, 0.13), 0.004, 0.12, 0.45, [0.2, -0.68, 0.76], UP, air(6, 0.45, 0.13, 190.0, 1.1e5, merit=0.75, many=2, hz=-2.2))],
        "for": dict(g=9.81, r=1.225, p=101325.0),
    },
    "gannet": {
        "name": "Gannet ornithopter", "size": (8.2, 1.2), "crew": 3, "year": 2150, "loads": 0.35, "turn": 0, "store": 1.5e9, "moves": "flies_on_air", "ground": [8.4, 13.6],
        "about": "The flying machine as it was promised: a cream and chrome teardrop with alloy feathers that really do beat. It takes off from where it stands, turns heads, and gives its three passengers a ride they will remember.",
        "body": [("body", "its body and tail", gannet_body, 0.52), ("wing-left", "its left wing", gannet_wing(1), 0.07, beats(5.7, 1.5, 0.55, 0.68, 1.16, 1, 16.0, 6.7, 35.0, 4.0e5, 1.8)), ("wing-right", "its right wing", gannet_wing(-1), 0.07, beats(5.7, 1.5, 0.55, 0.68, 1.16, -1, 16.0, 6.7, 35.0, 4.0e5, 1.8))],
        "flight": still(1.2, 45.0), "wheels": ((2.8, 6.2), 1.0, -0.82, 0.14, 0.17, tyre, 0.01, 0, 0), "lamps": [(7.8, 0.22, 0.16), (7.8, -0.22, 0.16)],
        "for": dict(g=9.81, r=1.225, p=101325.0),
    },
    "cricket": {
        "name": "Cricket rocket pack", "size": ONE, "crew": 1, "year": 2150, "loads": 0.12, "turn": 0, "store": 0, "moves": "flies_on_thrust", "ground": [1.4, 1.6],
        "about": "A red rocket on your back with fins it does not need. It will lift you off a world as heavy as Earth, for about a minute, which is long enough to be late down for dinner. On a small moon it lasts far longer.",
        "body": [("pack", "its frame and rockets", cricket_body, 0.045)], "flight": jets(3800.0, 3000.0, 0.07),
        "wheels": ((0.03, 0.9), 0.42, -0.74, 0.06, 0.05, pad, 0.001, 0, 0), "lamps": [(0.11, 0.0, 0.93)],
        "for": dict(g=9.81, r=1.225, p=101325.0),
    },
    "cranefly": {
        "name": "Crane Fly helicopter", "size": (4.5, 1.5), "crew": 1, "year": 2045, "loads": 0.16, "turn": 0, "store": 4.6e7, "moves": "flies_on_air", "ground": [24.6, 24.6],
        "about": "What it takes to lift one person into the air of Mars, which is as thin as ours thirty kilometres up: four rotors twelve metres across, everything of carbon, and nothing carried that is not needed. It flies for a quarter of an hour, then sits in the sun.",
        "body": [("pod", "its pod and arms", cranefly_body, 0.36)], "flight": still(1.6, 32.0),
        "wheels": ((-0.8, 5.3), 2.9, -1.72, 0.12, 0.12, pad, 0.003, 0, 0), "lamps": [(4.35, 0.2, -0.2), (4.35, -0.2, -0.2)],
        "more": [(f"rotor-{i + 1}", f"rotor {i + 1} of four", lambda: rotor(0.24, 6.0, 4, 0.62), 0.03, 0.24, 6.0, [2.25 + a * CF, b * CF, 1.14], UP, air(4, 6.0, 0.62, 188.0, 2.4e5, lift=0.8, merit=0.62, many=4, hz=1.6 * a * b)) for i, (a, b) in enumerate(((-1, 1), (1, 1), (-1, -1), (1, -1)))],
        "for": dict(g=3.71, r=0.0167, p=636.0),
    },
    "kingfisher": {
        "name": "Kingfisher jungle lifter", "size": (12.4, 1.7), "crew": 14, "year": 2110, "loads": 3.0, "turn": 0, "store": 1.8e10, "room": True, "roomy": 0, "moves": "flies_on_air", "ground": [18.5, 10.4],
        "about": "Two rotors in line and a hull like a boat's, for rain, mud and clearings no bigger than itself. Bars on its nose push the branches aside. In thick wet air it lifts a truck's load and still climbs straight up out of the trees.",
        "trim": 12.4, "body": [("hull", "its hull and rotor towers", kingfisher_body, 5.2)], "flight": still(4.6, 62.0),
        "wheels": ((3.2, 9.4), 1.5, -1.0, 0.3, 0.36, tyre, 0.05, 0, 0), "lamps": [(12.1, 0.42, -0.3), (12.1, -0.42, -0.3)],
        "more": [("rotor-aft", "its after rotor", lambda: rotor(0.4, 5.1, 3, 0.55, tip=paint("#d8b04a")), 0.3, 0.4, 5.1, [2.0, 0, 3.6], UP, air(3, 5.1, 0.55, 210.0, 4.0e6, many=2)),
                 ("rotor-fore", "its forward rotor", lambda: rotor(0.4, 5.1, 3, 0.55, tip=paint("#d8b04a")), 0.3, 0.4, 5.1, [10.1, 0, 2.62], UP, air(3, 5.1, 0.55, 210.0, 4.0e6, many=2, hz=-2.6))],
        "for": dict(g=9.81, r=1.225, p=101325.0),
    },
    "grasshopper": {
        "name": "Grasshopper lunar flyer", "size": (1.9, 1.2), "crew": 1, "year": 1975, "loads": 0.2, "turn": 0, "store": 0, "moves": "flies_on_thrust", "ground": [2.4, 2.6],
        "about": "Stand on the deck, hold the rail, and hop to the next hill. Engineers drew flyers like this for the Moon in the late 1960s, to take one astronaut farther than a rover could and up slopes no wheel would climb. None was built. This one is our own drawing of the idea.",
        "body": [("deck", "its deck, tanks and rocket", grasshopper_body, 0.095)], "flight": jets(2200.0, 2900.0, 0.14, drag=0.8, steady=28.0),
        "wheels": ((0.0, 1.9), 1.0, -0.8, 0.1, 0.08, pad, 0.003, 0, 0), "lamps": [(1.52, 0.0, -0.06)],
        "for": dict(g=1.62, r=0.0, p=0.0),
    },
})


def share(make, a, b, long=None):
    """Some of a drawing's bodies: a form holds eight, so what has more is two parts in the one frame."""
    def some():
        f = make()
        return {**f, "size": {**f["size"], **({"length_m": long} if long else {})}, "bodies": f["bodies"][a:b]}
    return some


# A craft's own flying figures go with its first part, and what the first has no room for is a part of its own, its trim.
for _c in CRAFT.values():
    if "flight" in _c:
        (k, what, f, t, *_), rest = _c["body"][0], _c["body"][1:]
        n = len(f()["bodies"])
        first = 7 if n > 8 else 8
        _c["body"] = [(k, what, share(f, 0, first), round(0.9 * t if n > 8 else t, 5), {"figures": _c.pop("flight")})]
        for i, at in enumerate(range(first, n, 7)):
            _c["body"].append((f"trim{i + 1 if i else ''}", "its glass, legs and fittings" if not i else "its smaller fittings", share(f, at, at + 7, _c["trim"]), round(0.1 * t / max(1, math.ceil((n - first) / 7)), 5), {"L": _c["trim"]}))
        _c["body"] += rest

FLIES = ["heron", "strekoza", "bat", "flea", "bee", "gannet", "cricket", "cranefly", "kingfisher", "grasshopper"]
AIR, NONE = {"needs": ["air"]}, {"needs": ["airless", "light"]}
WORK.update({
    "heron": {"jobs": ["fly"], "look": "plain", **AIR},
    "strekoza": {"jobs": ["fly"], "look": "soviet", **AIR},
    "bat": {"jobs": ["fly"], "look": "any", "needs": ["thick"], "suits": ["thick"]},
    "bee": {"jobs": ["hop"], "look": "any", **AIR},
    "flea": {"jobs": ["hop"], "look": "any", **NONE},
    "gannet": {"jobs": ["fly"], "look": "retro", **AIR},
    "cricket": {"jobs": ["hop"], "look": "retro"},
    "cranefly": {"jobs": ["fly"], "look": "any", "needs": ["rare"]},
    "kingfisher": {"jobs": ["fly"], "look": "any", "needs": ["wet", "air"], "suits": ["wet"]},
    "grasshopper": {"jobs": ["hop"], "look": "any", **NONE},
})
# Which pack holds which.
BASE = ["heron", "strekoza", "bat", "flea", "bee"]
SPACE_OPERA = ["gannet", "cricket"]
MARS = ["cranefly"]
JUNGLE = ["kingfisher"]
FOR_ALL_MANKIND = ["grasshopper"]


def sums(slug, g, r, p):
    """What one weighs loaded and the most it lifts, N, and the power or fuel it hovers on, as sse.fly.lift_and_hover works them."""
    c = CRAFT[slug]
    own = [b[4]["figures"] for b in c["body"] if len(b) > 4 and "figures" in b[4]] + [m[8] for m in c.get("more", []) if len(m) > 8]
    all_ = lambda k: sum(f[k][0] for f in own if k in f)
    one = lambda k, d=0.0: next((f[k][0] for f in own if k in f), d)
    m = 1000 * (sum(b[3] for b in c["body"]) + sum(q[3] for q in c.get("more", [])) + 2 * len(c["wheels"][0]) * c["wheels"][6] + c["loads"] + all_("burn_t"))
    W, J, S = m * g, all_("jet_n"), all_("blade_m2")
    lift = J
    hover = 0.0
    if S and r:
        u = min(one("tip_m_s"), 0.85 * math.sqrt(1.3 * p / r))
        q = 2 * r * all_("disc_m2")
        lift += min(0.5 * r * S * one("sweep_share") * u * u * one("lift_coef"), (all_("fly_w") * one("merit") * math.sqrt(q)) ** (2 / 3))
        hover = W ** 1.5 / (one("merit") * math.sqrt(q))
    lasts = all_("burn_t") * 1000 * one("exhaust_m_s") / W if J else c["store"] / hover if hover else 0
    return W, lift, lasts


def check():
    for n in FLIES:
        W, lift, lasts = sums(n, **CRAFT[n]["for"])
        if lift < 1.15 * W or lasts < 40:
            raise SystemExit(f"flying_vehicles: the {n} lifts {lift:.0f} N of its {W:.0f} N and lasts {lasts:.0f} s in the place it was drawn for")


check()
if __name__ == "__main__":
    for n in FLIES:
        W, lift, lasts = sums(n, **CRAFT[n]["for"])
        print(f"{n:12} weighs {W:8.0f} N, lifts {lift / W:4.2f} times it, for {lasts / 60:5.1f} minutes")
