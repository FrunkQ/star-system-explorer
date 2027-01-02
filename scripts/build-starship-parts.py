#!/usr/bin/env python3
"""Starship parts (`store-packs/starship-parts/pack.json`): what a working ship of the fusion age is built from.

General parts for any setting: fusion drives sized from base-tech's own fusion torch, hot radiators, reactors, crew,
sleeper, cargo and hangar sections, weapons, and two parts that are fiction and say so (a jump drive, a gravity deck).
A pack that builds ships from these names this pack in its `requires`.

Usage: python3 -I scripts/build-starship-parts.py [--check]
"""
import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts" / "spaceflight"))
sys.path.insert(0, str(ROOT / "scripts"))
import drop_ship  # noqa: E402
import show_ship  # noqa: E402
import working_vehicles  # noqa: E402

OUT = ROOT / "store-packs" / "starship-parts" / "pack.json"
VERSION = "0.1.4"
# How the pack introduces itself on the front page once it is added (Alex, 28 Dec 2026: every pack has at least an
# intro and a how to use). Checked by tests/ui/store-packs.test.ts.
INTRODUCTION = {
    "what": "Parts for working ships of the fusion age, for anybody's setting: drives, radiators, reactors, crew decks, holds, hangars, weapons and landing craft.",
    "how": [
        "In the Shipyard, its parts sit beside the app's own. Build a ship and watch the sums: weight, push, heat and reach.",
        "The fusion drive is honest: 100 t of it pushes with about 5 kN, so long ships manage milligees, for weeks.",
        "Example ships has the Dunlin light drop ship, ready to open and change.",
        "The jump drive and the gravity deck are for settings that have them. Each says that it is fiction.",
        "Several ship packs are built from these parts and bring this pack with them."
    ]
}
YEAR = 2300

SOURCES = {
    "mclafferty1968": "McLafferty, G. H. and Bauer, H. E. 1968, Studies of specific nuclear light bulb and open-cycle vortex-stabilized gaseous nuclear rocket engines, United Aircraft F-910093-37, NASA CR-1030, Results item 1, as read for the paper spacecraft pack. https://ntrs.nasa.gov/api/citations/19680012569/downloads/19680012569.pdf",
}

HULL = ["air", "people", "power", "propellant"]
CREW = ["air", "people", "power"]
FEED = ["propellant", "power"]


def advance(name):
    tech = json.loads((ROOT / "packs/base-tech/pack.json").read_text(encoding="utf-8"))["provides"]["other"]["tech"]
    return next(a["sets"] for a in tech["advances"] if a["id"] == name)


def fig(v, unit, why, mark="authored", src="pack choice"):
    return {"v": round(v, 9), "unit": unit, "src": src, "mark": mark, "why": why}


def geo(v, unit, why):
    return fig(v, unit, why, "derived", "geometry")


def ball():
    return [[round((1 - math.cos(i * math.pi / 16)) / 2, 6), round(math.sin(i * math.pi / 16), 6)] for i in range(17)]


def room(length, radius, profile=None, sides=None):
    """The volume inside an outline turned about its axis, or with flat sides."""
    v = 0.0
    p = profile or [[0, 1], [1, 1]]
    for (a0, r0), (a1, r1) in zip(p, p[1:]):
        v += math.pi / 3 * (a1 - a0) * length * radius**2 * (r0 * r0 + r0 * r1 + r1 * r1)
    return v * (sides / (2 * math.pi) * math.sin(2 * math.pi / sides) if sides else 1)


def ends(length, size, lines):
    return [
        {"id": "front", "place": "front", "size_m": size, "lines": lines, "at": [length, 0, 0], "facing": [1, 0, 0]},
        {"id": "behind", "place": "behind", "size_m": size, "lines": lines, "at": [0, 0, 0], "facing": [-1, 0, 0]},
    ]


def ports(length, radius, lines, n=4, size=2.0, along=0.5):
    """Side ports evenly round a body: the first up, then towards +y."""
    out = []
    for i in range(n):
        s, c = round(math.sin(2 * math.pi * i / n), 9) + 0.0, round(math.cos(2 * math.pi * i / n), 9) + 0.0
        out.append({"id": f"port{i + 1}", "place": "port", "size_m": size, "lines": lines, "at": [length * along, radius * s, radius * c], "facing": [0, s, c]})
    return out


def body(pid, name, kind, length, radius, about, *, profile=None, sides=None, look=None, lines=CREW, side_ports=4,
         mass=None, more=None, fixed=False, taper=False, **rest):
    """A body turned about its axis that stretches and widens. Without `mass` its kind's row weighs it."""
    figures = {"volume_m3": geo(room(length, radius, profile, sides), "m3", "its outline turned about its axis" if not sides else "its outline with flat sides")}
    if mass:
        figures["mass_t"] = fig(mass[0], "t", mass[1])
    figures.update(more or {})
    grows = [k for k in figures if k in ("volume_m3", "mass_t", "electric_w", "thrust_n", "sleepers", "draw_w")]
    shape = {"hint": "lathe", "length_m": length, "radius_m": radius}
    if profile:
        shape["profile"] = profile
    if sides:
        shape["sides"] = sides
    if look:
        shape["look"] = look
    shape["shape_src"] = about
    scale = {"law": "fixed", "stretch": False, "widen": False, "src": "comes in one size (ours)"} if fixed else {
        "law": "volume", "stretch": True, "widen": True, **({"taper": True} if taper else {}), "with_volume": grows, "src": "grows with its room (ours)"}
    return {"id": pid, "name": name, "kind": kind, "figures": figures,
            "points": ends(length, 4.0 if radius >= 2 else 2.0, lines) + (ports(length, radius, lines, side_ports) if side_ports else []),
            "shape": shape, "scale": scale, **rest, "year": YEAR, "year_src": "ours: a future in which fusion ships are ordinary"}


def drives():
    t = advance("fusion-torch")
    mass_t, exhaust = 100.0, t["exhaust_km_s"]
    jet_w = t["plant_w_per_kg"] * mass_t * 1e3
    thrust = 2 * jet_w / (exhaust * 1e3)
    thrown = (exhaust * 1e3) ** 2 / 2 * (1 + t["waste_per_jet"])
    drum = [[0, 0.5], [0.14, 0.58], [0.16, 0.8], [0.3, 0.84], [0.32, 1], [0.92, 1], [1, 0.8]]
    out = [body(
        "fusion-drive", "Fusion drive", "engine", 9.0, 3.0, "ours: a reactor drum with its nozzle coils astern", profile=drum, look="outline", lines=FEED, side_ports=0,
        mass=(mass_t, "ours: a starting size; it grows with the drive"),
        more={
            "thrust_n": fig(thrust, "N", "base-tech's fusion torch: its power for each kilogram of plant, times the drive's mass, all in the jet (2P over the exhaust speed)", "derived", "base-tech"),
            "exhaust_km_s": fig(exhaust, "km s-1", "base-tech's fusion torch at level 5", "derived", "base-tech"),
            "plant_w_per_kg": fig(t["plant_w_per_kg"], "W kg-1", "base-tech's fusion torch at level 5", "derived", "base-tech"),
            "fuel_j_per_kg": fig(thrown, "J kg-1", "what each kilogram thrown must be given, jet and waste heat together: a little deuterium and helium-3 burnt, and the hydrogen it heats", "derived", "base-tech"),
        },
        mix="deuterium-helium-3", carries=["hydrogen"], energy_from="fuel",
        rules=[{"kind": "keep_away", "v": 50, "why": "neutrons and X-rays from the burn", "src": "pack choice"},
               {"kind": "radiator_area", "v": round(jet_w * t["waste_per_jet"] / (2 * 5.670374e-8 * 0.9 * t["radiator_k"] ** 4), 1),
                "why": "both faces at 1,500 K, for the tenth of its jet power that stays aboard, at the size it comes in", "src": "base-tech"}],
        where={"light": "a thin blue-white plume", "heat": "a tenth of the jet's power goes to the radiators", "momentum": "pushes on its own exhaust",
               "energy": "deuterium and helium-3 fused, heating hydrogen"},
    )]
    for pid, name, length, radius, thrust_n, mass in [("lander-engine", "Lander engine", 1.6, 0.55, 320e3, 0.35), ("small-thruster", "Small thruster", 0.7, 0.28, 70e3, 0.08)]:
        out.append(body(
            pid, name, "engine", length, radius, "ours: a small bell that burns methane and oxygen", profile=[[0, 1], [0.7, 0.45], [1, 0.4]], lines=FEED, side_ports=0, fixed=True,
            mass=(mass, "ours: under a hundred times its own weight in push, as good methane engines manage"),
            more={"thrust_n": fig(thrust_n, "N", "ours"), "exhaust_km_s": fig(3.63, "km s-1", "ours: near the best methane and oxygen give in vacuum")},
            mix="methane-oxygen", energy_from="fuel",
        ))
    return out


