"""The shapes and surfaces of the For All Mankind craft (`sse.form/1`, see scripts/spaceflight/forms.py). Read by build_craft.py.

`form_for(slug, key, part, L, R, span, paint)` gives the form a part wears on a craft, or None to leave it as it is. The
figures stay the part's own: only its looks are given here. Every outline is ours, laid out by what the real hardware of
its years was made of (NASA photographs named in forms.py and forms_flown.py), and none is taken from the show.
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "spaceflight"))
from form_kit import BLACK, RED, around, band, bell, flag, form, handrail, hull, rods  # noqa: E402

FELT = {"material": "felt-white", "colour": "#d6d5cd"}
SKIN = {"material": "paint-smooth", "colour": "#dcdbd5"}
FOAM = {"material": "foam-orange", "colour": "#d9d3c4"}
PLATES = {"material": "shield-plates"}
GOLD = {"material": "foil-gold", "colour": "#b98a3a"}
SILVER = {"material": "film-creased", "colour": "#d3d5d6"}
QUILT = {"material": "blanket-dark", "colour": "#5d6350"}
SOVIET = {"material": "paint-smooth", "colour": "#737d66"}
GREY = {"material": "paint-smooth", "colour": "#7f8486"}
NAVY = {"material": "armour-plate", "colour": "#737a7f"}
DARK = {"material": "paint-smooth", "colour": "#2b2d30"}
METAL = {"material": "truss-metal"}
TILES = {"material": "ceramic-tiles"}
ORANGE = "#c4622d"
PANE = "#0b0d10"
OURS = "ours; the show's own design is not copied"


def r3(v):
    return round(v, 3)


def letters(x, clock, text, high, run=270, colour=BLACK, on=0, **k):
    return {"kind": "letters", "on": on, "at": [r3(x), clock], "text": text, "high_m": high, "run_deg": run, "colour": colour, "material": "paint-smooth", **k}


def named(x, text, high, colour=BLACK, up=16):
    """A name along both sides, each reading the right way."""
    return [letters(x, 270 + up, text, high, 0, colour), letters(x, 90 - up, text, high, 180, colour)]


def pane(x, clock, wide, high=None, on=0, **k):
    return {"kind": "window", "on": on, "at": [r3(x), clock], "wide_m": wide, "high_m": high or wide, "frame_m": 0.06, "colour": PANE, **k}


def round_panes(x, size, n, start=90, step=None, **k):
    return pane(x, start, size, round=True, n=n, step_deg=360 / n if step is None else step, **k)


def ribs(a, b, n, high=0.04, wide=0.1, **k):
    return {"kind": "rib", "on": 0, "from": r3(a), "to": r3(b), "high_m": high, "wide_m": wide, "n": n, **k}


def stringers(a, b, n, high=0.05, wide=0.12, **k):
    return ribs(a, b, n, high, wide, along=True, **k)


def paint(a, b, colour, clock=None, **k):
    return band(0, r3(a), r3(b), clock, material="paint-smooth", colour=colour, **k)


def rails(a, b, R, n=4, **k):
    return handrail(a, b, 0.35, R, 0.12, 0.03, material="truss-metal", colour="#a08c4a", array=[around(n)], **k)


def boxes(a, b, wide, high, R, n, start=0.0, square=0.85, **cover):
    """Equipment boxes standing round a hull."""
    s = math.radians(start)
    return hull([(0, [wide / 2, high / 2], {"square": square}), (r3(b - a), [wide / 2, high / 2], {"square": square})], at=[r3(a), r3((R + high * 0.3) * math.sin(s)), r3((R + high * 0.3) * math.cos(s))], roll_deg=start, array=[around(n)], **cover)


def pipe(a, b, R, clock, r=0.16, **cover):
    s = math.radians(clock)
    y, z = r3((R + r * 0.8) * math.sin(s)), r3((R + r * 0.8) * math.cos(s))
    return hull([(r3(a), r), (r3(b), r)], at=[0, y, z], **(cover or SKIN))


def ring(x, r, tube=(0.1, 0.07), **cover):
    return {"family": "ring", "at": [r3(x), 0, 0], "r": r3(r), "tube": list(tube), **(cover or METAL)}


# --- tanks, cabins and drums -------------------------------------------------------------------------------------------

def dome(L, R, deep=None, steps=(4, 22, 42, 64, 90)):
    """A tank's outline: a drum with a rounded end each way. `steps`: where its end is measured, degrees from the tip."""
    d = deep or min(0.62 * R, 0.3 * L)
    end = [(d * (1 - math.cos(math.radians(a))), R * math.sin(math.radians(a))) for a in steps]
    return [(r3(x), r3(r)) for x, r in end] + [(r3(L - x), r3(r)) for x, r in reversed(end)]


def bottle(L, R):
    """A small tank, one of a ring of them: a coarser end, so eight cost no more than one large tank."""
    return dome(L, R, steps=(10, 50, 90))


def tank(L, R, cover, bodies=(), marks=(), n=None, feed=True, held=False):
    d = min(0.62 * R, 0.3 * L)
    n = n or max(2, round((L - 2 * d) / 4.5) + 1)
    lines = [pipe(d * 0.7, L - d * 0.7, R, 28, max(0.07, R * 0.045), **SKIN)] if feed and L > 5 else []
    if held:
        # The frames that hold it to what it is clipped to.
        x = [round(L * 0.24, 3), round(L * 0.76, 3)]
        lines = [*lines, rods([q for a in x for s in (-1, 1) for q in ([[a, s * 0.62 * R, -0.72 * R], [a, s * 0.3 * R, -1.25 * R]], [[a, s * 0.62 * R, -0.72 * R], [a + (0.08 if a < L / 2 else -0.08) * L, s * 0.15 * R, -1.2 * R]])], r3(0.03 * R + 0.03), **METAL),
                 {"family": "ring", "at": [x[0], 0, 0], "r": r3(R * 1.01), "tube": [r3(0.03 * R + 0.05), 0.05], "material": "paint-aluminium", "array": [{"n": 2, "step": [r3(x[1] - x[0]), 0, 0]}]}]
    return form(L, R, [hull(dome(L, R), curved=True, **cover), *lines, *bodies], [ribs(d, L - d, n, R * 0.012 + 0.01, R * 0.03 + 0.05), *marks], OURS)


def drum(L, R, cover, bodies=(), marks=(), chamfer=None, ends=("paint-aluminium", "paint-aluminium")):
    c = chamfer if chamfer is not None else min(0.18 * R, 0.15 * L)
    return form(L, R, [hull([(0, r3(R - c)), (r3(c), R, {"hard": True}), (r3(L - c), R, {"hard": True}), (L, r3(R - c))], ends=list(ends), **cover), *bodies], list(marks) or None, OURS)


def cabin(L, R, cover, rows=2, marks=(), bodies=(), size=0.42, per=10, stripe=None):
    """Decks to live on: a drum with coned ends, rows of round windows, hoops where the decks are, handrails outside."""
    c = min(0.32 * R, 0.16 * L)
    a, b = c * 1.2, L - c * 1.2
    at = [a + (b - a) * (i + 0.5) / rows for i in range(rows)]
    return form(L, R, [hull([(0, r3(R - 1.3 * c)), (r3(c), R, {"hard": True}), (r3(L - c), R, {"hard": True}), (L, r3(R - 1.3 * c))], ends=["paint-aluminium", "paint-aluminium"], **cover), rails(a, b, R, 6), *bodies],
                [ribs(a, b, rows + 1, 0.05, 0.16), *[round_panes(x, size, per, 90 + 180 / per) for x in at], *([paint(L - c - 0.9, L - c - 0.45, stripe)] if stripe else []), *marks], OURS)


def bridge(L, R, cover, marks=(), stripe=None):
    """A ship's bridge: a rounded nose with a band of big windows looking ahead."""
    st = [(0, R * 0.96), (L * 0.06, R), (L * 0.52, R), (L * 0.74, R * 0.86), (L * 0.9, R * 0.62), (L * 0.98, R * 0.38), (L, R * 0.3)]
    return form(L, R, [hull([(r3(x), r3(r)) for x, r in st], curved=True, ends=["paint-aluminium", "dark-opening"], **cover), rails(L * 0.1, L * 0.45, R, 4)],
                [ribs(L * 0.08, L * 0.5, 2, 0.04, 0.12), pane(L * 0.72, 63, R * 0.36, R * 0.34, n=7, step_deg=-21), round_panes(L * 0.3, 0.4, 6), *([paint(L * 0.55, L * 0.6, stripe)] if stripe else []), *marks], OURS)


