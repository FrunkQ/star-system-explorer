#!/usr/bin/env python3
"""The Blake's 7 fan pack (`store-packs/blakes-7/pack.json`): the Liberator, the London, the Scorpio, the Federation's
pursuit ship and its Space Command, built from the Shipyard's own parts and parts with shapes of their own.

Unofficial and free. The programme gives no figures that we could find for any of them, so sizes are fans' or ours, and
weights, pushes and fuel are ours; each says so. Shapes follow pictures of the television models and of builders' models:
the Liberator's green ball is halved by one pointed band of hull, and her three pods are plain astern.

Usage: python3 -I scripts/build-blakes-7-pack.py [--check]
"""
import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts" / "spaceflight"))
from form_kit import around, band, form, hull, rods  # noqa: E402

OUT = ROOT / "store-packs" / "blakes-7" / "pack.json"
NS = "fan.blakes-7"
VERSION = "0.1.3"
CARDS = OUT.parent / "postcards.json"  # taken in the app; see the README
# How the pack introduces itself on the front page once it is added (Alex, 28 Dec 2026: every pack has at least an
# intro and a how to use). Checked by tests/ui/store-packs.test.ts.
INTRODUCTION = {
    "what": "The Liberator, the London, the Scorpio, a Federation pursuit ship and Space Command. An unofficial fan pack.",
    "how": [
        "In the Shipyard, Example ships has all five. Open one to look inside, turn it and change it.",
        "Open the postcards: all five side by side at one scale, and midnight on 1 January 2027 from Space Command.",
        "On the Edit desk, right-click a world and Put a ship or station here: it goes into orbit.",
        "Between stars the Liberator flies by Standard by. Standard by Twelve, her safe top, is about 30,000 times light.",
        "The others fly by Time Distort, half as fast for each number: Ten for the pursuit ship, Five for the London.",
        "Weights, pushes and speeds are ours, and so are the sizes of Space Command and the pursuit ship."
    ]
}
YEAR_SRC = "the programme says only the third century of the second calendar; this is a guess"
CREDIT = "Blake's 7 (BBC, 1978 to 1981); figures ours"

GREY, PALE, WHITE, DARK, DRIVE_GREEN = "#A9ACAF", "#C6C8C9", "#ECEFF4", "#2A2C30", "drive-green"
DRIVE_R = 78.0
COWL_L = 187.0  # what holds the ball, from her hull to the point astern
POD_OUT = 116.7  # clear space between the hull and a pod
# Her whole length, tail tip to feeler tip, is this ONE number. Every size below was read off a side view drawn 780 units
# long and is brought to this length by m(); the drive's own mass goes with her volume, by vol().
LENGTH_M = 305.0
# Three g with full tanks. Her hull's weight goes with its area and her fuel's with its volume, so this does not follow
# from LENGTH_M by a rule: at 305 m the kernel sums her at 25,500 t full. Change LENGTH_M and the kernel's test
# (crates/sse-kernel/tests/blakes_7_pack.rs) fails until this is three g of her new weight.
THRUST_N = 7.5e8
# What the kernel sums her parts to, for the voyage planner (held to within a hundredth by the same test).
DRY_T, WET_T = 16840.0, 25488.0
DRAWN = 780.0
K = LENGTH_M / DRAWN
SIZES = ("length_m", "radius_m", "out_m", "tip_m")


def m(v):
    """A size from the side view, at her real length."""
    return round(v * K, 3)


def vol(v):
    """A figure that goes with her volume, to three figures."""
    return float(f"{v * K ** 3:.3g}")


def fig(v, unit, why):
    return {"v": v, "unit": unit, "src": "pack choice", "mark": "authored", "why": why}


def ball():
    """A half circle turned about the axis, as shares of length and radius."""
    return [[round((1 - math.cos(i * math.pi / 16)) / 2, 6), round(math.sin(i * math.pi / 16), 6)] for i in range(17)]


def area(profile, length, radius):
    """The side of an outline turned about its axis, and its two ends, m2."""
    side = sum(math.pi * (r0 + r1) * radius * math.hypot((a1 - a0) * length, (r1 - r0) * radius) for (a0, r0), (a1, r1) in zip(profile, profile[1:]))
    return side + math.pi * radius ** 2 * (profile[0][1] ** 2 + profile[-1][1] ** 2)


def shell(pid, name, length, radius, shape_form, *, profile=((0, 1), (1, 1)), share=1.0, bay=False, src):
    """A piece of her hull with a shape of its own. Sizes are the side view's; a form is drawn at them and brought to size."""
    lines = ["air", "people", "power", "propellant"]
    ends = [("front", length, 1), ("behind", 0.0, -1)] + ([("bay", length / 2, 1)] if bay else [])
    return {
        "id": f"{NS}.{pid}", "name": name, "kind": "shell",
        "figures": {"area_m2": {"v": round(share * area(profile, m(length), m(radius)), 3), "unit": "m2", "src": "geometry", "mark": "derived",
                                "why": "its outline turned about its axis" + ("" if share == 1 else f", {share:g} of it: the rest is open")}},
        "points": [{"id": place, "place": place, "size_m": 4.0, "lines": lines, "at": [m(x), 0, 0], "facing": [way, 0, 0]} for place, x, way in ends],
        "shape": {"hint": "lathe", "length_m": m(length), "radius_m": m(radius), "profile": [list(p) for p in profile], "look": "outline", "shape_src": src},
        "form": shape_form,
        "scale": {"law": "area", "stretch": True, "widen": True, "with_area": ["area_m2"], "src": "geometry"},
        "year": 2800, "year_src": YEAR_SRC, "maker": "unknown (fictional)", "credit": CREDIT,
    }


def cowl():
    """What holds the green ball: her hull flares out over its front, then narrows on both sides to one level band that
    meets itself in a point astern, so the ball shows as two halves, above and below."""
    half = COWL_L / 2
    u = half / DRIVE_R
    ball_at = lambda a: math.sqrt(max(0.0, 1 - a * a))
    # How far ahead of the ball's middle, how wide and how high, as shares of the ball, and how squared off.
    cuts = [(-u, 0.02, 0.02, 0), (-1.1, 0.12, 0.05, 0.3), (-1.0, 0.24, 0.085, 0.5)]
    cuts += [(a, 1.035 * ball_at(a) + 0.02, h, 0.6) for a, h in ((-0.93, 0.105), (-0.8, 0.13), (-0.6, 0.15), (-0.4, 0.165), (-0.2, 0.19), (-0.05, 0.225), (0.08, 0.28))]
    cuts += [(0.2, 1.035, 0.37, 0.5), (0.3, 1.02, 0.5, 0.35), (0.38, 0.985, 0.66, 0.2), (0.46, 0.945, 0.83, 0.05), (0.54, 0.9, 0.9, 0)]
    cuts += [(a, r, r, 0) for a, r in ((0.65, 0.815), (0.78, 0.735), (0.92, 0.68), (1.06, 0.65), (u, 50 / DRIVE_R))]
    stations = [(round(half + a * DRIVE_R, 3), [round(w * DRIVE_R, 3), round(h * DRIVE_R, 3)], {"square": sq, "hard": False}) for a, w, h, sq in cuts]
    outline = [[0, 0.02], [0.05, 0.3], [0.1, 0.42], [0.25, 0.83], [0.4, 0.99], [0.5, 1], [0.65, 0.95], [0.75, 0.87], [0.9, 0.69], [1, 50 / 81]]
    return shell("drive-cowl", "Liberator's drive cowl", COWL_L, 81.0,
                 form(COWL_L, 81.0, [hull(stations, curved=True)], why="one band round the ball, side to side, as the television model has it"),
                 profile=[[a, round(r, 6)] for a, r in outline], share=0.5, bay=True, src="the flared collar and pointed band of the television model")


def halved_ball():
    """The ball, its rings about its two sides, so from the side each half shows arc within arc: a half ball and its mirror."""
    r = DRIVE_R
    steps = [i * 90 / 14 for i in range(15)]
    stations = [(round(r * math.sin(math.radians(a)), 3), round(r * math.cos(math.radians(a)), 3), {"hard": False}) for a in steps]
    rings = [{"kind": "rib", "on": 0, "from": round(r * math.cos(math.radians(a)), 3), "to": round(r * math.cos(math.radians(a)), 3) + 0.01,
              "wide_m": 3.4, "high_m": 0.7, "material": "dark-opening"} for a in (20, 30, 40, 50, 60, 70, 80, 89.8)]
    return form(2 * r, r, [hull(stations, at=[r, 0, 0], aim=[0, 1, 0], mirror="y", ends=["open", "open"])], rings,
                "the ball of the television model, ringed about its sides")


RED = "#8e2219"


def gold_band():
    grid = [{"kind": "rib", "on": 0, "from": 1.2, "to": 59.8, "n": 20, "along": True, "wide_m": 2.0, "high_m": 0.6, "material": "paint-white", "colour": GREY},
            {"kind": "rib", "on": 0, "from": 1.2, "to": 59.8, "n": 6, "wide_m": 1.6, "high_m": 0.6, "material": "paint-white", "colour": GREY}]
    return shell("gold-band", "Liberator's gold band", 61.0, 53.0, form(61.0, 53.0, [hull([(0, 53.0), (61.0, 53.0)], material="foil-gold")], grid, "gold panes in a grey frame"),
                 src="the band of gold panes on the television model")


def neck_root():
    """The foot of her neck, with a red block on each of its four sides."""
    block = hull([(3.0, [6.0, 2.5]), (7.0, [9.5, 5.0], {"hard": True}), (28.0, [9.5, 5.0], {"hard": True}), (36.0, [5.5, 1.5])], sides=8, outline=[[-0.6, 1], [0.6, 1], [1, 0.2], [1, -1], [-1, -1], [-1, 0.2]],
                 at=[0, 0, 28.0], array=[around(4)], material="paint-white", colour=RED)
    return shell("neck-root", "Liberator's neck root", 40.0, 27.5, form(40.0, 27.5, [hull([(0, 27.5), (40.0, 25.7)]), block], why="four red blocks round the foot of the neck"),
                 profile=((0, 1), (1, 0.934)), src="the red blocks on the television model")


