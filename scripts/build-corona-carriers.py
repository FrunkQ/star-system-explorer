#!/usr/bin/env python3
"""Corona carriers (`store-packs/corona-carriers/pack.json`): ships whose star drive has to be lit inside a star's corona.

Original designs. The drive's rule comes from the worked example in the Shipyard's design note (sections 17.4 and 18): lit
by diving through a flare arch behind a stream of antimatter, then two months at up to 43 times light with the stream kept
up all the way. Everything in the shapes follows from that: plates to hide behind, blades that fold away for the dive and
open after it to shed the projector's heat, and hulls big enough to carry the ships that cannot make the dive themselves.

Usage: python3 -I scripts/build-corona-carriers.py [--check]
"""
import importlib.util
import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "store-packs" / "corona-carriers" / "pack.json"
NS, VERSION, YEAR = "sse.corona-carriers", "0.1.0", 2600
# How the pack introduces itself on the front page once it is added (Alex, 28 Dec 2026: every pack has at least an
# intro and a how to use). Checked by tests/ui/store-packs.test.ts.
INTRODUCTION = {
    "headline": "Discord Special: Corona carriers",
    "what": "Five original ships for a star drive that has to be lit inside a star's corona and fed antimatter for two months afterwards.",
    "how": [
        "In the Shipyard, Example ships has the carriers Long Way Down and Heavy Weather and the three ships that ride with them.",
        "Open a carrier and fold her heat blades: they lie flat for the dive.",
        "The voyage planner lists both carriers: about 2.3 parsecs on full flasks, after nearly three days falling to the star.",
        "The drive must be lit within 3 radii of a star, and a ship drops out where she is if the antimatter stops.",
        "The drive is fiction and says so. The heat it leaves is real, and both carriers can shed it."
    ]
}

_spec = importlib.util.spec_from_file_location("ship_kit", ROOT / "scripts" / "build-mothership-ships.py")
kit = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(kit)
kit.NS, kit.YEAR = NS, YEAR
Ship = kit.Ship

C = 299792458.0
WATER, DEUT, FUEL = "water", "deuterium", "methane-oxygen"
# Two yards. The plated ships are pale mirror over charcoal; the racked ones ochre and slate behind bare metal.
MIRROR, CHAR, INK, CORAL = "#D3D0C6", "#33373B", "#22303E", "#C2553A"
OCHRE, SLATE, BARE, SOOT, BONE = "#B5822F", "#48545C", "#8C8F8E", "#2B2D2F", "#C4BBA4"
BLACK, HAZARD = "radiator-black", "!#D2A530"
COIL = "#7C8285"

# --- the drive's sums (design note 18.2) ---
DAYS, TOP_C = 61.0, 43.0
PROJECTOR_W, LOST = 1e12, 0.01
MIX_KG_S = PROJECTOR_W / C**2                      # antimatter and matter together
RUN_KG = MIX_KG_S * DAYS * 86400                   # both, for one full run: about 59 kg
FLASKS = 4                                         # of the parts pack's, 15.4 kg each: the run and a twentieth over


def fig(v, unit, why, mark="authored", src="pack choice"):
    return {"v": round(v, 9), "unit": unit, "src": src, "mark": mark, "why": why}


# --- outlines, in metres: x from the stern, then corners (y to starboard, z up) anticlockwise seen from the nose ---

def box(y0, y1, z0, z1):
    return [[y0, z0], [y1, z0], [y1, z1], [y0, z1]]


def cut(w, h, c, cy=0.0, cz=0.0):
    """A square outline with its corners cut."""
    return [[cy + y, cz + z] for y, z in ((w, -h + c), (w, h - c), (w - c, h), (-w + c, h), (-w, h - c), (-w, -h + c), (-w + c, -h), (w - c, -h))]


RIDGE = 1.6  # how square the plating's section is: 1 a tent, 2 an arch


def vault(w, z0, z1, n=13, p=RIDGE):
    """The outline of a plate laid over the ship: flat beneath at z0, arched to z1 (or the other way up when z1 is lower)."""
    out = []
    for i in range(n):
        a = math.pi * i / (n - 1)
        c, s = math.cos(a), math.sin(a)
        out.append([w * math.copysign(abs(c) ** (2 / p), c), z0 + (z1 - z0) * abs(s) ** (2 / p)])
    return out if z1 > z0 else out[::-1]


def turned(corners, deg):
    a = math.radians(deg)
    return [[y * math.cos(a) - z * math.sin(a), y * math.sin(a) + z * math.cos(a)] for y, z in corners]


def body(*stations, tone=None, smooth=False):
    return {"tone": tone, "smooth": smooth, "stations": stations}


def bar(x0, x1, corners, tone=None):
    return body((x0, corners), (x1, corners), tone=tone)


def lerp(t, pts):
    """A smooth line through (x, v, ...) rows, with no bump between them (Catmull and Rom's, by the rows' own spacing)."""
    for i in range(1, len(pts)):
        if t <= pts[i][0]:
            break
    a, b = pts[i - 1], pts[i]
    before, after = pts[max(0, i - 2)], pts[min(len(pts) - 1, i + 1)]
    w = b[0] - a[0]
    k = min(1.0, max(0.0, (t - a[0]) / w))
    out = []
    for j in range(1, len(a)):
        m0, m1 = (b[j] - before[j]) / (b[0] - before[0]) * w, (after[j] - a[j]) / (after[0] - a[0]) * w
        out.append((2 * k**3 - 3 * k**2 + 1) * a[j] + (k**3 - 2 * k**2 + k) * m0 + (3 * k**2 - 2 * k**3) * b[j] + (k**3 - k**2) * m1)
    return out