def life(L, R, cover):
    """Air and water plant: a drum hung about with boxes, bottles and pipes."""
    return form(L, R, [hull([(0, R * 0.94), (L, R * 0.94)], ends=["paint-aluminium", "paint-aluminium"], **cover), boxes(L * 0.12, L * 0.52, R * 0.36, R * 0.16, R * 0.92, 8, material="shield-plates"),
                       boxes(L * 0.58, L * 0.9, R * 0.3, R * 0.14, R * 0.92, 10, 18, material="felt-white"),
                       hull(bottle(L * 0.36, R * 0.09), at=[r3(L * 0.14), 0, r3(R * 1.0)], curved=True, material="film-gold", array=[around(8, through=[0, 0, 0])], roll_deg=0)], [ribs(0.1, L - 0.1, 3, 0.06, 0.12)], OURS)


def port(L, R):
    return form(L, R, [hull([(0, R * 0.95), (L * 0.55, R * 0.95), (L * 0.75, R * 0.8), (L, R * 0.78)], ends=[None, "dark-opening"], **PLATES), ring(L * 0.97, R * 0.76, (0.07, 0.06)),
                       hull([(0, [0.09, 0.03], {"square": 0.6}), (0.24, [0.05, 0.02], {"square": 0.6})], at=[L, 0, R * 0.62], material="paint-aluminium", array=[around(3)])], [ribs(L * 0.08, L * 0.5, 2, 0.03, 0.06)], OURS)


def lock(L, R):
    return form(L, R, [hull([(0, R * 0.8), (L * 0.08, R), (L * 0.86, R, {"hard": True}), (L * 0.92, R * 0.8, {"hard": True}), (L, R * 0.78)], ends=[None, "dark-opening"], **FELT), ring(L * 0.99, R * 0.72, (0.05, 0.05)), rails(L * 0.15, L * 0.8, R, 4)],
                [ribs(L * 0.1, L * 0.84, 3, 0.03, 0.07), round_panes(L * 0.5, min(0.3, R * 0.3), 3, 60)], OURS)


def tunnel(L, R, cover=PLATES):
    return drum(L, R, cover, [rails(0.4, L - 0.4, R, 4)], [ribs(0.3, L - 0.3, max(2, round(L / 3)), 0.05, 0.14), round_panes(L / 2, 0.35, 4, 45)], 0.1)


def thrust(L, R, cover, sides=6):
    """What the engines push on: a many-sided box of beams and plates, tapering in to the engines."""
    return form(L, R, [hull([(0, R * 0.78), (L * 0.3, R, {"hard": True}), (L, R)], sides=sides, ends=["engine-batting", None], **cover),
                       hull([(0, [R * 0.06, 0.09], {"square": 0.9}), (L * 0.66, [R * 0.06, 0.09], {"square": 0.9})], at=[r3(L * 0.32), 0, r3(R * math.cos(math.pi / sides))], roll_deg=0, array=[around(sides, about=[1, 0, 0])], material="paint-aluminium"),
                       rods([[[-0.2, 0, r3(R * 0.35)], [r3(L * 0.3), 0, r3(R * 0.97)], 0.08]], 0.08, material="truss-metal", array=[around(sides)])], [ribs(L * 0.34, L * 0.98, 3, 0.06, 0.12)], OURS)


def hold(L, R, cover, stripe=None, marks=()):
    """A cargo hold: a ribbed drum with its long doors drawn in."""
    return drum(L, R, cover, [hull([(0.5, [0.16, 0.1], {"square": 0.8}), (L - 0.5, [0.16, 0.1], {"square": 0.8})], at=[0, 0, R], array=[around(4)], material="paint-aluminium")],
                [ribs(0.4, L - 0.4, max(3, round(L / 2.2)), 0.07, 0.16), *([paint(L - 1.2, L - 0.7, stripe)] if stripe else []), *marks], 0.12 * R)


def shadow(L, R):
    """The slab that keeps the engines' rays off the crew: dense plates in a rim, stayed from behind."""
    return form(L, R, [hull([(0, R * 0.9), (L * 0.3, R, {"hard": True}), (L * 0.8, R, {"hard": True}), (L, R * 0.94)], material="paint-aluminium", colour="#8b8d90")], [ribs(L * 0.35, L * 0.75, 2, 0.04, 0.08), band(0, L * 0.98, L * 1.01, material="shield-plates")], OURS)


def nose_shield(R, L=0.5):
    """A ship's own blunt nose, for meeting air head on: a shallow cone of ablator tiles in a metal rim."""
    return form(L, R, [hull([(0, R * 0.93), (L * 0.2, R, {"hard": True}), (L * 0.5, R), (L * 0.9, R * 0.95), (L * 1.6, R * 0.66), (L * 2.1, R * 0.34), (L * 2.3, R * 0.05)], curved=True, material="ablator", colour="#54402f", ends=["paint-aluminium", None])],
                [band(0, 0, L * 0.45, material="paint-aluminium"), ribs(L * 0.9, L * 1.9, 3, 0.02, 0.06), {"kind": "rib", "on": 0, "from": r3(L * 0.6), "to": r3(L * 2.1), "high_m": 0.02, "wide_m": 0.06, "along": True, "n": 16}], OURS)


def shield(R, L=0.5, deep=0.16):
    return form(L, R, [hull([(-R * deep * 0.4, R * 0.1), (-R * deep * 0.3, R * 0.55), (L * 0.1, R * 0.93), (L * 0.4, R), (L * 0.8, R * 0.99), (L, R * 0.93)], curved=True, material="ablator", colour="#4a3527", ends=[None, "paint-aluminium"])], [band(0, L * 0.4, L * 1.01, material="paint-aluminium")], OURS)


# --- engines -----------------------------------------------------------------------------------------------------------

def nerva():
    """A nuclear rocket as NASA's was laid out: a bell wound of cooling tubes, the reactor in its drum, turbopump and pipes, a round shield."""
    b, _ = bell(3.9, 1.42, 0.34, "drive-metal", colour="#5a5552")
    return form(7.0, 1.5, [
        b, hull([(3.85, 0.4), (4.15, 0.62, {"hard": True}), (4.25, 0.8, {"hard": True}), (5.95, 0.8, {"hard": True}), (6.05, 0.6)], material="paint-aluminium", colour="#a7a9aa"),
        hull([(6.0, 1.15), (6.1, 1.2, {"hard": True}), (6.4, 1.2, {"hard": True}), (6.5, 0.9), (7.0, 0.75)], material="gunmetal"),
        # Twelve drums turn at the core's edge to run it up and down; two pumps' lines feed the bell.
        hull([(0, 0.09), (1.5, 0.09)], at=[4.35, 0, 0.86], material="paint-aluminium", array=[around(12)]),
        hull([(0, 0.22), (0.75, 0.22)], at=[4.5, 0, 1.12], material="engine-batting", array=[around(2, 180)]),
        rods([[[6.0, 0.28, 1.0], [4.6, 0.5, 1.15], 0.09], [[4.6, 0.5, 1.15], [3.5, 0.3, 0.62], 0.09], [[3.5, -0.3, 0.62], [6.1, -0.45, 1.0], 0.07]], 0.08, material="paint-aluminium", array=[around(2, 180)]),
    ], [{"kind": "rib", "on": 0, "from": 0.05, "to": 3.6, "high_m": 0.035, "wide_m": 0.09, "n": 9}, ribs(4.3, 5.9, 3, 0.03, 0.08, on=1), band(0, 0, 0.9, material="drive-metal", colour="#3d3836")], "ours, after the layout of NASA's NERVA: bell, reactor, pumps, shield")


def plasma():
    """Coils that hold the burning gas off the walls, in a cage, and a wide throat of rings behind."""
    coil = {"material": "copper"}
    return form(6.0, 1.7, [
        hull([(2.2, 0.8), (2.4, 0.95, {"hard": True}), (5.5, 0.95, {"hard": True}), (6.0, 0.7)], material="paint-aluminium", ends=["dark-opening", None]),
        {"family": "ring", "at": [2.7, 0, 0], "r": 1.18, "tube": [0.2, 0.2], **coil, "array": [{"n": 4, "step": [0.8, 0, 0]}]},
        {"family": "ring", "at": [1.75, 0, 0], "r": 1.28, "tube": [0.13, 0.16], **coil}, {"family": "ring", "at": [1.0, 0, 0], "r": 1.42, "tube": [0.12, 0.15], **coil}, {"family": "ring", "at": [0.2, 0, 0], "r": 1.54, "tube": [0.11, 0.15], **coil},
        rods([[[0.1, 0, 1.68], [2.2, 0, 1.45], 0.06], [[2.2, 0, 1.45], [5.6, 0, 1.45], 0.06], [[5.6, 0, 1.45], [5.9, 0, 0.8], 0.06]], 0.06, material="gunmetal", array=[around(8)]),
        hull([(0.3, 1.25), (1.2, 1.05), (2.3, 0.7)], ends=["open", "open"], material="drive-metal", colour="#37322f"),
        boxes(3.1, 5.0, 0.5, 0.4, 1.42, 4, 22, **SKIN),
    ], [ribs(2.5, 5.4, 6, 0.03, 0.07)], OURS)


