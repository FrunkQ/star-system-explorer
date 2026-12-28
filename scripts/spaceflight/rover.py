"""Apollo's lunar roving vehicle: its parts, their looks and its design, and where the three were left.

Sizes are the drawing in NASA's report on how the Apollo 15 rover drove (SOURCES `lrv-mobility`, figure 1): 2.286 m between
axles, 1.83 m between wheels, tyres 0.818 m across and 0.229 m wide, 3.10 m long, 1.138 m to the top of its seats, 0.432 m
clear under its chassis unloaded, 209.6 kg with its batteries. What stands on it (dish, camera, console, tool carrier) is
read off the photographs, to about five centimetres. Looks (`form`) change no figure.

build_craft.py puts these with the other historic craft. Run by itself, this ends their flight logs where they were parked (after build_departed_logs.py):
  python3 -I scripts/spaceflight/rover.py    then build_crews.py --index, for logs/index.json
"""
import datetime
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from form_kit import around, form, hull, rods  # noqa: E402

SOURCES = {
    "lrv-mobility": "N. C. Costes, J. E. Farmer, E. B. George, Mobility performance of the lunar roving vehicle: terrestrial studies, Apollo 15 results, NASA TR R-401 (1972), figures 1 to 3, https://ntrs.nasa.gov/citations/19730008090",
    "photo-lrv": "NASA photographs AS15-88-11901 (Apollo 15's rover where it was left) and AS17-147-22526 (Apollo 17's, driven bare before it was loaded), https://images.nasa.gov/details/as15-88-11901 (public domain)",
}
WHY = "lrv-mobility: figure 1"
SEEN = "estimated: read off photo-lrv against the sizes in lrv-mobility"

# The chassis's frame: x from the tail of the rear tyres to the nose of the front ones, z from the middle of its side rails.
L = 3.104
TYRE_R, TYRE_W = 0.409, 0.229
REAR, FRONT = TYRE_R, TYRE_R + 2.286
AXLE_Z = -0.05
HUB_Y = (1.83 - TYRE_W) / 2
ORANGE, WHITE, BEIGE, GREY = "#9a5038", "#d8d6cc", "#a89f86", "#8d8f92"
ALLOY = {"material": "truss-metal", "colour": "#b4b5b3"}
SHEET = {"material": "paint-smooth"}


def box(x0, x1, y0, y1, z0, z1, **kw):
    half, off = [(y1 - y0) / 2, (z1 - z0) / 2], [(y0 + y1) / 2, (z0 + z1) / 2]
    return hull([(x0, half, {"off": off}), (x1, half, {"off": off})], outline=[[-1, 1], [1, 1], [1, -1], [-1, -1]], **kw)


def tilted(at, aim, long, wide, high, **kw):
    """A box standing on a point, `long` the way it is aimed."""
    return hull([(0, [wide / 2, high / 2]), (long, [wide / 2, high / 2])], outline=[[-1, 1], [1, 1], [1, -1], [-1, -1]], at=at, aim=aim, **kw)