def pod_drum():
    return shell("pod-drum", "Liberator's pod drum", 66.0, 42.0,
                 form(66.0, 42.0, [hull([(0, 38.5), (4.0, 42.0), (62.0, 42.0), (66.0, 38.5)])], [band(0, 58.5, 60.5, material="paint-white", colour=RED)], "one red line round each pod"),
                 src="the banded drum of the television model's pods")


# How she goes faster than light. The programme never turns its two scales into light speeds; the reading is Alex's
# (30 Dec 2026): Standard by Twelve, her safe top, is about 30,000 times light (Andromeda, 2.5 million light years, is
# "several generations" away at that speed), and Standard by Ten reads as Time Distort 20 to the Federation, whose own
# ships top out about Time Distort 10. One step on a straight line is ours.
STANDARD_C = 2500.0      # times light for each "Standard by" one
SAFE_STANDARD = 12.0
RULES = [
    {"id": f"{NS}.standard-by", "name": "Standard by (the Liberator's star drive)", "family": "formula", "start": [], "end": [],
     "crew": "awake; the clocks aboard and at home agree", "duration": {"form": "formula", "times_light": STANDARD_C, "power": 1.0},
     "stopping": "drops_out", "exit_speed": "kept", "cost": "nothing taken aboard: her energy banks charge themselves",
     "risks": ["Standard by Twelve is her safe top. Past it the drive is being forced.", "At Standard by Twenty she is out of control."],
     "messages": {"by": "ships"}, "fictional": True},
    {"id": f"{NS}.time-distort", "name": "Time Distort (Federation ships)", "family": "formula", "start": [], "end": [],
     "crew": "awake; the clocks aboard and at home agree", "duration": {"form": "formula", "times_light": STANDARD_C / 2, "power": 1.0},
     "stopping": "drops_out", "exit_speed": "kept", "cost": "fuel by the parsec",
     "risks": ["About Time Distort 10 is the most a Federation ship holds, half what the Liberator cruises past."],
     "messages": {"by": "ships"}, "fictional": True},
]

STAR_DRIVE = {
    "id": f"{NS}.stardrive", "name": "Liberator's star drive (fiction)", "kind": "drive",
    "figures": {
        "mass_t": fig(vol(20000.0), "t", "ours"),
        "top_speed_c": fig(STANDARD_C * SAFE_STANDARD, "", "times light at Standard by Twelve, her safe top; our reading of the programme"),
    },
    "points": [{"id": "mount", "place": "front", "size_m": m(6.0), "lines": ["power"], "at": [m(2 * DRIVE_R), 0, 0], "facing": [1, 0, 0]}],
    "shape": {"hint": "lathe", "length_m": m(2 * DRIVE_R), "radius_m": m(DRIVE_R), "profile": ball(), "look": "outline", "shape_src": "the green ball of the television model"},
    "form": halved_ball(),
    "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "comes in one size (ours)"},
    "year": 2800, "year_src": YEAR_SRC,
    "where": {"light": "a green glow astern", "heat": "none that we claim", "momentum": "none that we claim: the drive is the fiction",
              "energy": "the programme's self-charging energy banks, which are not modelled"},
    "maker": "unknown (fictional)", "credit": CREDIT,
}

# Her main drives, one in the tail of each pod, for ordinary flight.
# Nothing of them shows: the pod ends in a shallow plain cap (Alex, 31 Dec 2026: no green nozzles on the pods).
ENGINE_R, ENGINE_L = 26.6, 9.0
MAIN_DRIVE = {
    "id": f"{NS}.main-drive", "name": "Liberator's main drive", "kind": "engine",
    "figures": {
        "thrust_n": fig(round(THRUST_N / 3), "N", "ours: three of them give three g with full tanks, about what a crew can stand; the programme never says"),
        "exhaust_km_s": fig(10000.0, "km s-1", "ours: near the most that deuterium fusion can give"),
        "fuel_j_per_kg": fig(8.8e13, "J kg-1", "deuterium fusion, 3.65 MeV for each two deuterons"),
        "plant_w_per_kg": fig(3.0e9, "W kg-1", "ours: what a drive of this mass needs for its push"),
        "mass_t": fig(vol(6000.0), "t", "ours"),
    },
    "points": [{"id": "mount", "place": "front", "size_m": m(6.0), "lines": ["propellant", "power"], "at": [m(ENGINE_L), 0, 0], "facing": [1, 0, 0]}],
    "shape": {"hint": "lathe", "length_m": m(ENGINE_L), "radius_m": m(ENGINE_R), "look": "outline", "shape_src": "the plain shallow cap that ends each pod",
              "profile": [[0, 0.05], [0.8, 0.96], [1, 1]]},
    "scale": {"law": "volume", "stretch": True, "widen": True, "with_volume": ["thrust_n", "mass_t"], "src": "a bigger drive pushes in proportion (ours)"},
    "mix": "deuterium", "energy_from": "fuel", "year": 2800,
    "year_src": YEAR_SRC,
    "rules": [{"kind": "keep_away", "v": m(50), "why": "the drive's exhaust", "src": "pack choice"}],
    "where": {"light": "a glow astern while she pushes", "heat": "most leaves in the exhaust", "momentum": "pushes on its own exhaust", "energy": "deuterium fused in the drive"},
    "maker": "unknown (fictional)", "credit": CREDIT,
}

# The same ship for the voyage planner. Weights and push are what her parts add up to; the kernel's test holds them to each other.
NAV_SHIP = {
    "name": "Liberator", "accel_g": 3.0, "sustained": False, "exhaust_km_s": 10000.0, "dry_t": DRY_T, "wet_t": WET_T, "fuels": ["deuterium"],
    "refuel": ["docking"], "crew": 6, "cargo_t": 0.0,
    "ftl": {"rule": RULES[0]["id"], "rating": SAFE_STANDARD, "fuel_t_per_pc": 0.0, "tank_t": 0.0, "fuel": "deuterium",
            "about": f"her star drive (fictional): Standard by Twelve, about {STANDARD_C * SAFE_STANDARD:,.0f} times light, with nothing to take aboard for it"},
}


def liberator():
    parts = []

    def put(key, part, on=None, place=None, **k):
        k = {a: (m(v) if a in SIZES else v) for a, v in k.items()}
        parts.append({"key": key, "part": part, **({"on": on} if on else {}), **({"place": place} if place else {}), **k})

    def pods(name, part, on, place, **k):
        for i in range(3):
            at = {"clock_deg": 120 * i} if place == "hull" else {}
            put(f"{name}-{i + 1}", part, on if place == "hull" else f"{on}-{i + 1}", place, **at, **k, sym=name)

    # Proportions read off a side view; put() brings every size to LENGTH_M. The main hull, stern to nose.
    put("hull", "habitat-10m", length_m=130.0, radius_m=50.0, paint=GREY)
    put("cowl", f"{NS}.drive-cowl", "hull", "behind", paint=GREY)
    put("star-drive", f"{NS}.stardrive", "cowl", "bay", paint=DRIVE_GREEN)
    put("gold", f"{NS}.gold-band", "hull", "front", paint=GREY)
    put("ring", "habitat-10m", "gold", "front", length_m=51.0, radius_m=58.0, paint=GREY)
    put("ribs", "hull-section-fluted", "ring", "front", length_m=31.0, radius_m=56.0, ends=[1, 0.49], paint=GREY)
    put("neck-root", f"{NS}.neck-root", "ribs", "front", paint=GREY)
    put("neck", "hull-section", "neck-root", "front", length_m=92.0, radius_m=25.7, ends=[1, 0.835], paint=GREY)
    put("nose", "hull-section", "neck", "front", length_m=45.0, radius_m=21.4, ends=[1, 0.82], paint=GREY)
    put("beak", "hull-section-flat", "nose", "front", length_m=49.0, radius_m=20.0, ends=[1, 0.12], paint=PALE)
    put("feeler", "hull-section", "beak", "front", length_m=94.0, radius_m=0.7, ends=[1, 0.4], paint=DARK)

    # Three pods, alike, held off the hull on struts that slant forward.
    pods("strut", "strut-plate", "hull", "hull", along=0.3, length_m=60.0, radius_m=round(0.2 * (POD_OUT + 6.0) / 8, 3), tip_m=88.0, paint=GREY)
    pods("tank", "tank-10m", "hull", "hull", along=0.6, out_m=POD_OUT, length_m=65.0, radius_m=38.0, fuel="deuterium", paint="pod-grey")
    # A sleeve round each tank, so the pod's side runs straight over its domed ends.
    pods("sleeve", "hull-section", "hull", "hull", along=0.6, out_m=POD_OUT - 0.4, length_m=65.0, radius_m=38.4, paint=GREY)
    pods("tail", "hull-section", "tank", "behind", length_m=36.0, radius_m=38.0, paint=PALE)
    pods("taper", "hull-section", "tail", "behind", length_m=29.0, radius_m=38.0, ends=[0.7, 1], paint=GREY)
    pods("drive", f"{NS}.main-drive", "taper", "behind", paint=PALE)
    pods("drum", f"{NS}.pod-drum", "tank", "front", paint=GREY)
    pods("waist", "hull-section", "drum", "front", length_m=14.0, radius_m=35.0, paint=DARK)
    pods("flare", "hull-section", "waist", "front", length_m=56.0, radius_m=55.0, ends=[0.65, 1], paint=GREY)
    pods("block", "hull-section-flat", "flare", "front", length_m=79.0, radius_m=58.0, paint="pod-grey")
    pods("cone", "hull-section", "block", "front", length_m=50.0, radius_m=55.0, ends=[1, 0.32], paint=PALE)
    pods("fins", "hull-section-six", "cone", "front", length_m=43.0, radius_m=22.0, ends=[1, 0.6], paint=GREY)
    pods("rods", "frame-six", "fins", "front", length_m=88.0, radius_m=7.0, paint=PALE)
    pods("spike", "hull-section", "rods", "front", length_m=50.0, radius_m=1.2, ends=[1, 0.4], paint=PALE)
    spine = ["hull", "ring", "ribs", "neck", "nose", "beak", "feeler"]
    long = sum(p["length_m"] for p in parts if p["key"] in spine) + m(COWL_L) + m(61.0) + m(40.0)
    assert abs(long - LENGTH_M) < 0.02, f"the Liberator is {long} m long, not {LENGTH_M}"
    looks = {"materials": [
        {"id": "pod-grey", "name": "Pod grey", "base": "paint-white", "colour": [0.36, 0.37, 0.38]},
        {"id": DRIVE_GREEN, "name": "Drive green", "colour": [0.02, 0.38, 0.05], "roughness": 0.5, "glow": 0.5, "glow_colour": [0.05, 0.9, 0.12], "glow_is": "always"},
    ]}
    # No running lights (Alex, 30 Dec 2026): the build says none, as any design may.
    return {
        "format": "sse.design/1", "id": f"{NS}.liberator", "name": "Liberator", "class": "ship",
        "about": "Found adrift with nobody aboard, and quicker than anything the Federation could send after her. Nobody knows who "
                 "built her, the computer is choosy about which questions it answers, and the crew mostly want to be somewhere "
                 "else. Every figure is ours: the programme gives none.",
        "made": {"build": {"format": "sse.build/1", "name": "Liberator", "fuels": ["deuterium"], "crew": 6, "running_lights": 0, "looks": looks, "parts": parts}},
        "year": 2800, "fit_out": {"crew": 6},
    }