def radiator(pid, name, taper, about):
    """A hot radiator: a panel whose tip is a share of its root. Its area is one face's."""
    length, span = 6.0, 14.0
    return {"id": pid, "name": name, "kind": "radiator",
            "figures": {"area_m2": geo(length * span * (1 + taper) / 2, "m2", "one face")},
            "points": [{"id": "root", "place": "hull", "size_m": 0.8, "lines": ["power"], "at": [length / 2, 0, 0], "facing": [0, -1, 0]}],
            "shape": {"hint": "panel", "length_m": length, "radius_m": 0.07, "span_m": span, "taper": taper, "shape_src": about},
            "scale": {"law": "area", "stretch": True, "widen": True, "with_area": ["area_m2"], "src": "geometry"},
            "year": YEAR, "year_src": "ours"}


def power():
    why = "ours: about a kilowatt of electricity for each kilogram, a cautious share of what base-tech's fusion plant makes"
    where = {"light": "none outside", "heat": "to the radiators", "momentum": "none", "energy": "deuterium and helium-3 fused"}
    return [
        body("reactor-shielded", "Fusion power plant, shielded", "power", 6.0, 3.0, "ours: a drum in a thick jacket", profile=[[0, 0.8], [0.1, 1], [0.9, 1], [1, 0.8]], look="outline", lines=FEED,
             mass=(60.0, "ours: 40 t of plant and 20 t of jacket"), more={"electric_w": fig(40e6, "W", why)}, where=where),
        body("reactor-bare", "Fusion power plant, unshielded", "power", 5.0, 2.2, "ours: the plant with no jacket, kept far from the crew", profile=[[0, 0.6], [0.2, 0.7], [0.22, 1], [0.78, 1], [0.8, 0.7], [1, 0.6]], look="outline", lines=FEED,
             mass=(40.0, "ours: the plant alone"), more={"electric_w": fig(40e6, "W", why)}, where=where,
             rules=[{"kind": "keep_away", "v": 50, "why": "nothing stands between it and the crew but distance", "src": "pack choice"}]),
    ]


def fuel_flask():
    keep = {"light": "none", "heat": "none", "momentum": "none", "energy": "deuterium and helium-3, kept cold until burnt"}
    return body("fusion-fuel-flask", "Fusion fuel flask", "store", 2.4, 0.8, "ours: a cold flask in a crash frame", profile=[[0, 0.5], [0.12, 0.9], [0.3, 1], [0.7, 1], [0.88, 0.9], [1, 0.5]], look="outline", lines=FEED, side_ports=0, fixed=True,
                mass=(4.0, "ours: the flask, empty"), holds={"of": "deuterium-helium-3", "kg": 200.0}, where=keep)


def entry_shield():
    p = body("entry-shield", "Entry shield", "shield", 0.6, 2.0, "ours: a blunt plate that burns away", lines=["power"], side_ports=0, mass=(1.2, "ours: about 100 kg for each square metre"))
    p["scale"] = {"law": "area", "stretch": False, "widen": True, "with_area": ["mass_t"], "src": "grows with its face"}
    del p["figures"]["volume_m3"]
    return p


def jump():
    core_kg, days = 100.0, 11.0
    where = {"light": "nothing on leaving; a short flash on arrival", "heat": "stays in the drive, which rests between jumps", "momentum": "none: the ship arrives moving as it left",
             "energy": "a store of exotic matter, used up by one jump; the rest from nowhere"}
    out = []
    for n in range(1, 5):
        length, radius = 3.0 + n, 2.4
        out.append(body(f"jump-drive-{n}", f"Jump drive, rating {n} (fiction)", "drive", length, radius, "ours: a ribbed drum", profile=[[0, 0.75], [0.12, 1], [0.3, 1], [0.32, 0.88], [0.48, 0.88], [0.5, 1], [0.68, 1], [0.7, 0.88], [0.86, 0.88], [0.88, 1], [1, 0.75]],
                        look="outline", lines=FEED, side_ports=0, fixed=True, mass=(40.0 * n, "ours: heavier with each rating"),
                        more={"jump_rating": fig(float(n), "", "how far one jump reaches, in steps; the setting says how long a step is")},
                        runs_on=[{"mix": "exotic-matter", "kg_s": round(core_kg / (days * 86400), 9), "when": "ftl", "why": "one core spent over a jump of about eleven days (ours)"}], where=where))
    core = body("jump-core", "Jump core (fiction)", "store", 2.0, 0.7, "ours: a flask that would fit a freight lift", profile=[[0, 0.6], [0.08, 1], [0.3, 1], [0.32, 0.8], [0.68, 0.8], [0.7, 1], [0.92, 1], [1, 0.6]], look="outline", lines=FEED, side_ports=0, fixed=True,
                mass=(3.0, "ours: the flask, empty"), holds={"of": "exotic-matter", "kg": core_kg}, where={**where, "energy": "stands for itself: it is what the jump uses up"})
    deck = body("gravity-deck", "Gravity deck (fiction)", "decoration", 0.5, 4.0, "ours: a plate under a deck", lines=HULL, side_ports=0,
                mass=(6.0, "ours"), more={"draw_w": fig(2e5, "W", "ours")},
                where={"light": "none", "heat": "into the ship's air", "momentum": "none: it pulls evenly on the ship and on what stands in it", "energy": "the ship's power plant"})
    return [*out, core, deck]


def spoke():
    p = body("spoke", "Ring spoke", "node", 14.0, 0.9, "ours: a ladder way with a berth at its end for a ring section", look="outline", profile=[[0, 1], [1, 1]], side_ports=0)
    p["points"].append({"id": "tip", "place": "port", "size_m": 2.0, "lines": CREW, "at": [14.0, 0, 0], "facing": [1, 0, 0]})
    return p


def rooms():
    slab = [[0, 0.82], [0.05, 1], [0.95, 1], [1, 0.82]]
    sleepers = {"sleepers": fig(20.0, "", "ours: about 6 m3 each with the walkways and the plant that keeps them")}
    cryo_r = 2.5
    cryo_l = round(20 * 6.0 / (math.pi * cryo_r**2), 2)
    return [
        body("command-module", "Command module", "habitat", 9.0, 2.2, "ours: a bridge that narrows to its window", profile=[[0, 0.8], [0.05, 1], [0.62, 1], [0.8, 0.8], [0.82, 0.68], [1, 0.62]], look="outline"),
        body("command-block", "Command block, eight sides", "habitat", 9.0, 5.0, "ours", sides=8),
        body("crew-deck", "Crew decks, round", "habitat", 10.0, 4.0, "ours: decks stacked across the push"),
        body("crew-deck-eight", "Crew decks, eight sides", "habitat", 10.0, 4.0, "ours", sides=8),
        body("crew-deck-six", "Crew decks, six sides", "habitat", 10.0, 4.0, "ours", sides=6),
        body("crew-block", "Crew block, square", "habitat", 7.0, 5.0, "ours: a square block; its half width across corners is the radius given", sides=4),
        body("crew-sphere", "Crew sphere", "habitat", 15.0, 7.5, "ours: a pressure ball with decks across it", profile=ball(), look="outline"),
        body("ring-section", "Ring section", "habitat", 14.0, 1.8, "ours: one straight length of a ring, laid across the end of a spoke", profile=slab, look="outline"),
        body("cryo-bay", "Sleeper bay", "habitat", cryo_l, cryo_r, "ours: pods on both walls of a drum", more=sleepers),
        body("medbay", "Medical bay", "habitat", 4.0, 2.5, "ours"),
        body("science-lab", "Laboratory", "habitat", 5.0, 2.5, "ours"),
        body("machine-shop", "Machine shop", "habitat", 5.0, 2.5, "ours"),
        body("life-support", "Life support section", "habitat", 4.0, 2.0, "ours: air, water and the pumps for both"),
        body("airlock", "Airlock", "node", 2.4, 1.2, "ours: room for four in suits", look="port", side_ports=0),
        body("tunnel", "Crew tunnel", "node", 6.0, 1.3, "ours: a walkway that is also a spoke", look="outline", profile=[[0, 1], [1, 1]]),
        spoke(),
        body("ring-hub", "Ring hub, eight ports", "node", 4.0, 2.5, "ours: spokes stand out from it", look="outline", profile=slab, side_ports=8),
        body("side-hub", "Hub, four side ports", "node", 4.0, 2.0, "ours", look="outline", profile=slab),
    ]