def part(pid, name, kind, L, R, bodies, about, points=(), scale=None, figures=None, **rest):
    solids = [{**({"tone": b["tone"]} if b["tone"] else {}), **({"smooth": True} if b["smooth"] else {}),
               "stations": [{"at": round(x / L, 6), "corners": [[round(y / R, 6), round(z / R, 6)] for y, z in c]} for x, c in b["stations"]]} for b in bodies]
    return {"id": pid, "name": name, "kind": kind, "figures": figures or {}, "points": list(points),
            "shape": {"hint": "box", "length_m": L, "radius_m": R, "span_m": 2 * R, "solids": solids, "shape_src": about},
            "scale": scale or {"law": "fixed", "stretch": False, "widen": False, "src": "comes in one size (ours)"},
            **rest, "year": YEAR, "year_src": "ours"}


HULL = ["air", "people", "power", "propellant"]


def ends(L, size=6.0, lines=HULL):
    return [{"id": "front", "place": "front", "size_m": size, "lines": lines, "at": [L, 0, 0], "facing": [1, 0, 0]},
            {"id": "behind", "place": "behind", "size_m": size, "lines": lines, "at": [0, 0, 0], "facing": [-1, 0, 0]}]


def port(pid, x, y, z, deg=None, size=4.0, lines=HULL):
    """A side port facing out at a clock angle (0 up, 90 to starboard), or straight sideways from where it is."""
    a = math.radians(deg if deg is not None else (90 if y > 0 else 270))
    return {"id": pid, "place": "port", "size_m": size, "lines": lines, "at": [round(x, 6), round(y, 6), round(z, 6)], "facing": [0, round(math.sin(a), 9), round(math.cos(a), 9)]}


# --- parts both yards use ---

BLADE_OUT, BLADE_AFT = 168.0, 205.0


def blade_at(out):
    """The blade's edges at a distance out from its root: how far aft its front and back edges are, and half its thickness."""
    t = out / BLADE_OUT
    lead = -20 + (BLADE_AFT - 14) * t**1.12
    chord = 46 - 34 * t
    return lead, lead + chord, 1.7 - 1.35 * t


def blade_area():
    n, a = 200, 0.0
    for i in range(n):
        f, b, _ = blade_at(BLADE_OUT * (i + 0.5) / n)
        a += (b - f) * BLADE_OUT / n
    return a


def blades():
    R = 215.0
    rows = [i / 9 for i in range(10)]
    slab = body(*[(BLADE_OUT * t, [[f + 5 * (1 - t), -h], [b, -0.15 * h], [b, 0.15 * h], [f + 5 * (1 - t), h]]) for t in rows for f, b, h in [blade_at(BLADE_OUT * t)]])
    # Ribs across it, where the hot pipes run.
    ribs = []
    for i in range(1, 9):
        o = BLADE_OUT * i / 9.4
        f, b, h = blade_at(o)
        ribs.append(bar(o, o + 1.3, [[f + 4, -h - 0.5], [b - 1.5, -0.5], [b - 1.5, 0.5], [f + 4, h + 0.5]], "trim"))
    root = bar(-6.0, 6.0, [[-24, -3.6], [32, -3.6], [32, 3.6], [-24, 3.6]], "trim")
    a = blade_area()
    hinge = {"kind": "hinge", "axis": [0, 1, 0], "at": [0, 0, 0], "poses": {"open": 0, "folded": 37}}
    w = "ours: a leading edge of the same mirror as the plates"
    sheath = body(*[(BLADE_OUT * t, [[f - 1.5, -0.25], [f + 7 - 4.5 * t, -h - 0.7], [f + 7 - 4.5 * t, h + 0.7], [f - 1.5, 0.25]]) for t in rows for f, b, h in [blade_at(BLADE_OUT * t)]])
    return [
        part("heat-blade", "Heat blade", "radiator", BLADE_OUT, R, [root, slab, *ribs], "ours: a long swept blade on a hinge",
             [{"id": "behind", "place": "behind", "size_m": 6.0, "lines": ["power"], "at": [0, 0, 0], "facing": [-1, 0, 0]}, {"id": "bay", "place": "bay", "size_m": 6.0, "lines": [], "at": [BLADE_OUT / 2, 0, 0], "facing": [0, 0, 1]}],
             figures={"area_m2": fig(a, "m2", "one face, from its outline", "derived", "geometry")}, motion=hinge),
        part("blade-sheath", "Heat blade's mirror edge", "shell", BLADE_OUT, R, [sheath], "ours: laid along a blade's front edge",
             figures={"mass_t": fig(60.0, "t", w)}),
    ]


def projector():
    L, R = 130.0, 9.0
    spike = [body((0, cut(7.5, 7.5, 3)), (34, cut(5.2, 5.2, 2)), (70, cut(3.4, 3.4, 1.4)), (L - 4, cut(1.5, 1.5, 0.6)), (L, cut(2.3, 2.3, 0.9)))]
    for i, (x, r) in enumerate(((62, 6.4), (71, 5.9), (80, 5.4), (89, 4.9), (98, 4.4), (107, 3.9), (115, 3.4))):
        spike.append(bar(x, x + 3.6 - 0.2 * i, cut(r, r, 0.35 * r), "trim"))
    return part("corona-projector", "Corona projector (fiction)", "drive", L, R, spike, "ours: a lance with its focusing coils", ends(L, 6.0, ["power", "propellant"]),
                figures={"mass_t": fig(2500.0, "t", "ours"), "top_speed_c": fig(TOP_C, "", "times light. Past this the energy asked for climbs too steeply to pay"),
                         "run_days": fig(DAYS, "d", "how long one full run lasts; the stream has to stay up all the way")},
                runs_on=[{"mix": "antimatter", "kg_s": MIX_KG_S, "heat_w": PROJECTOR_W * LOST, "when": "ftl",
                          "why": f"a stand-in power of 1 TW over the speed of light squared, antimatter and matter together: {RUN_KG:.0f} kg for the full {DAYS:.0f} days. One part in a hundred is left aboard as heat"}],
                where={"light": "a hard blue-white stream ahead of the nose", "heat": "one part in a hundred, to the blades", "momentum": "none that we claim: the bubble is the fiction",
                       "energy": "antimatter met with matter"})


