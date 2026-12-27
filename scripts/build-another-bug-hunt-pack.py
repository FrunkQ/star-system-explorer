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
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "store-packs" / "another-bug-hunt" / "pack.json"
# Taken in the app (BH1 log): each card is a view with its picture, so they are kept as they were taken.
CARDS = OUT.parent / "postcards.json"
NS = "fan.another-bug-hunt"
VERSION = "0.2.1"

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


def design(id_, name, about, crew, parts):
    build = {"format": "sse.build/1", "name": name, "parts": parts}
    if crew:
        build["crew"] = crew
    return {"format": "sse.design/1", "id": f"{NS}.{id_}", "name": name, "class": "site", "about": about, "made": {"build": build}}


def heron():
    """The terraforming station. STORY gives the arrangement: a great round tower at the end of the dam, a hall of three
    big drums below it along the river, a paved yard with a hangar and tanks behind, a 60 m chimney. Every size but the
    chimney's is ours. The dam and lake come next (DM1): SSE4 cannot yet hold water behind a wall."""
    parts = [{"key": "slab", "part": "slab", "radius_m": 50.0, "length_m": 1.5, "paint": CONCRETE}]

    def put(key, part, clock, ring, **k):
        parts.append({"key": key, "part": part, "on": "slab", "place": "front", "ring_m": ring, "clock_deg": clock, **k})

    def on(key, part, under, place="front", **k):
        parts.append({"key": key, "part": part, "on": under, "place": place, **k})

    def spot(east, north):
        return round(math.degrees(math.atan2(east, north)) % 360, 2), round(math.hypot(east, north), 2)

    # The round tower: a stone drum, a wider gallery, and the control room under a ring of lights.
    put("tower", "hull-section", *spot(20, 27), length_m=20.0, radius_m=14.0, ends=[1, 0.94], paint=CONCRETE)
    on("gallery", "habitat-10m", "tower", length_m=5.0, radius_m=16.0, paint=SAND)
    on("control", "habitat-10m", "gallery", length_m=5.0, radius_m=7.0, paint=GREY)
    # Three drums side by side on their stands, each lying square to the river, with a wheel at its landward end.
    for i, north in enumerate((3, -14, -31)):
        put(f"stand-{i + 1}", "truss", *spot(12, north), length_m=17.0, radius_m=0.8)
        on(f"wheel-{i + 1}", "hull-section", f"stand-{i + 1}", "port", point="port2", length_m=3.0, radius_m=8.0, paint=GREY)
        on(f"drum-{i + 1}", "hull-section", f"wheel-{i + 1}", length_m=15.0, radius_m=5.5, paint=SAND)
        on(f"cap-{i + 1}", "hull-section", f"drum-{i + 1}", length_m=3.0, radius_m=5.5, ends=[1, 0.5], paint=GREY)
    # The yard behind: hangar, tanks and the chimney.
    put("hangar-east", "room-garage", *spot(-18, 26), paint=ORANGE)
    put("hangar-west", "room-garage", *spot(-30, 26), paint=ORANGE)
    for i, north in enumerate((6, -4, -14)):
        put(f"tank-{i + 1}", "tank-10m", *spot(-10, north), length_m=7.0, radius_m=3.6, paint=SAND)
    put("chimney", "hull-section", *spot(-30, -14), length_m=60.0, radius_m=4.0, ends=[1, 0.7], paint=CONCRETE)
    on("chimney-light", "beacon", "chimney")
    for i, (east, north) in enumerate(((-6, 40), (-6, -42))):
        put(f"mast-{i + 1}", "truss", *spot(east, north), length_m=14.0, radius_m=0.3)
        on(f"lamp-{i + 1}", "area-light", f"mast-{i + 1}")
    return design("heron-station", "Heron Terraforming Station",
                  "A half-built terraforming plant on a river bank: a round control tower, a row of three great drums, a yard with hangar and tanks, and a 60 m chimney. Its sizes are ours and its dam is still to come",
                  40, parts)


def radio_tower():
    """STORY: the tall radio tower across the river from the station, at the dam's other end. Its height is ours."""
    return design("radio-tower", "Radio tower", "A tall round tower with a railed platform and a dish, across the river from the station. Its height is ours", 0, [
        {"key": "slab", "part": "slab", "radius_m": 9.0, "length_m": 1.0, "paint": CONCRETE},
        {"key": "shaft", "part": "hull-section", "on": "slab", "place": "front", "length_m": 46.0, "radius_m": 4.0, "ends": [1, 0.9], "paint": SAND},
        {"key": "platform", "part": "hull-section", "on": "shaft", "place": "front", "length_m": 2.0, "radius_m": 6.0, "paint": GREY},
        {"key": "dish", "part": "dish", "on": "platform", "place": "front", "radius_m": 4.5},
        {"key": "light", "part": "beacon", "on": "shaft", "place": "hull", "along": 0.97, "clock_deg": 0},
    ])