def cargo():
    box_l, box_w = 6.06, 2.44
    container = {
        "id": "shipping-container", "name": "Shipping container, 20 ft", "kind": "pod",
        "figures": {"volume_m3": geo(box_l * box_w * box_w, "m3", "its outside"), "mass_t": {**fig(2.2, "t", "about what a steel one weighs empty (from memory); its load goes in the ship's cargo"), "check": "unverified"}},
        "points": [{"id": "clamp", "place": "port", "size_m": 2.0, "lines": [], "at": [box_l / 2, 0, -box_w / 2], "facing": [0, 0, -1]}],
        "shape": {"hint": "box", "length_m": box_l, "radius_m": box_w / 2, "span_m": box_w, "shape_src": "the ordinary 20-foot container"},
        "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "a standard size"},
    }
    stack = {
        "id": "container-stack", "name": "Container stack, four", "kind": "pod",
        "figures": {"volume_m3": geo(box_l * (2 * box_w) ** 2, "m3", "four containers, two by two"), "mass_t": {**fig(10.0, "t", "four empty containers and the frame that holds them (ours)"), "check": "unverified"}},
        "points": [{"id": "clamp", "place": "port", "size_m": 2.0, "lines": [], "at": [box_l / 2, 0, -box_w], "facing": [0, 0, -1]}],
        "shape": {"hint": "box", "length_m": box_l, "radius_m": box_w, "span_m": 2 * box_w, "shape_src": "four 20-foot containers"},
        "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "a standard size"},
    }
    share = (0.06, "ours: frame, floor and skin at 60 kg for each cubic metre held")

    def hold(pid, name, length, radius, about, **k):
        return body(pid, name, "bay", length, radius, about, lines=HULL, mass=(share[0] * room(length, radius, k.get("profile"), k.get("sides")), share[1]), **k)
    return [
        container, stack,
        hold("cargo-hold", "Cargo hold, eight sides", 20.0, 5.0, "ours", profile=[[0, 1], [1, 1]], sides=8, look="outline"),
        hold("cargo-hold-round", "Cargo hold, round", 10.0, 5.0, "ours", profile=[[0, 0.9], [0.04, 1], [0.96, 1], [1, 0.9]], look="outline"),
        hold("hangar", "Hangar, open", 20.0, 6.0, "ours: open along its top"),
        hold("hangar-closed", "Hangar, closed", 20.0, 6.0, "ours: doors shut", profile=[[0, 0.94], [0.02, 1], [0.98, 1], [1, 0.94]], sides=8, look="outline"),
        body("armoured-hull", "Armoured hull section, eight sides", "shell", 10.0, 5.0, "ours", sides=8, lines=HULL, side_ports=0, taper=True,
             mass=(0.1 * room(10, 5, None, 8), "ours: 100 kg for each cubic metre inside, plate and frame together")),
    ]


def weapon(pid, name, length, radius, mass, reach, why):
    units = {"beam_power_w": "W", "wavelength_m": "m", "aperture_m": "m", "efficiency": "", "mass_kg": "kg", "muzzle_m_s": "m s-1", "face_m2": "m2", "yield_j": "J", "xray_share": ""}
    names = {"mass_kg": "round_kg"}
    return {"id": pid, "name": name, "kind": "weapon",
            "figures": {"mass_t": fig(mass, "t", "ours: mount, feed and loads"), **{names.get(k, k): fig(v, units[k], why) for k, v in reach.items() if k != "kind"}},
            "weapon": reach,
            "points": [{"id": "mount", "place": "hull", "size_m": 2.0, "lines": ["power"], "at": [length / 2, 0, -radius], "facing": [0, 0, -1]}],
            "shape": {"hint": "lathe", "length_m": length, "radius_m": radius, "shape_src": "ours"},
            "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "comes in one size (ours)"},
            "rules": [{"kind": "clear_view", "v": 90, "why": "it needs open sky ahead", "src": "pack choice"}], "year": YEAR, "year_src": "ours"}


def weapons():
    beam = "ours, for play"
    return [
        weapon("autocannon", "Autocannon", 5.0, 0.7, 8.0, {"kind": "projectile", "mass_kg": 0.4, "muzzle_m_s": 1600.0, "face_m2": 0.0013}, "ours: a 40 mm round, fast"),
        weapon("laser-cannon", "Laser cannon", 6.0, 1.2, 25.0, {"kind": "beam", "beam_power_w": 2e7, "wavelength_m": 1.064e-6, "aperture_m": 2.0, "efficiency": 0.35}, beam),
        weapon("point-defence-laser", "Point-defence laser", 2.0, 0.6, 5.0, {"kind": "beam", "beam_power_w": 1e6, "wavelength_m": 1.064e-6, "aperture_m": 0.5, "efficiency": 0.35}, beam),
        weapon("missile-launcher-light", "Missile launcher, light", 5.0, 1.0, 14.0, {"kind": "burst", "yield_j": 4.184e9, "xray_share": 0.0}, "ours: a tonne of explosive"),
        weapon("missile-launcher-heavy", "Missile launcher, heavy", 9.0, 1.6, 40.0, {"kind": "burst", "yield_j": 4.184e13, "xray_share": 0.75}, "ours: a ten-kiloton warhead"),
        weapon("particle-beam", "Particle beam", 14.0, 1.4, 60.0, {"kind": "beam", "beam_power_w": 5e7, "wavelength_m": 1e-7, "aperture_m": 1.0, "efficiency": 0.3}, "ours: a neutral beam treated as light that spreads by about a tenth of a microradian"),
        weapon("railgun", "Railgun", 16.0, 1.0, 45.0, {"kind": "projectile", "mass_kg": 2.0, "muzzle_m_s": 12000.0, "face_m2": 0.002}, "ours"),
    ]


def gadget(pid, name, length, radius, mass, about, sense=None, **k):
    p = body(pid, name, "sensor", length, radius, about, lines=["power"], side_ports=0, fixed=True, mass=(mass, "ours"), **k)
    p["points"] = [{"id": "mount", "place": "hull", "size_m": 0.8, "lines": ["power"], "at": [length / 2, 0, -radius], "facing": [0, 0, -1]}]
    if sense:
        p["does"] = {"sense": sense}
    return p


def fittings():
    mast = [[0, 1], [0.1, 1], [0.12, 0.4], [1, 0.12]]
    dish = [[0, 0.1], [0.12, 0.12], [0.3, 0.55], [0.6, 0.85], [1, 1]]
    out = [
        gadget("deep-space-scanner", "Deep space scanner", 5.0, 1.6, 6.0, "ours: a telescope in a turret", "infrared-telescope"),
        gadget("targeting-sensor", "Targeting sensor", 1.6, 0.5, 0.6, "ours", "camera"),
        gadget("signal-jammer", "Signal jammer", 2.4, 0.7, 2.0, "ours: a box of transmitters"),
        body("antenna-mast", "Antenna mast", "decoration", 12.0, 0.25, "ours: a long whip on a foot", profile=mast, look="outline", lines=["power"], side_ports=0, mass=(0.4, "ours")),
        body("umbrella-shield", "Umbrella shield", "decoration", 4.0, 14.0, "ours: a wide shallow bowl that keeps the drive's glare off the people ahead", profile=dish, look="outline", lines=FEED, side_ports=0, mass=(45.0, "ours: 7 cm of light shielding over its disc")),
        body("nozzle-spike", "Nozzle spike", "decoration", 10.0, 0.18, "ours: one arm of a magnetic nozzle; lean several outwards round a drive", profile=[[0, 0.5], [0.1, 1], [1, 1]], look="outline", lines=["power"], side_ports=0, mass=(0.6, "ours")),
        body("thruster-block", "Thruster block", "decoration", 1.6, 0.6, "ours: four small jets that turn the ship", profile=[[0, 0.5], [0.2, 1], [0.8, 1], [1, 0.5]], look="outline", lines=FEED, side_ports=0, mass=(0.5, "ours")),
    ]
    lens = [[0, 0.55], [0.06, 0.8], [0.2, 1], [0.6, 0.95], [0.85, 0.6], [1, 0.25]]
    pod = [[0, 0.7], [0.1, 1], [0.6, 1], [0.85, 0.75], [1, 0.35]]
    for pid, name, length, radius, mass, profile, about in [
        ("escape-pod", "Escape pod", 3.5, 1.1, 3.5, pod, "ours: two sleepers and a small rocket"),
        ("drop-pod", "Drop pod", 6.5, 2.0, 12.0, [[0, 0.95], [0.08, 1], [0.7, 0.72], [1, 0.4]], "ours: a dozen standing, heat shield first"),
        ("one-way-lander", "One-way lander", 5.5, 1.8, 9.0, [[0, 0.8], [0.2, 1], [0.7, 0.9], [1, 0.5]], "ours: four people down, and nobody up"),
        ("carried-skiff", "Boarding skiff, carried", 15.5, 1.7, 20.0, pod, "ours: a pipe with a lock at one end, as cargo"),
        ("carried-fighter", "Fighter, carried", 20.0, 1.8, 35.0, lens, "ours: a small fighting craft, as cargo"),
        ("carried-work-pod", "Work pod, carried", 5.5, 1.5, 8.0, pod, "ours: a two-seat pod with arms, as cargo"),
    ]:
        out.append(body(pid, name, "pod", length, radius, about, profile=profile, look="outline", lines=CREW, side_ports=0, fixed=True, mass=(mass, "ours")))
    return out

# --- parts with flat sides, drawn from outlines: what a hauler, a warship and a garden ship need besides cans ---

def circle(n, r, turn=0.0, cy=0.0, cz=0.0):
    """An outline of n corners about a middle, in shares of the part's radius."""
    return [[round(cy + r * math.cos(math.radians(turn) + 2 * math.pi * i / n), 5), round(cz + r * math.sin(math.radians(turn) + 2 * math.pi * i / n), 5)] for i in range(n)]