# --- the plated yard ---

GAL_L, BERTH, HALF = 420.0, 30.0, 14


def gallery():
    """The open side decks: a keel, two shelves, and a frame between each pair of berths."""
    b = [bar(0, GAL_L, box(-4, 4, -12, 12)), bar(0, GAL_L, box(-21, 21, 11, 13.5), "trim"), bar(0, GAL_L, box(-21, 21, -13.5, -11), "trim")]
    for i in range(HALF + 1):
        x = BERTH * i
        x0, x1 = max(0.0, x - 1.6), min(GAL_L, x + 1.6)
        b.append(bar(x0, x1, box(-23, 23, -12, 12)))
    for y in (-22.6, 22.6):
        for z in (-9.5, 9.5):
            b.append(bar(0, GAL_L, box(y - 0.8, y + 0.8, z - 0.8, z + 0.8), "trim"))
    b += [bar(6, GAL_L - 6, box(y - 0.3, y + 0.3, 8.6, 9.5), "dark") for y in (-4.1, 4.1)]
    b += [bar(3, GAL_L - 3, box(y - 0.35, y + 0.35, -11.2, -10.7), "dark") for y in (-19.6, 19.6)]
    pts = ends(GAL_L, 8.0)
    for i in range(HALF):
        x = BERTH * (i + 0.5)
        pts += [port(f"starboard{i + 1}", x, 4.0, 0), port(f"port{i + 1}", x, -4.0, 0)]
    return part("launch-gallery", "Launch gallery, two sides", "bay", GAL_L, 24.0, b, "ours: fourteen berths a side, noses out", pts,
                figures={"mass_t": fig(9000.0, "t", "ours: about 20 kg for each cubic metre of the box round it"), "volume_m3": fig(GAL_L * 42 * 24 * 0.75, "m3", "the space between its shelves", "derived", "geometry")})


def blade_collar():
    L, R = 70.0, 26.0
    b = [bar(0, L, cut(17, 22, 8)), bar(6, 12, cut(19, 25, 8), "trim"), bar(L - 12, L - 6, cut(19, 25, 8), "trim")]
    pts = ends(L, 8.0)
    for i, d in enumerate((52, 128, 232, 308)):
        a = math.radians(d)
        pts.append(port(f"blade{i + 1}", 40.0, 23.0 * math.sin(a), 23.0 * math.cos(a), d, 8.0, ["power"]))
    return part("blade-collar", "Blade collar", "truss", L, R, b, "ours: the ring that carries four heat blades", pts, figures={"mass_t": fig(4000.0, "t", "ours")})


def plates():
    """The carrier's mirror plating: one long deck plate above and one keel plate below, each in three laps, and a cheek each side."""
    L, R = 800.0, 58.0
    # x, half width, underside, crown
    deck = [(0, 12, 14, 25), (110, 23, 14, 38), (330, 29, 14, 50), (480, 30, 13.5, 56), (620, 22, 7, 45), (730, 10, 1.4, 22), (800, 2.2, 0.4, 5)]
    keel = [(80, 10, -14, -21), (190, 21, -14, -32), (360, 27, -14, -40), (490, 28, -13.5, -44), (620, 21, -7, -34), (720, 10, -1.4, -17), (786, 2.2, -0.4, -4)]

    def lap(line, x0, x1, grow, back):
        """One lap of plating. Its stern edge is cut back in a slope, and it stands `grow` proud of the one behind."""
        sx = [x0 + (x1 - x0) * i / 16 for i in range(17)]
        out = []
        for i, x in enumerate(sx):
            w, u, c = lerp(x, line)
            k = min(1.0, 0.55 + 0.45 * (i / back)) if i < back else 1.0
            out.append((x, vault((w + grow) * k, u, u + (c + math.copysign(grow, c) - u) * k)))
        return body(*out, smooth=True)
    top = [lap(deck, 0, 268, 0, 5), lap(deck, 250, 520, 1.6, 3), lap(deck, 500, 800, 3.0, 2)]
    low = [lap(keel, 90, 330, 0, 5), lap(keel, 312, 540, 1.4, 3), lap(keel, 520, 782, 2.6, 2)]
    dark = [body(*[(x, vault(w - 2.5, u + (0.2 if u > 0 else -0.2), c - math.copysign(1.8, c))) for x in (60, 160, 262, 380, 505, 640, 720) for w, u, c in [lerp(x, line)]], tone="trim", smooth=True) for line in (deck, keel)]
    # Long slots in the crown: vents for the tanks' boil-off, and the lookout's windows.
    slots = []
    for x0, x1, y in ((150, 230, 9), (290, 470, 11), (560, 640, 8)):
        for side in (-1, 1):
            at = []
            for x in (x0, x1):
                w, u, c = lerp(x, deck)
                g = 0 if x < 260 else 1.6 if x < 510 else 3.0
                z = u + (c + g - u) * (1 - (y / (w + g)) ** RIDGE) ** (1 / RIDGE)
                at.append((x, box(side * y - 1.1, side * y + 1.1, z - 1.5, z + 0.25)))
            slots.append(body(*at, tone="trim"))
    pts = [{"id": "clamp", "place": "hull", "size_m": 8.0, "lines": ["power"], "at": [L / 2, 0, 0], "facing": [0, 0, -1]}]
    area = 2 * 800 * 95
    return [
        part("mirror-plating", "Mirror plating, deck and keel", "shell", L, R, [*top, *low, *dark, *slots], "ours: lapped plates that come together in a tall blade of a bow", pts,
             figures={"mass_t": fig(area * 0.15, "t", "ours: about 150 kg for each square metre of plate, mirror, backing and frame together")}),
        part("mirror-cheek", "Mirror cheek plate", "shell", 250.0, 14.0,
             [body(*[(250 * i / 14, [[(3.4 * k + 0.4) * math.cos(2 * math.pi * j / 12), (1.2 + 11.5 * k) * math.sin(2 * math.pi * j / 12)] for j in range(12)]) for i in range(15) for k in [math.sin(math.pi * (0.04 + 0.92 * i / 14)) ** 0.7]], smooth=True)],
             "ours: a long lens that covers the root of the blades", [{"id": "clamp", "place": "hull", "size_m": 6.0, "lines": [], "at": [125.0, 0, 0], "facing": [0, -1, 0]}],
             figures={"mass_t": fig(900.0, "t", "ours: the plating's own weight for each square metre")}),
    ]


