#!/usr/bin/env python3
"""Build the Another Bug Hunt fan pack (`store-packs/another-bug-hunt/pack.json`).

Run with `python3 -I scripts/build-another-bug-hunt-pack.py` (add `--check` to fail when pack.json is stale). Edit the
tables here, never pack.json.

Free, unofficial fan content (Alex, 25 Dec 2026: "build the star systems according to the adventure details"). The
adventure names the star's system, says its world is the sixth, and says what the ground there is like; it gives no
star, orbit, size, gravity, air or other world. So:
- STORY: what the adventure says, in our own words.
- OURS: the pack's own pick, chosen so that the physics gives the world described; the note says why.
Climate, weather, ground, rivers and where the jungle grows are worked out by SSE4 and never typed.
"""
import json
import math
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts" / "spaceflight"))
import flying_vehicles  # noqa: E402
import working_vehicles  # noqa: E402

OUT = ROOT / "store-packs" / "another-bug-hunt" / "pack.json"
# Taken in the app (BH1 log): each card is a view with its picture, so they are kept as they were taken.
CARDS = OUT.parent / "postcards.json"
NS = "fan.another-bug-hunt"
VERSION = "0.2.8"

G = 6.6743e-11
EARTH_KG, EARTH_M = 5.9722e24, 6.371e6
SUN_KG, SUN_M, SUN_W = 1.98841e30, 6.957e8, 3.828e26
AU = 1.495978707e11
HOUR = 3600.0


def ours(v, unit, note):
    return {"v": v, "unit": unit, "src": "pack-choice", "check": "authored", "note": note}


def story(v, unit, note):
    return {"v": v, "unit": unit, "src": "adventure", "check": "authored", "note": note}


def round_to(x, n=4):
    return float(f"{x:.{n}g}")


STAR = {
    "id": "samsa", "name": "Samsa", "kind": "star", "host": None, "values": {
        "body.mass": ours(round_to(1.15 * SUN_KG), "kg", "1.15 solar masses. The adventure names no star. A brighter one than the "
                          "Sun carries its mild zone further out, which leaves room for five worlds inside the sixth"),
        "body.radius": ours(round_to(1.212 * SUN_M), "m", "1.212 solar radii, SSE4's own figure for this mass and age"),
        "star.effective_temperature": ours(6147.0, "K", "SSE4's own figure for this mass and age: a yellow-white F8 star"),
        "star.luminosity": ours(round_to(1.890 * SUN_W), "W", "1.89 solar luminosities, SSE4's own figure for this mass and age"),
        "system.age_gyr": ours(3.0, "Gyr", "long enough for plants to have come ashore, well inside this star's steady life"),
    },
}


def world(n, mass, radius, au, ecc, day_h, tilt, why, **more):
    values = {
        "body.mass": ours(round_to(mass * EARTH_KG), "kg", f"{mass:g} Earth masses. {why}"),
        "body.radius": ours(round_to(radius * EARTH_M), "m", f"{radius:g} Earth radii"),
        "orbit.semi_major_axis": ours(round_to(au * AU, 5), "m", f"{au:g} au"),
        "orbit.eccentricity": ours(ecc, "1", "nearly round, as worlds this close together need to be" if n <= 6 else "nearly round: a giant on an oval path would in time upset the inner worlds"),
    }
    if day_h:
        values["body.rotation_period"] = ours(day_h * HOUR, "s", f"a {day_h:g} hour day")
        values["body.obliquity"] = ours(tilt, "deg", "a small tilt, so the rains stay over the same ground" if n == 6 else "no source gives its tilt")
    roman = ("I", "II", "III", "IV", "V", "VI", "VII", "VIII")[n - 1]
    # A row's id is its address (`body:5` is Samsa VI), which its ground, storms and woods are drawn from and its postcards
    # were taken at. Never change one: the world would be another world, and the postcards would point at nothing.
    return {"id": str(n - 1), "name": f"Samsa {roman}", "kind": "planet", "host": "samsa", "values": {**values, **more}}


def air(bar, **shares):
    out = {"atmosphere.surface_pressure": ours(bar * 1e5, "Pa", f"{bar:g} bar")}
    out["atmosphere.main"] = ours(max(shares, key=shares.get), "substance", "its main gas")
    return out | {f"atmosphere.composition.{g}": ours(v, "1", "by volume") for g, v in shares.items()}