def methane():
    b, _ = bell(2.35, 1.3, 0.24, "drive-metal", colour="#6b5d52")
    return form(3.4, 1.3, [b, hull([(2.3, 0.25), (2.4, 0.42, {"hard": True}), (2.95, 0.42, {"hard": True}), (3.4, 0.3)], material="drive-metal"),
                           hull([(0, 0.17), (0.7, 0.17)], at=[2.4, 0, 0.62], material="paint-aluminium", array=[around(2, 140)]),
                           rods([[[2.0, 0.1, 0.5], [3.3, 0.2, 0.55], 0.06], [[2.7, -0.3, 0.45], [3.35, -0.5, 0.2], 0.05]], 0.05, material="paint-aluminium", array=[around(3)])],
                [{"kind": "rib", "on": 0, "from": 0.05, "to": 1.9, "high_m": 0.025, "wide_m": 0.07, "n": 5}, band(0, 0, 0.8, material="drive-metal", colour="#4b4440")], OURS)


def ion():
    """Sixteen round grids in a square face, their power boxes behind."""
    sq = {"square": 0.95}
    return form(3.0, 2.0, [
        hull([(0.25, [1.7, 1.7], sq), (0.9, [1.7, 1.7], sq)], material="paint-aluminium", ends=["gunmetal", None]),
        hull([(0, 0.34), (0.3, 0.34)], at=[0, -1.2, -1.2], material="paint-smooth", colour="#c9c9c5", ends=["grille", None], array=[{"n": 4, "step": [0, 0.8, 0]}, {"n": 4, "step": [0, 0, 0.8]}]),
        hull([(0.9, [1.4, 1.4], sq), (2.3, [1.4, 1.4], sq), (3.0, [0.9, 0.9], sq)], material="radiator-white"),
        boxes(1.1, 2.1, 0.8, 0.35, 1.42, 4, **GOLD),
    ], [ribs(0.3, 0.85, 2, 0.03, 0.06)], OURS)


def small_bell(L, R, colour="#4e4a48"):
    """A lander's engine: a short bell, its valves above."""
    b, _ = bell(L * 0.72, R, R * 0.24, "drive-metal", colour=colour)
    return form(L, R, [b, hull([(L * 0.7, R * 0.26), (L * 0.76, R * 0.48, {"hard": True}), (L * 0.94, R * 0.48, {"hard": True}), (L, R * 0.3)], material="paint-aluminium"),
                       rods([[[L * 0.5, 0, R * 0.6], [L * 0.96, 0, R * 0.55], R * 0.06]], R * 0.06, material="paint-aluminium", array=[around(3)])],
                [{"kind": "rib", "on": 0, "from": r3(L * 0.02), "to": r3(L * 0.6), "high_m": r3(R * 0.025), "wide_m": r3(L * 0.03), "n": 4}], OURS)


# --- wings, legs, panels -----------------------------------------------------------------------------------------------

def wing(L, R, span, top=FELT, under=TILES, edge="#5e6062", fin=False):
    """A swept wing or fin: bright above, tiles beneath, dark along its leading edge."""
    t = R * 1.1
    # A wing is set low, where the hull rounds under: its root runs far enough in to end inside it.
    reach = [((-0.05 if fin else -0.16) * span, 0.0, L, t), (0.06 * span, 0.0, L * 0.86, t * 0.95), (0.24 * span, 0.0, L * 0.64, t * 0.8), (0.97 * span, L * 0.03, L * 0.24, t * 0.28), (span, L * 0.06, L * 0.2, t * 0.06)]
    st = [(r3(o), [r3((b - a) / 2), r3(h)], {"off": [r3(-(a + b) / 2), 0]}) for o, a, b, h in reach]
    marks = [band(0, -span, 2 * span, [84, 96], **under), band(0, -span, 2 * span, [263, 277], material="paint-smooth", colour=edge)] if fin else [band(0, -span, 2 * span, [90, 270], **under), band(0, -span, 2 * span, [263, 279], material="paint-smooth", colour=edge)]
    # Where its flaps are cut.
    marks += [ribs(0.12 * span, 0.92 * span, 3, 0.02, 0.05, clock=[60, 88])] if not fin else []
    return {**form(L, R, [hull(st, aim=[0, 1, 0], **top)], marks, OURS), "flat": True}


def leg(L, reach, hull_below, cover=GOLD, *, axis, at_top, at_low, top=0.97, r=None, foot=None):
    """A landing leg: a main strut out to a dished foot, braces back to the hull, two of them low on it. The hull's floor is
    `hull_below` of the leg's length down from the leg's top; the foot is the lowest thing it has (x = 0). `axis`: how far
    out from the craft's middle the leg stands; `at_top`, `at_low`: how wide the hull is drawn at the upper and the lower
    braces, which is less than its part's radius, so that each strut ends in the skin."""
    r = r or 0.035 * L
    f = foot or 0.17 * L
    knee = [r3(L * 0.45), 0, r3(reach * 0.6)]
    low = r3(L * (1 - 0.8 * hull_below))
    root = lambda y, wide: r3((wide * wide - y * y) ** 0.5 - axis - 0.08)
    a, b = r3(0.1 * reach), r3(0.2 * reach)
    return form(L, 0.12, [
        rods([[[r3(L * top), 0, root(0, at_top)], knee, r], [knee, [r3(0.05 * L), 0, r3(reach)], r3(r * 0.75)]], r, **cover),
        rods([[[low, s * a, root(a, at_low)], knee, r3(r * 0.6)] for s in (1, -1)] + [[[r3(L * (top - 0.02)), s * b, root(b, at_top)], knee, r3(r * 0.4)] for s in (1, -1)], r3(r * 0.5), material="truss-metal"),
        hull([(0, r3(f * 0.72)), (r3(0.012 * L), r3(f)), (r3(0.03 * L), r3(f)), (r3(0.05 * L), r3(f * 0.3)), (r3(0.075 * L), r3(r))], at=[0, 0, r3(reach)], material="paint-aluminium"),
    ], None, OURS)


def cells(L, R, span, back="#a9a79c", w=None):
    """A solar wing: leaves of cells with gaps between, on a mast."""
    n = max(2, min(40, round(span / (w or max(1.4, L * 0.5)))))
    s = span * 0.94 / n
    t = max(0.03, R * 0.25)
    return {**form(L, R, [
        {"family": "panel", "outline": [[r3(L * 0.03), 0], [r3(L * 0.47), 0], [r3(L * 0.47), r3(s * 0.94)], [r3(L * 0.03), r3(s * 0.94)]], "thick_m": t, "at": [0, r3(span * 0.06), 0], "material": "solar-cells", "back": {"material": "paint-smooth", "colour": back},
         "array": [{"n": n, "step": [0, r3(s), 0]}, {"n": 2, "step": [r3(L * 0.5), 0, 0]}]},
        rods([[[r3(L / 2), r3(-0.04 * span), 0], [r3(L / 2), r3(span), 0], r3(max(0.05, L * 0.018))], [[r3(L / 2), 0, 0], [r3(L * 0.1), r3(span * 0.06), 0]], [[r3(L / 2), 0, 0], [r3(L * 0.9), r3(span * 0.06), 0]]], r3(max(0.03, L * 0.008)), material="truss-metal", colour="#b5b3a8"),
    ], None, OURS), "flat": True}


def cooler(L, R, span, hot=False):
    """A radiator: white leaves with pipes across them (dark ones for an engine's hotter heat)."""
    n = max(2, min(24, round(span / max(1.6, L * 0.45))))
    s = span * 0.95 / n
    face = {"material": "carbon-composite", "colour": "#3b3d42"} if hot else {"material": "radiator-white"}
    t = max(0.03, R * 0.3)
    return {**form(L, R, [
        {"family": "panel", "outline": [[0, 0], [L, 0], [L, r3(s * 0.95)], [0, r3(s * 0.95)]], "thick_m": t, "at": [0, r3(span * 0.05), 0], **face, "back": face, "array": [{"n": n, "step": [0, r3(s), 0]}]},
        rods([[[r3(L * a), 0, t], [r3(L * a), r3(span), t]] for a in (0.08, 0.5, 0.92)] + [[[r3(L * a), 0, -t], [r3(L * a), r3(span), -t]] for a in (0.08, 0.5, 0.92)], r3(max(0.03, L * 0.012)), material="truss-metal", colour="#8d8f92" if hot else "#c4c4be"),
    ], None, OURS), "flat": True}


