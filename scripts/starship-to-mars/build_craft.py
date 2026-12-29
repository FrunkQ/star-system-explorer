#!/usr/bin/env python3
"""The Starship to Mars craft pack (`store-packs/starship-to-mars-craft/`): SpaceX's published third Starship, a tanker
and a depot, a ship of our own made only for the Mars run, and the base their cargo becomes.

Unofficial. Every outline is ours, drawn from published lengths and widths; no logo, photograph or drawing of SpaceX's
is used. A figure's mark says where it comes from: `cited` is published or in GCAT, `authored` is our own guess.

The recipe maker is For All Mankind's (`scripts/for-all-mankind/build_craft.py`), so both packs build the same way.

Usage: python3 -I scripts/starship-to-mars/build_craft.py [--check]
"""
import math
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "for-all-mankind"))
import build_craft as made  # noqa: E402

ROOT = HERE.parent.parent
OUT = ROOT / "store-packs" / "starship-to-mars-craft"
NS = "fan.starship-to-mars-craft"
VERSION = "0.1.0"
CH4 = "methane-oxygen"

STEEL, DARK, TILE, WHITE, GREY, OCHRE = "#B9BCBE", "#4A4E53", "#1D1E21", "#D9D8D2", "#8A8E8D", "#B8792E"
BLANKET, PLAIN_WHITE = "blanket-white", "paint-white"  # the app's own materials: quilted insulation, and paint
SPACEX, GCAT, WIKI, GEAR = "spacex-starship", "gcat", "wikipedia-raptor", "nasa-eagle-1988"

R = 4.5
SHIP_L, BOOSTER_L, BELL_L = 52.1, 72.3, 1.5
BODY_L = SHIP_L - BELL_L
RING_L = 1.9
TANK_L = BOOSTER_L - BELL_L - RING_L

# The published ship, and what we take off or add to make one that never lands on Earth, tonnes.
DRY, TANKFUL = 120.0, 1600.0
OURS_OFF = {"three sea-level engines": 4.6, "flaps and the points a tower catches it by": 9.0}
MARS_HULL = round(DRY - sum(OURS_OFF.values()), 1)

# Legs. NASA's rule of thumb is 2% of the landed weight on the Moon and 4% on Earth (Eagle Engineering 1988, page 41).
# Mars pulls harder than the Moon and less than Earth, so its share is read off a straight line between the two.
G_MOON, G_MARS, G_EARTH = 1.62, 3.71, 9.81
GEAR_SHARE = 0.02 + 0.02 * (G_MARS - G_MOON) / (G_EARTH - G_MOON)
LEGS_N, LANDED = 6, DRY + 100.0


def leg_t(share, landed_t):
    """One leg's weight, when all of them are this share of all that lands, legs and all."""
    return round(share * landed_t / (1 - share) / LEGS_N, 2)


LEGS_T = round(LEGS_N * leg_t(GEAR_SHARE, LANDED), 1)
MARS_DRY = round(MARS_HULL + LEGS_T, 1)
MOON_HULL, MOON_BACK = 100.0, 130.0  # its hull; and what it must still have aboard at touchdown to get back up, tonnes
MOON_LANDED = MOON_HULL + 100.0 + MOON_BACK
MOON_DRY = round(MOON_HULL + LEGS_N * leg_t(0.02, MOON_LANDED), 1)

# The fourth Starship, announced and not yet flown: SpaceX's table of versions gives its lengths, tankfuls, engines, push
# and load. Its empty weights are ours: the third's, grown by its length, and three more engines on the ship.
V4_L, V4_BOOSTER_L, V4_TANKFUL, V4_BOOSTER_FULL, V4_CARGO = 61.0, 81.0, 2300.0, 4050.0, 200.0
V4_BODY_L, V4_TANK_L = V4_L - BELL_L, V4_BOOSTER_L - BELL_L - RING_L
V4_DRY, V4_BOOSTER_DRY = round(DRY * V4_L / SHIP_L + 3 * 1.5), round(220.0 * V4_BOOSTER_L / BOOSTER_L)
V4_SEA_TF = 10000 / 33  # a third-ship booster has 33 engines; how many this one has is not in the table
V4_VAC_TF = (2700 - 3 * V4_SEA_TF) / 6
V4_LEGS_T = round(LEGS_N * leg_t(GEAR_SHARE, V4_DRY + V4_CARGO), 1)

made.NS = NS
made.OWN = {"ship-body", "mars-ship-body", "depot-body", "booster-body", "hot-stage-ring", "heat-tiles", "flaps", "grid-fins", "cargo-door", "windows", "raptor-3-sea", "raptor-3-vacuum", "landing-leg-ship", "landing-leg-v4", "moon-leg", "lift", "filling-point", "ship-body-v4", "depot-body-v4", "lagging-v4", "booster-body-v4", "heat-tiles-v4", "flaps-v4", "cargo-door-v4", "raptor-sea-v4", "raptor-vacuum-v4", "lagging", "moon-ship-body", "landing-thrusters"}


def fig(v, unit, src, why, mark="cited", **k):
    return {"v": round(v, 6), "unit": unit, "src": src, "mark": mark, "why": why, **k}


def nose(length, tip_from, blunt=1.1):
    """The outline of a ship: straight sides, then a pointed arch closed by a round tip, `blunt` metres in radius."""
    n = length - tip_from
    k = n + 1.5  # the arch would come to its point a little beyond the round tip
    rho = (R * R + k * k) / (2 * R)
    out = [[0, 1], [tip_from / length, 1]]
    for left in [n * (1 - i / 9) for i in range(1, 9)] + [0.7, 0.35, 0.12, 0]:
        x = n - left
        arch = math.sqrt(rho * rho - x * x) + R - rho
        tip = math.sqrt(2 * blunt * left - left * left) if left < blunt else blunt
        out.append([round(1 - left / length, 5), round(max(0.02, (min(arch, tip) if left < blunt else arch) / R), 5)])
    out[-1][0] = 1
    return out