def lighter_bodies():
    """The gallery lighter: a flat dart with a split tail, in metres from its stern."""
    hull = body((0, vault(4.6, -0.9, 0.9, 11, 3)), (4, vault(5.0, -1.3, 1.8, 11, 3)), (12, vault(4.2, -1.5, 2.3, 11, 3)), (19, vault(2.6, -1.2, 1.8, 11, 3)), (24, vault(1.0, -0.6, 0.6, 11, 3)), (25, vault(0.35, -0.3, 0.1, 11, 3)), smooth=True)
    belly = body((1.0, box(-3.6, 3.6, -2.3, -1.0)), (14, box(-2.6, 2.6, -2.4, -1.2)), (18, box(-1.4, 1.4, -1.7, -1.0)), tone="trim")
    # A windscreen of three panes in a dark frame, then a row of cabin windows down each side.
    crown = lambda x: 2.3 - (x - 12) / 14 if x < 19 else 1.8 - 0.24 * (x - 19)
    wide = lambda x: 5.0 - 0.1 * (x - 4) if x < 12 else 4.2 - 1.6 * (x - 12) / 7
    pane = lambda x0, x1, y0, y1, up, tone: body((x0, box(y0, y1, 0.6, crown(x0) + up)), (x1, box(y0 * 0.84, y1 * 0.84, 0.4, crown(x1) + up)), tone=tone)
    glass = [pane(18.7, 20.9, -1.35, 1.35, 0.05, "trim"), *[pane(19.0, 20.6, y, y + 0.72, 0.1, "dark") for y in (-1.2, -0.36, 0.48)]]
    glass += [body(*[(x, box(*sorted((s * (wide(x) - 0.4), s * (wide(x) + 0.03))), 0.35, 0.75)) for x in (x0, x0 + 0.45)], tone="dark") for x0 in (8.4, 9.5, 10.6, 11.7, 12.8, 13.9) for s in (-1, 1)]
    fins = [body((-1.6, [[s * 4.4 - 0.12, 0.2], [s * 4.4 + 0.12, 0.2], [s * 5.6 + 0.12, 4.2], [s * 5.6 - 0.12, 4.2]]), (3.0, [[s * 4.4 - 0.2, 0.2], [s * 4.4 + 0.2, 0.2], [s * 4.9 + 0.2, 2.0], [s * 4.9 - 0.2, 2.0]])) for s in (-1, 1)]
    doors = [body(*[(x, box(*sorted((s * (wide(x) - 0.4), s * (wide(x) + 0.05))), -0.6, 1.1)) for x in (4.6, 6.6)], tone="trim") for s in (-1, 1)]
    return hull, belly, glass, fins, doors


def lighter_parts():
    hull, belly, glass, fins, doors = lighter_bodies()
    bells = [body((-1.4, cut(0.95, 0.75, 0.15, y, -0.3)), (0.4, cut(0.55, 0.45, 0.1, y, -0.3)), tone="trim") for y in (-1.9, 1.9)]
    move = lambda b, by: {**b, "stations": [(x + by, c) for x, c in b["stations"]]}
    whole = [move(b, 1.6) for b in (hull, belly, *glass, *[{**f, "tone": "trim"} for f in fins], *doors, *bells)]
    why = "ours: the lighter fully loaded, as cargo; its engines and tanks do not count in the carrier's"
    return [
        part("lighter-hull", "Lighter hull", "shell", 25.0, 5.2, [hull, belly, *glass, *doors], "ours: a flat dart", [*ends(25.0, 2.0), {"id": "bay", "place": "bay", "size_m": 2.0, "lines": HULL, "at": [12.5, 0, 0], "facing": [0, 0, 1]}],
             figures={"mass_t": fig(9.0, "t", "ours: about 25 kg for each square metre of skin, and its frames")}),
        part("lighter-fins", "Lighter tail fins", "shell", 25.0, 5.2, fins, "ours",
             figures={"mass_t": fig(0.6, "t", "ours")}),
        part("carried-lighter", "Gallery lighter, carried", "pod", 26.6, 5.2, whole, "ours: the gallery lighter in one piece", [{"id": "behind", "place": "behind", "size_m": 2.0, "lines": HULL, "at": [0, 0, 0], "facing": [-1, 0, 0]}],
             figures={"mass_t": fig(46.0, "t", why)}),
    ]