def chassis():
    side = 0.66
    frame = [[[0.95, side, 0], [2.24, side, 0]], [[0.95, 0, 0], [2.24, 0, 0], 0.02], [[0.95, -side, 0], [0.95, side, 0]], [[2.24, -side, 0], [2.24, side, 0]], [[1.6, -side, 0], [1.6, side, 0], 0.02],
             [[0.04, 0.5, 0], [0.95, 0.5, 0]], [[0.04, -0.5, 0], [0.04, 0.5, 0]], [[2.24, 0.5, 0], [2.93, 0.5, 0]], [[2.93, -0.5, 0], [2.93, 0.5, 0]]]
    # Each wheel on two arms, one over the other, from the chassis's corner to its hub.
    arms = [[[x + d, 0.5, z], [x, HUB_Y, AXLE_Z + 0.4 * z], 0.016] for x in (REAR, FRONT) for d in (-0.2, 0.2) for z in (0.03, -0.09)]
    mirrored = [r for r in frame if r[0][1] == r[1][1] and r[0][1] > 0]
    fender = hull([(0, TYRE_R + 0.05), (0.03, TYRE_R + 0.075), (0.24, TYRE_R + 0.075), (0.27, TYRE_R + 0.05)], curved=True, clock=[-78, 84], ends=["open", "open"], at=[REAR, HUB_Y - 0.02, AXLE_Z], aim=[0, 1, 0],
                  mirror="y", array=[{"n": 2, "step": [FRONT - REAR, 0, 0]}], colour=ORANGE, **SHEET)
    return form(L, 0.6, [
        rods([r for r in frame if r not in mirrored], 0.027, **ALLOY),
        rods(mirrored + arms, 0.027, mirror="y", **ALLOY),
        # The floor under the crew's boots, and the deck its electronics and batteries ride on in front under white blankets.
        box(0.97, 2.22, -0.64, 0.64, 0.015, 0.03, material="paint-smooth", colour="#8b8a83"),
        box(2.28, 2.9, -0.47, 0.47, 0.0, 0.17, material="felt-white", colour="#c9c6ba"),
        box(0.08, 0.92, -0.47, 0.47, 0.0, 0.03, material="paint-smooth", colour="#8b8a83"),
        fender,
        # Handholds at the sides of the floor, and the toe bars.
        rods([[[1.35, 0.68, 0.03], [1.35, 0.68, 0.2]], [[1.35, 0.68, 0.2], [1.6, 0.68, 0.2]], [[1.6, 0.68, 0.2], [1.6, 0.68, 0.03]], [[2.1, 0.12, 0.13], [2.1, 0.58, 0.13]], [[2.1, 0.12, 0.13], [2.16, 0.12, 0.03]], [[2.1, 0.58, 0.13], [2.16, 0.58, 0.03]]], 0.011, mirror="y", **ALLOY),
    ], [], "lrv-mobility figure 1; arms, blankets and fenders after photo-lrv")


SEATS_AT, SEATS_L = 0.86, 1.24


def seats():
    pan, top = 0.226, 0.678
    tube = [[[1.0, 0.13, pan], [1.45, 0.13, pan]], [[1.0, 0.57, pan], [1.45, 0.57, pan]], [[1.45, 0.13, pan], [1.45, 0.57, pan]], [[1.0, 0.13, pan], [0.88, 0.13, top]], [[1.0, 0.57, pan], [0.88, 0.57, top]], [[0.88, 0.13, top], [0.88, 0.57, top]],
            [[1.42, 0.15, pan], [1.42, 0.15, 0.03]], [[1.42, 0.55, pan], [1.42, 0.55, 0.03]], [[1.02, 0.15, pan], [1.02, 0.15, 0.03]], [[1.02, 0.55, pan], [1.02, 0.55, 0.03]]]
    lean = [0.12 / math.hypot(0.12, top - pan), 0, -(top - pan) / math.hypot(0.12, top - pan)]
    strap = {"material": "paint-smooth", "colour": BEIGE, "mirror": "y"}
    f = form(SEATS_L, 0.6, [
        rods(tube, 0.012, mirror="y", **ALLOY),
        # Webbing: bands of it across the seat and up the back.
        box(1.02, 1.1, 0.14, 0.56, pan, pan + 0.008, array=[{"n": 4, "step": [0.11, 0, 0]}], **strap),
        tilted([0.885, 0.35, top - 0.02], lean, 0.075, 0.42, 0.008, array=[{"n": 4, "step": [0.105 * lean[0], 0, 0.105 * lean[2]]}], **strap),
        box(1.02, 1.44, 0.24, 0.3, pan + 0.01, pan + 0.016, material="paint-smooth", colour=WHITE, mirror="y"),
        # Between the seats, the arm rest and the T-shaped handle it was driven by.
        rods([[[1.7, 0, 0.03], [1.7, 0, 0.34], 0.03], [[1.7, 0, 0.34], [1.72, 0, 0.46], 0.012], [[1.72, -0.06, 0.46], [1.72, 0.06, 0.46], 0.014], [[1.88, 0, 0.03], [1.88, 0, 0.46], 0.022], [[1.88, 0, 0.45], [1.96, 0, 0.5], 0.03]], 0.02, **ALLOY),
        box(1.5, 1.76, -0.055, 0.055, 0.3, 0.35, material="paint-smooth", colour=WHITE),
        # The console: its face to the crew, its blank back to the road.
        tilted([1.86, 0, 0.5], [0.77, 0, 0.64], 0.2, 0.34, 0.2, material="paint-smooth", colour=WHITE),
        tilted([1.858, 0, 0.5], [0.77, 0, 0.64], 0.004, 0.29, 0.16, material="paint-smooth", colour="#4a4b4d"),
    ], [], SEEN)
    # Written above in the chassis's frame, and moved to its own.
    for b in f["bodies"]:
        if "rods" in b:
            b["rods"] = [[[p[0] - SEATS_AT, *p[1:]] for p in q[:2]] + q[2:] for q in b["rods"]]
        elif "at" in b:
            b["at"] = [b["at"][0] - SEATS_AT, *b["at"][1:]]
        else:
            b["at"] = [-SEATS_AT, 0, 0]
    return f