def sail(S):
    """A square of silvered film held out by four booms."""
    c = S / 2
    return {**form(S, 0.02, [
        *[{"family": "panel", "outline": [[1.2, 0], [r3(c * 0.97), r3(c * 0.95)], [r3(c * 0.97), r3(-c * 0.95)]], "thick_m": 0.02, "at": [c, c, 0], "aim": a, "material": "film-creased", "colour": "#cfd3d6", "back": {"material": "film-creased", "colour": "#9da2a6"}} for a in ([1, 0, 0], [0, 1, 0], [-1, 0, 0], [0, -1, 0])],
        rods([[[c, c, 0], [r3(c + s * c * 0.98), r3(c + t * c * 0.98), 0]] for s in (-1, 1) for t in (-1, 1)] + [[[c, 0, 0], [c, c, 0]]], 0.16, material="carbon-composite"),
        # The film's seams, and the tapes that take its pull.
        rods([[[c + k * c * a, c - k * c, 0], [c + k * c * a, c + k * c, 0]] for a in (-1, 1) for k in (0.2, 0.4, 0.6, 0.8)] + [[[c - k * c, c + k * c * a, 0], [c + k * c, c + k * c * a, 0]] for a in (-1, 1) for k in (0.2, 0.4, 0.6, 0.8)], 0.06, material="paint-aluminium", colour="#8e9296"),
        rods([[[c + x * c * 0.05, c + y * c * 0.05, 0], [c + x * c * 0.97, c + y * c * 0.97, 0]] for x, y in ((1, 0.5), (1, 0), (1, -0.5), (-1, 0.5), (-1, 0), (-1, -0.5), (0.5, 1), (0, 1), (-0.5, 1), (0.5, -1), (0, -1), (-0.5, -1))], 0.035, material="paint-aluminium", colour="#b9bcbf"),
        hull([(-0.6, 1.0), (0.6, 1.0)], at=[c, c, 0], aim=[0, 0, 1], material="film-gold"),
    ], None, OURS), "flat": True}


# --- wheels ------------------------------------------------------------------------------------------------------------

def hub(L, R, cover, stripe=None):
    """A wheel's hub: a drum with a socket for each spoke."""
    return form(L, R, [hull([(0, R * 0.62), (L * 0.1, R * 0.86, {"hard": True}), (L * 0.2, R * 0.97, {"hard": True}), (L * 0.8, R * 0.97, {"hard": True}), (L * 0.9, R * 0.86, {"hard": True}), (L, R * 0.62)], ends=["paint-aluminium", "paint-aluminium"], **cover),
                       hull([(-0.5, min(L * 0.24, R * 0.24)), (0.15, min(L * 0.21, R * 0.21))], at=[L / 2, 0, R], aim=[0, 0, 1], material="paint-aluminium", ends=[None, "dark-opening"], array=[around(12, through=[L / 2, 0, 0])]), ring(L * 0.2, R * 0.97, (0.12, 0.1)), ring(L * 0.8, R * 0.97, (0.12, 0.1))],
                [*([paint(L * 0.22, L * 0.27, stripe)] if stripe else []), round_panes(L * 0.13, 0.45, 12, 15)], OURS)


def rim(L, R, cover, stripe=None, rows=2):
    """One straight length of a wheel's rim: decks inside, so its windows run in rows along its two faces."""
    n = max(3, round(L / 2.6))
    s = (L * 0.86) / n
    x0 = L * 0.07 + s / 2
    sq = {"square": 0.35}
    return form(L, R, [hull([(0, [R * 0.93, R * 0.93], sq), (L * 0.02, [R * 0.97, R * 0.97], {**sq, "hard": True}), (L * 0.98, [R * 0.97, R * 0.97], {**sq, "hard": True}), (L, [R * 0.93, R * 0.93], sq)], ends=["paint-aluminium", "paint-aluminium"], **cover),
                       hull([(0.3, [R * 0.5, 0.12], {"square": 0.8}), (L - 0.3, [R * 0.5, 0.12], {"square": 0.8})], at=[0, 0, R * 0.98], mirror="z", material="radiator-white")],
                [ribs(L * 0.05, L * 0.95, max(3, round(L / 7)), 0.08, 0.3), *[pane(x0, c, 1.1, 0.8, n=n, step_m=r3(s)) for c in ((78, 258) if rows == 1 else (75, 105, 255, 285))], *([paint(L * 0.46, L * 0.54, stripe)] if stripe else [])], OURS)


def spoke(L, R):
    return form(L, R, [hull([(0, R * 1.3), (R * 1.2, R * 0.75, {"hard": True}), (L - R * 1.2, R * 0.75, {"hard": True}), (L, R * 1.3)], **PLATES),
                       rods([[[R * 1.1, 0, R * 1.05], [L - R * 1.1, 0, R * 1.05]]], 0.09, material="truss-metal", array=[around(4)])], [ribs(R * 1.3, L - R * 1.3, max(3, round(L / 5)), R * 0.24, 0.18)], OURS)


# --- winged ships' bodies ----------------------------------------------------------------------------------------------

BELLY = [112, 248]


def slab(L, R, a=1.0, b=1.0, cover=FELT, marks=(), bodies=(), ends=(None, None), belly=True, low=0.8):
    """A length of a winged ship's body: round-shouldered above, flat beneath, tiles under it."""
    sq = {"square": [0.3, low]}
    return form(L, R, [hull([(0, [R * a, R * a], sq), (L, [R * b, R * b], sq)], ends=list(ends), **cover), *bodies], [*([band(0, -1, L + 1, BELLY, **TILES)] if belly else []), *marks], OURS)


def flight_deck(L, R, cover=FELT, flagged=True, tip=0.62):
    """The cabin in the nose: the body draws in, the windscreen looks over it."""
    sq = {"square": [0.3, 0.75]}
    st = [(0, [R * 1.03, R * 1.04], {**sq, "off": [0, 0]}), (L * 0.3, [R * 1.0, R * 1.02], {**sq, "off": [0, -0.01 * R]}), (L * 0.55, [R * 0.92, R * 0.9], {**sq, "off": [0, -0.1 * R]}), (L * 0.8, [R * 0.78, R * 0.7], {**sq, "off": [0, -0.24 * R]}), (L, [R * tip, R * 0.5], {**sq, "off": [0, -0.36 * R]})]
    return form(L, R, [hull([(r3(x), [r3(v) for v in r], {**k, "off": [0, r3(k["off"][1])]}) for x, r, k in st], curved=True, **cover)], [
        band(0, -1, L * 0.5, BELLY, **TILES), band(0, L * 0.5, L + 1, [92, 268], **TILES),
        {"kind": "patches", "on": 0, "at": [r3(L * 0.6), 0], "run_deg": 270, "material": "ceramic-tiles", "list": [{"box": [r3(-R * 0.72), r3(-R * 0.22), r3(R * 1.44), r3(R * 0.44)], "colour": "#17181b"}]},
        pane(L * 0.6, 50, R * 0.25, R * 0.27, n=6, step_deg=-20), pane(L * 0.2, 90, 0.75, 1.5, n=2, step_deg=180), *([flag(0, r3(L * 0.2), 66, 0.5, run=180), flag(0, r3(L * 0.2), 294, 0.5, run=0)] if flagged else []),
    ], OURS)


def nose_cone(R, L, reach):
    """The last of the nose, carried on from the cabin's own section."""
    sq = {"square": [0.3, 0.6]}
    st = [(0, 1.0, 0.81, 0), (0.35, 0.8, 0.66, 0.05), (0.7, 0.5, 0.42, 0.12), (0.92, 0.22, 0.19, 0.17), (1.0, 0.03, 0.03, 0.19)]
    return form(L, R, [hull([(r3(x * reach), [r3(R * a), r3(R * b)], {**sq, "off": [0, r3(-R * (0.58 + o))]}) for x, a, b, o in st], curved=True, **FELT)], [band(0, -1, reach * 0.55, [92, 268], **TILES), band(0, reach * 0.55, reach + 1, material="paint-smooth", colour="#5e6062")], OURS)


def tail(L, R, n, ring_m, cover=TILES):
    """The stern: the body draws in a little round its engines' mounts, a shade over each and a flap beneath."""
    sq = {"square": [0.3, 0.8]}
    return form(L, R, [hull([(0, [R * 0.93, R * 0.9], sq), (L * 0.5, [R * 1.0, R * 1.0], sq), (L, [R, R], sq)], ends=["ablator", None], **cover),
                       hull([(-1.2, [R * 0.85, 0.08], {"square": 0.9}), (0.2, [R * 0.92, 0.25], {"square": 0.9})], at=[0, 0, r3(-R * 0.86)], **TILES)], [ribs(L * 0.2, L * 0.8, 2, 0.03, 0.1)], OURS)


# --- landers and smaller craft -----------------------------------------------------------------------------------------

