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
VERSION = "0.2.1"
# How the pack introduces itself on the front page once it is added (Alex, 28 Dec 2026: every pack has at least an
# intro and a how to use). Checked by tests/ui/store-packs.test.ts.
INTRODUCTION = {
    "headline": "The Expanse: Sol, 2351 (unofficial fan pack)",
    "what": "The ships, places and powers of the Solar System on 1 March 2351, just after Eros falls into Venus, each with its source in the RPG books, the novels or the series.",
    "how": [
        "In the Shipyard, Example ships has 112 named ships, from the Rocinante to the Nauvoo. Open one to see how she is built.",
        "The warships and ice haulers are built from parts, so their weights are summed. The rest carry stated figures for now.",
        "The pack's own parts are in the Shipyard too: the Epstein drive, point defence cannon, rail gun and torpedo tube.",
        "On the Edit desk, right-click a world and Put a ship or station here to place any of them.",
        "Still to come: the stations and cities set in their places, and the ships flying their trade lanes."
    ]
}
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


def fig(v, unit, why, src="pack choice", mark="authored"):
    return {"v": v, "unit": unit, "src": src, "mark": mark, "why": why}


def mount(size, place="hull", lines=("power",)):
    return [{"id": "mount", "place": place, "size_m": size, "lines": list(lines), "at": [0, 0, 0], "facing": [0, 0, -1]}]


# Masses of the Expanse parts (ours; the sources give none), used by the parts and the hull plans below.
DRIVE_T = 100.0
PDC_T = 3.0
RAIL_T = 30.0
TUBE_T = 4.0

FIXED = {"law": "fixed", "stretch": False, "widen": False, "src": "pack choice"}