# STORY: huge, burnt, bulbous, long and tapering, down in the crags for about a century, its engines some 18 m off the
# ground. Its size and shape in figures are ours: hull sections from the nose, each (length, radius at the lower end,
# radius at the upper end), metres. It lies along a hillside, below the tops of the trees round it (Alex, 26 Dec 2026).
HULK = [(14.0, 3.0, 7.0), (24.0, 7.0, 12.0), (30.0, 12.0, 15.0), (34.0, 15.0, 14.0), (30.0, 14.0, 10.0), (18.0, 10.0, 5.0)]


def hulk():
    parts = []
    for i, (long, low, high) in enumerate(HULK):
        wide = max(low, high)
        parts.append({"key": f"hull-{i + 1}", "part": "hull-section-fluted", **({"on": f"hull-{i}", "place": "front"} if i else {}),
                      "length_m": long, "radius_m": wide, "ends": [round(low / wide, 4), round(high / wide, 4)], "paint": DARK if i % 2 else "#2B2725"})
    parts.append({"key": "crown", "part": "tank-round", "on": f"hull-{len(HULK)}", "place": "front", "length_m": 6.0, "radius_m": 5.0, "paint": DARK})
    return design("hill-wreck", "Wreck in the hills",
                  f"A burnt, bulbous hull {sum(h[0] for h in HULK) + 6:.0f} m long, lying where it fell. A stand-in: the size and shape are ours, and it is only a hull",
                  0, parts)


def sites():
    """Where things stand, metres from the landing pad. STORY: a short walk north to the base; the station an hour on
    foot north-west of it on a river bank, 20 minutes by carrier; a wreck six hours north in the mountains, 45 minutes by carrier, and
    four hours from the station. A carrier at 10 km/h makes that 3.3 and 7.5 km, which are OURS."""
    base = (95, 150)

    def at(d, name, east, north, **k):
        return {"design": d, "name": name, "east_m": east, "north_m": north, **k}

    return [{
        "id": f"{NS}.samsa-vi-sites", "name": "Samsa VI colony", "setting": ["river", "hills", "storm"],
        "about": "The landing pad, Greta Base, Heron Station on the nearest river with its radio tower on the far bank, a wreck in the hills 7.5 km north, and The Metamorphosis and a drop ship in orbit",
        "things": [
            at("landing-pad", "landing zone", 0, 0),
            at("modular-base", "Greta Base", *base),
            at("light-tower", "pad light", 6, 17),
            at("light-tower", "track light", 52.6, 62.2),
            at("light-tower", "door light", 109, 124),
            at("light-tower", "garage light", 65, 152),
            at(f"{NS}.heron-station", "Heron Station", base[0] - 2200, base[1] + 2500, near="river"),
            at(f"{NS}.radio-tower", "radio tower", base[0] - 2200, base[1] + 2500, near="far bank"),
            at(f"{NS}.hill-wreck", "wreck", base[0] + 500, base[1] + 7480, near="hills", wrecked="a landing, about a century ago"),
            at("fan.mothership-ships.metamorphosis", "The Metamorphosis", 0, 0, height_km=400),
            at("sse.starship-parts.dunlin", "drop ship", 0, 0, height_km=300),
        ],
    }]


# The line that opens the pack's text is Alex's (25 Dec 2026).
TITLE = "Another Bug Hunt: Samsa and its sixth world (unofficial fan pack)"


def build():
    return {
        "format": "sse.pack/2", "id": NS, "version": VERSION, "kind": ["universe"], "kernel_range": "^0.1",
        "requires": [{"id": "sse.starship-parts", "range": "^0.1"}, {"id": "fan.mothership-ships", "range": "^0.1"}],
        # A licence the store knows; whose names these are is in the notice.
        "licence": "CC-BY-4.0",
        "provides": {"other": {
            "about": {
                "label": TITLE, "title": TITLE,
                "text": "We are not compatible with Mothership. We make Mothership compatible with physics. The Samsa system, eight worlds round a yellow-white star, with Samsa VI under jungle and storm; and the places on it "
                        "to put down in one press: a landing pad, Greta Base, Heron Station on its river bank, a radio tower across the water, and The Metamorphosis "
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
                    "Make a system, From your packs: press Samsa. Samsa VI is the sixth world out.",
                    "Right-click Samsa VI and press Land, then Find a place for Samsa VI colony: closed jungle, a river, hills and a storm on its way. Then Go to just before the storm.",
                    "Press Put something here, then Samsa VI colony: the pad and the base, the station on the river bank, and two ships in orbit, all in one press.",
                    "Pick a drop ship and a time of day, and press Land.",
                ],
            },
            "systems": {"samsa": samsa()},
            "designs": [heron(), radio_tower(), hulk()],
            "groups": sites(),
            "postcard_sets": [json.loads(CARDS.read_text(encoding="utf-8"))],
        }},
    }


def main():
    text = json.dumps(build(), indent=1, ensure_ascii=False) + "\n"
    if "--check" in sys.argv:
        if not OUT.exists() or OUT.read_text(encoding="utf-8") != text:
            raise SystemExit("stale: run python3 -I scripts/build-another-bug-hunt-pack.py")
        return
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(text, encoding="utf-8")


if __name__ == "__main__":
    main()
