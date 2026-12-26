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
OUT = ROOT / "store-packs" / "starship-parts" / "pack.json"
VERSION = "0.1.0"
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


# The light drop ship: base-parts' own Kittiwake drop ship drawn at the size of a small lander, with an engine that
# throws its hydrogen about twice as fast, because a small hull holds little of it.
LIGHT = 17.0 / 37.0
# Where the Kittiwake's fins, wings and engine pods start, metres from its stern (the renderer's own placing of its recipe).
# The light drop ship with full tanks and its cargo, and its hydrogen: the kernel's own sums of the recipe below.
WET_KG, FUEL_KG = 19780.0, 8067.0
FINS, WINGS, PODS = 2.5, (4.0, 18.0), (2.8, 16.8)


def kittiwake(pid):
    other = json.loads((ROOT / "packs/base-parts/pack.json").read_text(encoding="utf-8"))["provides"]["other"]
    return next(p for p in other["palette"]["parts"] if p["id"] == pid)


def light(pid, of, name, mass, why, kind=None, more=None, **rest):
    """One of the Kittiwake's flat-sided parts at the light drop ship's size, in one size, with a mass."""
    b = kittiwake(of)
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
    return {"id": pid, "name": name, "kind": kind or b["kind"], "alone": False, "figures": {**grown, "mass_t": fig(mass, "t", why), **(more or {})},
            "points": [at(q) for q in b["points"]],
            "shape": {"hint": "box", "length_m": round(sh["length_m"] * LIGHT, 6), "radius_m": round(sh["radius_m"] * LIGHT, 6), "span_m": round(2 * sh["radius_m"] * LIGHT, 6),
                      "solids": sh["solids"], "shape_src": "base-parts' " + of + ", smaller"},
            "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "comes in one size (ours)"}, **({"motion": turn} if turn else {}), **rest,
            "year": YEAR, "year_src": "ours: a future in which fusion ships are ordinary"}


def light_drop_ship():
    skin = kittiwake("belly-tiles")["figures"]["area_m2"]["v"] * LIGHT**2 / 2
    plate = kittiwake("pod-tiles")["figures"]["area_m2"]["v"] * LIGHT**2 / 2
    tile = "ours: 10 kg for each square metre of tile, about what a reusable tile and its glue weigh"
    lamp = kittiwake("floodlight")
    keep = {"light": "none", "heat": "none", "momentum": "none", "energy": "uranium-235, kept apart in small slugs until it is burnt"}
    return [
        body("uranium-magazine", "Uranium magazine", "store", 0.8, 0.3, "ours: a shielded drum of small slugs", lines=FEED, side_ports=0, fixed=True,
             mass=(0.12, "ours: the drum, empty"), holds={"of": "uranium-235", "kg": 20.0}, where=keep),
        light("light-drop-hold", "armour-hold", "Light drop ship hold", 1.3, "ours: about 55 kg for each cubic metre, half as much again as the Multi-Purpose Logistics Module: the bay, its doors and the hull's main frame"),
        light("light-drop-tiles", "belly-tiles", "Light drop ship belly tiles", 0.01 * skin, tile),
        light("light-drop-pod-tiles", "pod-tiles", "Light drop ship engine pod tiles", 0.01 * plate, tile),
        light("light-drop-foot", "folding-foot", "Light drop ship foot", 0.06, "ours: four of them, a few hundredths of the landed weight together"),
        light("gas-core-pod", "engine-particle-bed", "Gas-core nuclear rocket in a swinging pod", 0.45,
              "ours, and the one guess here: the 1968 study's engine pushes 1.3 times its own weight, this one about twenty", more={
                  "thrust_n": fig(90e3, "N", "ours: four lift the light drop ship at a little under twice Earth's pull"),
                  "exhaust_km_s": fig(18.338, "km s-1", "1,870 s: the closed gas core (nuclear light bulb) of the 1968 study, whose uranium burns as a gas behind clear walls", "cited", "mclafferty1968")},
              mix="uranium-235", carries=["hydrogen"], energy_from="fuel",
              where={"light": "a bright pale plume of hydrogen", "heat": "its hydrogen cools the walls on the way in and carries the heat out", "momentum": "pushes on its own exhaust", "energy": "uranium-235 split, kept behind clear walls"}),
        {**{k: v for k, v in lamp.items() if k != "to_read"}, "id": "landing-lamp", "name": "Landing lamp",
         "figures": {**lamp["figures"], "mass_t": fig(0.005, "t", "ours: 5 kg")}},
    ]