def lsam_tank(L, R):
    """The moon lander's lower half: an eight-sided frame wrapped in gold, a round tank in each corner bay."""
    ball = dome(2.3, 1.12, 1.1, (6, 32, 62, 90))
    return form(L, R, [hull([(0, R * 0.62), (0.3, R * 0.8, {"hard": True}), (L - 0.35, R * 0.8, {"hard": True}), (L, R * 0.74)], sides=8, ends=["engine-batting", None], **GOLD),
                       hull(ball, at=[0.5, 0, R * 0.74], curved=True, material="film-amber", array=[around(4)]),
                       rods([[[0.35, 0.85, R * 0.67], [L - 0.4, 0.85, R * 0.67]], [[0.35, 0.85, R * 0.67], [L - 0.4, 1.58, 1.58]], [[0.35, 1.58, 1.58], [L - 0.4, 0.85, R * 0.67]]], 0.05, material="truss-metal", array=[around(4)]),
                       ], [ribs(0.35, L - 0.4, 3, 0.03, 0.06)], OURS)


def lsam_deck(L, R):
    return form(L, R, [hull([(0, R * 0.78), (L * 0.4, R * 0.8, {"hard": True}), (L, R * 0.8)], sides=8, material="paint-aluminium"),
                       rods([[[L, 0.9, R * 0.75], [L + 0.95, 0.9, R * 0.75]], [[L + 0.95, 0.9, R * 0.75], [L + 0.95, -0.9, R * 0.75]], [[L, -0.9, R * 0.75], [L + 0.95, -0.9, R * 0.75]]], 0.025, material="truss-metal", colour="#a08c4a", array=[around(8)])], None, OURS)


def lsam_cabin(L, R):
    """A faceted cabin of thin plates: a big slanted window on each of the two sides that face forward, a hatch, thruster
    clusters and boxes on its skin."""
    # The clusters stand clear of the windows, 54 degrees round, each with a pair of thrusters firing round the cabin.
    s, c = math.sin(math.radians(54)), math.cos(math.radians(54))
    out, side = R * 0.93, 0.28
    jet = hull([(0, 0.05), (0.06, 0.05), (0.26, 0.12)], at=[1.78, r3(out * s + side * c), r3(out * c - side * s)], aim=[0, r3(c), r3(-s)], ends=[None, "dark-opening"], material="drive-metal", array=[around(4), {"n": 2, "step": [0.42, 0, 0]}])
    return form(L, R, [hull([(0, R * 0.96), (L * 0.52, R, {"hard": True}), (L * 0.8, R * 0.7, {"hard": True}), (L, R * 0.42)], sides=10, material="panel-nickel", colour="#c3c4c0"),
                       boxes(0.3, 1.3, 1.0, 0.45, R * 0.94, 3, 18, material="felt-white"), jet,
                       hull([(1.7, [0.3, 0.2], {"square": 0.8}), (2.3, [0.3, 0.2], {"square": 0.8})], at=[0, r3(R * 0.95 * s), r3(R * 0.95 * c)], roll_deg=54, array=[around(4)], **GOLD),
                       rods([[[0.1, y, R + 0.16], [L * 0.5, y, R + 0.16]] for y in (0.3, -0.3)] + [[[r3(0.2 + 0.3 * i), 0.3, R + 0.16], [r3(0.2 + 0.3 * i), -0.3, R + 0.16]] for i in range(6)] + [[[x, y, R + 0.16], [x, y, R - 0.2]] for x in (0.2, 1.7) for y in (0.3, -0.3)], 0.025, material="truss-metal", colour="#a08c4a", roll_deg=180)],
                [pane(L * 0.66, 18, 0.75, 0.6, n=2, step_deg=-36), pane(L * 0.66, 198, 0.6, 0.5), paint(L * 0.44, L * 0.51, BLACK), flag(0, L * 0.26, 54, 0.36), letters(L * 0.4, 202, "UNITED", 0.17), letters(L * 0.33, 202, "STATES", 0.17), ribs(0.05, L * 0.5, 2, 0.02, 0.05)], OURS)


def lsam_lock(L, R):
    """The airlock on the deck: its own tunnel into the cabin's side, and struts down to the deck's edge."""
    f = lock(L, R)
    f["bodies"] += [hull([(0, 0.5), (1.15, 0.5)], at=[1.55, 0, -0.7], aim=[0, 0, -1], **PLATES), rods([[[0.35, s * 0.5, -0.55], [0.75, s * 0.4, -1.7]] for s in (1, -1)], 0.05, material="truss-metal")]
    return f


def pallet(L, R):
    """A cargo pallet: strapped crates standing in a frame, on arms from the lander's side."""
    sq = {"square": 0.96}
    return form(L, R, [hull([(0.02, [0.85, 0.42], sq), (1.75, [0.85, 0.42], sq)], at=[0, 0, -0.16], **FELT), hull([(1.95, [0.85, 0.42], sq), (3.1, [0.85, 0.42], sq)], at=[0, 0, -0.16], **GOLD), hull([(3.25, [0.8, 0.36], sq), (L - 0.02, [0.8, 0.36], sq)], at=[0, 0, -0.22], material="shield-plates"),
                       rods([[[0, 1, -0.6], [L, 1, -0.6]], [[0, 1, 0.7], [L, 1, 0.7]], [[0, 1, -0.6], [0, 1, 0.7]], [[L, 1, -0.6], [L, 1, 0.7]], [[0, 1, -0.6], [2, 1, 0.7]], [[2, 1, 0.7], [L, 1, -0.6]], [[1.1, 1, -0.6], [1.1, 0.9, -2.1]], [[3.5, 1, -0.6], [3.5, 0.9, -2.1]]], 0.05, mirror="y", material="truss-metal"),
                       rods([[[x, -1, z], [x, 1, z]] for x in (0, 2, L) for z in (-0.6, 0.7)], 0.05, material="truss-metal")], [ribs(0.5, 1.5, 2, 0.03, 0.08)], OURS)


def mars_lander_tank(L, R, cover, stripe=None):
    """A Mars lander's lower half: a squat tank in a plated skirt, engine bays cut in it, bottles between."""
    return form(L, R, [hull([(0, R * 0.8), (L * 0.1, R * 0.98, {"hard": True}), (L * 0.55, R, {"hard": True}), (L * 0.72, R * 0.9, {"hard": True}), (L * 0.94, R * 0.82), (L, R * 0.74)], ends=["ablator", None], **cover),
                       hull(bottle(L * 0.42, R * 0.13), at=[L * 0.5, 0, R * 0.92], curved=True, material="film-creased", array=[around(8)]),
                       hull([(-0.1, [R * 0.2, 0.3], {"square": 0.7}), (L * 0.42, [R * 0.17, 0.16], {"square": 0.7})], at=[0, 0, R * 0.98], ends=["dark-opening", None], array=[around(4, 90)], roll_deg=0, material="paint-aluminium")],
                [ribs(L * 0.12, L * 0.54, 3, 0.04, 0.1), stringers(L * 0.12, L * 0.54, 24), *([paint(L * 0.46, L * 0.54, stripe)] if stripe else [])], OURS)


def mars_cabin(L, R, cover, stripe=None, name=None, big=True):
    """A lander's cabin: plated drum, wide windows that look down past the legs, a hatch with a ladder."""
    return form(L, R, [hull([(0, R * 0.9), (L * 0.08, R, {"hard": True}), (L * 0.8, R, {"hard": True}), (L, R * 0.93)], **cover), rails(L * 0.15, L * 0.75, R, 6),
                       rods([[[-1.5, 0.35, R + 0.2], [L * 0.45, 0.35, R + 0.2]], [[-1.5, -0.35, R + 0.2], [L * 0.45, -0.35, R + 0.2]]] + [[[r3(-1.4 + 0.35 * i), 0.35, R + 0.2], [r3(-1.4 + 0.35 * i), -0.35, R + 0.2]] for i in range(9)], 0.035, material="truss-metal", colour="#a08c4a"),
                       boxes(L * 0.12, L * 0.42, R * 0.4, 0.4, R, 4, 45, material="shield-plates")],
                [pane(L * 0.6, 30 if big else 90, 1.1 if big else 0.5, 0.85 if big else 0.5, n=5 if big else 8, step_deg=-15 if big else 45), pane(L * 0.3, 0, 0.9, 1.5, material="paint-aluminium", colour="#6d6f70"), ribs(L * 0.1, L * 0.78, 3, 0.03, 0.09), *([paint(L * 0.84, L * 0.95, stripe)] if stripe else []), *([letters(L * 0.3, 90, name, 0.5), letters(L * 0.3, 270, name, 0.5)] if name else [])], OURS)


def brow(L, R, tip, cover, stripe=None):
    return form(L, R, [hull([(0, R * 0.93), (L * 0.1, R * 0.95), (L * 0.6, R * (0.4 * 0.95 + 0.6 * tip) + R * 0.12), (L, R * tip)], curved=True, **cover), boxes(L * 0.1, L * 0.4, R * 0.3, 0.3, R * 0.8, 4, 45, **GOLD)], [*([paint(0, L * 0.18, stripe)] if stripe else []), pane(L * 0.45, 0, 0.55, 0.45, n=4, step_deg=90)], OURS)