def at_clock(deg, out, w, h):
    """A small four-sided outline `out` from the middle at a clock angle: w across, h outwards."""
    a = math.radians(deg)
    s, c = math.sin(a), math.cos(a)
    return [[round(out * s + u * c + v * s, 5), round(out * c - u * s + v * c, 5)] for u, v in ((w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2), (-w / 2, -h / 2))]


def solid(*stations, tone=None):
    return {**({"tone": tone} if tone else {}), "stations": [{"at": a, "corners": c} for a, c in stations]}


def hoop(at0, at1, n, r, h, tone=None):
    """A ring of n straight bars."""
    out = []
    for i in range(n):
        a, b = math.pi * 2 * i / n, math.pi * 2 * (i + 1) / n
        p = lambda q, k: [round(k * math.cos(q), 5), round(k * math.sin(q), 5)]
        c = [p(a, r - h), p(a, r), p(b, r), p(b, r - h)]
        out.append(solid((at0, c), (at1, c), tone=tone))
    return out


def shaped(pid, name, kind, length, radius, solids, about, mass=None, more=None, grows=("mass_t",), lines=(), end_points=True, mount=None, **rest):
    figures = {**({"mass_t": fig(mass[0], "t", mass[1])} if mass else {}), **(more or {})}
    points = ends(length, 4.0, list(lines)) if end_points else []
    if mount is not None:
        points = [{"id": "mount", "place": "hull", "size_m": 2.0, "lines": ["power"], "at": [length / 2, 0, mount * radius], "facing": [0, 0, -1 if mount < 0 else 1]}]
    return {"id": pid, "name": name, "kind": kind, "figures": figures, "points": points,
            "shape": {"hint": "box", "length_m": length, "radius_m": radius, "span_m": 2 * radius, "solids": solids, "shape_src": about},
            "scale": {"law": "volume", "stretch": True, "widen": True, "with_volume": [k for k in grows if k in figures], "src": "grows with its room (ours)"},
            **rest, "year": YEAR, "year_src": "ours: a future in which fusion ships are ordinary"}


def hauling():
    # Rough blocks: one outline, pushed about by a fixed list so that no face is quite square.
    rough = [(0.0, 0.50, 0, .06, -.04), (0.13, 0.78, 9, .02, .05), (0.34, 0.97, 4, -.03, 0), (0.62, 0.93, 15, .03, -.03), (0.84, 0.80, 7, -.05, .04), (1.0, 0.46, 19, .04, .02)]
    wobble = [1.0, 0.9, 1.02, 0.88, 0.97, 1.03, 0.91]
    block = [(a, [[round(cy + (y - cy) * wobble[i], 5), round(cz + (z - cz) * wobble[i], 5)] for i, (y, z) in enumerate(circle(7, r, t, cy, cz))]) for a, r, t, cy, cz in rough]
    # A net: twelve cables from a mouth ring, along the sides and closed behind; its hoops are a part of their own (a
    # shape holds 32 bodies at most), as many as the load wants.
    lines, tail = [], [(0.0, 0.30), (0.03, 0.62), (0.08, 0.97), (1.0, 0.97)]
    for i in range(12):
        lines.append(solid(*[(a, at_clock(30 * i + 15, r, 0.030, 0.030)) for a, r in tail]))
    purse = hoop(0.0, 0.006, 12, 0.33, 0.06, "trim")
    frame = [*hoop(0.0, 1.0, 12, 1.0, 0.09), *[solid((0.2, at_clock(60 * i, 0.55, 0.07, 0.80)), (0.8, at_clock(60 * i, 0.55, 0.07, 0.80)), tone="trim") for i in range(6)], solid((0.0, circle(12, 0.2)), (1.0, circle(12, 0.2)))]
    claw = [solid((0.0, circle(8, 0.42)), (0.10, circle(8, 0.42)), tone="trim")]
    for i in range(3):
        c = 120 * i
        claw.append(solid((0.08, at_clock(c, 0.30, 0.16, 0.16)), (0.45, at_clock(c, 0.84, 0.14, 0.14))))
        claw.append(solid((0.42, at_clock(c, 0.84, 0.22, 0.22)), (0.49, at_clock(c, 0.84, 0.22, 0.22)), tone="trim"))
        claw.append(solid((0.47, at_clock(c, 0.84, 0.12, 0.12)), (0.86, at_clock(c, 0.52, 0.12, 0.10))))
        claw.append(solid((0.84, at_clock(c, 0.52, 0.26, 0.08)), (1.0, at_clock(c, 0.26, 0.10, 0.05)), tone="trim"))
    return [
        shaped("ice-block", "Cut ice block, wrapped", "pod", 32.0, 16.0, [solid(*block)], "ours: a block sawn from a ring or a small moon",
               mass=(20.0, "ours: 5 kg of foil and strap for each square metre of a 32 m block; the ice itself goes in the ship's cargo")),
        shaped("cargo-net", "Cargo net", "decoration", 130.0, 17.6, [*lines, *purse], "ours: twelve cables, closed behind",
               mass=(90.0, "ours: holds 48,000 t at 0.36 g, about 170 MN, in cable worked at 1 GPa (a third of what good aramid fibre breaks at), 1,450 kg/m3, half as much again for the mesh between")),
        shaped("net-hoop", "Net hoop", "decoration", 0.8, 17.6, hoop(0.0, 1.0, 12, 1.0, 0.035), "ours: a ring that keeps a net's cables apart", mass=(3.0, "ours: a light ring; the cables carry the pull")),
        shaped("spreader-frame", "Spreader frame", "truss", 3.0, 17.8, frame, "ours: a ring and six beams that hold a net's cables apart", lines=FEED,
               mass=(60.0, "ours: a stiff ring for a pull of about 170 MN; not worked out beam by beam")),
        shaped("grab-claw", "Three-fingered claw", "decoration", 7.0, 3.2, claw, "ours: three elbowed arms on a turntable", lines=["power"], mass=(3.0, "ours")),
    ]


def housings():
    """What stands round a drive: put it behind the same part as the drive."""
    petals = [solid((0.0, at_clock(45 * i, 1.0, 0.34, 0.05)), (0.45, at_clock(45 * i, 1.03, 0.62, 0.06)), (1.0, at_clock(45 * i, 0.86, 0.68, 0.06))) for i in range(8)]
    slabs = [solid((0.0, at_clock(90 * i + 45, 1.0, 0.50, 0.30)), (0.25, at_clock(90 * i + 45, 0.98, 0.86, 0.40)), (1.0, at_clock(90 * i + 45, 0.90, 0.92, 0.44))) for i in range(4)]
    slabs += hoop(0.72, 0.9, 8, 1.06, 0.12, "trim")
    rods = [solid((0.0, at_clock(60 * i, 1.06, 0.07, 0.07)), (1.0, at_clock(60 * i, 0.88, 0.07, 0.07)), tone="trim") for i in range(6)]
    rods += [b for a in (0.05, 0.38, 0.72) for b in hoop(a, a + 0.035, 6, 1.12 - 0.16 * a, 0.08)]
    w = "ours: plate and frame, no pressure to hold"
    return [
        shaped("drive-petals", "Drive petals", "shell", 6.0, 3.4, petals, "ours: eight thin petals that trim the plume", lines=FEED, mass=(6.0, w)),
        shaped("drive-slabs", "Drive armour, four slabs", "shell", 6.0, 3.8, slabs, "ours: four thick blocks round a drive", lines=FEED, mass=(40.0, w)),
        shaped("drive-cage", "Drive cage", "truss", 6.0, 3.6, rods, "ours: six rods and three hoops, easy to weld", lines=FEED, mass=(4.0, w)),
    ]


def gun_house(up):
    f = 1 if up else -1
    turn = lambda c: [[y, round(z * f, 5)] for y, z in (c if up else reversed(c))]
    box = lambda y0, y1, z0, z1: turn([[y0, z0], [y1, z0], [y1, z1], [y0, z1]])
    ring = solid((0.06, box(-0.72, 0.72, -1.0, -0.62)), (0.52, box(-0.72, 0.72, -1.0, -0.62)), tone="trim")
    house = solid((0.0, box(-0.62, 0.62, -0.62, 0.20)), (0.12, box(-0.92, 0.92, -0.62, 0.62)), (0.40, box(-0.98, 0.98, -0.62, 0.62)), (0.58, box(-0.70, 0.70, -0.55, 0.05)))
    barrels = [solid((0.50, box(y - 0.13, y + 0.13, -0.42, -0.12)), (0.97, box(y - 0.09, y + 0.09, -0.38, -0.16)), tone="trim") for y in (-0.42, 0.42)]
    muzzles = [solid((0.95, box(y - 0.14, y + 0.14, -0.43, -0.11)), (1.0, box(y - 0.14, y + 0.14, -0.43, -0.11))) for y in (-0.42, 0.42)]
    reach = {"kind": "projectile", "mass_kg": 2.0, "muzzle_m_s": 12000.0, "face_m2": 0.002}
    p = shaped("gun-house" if up else "gun-house-under", "Gun house, twin railguns" + ("" if up else ", for the underside"), "weapon", 24.0, 5.0, [ring, house, *barrels, *muzzles], "ours: a wedge on a turning ring",
               mass=(130.0, "ours: two railguns, the house and its ring"),
               more={"round_kg": fig(2.0, "kg", "ours: the railgun's own round"), "muzzle_m_s": fig(12000.0, "m s-1", "ours: the railgun's own"), "face_m2": fig(0.002, "m2", "ours")}, mount=-1.0 if up else 1.0,
               weapon=reach, rules=[{"kind": "clear_view", "v": 180, "why": "it turns, and needs open sky over its half", "src": "pack choice"}])
    p["scale"] = {"law": "fixed", "stretch": False, "widen": False, "src": "comes in one size (ours)"}
    return p