def gear():
    """What the astronauts put on it: the umbrella dish and the television camera in front, the stubby aerial on the console, the tools behind."""
    up = 1.62
    dish_at, aim = [2.86, 0.36, up], [0.2, 0.1, 0.97]
    ribs = []
    n = math.sqrt(sum(a * a for a in aim))
    a = [v / n for v in aim]
    u = [a[2], 0, -a[0]]
    m = math.hypot(*u)
    u = [v / m for v in u]
    w = [a[1] * u[2] - a[2] * u[1], a[2] * u[0] - a[0] * u[2], a[0] * u[1] - a[1] * u[0]]
    for i in range(8):
        c, s = math.cos(math.pi * i / 4), math.sin(math.pi * i / 4)
        ribs.append([dish_at, [round(dish_at[k] + 0.17 * a[k] + 0.485 * (c * u[k] + s * w[k]), 4) for k in range(3)], 0.005])
    tip = [round(dish_at[k] + 0.5 * a[k], 4) for k in range(3)]
    return form(L, 0.6, [
        rods([[[2.86, 0.36, 0], dish_at, 0.02], [[2.86, 0.36, 0.7], [2.7, 0.2, 0.1], 0.01], [dish_at, tip, 0.01], *ribs,
              [[2.88, -0.3, 0], [2.88, -0.3, 0.62], 0.016], [[1.86, 0.12, 0.6], [1.86, 0.12, 1.15], 0.011],
              [[0.12, -0.45, 0.03], [0.12, -0.45, 0.72]], [[0.12, 0.45, 0.03], [0.12, 0.45, 0.72]], [[0.12, -0.45, 0.72], [0.12, 0.45, 0.72]], [[0.12, -0.45, 0.4], [0.12, 0.45, 0.4]]], 0.013, **ALLOY),
        {"family": "dish", "at": dish_at, "aim": aim, "r": 0.48, "depth": 0.17, "material": "paint-smooth", "colour": "#b9ad92"},
        hull([(0, 0.05), (0.09, 0.05)], at=tip, aim=aim, material="paint-smooth", colour=WHITE),
        # The camera in its gold film, on its motor.
        box(2.78, 3.06, -0.37, -0.23, 0.66, 0.8, material="paint-smooth", colour="#b28a30"),
        box(2.82, 2.94, -0.35, -0.25, 0.55, 0.66, material="paint-smooth", colour="#b28a30"),
        hull([(0, 0.055), (0.07, 0.055), (0.071, 0.03), (0.2, 0.026)], at=[1.86, 0.12, 1.12], aim=[0, 0, 1], material="paint-smooth", colour=WHITE),
        # The tool carrier: a gate behind the seats, bags for what was picked up, scoops and tongs on end.
        box(0.14, 0.34, -0.42, 0.42, 0.06, 0.5, material="paint-smooth", colour="#c9c7bd"),
        hull([(0, 0.012), (0.75, 0.012)], at=[0.08, -0.36, 0.1], aim=[0, 0, 1], array=[{"n": 5, "step": [0, 0.18, 0]}], material="truss-metal"),
    ], [], SEEN)