def plane_cabin(L, R):
    sq = {"square": [0.2, 0.45]}
    return form(L, R, [hull([(0, [R, R], sq), (L, [R, R], sq)], **SKIN)], [band(0, -1, L + 1, [118, 242], **TILES), pane(0.9, 78, 0.34, 0.48, n=9, step_m=0.78), pane(0.9, 282, 0.34, 0.48, n=9, step_m=0.78), {"kind": "band", "on": 0, "from": -0.01, "to": r3(L + 0.01), "clock": [92, 100], "material": "paint-smooth", "colour": "#33506e"}, {"kind": "band", "on": 0, "from": -0.01, "to": r3(L + 0.01), "clock": [260, 268], "material": "paint-smooth", "colour": "#33506e"}, letters(L * 0.55, 306, "POLARIS", 0.55, 0, "#33506e"), letters(L * 0.55, 54, "POLARIS", 0.55, 180, "#33506e")], OURS)


def plane_nose(L, R):
    sq = {"square": [0.2, 0.45]}
    st = [(0, R, R, 0), (L * 0.35, R * 0.93, R * 0.9, -0.06), (L * 0.7, R * 0.68, R * 0.6, -0.2), (L * 0.92, R * 0.34, R * 0.3, -0.34), (L * 1.02, R * 0.03, R * 0.03, -0.42)]
    return form(L, R, [hull([(r3(x), [r3(a), r3(b)], {**sq, "off": [0, r3(R * o)]}) for x, a, b, o in st], curved=True, **SKIN)], [band(0, -1, L * 0.9, [100, 260], **TILES), pane(L * 0.42, 40, 0.62, 0.55, n=5, step_deg=-20), band(0, L * 0.9, L * 1.1, material="paint-smooth", colour="#5e6062"), paint(-0.01, L * 0.05, "#33506e")], OURS)


def plane_body(L, R, belly=True, ends=(None, None), marks=()):
    sq = {"square": [0.2, 0.45]}
    return form(L, R, [hull([(0, [R, R], sq), (L, [R, R], sq)], ends=list(ends), **SKIN)], [*([band(0, -1, L + 1, [118, 242], **TILES)] if belly else []), ribs(L * 0.2, L * 0.8, 2, 0.015, 0.06), *marks], OURS)


def plane_tail(L, R):
    sq = {"square": [0.2, 0.45]}
    return form(L, R, [hull([(0, [R * 0.86, R * 0.84], sq), (L, [R, R], sq)], ends=["ablator", None], material="paint-smooth", colour="#33506e")], [band(0, -1, L + 1, [118, 242], **TILES), ribs(L * 0.3, L * 0.7, 2, 0.02, 0.06)], OURS)


def squad(L, R, a=1.0, b=1.0, marks=(), nose=False, ends=(None, None)):
    """The peacekeepers' landing shuttle: a flat-sided armoured body."""
    pts = [(0, a), (L * 0.5, (a + b) / 2 + (0.12 if nose else 0)), (L, b)]
    return form(L, R, [hull([(r3(x), [r3(R * k * 1.0), r3(R * k * 0.92)], {"off": [0, r3(-R * (1 - k) * 0.35)]}) for x, k in pts], outline=[[-0.45, 1], [0.45, 1], [1, 0.35], [1, -0.45], [0.62, -1], [-0.62, -1], [-1, -0.45], [-1, 0.35]], ends=list(ends), **NAVY)], [band(0, -1, L + 1, [128, 232], **TILES), *marks], OURS)


def ball_probe(L, R):
    """Venera's descent ball: a heat-shielded sphere with its hatch, straps and parachute lid."""
    return form(L, R, [hull(dome(L, R, L / 2 - 0.001), curved=True, material="ablator", colour="#77695c"), {"family": "ring", "at": [L / 2, 0, 0], "r": R * 1.02, "tube": [0.09, 0.03], "material": "truss-metal"},
                       {"family": "ring", "at": [L / 2, 0, 0], "aim": [0, 1, 0], "r": R * 1.02, "tube": [0.06, 0.03], "material": "truss-metal"}, hull([(0, R * 0.5), (0.12, R * 0.46)], at=[L - 0.12, 0, 0], material="paint-smooth", colour="#b9bab4")], None, OURS)


def probe_lander(L, R):
    return form(L, R, [hull([(0, R * 0.15), (L * 0.06, R * 0.6), (L * 0.16, R * 0.97), (L * 0.24, R, {"hard": True}), (L * 0.6, R * 0.6), (L * 0.9, R * 0.35), (L, R * 0.3)], material="felt-white", colour="#c9c7bd", ends=[None, "paint-aluminium"]), ring(L * 0.24, R * 1.0, (0.04, 0.03))], [band(0, -1, L * 0.24, material="ablator")], OURS)


def octagon_bus(L, R, cover=GOLD):
    return form(L, R, [hull([(0, R * 0.92), (0.06 * L, R, {"hard": True}), (0.94 * L, R, {"hard": True}), (L, R * 0.92)], sides=8, **cover), hull([(L * 0.2, [R * 0.3, 0.05], {"square": 0.95}), (L * 0.8, [R * 0.3, 0.05], {"square": 0.95})], at=[0, 0, R * 0.92], roll_deg=0, array=[around(8)], material="radiator-white"),
                       rods([[[0, 0, R * 0.9], [-0.35, 0, R * 0.55]], [[L, 0.25 * R, R * 0.7], [L + 0.3, 0.25 * R, R * 0.7]]], 0.02, material="truss-metal", array=[around(4)])], None, OURS)


def scope_drum(L, R):
    return form(L, R, [hull([(0, R * 0.95), (0.15, R, {"hard": True}), (L - 0.2, R, {"hard": True}), (L, R * 0.83)], ends=["paint-aluminium", None], **SILVER), boxes(0.5, L - 0.6, R * 0.6, 0.12, R, 6, 30, material="film-creased"), rails(0.3, L - 0.3, R, 6)], [ribs(0.2, L - 0.25, 4, 0.04, 0.09), stringers(0.2, L - 0.3, 12)], OURS)


def scope_tube(L, R):
    return form(L, R, [hull([(0, R), (L, R)], ends=[None, "open"], **SILVER), hull([(L * 0.35, R * 0.93), (L + 0.001, R * 0.93)], ends=["dark-opening", "open"], material="panel-black"), hull([(L * 0.5, 0.35), (L * 0.75, 0.35)], material="panel-black"),
                       rods([[[r3(L * 0.7), 0, 0.3], [r3(L * 0.7), 0, r3(R * 0.94)]]], 0.05, material="panel-black", array=[around(4)]), rails(0.4, L - 0.5, R, 4)], [ribs(0.1, L - 0.05, 6, 0.03, 0.08), *named(L * 0.72, "PAINE", 0.8, up=40)], OURS)


# --- which part of which craft wears what ------------------------------------------------------------------------------

def scale_leg(k, hull_below, cover, **where):
    return lambda L, R, s: leg(L, k * L, hull_below, cover, **where)