# --- the racked yard ---

def plough():
    """A blunt faceted shield: one great cap of plates, scarred metal, with the projector's hole through its middle."""
    L, R = 90.0, 66.0
    face = lambda w, h, c: cut(w, h, c)
    b = [body((0, face(58, 62, 26)), (22, face(60, 64, 28)), (60, face(38, 42, 20)), (L, face(13, 14, 6)))]
    # Laid-on plates: one on each of the four broad faces, with gaps between.
    for s in (-1, 1):
        b.append(body((8, box(-28, 28, s * 60 - 5, s * 60 + 5)), (24, box(-28, 28, s * 62.5 - 5, s * 62.5 + 5)), (58, box(-17, 17, s * 42.5 - 5, s * 42.5 + 5))))
        b.append(body((8, box(s * 56 - 5, s * 56 + 5, -31, 31)), (24, box(s * 58.5 - 5, s * 58.5 + 5, -31, 31)), (58, box(s * 38.5 - 5, s * 38.5 + 5, -19, 19))))
    b.append(bar(-5, 4, face(52, 56, 24), "trim"))
    b += [bar(-16, -4, face(30, 32, 12), "trim")]
    return part("plough-shield", "Plough shield", "shell", L, R, b, "ours: a faceted cap wide enough to shade what rides behind it", ends(L, 10.0),
                figures={"mass_t": fig(24000.0, "t", "ours: about 1.5 t for each square metre of its face, thick enough to burn a little on every dive")})


ARM = 42.0


def slab_collar():
    L = 34.0
    b = [bar(0, L, cut(15, 15, 5)), bar(3, 7, cut(17, 17, 6), "trim"), bar(L - 7, L - 3, cut(17, 17, 6), "trim")]
    b += [bar(12, 22, turned(box(-2.6, 2.6, -ARM, ARM), d), "trim") for d in (45, -45)]
    pts = ends(L, 8.0)
    for i, d in enumerate((45, 135, 225, 315)):
        a = math.radians(d)
        pts.append(port(f"slab{i + 1}", 17.0, ARM * math.sin(a), ARM * math.cos(a), d, 6.0, ["power"]))
    return part("slab-collar", "Slab collar", "truss", L, ARM + 2, b, "ours: the block that carries four heat slabs out on arms", pts, figures={"mass_t": fig(3000.0, "t", "ours")})


def rack_spine():
    L, R = 330.0, 30.0
    b = [bar(0, L, cut(13, 13, 4))]
    for x in (0, 104, 113, 217, 226, 321):
        b.append(bar(x, x + 9, cut(20, 26, 6)))
    for x in (28, 54, 80, 137, 163, 189, 250, 274, 298):
        b.append(bar(x, x + 3, cut(16, 16, 5), "trim"))
    for y, z in ((-9, 17), (9, 17), (-9, -17), (9, -17)):
        b.append(bar(0, L, box(y - 1.6, y + 1.6, z - 1.6, z + 1.6), "trim"))
    return part("rack-spine", "Rack spine", "truss", L, R, b, "ours: a square keel with three bays of clamps", ends(L, 10.0), figures={"mass_t": fig(15000.0, "t", "ours")})


def frigate_hull():
    """The rack frigate's armour, 82 m from its engine to its bow: a chisel, slab sided, notched under the bow."""
    main = body((0, cut(7.6, 6.6, 2.2)), (30, cut(8.2, 7.2, 2.4)), (56, cut(7.0, 6.4, 2.2)), (82, cut(3.0, 2.4, 0.9, 0, 1.6)))
    jaw = body((40, box(-3.4, 3.4, -9.4, -5.4)), (62, box(-3.0, 3.0, -9.0, -4.6)), (76, box(-1.6, 1.6, -5.6, -2.8)), tone="trim")
    tower = [body((14, box(-3.6, 3.6, 6.5, 8.8)), (20, box(-3.6, 3.6, 6.5, 12.4)), (31, box(-3.0, 3.0, 6.8, 12.0)), (38, box(-2.2, 2.2, 6.4, 8.2)))]
    glass = [bar(30.6, 31.8, box(-2.4, 2.4, 10.6, 11.2), "dark")]
    slabs = [body((6, box(s * 8.6 - 1.4, s * 8.6 + 1.4, -4.0, 3.6)), (34, box(s * 9.2 - 1.4, s * 9.2 + 1.4, -4.4, 4.0)), (52, box(s * 8.0 - 1.2, s * 8.0 + 1.2, -3.4, 3.2))) for s in (-1, 1)]
    side = lambda x: 7.0 - 4.0 * (x - 56) / 26
    ports = [body(*[(x, box(*sorted((s * (side(x) - 0.4), s * (side(x) + 0.05))), 2.0, 2.4)) for x in (x0, x0 + 0.8)], tone="dark") for x0 in (57.5, 59.5, 61.5, 65.5, 67.5, 69.5, 71.5) for s in (-1, 1)]
    return [main, jaw, *tower, *glass, *slabs, *ports]