def wheel():
    """A tyre woven of zinc-coated piano wire with titanium chevrons riveted on half of it, on a spun aluminium disc. x from its inner side out."""
    W, R = TYRE_W, TYRE_R
    return form(W, R, [
        hull([(0, 0.3), (0.02, 0.365), (0.065, 0.4), (0.115, R - 0.004), (0.165, 0.4), (0.21, 0.365), (W, 0.3)], curved=True, ends=["open", "open"], material="paint-smooth", colour="#75777a"),
        # The disc, dished outwards to the hub, and the motor and its drive on the inner side.
        hull([(0.05, 0.3), (0.06, 0.3), (0.12, 0.2), (0.15, 0.1), (0.2, 0.075), (0.215, 0.06)], ends=[None, None], material="panel-nickel", colour="#b9bab6"),
        hull([(-0.12, 0.09), (0.05, 0.11)], material="paint-smooth", colour="#6d6e70"),
        # Chevrons: slats slanting out from the middle of the tread, one way on one side and the other on the other.
        tilted([0.114, 0, R - 0.006], [0.76, 0.6, -0.2], 0.1, 0.02, 0.012, material="truss-metal", colour="#94938e", array=[around(24)]),
        tilted([0.114, 0, R - 0.006], [-0.76, 0.6, -0.2], 0.1, 0.02, 0.012, material="truss-metal", colour="#94938e", array=[around(24)]),
    ], [], "lrv-mobility: tyre 32 by 9 inches, chevrons over half the tread; photo-lrv")


def slab(z0, z1, y=0.66, x0=0.0, x1=1.0, R=0.6):
    c = [[-y / R, z0 / R], [y / R, z0 / R], [y / R, z1 / R], [-y / R, z1 / R]]
    return {"stations": [{"at": x0, "corners": c}, {"at": x1, "corners": c}]}


# What it can do (GV2): read by the driving blocks, `sse.drive.*`, with the world it is on.
DROVE = "lrv-mobility: "


def fig(v, unit, why, mark="cited"):
    return {"v": v, "unit": unit, "src": "lrv-mobility", "mark": mark, "why": why}


MOTOR = {"drive_w": fig(186.0, "W", DROVE + "a quarter of a horsepower in each wheel"), "geared_m_s": fig(3.9, "m s-1", DROVE + "about 14 km/h, as fast as its harmonic drives turn; downhill it was seen to go faster"),
         "efficiency": fig(0.8, "1", "estimated: a small motor and its harmonic drive", "authored")}
CARRIES = {"load_t": fig(0.44, "t", DROVE + "970 lb: two astronauts in their suits, tools and rocks"), "turn_radius_m": fig(3.05, "m", DROVE + "ten feet, front and rear wheels steering together"),
           "store_j": fig(3.14e7, "J", "two batteries of 36 V and 121 ampere hours")}

FIXED = {"law": "fixed", "stretch": False, "widen": False, "src": WHY}


def parts(part, pt):
    """The rover's parts, made with build_craft.py's own `part` and `pt`."""
    def flat(p, solids):
        p["shape"]["solids"] = solids
        return p

    ends = [pt("front", "front", [L, 0, 0], [1, 0, 0]), pt("behind", "behind", [0, 0, 0], [-1, 0, 0])]
    hubs = [pt(id_, "port", [x, s * HUB_Y, AXLE_Z], [0, s, 0], lines=["power"]) for id_, x, s in (("w1", REAR, 1), ("w2", FRONT, 1), ("w3", REAR, -1), ("w4", FRONT, -1))]
    out = [
        flat(part("lrv-chassis", "Lunar rover chassis, batteries and fenders", "truss", "box", L, 0.6, points=ends + hubs, figures=CARRIES, year=1971, alone=True, scale=FIXED, why=WHY), [slab(0.0, 0.04, x0=0.31, x1=0.72), slab(0.0, 0.17, 0.5, 0.72, 0.94), slab(0.0, 0.04, 0.5, 0.02, 0.31)]),
        flat(part("lrv-seats", "Lunar rover seats, hand controller and console", "truss", "box", SEATS_L, 0.6, points=[pt("front", "front", [SEATS_L, 0, 0], [1, 0, 0]), pt("behind", "behind", [0, 0, 0], [-1, 0, 0])], year=1971, scale=FIXED, why=SEEN), [slab(0.2, 0.24, x0=0.11, x1=0.48), slab(0.24, 0.68, x0=0.02, x1=0.08), slab(0.4, 0.62, 0.17, 0.8, 0.94)]),
        flat(part("lrv-gear", "Lunar rover dish, camera and tool carrier", "truss", "box", L, 0.6, points=ends, year=1971, scale=FIXED, why=SEEN), [slab(0.06, 0.5, 0.42, 0.04, 0.11), slab(0.0, 1.6, 0.02, 0.915, 0.925)]),
        part("lrv-wheel", "Lunar rover wire wheel, with its own motor", "legs", "lathe", TYRE_W, TYRE_R, look="wheel", points=[pt("hub", "behind", [0, 0, 0], [-1, 0, 0], lines=["power"])], figures=MOTOR, year=1971, scale=FIXED, why=WHY),
    ]
    looks = {"lrv-chassis": chassis, "lrv-seats": seats, "lrv-gear": gear, "lrv-wheel": wheel}
    for p in out:
        p["form"] = looks[p["id"]]()
    return out