SHUTTLES = {
    "tail": lambda L, R, s: tail(L, R, 2, 0), "nose": lambda L, R, s: nose_cone(R / 0.62 * 0.96 * 1.0, L, R * 1.35), "cabin": lambda L, R, s: flight_deck(L, R / 0.96 * 0.97),
    "tank": lambda L, R, s: slab(L, R, marks=[ribs(1, L - 1, 4, 0.02, 0.08), *named(L * 0.62, "UNITED STATES", R * 0.24, up=22)]),
    "hold": lambda L, R, s: slab(L, R, marks=[ribs(0.4, L - 0.4, 5, 0.025, 0.08, clock=[-62, 62]), {"kind": "rib", "on": 0, "from": 0.3, "to": r3(L - 0.3), "high_m": 0.03, "wide_m": 0.1, "along": True, "n": 3, "clock": [-62, 62]}]),
    "wing": lambda L, R, s: wing(L, R, s), "fin": lambda L, R, s: wing(L, R, s, fin=True),
}
SOJOURNER = {
    "thrust": lambda L, R, s: thrust(L, R, PLATES), "leg": scale_leg(0.62, 0.65, {"material": "paint-aluminium"}, axis=3.72, at_top=3.4, at_low=3.05), "life": lambda L, R, s: life(L, R, FELT), "shadow": lambda L, R, s: shadow(L, R), "shield": lambda L, R, s: nose_shield(R, L),
    "tank": lambda L, R, s: tank(L, R, FOAM, marks=[*named(L * 0.5, "UNITED STATES", 1.1, up=20), paint(L * 0.13, L * 0.15, BLACK), paint(L * 0.85, L * 0.87, BLACK)]),
    "side": lambda L, R, s: tank(L, R, FOAM, marks=[paint(L * 0.12, L * 0.15, BLACK)], held=True), "drop": lambda L, R, s: tank(L, R, GOLD, marks=[paint(L * 0.12, L * 0.15, "#dcdbd5")], held=True),
    "decks": lambda L, R, s: cabin(L, R, PLATES, 3, [flag(0, L * 0.5, 38, 0.9), flag(0, L * 0.5, 322, 0.9)]), "bridge": lambda L, R, s: bridge(L, R, FELT, stripe=BLACK), "lock": lambda L, R, s: lock(L, R),
}
RANGER = {
    "block": lambda L, R, s: thrust(L, R, GREY), "tank": lambda L, R, s: tank(L, R, {"material": "film-amber"} if L > 8 else {"material": "film-gold"}, marks=[band(0, L * 0.45, L * 0.52, material="hazard-stripes")] if L > 8 else []),
    "plant": lambda L, R, s: life(L, R, GREY), "decks": lambda L, R, s: cabin(L, R, PLATES, 3, named(L * 0.5, "RANGER", 1.0, up=0), stripe=ORANGE, per=8), "bridge": lambda L, R, s: bridge(L, R, SKIN, stripe=ORANGE),
    "yoke": lambda L, R, s: form(L, R, [hull([(0, R * 0.62), (L * 0.35, R, {"hard": True}), (L * 0.8, R, {"hard": True}), (L, R * 0.9)], sides=8, material="paint-aluminium", colour="#777b7f", ends=[None, "shield-plates"]), hull([(-0.2, 1.0), (0.9, 0.85)], at=[L * 0.75, R * 0.61, R * 0.61], material="gunmetal", array=[around(4)]), boxes(0.9, L * 0.75, 1.6, 0.6, R * 0.93, 8, 22.5, **GOLD)], [band(0, L * 0.55, L * 0.72, material="hazard-stripes"), ribs(L * 0.38, L * 0.78, 2, 0.06, 0.12)], OURS),
}
WHEEL = {"wheel": lambda L, R, s: rim(L, R, SKIN, None), "wheel-2": lambda L, R, s: rim(L, R, SKIN, ORANGE), "hub": lambda L, R, s: hub(L, R, SKIN), "hub-2": lambda L, R, s: hub(L, R, SKIN, ORANGE)}