def carried_dropship():
    """The light drop ship as cargo, in one piece with its feet folded away: every body of it moved to where it sits."""
    whole, half = 37.0, 6.2
    out = []

    def add(pid, x=0.0, y=0.0, z=0.0):
        sh = kittiwake(pid)["shape"]
        for b in sh["solids"]:
            out.append({**({"tone": b["tone"]} if "tone" in b else {}), "stations": [
                {"at": round((x + st["at"] * sh["length_m"]) / whole, 6), "corners": [[round((y + cy * sh["radius_m"]) / half, 6), round((z + cz * sh["radius_m"]) / half, 6)] for cy, cz in st["corners"]]}
                for st in b["stations"]]})

    for pid, x in (("armour-tail", 0), ("armour-tank", 9), ("armour-hold", 23), ("armour-cabin", 27), ("armour-nose", 32), ("belly-tiles", 0)):
        add(pid, x)
    add("tail-fins", FINS)
    for x in WINGS:
        add("stub-wings", x)
    for x in PODS:
        for y in (9.4, -9.4):
            add("engine-particle-bed", x, y)
            add("pod-tiles", x + 0.565 * 6.2 - 2.7, y, -1.4)
    d = body("carried-dropship", "Dropship, carried", "pod", 17.0, half * LIGHT, "", lines=CREW, side_ports=0, fixed=True,
             mass=(19.8, "ours: the light drop ship with full tanks, as cargo: its engines and tanks do not count in the ship's"))
    d["figures"].pop("volume_m3")
    d["shape"] = {"hint": "box", "length_m": 17.0, "radius_m": round(half * LIGHT, 6), "span_m": round(2 * half * LIGHT, 6), "solids": out, "shape_src": "base-parts' Kittiwake drop ship, smaller, in one piece"}
    return d


def dunlin():
    """The light drop ship to fly: the Kittiwake's own recipe with every distance shortened, and the light parts in it."""
    d = json.loads(json.dumps(next(x for x in json.loads((ROOT / "packs/base-parts/pack.json").read_text(encoding="utf-8"))["provides"]["other"]["designs"] if x["id"] == "kittiwake")))
    name = "Dunlin light drop ship"
    swap = {"armour-hold": "light-drop-hold", "belly-tiles": "light-drop-tiles", "pod-tiles": "light-drop-pod-tiles", "folding-foot": "light-drop-foot",
            "engine-particle-bed": "gas-core-pod", "floodlight": "landing-lamp"}
    parts = [q for q in d["made"]["build"]["parts"] if q["part"] != "beacon"]
    for q in parts:
        for k in ("ring_m", "out_m"):
            if k in q:
                q[k] = round(q[k] * LIGHT, 6)
        if q["part"] in swap:
            q["part"] = swap[q["part"]]
        else:
            sh = kittiwake(q["part"])["shape"]
            q["length_m"], q["radius_m"] = round(sh["length_m"] * LIGHT, 6), round(sh["radius_m"] * LIGHT, 6)
    parts.append({"key": "magazine", "part": "uranium-magazine", "on": "hold", "place": "bay"})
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


def build():
    parts = [*drives(), radiator("radiator-vane", "Radiator vane", 0.4, "ours: a blade that narrows to its tip"), radiator("radiator-sail", "Radiator sail", 0.08, "ours: a kite; carry its tip forward or aft to shape it"),
             *power(), fuel_flask(), entry_shield(), *jump(), *rooms(), *cargo(), *weapons(), *fittings(), carried_dropship(), *light_drop_ship()]
    return {
        "format": "sse.pack/2", "id": "sse.starship-parts", "version": VERSION, "kind": ["universe"], "kernel_range": "^0.1", "licence": "CC-BY-4.0",
        "provides": {"other": {
            "about": {
                "label": "Starship parts", "title": "Starship parts",
                "text": "Parts for working ships of the fusion age: drives, radiators, reactors, crew and sleeper sections, holds, hangars, weapons and landing craft. A jump drive and a gravity deck are here for settings that have them, and say that they are fiction.",
                "fictional": True, "note": "Written by scripts/build-starship-parts.py.",
            },
            "palette": {"parts": parts},
            "designs": [dunlin()],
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