# The London, the Federation's prison ship. Metres, from Gerard Duffy's side view beside the Liberator, whose sheet gives
# 54.24 m; lengths run from her stern, heights from a line through her middle, 1.7 m over the wing plates. Widths follow
# the pictures of the filming model. Her parts come in one size.
LONDON_L, STERN, HOLD, FORE = 54.24, 2.6, 14.7, 38.3
LONDON_WHITE, LONDON_GREY, LONDON_RED = "#C9CAC6", "#8F9291", "#a3231f"
SLOPED = [[0.5, 1], [1, 0.35], [1, -1], [-1, -1], [-1, 0.35], [-0.5, 1]]
BOX = [[1, 1], [1, -1], [-1, -1], [-1, 1]]
ROUND = [[round(math.sin(i * math.pi / 12), 6), round(math.cos(i * math.pi / 12), 6)] for i in range(24)]


def room_in(b):
    """The room inside a body of stations and an outline, m3."""
    o = b["outline"]
    share = abs(sum(y0 * z1 - y1 * z0 for (y0, z0), (y1, z1) in zip(o, o[1:] + o[:1]))) / 2
    cut = [(q["x"], q["r"][0], q["r"][1]) for q in b["stations"]]
    return share * sum((x1 - x0) / 6 * (a0 * b0 + a1 * b1 + (a0 + a1) * (b0 + b1)) for (x0, a0, b0), (x1, a1, b1) in zip(cut, cut[1:]))


def piece(pid, name, kind, length, radius, shape_form, figures, src, *, year=2700, profile=None, lines=("air", "people", "power", "propellant"), **more):
    """A part of a ship or a station, in one size, with a shape of its own."""
    ends = [("front", length, 1), ("behind", 0.0, -1), ("bay", length / 2, 1)]
    return {
        "id": f"{NS}.{pid}", "name": name, "kind": kind, "figures": figures,
        "points": [{"id": at, "place": at, "size_m": 2.0, "lines": list(lines), "at": [x, 0, 0], "facing": [way, 0, 0]} for at, x, way in ends],
        "shape": {"hint": "lathe", "length_m": length, "radius_m": radius, **({"profile": profile} if profile else {}), "look": "outline", "shape_src": src},
        **({"form": shape_form} if shape_form else {}),
        "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "comes in one size (ours)"},
        "year": year, "year_src": YEAR_SRC, "maker": "the Federation (fictional)", "credit": CREDIT, **more,
    }


def made(v, unit, why):
    return {"v": round(v, 3), "unit": unit, "src": "geometry", "mark": "derived", "why": why}


def distort_drive(pid, name, length, radius, mass_t, distort):
    """A Federation ship's star drive. The programme never shows one, so it is a plain ball inside the hull."""
    return piece(pid, name, "drive", length, radius, None, {
        "mass_t": fig(mass_t, "t", "ours"),
        "top_speed_c": fig(STANDARD_C / 2 * distort, "", f"times light at Time Distort {distort:g}; our reading of the programme"),
    }, "ours: it is never seen", profile=ball(), lines=("power",),
        where={"light": "none that we claim", "heat": "none that we claim", "momentum": "none that we claim: the drive is the fiction", "energy": "fuel by the parsec"})


def london_parts():
    # The deck and the engine house are as wide as the wings they carry, so the wings fit in their bays.
    seen = "read off pictures of the filming model"
    white, grey, dark = {"material": "paint-white", "colour": LONDON_WHITE}, {"material": "paint-white", "colour": LONDON_GREY}, {"material": "glass-dark"}
    # Amidships: eight cells in a row, a hatch over each and a window in each side.
    L = FORE - HOLD
    cell = L / 8
    hold = hull([(0, [4.6, 3.45], {"off": [0, 1.75]}), (L, [4.6, 3.45], {"off": [0, 1.75]})], outline=SLOPED, **white)
    keel = hull([(0, [3.8, 1.75], {"off": [0, -3.5]}), (L, [3.8, 1.75], {"off": [0, -3.5]})], outline=[[1, 1], [0.8, -1], [-0.8, -1], [-1, 1]], **grey)
    cells = form(L, 5.2, [hold, keel], [
        {"kind": "rib", "on": 0, "from": 0.2, "to": L - 0.2, "n": 9, "wide_m": 0.45, "high_m": 0.22, **grey},
        {"kind": "window", "on": 0, "at": [cell / 2, 0], "n": 8, "step_m": cell, "wide_m": 1.3, "high_m": 1.3, "round": True, "frame_m": 0.22, **grey},
        *[{"kind": "window", "on": 0, "at": [cell / 2, c], "n": 8, "step_m": cell, "wide_m": 0.9, "high_m": 0.8, "frame_m": 0.15} for c in (93, 267)],
        {"kind": "rib", "on": 1, "from": 1.5, "to": L - 1.5, "n": 8, "wide_m": 0.6, "high_m": 0.15, **grey},
    ], "eight cells in a row")
    # Forward: the flight deck, the mast on its roof and the long rail back to the tower.
    F = LONDON_L - FORE
    block = hull([(0, [6.3, 3.7], {"off": [0, 2.0]}), (11.2, [6.3, 3.7], {"off": [0, 2.0]}), (14.6, [4.0, 3.5], {"off": [0, 1.8]})], outline=[[0.8, 1], [1, 0.7], [1, -1], [-1, -1], [-1, 0.7], [-0.8, 1]], **white)
    cab = hull([(0.4, [3.7, 1.4], {"off": [0, 7.0]}), (7.0, [3.7, 1.4], {"off": [0, 7.0]}), (10.6, [3.7, 0.1], {"off": [0, 5.75]})], outline=[[0.8, 1], [1, -1], [-1, -1], [-0.8, 1]], **white)
    slope = [3.6, 0, -2.55]
    deck = form(F, 14.6, [
        block, cab,
        {"family": "panel", "at": [7.55, 0, 8.05], "aim": slope, "outline": [[0, -2.5], [0, 2.5], [2.9, 2.75], [2.9, -2.75]], "thick_m": 0.12, **dark},
        {"family": "panel", "at": [14.62, 0, 4.3], "aim": [0, 0, -1], "outline": [[0, -2.7], [0, 2.7], [0.7, 2.7], [0.7, -2.7]], "thick_m": 0.12, **dark},
        hull([(0, [5.2, 1.8], {"off": [0, -3.5]}), (3.3, [5.2, 1.8], {"off": [0, -3.5]}), (15.6, [4.0, 0.15], {"off": [0, -1.95]})], outline=[[1, 1], [0.8, -1], [-0.8, -1], [-1, 1]], **grey),
        rods([[[3.2 + a * 1.6, b * 1.6, 8.3], [3.2 + a * 0.8, b * 0.8, 12.9]] for a in (-1, 1) for b in (-1, 1)]
             + [[[3.2 + a * k, b * k, z], [3.2 + c * k, d * k, z]] for z, k in ((9.9, 1.32), (11.4, 1.06)) for a, b, c, d in ((-1, -1, 1, -1), (1, -1, 1, 1), (1, 1, -1, 1), (-1, 1, -1, -1))]
             + [[[3.2 + a * k0, b * k0, z0], [3.2 + c * k1, d * k1, z1]] for z0, k0, z1, k1 in ((8.3, 1.6, 9.9, 1.32), (9.9, 1.32, 11.4, 1.06), (11.4, 1.06, 12.9, 0.8)) for a, b, c, d in ((-1, -1, 1, -1), (1, -1, 1, 1), (1, 1, -1, 1), (-1, 1, -1, -1))],
             0.1, **white),
        hull([(0, 1.15), (0.3, 1.0), (2.4, 1.0), (2.8, 0.55)], at=[3.2, 0, 12.9], aim=[0, 0, 1], **white),
        rods([[[3.2, 0, 13.6], [-27.4, 0, 13.6]], *[[[-21.9, y * 3.6, 4.0], [-21.9, y * 3.0, 11.6]] for y in (-1, 1)], *[[[-21.9, y * 3.0, 11.6], [-21.9, y * 1.8, 13.4]] for y in (-1, 1)], [[-21.9, -1.8, 13.4], [-21.9, 1.8, 13.4]]], 0.24, **white),
    ], [
        *[{"kind": "letters", "on": 0, "at": [5.4, c], "text": "LONDON", "high_m": 1.7, "run_deg": r, "colour": LONDON_RED} for c, r in ((91, 180), (269, 0))],
        *[{"kind": "patches", "on": 0, "at": [5.5, c], "run_deg": r, "list": [{"box": [-5.2, 1.35, 10.4, 0.22], "colour": LONDON_RED}, {"box": [-5.2, -1.55, 10.4, 0.22], "colour": LONDON_RED}]} for c, r in ((91, 180), (269, 0))],
    ], "the flight deck, its mast and the rail aft")
    # Aft: the engine house, its tower with two tubes on top, and a docking ring each side.
    A = HOLD - STERN
    house = hull([(0.2, [4.6, 4.0], {"off": [0, 2.3]}), (2.2, [6.2, 4.1], {"off": [0, 2.4]}), (9.6, [6.2, 4.1], {"off": [0, 2.4]}), (A, [4.8, 3.9], {"off": [0, 2.2]})], outline=SLOPED, **white)
    tail = form(A, 14.0, [
        house,
        hull([(0, [3.3, 4.5]), (7.2, [2.3, 3.4], {"off": [0, 0.8]})], outline=BOX, at=[6.1, 0, 6.3], aim=[0, 0, 1], **white),
        hull([(1.4, 0.75), (1.9, 1.05), (4.6, 1.05), (4.7, 0.85), (5.3, 0.85), (5.4, 1.05), (8.4, 1.05), (8.8, 0.7)], at=[0, 1.7, 14.3], mirror="y", **white),
        hull([(0, 3.0), (1.2, 3.0), (1.2, 2.2), (1.21, 2.2)], at=[6.2, 5.8, 1.7], aim=[0, 1, 0], mirror="y", ends=[None, "glass-dark"], **white),
        hull([(0, [4.6, 1.75], {"off": [0, -3.5]}), (A, [4.6, 1.75], {"off": [0, -3.5]})], outline=[[1, 1], [0.8, -1], [-0.8, -1], [-1, 1]], **grey),
        hull([(0, 0.8), (3.4, 0.8)], at=[4.4, 4.5, 6.3], mirror="y", **white),
    ], [{"kind": "rib", "on": 1, "from": 0.6, "to": 6.6, "n": 5, "wide_m": 0.2, "high_m": 0.12, **grey}], "the engine house and its tower")

    def plates(pid, name, length, half):
        o = [[x, y] for x, y in half] + [[x, -y] for x, y in reversed(half)]
        face = abs(sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(o, o[1:] + o[:1]))) / 2
        feet = [hull([(0, 0.4), (4.4, 0.4), (4.4, 1.0), (4.7, 2.0), (5.0, 2.0)], at=[x, 8.2, -2.0], aim=[0, 0, -1], mirror="y", **grey) for x in ([3.0] if length > 14 else [6.1])]
        plate = {"family": "panel", "at": [0, 0, -1.75], "outline": o, "thick_m": 0.6, **white}
        return piece(pid, name, "shell", length, max(y for _, y in half), form(length, max(y for _, y in half), [plate, *feet], why="a plate each side and a foot under each"),
                     {"area_m2": made(2 * face, "m2", "both faces of the plate")}, seen)

    parts = [
        piece("london-cells", "London's cells", "habitat", L, 5.2, cells, {"volume_m3": made(room_in(hold), "m3", "the room inside its walls")}, seen),
        piece("london-deck", "London's flight deck", "habitat", F, 14.6, deck, {"volume_m3": made(room_in(block) + room_in(cab), "m3", "the room inside its walls")}, seen),
        piece("london-tail", "London's engine house", "habitat", A, 14.0, tail, {"volume_m3": made(room_in(house), "m3", "the room inside its walls")}, seen),
        plates("london-fore-wings", "London's forward wings", F, [(0, 6.3), (4.4, 14.6), (12.0, 14.6), (14.8, 6.3), (F, 4.0)]),
        plates("london-aft-wings", "London's after wings", A, [(-1.5, 5.5), (0.2, 14.0), (6.6, 14.0), (A, 5.5)]),
    ]
    parts.append(piece("london-drive", "London's main drive", "engine", STERN, 1.5, form(STERN, 1.5, [hull([(0, 1.5), (0.9, 1.35), (1.8, 0.9), (2.2, 0.75)], curved=True, ends=["open", "dark-opening"], material="drive-metal"), hull([(1.5, 1.35), (STERN, 1.35)], ends=["dark-opening", None], **grey)]), {
        "thrust_n": fig(LONDON_THRUST_N / 2, "N", "ours: two of them lift her off an Earthlike world with full tanks at two g; the programme shows her on a pad and never says"),
        "exhaust_km_s": fig(3000.0, "km s-1", "ours: under a third of what the most deuterium fusion can give"),
        "fuel_j_per_kg": fig(8.8e13, "J kg-1", "deuterium fusion, 3.65 MeV for each two deuterons"),
        "plant_w_per_kg": fig(6.0e8, "W kg-1", "ours: what a drive of this mass needs for its push"),
        "mass_t": fig(15.0, "t", "ours"),
    }, "the two round nozzles under her stern", lines=("propellant", "power"), mix="deuterium", energy_from="fuel",
        rules=[{"kind": "keep_away", "v": 30, "why": "the drive's exhaust", "src": "pack choice"}],
        where={"light": "a glow astern while she pushes", "heat": "most leaves in the exhaust", "momentum": "pushes on its own exhaust", "energy": "deuterium fused in the drive"}))
    parts.append(distort_drive("london-star-drive", "London's Time Distort drive (fiction)", 5.0, 2.4, 60.0, LONDON_DISTORT))
    return parts