def fronts():
    hexes = [(0.0, 0.0)] + [(0.60 * math.cos(math.radians(60 * i + 30)), 0.60 * math.sin(math.radians(60 * i + 30))) for i in range(6)]
    cell = [solid((0.0, circle(6, 1.0)), (0.88, circle(6, 1.0)), (1.0, circle(6, 0.93)))] + [solid((0.99, circle(8, 0.23, 0, y, z)), (1.012, circle(8, 0.23, 0, y, z)), tone="trim") for y, z in hexes]
    reach = {"kind": "burst", "yield_j": 4.184e12, "xray_share": 0.75}
    torp = shaped("torpedo-cell", "Torpedo cell, seven tubes", "weapon", 6.0, 1.5, cell, "ours: seven tubes in a six-sided block, firing ahead", mass=(18.0, "ours: tubes, frame and seven torpedoes"),
                  more={"yield_j": fig(4.184e12, "J", "ours: a one-kiloton warhead"), "xray_share": fig(0.75, "", "ours")}, weapon=reach, lines=["power"], rules=[{"kind": "clear_view", "v": 60, "why": "it fires ahead", "src": "pack choice"}])
    torp["scale"] = {"law": "fixed", "stretch": False, "widen": False, "src": "comes in one size (ours)"}
    up = lambda w, z: [[-w, -0.6], [w, -0.6], [w * 0.72, round(0.7 * z - 0.18, 5)], [w * 0.3, z], [-w * 0.3, z], [-w * 0.72, round(0.7 * z - 0.18, 5)]]
    glass = [solid((0.0, up(0.55, -0.35)), (0.30, up(0.95, 0.80)), (0.62, up(0.90, 0.72)), (1.0, up(0.40, -0.45)), tone="trim")]
    glass += [solid((a, up(w * 1.04, z + 0.05)), (a + 0.035, up(w * 1.04, z + 0.05))) for a, w, z in ((0.29, 0.95, 0.80), (0.60, 0.91, 0.73))]
    canopy = shaped("canopy", "Cockpit canopy", "decoration", 2.4, 0.6, glass, "ours: dark flat panes in two frames", mass=(0.12, "ours: thick glass and its frames"), mount=-0.6)
    n, long, wide = 12, 60.0, 12.0
    skin = [solid((0.0, circle(n, 0.86, 15)), (0.03, circle(n, 0.95, 15)), (0.97, circle(n, 0.95, 15)), (1.0, circle(n, 0.86, 15)))]
    # Long panes on every other side, in four bays, for sunlight or lamps.
    skin += [solid((round(0.05 + 0.23 * k, 4), at_clock(60 * i, 0.925, 0.14, 0.05)), (round(0.05 + 0.23 * k + 0.2, 4), at_clock(60 * i, 0.925, 0.14, 0.05)), tone="dark") for i in range(6) for k in range(4)]
    skin += [solid((a, circle(n, 1.0, 15)), (a + 0.02, circle(n, 1.0, 15)), tone="trim") for a in (0.0, 0.265, 0.495, 0.725, 0.97)]
    drum = shaped("garden-drum", "Garden drum", "habitat", long, wide, skin, "ours: a pressure drum with long windows for the fields inside", lines=CREW,
                  more={"volume_m3": geo(room(long, wide * 0.95, None, n), "m3", "its outline with flat sides")}, grows=("volume_m3",))
    return [torp, canopy, drum]


# The light drop ship: base-parts' own Kittiwake drop ship drawn at the size of a small lander, with an engine that
# throws its hydrogen about twice as fast, because a small hull holds little of it.
LIGHT = 17.0 / 37.0
# The light drop ship with full tanks and its cargo, and its hydrogen: the kernel's own sums of the recipe below.
WET_KG, FUEL_KG = 21280.0, 8827.0


def kittiwake(pid):
    other = json.loads((ROOT / "packs/base-parts/pack.json").read_text(encoding="utf-8"))["provides"]["other"]
    return next(p for p in other["palette"]["parts"] if p["id"] == pid)


def light(pid, of, name, mass, why, kind=None, more=None, like=None, **rest):
    """One of the Kittiwake's flat-sided parts at the light drop ship's size, in one size, with a mass."""
    b = like or kittiwake(of)
    sh = b["shape"]
    at = lambda q: {**q, "at": [round(v * LIGHT, 6) for v in q["at"]], "size_m": round(q["size_m"] * LIGHT, 6)}
    turn = b.get("motion")
    if turn and "at" in turn:
        turn = {**turn, "at": [round(v * LIGHT, 6) for v in turn["at"]]}
    if turn and turn["kind"] == "slide":
        turn = {**turn, "poses": {k: round(v * LIGHT, 6) for k, v in turn["poses"].items()}}
    grown = {}
    if "volume_m3" in b["figures"]:
        grown = {"volume_m3": geo(b["figures"]["volume_m3"]["v"] * LIGHT**3, "m3", "worked out from its outlines")}
    elif "area_m2" in b["figures"]:
        grown = {"area_m2": geo(b["figures"]["area_m2"]["v"] * LIGHT**2, "m2", "worked out from its outlines")}
    elif "reach_m" in b["figures"]:
        grown = {"reach_m": geo(b["figures"]["reach_m"]["v"] * LIGHT, "m", "how far it stands below where it is fixed")}
    if b["kind"] == "tank":
        grown = {**grown, **{k: v for k, v in b["figures"].items() if k != "volume_m3"}}
        rest = {"wall_material": b["wall_material"], **rest}
    docks = [q for q in b["points"] if q["place"] == "port"]
    return {"id": pid, "name": name, "kind": kind or b["kind"], "alone": False, "figures": {**grown, **({"mass_t": fig(mass, "t", why)} if mass else {}), **(more or {})},
            # A docking port is one size whatever the ship.
            "points": [*(at(q) for q in b["points"] if q not in docks), *((show_ship if like else drop_ship).docks(LIGHT) if docks else [])],
            "shape": {"hint": "box", "length_m": round(sh["length_m"] * LIGHT, 6), "radius_m": round(sh["radius_m"] * LIGHT, 6), "span_m": round(2 * sh["radius_m"] * LIGHT, 6),
                      "solids": sh["solids"], "shape_src": "ours" if like else "base-parts' " + of + ", smaller"},
            "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "comes in one size (ours)"}, **({"motion": turn} if turn else {}), **rest,
            "year": YEAR, "year_src": "ours: a future in which fusion ships are ordinary"}


TILE = "ours: 10 kg for each square metre of tile, about what a reusable tile and its glue weigh"


def gas_core(pid, name, like=None):
    return light(pid, "engine-particle-bed", name, 0.45,
        "ours, and the one guess here: the 1968 study's engine pushes 1.3 times its own weight, this one about twenty", more={
            "thrust_n": fig(90e3, "N", "ours: four lift the light drop ship at a little under twice Earth's pull"),
            "exhaust_km_s": fig(18.338, "km s-1", "1,870 s: the closed gas core (nuclear light bulb) of the 1968 study, whose uranium burns as a gas behind clear walls", "cited", "mclafferty1968")},
        mix="uranium-235", carries=["hydrogen"], energy_from="fuel",
        like=like, where={"light": "a bright pale plume of hydrogen", "heat": "its hydrogen cools the walls on the way in and carries the heat out", "momentum": "pushes on its own exhaust", "energy": "uranium-235 split, kept behind clear walls"})


def avocet_parts():
    tank = kittiwake("armour-tank")
    wall = {"figures": {k: v for k, v in tank["figures"].items() if k != "volume_m3"}, "wall_material": tank["wall_material"]}
    parts, pod = show_ship.parts(light, TILE, LIGHT, wall)
    return [*parts, gas_core("avocet-pod", "Gas-core nuclear rocket in a polished pod", pod)]


