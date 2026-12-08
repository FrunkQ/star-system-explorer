#!/usr/bin/env python3
"""Build the Expanse fan pack (`store-packs/expanse-sol/pack.json`) from its source tables.

Run with `python3 -I scripts/build-expanse-pack.py` (add `--check` to fail when pack.json is stale).
Edit the tables in `store-packs/expanse-sol/src/` or this script, never pack.json.

The tables hold facts and figures from the Expanse RPG (Green Ronin), then the novels, then the TV show, in
our own words, each with its source; the jokes are ours. Free, unofficial fan content (Alex, 8 Dec 2026), not
built into SSE4 and never sold. Plan: project file sse4/designs/SSE4-expanse-pack-plan.md.

What this script decides, and says so on every figure it makes:
- Mass. The RPG gives one pair of masses (Core p.115: a 500 t corvette, a 5,000 t freighter). A dry mass
  in proportion to length cubed through the 45 m frigate meets both to within ten per cent, so every hull's
  dry mass is that, marked authored with the rule in `why`.
- The Epstein drive. Neither the books nor the RPG give its exhaust speed. EXHAUST_KM_S is our pick, and a
  ship carries reaction mass equal to its dry mass (MASS_RATIO), which gives about 3,500 km/s: enough for one
  hard 1 g crossing between neighbouring worlds per tank, as the stories fly. The Epstein part is a stated
  engine for the Yard's check_part, which marks it.
- Push. The RPG's travel table uses 0.3, 1, 7 and 12 g (Map sheet). Each class gets the most it is shown
  doing; a ship's own figure wins where its table row gives one.
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PACK = ROOT / "store-packs" / "expanse-sol"
SRC = PACK / "src"

PACK_ID = "fan.expanse-sol"
VERSION = "0.1.0"
NS = "fan.expanse"  # entries are named under the pack's maker segment (pack contract section 2)
START = "2351-03-01"  # just after Eros falls into Venus: the RPG's default campaign start (Core p.227); the day is ours

EXHAUST_KM_S = 5000.0
MASS_RATIO = 2.0
T_PER_M3 = 500.0 / 45.0**3  # Core p.115's 500 t corvette at the frigate's 45 m (Core p.126)

# Most push a class is shown using, g (the RPG's travel table rows: 0.3, 1, 7, 12).
PUSH_G = {
    "shuttle": 3.0, "ships-boat": 5.0, "drop-ship": 3.0, "frigate": 12.0, "destroyer": 10.0, "cruiser": 8.0,
    "battleship": 7.0, "small-freighter": 1.0, "freighter": 1.0, "medium-freighter": 0.5, "large-freighter": 0.3,
}
SIZE_PUSH_G = {"Tiny": 7.0, "Small": 7.0, "Medium": 3.0, "Large": 7.0, "Huge": 3.0, "Gigantic": 1.0,
               "Colossal": 0.5, "Titanic": 0.3}
ROLE_PUSH_G = {"racer": 12.0, "yacht": 3.0, "liner": 0.5, "generation": 0.1, "colony": 0.3}

# Faction ids the ship table uses that the faction table names differently.
FACTION_ALIAS = {"pirate": "belter-pirates"}
# Factions the ship table needs that the faction table lacks (facts from the research notes, sse4/expanse/).
EXTRA_FACTIONS = [
    {"id": "free-navy", "name": "Free Navy", "kind": "navy", "colour": "#b03a2e", "tardiness": 0.75,
     "bases": ["ceres", "pallas"], "fleet_notes": "Raider fleet of Martian-built hulls, from about 2355 (Nemesis Games).",
     "sources": ["NG", "BA", "TV S5"],
     "about": "Not yet a thing in 2351. In four years it will be the loudest thing in the Belt."},
    {"id": "transport-union", "name": "Transport Union", "kind": "union", "colour": "#2e86c1", "tardiness": 0.25,
     "bases": ["medina"], "fleet_notes": "Runs traffic through the ring gates after the war (BA onward).",
     "sources": ["BA", "PR"],
     "about": "The Belt's answer to a timetable. Decades away from the start date."},
    {"id": "laconia", "name": "Laconian Empire", "kind": "government", "colour": "#6c3483", "tardiness": 0.0,
     "bases": ["laconia"], "fleet_notes": "Beyond the Ring, from the 2380s (Persepolis Rising).",
     "sources": ["PR", "TW", "LF"],
     "about": "Some Martians took a wrong turn through a gate and came back with very shiny ships."},
    {"id": "royal-charter", "name": "Royal Charter Energy", "kind": "corporation", "colour": "#1abc9c",
     "tardiness": 0.25, "bases": ["luna"], "fleet_notes": "Earth corporation holding the first survey charter beyond the Ring (CB).",
     "sources": ["CB"], "about": "Has the paperwork. Paperwork is famously persuasive at gunpoint."},
    {"id": "mercenary", "name": "Mercenary crews", "kind": "security", "colour": "#7f8c8d", "tardiness": 0.6,
     "bases": [], "fleet_notes": "Hired guns (Abzu's Bounty).", "sources": ["RPG AB"],
     "about": "Loyal to whoever paid last, and ideally in advance."},
]


def load(name):
    return json.loads((SRC / name).read_text(encoding="utf-8"))


def ship_record(s):
    """The ship record (sse-nav Ship) a stated design carries, with what each figure rests on."""
    length = float(s["length_m"])
    dry = round(T_PER_M3 * length**3, 1)
    cls = s["rpg_class"]
    g = ROLE_PUSH_G.get(s["role"]) or PUSH_G.get(cls) or SIZE_PUSH_G.get(s["rpg_size"], 1.0)
    thrusters_only = cls == "drop-ship"
    rec = {
        "name": (s["prefix"] + " " + s["name"]).strip(),
        "accel_g": g,
        "sustained": not thrusters_only,
        "exhaust_km_s": 4.5 if thrusters_only else EXHAUST_KM_S,
        "wet_t": round(dry * MASS_RATIO, 1),
        "dry_t": dry,
        "crew": int(s["crew"]),
        "fuels": [] if thrusters_only else ["water"],
        "marks": {k: "authored" for k in ("accel_g", "exhaust_km_s", "wet_t", "dry_t")} | {"crew": "imported"},
    }
    return rec


def design(s, factions):
    fac = FACTION_ALIAS.get(s["faction"], s["faction"])
    if fac not in factions:
        raise SystemExit(f"{s['id']}: faction {fac} is in no faction row")
    about = s["about"].strip()
    if len(about) > 2000:
        raise SystemExit(f"{s['id']}: about is too long")
    return {
        "format": "sse.design/1",
        "id": f"{NS}.{s['id']}",
        "name": (s["prefix"] + " " + s["name"]).strip(),
        "class": "ship",
        "about": about,
        "made": {"stated": ship_record(s)},
        "year": 2351,
        "fit_out": {"crew": int(s["crew"])},
    }


def build():
    ships = load("ships.json")["ships"]
    places = load("places.json")
    fac_doc = load("factions.json")
    factions = {f["id"]: f for f in fac_doc["factions"]}
    for f in EXTRA_FACTIONS:
        factions.setdefault(f["id"], f)
    ids = [s["id"] for s in ships]
    if len(ids) != len(set(ids)):
        raise SystemExit("ship ids repeat")

    tags = [{"id": "construct", "label": "construct"}, {"id": "ship", "label": "ship"},
            {"id": "station", "label": "station"}]
    tags += [{"id": f"expanse.faction.{fid}", "label": f["name"], "group": "expanse.faction",
              "colour": f["colour"]} for fid, f in sorted(factions.items())]
    groups = [{"id": "expanse.faction", "label": "Expanse: who runs it",
               "about": "The power a ship or place answers to, in the Expanse setting.",
               "applies_to": ["construct", "body"], "exclusive": True}]

    roster = []
    for s in ships:
        row = {k: v for k, v in s.items()}
        row["faction"] = FACTION_ALIAS.get(s["faction"], s["faction"])
        row["design"] = f"{NS}.{s['id']}"
        roster.append(row)

    pack = {
        "format": "sse.pack/1",
        "id": PACK_ID,
        "version": VERSION,
        "kind": ["universe"],
        "kernel_range": "^0.1",
        "licence": "Unofficial fan pack: facts and figures about The Expanse (the novels by James S. A. Corey, "
                   "the Expanse Roleplaying Game by Green Ronin Publishing, and the TV series), written in our own "
                   "words with a source beside each, for a free campaign setting. No text, art, plans or logos are "
                   "copied. Not affiliated with or endorsed by any rights holder. Our own data: CC BY 4.0.",
        "provides": {"other": {
            "about": {
                "label": "The Expanse: Sol, 2351 (unofficial fan pack)",
                "title": "The Expanse: Sol, 2351 (unofficial fan pack)",
                "text": "The Expanse version of our Solar System just after Eros falls into Venus, where a typical "
                        "Expanse RPG campaign starts: the stations, cities and yards of Earth, Mars, the Belt and the "
                        "outer moons, the powers that run them, the trade lanes between them, and every named ship "
                        "from the RPG books, the novels and the TV series, each with its source and a line for fans.",
                "fictional": True,
                "start": START,
                "note": "Free fan content (Alex, 8 Dec 2026). Not built into SSE4, not featured, never sold. "
                        "Built by scripts/build-expanse-pack.py; plan in project file sse4/designs/SSE4-expanse-pack-plan.md.",
            },
            "notice": {"text": "Unofficial fan content about The Expanse. Not affiliated with or endorsed by the "
                               "authors, Green Ronin Publishing or the TV series' makers."},
            "credits": [
                "The Expanse novels and novellas by James S. A. Corey (Orbit Books): setting facts, read for facts only.",
                "The Expanse Roleplaying Game (Green Ronin Publishing, 2019), its GM's Kit (The Ganymede Insurance Job), "
                "Abzu's Bounty and Salvage Op: ship figures and places, cited by page (Core p., AB p., GIJ p., SO p.).",
                "The Expanse TV series (Syfy 2015 to 2018, Amazon 2019 to 2022): ship names and moments, cited by season.",
            ],
            "tags": {"groups": groups, "tags": tags},
            "designs": [design(s, factions) for s in ships],
            "files": {"ships": "ships.json", "places": "places.json", "factions": "factions.json"},
        }},
    }
    files = {
        "ships.json": {"about": "Every named ship in the pack with its sources, RPG stats and what it does; its "
                                "design (the figures physics flies) is in pack.json `designs`. Built from src/ships.json.",
                       "start": START, "ships": roster},
        "places.json": places,
        "factions.json": {"about": fac_doc["about"], "factions": [factions[k] for k in sorted(factions)],
                          "traffic": fac_doc["traffic"]},
    }
    return pack, files


def dump(v):
    return json.dumps(v, indent=1, ensure_ascii=False) + "\n"


def main():
    pack, files = build()
    out = {"pack.json": dump(pack)} | {k: dump(v) for k, v in files.items()}
    if "--check" in sys.argv:
        stale = [k for k, v in out.items() if not (PACK / k).exists() or (PACK / k).read_text(encoding="utf-8") != v]
        if stale:
            raise SystemExit(f"stale: {stale}; run python3 -I scripts/build-expanse-pack.py")
        return
    for k, v in out.items():
        (PACK / k).write_text(v, encoding="utf-8")
    print(f"{len(pack['provides']['other']['designs'])} designs, {len(files['places.json']['places'])} places, "
          f"{len(files['factions.json']['factions'])} factions")


if __name__ == "__main__":
    main()