LONDON_DISTORT = 5.0
LONDON_THRUST_N = 1.31e7
LONDON_DRY_T, LONDON_WET_T = 585.8, 668.2  # what the kernel sums her parts to
LONDON_NAV = {
    "name": "London", "accel_g": 2.0, "sustained": False, "exhaust_km_s": 3000.0, "dry_t": LONDON_DRY_T, "wet_t": LONDON_WET_T, "fuels": ["deuterium"],
    "refuel": ["docking"], "crew": 12, "cargo_t": 0.0,
    "ftl": {"rule": RULES[1]["id"], "rating": LONDON_DISTORT, "fuel_t_per_pc": 0.02, "tank_t": 60.0, "fuel": "deuterium",
            "about": f"her star drive (fictional): Time Distort Five, about {STANDARD_C / 2 * LONDON_DISTORT:,.0f} times light, so eight months take her about 4,200 light years"},
}


def london():
    parts = [
        {"key": "cells", "part": f"{NS}.london-cells"},
        {"key": "keel-tank", "part": "tank-4m", "on": "cells", "place": "bay", "length_m": 22.0, "radius_m": 2.7, "fuel": "deuterium"},
        {"key": "deck", "part": f"{NS}.london-deck", "on": "cells", "place": "front"},
        {"key": "tail", "part": f"{NS}.london-tail", "on": "cells", "place": "behind"},
        {"key": "star-drive", "part": f"{NS}.london-star-drive", "on": "tail", "place": "bay"},
        {"key": "fore-wings", "part": f"{NS}.london-fore-wings", "on": "deck", "place": "bay"},
        {"key": "aft-wings", "part": f"{NS}.london-aft-wings", "on": "tail", "place": "bay"},
    ]
    parts += [{"key": f"drive-{i + 1}", "part": f"{NS}.london-drive", "on": "tail", "place": "behind", "ring_m": 4.3, "clock_deg": c, "sym": "drive"} for i, c in enumerate((145, 215))]
    return {
        "format": "sse.design/1", "id": f"{NS}.london", "name": "London", "class": "ship",
        "about": "A freighter fitted with cells, taking prisoners one way to Cygnus Alpha: eight months out, with a small crew who "
                 "would sooner be elsewhere. Her length is one artist's; her weight, push and fuel are ours, since the programme gives none.",
        "made": {"build": {"format": "sse.build/1", "name": "London", "fuels": ["deuterium"], "crew": 12, "parts": parts}},
        "year": 2700, "fit_out": {"crew": 12},
    }


# Federation Space Command, a wheel that turns for weight. No size is given anywhere we found, so spin sets it: base-tech
# says people get used to four turns a minute, and at that rate an Earthlike weight is felt 56 m out.
WHEEL_R, TUBE_R, WHEEL_L = 49.0, 8.0, 16.0