# The Expanse-only parts (plan 5.4). The realistic parts (spine, decks, tanks, reactor, radiators) wait for the
# Yard's Inner system and Fusion sets. Figures the sources give are cited; the rest are ours, marked authored, and
# the kernel's check_part gives each its verdict.
PARTS = [
    {
        "id": f"{NS}.epstein-drive", "name": "Epstein drive", "kind": "engine",
        "figures": {
            "thrust_n": fig(1.2e8, "N", "pushes the 1,000 t frigate (Core p.115, p.126) at the 12 g the RPG's travel table "
                            "flies (Map sheet); scales with the drive's volume"),
            "plant_w_per_kg": fig(3.0e9, "W kg-1", "its jet power (thrust times exhaust speed over two: 3e14 W) "
                                  "from a drive of about 100 t: what the stories ask of it, judged by the setting's limits"),
            "fuel_j_per_kg": fig(1.32e13, "J kg-1", "deuterium and water as thrown: 15 per cent deuterium by mass at "
                                 "about 8.8e13 J/kg from deuterium fusion (3.65 MeV per two deuterons); the water share "
                                 "is our pick, just enough to pay for the exhaust (needs 1.25e13 J/kg at 5,000 km/s)"),
            "mass_t": fig(DRIVE_T, "t", "about 100 t for a frigate's drive: the size its jet power asks at the "
                          "plant figure above; scales with the drive's volume"),
            "exhaust_km_s": fig(EXHAUST_KM_S, "km s-1", "no source gives one; picked so a tankful flies one hard 1 g "
                                 "crossing between neighbouring worlds, as the stories do"),
        },
        "points": [{"id": "mount", "place": "front", "size_m": 6.0, "lines": ["propellant", "power"],
                    "at": [8.0, 0, 0], "facing": [1, 0, 0]}],
        "shape": {"hint": "lathe", "length_m": 8.0, "radius_m": 3.0, "profile": [[0, 1], [0.6, 0.55], [1, 0.45]],
                  "shape_src": "pack choice: a frigate's drive cone"},
        "scale": {"law": "volume", "stretch": True, "widen": True, "with_volume": ["thrust_n", "mass_t"],
                  "src": "a bigger drive pushes in proportion to its size (pack choice)"},
        "mix": "deuterium", "carries": ["water"], "energy_from": "fuel",
        "year": 2200, "year_src": "Solomon Epstein's first flight, generations before Leviathan Wakes (Drive, novella)",
        "rules": [{"kind": "couches_past_g", "v": 3, "why": "past a few g the crew lie in crash couches on the juice "
                   "(Core p.120)", "src": "Core p.120"},
                  {"kind": "keep_away", "v": 50, "why": "the drive plume; a ship's drive is a weapon (LW)", "src": "LW"}],
        "where": {
            "light": "a fusion plume bright enough to see across the system; the drive is a torch",
            "heat": "most leaves in the exhaust; the rest into the ship's radiators and hull",
            "momentum": "pushes on its own exhaust, water heated by fusion",
            "energy": "fusion of the fuel pellets; the efficiency that lets so small a drive do it is the "
                      "setting's own (Epstein's secret)",
        },
        "maker": "Epstein (setting)", "credit": "The Expanse (novels, RPG); figures ours",
    },
    {
        "id": f"{NS}.pdc", "name": "point defence cannon (PDC)", "kind": "weapon",
        "figures": {"slug_kg": fig(0.05, "kg", "one round; the sources give none"),
                    "mass_t": fig(PDC_T, "t", "turret, its blister and a magazine of rounds; the sources give none"),
                    "muzzle_m_s": fig(1500.0, "m s-1", "a fast cannon round; the sources give none")},
        "weapon": {"kind": "projectile", "mass_kg": 0.05, "muzzle_m_s": 1500.0, "face_m2": 0.0005},
        "points": mount(1.0), "shape": {"hint": "lathe", "length_m": 2.0, "radius_m": 0.4, "look": "port",
                                        "shape_src": "pack choice"},
        "scale": FIXED, "rules": [{"kind": "clear_view", "v": 180, "why": "a turret on a blister covers a half "
                                   "sphere (Core p.121)", "src": "Core p.121"}],
        "credit": "The Expanse (RPG Core p.121: close range, 2d6); figures ours",
    },
    {
        "id": f"{NS}.railgun", "name": "keel rail gun", "kind": "weapon",
        "figures": {"mass_t": fig(RAIL_T, "t", "rails, capacitors and a magazine along the spine; the sources "
                                  "give none"),
                    "slug_kg": fig(1.0, "kg", "a 1 kg tungsten slug with a depleted-uranium core", "Core p.121",
                                   "cited"),
                    "muzzle_m_s": fig(40000.0, "m s-1", "the sources give none; fast enough to cross medium range "
                                      "(5 to 100 km, Core p.121) in seconds")},
        "weapon": {"kind": "projectile", "mass_kg": 1.0, "muzzle_m_s": 40000.0, "face_m2": 0.002},
        "points": mount(2.0, "front", ("power",)),
        "shape": {"hint": "truss", "length_m": 30.0, "radius_m": 1.0, "shape_src": "along the spine, so the ship "
                  "points at its target (Core p.121)"},
        "scale": {"law": "fixed", "stretch": True, "widen": False, "src": "pack choice"},
        "credit": "The Expanse (RPG Core p.121: medium range, 3d6); figures partly ours",
    },
    {
        "id": f"{NS}.torpedo-tube", "name": "torpedo tube", "kind": "weapon",
        "figures": {"yield_j": fig(4.184e12, "J", "a one kiloton warhead; the RPG gives none (books: nuclear "
                                   "torpedoes, LW)"),
                    "mass_t": fig(TUBE_T, "t", "the tube and a rack of four torpedoes; the sources give none")},
        "weapon": {"kind": "burst", "yield_j": 4.184e12, "xray_share": 0.75},
        "points": mount(1.5, "hull", ("power",)),
        "shape": {"hint": "lathe", "length_m": 6.0, "radius_m": 0.6, "look": "port", "shape_src": "pack choice"},
        "scale": FIXED,
        "credit": "The Expanse (RPG Core p.121: long range, 4d6, a tiny Epstein with a warhead); figures ours",
    },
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


# Hull plans (EX3b): the warships and ice haulers are built from parts, so they look like Expanse ships in the
# builder and their masses come from the kernel's sums, not from the length rule. A plan picks the shapes; the
# drive is sized for the ship's push and the tank for its reaction mass, solved here from an estimate of the sums
# (habitat by volume at the base palette's density, tank walls, the parts' own masses, the crew decks' shield).
# A warship carries its own dry mass in water (MASS_RATIO); an ice hauler is mostly a tank of ice, both cargo and
# reaction mass, and its drive is sized for its push with the tank full. The gate checks the kernel agrees.
WARSHIP = ("frigate", "destroyer", "cruiser", "battleship")
HAB_T_M3 = 0.1175903  # base-parts palette mass_by_kind habitat (the ISS Destiny laboratory)
TANK_WALL_T_M3 = 0.005  # about what the kernel's tank wall block gives these water tanks
TRUSS_T_M3 = 0.021  # base-parts palette truss fill
# Armour and radiation shield over the crew decks, in g/cm2 (ours): about 6 cm of steel on a warship's crew
# decks ("armoured", Core p.121); a hauler's crew sit behind 10 g/cm2 against the radiation.
SHIELD_G_CM2 = {"warship": 50.0, "hauler": 10.0}
# The drive burns deuterium (mix `deuterium`) and throws it with the water: 15 per cent of the mass thrown, as the
# drive's fuel_j_per_kg says. Kept liquid at the sheet's density (d2, 163.5 kg/m3). A warship's whole tankful is
# reaction mass; a hauler carries deuterium to throw a fifth of its ice, the rest being cargo.
D_SHARE = 0.15
D2_T_M3 = 0.1635
HAULER_THROWN = 0.2
DRIVE_LONG_M = 8.0
DRIVE_RADIUS_M = 3.0
G0 = 9.80665
PI = 3.141592653589793


def plan_of(s):
    if s["rpg_class"] in WARSHIP:
        return "warship"
    if s["role"] == "ice-hauler":
        return "hauler"
    return None


def hull(s, g):
    """A build recipe (sse.build/1) for a warship or ice hauler, or None for a ship still stated."""
    plan = plan_of(s)
    if plan is None:
        return None
    L = float(s["length_m"])
    w = s.get("weapons") or {}
    pdc = int(w.get("pdc_guns") or w.get("pdc") or 0)
    tubes = int(w.get("torpedo_tubes") or 0)
    rail = str(w.get("railgun") or "none")
    rails = 0 if rail == "none" else 2 if rail.startswith("2") else 1
    if plan == "warship":
        r, hab_l, tank_r, spine_l = L / 13.0, 0.45 * L, L / 13.0, 0.0
    else:
        r, hab_l, tank_r, spine_l = L / 40.0, 0.06 * L, L / 12.0, 0.25 * L
    hab_m3 = PI * r * r * hab_l
    crew_m2 = 2.0 * PI * r * hab_l + 2.0 * PI * r * r
    fixed_t = (hab_m3 * HAB_T_M3 + 0.36 + PI * (r * 0.5) ** 2 * spine_l * TRUSS_T_M3
               + SHIELD_G_CM2[plan] * 10.0 * crew_m2 / 1000.0
               + pdc * PDC_T + tubes * TUBE_T + rails * RAIL_T)
    # Solve dry mass, reaction mass and drive size together (a few dozen rounds settle it).
    k, dry = 1.0, fixed_t
    for _ in range(60):
        if plan == "warship":
            prop_t = dry * (MASS_RATIO - 1.0)
            water_m3, d2_t = prop_t * (1.0 - D_SHARE), prop_t * D_SHARE  # water, 1 t per cubic metre
        else:
            water_m3 = PI * tank_r * tank_r * 0.55 * L
            d2_t = water_m3 * HAULER_THROWN * D_SHARE / (1.0 - D_SHARE)
        d2_m3 = d2_t / D2_T_M3
        dry = fixed_t + (water_m3 + d2_m3) * TANK_WALL_T_M3 + DRIVE_T * k**3
        wet = dry + water_m3 + d2_t
        k = (g * G0 * wet * 1000.0 / 1.2e8) ** (1.0 / 3.0)
    tank_l = water_m3 / (PI * tank_r * tank_r)
    d2_l = d2_m3 / (PI * tank_r * tank_r)
    parts = [
        {"key": "hab", "part": "habitat-10m", "length_m": round(hab_l, 2), "radius_m": round(r, 2)},
        {"key": "port", "part": "docking-port", "on": "hab", "place": "front"},
    ]
    behind = "hab"
    if spine_l:
        parts.append({"key": "spine", "part": "truss", "on": "hab", "place": "behind",
                      "length_m": round(spine_l, 2), "radius_m": round(r * 0.5, 2)})
        behind = "spine"
    parts += [
        {"key": "tank", "part": "tank-10m", "on": behind, "place": "behind", "fuel": "water",
         "length_m": round(tank_l, 2), "radius_m": round(tank_r, 2)},
        {"key": "d2", "part": "tank-10m", "on": "tank", "place": "behind", "fuel": "deuterium",
         "length_m": round(d2_l, 2), "radius_m": round(tank_r, 2)},
        {"key": "drive", "part": f"{NS}.epstein-drive", "on": "d2", "place": "behind",
         "length_m": round(DRIVE_LONG_M * k, 2), "radius_m": round(DRIVE_RADIUS_M * k, 2)},
    ]
    for i in range(pdc):
        parts.append({"key": f"pdc{i + 1}", "part": f"{NS}.pdc", "on": "hab", "place": "hull",
                      "clock_deg": round(360.0 * i / pdc, 1), "along": 0.2 + 0.6 * (i % 2), "sym": "pdc-g"})
    for i in range(tubes):
        parts.append({"key": f"tube{i + 1}", "part": f"{NS}.torpedo-tube", "on": "hab", "place": "hull",
                      "clock_deg": round(45.0 + 360.0 * i / tubes, 1), "along": 0.85, "sym": "tube-g"})
    for i in range(rails):
        parts.append({"key": f"rail{i + 1}", "part": f"{NS}.railgun", "on": "hab", "place": "hull",
                      "clock_deg": 180.0 if rails == 1 else 90.0 + 180.0 * i, "along": 0.5})
    return {
        "format": "sse.build/1", "name": (s["prefix"] + " " + s["name"]).strip(), "fuels": ["water"],
        "crew": int(s["crew"]), "shield_g_cm2": SHIELD_G_CM2[plan], "parts": parts,
        "estimate": {"dry_t": round(dry, 1), "wet_t": round(wet, 1), "accel_g": g},
    }


def made_of(s):
    rec = ship_record(s)
    b = hull(s, rec["accel_g"])
    if b is None:
        return {"stated": rec}
    b.pop("estimate")
    return {"build": b}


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
        "made": made_of(s),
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

    tags = [{"id": f"{NS}.faction.{fid}", "label": f["name"], "group": f"{NS}.faction",
              "colour": f["colour"]} for fid, f in sorted(factions.items())]
    groups = [{"id": f"{NS}.faction", "label": "Expanse: who runs it",
               "about": "The power a ship or place answers to, in the Expanse setting.",
               "applies_to": ["construct", "body"], "exclusive": True}]

    roster = []
    for s in ships:
        row = {k: v for k, v in s.items()}
        row["faction"] = FACTION_ALIAS.get(s["faction"], s["faction"])
        row["design"] = f"{NS}.{s['id']}"
        roster.append(row)

    pack = {
        "format": "sse.pack/2",
        "id": PACK_ID,
        "version": VERSION,
        "kind": ["universe"],
        "kernel_range": "^0.1",
        "licence": "Unofficial fan pack: facts and figures about The Expanse (the novels by James S. A. Corey, "
                   "the Expanse Roleplaying Game by Green Ronin Publishing, and the TV series), written in our own "
                   "words with a source beside each, for a free campaign setting. No text, art, plans or logos are "
                   "copied. Not affiliated with or endorsed by any rights holder. Our own data: CC BY 4.0.",
        "provides": {"other": {
            "introduction": INTRODUCTION,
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
            "palette": {"parts": PARTS},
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