def samsa():
    return {
        "title": "Samsa",
        "about": "The Samsa system of Another Bug Hunt. The adventure gives a name, a sixth world under jungle and rain, and nothing "
                 "else about the sky, so the star, the orbits and the other seven worlds are ours, chosen so the physics gives the "
                 "world described. Its climate, storms, rivers and woods are worked out, and differ in every campaign.",
        "bodies": [
            STAR,
            world(1, 0.5, 0.78, 0.13, 0.01, None, 0, "Bare rock and iron, one face to the star"),
            world(2, 2.2, 1.25, 0.215, 0.01, None, 0, "A heavy rock, too hot to hold an air"),
            world(3, 6.8, 2.45, 0.35, 0.01, None, 0, "Kept some of the gas it was born in", **air(100.0, h2=0.83, he=0.15, ch4=0.02)),
            world(4, 0.35, 0.73, 0.56, 0.01, 31.0, 14.0, "Small and dry"),
            world(5, 1.2, 1.05, 0.87, 0.01, 2900.0, 3.0, "Lost its seas to its own heat, as Venus did", **air(70.0, co2=0.96, n2=0.04)),
            world(6, 0.93, 0.975, 1.39, 0.01, 27.0, 7.0, "The adventure's people walk, climb and run there with no word about weight, so it is close to Earth's", **{
                "hydrosphere.water_mass": ours(9.0e20, "kg", "about two thirds of Earth's oceans: enough for storms and rivers, with land left over"),
                **air(1.35, n2=0.787, o2=0.2, ar=0.01, co2=0.003),
                "field.tilt": ours(52.0, "deg", "its own field, as strong as its core makes it, leans between Neptune's (47 degrees) and Uranus's (59), so the lights round its "
                                   "magnetic poles pass over warm jungle and not only over the ends of the world"),
                "field.tilt_longitude": ours(-155.0, "deg", "the side it leans to: west of the colony, so the lights in a storm lie across the way a ship comes in to land"),
                "life.pigment.flora": story("chlorophyll", "pigment", "a jungle; the green is ours"),
                "life.plants.growth": story("jungle", "growth", "lush jungle all round the base"),
            }),
            world(7, 240.0, 11.4, 4.9, 0.005, 11.0, 6.0, "A gas giant"),
            world(8, 19.0, 4.1, 12.5, 0.005, 17.0, 24.0, "An ice giant"),
        ],
        "regions": [],
        "sources": SOURCES,
    }


SOURCES = [
    {"id": "adventure", "status": "read",
     "text": "Another Bug Hunt, version 1.2 (Tuesday Knight Games, 2023), read on 25 Dec 2026 for place facts only."},
    {"id": "pack-choice", "status": "authored",
     "text": "This pack's own pick. The adventure gives no figure; the note says why this one."},
]


SAND, ORANGE, GREY, DARK, CONCRETE = "#C9C5B8", "#C98A35", "#8E9291", "#3A3633", "#55585A"


def design(id_, name, about, crew, parts, class_="site", **more):
    build = {"format": "sse.build/1", "name": name, **more, "parts": parts}
    if crew:
        build["crew"] = crew
    return {"format": "sse.design/1", "id": f"{NS}.{id_}", "name": name, "class": class_, "about": about, "made": {"build": build}}


# How far the paved ground of each reaches, m (ours); the ground under it is levelled a little wider.
STATION_M, HALLS_M, TOWER_M = 52.0, 40.0, 11.0

# --- Parts of this pack's own: bodies given by outlines, in metres. ---


def geo(v, unit):
    return {"v": round_to(v, 9), "unit": unit, "src": "geometry", "mark": "derived", "why": "worked out from its outlines"}


def skin(bodies):
    """The walls and ends of bodies between outlines, m^2, as the kernel works them (build.rs `solid_size`)."""
    def flat(c):
        return 0.5 * sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(c, c[1:] + c[:1]))

    total = 0.0
    for b in bodies:
        rows = b["rows"]
        for (x0, c0), (x1, c1) in zip(rows, rows[1:]):
            n, h = len(c0), x1 - x0
            for i in range(n):
                j = (i + 1) % n
                d = (h, c1[j][0] - c0[i][0], c1[j][1] - c0[i][1])
                e = (h, c1[i][0] - c0[j][0], c1[i][1] - c0[j][1])
                total += 0.5 * math.hypot(d[1] * e[2] - d[2] * e[1], d[2] * e[0] - d[0] * e[2], d[0] * e[1] - d[1] * e[0])
        total += flat(rows[0][1]) + flat(rows[-1][1])
    return total