def command_parts():
    seen = "read off a frame of the programme"
    pale, mid, dark = {"material": "paint-white", "colour": "#B9BDC0"}, {"material": "paint-white", "colour": "#959DA3"}, {"material": "paint-white", "colour": "#3A3E42"}
    c = WHEEL_L / 2

    def plate(n, a, b, clock, lift, cover, start=0.0, then=()):
        """A plate on the tube's skin, this far along it and round it (0 outward, 270 the hub's open side), set round the wheel."""
        turn = math.radians(start)
        across = ROUND
        if clock:
            n_across = max(1, round((clock[1] - clock[0]) / 6))
            steps = [math.radians(clock[0] + (clock[1] - clock[0]) * i / n_across) for i in range(n_across + 1)]
            across = [[round(q * math.sin(w), 5), round(q * math.cos(w), 5)] for q, ws in ((1, steps), (0.1, [steps[-1] + 1.6, steps[0] + 2 * math.pi - 1.6])) for w in ws]
        return hull([(a, TUBE_R + lift), (b, TUBE_R + lift)], at=[c, round(WHEEL_R * math.sin(turn), 4), round(WHEEL_R * math.cos(turn), 4)], aim=[0, round(math.cos(turn), 6), round(-math.sin(turn), 6)],
                    outline=across, **({} if clock else {"ends": ["open", "open"]}), array=[around(n, about=[1, 0, 0], through=[c, 0, 0]), *then], **cover)

    # The tube, in 48 straight lengths that meet at its outer edge: two in every six of the darker grey.
    long = (WHEEL_R + TUBE_R) * math.tan(math.radians(3.75))
    rim = form(WHEEL_L, WHEEL_R + TUBE_R, [
        plate(16, -long, long, None, 0.0, pale, 0.0, [around(2, 15, about=[1, 0, 0], through=[c, 0, 0])]),
        plate(16, -long, long, None, 0.12, mid, 7.5),
        *[plate(8, x0, x1, None, up, k) for x0, x1, up, k in ((-2.2, 2.2, 0.27, dark), (-1.4, -0.35, 0.42, pale), (0.35, 1.4, 0.42, pale))],
        {"family": "ring", "at": [c + 6.2, 0, 0], "r": WHEEL_R - 5.3, "tube": [0.22, 0.22], **dark},
    ], why="one round tube, plated in two greys, with a pair of collars at each eighth")

    lit = {"material": "window-lit"}
    plates = form(WHEEL_L, WHEEL_R + TUBE_R, [
        plate(48, -0.7, 0.7, [264, 273], 0.24, lit, 3.75),
        plate(40, -1.0, 1.0, [219, 224], 0.24, lit, 4.5),
        plate(24, -2.6, 2.6, [283, 318], 0.2, {"material": "paint-white", "colour": "#737D85"}, 7.5),
        plate(16, -1.8, 1.8, [228, 244], 0.19, {"material": "paint-white", "colour": "#CDD1D3"}, 12.0),
        plate(24, -1.1, 1.1, [322, 344], 0.2, {"material": "paint-white", "colour": "#CDD1D3"}, 13.0),
        plate(24, -0.9, 0.9, [248, 252], 0.22, {"material": "paint-white", "colour": "#17191B"}, 10.0),
        plate(4, -4.6, 4.6, [281, 300], 0.4, {"material": "paint-white", "colour": "#A9AEB2"}, 34.0),
        plate(48, -0.7, 0.7, [84, 93], 0.24, lit, 3.75),
    ], [{"kind": "letters", "on": 6, "at": [0, 290.5], "text": "FEDSTAT 2", "high_m": 1.1, "run_deg": 0, "colour": "#24282B"}], "plates, three rows of lit windows and the station's name on her rim")
    H = 12.0
    hub = form(H, 16.5, [
        hull([(0, 10.0), (2.4, 14.4, {"hard": True}), (3.0, 15.1, {"hard": True}), (8.6, 16.5, {"hard": True}), (9.6, 16.3, {"hard": True}), (11.0, 14.6)], **pale),
        {"family": "ring", "at": [11.0, 0, 0], "r": 9.6, "tube": [0.7, 0.7], **pale},
        hull([(11.0, 9.4), (11.12, 9.4)], **dark),
        rods([[[11, 3, 2], [15.5, 3, 2]], [[11, -5, 6], [17, -6.5, 7]], [[17, -6.5, 7], [16.6, -9, 8.5]], [[11, 6, -5], [14, 6, -5]]], 0.12, **pale),
    ], [
        {"kind": "band", "on": 0, "from": 3.4, "to": 8.2, "material": "window-lit"},
        {"kind": "rib", "on": 0, "from": 3.2, "to": 8.4, "n": 24, "along": True, "wide_m": 0.7, "high_m": 0.18, **pale},
        {"kind": "rib", "on": 0, "from": 9.9, "to": 10.8, "n": 40, "along": True, "wide_m": 0.9, "high_m": 0.12, **dark},
    ], "a glazed drum with a sunken roof")
    deep = 7.4
    spokes = form(deep, WHEEL_R, [
        hull([(13.0, [2.4, 4.6], {"square": 0.45}), (24.0, [2.5, 6.0], {"square": 0.45}), (34.0, [2.9, 8.6], {"square": 0.45}), (42.5, [3.6, 12.0], {"square": 0.45})], curved=True, at=[deep / 2, 0, 0], aim=[0, 1, 0], mirror="y", **mid),
        {"family": "lattice", "truss": {"from": [deep / 2, 0, 14.0], "to": [deep / 2, 0, 42.0], "r": 2.3, "sides": 4, "bay_m": 3.4}, "rod_m": 0.2, "mirror": "z", **pale},
        hull([(14.0, 0.9), (26.0, 0.9), (26.0, 1.3), (33.0, 1.3), (33.0, 0.9), (42.0, 0.9)], at=[deep / 2, 0, 0], aim=[0, 0, 1], mirror="z", **mid),
        hull([(0, [0.7, 0.3]), (2.68, [0.7, 0.3])], outline=BOX, at=[deep / 2, 19.0, -1.6], array=[{"n": 3, "step": [0, 0, 1.6]}, {"n": 2, "step": [0, 4.2, 0]}], mirror="y", **lit),
    ], [{"kind": "rib", "on": 0, "from": 15.0, "to": 39.0, "n": 7, "wide_m": 0.3, "high_m": 0.12, **pale}], "two broad spokes that widen to the rim, and two of open lattice")
    return [
        piece("command-rim", "Space Command's rim", "habitat", WHEEL_L, WHEEL_R + TUBE_R, rim, {"volume_m3": made(2 * math.pi ** 2 * WHEEL_R * TUBE_R ** 2, "m3", "the room inside its tube")}, seen),
        piece("command-plates", "Space Command's rim plates", "shell", WHEEL_L, WHEEL_R + TUBE_R, plates, {"area_m2": made(500.0, "m2", "the plates laid over her rim")}, seen),
        piece("command-hub", "Space Command's hub", "habitat", H, 16.5, hub, {"volume_m3": made(math.pi * 15.0 ** 2 * 11.0, "m3", "the room inside its drum")}, seen),
        piece("command-spokes", "Space Command's spokes", "shell", deep, WHEEL_R, spokes, {"area_m2": made(2 * (2 * math.pi * 0.8 * 5.5 * 29.0 + 4 * 2.3 * 28.0), "m2", "the skin of the two broad spokes and the sides of the two open ones")}, seen),
    ]


def space_command():
    return {
        "format": "sse.design/1", "id": f"{NS}.space-command", "name": "Federation Space Command", "class": "station",
        "about": "Where the Supreme Commander keeps her office, her fleets and her grudges. The wheel turns so that everyone aboard "
                 "has weight, and most of them have somebody to be afraid of. No size is given for it, so ours comes from the spin.",
        "made": {"build": {"format": "sse.build/1", "name": "Federation Space Command", "crew": 200, "parts": [
            {"key": "rim", "part": f"{NS}.command-rim"},
            {"key": "plates", "part": f"{NS}.command-plates", "on": "rim", "place": "bay"},
            {"key": "hub", "part": f"{NS}.command-hub", "on": "rim", "place": "bay"},
            {"key": "spokes", "part": f"{NS}.command-spokes", "on": "rim", "place": "bay"},
        ]}},
        "states": [{"id": "turning", "name": "Turning", "spin": {"felt_g": 1.0, "axis": [1, 0, 0]}, "to": [{"state": "still", "s": 7200}]},
                   {"id": "still", "name": "Held still", "to": [{"state": "turning", "s": 7200}]}],
        "year": 2700, "fit_out": {"crew": 200},
    }


# The Federation's pursuit ship. Metres from her stern; proportions from pictures of a builder's model of her. Her length
# is ours: 40 m makes her hull 5.6 m across, room enough for a crew of three on two decks beside her tank.
PURSUIT_THRUST_N, PURSUIT_DISTORT = 4.73e6, 10.0
PURSUIT_DRY_T, PURSUIT_WET_T = 111.9, 120.6  # what the kernel sums her parts to