def light_drop_ship():
    skin = kittiwake("belly-tiles")["figures"]["area_m2"]["v"] * LIGHT**2 / 2
    plate = kittiwake("pod-tiles")["figures"]["area_m2"]["v"] * LIGHT**2 / 2
    lamp = kittiwake("floodlight")
    keep = {"light": "none", "heat": "none", "momentum": "none", "energy": "uranium-235, kept apart in small slugs until it is burnt"}
    return [
        body("uranium-magazine", "Uranium magazine", "store", 0.8, 0.3, "ours: a shielded drum of small slugs", lines=FEED, side_ports=0, fixed=True,
             mass=(0.12, "ours: the drum, empty"), holds={"of": "uranium-235", "kg": 20.0}, where=keep),
        light("light-drop-hold", "armour-hold", "Light drop ship hold", 1.3, "ours: about 55 kg for each cubic metre, half as much again as the Multi-Purpose Logistics Module: the bay, its doors and the hull's main frame"),
        # Weighed by what is in it, as any cabin is.
        light("light-drop-cabin", "armour-cabin", "Light drop ship cabin", None, None),
        light("light-drop-tiles", "belly-tiles", "Light drop ship belly tiles", 0.01 * skin, TILE),
        light("light-drop-pod-tiles", "pod-tiles", "Light drop ship engine pod tiles", 0.01 * plate, TILE),
        light("light-drop-leg", "engine-leg", "Light drop ship leg", 0.06, "ours: four of them, a few hundredths of the landed weight together"),
        gas_core("gas-core-pod", "Gas-core nuclear rocket in a swinging pod"),
        {**{k: v for k, v in lamp.items() if k != "to_read"}, "id": "landing-lamp", "name": "Landing lamp",
         "figures": {**lamp["figures"], "mass_t": fig(0.005, "t", "ours: 5 kg")}},
    ]


def carried_dropship():
    """The light drop ship as cargo, in one piece with its feet folded away: every body of it moved to where it sits."""
    whole, half = 37.0, 6.2
    out = []

    def add(pid, x=0.0, y=0.0, z=0.0, n=32):
        sh = kittiwake(pid)["shape"]
        for b in sh["solids"][:n]:
            out.append({**({"tone": b["tone"]} if "tone" in b else {}), "stations": [
                {"at": round((x + st["at"] * sh["length_m"]) / whole, 6), "corners": [[round((y + cy * sh["radius_m"]) / half, 6), round((z + cz * sh["radius_m"]) / half, 6)] for cy, cz in st["corners"]]}
                for st in b["stations"]]})

    # A part holds 32 bodies at most, so of what is bolted on it keeps what is seen from across a hangar.
    for pid, x in (("armour-hold", 0), ("armour-tail", 5.5), ("armour-tank", 14), ("armour-cabin", 26.8), ("armour-nose", 32), ("belly-tiles", 0)):
        add(pid, x, n=3 if pid == "armour-cabin" else 1)
    add("armour-works", 0, n=1)
    add("tail-fins", 2.5, n=2)
    for x in drop_ship.ARMS:
        add("engine-arms", x, n=4)
    for x in drop_ship.PODS:
        for y in (9.4, -9.4):
            add("engine-particle-bed", x, y, n=2)
            add("pod-tiles", x, y, -1.4)
    d = body("carried-dropship", "Dropship, carried", "pod", 17.0, half * LIGHT, "", lines=CREW, side_ports=0, fixed=True,
             mass=(21.3, "ours: the light drop ship with full tanks, as cargo: its engines and tanks do not count in the ship's"))
    d["figures"].pop("volume_m3")
    d["shape"] = {"hint": "box", "length_m": 17.0, "radius_m": round(half * LIGHT, 6), "span_m": round(2 * half * LIGHT, 6), "solids": out, "shape_src": "base-parts' Kittiwake drop ship, smaller, in one piece"}
    return d


def light_ship():
    """The light drop ship to fly: the Kittiwake's own recipe with every distance shortened, and the light parts in it."""
    d = json.loads(json.dumps(next(x for x in json.loads((ROOT / "packs/base-parts/pack.json").read_text(encoding="utf-8"))["provides"]["other"]["designs"] if x["id"] == "kittiwake")))
    name = "Dunlin light drop ship"
    swap = {"armour-hold": "light-drop-hold", "armour-cabin": "light-drop-cabin", "belly-tiles": "light-drop-tiles", "pod-tiles": "light-drop-pod-tiles", "engine-leg": "light-drop-leg",
            "engine-particle-bed": "gas-core-pod", "floodlight": "landing-lamp"}
    parts = [q for q in d["made"]["build"]["parts"] if q["part"] != "beacon"]
    for q in parts:
        # Already in what the hold weighs: it stands for the hull's main frame and all that is fixed to it.
        if q["key"] in ("plates", "works", "arms-aft", "arms-fore", "dock-top", "dock-belly"):
            q["mass_in"] = "hold"
        for k in ("ring_m", "out_m", "sink_m"):
            if k in q:
                q[k] = round(q[k] * LIGHT, 6)
        if q["part"] in swap:
            q["part"] = swap[q["part"]]
        elif not q["part"].startswith("docking-port"):
            sh = kittiwake(q["part"])["shape"]
            q["length_m"], q["radius_m"] = round(sh["length_m"] * LIGHT, 6), round(sh["radius_m"] * LIGHT, 6)
    if "door" in parts[0]:
        parts[0]["door"] = {**parts[0]["door"], **{k: round(parts[0]["door"][k] * LIGHT, 3) for k in ("long_m", "across_m")}}
    # Up under the hold's roof, out of the way of what is loaded.
    parts.append({"key": "magazine", "part": "uranium-magazine", "on": "hold", "place": "hull", "along": 0.5, "clock_deg": 0, "out_m": -2.3})
    look = d["look"]
    look["soot_m"] = round(look["soot_m"] * LIGHT, 3)
    look["bands"] = [{k: ([round(v * LIGHT, 3) for v in b[k]] if k in ("x", "z") else b[k]) for k in b} for b in look["bands"]]
    look["number"] = {**look["number"], "digits": "12", "at": [round(v * LIGHT, 3) for v in look["number"]["at"]], "high_m": round(look["number"]["high_m"] * LIGHT, 3)}
    about = ("The Kittiwake's little sister, 17 m long: two crew, eight in the back and a tonne of their kit. Its tanks are a tenth the size, so its engines are gas-core nuclear rockets, "
             "which throw the hydrogen nearly twice as fast. It lands on them, leaves the kit, and can take everyone back to orbit, even from a world like Earth.")
    return {**d, "id": "sse.starship-parts.dunlin", "name": name, "about": about, "look": look, "year": YEAR,
            "lander": {**d["lander"], "name": name, "mass_kg": WET_KG, "area_m2": round(300 * LIGHT**2, 1), "nose_radius_m": round(4 * LIGHT, 2),
                       "engine": {"thrust_n": 330e3, "isp_s": 1700.0, "propellant_kg": FUEL_KG, "vacuum_thrust_n": 360e3, "vacuum_isp_s": 1870.0}},
            "made": {"build": {**d["made"]["build"], "name": name, "crew": 2, "cargo_t": 2.0, "parts": parts}}}


def avocet():
    """The Dunlin's elegant sister: the same engines and work, a body to be looked at."""
    d, name = light_ship(), "Avocet light drop ship"
    # As the Dunlin's: the kernel's own sums of its recipe.
    wet, fuel = 21662.0, 8872.0
    about = ("The Dunlin's work in evening dress: a pearl hull over black tiles, a long glass canopy, arched wings and polished engines on gold pins. "
             "Each engine stands on the hoop round its own nozzle. Its forward engines sit closer in than its after ones, so their flames pass under the arches of the wings.")
    return {**d, "id": "sse.starship-parts.avocet", "name": name, "about": about, "look": show_ship.LOOK, "states": show_ship.states(), "lander": {**d["lander"], "name": name, "mass_kg": wet, "area_m2": round(show_ship.planform() * LIGHT**2, 1), "engine": {**d["lander"]["engine"], "propellant_kg": fuel}},
            "made": {"build": {**d["made"]["build"], "name": name, "parts": show_ship.recipe(LIGHT)}}}