def frigate_parts():
    whole = frigate_hull()
    L = 82.0
    tail = 19.0
    move = [{**b, "stations": [(x + tail, c) for x, c in b["stations"]]} for b in whole]
    coils = [bar(4.5 + 2.6 * i, 6.1 + 2.6 * i, turned(cut(6.2, 6.2, 1.0), 11.25 * i), "trim") for i in range(5)]
    bells = [body((0, cut(2.6, 2.6, 0.3, y, z)), (4, cut(1.4, 1.4, 0.2, y, z)), tone="trim") for y in (-2.9, 2.9) for z in (-2.9, 2.9)]
    return [
        part("frigate-armour", "Rack frigate armour", "shell", L, 12.4, whole, "ours: a slab-sided chisel", [*ends(L, 4.0), {"id": "bay", "place": "bay", "size_m": 4.0, "lines": HULL, "at": [L / 2, 0, 0], "facing": [0, 0, 1]}],
             figures={"mass_t": fig(900.0, "t", "ours: about 150 kg for each square metre")}),
        part("carried-frigate", "Rack frigate, carried", "pod", L + tail, 12.4, [*move, *coils, *bells], "ours: the rack frigate in one piece",
             [{"id": "clamp", "place": "hull", "size_m": 4.0, "lines": ["air", "people", "power"], "at": [51.0, 0, 0], "facing": [0, 0, -1]}],
             figures={"mass_t": fig(3500.0, "t", "ours: the frigate with full tanks, as cargo; its engine does not count in the carrier's")}),
    ]


def flask_frame():
    L = 14.0
    b = [bar(0, L, cut(1.6, 1.6, 0.5))]
    for x in (0, 6.2, 12.6):
        b += [bar(x, x + 1.4, box(-7.2, 7.2, -0.5, 0.5), "trim"), bar(x, x + 1.4, box(-0.5, 0.5, -7.2, 7.2), "trim")]
    pts = ends(L, 3.0, ["power", "propellant"])
    return part("flask-frame", "Flask frame", "truss", L, 7.4, b, "ours: a cross that holds four flasks clear of each other", pts, figures={"mass_t": fig(25.0, "t", "ours")})


def parts():
    return [*blades(), projector(), gallery(), blade_collar(), *plates(), *lighter_parts(), plough(), slab_collar(), rack_spine(), *frigate_parts(), flask_frame()]


# --- the ships ---

def plated():
    s = Ship("plated-carrier", "Long Way Down", "A star carrier that starts every journey by falling into a sun. Two lapped mirror plates close over her in a tall blade of a bow, and twenty-eight lighters sit nose out in "
             "the open galleries between them. Her heat blades fold flat for the dive and open once she is away. Six hundred and forty crew, two months to the next star, and nobody steps outside on the way.",
             640, 9000.0, fuels=(WATER,), shield=60.0)
    s.put("engine", "stellarator-engine", paint=COIL)
    s.put("tank-d", "tank-10m", L=52.0, R=17.0, fuel=DEUT, paint=CHAR)
    s.put("collar", "blade-collar", paint=CHAR)
    s.put("tank", "tank-10m", L=52.0, R=12.0, fuel=WATER, paint=CHAR)
    s.put("gallery", "launch-gallery", paint=INK)
    s.put("decks", "crew-deck", L=64.0, R=11.0, paint=INK)
    s.put("core", "hull-section", L=70.0, R=9.0, ends=[1, 0.6], paint=INK)
    s.put("lance", "corona-projector", paint=CHAR)
    s.put("plating", "mirror-plating", "hull", "gallery", clock_deg=0, along=0.5, out_m=-(24.0 + 58.0), paint=MIRROR)
    for i, side in enumerate((90.0, 270.0)):
        s.put(f"cheek-{i + 1}", "mirror-cheek", "hull", "collar", clock_deg=side, along=0.5, out_m=-(26.0 + 14.0) + 24.0, paint=MIRROR, sym="cheek")
    for i in range(4):
        left = i > 1
        s.put(f"blade-{i + 1}", "heat-blade", "port", "collar", point=f"blade{i + 1}", paint=BLACK, sym="blade", **({"turn_deg": 180} if left else {}))
        s.put(f"edge-{i + 1}", "blade-sheath", "bay", f"blade-{i + 1}", paint=MIRROR, sym="edge")
    for i in range(HALF):
        for side in ("starboard", "port"):
            s.put(f"lighter-{side}-{i + 1}", "carried-lighter", "port", "gallery", point=f"{side}{i + 1}", paint=BONE)
    s.put("reactor", "reactor-shielded", "bay", "collar", L=20.0, R=10.0, paint=SLATE)
    for i in range(FLASKS):
        s.put(f"flask-{i + 1}", "antimatter-flask", "bay", "core", paint=BARE)
    return s


def racked():
    s = Ship("racked-carrier", "Heavy Weather", "The cheap way to do it. A plough of scarred metal goes first and everything else hides behind it: twelve frigates clamped to a square keel, the tanks, the people, and four square engines. "
             "The plough is relaid after every third dive, or is meant to be. Four hundred and ten crew.", 410, 30000.0, fuels=(WATER,), shield=60.0)
    s.put("frame", "hull-section-flat", L=14.0, R=34.0, ends=[0.9, 1], paint=SLATE)
    for i in range(4):
        s.put(f"engine-{i + 1}", "stellarator-engine", "behind", "frame", ring_m=31.0, clock_deg=45.0 + 90.0 * i, paint=OCHRE, sym="engine")
    s.put("tank-d", "tank-10m", L=42.0, R=25.0, fuel=DEUT, paint=BONE)
    s.put("collar", "slab-collar", paint=SLATE)
    s.put("reactor", "reactor-shielded", "bay", "collar", L=26.0, R=14.0, paint=SLATE)
    for i in range(4):
        s.put(f"slab-{i + 1}", "heat-slab", "port", "collar", point=f"slab{i + 1}", paint=BLACK, sym="slab", **({"turn_deg": 180} if i > 1 else {}))
    s.put("tank", "tank-10m", L=42.0, R=25.0, fuel=WATER, paint=BONE)
    s.put("decks", "crew-deck-eight", L=34.0, R=24.0, paint=OCHRE)
    s.put("spine", "rack-spine", paint=SLATE)
    for i in range(3):
        for j, c in enumerate((0.0, 90.0, 180.0, 270.0)):
            s.put(f"frigate-{i + 1}-{j + 1}", "carried-frigate", "hull", "spine", clock_deg=c, along=0.185 + 0.33 * i, out_m=(-7.0, -11.8, -4.0, -11.8)[j], paint=(OCHRE, BONE, SLATE)[(i + j) % 3])
    s.put("shop", "machine-shop", L=20.0, R=16.0, paint=SLATE)
    s.put("plough", "plough-shield", paint=BARE)
    s.put("lance", "corona-projector", paint=SOOT)
    for i in range(FLASKS):
        s.put(f"flask-{i + 1}", "antimatter-flask", "bay", "shop", paint=BARE)
    return s