def part(pid, name, bodies, src, long=None, wide=None):
    """A shell made of bodies: each {rows: [(metres along it, [(across, up), ...])], tone?, smooth?}, its middle line at (0, 0).
    Parts drawn in one frame share its length and reach."""
    long = long or max(b["rows"][-1][0] for b in bodies)
    wide = wide or math.ceil(max(math.hypot(*c) for b in bodies for _, cs in b["rows"] for c in cs))
    ends = [{"id": i, "place": i, "size_m": 4.0, "lines": ["air", "people", "power", "propellant"], "at": [x, 0, 0], "facing": [f, 0, 0]}
            for i, x, f in (("front", long, 1), ("behind", 0, -1))]
    solids = [{**({"tone": b["tone"]} if "tone" in b else {}), **({"smooth": True} if b.get("smooth") else {}),
               "stations": [{"at": round(x / long, 6), "corners": [[round(y / wide, 5), round(z / wide, 5)] for y, z in cs]} for x, cs in b["rows"]]} for b in bodies]
    return {"id": f"{NS}.{pid}", "name": name, "kind": "shell", "alone": False, "figures": {"area_m2": geo(skin(bodies), "m2")}, "points": ends,
            "shape": {"hint": "box", "length_m": long, "radius_m": wide, "span_m": 2 * wide, "solids": solids, "shape_src": src},
            "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "comes in one size (ours)"}}


def turned(cs, at, turn_deg):
    c, s = math.cos(math.radians(turn_deg)), math.sin(math.radians(turn_deg))
    return [(at[0] + x * c - y * s, at[1] + x * s + y * c) for x, y in cs]


def block(at, wide, deep, low, high, turn=0.0, tone=None):
    """An upright block, `wide` by `deep` m round a spot, turned anticlockwise."""
    cs = turned([(-wide / 2, -deep / 2), (wide / 2, -deep / 2), (wide / 2, deep / 2), (-wide / 2, deep / 2)], at, turn)
    return {"rows": [(low, cs), (high, cs)], **({"tone": tone} if tone else {})}


def drum(at, long, r, middle, turn=0.0, tone=None, steps=14):
    """A drum on its side, its middle line `middle` m up, what is under the ground left off."""
    rows = []
    low = -math.pi / 2 if middle >= r else -math.asin(middle / r)
    for k in range(steps + 1):
        a = low + (math.pi / 2 - low) * k / steps
        w = max(0.05, r * math.cos(a))
        h = max(0.0, middle + r * math.sin(a))
        rows.append((h, turned([(-long / 2, -w), (long / 2, -w), (long / 2, w), (-long / 2, w)], at, turn)))
    return {"rows": rows, **({"tone": tone} if tone else {})}


def ring(at, outer, inner, low, high, n=24, share=1.0, tone=None):
    """A wall round a spot in `n` lengths, each filling `share` of its place."""
    out = []
    for k in range(n):
        a, b = 2 * math.pi * k / n, 2 * math.pi * (k + share) / n
        cs = [(at[0] + r * math.cos(t), at[1] + r * math.sin(t)) for r, t in ((inner, a), (outer, a), (outer, b), (inner, b))]
        out.append({"rows": [(low, cs), (high, cs)], **({"tone": tone} if tone else {})})
    return out


OURS = "ours: drawn for this pack; the arrangement is the adventure's, every size is ours"
# The shaft by the wall's end, east and north of the yard's middle, and how wide it is, m.
SHAFT, SHAFT_R = (-15.0, -8.0), 20.0


def heron_parts():
    spokes = [block((SHAFT[0] + 9.5 * math.cos(a), SHAFT[1] + 9.5 * math.sin(a)), 17.0, 0.9, 4.2, 5.4, math.degrees(a), "trim") for a in (2 * math.pi * k / 8 for k in range(8))]
    round_ = [(SHAFT[0] + 3.2 * math.cos(math.pi * k / 8), SHAFT[1] + 3.2 * math.sin(math.pi * k / 8)) for k in range(16)]
    pit = [(SHAFT[0] + (SHAFT_R - 2.4) * math.cos(math.pi * k / 12), SHAFT[1] + (SHAFT_R - 2.4) * math.sin(math.pi * k / 12)) for k in range(24)]
    halls = []
    for north in (25.0, 0.0, -25.0):
        halls += [drum((4, north), 50, 9.6, 5.0)]
        halls += [drum((x, north), 1.6, 10.3, 5.0) for x in (-17, -5, 7, 19)]
        # The house over the wheel at the hill end, and the mouth its water leaves by at the river end.
        halls += [block((24, north), 13, 21.5, 0, 17.5), block((24, north), 13.3, 17, 11.5, 14.5, tone="dark")]
    mouths = []
    for north in (25.0, 0.0, -25.0):
        mouths += [drum((-23, north), 5, 7.4, 5.0), drum((-25.6, north), 0.5, 5.9, 5.0, tone="dark")]
    return [
        part("shaft-ring", "turbine shaft, its ring", ring(SHAFT, SHAFT_R, SHAFT_R - 2.4, 0, 3.6), OURS),
        part("shaft-frame", "turbine shaft, the frame over it",
             [{"rows": [(0.0, pit), (0.25, pit)], "tone": "dark"}, *spokes, {"rows": [(3.0, round_), (7.0, round_)]}, *ring(SHAFT, SHAFT_R + 0.4, SHAFT_R - 2.8, 3.6, 4.4, 12)], OURS),
        part("yard-rail", "yard rail", ring((0, 0), STATION_M - 1.0, STATION_M - 1.35, 0, 1.15, 32, 0.86), OURS),
        part("great-hangar", "great hangar", [drum((0, 0), 34, 13, 1.5), *[drum((x, 0), 0.9, 13.5, 1.5) for x in (-13, -4.5, 4.5, 13)], block((-17.1, 0), 0.5, 17, 0, 9.5, tone="dark"), block((17.1, 0), 0.5, 6, 0, 4, tone="dark")], OURS),
        part("turbine-halls", "turbine halls", halls, OURS),
        part("turbine-mouths", "turbine outlets", mouths, OURS),
    ]


def on_slab(parts):
    """Ways to put a part on the slab by its spot, metres east and north of the middle, and on another part."""
    def put(key, part, east, north, **k):
        spot = {"ring_m": round(math.hypot(east, north), 2), "clock_deg": round(math.degrees(math.atan2(east, north)) % 360, 2)} if east or north else {}
        parts.append({"key": key, "part": part, "on": "slab", "place": "front", **spot, **k})

    def on(key, part, under, place="front", **k):
        parts.append({"key": key, "part": part, "on": under, "place": place, **k})

    return put, on


def turbine_halls():
    """STORY: three great drums in a row by the station, below the dam, their water let out to the river. North is up the
    valley and the river is to the west. Their sizes are ours."""
    parts = [{"key": "slab", "part": "slab", "radius_m": HALLS_M, "length_m": 1.5, "paint": CONCRETE}]
    put, on = on_slab(parts)
    put("halls", f"{NS}.turbine-halls", 0, 0, paint=SAND)
    put("mouths", f"{NS}.turbine-mouths", 0, 0, paint=GREY)
    for i, north in enumerate((36, -36)):
        put(f"mast-{i + 1}", "truss", -12, north, length_m=16.0, radius_m=0.3)
        on(f"lamp-{i + 1}", "area-light", f"mast-{i + 1}")
    return design("turbine-halls", "Heron turbine halls", "Three great turbine drums in a row at the foot of the dam, sunk in their floor, each with its house and its outlet to the river. Their sizes are ours", 0, parts)


def heron():
    """The terraforming station at the dam's top. STORY gives the arrangement: a wide round shaft at the end of the wall
    under an open frame, a paved yard with a hangar and tanks behind; the turbine halls stand below (turbine_halls).
    North is up the valley, and the wall comes in from the west. Every size is ours."""
    parts = [{"key": "slab", "part": "slab", "radius_m": STATION_M, "length_m": 1.5, "paint": CONCRETE}]
    put, on = on_slab(parts)
    put("ring", f"{NS}.shaft-ring", 0, 0, paint=SAND)
    put("frame", f"{NS}.shaft-frame", 0, 0, paint=GREY)
    put("rail", f"{NS}.yard-rail", 0, 0, paint=GREY)
    put("hangar", f"{NS}.great-hangar", 24, 25, paint=ORANGE)
    # Tanks in two rows, the vent stack over the reactor, and the rooms people use.
    for i, (east, north) in enumerate(((24, -8), (33, -8), (24, -18), (33, -18))):
        put(f"tank-{i + 1}", "tank-10m", east, north, length_m=8.0, radius_m=3.8, paint=SAND)
    put("stack", "hull-section", 13, -34, length_m=22.0, radius_m=2.6, ends=[1, 0.75], paint=CONCRETE)
    on("stack-light", "beacon", "stack")
    put("offices", "room-workshop", 28, -33, paint=SAND)
    put("plant", "room-power", 2, 36, paint=SAND)
    put("stores", "room-stores", -10, 36, paint=ORANGE)
    for i, (east, north) in enumerate(((-24, 30), (8, 12), (6, -44), (44, 4))):
        put(f"mast-{i + 1}", "truss", east, north, length_m=14.0, radius_m=0.3)
        on(f"lamp-{i + 1}", "area-light", f"mast-{i + 1}")
    return design("heron-station", "Heron Terraforming Station",
                  "A half-built terraforming plant at the end of a dam: a wide round turbine shaft under an open frame, a paved yard with a great hangar, tanks and a vent stack. Its sizes are ours",
                  40, parts)


def radio_tower():
    """STORY: the tall radio tower across the river from the station, at the dam's other end: a control room with a walk
    round it at the top, and a very large dish on its roof. Its height is ours."""
    return design("radio-tower", "Radio tower", "A tall round tower with a control room, a railed walk round it and a great dish on the roof, across the dam from the station. Its height is ours", 0, [
        {"key": "slab", "part": "slab", "radius_m": TOWER_M, "length_m": 1.0, "paint": CONCRETE},
        {"key": "foot", "part": "hull-section", "on": "slab", "place": "front", "length_m": 6.0, "radius_m": 6.5, "ends": [1, 0.8], "paint": CONCRETE},
        {"key": "shaft", "part": "hull-section", "on": "foot", "place": "front", "length_m": 40.0, "radius_m": 4.4, "ends": [1, 0.86], "paint": SAND},
        {"key": "flare", "part": "hull-section", "on": "shaft", "place": "front", "length_m": 3.0, "radius_m": 8.0, "ends": [0.48, 1], "paint": CONCRETE},
        {"key": "walk", "part": "hull-section", "on": "flare", "place": "front", "length_m": 0.4, "radius_m": 9.2, "paint": GREY},
        {"key": "sill", "part": "hull-section", "on": "walk", "place": "front", "length_m": 1.1, "radius_m": 7.0, "paint": SAND},
        {"key": "windows", "part": "hull-section", "on": "sill", "place": "front", "length_m": 1.6, "radius_m": 6.8, "paint": "#16191B"},
        {"key": "roof", "part": "hull-section", "on": "windows", "place": "front", "length_m": 1.3, "radius_m": 7.4, "ends": [1, 0.94], "paint": SAND},
        {"key": "neck", "part": "hull-section", "on": "roof", "place": "front", "length_m": 3.5, "radius_m": 1.4, "paint": GREY},
        {"key": "dish", "part": "dish", "on": "neck", "place": "front", "radius_m": 9.0},
        {"key": "light", "part": "beacon", "on": "shaft", "place": "hull", "along": 0.97, "clock_deg": 0},
        {"key": "light-2", "part": "beacon", "on": "roof", "place": "hull", "along": 0.9, "clock_deg": 180},
    ])


# --- The ship in the hills. STORY: huge, alien, grown more than built, down in the crags for a long time and not dead.
# Alex, 26 Dec 2026: 400 to 600 m long and 100 m or more tall, ribbed like a carapace, lopsided, black and deep green,
# damaged but able to fly. Its shape is this pack's own and follows nobody's drawing. ---

LONG_M, REACH_M = 520.0, 100.0


def bent(points, t):
    """A smooth line through (t, value) points, or a line given as a sum."""
    if callable(points):
        return points(t)
    for (a, u), (b, v) in zip(points, points[1:]):
        if t <= b:
            f = (t - a) / (b - a)
            return u + (v - u) * f * f * (3 - 2 * f)
    return points[-1][1]


def grown(x0, x1, across, up, wide, tall, plates=0, lap=0.07, n=24, rows=44, keel=0.8, smooth=True):
    """A grown hull from x0 to x1 m: its line and its half width and half height as (share along, metres); `plates` laps
    round it, each standing out a little at its after edge; flatter under the keel."""
    out = []
    cuts = sorted({round(k / rows, 5) for k in range(rows + 1)} | {round(k / plates + d, 5) for k in range(1, plates) for d in (-0.002, 0.002)}) if plates else [k / rows for k in range(rows + 1)]
    for t in cuts:
        step = 1.0 + lap * (1 - (t * plates) % 1.0) if plates else 1.0
        w, h, y, z = bent(wide, t) * step, bent(tall, t) * step, bent(across, t), bent(up, t)
        cs = []
        for k in range(n):
            a = 2 * math.pi * k / n
            c, s = math.cos(a), math.sin(a)
            cs.append((y + w * c, z + h * s * (1 if s > 0 else keel)))
        out.append((round(x0 + (x1 - x0) * t, 3), cs))
    return {"rows": out, "smooth": smooth}


# The great hull: a crescent, bowed to one side, humped behind the middle, its bow hooked down. It starts a little up the ship, over its drives.
HULL_FROM = 6.0
SPINE = dict(across=[(0, 34), (0.25, 12), (0.55, -16), (0.8, -4), (1, 48)], up=[(0, -6), (0.3, 8), (0.62, 12), (0.85, -4), (1, -40)],
             wide=[(0, 30), (0.1, 33), (0.34, 52), (0.6, 43), (0.82, 25), (0.95, 12), (1, 4)], tall=[(0, 24), (0.1, 28), (0.36, 53), (0.62, 40), (0.82, 25), (0.95, 13), (1, 4)])


def spine(x, k):
    return bent(SPINE[k], min(1.0, max(0.0, (x - HULL_FROM) / (LONG_M - HULL_FROM))))


def on_hull(x, clock_deg, out=1.0):
    """A spot on the great hull's skin (across, up), `clock_deg` round from its top, `out` times as far as the skin is."""
    a = math.radians(clock_deg)
    return spine(x, "across") + out * spine(x, "wide") * math.sin(a), spine(x, "up") + out * spine(x, "tall") * math.cos(a) * (1 if math.cos(a) > 0 else 0.8)


def tendon(x0, x1, clock, sway, turns, phase, thick):
    """A cord grown along the hull's skin, swaying round it, thick in the middle and thin where it sinks in."""
    def at(t, k):
        return on_hull(x0 + (x1 - x0) * t, clock + sway * math.sin(2 * math.pi * turns * t + phase), 0.99 + 0.04 * math.sin(math.pi * t))[k]

    swell = lambda t: thick * (0.25 + 0.75 * math.sin(math.pi * t) ** 0.6) * (1 + 0.22 * math.sin(2 * math.pi * 9 * t + phase))
    return grown(x0, x1, lambda t: at(t, 0), lambda t: at(t, 1), swell, swell, n=8, rows=54, keel=1.0)


def hook(x, clock, reach, back, thick):
    """A swept horn off the hull, curving astern to a point: its root is ahead of its tip."""
    foot = on_hull(x, clock, 0.9)
    a = math.radians(clock)
    # Along the ship from the tip (astern) to the root: it lies closer to the hull the further forward.
    away = lambda t: reach * (1 - t) ** 1.7
    line = lambda k, s: (lambda t: foot[k] + s * away(t))
    swell = lambda t: thick * (0.04 + 0.96 * math.sin(math.pi / 2 * min(1.0, t * 1.15)) ** 1.2) * (1 if t < 0.87 else max(0.1, 1 - (t - 0.87) / 0.14))
    return grown(x - back, x, line(0, math.sin(a)), line(1, math.cos(a)), swell, swell, n=10, rows=18, keel=1.0)


# The high pod's line and half width, from 2 m to 318 m up the ship.
HIGH_POD, HIGH_POD_WIDE = [(0, 78), (0.3, 70), (0.6, 46), (1, 16)], [(0, 17), (0.3, 27), (0.65, 25), (1, 4)]


def vent(x, up):
    """A dark slit in the high pod's side, 16 m long."""
    line = lambda t: (lambda q: bent(HIGH_POD, q) + 0.9 * bent(HIGH_POD_WIDE, q))((x + 16 * t - 2) / 316)
    return {**grown(x, x + 16, line, lambda t: up, [(0, 0.5), (0.5, 4.5), (1, 0.5)], [(0, 1), (0.5, 8), (1, 1)], n=12, rows=6), "tone": "dark"}


def hulk_parts():
    src = "ours: drawn for this pack, after nobody's ship"
    in_frame = lambda pid, name, bodies: part(pid, name, bodies, src, LONG_M, REACH_M)
    # Ribs under the skin, closer together towards the bow, no two alike.
    arches, x = [], 58.0
    for i in range(19):
        long = 9.0 - 0.22 * i
        w, h, y, z = (spine(x + long / 2, k) for k in ("wide", "tall", "across", "up"))
        k = 1.045 + 0.03 * ((i * 7) % 5) / 4
        arches.append(grown(x, x + long, [(0, y), (1, y)], [(0, z), (1, z)], [(0, w * 0.95), (0.4, w * k), (1, w * 0.95)], [(0, h * 0.95), (0.4, h * k), (1, h * 0.95)], rows=6))
        x += 26.5 - 0.62 * i + 3.0 * ((i * 5) % 4 - 1.5)
    cords = [tendon(*c) for c in (
        (30, 470, 8, 9, 1.3, 0.0, 5.2), (52, 420, 26, 12, 1.1, 1.7, 3.8), (24, 390, -22, 10, 1.6, 0.6, 4.6), (90, 500, -44, 9, 1.2, 2.4, 3.6),
        (40, 350, 52, 11, 0.9, 3.0, 4.2), (150, 505, 70, 8, 1.4, 0.4, 3.2), (36, 440, -72, 10, 1.0, 1.1, 4.4), (120, 490, 100, 9, 1.2, 2.0, 3.0), (60, 380, -104, 8, 1.3, 2.8, 3.4))]
    hooks = [hook(*c) for c in ((330, 14, 34, 96, 7.5), (262, -20, 40, 110, 8.5), (404, -12, 24, 70, 5.5), (196, 30, 30, 92, 7.0), (372, 62, 26, 84, 5.5), (300, -66, 30, 100, 6.5), (452, 24, 16, 52, 4.0))]
    return [
        in_frame("carapace", "grown hull", [grown(HULL_FROM, LONG_M - 14, **SPINE, plates=13, lap=0.055, rows=38)]),
        in_frame("brood-pods", "grown side pods", [
            # A high pod fused along the outside of the bow's curve, a long low one that runs out past it as a prong.
            grown(2, 318, across=HIGH_POD, up=[(0, 2), (0.5, 20), (1, 16)], wide=HIGH_POD_WIDE, tall=[(0, 17), (0.3, 30), (0.65, 26), (1, 4)], plates=8, lap=0.05),
            grown(4, LONG_M, across=[(0, -26), (0.3, -46), (0.62, -56), (0.85, -22), (1, 18)], up=[(0, -14), (0.5, -18), (0.85, -26), (1, -52)], wide=[(0, 14), (0.3, 22), (0.62, 15), (0.9, 7), (1, 1.5)], tall=[(0, 14), (0.3, 20), (0.62, 14), (0.9, 7), (1, 1.5)], plates=12, lap=0.05, rows=40),
            grown(150, 286, across=[(0, 40), (1, 20)], up=[(0, 40), (0.5, 52), (1, 46)], wide=[(0, 3), (0.45, 20), (1, 3)], tall=[(0, 3), (0.45, 16), (1, 3)]),
            grown(262, 352, across=[(0, -40), (1, -30)], up=[(0, 26), (0.5, 38), (1, 30)], wide=[(0, 2), (0.45, 14), (1, 2)], tall=[(0, 2), (0.45, 12), (1, 2)]),
            grown(330, 410, across=[(0, 14), (1, 18)], up=[(0, 32), (0.5, 38), (1, 22)], wide=[(0, 2), (0.45, 12), (1, 2)], tall=[(0, 2), (0.45, 9), (1, 2)]),
        ]),
        in_frame("rib-arches", "grown ribs", arches),
        in_frame("tendons", "grown cords", cords),
        in_frame("back-hooks", "swept horns", hooks),
        # Where it breathes: dark slits along the high pod, and the wound that brought it down.
        in_frame("vents", "vents", [
            *[vent(56 + 30 * i, 16 + 2 * i) for i in range(5)],
            {**grown(356, 402, lambda t: on_hull(356 + 46 * t, -34, 0.8)[0], lambda t: on_hull(356 + 46 * t, -34, 0.8)[1], [(0, 1), (0.4, 13), (1, 2)], [(0, 1), (0.4, 13.5), (1, 2)], n=9, rows=7, smooth=False), "tone": "dark"},
        ]),
    ]


def grown_drive():
    """What pushes it. Nobody knows how, so the figures are only what it would take to lift it off, said to be ours."""
    drive = next(q for q in json.loads((ROOT / "store-packs/starship-parts/pack.json").read_text(encoding="utf-8"))["provides"]["other"]["palette"]["parts"] if q["id"] == "fusion-drive")
    long, wide = 30.0, 33.0
    outline = [[0, 1], [0.08, 0.98], [0.2, 0.82], [0.4, 0.7], [0.6, 0.72], [0.82, 0.84], [1, 0.88]]
    room = sum(math.pi / 3 * (b[0] - a[0]) * long * (a[1] ** 2 + a[1] * b[1] + b[1] ** 2) * wide**2 for a, b in zip(outline, outline[1:]))
    why = "ours: nobody knows how it works; enough to lift the ship off a world like this one"
    f = drive["figures"]
    at = lambda q: {**q, "at": [long if q["place"] == "front" else 0, 0, 0]}
    return {**drive, "id": f"{NS}.grown-drive", "name": "grown drive",
            "figures": {**f, "volume_m3": {**f["volume_m3"], "v": round_to(room, 9)}, "mass_t": {**f["mass_t"], "v": DRIVE_T, "why": "ours"},
                        "plant_w_per_kg": {**f["plant_w_per_kg"], "v": round_to(DRIVE_N * f["exhaust_km_s"]["v"] * 1000 / 2 / (DRIVE_T * 1000), 4), "why": "ours: its push times half its exhaust speed, over its mass"},
                        "thrust_n": {"v": DRIVE_N, "unit": "N", "src": "pack-choice", "mark": "authored", "why": why}},
            "points": [at(q) for q in drive["points"]],
            "shape": {"hint": "lathe", "length_m": long, "radius_m": wide, "profile": outline, "look": "outline", "shape_src": "ours: a wide mouth on a waist"}}


# The biggest drive's mass, t, and push, N; the others go by their room.
DRIVE_T, DRIVE_N = 20000.0, 8.0e8

SHELL, RIDGE, FLESH = "#141D19", "#26352A", "#2A2724"


def hulk():
    parts = [{"key": "hull", "part": f"{NS}.carapace", "paint": SHELL}]
    for key, pid, paint in (("pods", "brood-pods", "#18221E"), ("ribs", "rib-arches", RIDGE), ("cords", "tendons", "#1F2C22"), ("horns", "back-hooks", "#34382E"), ("vents", "vents", FLESH)):
        parts.append({"key": key, "part": f"{NS}.{pid}", "on": "hull", "place": "bay", "along": 0.5, "paint": paint})
    # One maw behind each of the three bodies, across and up from the ship's middle line.
    for i, (across, up, wide, long) in enumerate(((34, -6, 33, 30), (78, 2, 20, 24), (-26, -14, 17, 20))):
        parts.append({"key": f"maw-{i + 1}", "part": f"{NS}.grown-drive", "on": "hull", "place": "behind", "ring_m": round(math.hypot(across, up), 2),
                      "clock_deg": round(math.degrees(math.atan2(across, up)) % 360, 2), "length_m": long, "radius_m": wide, "paint": "#1A1816"})
    # What it flies on is a stand-in: hydrogen in one great bladder, heated by what a flask of fusion fuel gives.
    parts.append({"key": "bladder", "part": "tank-10m", "on": "hull", "place": "bay", "along": 0.45, "length_m": 120.0, "radius_m": 24.0, "fuel": "hydrogen"})
    parts.append({"key": "sac", "part": "fusion-fuel-flask", "on": "hull", "place": "bay", "along": 0.2, "length_m": 14.0, "radius_m": 8.0})
    return design("hill-ship", "The ship in the hills",
                  f"A grown thing {LONG_M:.0f} m long and about 100 m high: ribbed, plated and lopsided, black and deep green, holed along one side. It is damaged, and it can still fly. Its size, shape and drives are ours",
                  0, parts, class_="ship", fuels=["hydrogen"])


def sites():
    """Where things stand, metres from the landing zone, drawn with the valley running south. STORY: the station at one end
    of a dam and the radio tower at the other; Greta Base down the valley in the woods, an hour on foot (4 km, OURS), where
    the dam's water goes when it spills, in sight of the landing zone, where those who step off a drop ship see it ahead of them (Alex,
    2 Jan 2027: "within sight, so it's an easy walk"; about 150 m is OURS: clear of the engines, two minutes' walk); a ship in the hills behind the station, half a
    day's scramble (Alex, 26 Dec 2026: about 10 km). Found on the ground, it is all turned to lie along the river."""
    base, station = (150, 0), (-550, 4000)

    def at(d, name, east, north, **k):
        return {"design": d, "name": name, "east_m": east, "north_m": north, **k}

    return [{
        "id": f"{NS}.samsa-vi-sites", "name": "Samsa VI colony", "setting": ["river", "dam", "hills", "storm"],
        # STORY: a dam across the river, its walkway open to walk on, its lake nearly at the top. That it is 60 m high is Alex's
        # (26 Dec 2026), and so is digging the valley wider for a bigger lake.
        "dam": {"name": "Heron Dam", "height_m": 60, "freeboard_m": 1.5, "basin": {"long_m": 3000, "half_m": 300, "deep_m": 20}},
        "about": "Heron Station at one end of a 60 m dam and the radio tower at the other, its turbine halls below; Greta Base and the landing zone down the valley, where a storm over the dam floods; something in the hills 10 km off that players are never told of; and The Metamorphosis and a drop ship in orbit",
        "things": [
            at("landing-pad", "landing zone", 0, 0, near="flood plain", level_m=26, flood_deep_m=-2),
            at("modular-base", "Greta Base", *base, near="flood plain", level_m=48, flood_deep_m=2.5),
            at("light-tower", "pad light", 6, 19),
            at("light-tower", "track light", 75, 10),
            at("light-tower", "door light", base[0] + 14, base[1] - 26),
            at("light-tower", "garage light", base[0] - 30, base[1] + 2),
            at(f"{NS}.heron-station", "Heron Station", *station, near="dam", level_m=STATION_M + 2),
            at(f"{NS}.radio-tower", "radio tower", *station, near="dam's far end", level_m=TOWER_M + 2),
            at(f"{NS}.turbine-halls", "turbine halls", *station, near="below the dam", level_m=HALLS_M + 2),
            at(f"{NS}.hill-ship", "the ship in the hills", station[0] + 8200, station[1] + 5700, near="hills", wrecked="a landing, a long time ago", faces_deg=300, buried=0.33, gm_only=True,
               # Alex, 27 Dec 2026: "amopng mountains or hilly peaks to disguide it". The world's own hills are too smooth here, so crags are raised.
               peaks={"high_m": 380, "off_m": 400}),
            at("fan.mothership-ships.metamorphosis", "The Metamorphosis", 0, 0, height_km=400),
            at("sse.starship-parts.dunlin", "drop ship", 0, 0, height_km=300),
        ],
    }]


# The line that opens the pack's text is Alex's (25 Dec 2026).
TITLE = "Another Bug Hunt: Samsa and its sixth world (unofficial fan pack)"


def build():
    # The colony's own transport, for jungle and river.
    truck_parts, truck_designs = working_vehicles.of(["capybara", *flying_vehicles.JUNGLE], lambda v, unit, why: {"v": v, "unit": unit, "src": "pack-choice", "mark": "authored", "why": why}, f"{NS}.")
    return {
        "format": "sse.pack/2", "id": NS, "version": VERSION, "kind": ["universe"], "kernel_range": "^0.1",
        "requires": [{"id": "sse.starship-parts", "range": "^0.1"}, {"id": "fan.mothership-ships", "range": "^0.1"}],
        # A licence the store knows; whose names these are is in the notice.
        "licence": "CC-BY-4.0",
        "provides": {"other": {
            "about": {
                "label": TITLE, "title": TITLE,
                "text": "We are not compatible with Mothership. We make Mothership compatible with physics. The Samsa system, eight worlds round a yellow-white star, with Samsa VI under jungle and storm; and the places on it "
                        "to put down in one press: a landing pad with Greta Base in sight along a lit track down the valley, Heron Station at the end of a 60 m dam with a lake behind it, a radio tower at the other end, three turbine halls below, and The Metamorphosis "
                        "and a drop ship overhead. You need the adventure to run it: the story is not here.",
                "fictional": True,
                "note": "Free fan content. Not built into SSE4, not featured, never sold. Built by scripts/build-another-bug-hunt-pack.py.",
            },
            "notice": {"text": "Unofficial fan content for Another Bug Hunt, an adventure for the Mothership roleplaying game. Not affiliated "
                               "with or endorsed by Tuesday Knight Games or the adventure's writers and artists."
                               " The pack's own data is CC BY 4.0; that covers nothing of theirs. No text, art, maps, plans or logos are copied, and the names belong to their owners."},
            "credits": [
                "Another Bug Hunt (Tuesday Knight Games, 2023): the names, and what is said of the places, retold in our own words.",
                "The star, orbits, sizes, air and the other seven worlds are this pack's own; climate, storms, ground and jungle are worked out by SSE4.",
            ],
            "introduction": {
                "headline": "Another Bug Hunt: Mothership, made compatible with physics",
                "what": "A storm-soaked jungle world, a colony that has stopped answering, and the ship that brought you.",
                "how": [
                    "The quick way: on Postcards, press The landing drop. It offers to put Samsa VI colony down, waits for the storm, and flies the drop ship in. To keep a landing of your own, press Take a postcard on the way down: pressing it flies that landing again.",
                    "By hand: go to Samsa, right-click Samsa VI, the sixth world out, and press Land, then Find a place for Samsa VI colony: jungle beside a river whose valley holds a 60 m dam, hills and a storm on its way. Then Go to just before the storm.",
                    "Press Put something here, then Samsa VI colony: the dam and its lake, the station at one end and the radio tower at the other, the pad and the base a short walk apart down the valley, where the storm's water goes, and two ships in orbit, all in one press.",
                    "Pick a drop ship and a time of day, and press Land. For jungle and rivers there is the Capybara river truck: once down, press Put something here, pick it under Ground vehicles, then press Drive. The arrow keys drive.",
                    "Everything you put down starts known to you alone, the ship in the hills included. When the players should know of a place, open Ships and stations on the Edit or Play desk and press the eye beside its name; press it again to hide it. "
                    "Tick Players know of it before you put the colony down and they know of all of it but the ship in the hills.",
                    "To give the station or the hills caves of your own, land there, press Shape the ground and pick a tool under Under the ground: a tunnel, a room, a shaft, or a cave made wider or joined to another.",
                ],
            },
            "systems": {"samsa": samsa()},
            "palette": {"parts": [*heron_parts(), *hulk_parts(), grown_drive(), *truck_parts]},
            "designs": [heron(), turbine_halls(), radio_tower(), hulk(), *truck_designs],
            "base_vehicles": working_vehicles.parked(["capybara", *flying_vehicles.JUNGLE], f"{NS}."),
            "groups": sites(),
            "postcard_sets": [json.loads(CARDS.read_text(encoding="utf-8"))],
        }},
    }


def main():
    # Rows of plain numbers sit on one line each.
    text = re.sub(r"\[\s+(-?[\d.][-\d.,\se]*?)\s+\]", lambda m: "[" + re.sub(r"\s+", " ", m[1]) + "]", json.dumps(build(), indent=1, ensure_ascii=False)) + "\n"
    if "--check" in sys.argv:
        if not OUT.exists() or OUT.read_text(encoding="utf-8") != text:
            raise SystemExit("stale: run python3 -I scripts/build-another-bug-hunt-pack.py")
        return
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(text, encoding="utf-8")


if __name__ == "__main__":
    main()