def carrier():
    """An armoured carrier for a dozen people: a hull on eight wheels, and what bolts to its roof. In metres: x from its tail
    to its bow, y to its left, z from the seam of its two halves."""
    L, R = 8.0, 1.45
    at = lambda *st, tone=None: solid(*[(round(x / L, 4), [[round(y / R, 5), round(z / R, 5)] for y, z in c]) for x, c in st], tone=tone)
    box = lambda w, lo, hi, k=1.0: [(-w, lo), (w, lo), (w * k, hi), (-w * k, hi)]
    side = lambda w, top, in_=0.8: [(-0.86 * w, 0.12), (0.86 * w, 0.12), (w, 0.12 + 0.3 * (top - 0.12)), (in_ * w, top), (-in_ * w, top), (-w, 0.12 + 0.3 * (top - 0.12))]
    y_box = lambda y0, y1, lo, hi: [(y0, lo), (y1, lo), (y1, hi), (y0, hi)]
    hull = [
        at((0.12, box(0.93, -0.45, 0.14)), (0.5, box(0.93, -0.62, 0.14)), (7.0, box(0.93, -0.62, 0.14)), (7.95, box(0.93, 0.0, 0.14))),
        at((0.0, side(1.36, 0.98)), (0.25, side(1.45, 1.12)), (5.5, side(1.45, 1.15)), (7.35, side(1.3, 0.62)), (7.95, side(1.16, 0.46))),
        # The command post, raised over the back half, and its hatches.
        at((0.7, box(0.98, 1.1, 1.36, 0.84)), (1.0, box(0.98, 1.1, 1.52, 0.8)), (3.5, box(0.98, 1.1, 1.52, 0.8)), (4.1, box(0.9, 1.1, 1.18, 0.8))),
        at((1.3, box(0.36, 1.5, 1.57)), (2.0, box(0.36, 1.5, 1.57)), tone="trim"), at((4.45, box(0.36, 1.12, 1.2)), (5.15, box(0.36, 1.12, 1.2)), tone="trim"),
        # Thick glass: a slit on each side of the bow plate, and three down each flank of the command post.
        *[at((5.75, y_box(y0, y1, 1.02, 1.095)), (6.35, y_box(y0, y1, 0.82, 0.925)), tone="dark") for y0, y1 in ((0.12, 0.92), (-0.92, -0.12))],
        *[at((x, y_box(*sorted((s * 0.8, s * 0.94)), 1.26, 1.4)), (x + 0.42, y_box(*sorted((s * 0.8, s * 0.94)), 1.26, 1.4)), tone="dark") for x in (1.2, 2.0, 2.8) for s in (1, -1)],
        # The ramp at the back, the guards over the wheels, a tow bar and the bumper.
        at((-0.05, box(0.8, 0.16, 0.92, 0.9)), (0.02, box(0.8, 0.16, 0.92, 0.9)), tone="trim"),
        *[at((0.25, y_box(*sorted((s * 1.2, s * 1.47)), 0.1, 0.17)), (7.3, y_box(*sorted((s * 1.2, s * 1.42)), 0.1, 0.17)), tone="trim") for s in (1, -1)],
        at((-0.18, box(0.12, -0.32, -0.2)), (0.2, box(0.12, -0.32, -0.2)), tone="trim"), at((7.8, box(1.12, 0.02, 0.2)), (8.0, box(1.1, 0.04, 0.18)), tone="trim"),
    ]
    w = "ours: about what an armoured eight-wheeler of this size weighs today, less its wheels"
    p = shaped("carrier-hull", "Armoured carrier hull", "habitat", L, R, hull, "ours: a sloped hull that seals against bad air or none, a ramp behind and a command post on top", lines=CREW, mass=(20.0, w),
               more={"volume_m3": geo(25.0, "m3", "the room inside its outline, less a fifth for walls and works"), "load_t": fig(1.4, "t", "ours: twelve people and what they carry"),
                     "turn_radius_m": fig(9.0, "m", "ours: about what an eight-wheeler of today needs, its front two axles steering"), "store_j": fig(8.0e9, "J", "ours: about a tonne of hydrogen and oxygen through good fuel cells")}, grows=("mass_t", "volume_m3"))
    p["points"] += [{"id": f"w{i + 1 + (4 if s < 0 else 0)}", "place": "port", "size_m": 0.8, "lines": ["power"], "at": [x, s * 0.99, -0.55], "facing": [0, s, 0]} for s in (1, -1) for i, x in enumerate((1.0, 2.5, 4.95, 6.4))]
    p["points"] += [{"id": "roof", "place": "port", "size_m": 1.0, "lines": ["power"], "at": [2.75, 0, 1.52], "facing": [0, 0, 1]}, {"id": "roof-2", "place": "port", "size_m": 1.0, "lines": ["power"], "at": [0.42, 0, 1.12], "facing": [0, 0, 1]}]
    p["alone"] = True
    p["form"] = working_vehicles.carrier_look()
    fittings = shaped("carrier-fittings", "Armoured carrier rails, guards and stowage", "decoration", L, R, [at((0.25, y_box(*sorted((s * 1.2, s * 1.47)), 0.1, 0.17)), (7.3, y_box(*sorted((s * 1.2, s * 1.42)), 0.1, 0.17)), tone="trim") for s in (1, -1)], "ours", mass=(0.3, "ours"))
    fittings["form"] = working_vehicles.carrier_fittings()
    size = {"law": "fixed", "stretch": False, "widen": False, "src": "comes in one size (ours)"}
    tyre = [[0.0, 0.62], [0.02, 0.86], [0.14, 0.97], [0.3, 1.0], [0.7, 1.0], [0.86, 0.97], [0.98, 0.86], [1.0, 0.62], [1.0, 0.0]]
    wheel = {"id": "carrier-wheel", "name": "Armoured carrier wheel, with its own motor", "kind": "legs", "figures": {"mass_t": fig(0.35, "t", "ours: a solid tyre, its rim, a motor and an arm"), "drive_w": fig(5.0e4, "W", "ours: 400 kW over eight wheels, about what an eight-wheeler of today has"),
                         "geared_m_s": fig(27.8, "m s-1", "ours: 100 km/h, about what an eight-wheeler of today reaches on a road"), "efficiency": fig(0.85, "1", "ours: an electric motor and its gears")},
             "points": [{"id": "hub", "place": "behind", "size_m": 0.8, "lines": ["power"], "at": [0, 0, 0], "facing": [-1, 0, 0]}],
             "shape": {"hint": "lathe", "length_m": 0.42, "radius_m": 0.62, "profile": tyre, "look": "wheel", "shape_src": "ours"}, "scale": size, "year": YEAR, "year_src": p["year_src"]}
    st = lambda *q: [{"x": x, "r": r, **({"hard": True} if len(k) else {})} for x, r, *k in q]
    wheel["form"] = {"format": "sse.form/1", "size": {"length_m": 0.42, "radius_m": 0.62}, "why": "ours: a solid tyre with deep lugs on a bolted rim", "bodies": [
        {"family": "hull", "stations": st((0.0, 0.4), (0.02, 0.53), (0.08, 0.585), (0.21, 0.6), (0.34, 0.585), (0.4, 0.53), (0.42, 0.4)), "curved": True, "ends": ["open", "open"], "material": "paint-smooth", "colour": "#26272a"},
        {"family": "hull", "stations": st((0.0, 0.41), (0.29, 0.41)), "material": "paint-smooth", "colour": "#565b4b"},
        {"family": "hull", "stations": st((0.28, 0.2), (0.38, 0.17, 1), (0.4, 0.13)), "material": "paint-smooth", "colour": "#565b4b"},
        {"family": "ring", "r": 0.395, "tube": [0.03, 0.08], "at": [0.37, 0, 0], "aim": [1, 0, 0], "material": "paint-smooth", "colour": "#6b705d"},
        {"family": "hull", "stations": st((0, 0.018), (0.03, 0.018)), "sides": 6, "at": [0.315, 0, 0.27], "material": "paint-smooth", "colour": "#8f9296", "array": [{"n": 10, "step_deg": 36}]},
        *[{"family": "hull", "outline": [[-1, 1], [1, 1], [1, -1], [-1, -1]], "stations": st((0, [0.032, 0.018]), (0.185, [0.032, 0.012])), "at": [0.21, 0, 0.602], "aim": aim, "material": "paint-smooth", "colour": "#2d2e31", "array": [{"n": 20, "step_deg": 18, "through": [0, 0, 0]}]} for aim in ([0.86, 0.5, -0.2], [-0.86, 0.5, -0.2])],
    ]}
    # Bolted on: the machine gun on its ring, and the mortar with the smoke tubes.
    turn = lambda st, tone=None: solid(*st, tone=tone)
    gun = shaped("roof-gun", "Machine gun on a roof ring", "weapon", 0.5, 0.4, [
        turn([(0.0, circle(12, 1.0)), (0.2, circle(12, 0.95))], "trim"), turn([(0.2, y_box(-0.35, 0.35, -0.6, 0.45)), (0.8, y_box(-0.25, 0.25, -0.45, 0.35))]),
        turn([(0.5, y_box(-0.07, 0.07, 0.3, 2.6)), (0.62, y_box(-0.07, 0.07, 0.3, 2.6))], "trim"), turn([(0.35, y_box(0.35, 0.75, -0.35, 0.25)), (0.75, y_box(0.35, 0.75, -0.35, 0.25))], "trim")],
        "ours: a rifle-calibre machine gun worked from inside", mass=(0.08, "ours: a 12 kg gun, its ring, motors and a thousand rounds"), end_points=False,
        more={"round_kg": fig(0.0095, "kg", "ours: a rifle round of today"), "muzzle_m_s": fig(850.0, "m s-1", "ours: a rifle round of today"), "face_m2": fig(4.6e-5, "m2", "ours: 7.6 mm across")},
        weapon={"kind": "projectile", "mass_kg": 0.0095, "muzzle_m_s": 850.0, "face_m2": 4.6e-5})
    tubes = shaped("roof-mortar", "Light mortar and smoke tubes", "decoration", 0.6, 0.45, [
        turn([(0.0, circle(8, 0.7)), (0.18, circle(8, 0.6))], "trim"), turn([(0.15, circle(8, 0.24, cz=-0.3)), (1.0, circle(8, 0.24, cz=0.2))]),
        *[turn([(0.12, circle(6, 0.12, cy=y, cz=-0.75)), (0.55, circle(6, 0.12, cy=y, cz=-1.05))], "trim") for y in (-0.75, -0.45, -0.15, 0.15, 0.45, 0.75)]],
        "ours: one tube to lob with, six to hide behind", mass=(0.12, "ours"), end_points=False)
    for q in (gun, tubes):
        q["points"] = [{"id": "base", "place": "behind", "size_m": 1.0, "lines": ["power"], "at": [0, 0, 0], "facing": [-1, 0, 0]}]
        q["scale"] = size
    lamp = shaped("headlamp", "Headlamp", "light", 0.12, 0.13, [turn([(0.0, circle(8, 0.8)), (0.6, circle(8, 1.0)), (1.0, circle(8, 0.96))], "trim")], "ours", mass=(0.003, "ours"), light={"flux_lm": 6000, "beam_deg": 24, "colour_k": 5000, "efficacy_lm_w": 120})
    lamp["scale"] = size
    lamp["form"] = working_vehicles.lamp_look(0.12, 0.13)
    fittings["scale"] = size
    return [p, fittings, wheel, gun, tubes, lamp]