def lighter():
    s = Ship("gallery-lighter", "Gallery lighter", "Twenty-eight of these ride in a plated carrier's galleries, and nothing else aboard goes near a planet. Three crew, twelve seats or ten tonnes, and a nose that has been close to a star "
             "more often than most ships are.", 3, 10.0, fuels=(FUEL,))
    s.put("hull", "lighter-hull", paint=BONE)
    s.put("tank", "tank-2m", "bay", "hull", L=6.0, R=1.35, fuel=FUEL, paint=BARE)
    s.put("cabin", "habitat-2m", "bay", "hull", L=5.0, R=1.3, paint=BARE)
    for i, r in enumerate((90.0, 270.0)):
        s.put(f"engine-{i + 1}", "lander-engine", "behind", "hull", ring_m=2.0, clock_deg=r, paint=SOOT, sym="engine")
    s.put("fins", "lighter-fins", "bay", "hull", paint=CORAL)
    return s


def frigate():
    s = Ship("rack-frigate", "Cold Shoulder", "A frigate made to be carried. She has no star drive and no plough, so she crosses between the stars clamped to somebody else's keel, and is sold with the clamp. "
             "Forty crew, one square engine and slab armour on both sides.", 40, 200.0, fuels=(WATER,), shield=20.0)
    s.put("engine", "stellarator-engine", L=19.0, R=10.0, paint=COIL)
    s.put("hull", "frigate-armour", paint=OCHRE)
    s.put("tank", "tank-10m", "bay", "hull", L=16.0, R=5.0, fuel=WATER, paint=BARE)
    s.put("tank-d", "tank-10m", "bay", "hull", L=16.0, R=5.0, fuel=DEUT, paint=BARE)
    s.put("decks", "crew-deck", "bay", "hull", L=20.0, R=5.0, paint=BARE)
    s.put("plant", "reactor-shielded", "bay", "hull", L=6.0, R=3.0, paint=BARE)
    s.put("gun", "gun-house", "hull", "hull", clock_deg=0, along=0.62, out_m=-12.4 + 6.6, paint=SLATE)
    s.vanes("engine", 2, 9.0, 20.0, start=90, along=0.75, part="radiator-panel", key="slab", out_m=-3.0)
    s.around("defence", "point-defence-laser", "hull", 2, start=90, along=0.3, out_m=-2.6, paint=BARE)
    return s


def tender():
    s = Ship("antimatter-tender", "Handle With Care", "She carries the one cargo everybody is polite to. Four flasks ride on a cross at the end of a long keel, the crew ride at the other end, and there is a lever on the bridge that drops the lot. "
             "Nine crew, all volunteers, all paid in advance.", 9, 20.0, fuels=(WATER,))
    s.put("engine", "stellarator-engine", L=12.0, R=4.5, paint=COIL)
    s.put("tank", "tank-4m", L=6.0, R=3.4, fuel=WATER, paint=BONE)
    s.put("tank-d", "tank-4m", L=6.0, R=3.4, fuel=DEUT, paint=BONE)
    s.put("plant", "reactor-shielded", L=5.0, R=2.8, paint=SLATE)
    s.vanes("plant", 2, 4.6, 13.0, start=90, part="radiator-panel", key="slab")
    s.put("decks", "crew-deck-eight", L=9.0, R=3.6, paint=OCHRE)
    s.put("bridge", "command-module", "hull", "decks", clock_deg=0, along=0.6, out_m=-0.6, L=8.0, R=1.9, paint=BONE)
    s.put("lock", "airlock", "port", "decks", point="port3", paint=CORAL)
    s.put("keel", "truss", L=46.0, R=1.7, paint=BARE)
    s.put("cross", "flask-frame", paint=CORAL)
    for i, c in enumerate((0.0, 90.0, 180.0, 270.0)):
        s.put(f"flask-{i + 1}", "antimatter-flask", "hull", "cross", clock_deg=c, along=0.5, out_m=-7.4 + 1.8, paint=BONE, sym="flask")
    s.put("beak", "docking-port", paint=CORAL)
    return s


DIVE, OPEN = "folded", "open"
EVERY = [f"lighter-{side}-{i + 1}" for i in range(HALF) for side in ("starboard", "port")]


def change(*to):
    return [{"state": a, "s": t} for a, t in to]