def pursuit_parts():
    seen = "read off pictures of a builder's model"
    red, black, white, steel = {"material": "paint-white", "colour": "#5a2a24"}, {"material": "paint-white", "colour": "#2a1512"}, {"material": "paint-white", "colour": "#dcdad2"}, {"material": "steel-bare"}
    R, B = 2.8, 16.0
    cone = form(18.0, R, [
        hull([(0, 2.75), (0.3, 2.75), (6.2, 1.65, {"hard": True}), (11.0, 0.7, {"hard": True}), (11.9, 0.3)], **red),
        hull([(11.7, 0.35), (11.9, 0.5), (12.4, 0.5), (12.6, 0.3)], **white),
        hull([(12.5, 0.12), (16.2, 0.12), (16.25, 0.34), (18.0, 0.04)], **red),
    ], [
        band(0, 0, 0.3, **white), {"kind": "rib", "on": 0, "from": 0.35, "to": 11.0, "n": 26, "along": True, "wide_m": 0.24, "high_m": 0.07, **red},
        {"kind": "rib", "on": 0, "from": 6.2, "to": 6.21, "wide_m": 0.16, "high_m": 0.11, **black},
        {"kind": "rib", "on": 0, "from": 0.5, "to": 1.3, "n": 26, "along": True, "wide_m": 0.42, "high_m": 0.12, **red},
    ], "a long ribbed cone with a spike")
    body = form(B, 9.9, [
        hull([(0, 2.7), (0.4, R), (B - 0.2, R), (B, 2.75)], **red),
        hull([(0.2, 0.85), (12.8, 0.85), (13.5, 0.7), (13.9, 0.35), (14.0, 0.0)], at=[0, 2.75, -0.5], mirror="y", **red),
        hull([(0, [0.55, 0.6]), (13.4, [0.55, 0.6])], outline=BOX, at=[0, 3.95, -0.75], mirror="y", ends=[None, "dark-opening"], **red),
        rods([[[13.6, 1.9, 2.0], [13.6, 2.4, 2.45]], *[[[13.6, 2.4, 2.45], [13.6 + a, 2.4 + b, 2.45 + d]] for a, b, d in ((0.55, 0, 0), (-0.55, 0, 0), (0, 0.4, -0.4), (0, -0.4, 0.4))]], 0.15, mirror="y", **steel),
    ], [
        *[{"kind": "letters", "on": 0, "at": [7.0, k], "text": "7", "high_m": 2.4, "run_deg": r, "colour": "#dcdad2"} for k, r in ((42, 180), (318, 0))],
        {"kind": "rib", "on": 0, "from": 1.0, "to": 9.0, "n": 2, "wide_m": 0.08, "high_m": 0.03, **black},
    ], "a round hull with a long blister and an intake box each side")
    half = [(2.4, 3.4), (2.4, 9.4), (10.6, 9.4), (13.0, 6.9), (13.0, 3.4)]
    side = [[x, y] for x, y in half]
    face = abs(sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(side, side[1:] + side[:1]))) / 2
    wings = form(B, 9.9, [
        {"family": "panel", "at": [0, 0, -0.95], "outline": side, "thick_m": 0.45, "mirror": "y", **red},
        hull([(0.4, 0.12), (0.9, 0.5), (1.3, 0.72, {"hard": True}), (1.35, 0.72), (11.0, 0.72), (11.1, 0.45), (11.3, 0.45), (11.4, 0.62), (12.0, 0.62), (12.4, 0.2)], at=[0, 9.6, -0.9], mirror="y", **red),
        hull([(1.35, 0.76), (1.9, 0.76)], at=[0, 9.6, -0.9], mirror="y", **white),
        hull([(11.45, 0.66), (11.9, 0.66)], at=[0, 9.6, -0.9], mirror="y", **white),
        rods([[[12.3, 9.6, -0.9], [15.4, 9.6, -0.9]], [[15.3, 9.6, -0.9], [15.4, 9.95, -0.55], 0.1], [[15.4, 9.95, -0.55], [16.0, 9.95, -0.45], 0.1], [[15.3, 9.6, -0.9], [15.4, 9.95, -1.25], 0.1], [[15.4, 9.95, -1.25], [16.0, 9.95, -1.35], 0.1]], 0.07, mirror="y", **red),
        hull([(1.5, 0.28), (1.9, 0.42), (2.6, 0.42)], at=[0, 5.0, -0.95], mirror="y", ends=["dark-opening", None], **steel),
        hull([(1.9, 0.18), (2.1, 0.27), (2.6, 0.27)], at=[0, 5.9, -0.95], mirror="y", array=[{"n": 2, "step": [0, 0.7, 0]}], ends=["dark-opening", None], **steel),
        hull([(5.4, 0.0), (5.5, 0.35), (6.1, 0.62), (6.8, 0.4), (7.2, 0.22), (8.6, 0.16)], at=[0, 6.9, -0.6], mirror="y", **red),
    ], why="stub wings with a pod at each tip")
    fin = [[1.0, 2.3], [2.8, 6.1], [7.2, 6.1], [9.4, 2.3]]
    under = [[1.2, 2.3], [2.6, 5.4], [7.0, 5.4], [9.6, 2.3]]
    fins = form(B, 6.2, [
        {"family": "panel", "aim": [1, 0, 0], "roll_deg": -90, "outline": fin, "thick_m": 0.3, **red},
        {"family": "panel", "roll_deg": 60, "outline": under, "thick_m": 0.3, "mirror": "y", **red},
        rods([[[1.4, y, z], [8.4, y, z]] for y in (-0.42, 0.42) for z in (3.8, 4.35)], 0.14, **steel),
        rods([[[8.2, 0, 4.1], [15.0, 0, 4.1]], [[13.4, -1.7, 4.4], [13.4, 1.7, 4.4]], [[13.4, 0, 4.1], [13.4, 0, 4.4]], [[15.0, 0, 4.1], [16.6, 0, 4.1], 0.24], [[2.6, 0, 6.15], [7.4, 0, 6.15], 0.2]], 0.11, **steel),
        {"family": "dish", "at": [13.5, 1.75, 4.4], "r": 0.95, "depth": 0.38, "mirror": "y", **steel},
        rods([[[13.5, 1.75, 4.4], [14.2, 1.75, 4.4]]], 0.08, mirror="y", **steel),
        hull([(1.2, [0.62, 0.45]), (1.6, [0.62, 0.45]), (1.6, 0.0), (8.1, 0.0), (8.1, [0.62, 0.45]), (8.5, [0.62, 0.45])], outline=BOX, at=[0, 0, 4.08], **steel),
    ], why="a fin with twin rails, a boom with two dishes, and two fins below")
    T, E = 3.8, 2.2
    tail = form(T, 2.7, [
        hull([(0, 1.5), (2.6, 2.35, {"hard": True}), (3.3, 2.5), (3.4, 2.7), (T, 2.7)], **red),
        hull([(0.9, [0.16, 0.35]), (1.6, [0.16, 0.35])], outline=BOX, at=[0, 0, 1.95], array=[around(8)], **white),
    ], [{"kind": "rib", "on": 0, "from": 0.2, "to": 2.5, "n": 12, "along": True, "wide_m": 0.2, "high_m": 0.08, **red}], "a taper to the drive")
    drive = form(E, 1.8, [
        hull([(0.2, 1.3), (0.8, 1.1), (1.5, 0.7), (E, 0.6)], curved=True, ends=["open", "dark-opening"], material="drive-metal"),
        {"family": "ring", "at": [0.35, 0, 0], "r": 1.62, "tube": [0.35, 0.18], **red},
        hull([(0.35, [0.3, 0.12]), (E, [0.3, 0.12])], outline=BOX, at=[0, 0, 1.5], array=[around(4)], **red),
    ], why="a bell inside a ring on four struts")
    return [
        piece("pursuit-nose", "Pursuit ship's nose", "shell", 18.0, R, cone, {"area_m2": made(area([[0, 1], [0.61, 0.25], [0.65, 0.05], [1, 0.02]], 18.0, R), "m2", "its outline turned about its axis")}, seen, profile=[[0, 1], [0.61, 0.25], [0.65, 0.05], [1, 0.02]]),
        piece("pursuit-hull", "Pursuit ship's hull", "habitat", B, 9.9, body, {"volume_m3": made(math.pi * R * R * B - math.pi * 1.3 ** 2 * 10, "m3", "the room inside its walls, less the tank's")}, seen),
        piece("pursuit-wings", "Pursuit ship's wings", "shell", B, 9.9, wings, {"area_m2": made(4 * face + 4 * math.pi * 0.72 * 10, "m2", "both faces of both wings, and the pods at their tips")}, seen),
        piece("pursuit-fins", "Pursuit ship's fins", "shell", B, 6.2, fins, {"area_m2": made(2 * (6.4 * 3.8 + 2 * 6.4 * 3.1), "m2", "both faces of the three fins")}, seen),
        piece("pursuit-tail", "Pursuit ship's tail", "shell", T, 2.7, tail, {"area_m2": made(area([[0, 0.55], [0.7, 0.87], [1, 1]], T, 2.7), "m2", "its outline turned about its axis")}, seen, profile=[[0, 0.55], [0.7, 0.87], [1, 1]]),
        piece("pursuit-drive", "Pursuit ship's main drive", "engine", E, 1.8, drive, {
            "thrust_n": fig(PURSUIT_THRUST_N, "N", "ours: about four g with full tanks, for a ship that chases"),
            "exhaust_km_s": fig(3000.0, "km s-1", "ours: under a third of what the most deuterium fusion can give"),
            "fuel_j_per_kg": fig(8.8e13, "J kg-1", "deuterium fusion, 3.65 MeV for each two deuterons"),
            "plant_w_per_kg": fig(6.0e8, "W kg-1", "ours: what a drive of this mass needs for its push"),
            "mass_t": fig(22.5, "t", "ours"),
        }, seen, lines=("propellant", "power"), mix="deuterium", energy_from="fuel",
            rules=[{"kind": "keep_away", "v": 20, "why": "the drive's exhaust", "src": "pack choice"}],
            where={"light": "a glow astern while she pushes", "heat": "most leaves in the exhaust", "momentum": "pushes on its own exhaust", "energy": "deuterium fused in the drive"}),
        distort_drive("pursuit-star-drive", "Pursuit ship's Time Distort drive (fiction)", 3.4, 1.4, 30.0, PURSUIT_DISTORT),
    ]


PURSUIT_NAV = {
    "name": "Federation pursuit ship", "accel_g": 4.0, "sustained": False, "exhaust_km_s": 3000.0, "dry_t": PURSUIT_DRY_T, "wet_t": PURSUIT_WET_T, "fuels": ["deuterium"],
    "refuel": ["docking"], "crew": 3, "cargo_t": 0.0,
    "ftl": {"rule": RULES[1]["id"], "rating": PURSUIT_DISTORT, "fuel_t_per_pc": 0.02, "tank_t": 10.0, "fuel": "deuterium",
            "about": f"her star drive (fictional): Time Distort Ten, about {STANDARD_C / 2 * PURSUIT_DISTORT:,.0f} times light, and still slower than the Liberator"},
}


def pursuit_ship():
    own = lambda k: f"{NS}.pursuit-{k}"
    return {
        "format": "sse.design/1", "id": f"{NS}.pursuit-ship", "name": "Federation pursuit ship", "class": "ship",
        "about": "They hunt in threes, crewed by people who do not get bored and do not ask why. Quick by anyone's standards but the "
                 "Liberator's. Every figure is ours: the programme gives none that we could find.",
        "made": {"build": {"format": "sse.build/1", "name": "Federation pursuit ship", "fuels": ["deuterium"], "crew": 3, "parts": [
            {"key": "hull", "part": own("hull")},
            {"key": "tank", "part": "tank-4m", "on": "hull", "place": "bay", "length_m": 10.0, "radius_m": 1.3, "fuel": "deuterium"},
            {"key": "nose", "part": own("nose"), "on": "hull", "place": "front"},
            {"key": "wings", "part": own("wings"), "on": "hull", "place": "bay"},
            {"key": "fins", "part": own("fins"), "on": "hull", "place": "bay"},
            {"key": "tail", "part": own("tail"), "on": "hull", "place": "behind"},
            {"key": "star-drive", "part": own("star-drive"), "on": "tail", "place": "bay"},
            {"key": "drive", "part": own("drive"), "on": "tail", "place": "behind"},
        ]}},
        "year": 2700, "fit_out": {"crew": 3},
    }


# The Scorpio, the crew's second ship. Metres from her stern; proportions from pictures of a builder's model of her. Fans
# put her anywhere from 34 to 103 m long, so 60 m is ours, from the middle of what they say.
SCORPIO_L = 60.0
SCORPIO_THRUST_N, SCORPIO_DISTORT = 1.272e7, 15.0
SCORPIO_DRY_T, SCORPIO_WET_T = 405.2, 432.4  # what the kernel sums her parts to