LOOKS = {
    "lsam": {"tank": lambda L, R, s: lsam_tank(L, R), "deck": lambda L, R, s: lsam_deck(L, R), "cabin": lambda L, R, s: lsam_cabin(L, R), "leg": scale_leg(0.66, 0.565, GOLD, axis=3.02, at_top=2.15, at_low=2.15), "lock": lambda L, R, s: lsam_lock(L, R), "pallet": lambda L, R, s: pallet(L, R)},
    "pathfinder-shuttle": SHUTTLES, "third-generation-shuttle": SHUTTLES,
    "polaris-spaceplane": {"tail": lambda L, R, s: plane_tail(L, R), "tank": lambda L, R, s: plane_body(L, R), "cabin": lambda L, R, s: plane_cabin(L, R), "bridge": lambda L, R, s: plane_nose(L, R),
                           "wing": lambda L, R, s: wing(L, R, s, SKIN, edge="#33506e"), "fin": lambda L, R, s: wing(L, R, s, {"material": "paint-smooth", "colour": "#33506e"}, edge="#d6d5cd", fin=True)},
    "venera-7": {"rooms": lambda L, R, s: cabin(L, R, QUILT, 2, named(L * 0.5, "CCCP", 0.6, RED, 0), size=0.34, per=6), "stores": lambda L, R, s: cabin(L, R, QUILT, 1, size=0.3, per=4), "ball": lambda L, R, s: ball_probe(L, R)},
    "moonlab": {"lab": lambda L, R, s: cabin(L, R, FELT, 3, [flag(0, L * 0.33, 0, 0.6), *named(L * 0.5, "MOONLAB", 0.7, up=0)], per=8), "quarters": lambda L, R, s: cabin(L, R, FELT, 2), "node": lambda L, R, s: tunnel(L, R),
                "mount": lambda L, R, s: drum(L, R, GOLD, [boxes(0.6, L - 0.9, 0.7, 0.3, R, 4, material="shield-plates"), hull([(0, 0.28), (0.5, 0.28)], at=[L, 0.5, 0], ends=[None, "dark-opening"], material="panel-black", array=[around(3)])], [ribs(0.3, L - 0.3, 3)])},
    "paine-telescope": {"drum": lambda L, R, s: scope_drum(L, R), "tube": lambda L, R, s: scope_tube(L, R), "door": lambda L, R, s: {**form(L, R, [{"family": "panel", "outline": [[L / 2 + 1.85 * math.cos(math.pi * i / 10), 1.95 + 1.85 * math.sin(math.pi * i / 10)] for i in range(20)], "thick_m": 0.08, "material": "film-creased", "colour": "#d3d5d6", "back": {"material": "panel-black"}}, rods([[[L / 2 - 0.5, -0.1, 0], [L / 2 - 0.5, 0.4, 0]], [[L / 2 + 0.5, -0.1, 0], [L / 2 + 0.5, 0.4, 0]]], 0.07, **METAL)], None, OURS), "flat": True}},
    "msam-popeye": {"shield": lambda L, R, s: shield(R, L), "tank": lambda L, R, s: mars_lander_tank(L, R, SKIN, ORANGE), "cabin": lambda L, R, s: mars_cabin(L, R, PLATES, ORANGE, "POPEYE"), "brow": lambda L, R, s: brow(L, R, 0.4, SKIN), "leg": scale_leg(0.6, 0.665, {"material": "paint-aluminium"}, axis=3.92, at_top=3.2, at_low=3.65)},
    "hopper": {"shield": lambda L, R, s: shield(R, L), "tank": lambda L, R, s: mars_lander_tank(L, R, GREY), "cabin": lambda L, R, s: mars_cabin(L, R, SKIN, None, "HELIOS", big=False), "bridge": lambda L, R, s: brow(L, R, 0.5, SKIN, ORANGE), "leg": scale_leg(0.62, 0.68, {"material": "paint-aluminium"}, axis=3.22, at_top=2.7, at_low=3.0)},
    "sojourner-1": SOJOURNER, "sojourner-class": SOJOURNER,
    "mars-94": {"skirt": lambda L, R, s: drum(L, R, SOVIET, [], [stringers(0.3, L - 0.3, 48, 0.1, 0.2), ribs(0.2, L - 0.2, 3, 0.08, 0.2)], 0.3, ("engine-batting", None)), "tank": lambda L, R, s: tank(L, R, {"material": "paint-smooth", "colour": "#cfd0c8"}, marks=[paint(L * 0.7, L * 0.73, RED), *named(L * 0.5, "CCCP", 1.7, RED, 0)]),
                "strap": lambda L, R, s: tank(L, R, SOVIET, marks=[paint(L * 0.86, L * 0.88, RED)], held=True), "shadow": lambda L, R, s: shadow(L, R), "decks": lambda L, R, s: cabin(L, R, QUILT, 3, per=8), "bridge": lambda L, R, s: form(L, R, [hull(dome(L, R, L * 0.49), curved=True, **QUILT), port_ring(L), boxes(L * 0.4, L * 0.58, 0.9, 0.3, R * 0.98, 6, 30, **SOVIET)], [round_panes(L * 0.68, 0.6, 5, 60, -30), ribs(L * 0.35, L * 0.65, 2, 0.04, 0.1)], OURS)},
    "north-korean-mars-capsule": {"stage": lambda L, R, s: drum(L, R, SOVIET, [rails(0.4, L - 0.4, R, 4), hull(bottle(1.6, 0.3), at=[0.6, 0, R], curved=True, material="film-creased", array=[around(4, 90)], roll_deg=0)], [ribs(0.2, L - 0.2, 4, 0.03, 0.08), paint(L * 0.8, L * 0.87, RED)]), "shield": lambda L, R, s: shield(R, L), "leg": scale_leg(0.62, 0.66, {"material": "paint-aluminium"}, axis=1.62, at_top=1.45, at_low=1.45)},
    "hyperion-orbiter": {"tank": lambda L, R, s: tank(L, R, GOLD, feed=False), "bus": lambda L, R, s: octagon_bus(L, R)},
    "hermes-lander": {"deck": lambda L, R, s: form(L, R, [hull([(0, R * 0.9), (0.08, R * 0.95, {"hard": True}), (L - 0.05, R * 0.95, {"hard": True}), (L, R * 0.9)], sides=6, ends=["film-gold", "paint-smooth"], **SKIN), hull(dome(0.5, 0.24, 0.2), at=[0, 0.7, R * 0.62], curved=True, material="film-gold", array=[around(3)])], [flag(0, L / 2, 30, 0.2, run=0)], OURS),
                      "box": lambda L, R, s: form(L, R, [hull([(0, [R * 0.9, R * 0.7], {"square": 0.95}), (L * 0.8, [R * 0.9, R * 0.7], {"square": 0.95})], **GOLD), hull([(0, 0.13), (0.3, 0.13)], at=[L * 0.75, 0.22, 0.12], material="paint-aluminium", ends=[None, "paint-smooth"])], None, OURS), "leg": scale_leg(0.6, 0.67, {"material": "paint-aluminium"}, axis=1.35, at_top=1.15, at_low=1.15, top=0.87)},
    "unity": {"block": lambda L, R, s: thrust(L, R, GREY), "tank": lambda L, R, s: tank(L, R, SKIN, marks=[paint(L * 0.78, L * 0.82, ORANGE)]), "shadow": lambda L, R, s: shadow(L, R), "hold": lambda L, R, s: hold(L, R, SKIN, ORANGE), "life": lambda L, R, s: life(L, R, FELT),
              "decks": lambda L, R, s: cabin(L, R, SKIN, 5, named(L * 0.5, "UNITY", 1.6, ORANGE, 0), per=8), "bridge": lambda L, R, s: bridge(L, R, SKIN, stripe=ORANGE)},
    "ranger-1": RANGER, "ranger-2": RANGER,
    "uss-bradford": {
        "block": lambda L, R, s: thrust(L, R, {"material": "armour-plate"}, 8), "tank": lambda L, R, s: tank(L, R, {"material": "armour-plate", "colour": "#6e7377"}, [boxes(L * 0.2, L * 0.8, R * 0.32, 0.5, R, 4, 45, material="armour-tiles")]),
        "dock": lambda L, R, s: drum(L, R, NAVY, [rails(1, L - 1, R, 4), hull([(0, [0.7, 0.3], {"square": 0.8}), (L * 0.3, [0.7, 0.3], {"square": 0.8})], at=[L * 0.1, 0, R], material="paint-aluminium", array=[around(4, about=[1, 0, 0]), {"n": 2, "step": [L * 0.5, 0, 0]}], roll_deg=0)], [ribs(0.6, L - 0.6, 7, 0.1, 0.3), round_panes(L / 2, 0.5, 8)]),
        "hub": lambda L, R, s: drum(L, R, NAVY, [ring(L * 0.15, R, (0.2, 0.14)), ring(L * 0.85, R, (0.2, 0.14))], [ribs(L * 0.3, L * 0.7, 2, 0.08, 0.2)]), "pod": lambda L, R, s: rim(L, R, {"material": "armour-plate", "colour": "#7b8084"}, rows=1),
        "fore": lambda L, R, s: drum(L, R, {"material": "armour-plate", "colour": "#6e7377"}, [boxes(2, 6, 2.4, 0.7, R, 3, 60, material="armour-tiles"), boxes(L - 5, L - 1.5, 2.4, 0.7, R, 3, 60, material="armour-tiles")], [ribs(1, L - 1, 2, 0.1, 0.3), *named(L * 0.5, "BRADFORD", 1.3, "#d8d9d6", 0)]),
        "bridge": lambda L, R, s: form(L, R, [hull([(0, R), (L * 0.55, R, {"hard": True}), (L * 0.85, R * 0.66, {"hard": True}), (L, R * 0.5)], sides=8, material="armour-plate", colour="#7b8084"), boxes(0.8, L * 0.4, 1.6, 0.5, R * 0.95, 4, 0, material="armour-tiles"), rods([[[L * 0.5, 0.4, R * 0.95], [L * 0.62, 0.4, R + 3.2], 0.05], [[L * 0.4, -0.4, R * 0.95], [L * 0.4, -0.4, R + 2.2], 0.05]], 0.05, **METAL)], [pane(L * 0.68, 67.5, 1.3, 0.55, n=4, step_deg=-45), ribs(0.4, L * 0.5, 2, 0.08, 0.2)], OURS)},
    "opef-landing-shuttle": {"tail": lambda L, R, s: squad(L, R, 0.85, 1.0, ends=("engine-batting", None)), "tank": lambda L, R, s: squad(L, R, marks=[ribs(0.4, L - 0.4, 3, 0.05, 0.14)]), "hold": lambda L, R, s: squad(L, R, marks=[ribs(0.3, L - 0.3, 3, 0.04, 0.12), pane(L * 0.55, 93, 1.5, 1.2, n=2, step_deg=174, material="armour-plate", colour="#3c4043"), pane(L * 0.55, 48, 0.35, 0.3, n=2, step_deg=-96)]),
                            "nose": lambda L, R, s: squad(L, R, 1.0, 0.36, nose=True, marks=[pane(L * 0.45, 12, 0.7, 0.42, n=2, step_deg=-24)])},
    "kosmos-1": {"block": lambda L, R, s: drum(L, R, {"material": "paint-smooth", "colour": "#8c2f28"}, [], [stringers(0.3, L - 0.3, 36, 0.1, 0.2)], 0.3, ("engine-batting", None)), "tank": lambda L, R, s: tank(L, R, {"material": "paint-smooth", "colour": "#d3d4cf"}, marks=[*named(L * 0.63, "KOSMOS 1", 1.6, RED, 16), paint(L * 0.86, L * 0.875, RED), paint(L * 0.13, L * 0.145, RED)]),
                 "side": lambda L, R, s: tank(L, R, SILVER, feed=False, held=True), "shadow": lambda L, R, s: shadow(L, R), "decks": lambda L, R, s: cabin(L, R, PLATES, 4, per=8, stripe="#8c2f28"), "shield": lambda L, R, s: nose_shield(R, L)},
    "outer-moons-probe": {"tank": lambda L, R, s: tank(L, R, GOLD, feed=False), "bus": lambda L, R, s: octagon_bus(L, R, {"material": "film-black"}), "lander": lambda L, R, s: probe_lander(L, R)},
    "phoenix": {**WHEEL, "lounge": lambda L, R, s: form(L, R, [hull([(0, R * 0.7), (1.4, R, {"hard": True}), (L - 2.4, R, {"hard": True}), (L - 0.5, R * 0.62), (L, R * 0.5)], curved=True, **SKIN), rails(1.8, L - 2.8, R, 6)], [ribs(1.5, L - 2.5, 4, 0.06, 0.2), pane(L * 0.32, 90, 2.0, 2.4, n=8, step_deg=45), pane(L * 0.62, 90, 2.0, 2.4, n=8, step_deg=45)], OURS),
                "thrust": lambda L, R, s: thrust(L, R, GREY), "tank": lambda L, R, s: tank(L, R, SKIN, marks=[paint(L * 0.7, L * 0.78, ORANGE)]), "dock": lambda L, R, s: hub(L, R, SKIN, ORANGE)},
    "international-space-port": {**WHEEL, "hold": lambda L, R, s: hold(L, R, SKIN, "#33506e"), "berth": lambda L, R, s: hub(L, R, PLATES), "wheel": lambda L, R, s: rim(L, R, SKIN, "#33506e")},
}


def port_ring(x, r=0.6):
    return ring(x - 0.02, r, (0.08, 0.06))


OWN = {"nuclear-engine-k32": nerva, "plasma-engine": plasma, "methane-engine": methane, "ion-engine-block": ion, "photon-sail": lambda: sail(60.0), "swept-wing": lambda: wing(18.0, 0.5, 10.0)}
ANY = {
    "solar-panel": lambda L, R, s: cells(L, R, s), "radiator-panel": lambda L, R, s: cooler(L, R, s, hot=False), "airlock": lambda L, R, s: lock(L, R), "docking-port": lambda L, R, s: port(L, R), "tunnel": lambda L, R, s: tunnel(L, R),
    "spoke": lambda L, R, s: spoke(L, R), "lander-engine": lambda L, R, s: small_bell(L, R), "small-thruster": lambda L, R, s: small_bell(L, R), "engine-rl10a-3": lambda L, R, s: small_bell(L, R, "#6b5d52"), "engine-aj10-137": lambda L, R, s: small_bell(L, R), "engine-leros-1b": lambda L, R, s: small_bell(L, R), "engine-r-4d-11": lambda L, R, s: small_bell(L, R),
}
HOT = {"unity", "ranger-1", "ranger-2", "uss-bradford", "kosmos-1"}


def tidy(v):
    if isinstance(v, float):
        return r3(v) + 0.0
    if isinstance(v, (list, tuple)):
        return [tidy(x) for x in v]
    return {k: tidy(x) for k, x in v.items()} if isinstance(v, dict) else v


def form_for(slug, key, part, L, R, span):
    """The form a craft's part wears, at its own size; None: it is drawn as its part is."""
    made = LOOKS.get(slug, {}).get(key)
    if made is None and part == "radiator-panel" and slug in HOT:
        made = lambda L, R, s: cooler(L, R, s, hot=True)  # noqa: E731
    made = made or ANY.get(part)
    return tidy(made(L, R, span)) if made else None