SHIP_LINE = nose(BODY_L, 33.5)
DEPOT_LINE = nose(BODY_L, 35.5, 2.4)  # blunter
V4_DEPOT_LINE = nose(V4_BODY_L, V4_BODY_L - BODY_L + 35.5, 2.4)
V4_LINE = nose(V4_BODY_L, V4_BODY_L - BODY_L + 33.5)


def width(line, at):
    for (a0, r0), (a1, r1) in zip(line, line[1:]):
        if a0 <= at <= a1:
            return r0 + (r1 - r0) * (at - a0) / (a1 - a0) if a1 > a0 else r1
    return line[-1][1]


def body(pid, name, length, line, dry, wet, about, more=None, year=2026):
    lines = ["propellant", "power"]
    return {"id": f"{NS}.{pid}", "name": name, "kind": "stage",
            "figures": {"dry_t": dry, "propellant_t": wet, **(more or {})},
            "points": [{"id": "front", "place": "front", "size_m": 9, "lines": lines, "at": [length, 0, 0], "facing": [1, 0, 0]},
                       {"id": "behind", "place": "behind", "size_m": 9, "lines": lines, "at": [0, 0, 0], "facing": [-1, 0, 0]},
                       {"id": "inside", "place": "bay", "size_m": 9, "lines": lines, "at": [length / 2, 0, 0], "facing": [1, 0, 0]}],
            "shape": {"hint": "lathe", "length_m": length, "radius_m": R, "profile": line, "shape_src": f"ours, to the published length and width: {about}"},
            "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "comes in one size"}, "mix": CH4, "year": year, "year_src": "first flown 22 May 2026" if year == 2026 else "announced with no date; the year is our guess"}


def fitted(pid, name, kind, solids, area, about, length=BODY_L):
    """Something laid over a body from end to end, drawn in the body's own frame."""
    return {"id": f"{NS}.{pid}", "name": name, "kind": kind, "figures": {"area_m2": fig(area, "m2", "geometry", "worked out from its outline", "derived")},
            "points": [{"id": "on", "place": "bay", "size_m": 9, "lines": [], "at": [length / 2, 0, 0], "facing": [1, 0, 0]}],
            "shape": {"hint": "box", "length_m": length, "radius_m": R, "span_m": 2 * R, "solids": solids, "shape_src": f"ours: {about}"},
            "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "fits the body it lies on"}, "year": 2026, "year_src": "first flown 22 May 2026"}


def tiles(pid="heat-tiles", line=SHIP_LINE, length=BODY_L):
    """Half the ship round, its belly side, a finger's width proud of the steel."""
    stations = []
    for a, r in line:
        r = r * 1.012
        ring = [[round(r * math.cos(math.radians(180 + 9 * i)), 5), round(r * math.sin(math.radians(180 + 9 * i)), 5)] for i in range(21)]
        stations.append({"at": a, "corners": ring})
    area = sum(math.pi * R * (r0 + r1) / 2 * (a1 - a0) * length for (a0, r0), (a1, r1) in zip(line, line[1:]))
    return fitted(pid, "Heat tiles, belly side", "shield", [{"stations": stations}], area, "the belly half of the hull, as the published ship is tiled", length)


def flaps(pid="flaps", length=BODY_L):
    """Two at the stern and two smaller ones by the nose."""
    def one(side, rows, z, thick=0.05):
        out = []
        for at, root, tip in rows:
            y0, y1 = sorted((side * root, side * tip))
            out.append({"at": round(at, 5), "corners": [[round(y0, 4), z - thick], [round(y1, 4), z - thick], [round(y1, 4), z + thick], [round(y0, 4), z + thick]]})
        return {"stations": out}
    aft = [(0.01, 0.97, 1.92), (0.14, 0.97, 1.92), (0.235, 0.97, 1.12)]
    fore = [(0.70, 0.93, 1.62), (0.76, 0.86, 1.55), (0.85, 0.6, 0.78)]
    area = 2 * R * R * 2 * 0.5 * (0.19 * 0.95 + 0.1 * 0.6) * length / R
    return fitted(pid, "Four flaps", "shell", [one(s, rows, z) for s in (1, -1) for rows, z in ((aft, -0.05), (fore, 0.12))], area, "two big flaps at the stern and two small ones by the nose", length)


def grid_fins(at=0.94, deep_m=0.7, reach_m=4.2, wide_m=3.4, length=TANK_L):
    """Three open grids standing out round the booster's top, the air going through them end to end."""
    def bar(turn, r0, r1, t0, t1):
        c, k = math.cos(math.radians(turn)), math.sin(math.radians(turn))
        ring = [[round((r * c - t * k) / R, 5), round((r * k + t * c) / R, 5)] for r, t in ((r0, t0), (r1, t0), (r1, t1), (r0, t1))]
        return {"stations": [{"at": round(at + d * deep_m / 2 / length, 5), "corners": ring} for d in (-1, 1)]}
    root, half, thin = R * 0.99, wide_m / 2, 0.09
    out = []
    for turn in (0, 90, 180):
        for i in range(5):
            t = -half + wide_m * i / 4
            out.append(bar(turn, root, R + reach_m, t - thin, t + thin))
        for i in range(1, 6):
            r = R + reach_m * i / 5
            out.append(bar(turn, r - thin, r + thin, -half, half))
    return fitted("grid-fins", "Three grid fins", "shell", out, 3 * reach_m * wide_m, "three big fins, as the third version has", length)


def patch(at0, at1, y, tone, z0=0.0, line=SHIP_LINE):
    """A panel on the ship's back."""
    out = []
    for at in (at0, at1):
        r = width(line, at) * 1.015
        out.append({"at": at, "corners": [[-y, z0], [y, z0], [y, round(math.sqrt(max(r * r - y * y, 0.01)), 5)], [0.0, round(r, 5)], [-y, round(math.sqrt(max(r * r - y * y, 0.01)), 5)]]})
    return {"tone": tone, "stations": out}


def engine(pid, name, length, radius, sea, vac, isp_sea, isp_vac, thrust_why, sea_why="250 tonnes of push at sea level"):
    g = 9.80665e-3
    figures = {"thrust_n": fig(vac, "N", GCAT if "GCAT" in thrust_why else SPACEX, thrust_why, "cited" if sea is None and "GCAT" in thrust_why else "derived"),
               "exhaust_km_s": fig(isp_vac * g, "km s-1", WIKI, f"{isp_vac} s with no air round it; SpaceX has not published the figure for this engine", check="unverified")}
    if sea is not None:
        figures["thrust_sea_n"] = fig(sea, "N", SPACEX, sea_why)
        figures["exhaust_sea_km_s"] = fig(isp_sea * g, "km s-1", WIKI, f"{isp_sea} s at sea level; SpaceX has not published the figure for this engine", check="unverified")
    return {"id": f"{NS}.{pid}", "name": name, "kind": "engine", "figures": figures,
            "points": [{"id": "mount", "place": "front", "size_m": 1.0, "lines": ["propellant", "power"], "at": [length, 0, 0], "facing": [1, 0, 0]}],
            "shape": {"hint": "lathe", "length_m": length, "radius_m": radius, "profile": [[0, 1], [0.86, 0.4], [1, 0.4]], "shape_src": "ours: only the part of the bell that shows below the skirt"},
            "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "comes in one size"}, "mix": CH4, "energy_from": "fuel", "year": 2026, "year_src": "first flown 22 May 2026"}


LEG_L, LEG_ROOT = 6.2, 3.2  # its height, and how far up the hull it is hinged: its foot stands 1.5 m below the bells
HULL_IN = -1.0  # a part on a hull is drawn from a radius (1 m here) out from the skin


def leg(pid, name, out_m, pad_m, splay, share, landed_t, why, year):
    """A leg hinged on the hull: a beam out to a wide foot, two struts running back up to the hull, and the foot. It stands
    below the engine bells when it is down and folds up flat against the hull in flight. `out_m`: how far out from the
    skin its foot stands; `splay`: how far to each side its struts meet the hull. Its own +y is the way out."""
    foot_y = HULL_IN + out_m

    def beam(rows):
        return {"stations": [{"at": at, "corners": [[round(y + a * w, 4), round(z + b * w, 4)] for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]} for at, y, z, w in rows]}
    foot = [[round(foot_y + pad_m * math.cos(math.radians(45 * i + 22.5)), 4), round(pad_m * math.sin(math.radians(45 * i + 22.5)), 4)] for i in range(8)]
    solids = [{"stations": [{"at": 0, "corners": foot}, {"at": 0.04, "corners": foot}]}, beam([(0.04, foot_y, 0, 0.2), (1, HULL_IN + 0.1, 0, 0.32)])]
    solids += [beam([(0.06, foot_y, 0.15 * k, 0.12), (0.78, HULL_IN + 0.05, splay * k, 0.15)]) for k in (-1, 1)]
    fold = 180 - math.degrees(math.atan2(out_m - 0.1, LEG_L))
    return {"id": f"{NS}.{pid}", "name": name, "kind": "legs", "alone": False,
            "figures": {"reach_m": fig(LEG_L, "m", "geometry", "its height when it is down", "derived"),
                        "mass_kg": fig(leg_t(share, landed_t) * 1000, "kg", GEAR, f"one of {LEGS_N}, together {100 * share:.1f}% of the {landed_t:.0f} t and legs that land: {why}. SpaceX has published no weight", "derived")},
            "points": [{"id": "root", "place": "hull", "size_m": 0.8, "lines": [], "at": [LEG_L, 0, 0], "facing": [0, -1, 0]}],
            "shape": {"hint": "box", "length_m": LEG_L, "radius_m": 1.0, "span_m": 2.0, "solids": solids, "shape_src": "ours, after the splayed legs and wide feet of the published pictures; clear of the engine bells"},
            "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "comes in one size"},
            "motion": {"kind": "hinge", "axis": [0, 0, 1], "at": [LEG_L, HULL_IN + 0.1, 0], "poses": {"down": 0, "folded": -round(fold, 1)}}, "year": year, "year_src": "our guess"}


def legs_parts():
    rule = "NASA's rule is 2% on the Moon and 4% on Earth, and Mars is read off a line between by its pull"
    return [leg("landing-leg-ship", "Ship's landing leg", 3.0, 0.85, 1.3, GEAR_SHARE, LANDED, rule, 2028),
            leg("landing-leg-v4", "Landing leg for the fourth ship", 3.4, 1.0, 1.5, GEAR_SHARE, V4_DRY + V4_CARGO, rule, 2032),
            leg("moon-leg", "Moon lander's splayed leg", 4.6, 1.3, 1.9, 0.02, MOON_LANDED, "NASA's rule for the Moon is 2%", 2028)]


# The ring of small engines that set the Moon lander down: where, how many, and how hard they push. SpaceX and NASA have
# said there is such a ring and no more. Its place and number follow the published pictures; its push is ours, enough to
# hold twice what the lander weighs on the Moon at touchdown.
RING_AT, RING_N = 0.60, 24
RING_PUSH_N = round(2 * MOON_LANDED * 1000 * G_MOON / RING_N, -3)


def landing_thrusters():
    """The ring itself, drawn as mouths standing out of the hull."""
    out = []
    for i in range(RING_N):
        a = math.radians(360 / RING_N * i + 7.5)
        c, k = math.cos(a), math.sin(a)
        rings = []
        for at, out_r, w in ((RING_AT - 0.008, 1.05, 0.06), (RING_AT + 0.008, 1.015, 0.04)):
            rings.append({"at": at, "corners": [[round(q * c - t * k, 4), round(q * k + t * c, 4)] for q, t in ((0.97, -w), (out_r, -w), (out_r, w), (0.97, w))]})
        out.append({"tone": "dark", "stations": rings})
    return fitted("landing-thrusters", "Landing engines, a ring of 24", "shell", out, 6.0,
                  f"a ring of small engines part way up, as the published pictures show; it stands {RING_AT * BODY_L + LEG_L - LEG_ROOT:.0f} m over the ground, and our guess is {RING_PUSH_N / 1000:.0f} kN each")


def lift():
    """The way down from the cabin: a door high on its side, two rails down the hull and a cage at the foot of them."""
    def slab(at0, at1, y0, y1, z0, z1, tone):
        ring = [[round(y / R, 4), round(z / R, 4)] for y, z in ((y0, z0), (y1, z0), (y1, z1), (y0, z1))]
        return {"tone": tone, "stations": [{"at": a, "corners": ring} for a in (at0, at1)]}
    out = [slab(0.665, 0.735, -1.3, 1.3, 4.0, 4.56, "dark"), slab(0.658, 0.665, -1.5, 1.5, 4.0, 6.2, "trim"), slab(0.0, 0.05, -1.1, 1.1, 4.7, 6.2, "trim")]
    out += [slab(0.0, 0.66, y - 0.08, y + 0.08, 4.3, 4.68, "trim") for y in (-1.1, 1.1)]
    return fitted("lift", "Lift and its door", "shell", out, 40.0, "a door, rails and a cage, as the published pictures show")


def filling_point():
    """Where two ships are joined to pour propellant across: a collar standing a little out from the hull."""
    collar = [[-0.8, -1.3], [0.8, -1.3], [0.8, 1.0], [-0.8, 1.0]]
    return {"id": f"{NS}.filling-point", "name": "Filling point", "kind": "shell", "alone": False, "figures": {"area_m2": fig(1.5, "m2", "geometry", "worked out from its outline", "derived")},
            "points": [{"id": "root", "place": "hull", "size_m": 0.8, "lines": ["propellant"], "at": [0.4, 0, 0], "facing": [0, 0, -1]}],
            "shape": {"hint": "box", "length_m": 0.8, "radius_m": 0.4, "span_m": 0.8, "solids": [{"tone": "dark", "stations": [{"at": a, "corners": collar} for a in (0, 1)]}],
                      "shape_src": "ours: the published picture shows ships side by side, joined at points along their length"},
            "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "comes in one size"}, "year": 2027, "year_src": "our guess"}


def lagging(pid="lagging", over=DEPOT_LINE, length=BODY_L, first=0.075):
    """White insulation over the whole ship from its tail to its nose, a hand's width deep; the tail is left dark."""
    line = [[0, 0.9], [first, 0.9], [first + 0.001, 1.0], [first + 0.004, 1.018], *[[a, round(min(1.018, q * 1.018 + 0.004), 4)] for a, q in over if a > first + 0.004]]
    area = sum(math.pi * R * (r0 + r1) * (a1 - a0) * length for (a0, r0), (a1, r1) in zip(line[3:], line[4:]))
    return {"id": f"{NS}.{pid}", "name": "White insulation", "kind": "shell", "figures": {"area_m2": fig(area, "m2", "geometry", "worked out from its outline", "derived")},
            "points": [{"id": "on", "place": "bay", "size_m": 9, "lines": [], "at": [length / 2, 0, 0], "facing": [1, 0, 0]}],
            "shape": {"hint": "lathe", "length_m": length, "radius_m": R, "profile": line, "shape_src": "ours, after SpaceX's published picture of a depot: smooth and white, with a dark tail"},
            "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "fits the body it lies on"}, "year": 2028, "year_src": "our guess"}


def parts():
    full = fig(TANKFUL, "t", SPACEX, "the ship's published tankful")
    dry = fig(DRY, "t", GCAT, "GCAT's weight for the third ship with its tanks empty; it varies by ship, and SpaceX has not published one")
    ours = "; ".join(f"less {t} t: {w}" for w, t in OURS_OFF.items())
    ring = {"id": f"{NS}.hot-stage-ring", "name": "Hot-staging ring", "kind": "shell", "figures": {"area_m2": fig(2 * math.pi * R * RING_L, "m2", "geometry", "round the ring", "derived")},
            "points": [{"id": "front", "place": "front", "size_m": 9, "lines": [], "at": [RING_L, 0, 0], "facing": [1, 0, 0]}, {"id": "behind", "place": "behind", "size_m": 9, "lines": [], "at": [0, 0, 0], "facing": [-1, 0, 0]}],
            "shape": {"hint": "lathe", "length_m": RING_L, "radius_m": R, "profile": [[0, 1], [1, 1]], "look": "open", "shape_src": "ours: an open ring, so the ship can light its engines before it lets go"},
            "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "comes in one size"}, "year": 2026, "year_src": "first flown 22 May 2026"}
    return [
        body("ship-body", "Starship V3 hull and tanks", BODY_L, SHIP_LINE, dry, full, "straight sides and a pointed nose"),
        body("mars-ship-body", "Mars-only ship hull and tanks", BODY_L, SHIP_LINE, fig(MARS_HULL, "t", "ours", f"our guess, from the published ship's {DRY:.0f} t: {ours}; its legs are weighed by themselves", "authored"),
             fig(TANKFUL, "t", "ours", "our guess: the same tanks as the published ship", "authored"), "the published ship's hull"),
        body("depot-body", "Depot hull and tanks", BODY_L, DEPOT_LINE, fig(100.0, "t", "ours", "our guess: a ship with no tiles, no flaps and no cargo bay, and more insulation", "authored"),
             fig(TANKFUL, "t", "ours", "our guess: one ship's tankful", "authored"), "a ship's hull with nothing on it for coming home"),
        body("moon-ship-body", "Moon lander hull and tanks", BODY_L, SHIP_LINE, fig(MOON_HULL, "t", "ours", "our guess: the published ship with no tiles, flaps or catch points, and a cabin; SpaceX and NASA have not published its weight", "authored"),
             fig(TANKFUL, "t", "ours", "our guess: the same tanks as the published ship", "authored"), "the published ship's hull"),
        body("booster-body", "Super Heavy V3 hull and tanks", TANK_L, [[0, 1], [1, 1]], fig(220.0, "t", GCAT, "GCAT's weight for the third booster, empty"), fig(3650.0, "t", SPACEX, "the booster's published tankful"), "a plain tube"),
        ring, tiles(), flaps(), grid_fins(), *legs_parts(), landing_thrusters(), lagging(), lift(), filling_point(),
        body("ship-body-v4", "Starship V4 hull and tanks", V4_BODY_L, V4_LINE, fig(V4_DRY, "t", "ours", "our guess: the third ship's weight grown by its length, and three more engines", "authored"),
             fig(V4_TANKFUL, "t", SPACEX, "announced, in SpaceX's table of versions"), "the third ship's, made longer", year=2032),
        body("depot-body-v4", "Depot hull and tanks, fourth ship's size", V4_BODY_L, V4_DEPOT_LINE, fig(round(100 * V4_L / SHIP_L), "t", "ours", "our guess: the smaller depot's weight, grown by its length", "authored"),
             fig(V4_TANKFUL, "t", "ours", "our guess: one ship's tankful", "authored"), "a ship's hull with nothing on it for coming home", year=2032),
        lagging("lagging-v4", V4_DEPOT_LINE, V4_BODY_L),
        body("booster-body-v4", "Super Heavy V4 hull and tanks", V4_TANK_L, [[0, 1], [1, 1]], fig(V4_BOOSTER_DRY, "t", "ours", "our guess: the third booster's weight grown by its length", "authored"),
             fig(V4_BOOSTER_FULL, "t", SPACEX, "announced, in SpaceX's table of versions"), "a plain tube", year=2032),
        tiles("heat-tiles-v4", V4_LINE, V4_BODY_L), flaps("flaps-v4", V4_BODY_L), fitted("cargo-door-v4", "Cargo door", "shell", [patch(0.62, 0.8, 0.42, "trim", line=V4_LINE)], 70.0, "a door on its back, under the nose", V4_BODY_L),
        engine("raptor-sea-v4", "Raptor for the fourth ship, sea level", BELL_L, 0.65, V4_SEA_TF * 9806.65, V4_SEA_TF * 9806.65 * 350 / 327, 327, 350, "the booster's announced 10,000 t of push shared among 33 engines, raised as there is no air round it", "the booster's announced 10,000 t of push shared among 33 engines; the number of engines is our guess"),
        engine("raptor-vacuum-v4", "Raptor for the fourth ship, vacuum", BELL_L, 1.15, None, V4_VAC_TF * 9806.65, None, 380, "what is left of the ship's announced 2,700 t of push after its three sea-level engines, shared among six"),
        fitted("cargo-door", "Cargo door", "shell", [patch(0.62, 0.8, 0.42, "trim")], 60.0, "a door on its back, under the nose"),
        fitted("windows", "Cabin windows", "shell", [patch(a, a + 0.018, 0.3, "dark") for a in (0.74, 0.79, 0.84)], 12.0, "three rows under the nose; the published pictures show a big window, and ours are plain"),
        engine("raptor-3-sea", "Raptor 3, sea level", BELL_L, 0.65, 250e3 * 9.80665, 250e3 * 9.80665 * 350 / 327, 327, 350, "its sea-level push, raised as its exhaust speeds up with no air round it"),
        engine("raptor-3-vacuum", "Raptor 3, vacuum", BELL_L, 1.15, None, 2.5e6, None, 380, "GCAT's figure for the engine with the wide bell"),
    ]


# --- the ships ------------------------------------------------------------------------------------------------------

class Ship(made.Build):
    def cluster(self, key, part, on, n, ring, start=0.0):
        self.around(key, part, on, n, start=start, place="behind", ring_m=ring, mass_in=on, paint=DARK)

    def over(self, key, part, on, paint):
        self.put(key, part, "bay", on, paint=paint, mass_in=on)


def upper(s, key="s1", hull="ship-body", place="front", on=None, sea=3, vac=3, tiles=True, wings=True, cargo=True, cabin=False, legs=None, filling=False, v="", paint=STEEL):
    """One ship: its hull, its engines and what is laid over it."""
    s.put(key, hull, place, on, paint=paint)
    s.last = key
    length = V4_BODY_L if v else BODY_L
    if sea:
        s.cluster(f"{key}-sea", "raptor-sea-v4" if v else "raptor-3-sea", key, sea, 1.05)
    s.cluster(f"{key}-vacuum", "raptor-vacuum-v4" if v else "raptor-3-vacuum", key, vac, 3.2 if vac == 6 else 3.05, 45.0 if vac == 4 else 60.0)
    if tiles:
        s.over(f"{key}-tiles", f"heat-tiles{v}", key, TILE)
    if wings:
        s.over(f"{key}-flaps", f"flaps{v}", key, DARK)
    if cargo:
        s.over(f"{key}-door", f"cargo-door{v}", key, GREY)
    if cabin:
        s.over(f"{key}-windows", "windows", key, TILE)
    if legs:
        s.around("leg", legs, key, LEGS_N, start=30, along=round((LEG_ROOT - LEG_L / 2) / length, 4), paint=PLAIN_WHITE if legs == "moon-leg" else DARK)
    if filling:
        for i, along in enumerate((0.12, 0.34, 0.56)):
            s.put(f"{key}-filling-{i + 1}", "filling-point", "hull", key, along=along, clock_deg=0, sym=f"{key}-filling", mass_in=key, paint=DARK)
    return s


def booster(s, key="s1", v=""):
    raptor = "raptor-sea-v4" if v else "raptor-3-sea"
    s.put(key, f"booster-body{v}", paint=STEEL)
    s.cluster(f"{key}-inner", raptor, key, 3, 0.85)
    s.cluster(f"{key}-middle", raptor, key, 10, 2.35)
    s.cluster(f"{key}-outer", raptor, key, 20, 3.8)
    s.put("ring", "hot-stage-ring", "front", key, paint=DARK, mass_in=key)
    s.over("fins", "grid-fins", key, DARK)
    s.last = "ring"
    return s


def ship(slug, name, about, crew=0, cargo=0.0, year=2026):
    return Ship(slug, name, "ship", year, about, crew, cargo, (CH4,))


def ships():
    v3 = "SpaceX's published third Starship: 52 m of steel, 1,600 t of methane and oxygen, three engines for thick air and three for none."
    v4 = "The fourth Starship, announced and not yet flown: 61 m long, 2,300 t of methane and oxygen, three engines for thick air and six for none. Its lengths, tankful and push are SpaceX's; its empty weight is our guess."
    out = [
        upper(ship("ship", "Starship V3, cargo", f"{v3} Carries 100 t, comes in belly first, and is caught by its tower.", 0, 100.0)),
        upper(ship("ship-crew", "Starship V3, crew", f"{v3} Fitted out for people. SpaceX says up to 100 in time; the first crews here are our own guess.", 12, 60.0, 2031), cabin=True),
        upper(ship("tanker", "Starship V3 tanker", "The published ship with no cargo bay and no windows: SpaceX has said tankers are much the same ship. It takes up 100 t of spare propellant, passes it on, and comes home to do it again.", 0, 0.0, 2027), cargo=False),
        upper(ship("mars-cargo", "Starship V3 for Mars, cargo, on legs", f"{v3} There is no tower to catch it on Mars, so this one stands on legs; it keeps its heat tiles, which Mars's air calls for. SpaceX has said ships will have legs for the Moon and Mars but has shown none, and that the very first may do without: their shape is our guess.", 0, 100.0, 2028), legs="landing-leg-ship"),
        upper(ship("mars-crew", "Starship V3 for Mars, crew, on legs", f"{v3} Fitted out for people, with legs to stand on Mars and tiles for its air. SpaceX says up to 100 people in time; the first crews here are our own guess.", 12, 60.0, 2031), cabin=True, legs="landing-leg-ship"),
        upper(ship("moon-lander", "Starship Moon lander", "The ship NASA has ordered to land its Artemis crews on the Moon. With no air there it needs no heat tiles and no flaps; it stands on splayed legs, a lift brings its crew down from the cabin, and a ring of small engines high on its side sets it down so the big ones do not dig a hole. "
                   "NASA and SpaceX have published that much and its 52 m; its weight, and the push of its landing engines, are our guess.", 2, 100.0, 2028), hull="moon-ship-body", sea=3, tiles=False, wings=False, cabin=True, legs="moon-leg", paint=PLAIN_WHITE),
        upper(ship("depot", "Orbital depot", f"A ship that stays in orbit as a tank, filled by tankers and emptied by ships going to Mars. It never comes home, so it has no heat tiles and no flaps; it is wrapped in smooth white insulation instead, which is what keeps its fuel from boiling away. SpaceX has published a picture of one, white with a dark tail, lying beside the ship it fills; the shape here is ours, after it, and its weight is our guess.", 0, 0.0, 2028), hull="depot-body", tiles=False, wings=False, cargo=False, filling=True, paint=TILE),
        upper(ship("depot-v4", "Orbital depot, fourth ship's size", "The white depot again, as long as the fourth Starship and holding 2,300 t. Nobody has announced one: it is our guess.", 0, 0.0, 2032), hull="depot-body-v4", vac=6, v="-v4", tiles=False, wings=False, cargo=False, filling=True, paint=TILE),
        upper(ship("ship-v4", "Starship V4, cargo", f"{v4} It carries 200 t to orbit, twice the third's, and is caught by its tower.", 0, V4_CARGO, 2032), hull="ship-body-v4", vac=6, v="-v4"),
        upper(ship("tanker-v4", "Starship V4 tanker", f"{v4} As a tanker it takes up 200 t at a time, so half as many flights fill the same depot.", 0, 0.0, 2032), hull="ship-body-v4", vac=6, cargo=False, v="-v4"),
        upper(ship("mars-cargo-v4", "Starship V4 for Mars, cargo, on legs", f"{v4} On legs, with 200 t for Mars. That it goes to Mars, and when, is our guess.", 0, V4_CARGO, 2032), hull="ship-body-v4", vac=6, v="-v4", legs="landing-leg-v4"),
    ]
    by = {s.slug: s for s in out}
    by["depot"].over("lagging", "lagging", "s1", BLANKET)
    by["depot-v4"].over("lagging", "lagging-v4", "s1", BLANKET)
    by["moon-lander"].over("thrusters", "landing-thrusters", "s1", GREY)
    by["moon-lander"].over("lift", "lift", "s1", GREY)
    ours = ship("mars-ship", "Mars-only ship (our design)", f"Our own idea of a ship that never lands on Earth: every engine has the wide bell that suits Mars's thin air, and it has legs, and no flaps or catch points. {MARS_DRY:.0f} t empty, legs and all, against {DRY + LEGS_T:.0f} t for the published ship on the same legs. "
                "Nobody has published such a ship; it is here to show what leaving Earth's landing out would save. It has four engines where the fourth Starship has nine, because it never has to lift 2,300 t of propellant off a booster: with its tanks filled on Mars to go home, four push over three times its weight there, and it can land on three.", 0, 100.0, 2031)
    out.append(upper(ours, hull="mars-ship-body", sea=0, vac=4, wings=False, legs="landing-leg-ship"))
    alone = ship("booster", "Super Heavy V3", "The published booster: 33 engines, 3,650 t of propellant, and back at its pad in minutes, caught in the air by its tower.")
    out.append(booster(alone))
    for slug, name, about, k in (("stack", "Starship V3 on its booster", "The whole rocket, 124 m tall, as it stands on its pad.", {}),
                                 ("tanker-stack", "Tanker on its booster", "A tanker ready to go, as it stands on its pad.", {"cargo": False})):
        s = booster(ship(slug, name, about, 0, 0.0))
        out.append(upper(s, "s2", place="front", on="ring", **k))
    s = booster(ship("booster-v4", "Super Heavy V4", "The fourth Starship's booster, announced and not yet flown: 81 m, 4,050 t of propellant and 10,000 t of push. That it has 33 engines is our guess.", 0, 0.0, 2032), v="-v4")
    out.append(s)
    s = booster(ship("stack-v4", "Starship V4 on its booster", "The whole fourth Starship, 142 m tall, as it would stand on its pad.", 0, 0.0, 2032), v="-v4")
    out.append(upper(s, "s2", hull="ship-body-v4", place="front", on="ring", vac=6, v="-v4"))
    return out


# How each comes down: what it weighs without propellant, what is left for the landing, and how many engines it lands on.
PAINTED = {"depot", "depot-v4", "moon-lander"}  # white; every other ship is bare stainless steel, as the published one is
BARE = {"bands": [], "number": None, "soot_m": 0, "wear": 0, "fittings": False}  # a new hull: no stripe, number, soot, knocks or made-up hatches
LANDS = {"ship": (DRY + 100.0, 60.0, 3, "sea"), "ship-crew": (DRY + 60.0, 44.0, 3, "sea"), "tanker": (DRY, 30.0, 3, "sea"), "mars-ship": (MARS_DRY + 100.0, 57.0, 3, "vacuum"),
         "mars-cargo": (DRY + LEGS_T + 100.0, 62.0, 3, "sea"), "mars-crew": (DRY + LEGS_T + 60.0, 46.0, 3, "sea"),
         "moon-lander": (MOON_DRY + 100.0, 330.0, 3, "moon"), "ship-v4": (V4_DRY + V4_CARGO, 100.0, 3, "v4"),
         "tanker-v4": (V4_DRY, 38.0, 3, "v4"), "mars-cargo-v4": (V4_DRY + V4_LEGS_T + V4_CARGO, 105.0, 6, "v4 both")}
# On legs: folded for the way there, down to land.
LEGGED = ("mars-cargo-v4", "mars-cargo", "mars-crew", "moon-lander", "mars-ship")


def legs_states():
    keys = [f"leg-{i + 1}" for i in range(LEGS_N)]
    return [{"id": "flying", "name": "Legs folded", "poses": {k: "folded" for k in keys}, "to": [{"state": "standing", "s": 20}]},
            {"id": "standing", "name": "Legs down", "poses": {k: "down" for k in keys}, "to": [{"state": "flying", "s": 20}]}]


def lander(name, empty, left, engines, kind):
    """It falls on its belly, steers by rolling, and turns onto its tail as its engines light. The belly's size is worked
    out from the model; how it meets the air is our own estimate, as nobody has published it."""
    thrust, isp = (250e3 * 9.80665 * 350 / 327, 350.0) if kind == "sea" else (V4_SEA_TF * 9806.65 * 350 / 327, 350.0) if kind[:2] == "v4" else (2.5e6, 380.0)
    long = V4_L / SHIP_L if kind[:2] == "v4" else 1.0
    flaps_m2 = 70.0 if kind in ("sea", "v4", "v4 both") else 0.0
    push = engines * thrust
    if kind == "v4 both":  # with 200 t aboard its three thick-air engines are too weak: it takes three of the others too
        push = 3 * (thrust + V4_VAC_TF * 9806.65)
        isp = push / (3 * thrust / 350.0 + 3 * V4_VAC_TF * 9806.65 / 380.0)
    sea = {"thrust_n": push, "isp_s": isp, "vacuum_thrust_n": push, "vacuum_isp_s": isp}
    if kind == "moon":  # no air to fall through: engines all the way down from a low orbit
        return {"name": name, "mass_kg": round((empty + left) * 1000), "area_m2": round(math.pi * R * R, 1), "cd": 1.0, "nose_radius_m": R, "engine": {**{k: round(v, 1) for k, v in sea.items()}, "propellant_kg": left * 1000}, "g_limit": 6.0, "touchdown_m_s": 3.0,
                "sets_down_on": {"from_m": 100.0, "n": RING_N, "thrust_n": RING_PUSH_N, "up_m": round(RING_AT * BODY_L + LEG_L - LEG_ROOT, 1), "out_m": round(R * 1.03, 2), "mouth_m": 0.25}}
    return {"name": name, "mass_kg": round((empty + left) * 1000), "area_m2": round((430.0 + flaps_m2) * long, 1), "cd": 1.5, "nose_radius_m": R, "engine": {**{k: round(v, 1) for k, v in sea.items()}, "propellant_kg": left * 1000},
            "heat_limit_w_cm2": 150.0, "g_limit": 6.0, "touchdown_m_s": 3.0, "lift_to_drag": 0.35, "steered": True, "flip": {"s": 6.0, "area_m2": round(math.pi * R * R, 1), "cd": 1.0}}


# --- the base -------------------------------------------------------------------------------------------------------

def base():
    """The first base, a layout of our own: fuel works first, then rooms for people."""
    b = made.Base("arcadia-base", "Arcadia base", "site", 2034, "Our own guess at the first base, on the ice of Arcadia Planitia. It begins as a fuel works with nobody there: SpaceX has published the aim, to make the fuel for the trip home from Mars's own ice and air, but no plan of the place.",
                  52, day="2029-08-15", style="prefab", cover=0.0)
    b.room("works-hub", "room-plant", 0, 0, 0, GREY, why="our layout: where Mars air, water and power meet to make methane and oxygen")
    b.room("pumps", "works-compressors", 5, 0, 0, GREY, why="our layout: draws in and squeezes the thin air")
    b.room("splitter", "works-rack", -3, 0, 0, GREY, why="our layout: splits water and makes methane")
    b.room("well", "works-wellhead", -8, 1, 0, GREY, why="our layout: melts buried ice and pumps it up; 370 t of it for one ship's fuel")
    for i in range(4):
        b.room(f"tank-{i + 1}", "room-tank", 0 + 3 * i, 8, 0, WHITE, why="our layout: liquid oxygen and methane, kept cold")
    for i in range(8):
        b.room(f"reactor-{i + 1}", "room-reactor", 34 + 4 * (i % 4), -14 - 5 * (i // 4), 0, GREY, why="our layout: about 1,000 kW between them, as twenty-five of the 40 kW reactors NASA plans for the Moon would give")
    b.on("2031-08-20")
    b.room("way", "room-passage-4", -3, 9, 0, WHITE, why="our guess: the first people, August 2031")
    b.room("command", "room-command", -6, 9, 90, WHITE)
    b.room("lock", "room-airlock", -3, 13, 0, GREY)
    b.room("quarters-1", "room-quarters", -6, 13, 90, WHITE)
    b.room("mess", "room-mess", -2, 13, 0, WHITE)
    b.room("greenhouse-1", "room-greenhouse", 2, 13, 0, WHITE)
    b.room("lab", "room-lab", 6, 13, 0, WHITE)
    b.room("garage", "room-garage", 10, 13, 0, OCHRE)
    b.on("2034-02-10")
    for i in range(3):
        b.room(f"quarters-{i + 2}", "room-quarters", -10 - 4 * i, 13, 0, WHITE, why="our guess: once the third fleet has landed, early 2034")
        b.room(f"greenhouse-{i + 2}", "room-greenhouse", 2 + 4 * i, 18, 0, WHITE)
    b.room("medbay", "room-medbay", -2, 18, 0, WHITE)
    b.room("workshop", "room-workshop", -6, 18, 0, OCHRE)
    b.fuels = [CH4]
    return b


NOTICE = ("Unofficial and free, made by fans of the idea. Not affiliated with, or endorsed by, SpaceX, NASA or anyone else named. The names belong to their owners. "
          "No SpaceX logos, photographs, video or drawings are used: every model here is our own.")
CREDITS = [
    "Lengths, tankfuls, pushes and loads: SpaceX's own Starship and Mars pages, https://www.spacex.com/vehicles/starship and https://www.spacex.com/humanspaceflight/mars (read 27 Dec 2026; facts only).",
    "Empty weights and the vacuum engine's push: GCAT, Jonathan C. McDowell, https://planet4589.org/space/gcat/ , CC BY 4.0.",
    "Exhaust speeds: as listed by Wikipedia, https://en.wikipedia.org/wiki/SpaceX_Raptor (read 27 Dec 2026); SpaceX has not published them for this engine.",
    "The fourth Starship's lengths, tankfuls, engines, push and load: SpaceX's table of versions, as shown in December 2026 (facts only). The Moon lander's and the depot's shapes are drawn by us after published pictures.",
    "Landing gear at 2% of the landed weight on the Moon and 4% on Earth: Eagle Engineering 1988, Spacecraft Mass Estimation, Relationships, and Engine Data, page 41, https://ntrs.nasa.gov/citations/19880020452 .",
    "Power and gear to make fuel on Mars: Oleson, Kleinhenz and Johnson 2024, Kiloton Class ISRU Systems for LO2/LCH4 Propellant Production on the Mars Surface, NASA, https://ntrs.nasa.gov/citations/20230017069 .",
]


def build():
    made.sizes()
    site = base()
    designs = [{**s.design(), **({"lander": lander(s.name, *LANDS[s.slug])} if s.slug in LANDS else {}), "look": {**BARE, **({} if s.slug in PAINTED else {"plate": "steel-bare"})}, **({"states": legs_states()} if s.slug in LEGGED else {})} for s in ships()]
    designs += [site.design("fuel-works", "Mars fuel works", "The fuel works by itself, before anybody comes: pumps, a well into the ice, tanks and reactors.", "2029-08-15", 2029, 0),
                site.design("arcadia-base-2031", "Arcadia base, 2031", day="2031-08-20", year=2031, crew=12), site.design("arcadia-base-2034", "Arcadia base, 2034", year=2034, crew=52)]
    files = {f"builds/{site.slug}.json": made.dump(own_sources(site.assembly()))}
    pack = {
        "format": "sse.pack/2", "id": NS, "version": VERSION, "kind": ["universe"], "kernel_range": "^0.1", "requires": [], "licence": "CC-BY-4.0",
        "provides": {"other": {
            "about": {"label": "Starship to Mars: craft", "title": "Starship to Mars: craft",
                      "text": "An unofficial pack: the published third Starship and its booster as Shipyard models, with a tanker, an orbital depot, a Mars base that makes its own fuel, and a ship of our own made only for the Mars run, to set beside the real one. "
                              "Load it alone to look inside and fly them, or with the Starship to Mars timeline to see them do it.",
                      "fictional": False, "note": "Written by scripts/starship-to-mars/build_craft.py. A figure marked cited is published; authored is our own guess."},
            "notice": {"text": NOTICE}, "credits": CREDITS, "files": {"builds": "builds/"}, "builds": {"assemblies": sorted(files)},
            "palette": {"parts": parts()}, "designs": designs,
        }},
    }
    return {"pack.json": made.dump(pack), **files}


def own_sources(doc):
    doc["sources"] = {"ours": "Our own guess: nobody has published a plan of the base"}
    for e in doc["elements"]:
        e["src"] = "ours"
        if e["why"].startswith("our layout; the show"):
            e["why"] = "our guess"
    return doc


def main():
    files = build()
    if "--check" in sys.argv:
        held = {p.relative_to(OUT).as_posix() for p in OUT.rglob("*.json")} if OUT.exists() else set()
        if held != set(files) or any((OUT / f).read_text(encoding="utf-8") != t for f, t in files.items()):
            raise SystemExit("stale: run python3 -I scripts/starship-to-mars/build_craft.py")
        return
    for f, t in files.items():
        (OUT / f).parent.mkdir(parents=True, exist_ok=True)
        (OUT / f).write_text(t, encoding="utf-8")


if __name__ == "__main__":
    main()