def scorpio_parts():
    seen = "read off pictures of a builder's model"
    own = lambda colour: {"material": "paint-white", "colour": colour}
    rust, worn, deep, black, gold = own("#855240"), own("#6c4538"), own("#46281e"), own("#1d1815"), "#9a7230"
    D, H, W = 4.0, 14.4, 7.6
    N = SCORPIO_L - D - H - W

    dark = "#14100e"

    def holed(x, y, w, h, holes, colour):
        """A painted patch with dark openings in it, cut into boxes that do not lie over each other. Openings in order along it."""
        out, at = [], x
        for hx, hy, hw, hh in holes:
            out += [{"box": [at, y, round(hx - at, 3), h], "colour": colour}, {"box": [hx, y, hw, round(hy - y, 3)], "colour": colour}, {"box": [hx, round(hy + hh, 3), hw, round(y + h - hy - hh, 3)], "colour": colour},
                    {"box": [hx, hy, hw, hh], "colour": dark}]
            at = round(hx + hw, 3)
        return out + [{"box": [at, y, round(x + w - at, 3), h], "colour": colour}]

    # An engine housing: highest along its inner edge, sloping down to an upright side, and in again beneath.
    pod = [[-0.62, 1], [1, 0.22], [1, -0.32], [-0.1, -1], [-1, -0.75], [-1, 0.55]]
    drive = form(D, 13.0, [
        hull([(0, [4.1, 3.5], {"off": [5.7, 0]}), (D, [4.55, 3.9], {"off": [6.15, 0]})], outline=pod, mirror="y", ends=["open", "open"], **rust),
        hull([(0.02, [3.85, 3.2], {"off": [5.7, 0]}), (2.2, [3.3, 2.6], {"off": [5.8, 0.1]})], outline=pod, mirror="y", ends=["open", "window-lit"], **worn),
        hull([(0, [1.7, 1.3], {"off": [0, -0.9]}), (0.6, [1.75, 1.5], {"off": [0, -0.7]}), (D, [1.9, 2.5], {"off": [0, 0]})], outline=BOX, **worn),
        hull([(-0.06, [0.5, 0.12]), (0.3, [0.5, 0.12])], outline=BOX, at=[0, 0.75, -1.75], array=[{"n": 4, "step": [0, 0, 0.5]}], mirror="y", **black),
    ], [{"kind": "rib", "on": 2, "from": 0.9, "to": 3.8, "n": 6, "wide_m": 0.28, "high_m": 0.14, "clock": [-35, 35], **rust}], "two six-sided mouths, pale inside, and a ribbed step between them")
    housing_at = [(0, [4.55, 3.9], {"off": [6.15, 0]}), (8.6, [5.7, 4.6], {"off": [7.3, 0]}), (10.6, [5.7, 4.3], {"off": [7.3, 0]}), (H, [3.9, 2.3], {"off": [5.6, -0.4]})]
    pods = hull(housing_at, outline=pod, mirror="y", **rust)
    spine = hull([(0, [1.9, 2.5]), (3.0, [2.2, 3.1]), (H, [2.2, 3.1])], outline=BOX, **worn)
    housing = form(H, 13.0, [
        pods, spine,
        rods([[[0.4, y, 2.95], [5.6, y, 3.3]] for y in (0.35, 0.8, 1.3)] + [[[8.0, y, 3.3], [H, y, 3.3]] for y in (1.6, 2.0)], 0.14, mirror="y", **deep),
        hull([(9.4, [1.3, 0.9], {"off": [2.9, 2.9]}), (13.6, [1.6, 0.9], {"off": [4.6, 1.8]})], outline=BOX, mirror="y", **deep),
        hull([(12.2, [2.9, 1.2], {"off": [7.0, -0.35]}), (15.6, [2.7, 1.0], {"off": [6.7, -0.35]})], outline=BOX, mirror="y", ends=[None, "dark-opening"], **worn),
    ], [
        {"kind": "patches", "on": 0, "at": [2.9, 40], "list": [{"box": [-2.3, -1.5, 4.6, 3.0], "colour": dark}]},
        {"kind": "rib", "on": 0, "from": 7.0, "to": 8.3, "n": 2, "wide_m": 0.12, "high_m": 0.1, "clock": [-20, 78], **deep},
        {"kind": "rib", "on": 0, "from": 7.05, "to": 8.25, "n": 40, "along": True, "wide_m": 0.12, "high_m": 0.1, "clock": [-20, 78], **deep},
        {"kind": "rib", "on": 0, "from": 1.0, "to": 7.8, "n": 9, "wide_m": 0.5, "high_m": 0.16, "clock": [88, 100], **worn},
        {"kind": "rib", "on": 1, "from": 0.6, "to": 5.0, "n": 7, "wide_m": 0.35, "high_m": 0.16, "clock": [-30, 30], **deep},
    ], "two engine housings with a trench of pipes between them")
    lie = lambda x, y, up: [x, y, round(3.55 + 0.05 * x - (y - 4.2) * 0.36 + up, 3)]
    housing["bodies"].append(rods([[lie(x, 6.9, 0.2), lie(x, 9.9, 0.2)] for x in (1.2, 1.9, 2.6, 3.4, 4.4)] + [[lie(1.0, y, 0.24), lie(b, y, 0.24), w] for y, b, w in ((7.4, 4.8, 0.12), (8.3, 3.0, 0.26), (9.3, 4.6, 0.16))] + [[lie(3.6, 8.3, 0.2), lie(4.5, 8.3, 0.2), 0.34]], 0.1, mirror="y", material="steel-bare", colour="#6b5a4c"))
    # Amidships: a stub wing each side with three barrels under it, the raised spine, and the gun box beneath.
    core = hull([(-0.6, [6.6, 3.2], {"off": [0, -0.1]}), (W, [7.0, 3.1], {"off": [0, 0]})], outline=[[0.36, 1], [1, 0.1], [1, -0.55], [0.7, -1], [-0.7, -1], [-1, -0.55], [-1, 0.1], [-0.36, 1]], **rust)
    wing = hull([(5.0, [3.0, 1.9], {"off": [-0.2, 0.2]}), (9.4, [2.7, 1.6], {"off": [0, -0.2]}), (12.8, [2.3, 1.35], {"off": [0.1, -0.5]})], outline=[[0.75, 1], [1, 0.5], [1, -1], [-1, -1], [-1, 0.5], [-0.75, 1]], at=[3.0, 0, 0], aim=[0, 1, 0], mirror="y", **rust)
    mid = form(W, 12.8, [
        core, wing,
        rods([[[4.6, 11.3, z], [9.6, 11.3, z]] for z in (-0.45, -0.95, -1.45)], 0.17, mirror="y", **deep),
        hull([(-8.2, [1.35, 0.5], {"off": [0, 3.2]}), (-1.0, [1.35, 0.7], {"off": [0, 3.55]}), (W + 1.6, [1.2, 0.35], {"off": [0, 3.0]})], outline=[[0.8, 1], [1, -1], [-1, -1], [-0.8, 1]], **worn),
        hull([(-1.0, [2.3, 0.6], {"off": [0, -3.4]}), (1.0, [2.5, 1.5], {"off": [0, -4.1]}), (5.4, [2.3, 1.2], {"off": [0, -4.0]}), (6.2, [1.8, 0.8], {"off": [0, -3.8]})], outline=BOX, **worn),
        hull([(5.4, 0.55), (7.6, 0.5), (7.6, 0.24), (10.6, 0.22)], at=[0, 1.1, -4.1], mirror="y", ends=[None, "dark-opening"], **deep),
    ], [
        {"kind": "patches", "on": 1, "at": [9.3, 0], "run_deg": 0, "material": "paint-smooth", "list": [{"box": [-1.1, -2.0, 2.2, 4.0], "colour": gold}]},
        {"kind": "rib", "on": 3, "from": -7.6, "to": W + 0.8, "n": 15, "wide_m": 0.16, "high_m": 0.1, "clock": [-90, 90], **deep},
        {"kind": "rib", "on": 1, "from": 6.0, "to": 12.4, "n": 22, "wide_m": 0.12, "high_m": 0.08, "clock": [-120, -60], **worn},
    ], "stub wings, their guns, and the gun box below")
    # Forward: the long flat neck, its machinery showing through two slots, and the blunt nose.
    slab = [[0.4, 1], [1, 0.3], [1, -0.55], [0.72, -1], [-0.72, -1], [-1, -0.55], [-1, 0.3], [-0.4, 1]]
    neck = hull([(0, [7.0, 3.1]), (8.0, [6.1, 2.6], {"off": [0, -0.1]}), (N - 2.4, [5.0, 1.9], {"off": [0, -0.35]}), (N - 1.2, [4.7, 1.6], {"off": [0, -0.45]})], outline=slab, **rust)
    slope = 39
    fit = lambda x: (6.1 + (x - 8.0) * (5.0 - 6.1) / (N - 10.4), 2.6 + (x - 8.0) * (1.9 - 2.6) / (N - 10.4), -0.1 + (x - 8.0) * -0.25 / (N - 10.4))

    def on_slope(x, t, up):
        """A place on the neck's sloping shoulder: this far along it, `t` of the way down it, this far off it."""
        wide, high, off = fit(x)
        return [x, round(wide * (0.4 + 0.6 * t) + 0.35 * up, 3), round(off + high * (1 - 0.7 * t) + 0.93 * up, 3)]

    works = [[on_slope(a, t, 0.12), on_slope(b, t, 0.12), w] for a, b, t, w in (
        (11.6, 17.0, 0.25, 0.12), (11.8, 23.6, 0.36, 0.09), (12.4, 15.2, 0.5, 0.3), (15.8, 17.4, 0.45, 0.34), (17.9, 22.8, 0.24, 0.16), (18.0, 19.4, 0.48, 0.3), (20.0, 23.0, 0.5, 0.2), (13.0, 13.6, 0.3, 0.34), (21.0, 21.5, 0.33, 0.3), (24.2, 25.2, 0.42, 0.14))]
    works += [[on_slope(x, 0.2, 0.1), on_slope(x, 0.54, 0.1), 0.1] for x in (12.0, 14.4, 16.6, 18.8, 20.6, 22.4)]
    fore = form(N, 7.2, [
        neck,
        rods(works, 0.1, mirror="y", material="steel-bare", colour="#6b5a4c"),
        hull([(N - 2.6, [1.0, 1.3], {"off": [4.0, -0.7]}), (N - 0.9, [0.95, 1.1], {"off": [3.75, -0.75]}), (N - 0.2, [0.7, 0.7], {"off": [3.6, -0.8]})], outline=BOX, mirror="y", **rust),
        hull([(N - 1.6, [1.3, 0.9], {"off": [0, -0.8]}), (N, [1.1, 0.75], {"off": [0, -0.8]})], outline=BOX, **worn),
        hull([(-0.4, [2.3, 0.3], {"off": [0, 2.95]}), (4.0, [2.0, 0.3], {"off": [0, 2.75]}), (N - 3.0, [1.2, 0.12], {"off": [0, 1.55]})], outline=[[0.85, 1], [1, -1], [-1, -1], [-0.85, 1]], **rust),
    ], [
        *[{"kind": "patches", "on": 0, "at": [18.4, w * slope], "list": [{"box": [-7.0, -1.05, 12.6, 2.1], "colour": dark}, {"box": [-7.9, -0.9 if w > 0 else -0.4, 0.9, 1.3], "colour": dark}, {"box": [5.6, -1.05 if w > 0 else 0.0, 1.5, 1.05], "colour": dark}]} for w in (1, -1)],
        *[{"kind": "patches", "on": 0, "at": [3.9, w * slope], "material": "paint-smooth", "list": holed(-3.6, -1.6, 7.4, 3.2, [(-2.9, -1.0, 1.3, 2.0), (2.0, -0.6, 1.7, 1.2)], gold)} for w in (1, -1)],
        {"kind": "patches", "on": 4, "at": [2.0, 0], "material": "paint-smooth", "list": [{"box": [-1.2, -1.6, 2.4, 3.2], "colour": gold}]},
        {"kind": "rib", "on": 0, "from": 9.0, "to": N - 8.0, "n": 22, "wide_m": 0.45, "high_m": 0.14, "clock": [84, 100], **black},
        {"kind": "rib", "on": 0, "from": 9.0, "to": N - 8.0, "n": 22, "wide_m": 0.45, "high_m": 0.14, "clock": [-100, -84], **black},
    ], "a long flat neck with two slots of machinery, ribbed sides and a blunt nose")
    # The turret on her back: a ribbed cone, a post, and a shield of three plates with one barrel.
    T = 4.6
    turret = form(T, 4.9, [
        hull([(0, 2.1), (1.2, 2.1, {"hard": True}), (1.35, 1.95), (2.6, 0.7, {"hard": True}), (3.3, 0.5), (4.6, 0.45)], at=[T / 2, 0, 2.9], aim=[0, 0, 1], **deep),
        {"family": "panel", "at": [T / 2 - 0.9, 0, 6.2], "aim": [0, 0, 1], "outline": [[0, -1.2], [0, 1.2], [1.4, 1.75], [2.7, 1.2], [2.7, -1.2], [1.4, -1.75]], "thick_m": 0.3, **rust},
        {"family": "panel", "at": [T / 2 - 0.9, 1.45, 6.2], "aim": [0, 0, 1], "roll_deg": 32, "outline": [[0, 0], [1.4, 0.45], [2.7, 0], [2.3, 3.6], [0.9, 3.9], [0.4, 3.5]], "thick_m": 0.3, "mirror": "y", **rust},
        hull([(0, [0.5, 0.9]), (1.4, [0.4, 0.6])], outline=BOX, at=[T / 2 - 0.9, 0, 7.2], **deep),
        hull([(0, 0.35), (1.0, 0.35), (1.0, 0.13), (3.6, 0.13), (3.65, 0.26), (4.0, 0.2)], at=[T / 2, 0, 6.5], **worn),
    ], [{"kind": "rib", "on": 0, "from": 0.1, "to": 2.5, "n": 16, "along": True, "wide_m": 0.16, "high_m": 0.1, **worn}], "a cone, a post and a shield of three plates")
    skin = lambda b: 2 * sum((x1["x"] - x0["x"]) * 2 * (x0["r"][0] + x0["r"][1] + x1["r"][0] + x1["r"][1]) / 2 for x0, x1 in zip(b["stations"], b["stations"][1:]))
    return [
        piece("scorpio-drive", "Scorpio's main drive", "engine", D, 9.8, drive, {
            "thrust_n": fig(SCORPIO_THRUST_N, "N", "ours: about three g with full tanks; she lands and lifts on her own drive"),
            "exhaust_km_s": fig(3000.0, "km s-1", "ours: under a third of what the most deuterium fusion can give"),
            "fuel_j_per_kg": fig(8.8e13, "J kg-1", "deuterium fusion, 3.65 MeV for each two deuterons"),
            "plant_w_per_kg": fig(6.0e8, "W kg-1", "ours: what a drive of this mass needs for its push"),
            "mass_t": fig(60.0, "t", "ours"),
        }, seen, lines=("propellant", "power"), mix="deuterium", energy_from="fuel",
            rules=[{"kind": "keep_away", "v": 40, "why": "the drive's exhaust", "src": "pack choice"}],
            where={"light": "a pale glow in both mouths", "heat": "most leaves in the exhaust", "momentum": "pushes on its own exhaust", "energy": "deuterium fused in the drive"}),
        piece("scorpio-housings", "Scorpio's engine housings", "shell", H, 13.0, housing, {"area_m2": made(2 * skin(pods), "m2", "the skin of the two housings")}, seen),
        piece("scorpio-middle", "Scorpio's hold", "habitat", W, 12.8, mid, {"volume_m3": made(room_in(core), "m3", "the room inside its walls, wings not counted")}, seen),
        piece("scorpio-neck", "Scorpio's flight deck and neck", "habitat", N, 7.2, fore, {"volume_m3": made(room_in(neck), "m3", "the room inside its walls")}, seen),
        piece("scorpio-turret", "Scorpio's turret", "shell", T, 4.9, turret, {"area_m2": made(2 * math.pi * 2.1 * 2.6 + 2 * 2.7 * 9.8, "m2", "its cone, and both faces of its shield")}, seen),
        distort_drive("scorpio-star-drive", "Scorpio's photonic drive (fiction)", 4.4, 2.2, 60.0, SCORPIO_DISTORT),
    ]