STATES = {
    "plated-carrier": [
        {"id": "under-way", "name": "Between the stars, blades open", "poses": {f"blade-{i + 1}": OPEN for i in range(4)}, "to": change(("dive", 360), ("galleries-empty", 1800))},
        {"id": "dive", "name": "Diving at a star, blades folded", "poses": {f"blade-{i + 1}": DIVE for i in range(4)}, "to": change(("under-way", 360))},
        {"id": "galleries-empty", "name": "Every lighter away", "poses": {f"blade-{i + 1}": OPEN for i in range(4)}, "mounts": {k: "released" for k in EVERY}},
    ],
    "racked-carrier": [
        {"id": "under-way", "name": "Between the stars, slabs open", "poses": {f"slab-{i + 1}": OPEN for i in range(4)}, "to": change(("dive", 600), ("racks-empty", 3600))},
        {"id": "dive", "name": "Diving at a star, slabs folded", "poses": {f"slab-{i + 1}": DIVE for i in range(4)}, "to": change(("under-way", 600))},
        {"id": "racks-empty", "name": "Every frigate away", "poses": {f"slab-{i + 1}": OPEN for i in range(4)}, "mounts": {f"frigate-{i + 1}-{j + 1}": "released" for i in range(3) for j in range(4)}},
    ],
    "antimatter-tender": [
        {"id": "loaded", "name": "Flasks aboard", "to": change(("dropped", 4))},
        {"id": "dropped", "name": "The lever has been pulled", "mounts": {"cross": "released"}},
    ],
}

LIVERY = {
    "plated-carrier": ([(690.0, 694.0, CORAL), (698.0, 700.0, CORAL)], None),
    "racked-carrier": ([(556.0, 562.0, HAZARD)], None),
    "gallery-lighter": ([(19.0, 19.6, CORAL)], ("14", 16.4, -0.1, 1.3, INK)),
    "rack-frigate": ([(72.0, 74.0, HAZARD)], ("7", 47.0, -0.2, 4.2, INK)),
    "antimatter-tender": ([], None),
}


def build():
    for make in (plated, racked, lighter, frigate, tender):
        s = make()
        if s.slug.endswith("carrier"):
            # Plates of a size for a hull of most of a kilometre.
            s.looks = s.heavy_plate()
            s.looks["materials"][0]["plating"].update(panel_m=9.0, seam_m=0.12)
        s.livery(*LIVERY[s.slug])
        yield {**s.design(), **({"states": STATES[s.slug]} if s.slug in STATES else {})}


# --- the drive's rule, and the two carriers as the voyage planner reads them ---

START_RADII, PC_M = 3.0, 3.0856775814913673e16
FLASK_T = 0.0154
PC_T = MIX_KG_S * PC_M / (TOP_C * C) / 1000  # antimatter and matter for one parsec at full speed, t
RULE = {
    "id": f"{NS}.corona-drive", "name": "Corona drive", "family": "formula", "start": [{"kind": "near_star", "radii": START_RADII}], "end": [],
    "crew": "awake; the clocks aboard and at home agree", "duration": {"form": "formula", "times_light": 1.0, "power": 1.0}, "stopping": "drops_out", "exit_speed": "kept",
    "cost": "antimatter all the way, by the parsec", "risks": ["The dive itself: a flare arch can fall in while a ship is under it.", "If the stream fails between the stars the ship drops out where it is, and a corona is the only place to light it again."],
    "messages": {"by": "ships"}, "fictional": True,
}


def nav_ship(name, dry_t, wet_t, g, crew, cargo_t):
    """Weights and push are the ones the ship's own parts add up to; the kernel test holds them to each other."""
    tank = FLASKS * FLASK_T
    return {
        "name": name, "accel_g": g, "sustained": True, "exhaust_km_s": 5000.0, "dry_t": dry_t, "wet_t": wet_t, "fuels": [DEUT], "refuel": ["docking"], "crew": crew, "cargo_t": cargo_t,
        # Behind mirror or plough it can stand the light at the place the drive is lit: 7 MW on each square metre, from a star like the Sun.
        "flux_limit_w_m2": 8.0e6,
        "ftl": {"rule": RULE["id"], "rating": TOP_C, "fuel_t_per_pc": round(PC_T, 6), "tank_t": tank, "fuel": "antimatter",
                "about": f"a corona projector (fictional): {TOP_C:.0f} times light, {tank / PC_T:.1f} parsecs on full flasks, lit within {START_RADII:.0f} radii of a star"},
    }


NAV_SHIPS = {
    f"{NS}.plated-carrier": nav_ship("Long Way Down", 68706.0, 99949.0, 1.02, 640, 9000.0),
    f"{NS}.racked-carrier": nav_ship("Heavy Weather", 175509.0, 271459.0, 1.5, 410, 30000.0),
}


def pack():
    return {
        "format": "sse.pack/2", "id": NS, "version": VERSION, "kind": ["universe"], "kernel_range": "^0.1", "licence": "CC-BY-4.0",
        "requires": [{"id": "sse.starship-parts", "range": "^0.1"}],
        "provides": {"other": {
            "introduction": INTRODUCTION,
            "about": {"label": "Discord Special: Corona carriers", "title": "Discord Special: Corona carriers", "fictional": True,
                      "text": "Ships for a star drive that has to be lit inside a star's corona and fed antimatter for two months afterwards. Two carriers that can make the dive, and three ships that ride with them.",
                      "note": "Our own shapes and names. Written by scripts/build-corona-carriers.py."},
            "ftl_rules": [RULE],
            "nav_ships": {"about": "The two star carriers for voyages. Their star drive runs on the corona rule, which is this setting's, not physics.", "ships": NAV_SHIPS},
            "palette": {"parts": parts()},
            "designs": list(build()),
        }},
    }


def main():
    text = json.dumps(pack(), indent=1, ensure_ascii=False) + "\n"
    if "--check" in sys.argv:
        if not OUT.exists() or OUT.read_text(encoding="utf-8") != text:
            raise SystemExit("stale: run python3 -I scripts/build-corona-carriers.py")
        return
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(text, encoding="utf-8")


if __name__ == "__main__":
    main()