def designs(B, design):
    b = B("Lunar Roving Vehicle")
    c = b.add("lrv-chassis", key="chassis")
    b.add("lrv-seats", c, "front", key="seats", sink_m=round(L - SEATS_AT, 4))
    b.add("lrv-gear", c, "front", key="gear", sink_m=L)
    for w in ("w1", "w2", "w3", "w4"):
        b.add("lrv-wheel", c, "port", point=w, key=f"wheel-{w[1]}", sym="wheels")
    d = design("lunar-roving-vehicle", "Lunar Roving Vehicle", b, year=1971, cls="vehicle", structure_t=0.2096, crew=2,
               about="The car Apollo 15, 16 and 17 drove on the Moon: two seats of webbing on an aluminium frame, a motor in each wire wheel, and 210 kg in all. It could carry more than twice its own weight, and each was left where its camera could watch the crew lift off.")
    d["vehicle"] = {"moves": "rolls"}
    return [d]


BY_JCAT = {"D00394": "lunar-roving-vehicle", "D00455": "lunar-roving-vehicle", "D00470": "lunar-roving-vehicle"}

# --- Where they were left ----------------------------------------------------------------------------------------------
PLACE = "its place is NASA's measurement from orbit (LROC, 2016), read at second hand and not yet against the table itself; which way it faces is not recorded"
# Each rover's log from GCAT (build_departed_logs.py) knows its landing and no more: this gives it a name a person looks for,
# what it did, and one last piece, from when it was parked for good, where it still stands.
# log, name, launch (UTC), parked (hours, minutes, seconds after launch), TT less UTC, lat, lon, source, what is said
PARKED = [
    ("lrv-1", "Lunar rover LRV-1", "1971-07-26 13:34:00", (167, 35, 24), 42, 26.13174, 3.63803, "nasa-apollo-15-mission-report", "Apollo 15's rover, driven by Scott and Irwin over 27.9 km by Hadley Rille, where it was left to watch them go."),
    ("lrv-2", "Lunar rover LRV-2", "1972-04-16 17:54:00", (170, 27, 9), 42, -8.9729, 15.5037, "nasa-apollo-16-mission-report", "Apollo 16's rover, driven by Young and Duke over 26.7 km in the Descartes Highlands, where it was left to watch them go."),
    ("lrv-3", "Lunar rover LRV-3", "1972-12-07 05:33:00", (167, 39, 57), 43, 20.1896, 30.7769, "nasa-apollo-17-mission-report", "Apollo 17's rover, driven by Cernan and Schmitt over about 36 km in the valley of Taurus-Littrow, where it was left to watch them go."),
]


def parked(log, name, launch, after, tt, lat, lon, src, about):
    """The log with its last piece written, over any written here before."""
    h, m, s = after
    t = datetime.datetime.strptime(launch, "%Y-%m-%d %H:%M:%S") + datetime.timedelta(hours=h, minutes=m, seconds=s)
    from_s = round((t - datetime.datetime(2000, 1, 1, 12)).total_seconds()) + tt
    kept = [p for p in log["pieces"] if p["src"] != src]
    assert kept[-1]["from_s"] < from_s, log["construct"]
    kept[-1]["to_s"] = from_s
    return {**log, "name": name, "about": about, "pieces": [*kept, {"from_s": from_s, "state": {"kind": "landed", "body": "u:sol/sys:sun/body:earth/body:moon", "lat_deg": lat, "lon_deg": lon},
                                                                  "mark": "estimated", "src": src, "writer": "pack", "why": "parked for the last time, at the hour the mission report gives; " + PLACE}]}


if __name__ == "__main__":
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../store-packs/sol-today/logs/departed")
    for cid, *rest in PARKED:
        path = os.path.join(out, cid + ".json")
        with open(path, encoding="utf-8") as fh:
            log = parked(json.load(fh), *rest)
        with open(path, "w", encoding="utf-8") as fh:
            fh.write(json.dumps(log, ensure_ascii=False) + "\n")
        print(cid, log["pieces"][-1]["from_s"])