SCORPIO_NAV = {
    "name": "Scorpio", "accel_g": 3.0, "sustained": False, "exhaust_km_s": 3000.0, "dry_t": SCORPIO_DRY_T, "wet_t": SCORPIO_WET_T, "fuels": ["deuterium"],
    "refuel": ["docking"], "crew": 5, "cargo_t": 0.0,
    "ftl": {"rule": RULES[1]["id"], "rating": SCORPIO_DISTORT, "fuel_t_per_pc": 0.02, "tank_t": 30.0, "fuel": "deuterium",
            "about": f"her photonic drive (fictional), fitted after they lost the Liberator: Time Distort Fifteen, about {STANDARD_C / 2 * SCORPIO_DISTORT:,.0f} times light"},
}


def scorpio():
    own = lambda k: f"{NS}.scorpio-{k}"
    return {
        "format": "sse.design/1", "id": f"{NS}.scorpio", "name": "Scorpio", "class": "ship",
        "about": "An old planet hopper, patched, rusty and temperamental, with a computer that grovels. She is what you fly when the "
                 "good ship is gone. Her guns are there to be looked at: they have no figures. Her size, weight and push are ours.",
        "made": {"build": {"format": "sse.build/1", "name": "Scorpio", "fuels": ["deuterium"], "crew": 5, "parts": [
            {"key": "hold", "part": own("middle")},
            {"key": "neck", "part": own("neck"), "on": "hold", "place": "front"},
            {"key": "housings", "part": own("housings"), "on": "hold", "place": "behind"},
            {"key": "tank", "part": "tank-4m", "on": "housings", "place": "bay", "length_m": 12.0, "radius_m": 2.1, "fuel": "deuterium"},
            {"key": "star-drive", "part": own("star-drive"), "on": "hold", "place": "bay"},
            {"key": "turret", "part": own("turret"), "on": "housings", "place": "bay"},
            {"key": "drive", "part": own("drive"), "on": "housings", "place": "behind"},
        ]}},
        "year": 2700, "fit_out": {"crew": 5},
    }


SIZE_PAGE = {
    "schema": "sse.page/1", "id": "sizes", "title": "How big are they?",
    "blocks": [
        {"block": "words", "words": "The programme gives no sizes that we could find, and fans disagree. These are the sizes used here."},
        {"block": "table", "columns": ["Ship", "Size", "Where it comes from", "Fans say"], "rows": [
            ["Liberator", "305 m long", "One of the smaller fan figures, about 1,000 ft", "197 to 900 m"],
            ["Space Command", "114 m across", "Our guess: full weight at the rim at four turns a minute", "No size found"],
            ["Scorpio", "60 m long", "Our pick, from the middle", "34 to 103 m"],
            ["London", "54 m long", "Gerard Duffy's scale sheet", "20 to 55 m"],
            ["Pursuit ship", "40 m long", "Our guess: room for a crew of three on two decks", "24 to 500 m"],
        ]},
        {"block": "words", "words": "To see them at one scale, open the postcard, All five, side by side."},
        {"block": "open", "words": "Open the postcards", "opens": {"screen": "postcards"}},
    ],
}


def build():
    return {
        "format": "sse.pack/2", "id": "fan.blakes-7", "version": VERSION, "kind": ["universe"], "kernel_range": "^0.1",
        "licence": "Unofficial fan pack about the television programme Blake's 7, in our own words, for free use at the table. No "
                   "text, music, stills or logos are copied. Not affiliated with or endorsed by any rights holder. Our own data: CC BY 4.0.",
        "provides": {"other": {
            "introduction": INTRODUCTION,
            "pages": [SIZE_PAGE],
            "about": {
                "label": "Blake's 7: ships and Space Command (unofficial fan pack)",
                "title": "Blake's 7: ships and Space Command (unofficial fan pack)",
                "text": "The Liberator, the London, the Scorpio, a Federation pursuit ship and Space Command, ready to open in the Shipyard, with the Standard by and Time Distort scales for their star drives, a page of their sizes, and two postcards.",
                "fictional": True,
                "note": "Free fan content. Not built into SSE4, not featured, never sold. Built by scripts/build-blakes-7-pack.py.",
            },
            "notice": {"text": "Unofficial fan content about Blake's 7. Not affiliated with or endorsed by the BBC or any other rights holder."},
            "credits": [
                "Blake's 7, created by Terry Nation (BBC, 1978 to 1981).",
                "The Liberator was designed by Roger Murray-Leach; the filming model was built by Space Models and finished by Martin "
                "Bower. The arrangement here follows that model's outline; it is built from the Shipyard's own parts.",
                "The Liberator's proportions were read off a side view of Gerard Duffy's model of the ship, and the London's outline and length off a scale sheet of the same artist's. No part of either model is copied.",
                "The London, the Scorpio, the pursuit ship and Space Command follow pictures of the filming models and of builders' models of them. Nothing is copied from any model.",
                "Standard by and Time Distort are the programme's own scales of speed. What they come to in light speeds is our reading.",
            ],
            "ftl_rules": RULES,
            "nav_ships": {"about": "The ships for voyages. Their star drives run on Standard by and Time Distort, which are this setting's, not physics.", "ships": {f"{NS}.liberator": NAV_SHIP, f"{NS}.london": LONDON_NAV, f"{NS}.pursuit-ship": PURSUIT_NAV, f"{NS}.scorpio": SCORPIO_NAV}},
            "palette": {"parts": [STAR_DRIVE, MAIN_DRIVE, cowl(), gold_band(), neck_root(), pod_drum(), *london_parts(), *command_parts(), *pursuit_parts(), *scorpio_parts()]},
            "designs": [liberator(), london(), pursuit_ship(), scorpio(), space_command()],
            "postcard_sets": [json.loads(CARDS.read_text(encoding="utf-8"))],
        }},
    }


def main():
    text = json.dumps(build(), indent=1, ensure_ascii=False) + "\n"
    if "--check" in sys.argv:
        if not OUT.exists() or OUT.read_text(encoding="utf-8") != text:
            raise SystemExit("stale: run python3 -I scripts/build-blakes-7-pack.py")
        return
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(text, encoding="utf-8")


if __name__ == "__main__":
    main()