def square(w, h, c=0.0, cy=0.0, cz=0.0, deg=0.0):
    """A four-sided outline with its corners cut, w and h from its own middle to its sides, turned about the part's axis."""
    a = math.radians(deg)
    pts = [(w, c - h), (w, h - c), (w - c, h), (c - w, h), (-w, h - c), (-w, c - h), (c - w, -h), (w - c, -h)] if c else [(w, -h), (w, h), (-w, h), (-w, -h)]
    return [[(cy + y) * math.cos(a) - (cz + z) * math.sin(a), (cy + y) * math.sin(a) + (cz + z) * math.cos(a)] for y, z in pts]


def metres(length, radius):
    """`solid`, with its stations and corners given in metres."""
    return lambda *stations, tone=None: solid(*[(round(x / length, 6), [[round(y / radius, 6), round(z / radius, 6)] for y, z in c]) for x, c in stations], tone=tone)


def star_drive_fittings():
    """What a ship needs to keep antimatter for months and to push hard on fused deuterium: for any setting that has either."""
    m = metres(9.0, 3.2)
    trap = [m((0.6, square(1.7, 1.7, 0.7)), (2.0, square(2.2, 2.2, 0.9)), (7.0, square(2.2, 2.2, 0.9)), (8.4, square(1.7, 1.7, 0.7)))]
    trap += [m((x, square(2.95, 2.95, 1.1)), (x + 0.55, square(2.95, 2.95, 1.1)), tone="trim") for x in (1.6, 3.0, 4.2, 5.4, 6.8)]
    trap += [m((0, square(0.22, 0.22, 0, y, z)), (9.0, square(0.22, 0.22, 0, y, z)), tone="trim") for y in (-2.6, 2.6) for z in (-2.6, 2.6)]
    flask = shaped("antimatter-flask", "Antimatter flask", "store", 9.0, 3.2, trap, "ours: a cold trap in a cage of magnets", lines=FEED,
                   mass=(40.0, "ours: the trap, its magnets and a battery to outlast a bad day"),
                   holds={"of": "antimatter", "kg": 15.4, "keep": {"power_w": 5e6, "all_at_once": True, "why": "the field that holds it must never drop. If it does, all of it goes at once: about 330 megatons a flask"}},
                   where={"light": "none", "heat": "its magnets', to the ship", "momentum": "none", "energy": "antihydrogen, with as much ordinary hydrogen kept apart from it"})
    flask["scale"] = {"law": "fixed", "stretch": False, "widen": False, "src": "comes in one size (ours)"}
    # A fusion ring laid out in a line, as a stack of square coil plates, each turned a little on the last as a stellarator's are.
    m = metres(60.0, 24.0)
    coils = [m((16, square(10, 10, 3)), (58, square(10, 10, 3))), m((57, square(18, 18, 3)), (60, square(18, 18, 3))), m((13, square(17, 17, 3)), (17, square(17, 17, 3)), tone="trim")]
    coils += [m((17.5 + 4.5 * i, square(15, 15, 2.4, deg=11.25 * i)), (20.2 + 4.5 * i, square(15, 15, 2.4, deg=11.25 * i)), tone=None if i % 2 else "trim") for i in range(9)]
    for y in (-9.2, 9.2):
        for z in (-9.2, 9.2):
            coils += [m((0, square(8.4, 8.4, 0.8, y, z)), (5, square(7.6, 7.6, 0.8, y, z)), (13, square(4.2, 4.2, 0.6, y, z))), m((-0.3, square(6.9, 6.9, 0.7, y, z)), (1, square(6.9, 6.9, 0.7, y, z)), tone="trim")]
    thrust, exhaust, tonnes = 1.0e9, 5000.0, 9000.0
    engine = shaped("stellarator-engine", "Square stellarator engine (fiction)", "engine", 60.0, 24.0, coils, "ours: a stack of turned coil plates over four square nozzles", lines=FEED,
                    mass=(tonnes, "ours"), grows=("thrust_n", "mass_t"),
                    more={"thrust_n": fig(thrust, "N", "ours: picked so that one moves a loaded ship of 100,000 t at about one g"),
                          "exhaust_km_s": fig(exhaust, "km s-1", "ours: enough to fall to a star and climb out again on one tankful"),
                          "plant_w_per_kg": fig(thrust * exhaust * 1e3 / 2 / (tonnes * 1e3), "W kg-1", "its jet power over its weight: far past anything real, and the fiction in it"),
                          "fuel_j_per_kg": fig(1.32e13, "J kg-1", "15 per cent deuterium burnt, the rest water thrown")},
                    mix="deuterium", carries=["water"], energy_from="fuel",
                    rules=[{"kind": "keep_away", "v": 50, "why": "neutrons and X-rays from the burn", "src": "pack choice"}],
                    where={"light": "four square plumes, pale violet", "heat": "nearly all leaves in the exhaust; that it can is the fiction", "momentum": "pushes on its own exhaust", "energy": "deuterium fused, heating water"})
    long, half = 165.0, 15.0
    m = metres(long, long)
    slab = [m((4, square(half, 0.35)), (long, square(half, 0.35))), m((-5, square(5, 2.6)), (12, square(3, 1.5)), (long - 6, square(1.2, 0.8)), tone="trim")]
    slab += [m((x, square(half + 0.4, 0.9)), (x + 1.2, square(half + 0.4, 0.9)), tone="trim") for x in (4, 24, 44, 64, 84, 104, 124, 144, long - 1.2)]
    slab += [m((4, square(0.5, 1.0, 0, y)), (long, square(0.5, 1.0, 0, y)), tone="trim") for y in (-half, half)]
    heat = shaped("heat-slab", "Heat slab, on a hinge", "radiator", long, long, slab, "ours: a ribbed plate that folds along the ship", more={"area_m2": geo(long * 2 * half, "m2", "one face, length times width")}, end_points=False,
                  motion={"kind": "hinge", "axis": [0, 1, 0], "at": [0, 0, 0], "poses": {"open": 0, "folded": -86}})
    heat["points"] = [{"id": "behind", "place": "behind", "size_m": 6.0, "lines": ["power"], "at": [0, 0, 0], "facing": [-1, 0, 0]}]
    heat["scale"] = {"law": "fixed", "stretch": False, "widen": False, "src": "comes in one size (ours)"}
    return [flask, engine, heat]


def build():
    parts = [*drives(), radiator("radiator-vane", "Radiator vane", 0.4, "ours: a blade that narrows to its tip"), radiator("radiator-sail", "Radiator sail", 0.08, "ours: a kite; carry its tip forward or aft to shape it"),
             *power(), fuel_flask(), entry_shield(), *jump(), *rooms(), *cargo(), *weapons(), *fittings(), *hauling(), *housings(), gun_house(True), gun_house(False), *fronts(), carried_dropship(), *light_drop_ship(), *avocet_parts(), *carrier(), *star_drive_fittings()]
    return {
        "format": "sse.pack/2", "id": "sse.starship-parts", "version": VERSION, "kind": ["universe"], "kernel_range": "^0.1", "licence": "CC-BY-4.0",
        "provides": {"other": {
            "introduction": INTRODUCTION,
            "about": {
                "label": "Starship parts", "title": "Starship parts",
                "text": "Parts for working ships of the fusion age: drives, radiators, reactors, crew and sleeper sections, holds, hangars, weapons and landing craft. A jump drive and a gravity deck are here for settings that have them, and say that they are fiction.",
                "fictional": True, "note": "Written by scripts/build-starship-parts.py.",
            },
            "palette": {"parts": parts},
            "designs": [light_ship(), avocet()],
            "sources": SOURCES,
        }},
    }


def main():
    text = json.dumps(build(), indent=1, ensure_ascii=False) + "\n"
    if "--check" in sys.argv:
        if not OUT.exists() or OUT.read_text(encoding="utf-8") != text:
            raise SystemExit("stale: run python3 -I scripts/build-starship-parts.py")
        return
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(text, encoding="utf-8")


if __name__ == "__main__":
    main()
