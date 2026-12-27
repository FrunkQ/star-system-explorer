#!/usr/bin/env python3
"""Build the Hail Mary fan pack (`store-packs/hail-mary/pack.json`).

Run with `python3 -I scripts/build-hail-mary-pack.py` (add `--check` to fail when pack.json is stale). Edit the tables
here, never pack.json.

Free, unofficial fan content about Andy Weir's novel Project Hail Mary (Alex, 19 Dec 2026): facts and figures in our own
words with a source beside each, own shapes for the ships, nothing copied. Not built into SSE4 and never sold. Plan:
project file sse4/designs/SSE4-jungle-drop-golden-shot-plan.md, section 10.

Where a figure comes from, and its mark:
- BOOK: a figure of the novel. The novel itself was not to hand: each was read on 25 Dec 2026 in published summaries and
  readers' notes, so each carries `check: unverified` until someone opens the book.
- REAL: astronomers' figures for the real stars. The two planets are claims later studies did not bear out.
- OURS: the pack's own pick where the book gives none, with the reason.
"""
import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "store-packs" / "hail-mary" / "pack.json"
NS = "fan.hail-mary"
VERSION = "0.1.0"

G = 6.6743e-11
G0 = 9.80665
C = 299792458.0
EARTH_KG = 5.9722e24
EARTH_M = 6.371e6
SUN_KG = 1.98841e30
SUN_M = 6.957e8
SUN_W = 3.828e26
AU = 1.495978707e11
DAY = 86400.0


def val(v, unit, src, note="", check=None):
    out = {"v": v, "unit": unit, "src": src}
    if check:
        out["check"] = check
    if note:
        out["note"] = note
    return out


def real(v, unit, src, note=""):
    return val(v, unit, src, note, "unverified")


def book(v, unit, note=""):
    return val(v, unit, "weir2021", note, "unverified")


def ours(v, unit, note):
    return val(v, unit, "pack-choice", note, "authored")


def star(sid, name, host, mass, radius, teff, lum, src, extra=None):
    values = {
        "body.mass": real(round(mass * SUN_KG, -25), "kg", src, f"{mass} solar masses"),
        "body.radius": real(round(radius * SUN_M, -3), "m", src, f"{radius} solar radii"),
        "star.effective_temperature": real(float(teff), "K", src),
        "star.luminosity": real(float(f"{lum * SUN_W:.4g}"), "W", src, f"{lum} solar luminosities"),
    }
    values.update(extra or {})
    return {"id": sid, "name": name, "kind": "star", "host": host, "values": values}


def age(gyr):
    """The system's age, told by its first star: without one the kernel cannot age its worlds, and draws none."""
    return {"system.age_gyr": val(gyr, "Gyr", "mamajek2008", "the star's activity and spin, table 13")}


def air(shares, src_note):
    return {f"atmosphere.composition.{g}": v for g, v in shares.items()} | {
        "atmosphere.main": val(max(shares, key=lambda g: shares[g]["v"]), "substance", "weir2021", src_note, "unverified")
    }


# The two living things (AD1, `weather_blooms`). How much of each the air holds follows from how deep a patch looks: a
# layer of grains of radius r and density d is 1.5 M / (d r) deep for M kilograms over a square metre.
GRAIN_M = 5.0e-6  # half of the ten micrometres the book gives an Astrophage cell
FUEL_T_M3 = 38.0  # Astrophage as fuel: see MIXTURE
DEPTH = {"taumoeba": 7.0, "astrophage": 9.0}
DENSITY = {"taumoeba": 1000.0, "astrophage": FUEL_T_M3 * 1000.0}

ADRIAN_G = 1.4
ADRIAN_KG = 3.93 * EARTH_KG
ADRIAN_M = math.sqrt(G * ADRIAN_KG / (ADRIAN_G * G0))
ADRIAN_PA = 8.0e5


def share_of(thing):
    """Share of Adrian's air that a patch's stated depth needs."""
    kg_m2 = DEPTH[thing] * DENSITY[thing] * GRAIN_M / 1.5
    return float(f"{kg_m2 / (ADRIAN_PA / (ADRIAN_G * G0)):.2g}")


SHARE = {k: share_of(k) for k in DEPTH}

ERID_KG = 8.47 * EARTH_KG
ERID_M = math.sqrt(G * ERID_KG / (2.0877 * G0))
ERID_P = 42.3328 * DAY
A_KG = 0.78 * SUN_KG
ERID_A = (G * A_KG * (ERID_P / (2 * math.pi)) ** 2) ** (1 / 3)

SOURCES = [
    {"id": "weir2021", "status": "unread",
     "text": "Andy Weir, Project Hail Mary (Ballantine Books, 2021). Every name here is the novel's. Its figures were "
             "read on 25 Dec 2026 in published summaries and readers' notes, not in the book."},
    {"id": "pack-choice", "status": "authored",
     "text": "This pack's own pick, where the book gives no figure or its figures cannot all hold; the note says why."},
    {"id": "feng2017", "status": "unread", "doi": "10.3847/1538-3881/aa83b4",
     "text": "Feng, F. et al. 2017, AJ 154, 135: the claimed planet Tau Ceti e (least mass 3.93 Earths, 0.538 au). Later "
             "work has not confirmed it."},
    {"id": "teixeira2009", "status": "unread", "doi": "10.1051/0004-6361:200810746",
     "text": "Teixeira, T. C. et al. 2009, A&A 494, 237: solar-like oscillations in Tau Ceti (mass, radius)."},
    {"id": "ma2018", "status": "unread", "doi": "10.1093/mnras/sty1933",
     "text": "Ma, B. et al. 2018, MNRAS 480, 2411: the claimed planet of 40 Eridani A (8.47 Earths, 42.38 days) and its "
             "star. Later work has shown the signal to be the star's own."},
    {"id": "mamajek2008", "status": "read", "doi": "10.1086/591785",
     "text": "Mamajek, E. E. and Hillenbrand, L. A. 2008, ApJ 687, 1264: ages of nearby stars from their activity "
             "and spin; the two ages here are in table 13."},
    {"id": "bond2017", "status": "unread", "doi": "10.3847/1538-4357/aa8a63",
     "text": "Bond, H. E. et al. 2017, ApJ 848, 16: the white dwarf 40 Eridani B and its orbit with C."},
]


def tau_ceti():
    return {
        "title": "Tau Ceti",
        "about": "Tau Ceti as in Project Hail Mary: the one nearby star that Astrophage visits and does not dim, and "
                 "Adrian, the world where something eats it. The star is real and measured. Adrian stands where a planet "
                 "was once claimed (Tau Ceti e).",
        "bodies": [
            star("tau-ceti", "Tau Ceti", None, 0.783, 0.793, 5344, 0.488, "teixeira2009", age(5.8)),
            {"id": "adrian", "name": "Adrian", "kind": "planet", "host": "tau-ceti", "values": {
                "body.mass": real(float(f"{ADRIAN_KG:.4g}"), "kg", "feng2017", "3.93 Earth masses, the least the claim allows"),
                "body.radius": ours(round(ADRIAN_M, -3), "m", "the size that gives the book's 1.4 g at this mass"),
                "orbit.semi_major_axis": real(0.538 * AU, "m", "feng2017", "0.538 au"),
                "orbit.eccentricity": ours(0.05, "1", "nearly round; the claim's own is poorly known"),
                "body.rotation_period": ours(20 * 3600.0, "s", "no source gives its day; quick enough to wind its weather into storms"),
                "body.obliquity": ours(12.0, "deg", "no source gives its tilt"),
                "atmosphere.surface_pressure": ours(ADRIAN_PA, "Pa", "8 bar, as in Star System Explorer 3's map. The book puts the "
                                                    "0.02 atmosphere level 91.2 km up, which no air at 1.4 g can do; the pressure level is kept, not the height"),
            } | air({
                "co2": book(0.91, "1", "by volume"),
                "ch4": book(0.07, "1", "by volume"),
                "ar": book(0.01, "1", "by volume"),
                "n2": ours(0.01, "1", "what the book's three leave over"),
                "taumoeba": ours(SHARE["taumoeba"], "1", "as much as the green layer's depth needs"),
                "astrophage": ours(SHARE["astrophage"], "1", "as much as the red patches' depth needs"),
            }, "91 % carbon dioxide")},
        ],
        "regions": [],
        "sources": [s for s in SOURCES if s["id"] in ("weir2021", "pack-choice", "feng2017", "teixeira2009", "mamajek2008")],
    }


def eridani():
    return {
        "title": "40 Eridani",
        "about": "40 Eridani as in Project Hail Mary: the real triple star, and Erid, home of Rocky's people, where a planet "
                 "was once claimed. A heavy world under thick hot ammonia, dark at the ground.",
        "bodies": [
            star("40-eridani-a", "40 Eridani A", None, 0.78, 0.812, 5072, 0.457, "ma2018", age(5.6)),
            {"id": "erid", "name": "Erid", "kind": "planet", "host": "40-eridani-a", "values": {
                "body.mass": real(float(f"{ERID_KG:.4g}"), "kg", "ma2018", "8.47 Earth masses"),
                "body.radius": ours(round(ERID_M, -3), "m", "the size that gives the book's gravity, a little over twice Earth's, at this mass"),
                "orbit.semi_major_axis": ours(float(f"{ERID_A:.5g}"), "m", "from the claimed 42.3-day year and the star's mass"),
                "orbit.eccentricity": ours(0.04, "1", "nearly round"),
                "body.rotation_period": book(5.1 * 3600.0, "s", "a day of 5.1 hours"),
                "body.obliquity": ours(5.0, "deg", "no source gives its tilt"),
                "planet.surface_temperature": book(483.0, "K", "210 °C, what Rocky's side of the tunnel is kept at"),
                "atmosphere.surface_pressure": book(29 * 101325.0, "Pa", "29 atmospheres; some tellings say 28"),
            } | air({
                "nh3": ours(0.85, "1", "the book says mostly ammonia, with no share that we found"),
                "n2": ours(0.14, "1", "the rest, mostly nitrogen"),
                "h2o": ours(0.01, "1", "a little water vapour"),
            }, "mostly ammonia")},
            star("40-eridani-b", "40 Eridani B", "40-eridani-a", 0.573, 0.0131, 17200, 0.0135, "bond2017", {
                "orbit.semi_major_axis": real(400 * AU, "m", "ma2018", "about 400 au, as seen on the sky"),
                "orbit.eccentricity": ours(0.0, "1", "not measured; its circuit takes thousands of years"),
            }),
            star("40-eridani-c", "40 Eridani C", "40-eridani-b", 0.2036, 0.31, 3100, 0.008, "bond2017", {
                "orbit.semi_major_axis": real(35 * AU, "m", "bond2017", "a 230-year orbit with B"),
                "orbit.eccentricity": real(0.43, "1", "bond2017"),
            }),
        ],
        "regions": [],
        "sources": [s for s in SOURCES if s["id"] in ("weir2021", "pack-choice", "ma2018", "bond2017", "mamajek2008")],
    }


BLOOMS = {
    f"{NS}.taumoeba": {
        "name": "Taumoeba", "gas": "taumoeba", "optical_depth": DEPTH["taumoeba"], "at_share": SHARE["taumoeba"],
        "at_bar": 0.03, "width_ln_p": 0.5, "cover": 0.72, "colour": [0.17, 0.50, 0.12], "particle_radius_um": 5.0,
        "source": "Fictional (Project Hail Mary): lives where the Astrophage breeds, about 0.02 atmospheres. The pale "
                  "green is the book's; its depth and how much of the sky it fills are ours.",
    },
    f"{NS}.astrophage": {
        "name": "Astrophage", "gas": "astrophage", "optical_depth": DEPTH["astrophage"], "at_share": SHARE["astrophage"],
        "at_bar": 0.0203, "width_ln_p": 0.3, "cover": 0.38, "colour": [0.20, 0.012, 0.008], "particle_radius_um": 5.0,
        "source": "Fictional (Project Hail Mary): breeds in carbon dioxide at 0.02 atmospheres and soaks up nearly all "
                  "light. The dark red is Alex's, from Star System Explorer 3; depth and cover are ours.",
    },
}

# Astrophage as fuel: its whole mass becomes light.
MIXTURE = {
    "id": "astrophage",
    "names": {"physics": "Astrophage, charged", "plain": "Astrophage", "story": "Astrophage"},
    "recipe": {"h2o": 1.0}, "by": "mass",
    "src": "hail-mary-pack",
    "note": "fictional: a living cell, mostly water, that stores energy as mass; the energy is what it weighs",
    "density": {"v": FUEL_T_M3 * 1000.0, "unit": "kg m-3", "src": "hail-mary-pack", "check": "authored",
                "note": "our pick: a ten-micrometre cell weighing twenty billionths of a milligram, as we remember the book. "
                        "It lets the fuel for the trip fit inside a 47 m ship"},
}
MIX = {
    "id": "astrophage",
    "names": {"physics": "Astrophage, all of its mass to light", "plain": "Astrophage", "story": "Astrophage"},
    "kind": "fictional",
    "reactants": [{"of": "astrophage", "n": 1, "kept_as": "astrophage", "fictional": True}],
    "usual": {"by_mass": {"astrophage": 1.0}, "src": "hail-mary-pack"},
    "products": [{"words": "infrared light at 25.984 micrometres"}],
    "stored": "together", "available": "exotic", "src": "hail-mary-pack",
    "energy": {"v": C * C, "unit": "J kg-1", "src": "hail-mary-pack", "check": "authored", "note": "the speed of light squared: all of its mass"},
    "note": "fictional: no living thing can hold its energy as mass and give it back as light",
}


def fig(v, unit, why, mark="authored", src="pack choice"):
    return {"v": v, "unit": unit, "src": src, "mark": mark, "why": why}


WHERE = {
    "light": "a beam of infrared at 25.984 micrometres, straight back",
    "heat": "next to none stays: the cells take heat in and store it",
    "momentum": "light carries it: thrust is the beam's power over the speed of light",
    "energy": "the fuel's own mass, by a biology that does not exist",
}


def spin_drive(pid, name, length, radius, thrust, mass_t, credit, profile):
    return {
        "id": f"{NS}.{pid}", "name": name, "kind": "engine",
        "figures": {
            "thrust_n": fig(thrust, "N", "holds the book's 1.5 g with every tank full; scales with the drive's size"),
            "exhaust_km_s": fig(C / 1000.0, "km s-1", "its exhaust is light"),
            "fuel_j_per_kg": fig(C * C, "J kg-1", "all of the fuel's mass"),
            "mass_t": fig(mass_t, "t", "what the ship's empty weight leaves for it"),
        },
        "points": [{"id": "mount", "place": "front", "size_m": 3.0, "lines": ["propellant", "power"], "at": [length, 0, 0], "facing": [1, 0, 0]}],
        "shape": {"hint": "lathe", "length_m": length, "radius_m": radius, "profile": profile, "shape_src": "our own shape"},
        "scale": {"law": "volume", "stretch": True, "widen": True, "with_volume": ["thrust_n", "mass_t"], "src": "more drives push in proportion"},
        "mix": "astrophage", "energy_from": "fuel", "year": 2030,
        "year_src": "the book gives no year; soon after now",
        "rules": [{"kind": "keep_away", "v": 100000, "why": "the beam boils anything behind it", "src": "pack choice"}],
        "where": WHERE, "maker": "fictional", "credit": credit,
    }


CREDIT = "Project Hail Mary (Andy Weir); figures as marked"


def ratio(dist_ly, g):
    """Mass at the start over mass at the end for constant push to halfway and back again on an exhaust of light, with
    the ship's own years: the relativistic rocket (Forward 1995), as the kernel's `sse-nav/voyage.rs` flies it."""
    ly = 9.4607304725808e15
    a = g * G0
    tau = 2 * (C / a) * math.acosh(1 + a * dist_ly * ly / 2 / C**2)
    return math.exp(a * tau / C), tau / (365.25 * DAY)


HM_RATIO, HM_YEARS = ratio(11.91, 1.5)
HM_DRY_T = 100.0
HM_FUEL_T = HM_DRY_T * (HM_RATIO - 1)
BA_RATIO, BA_YEARS = ratio(10.08, 1.5)

HM_R = 2.3  # each of the three fuel hulls
HM_TANK_M = HM_FUEL_T / 3 / FUEL_T_M3 / (math.pi * HM_R**2)
HM_DRIVES_T = 42.6  # what is left of the book's 100 t once every other part is weighed
HM_THRUST = (HM_DRY_T + HM_FUEL_T) * 1000 * 1.5 * G0

# The Blip-A as the film shows it beside the Hail Mary: a dark lattice core about 80 m tall, and above and below it racks
# of long rods lying along the ship, longest near the middle. The book gives 139 m; the film's rods run to about 300 m
# at the Hail Mary's scale. Every inside figure is ours.
BA_ROD, BA_HUB, BA_HUB_R, BA_TALL, BA_DRIVE = 300.0, 45.0, 6.0, 40.0, 7.0
BA_GANGWAY = 9.0  # clear space between the two ships when docked
PAIR_RPM, PAIR_R = 2.95, 103.0
BA_DRY_T = 3250.0
BA_FUEL_T = BA_DRY_T * (BA_RATIO - 1)
BA_TANK_R = 5.7  # each of the six fuel spindles
BA_TANK_M = BA_FUEL_T / 6 / FUEL_T_M3 / (math.pi * BA_TANK_R**2)
BA_DRIVE_T = 400.0
BA_THRUST = (BA_DRY_T + BA_FUEL_T) * 1000 * 1.5 * G0

PARTS = [
    spin_drive("spin-drives", "spin drives (1,009 of them)", 2.4, 2.3, HM_THRUST, HM_DRIVES_T, CREDIT, [[0, 0.98], [0.35, 1], [0.8, 0.9], [1, 0.7]]),
    spin_drive("eridian-drive", "Eridian drive", BA_DRIVE, 9.0, BA_THRUST, BA_DRIVE_T, CREDIT, [[0, 1], [0.7, 0.86], [1, 0.6]]),
]


def hail_mary():
    """The film's arrangement from the Shipyard's own parts: an engine end, three fuel hulls round it with fluted skirts
    drawn in to the engines, and the crew's stack down the middle, held at its middle by a swing joint on a mast. Only
    the spin drives are the pack's own part. Lengths follow the proportions of Quake's model (CC BY 4.0) at the book's
    47 m."""
    skirt, body_r, ring = 11.2, 3.3, 5.6
    white, black = "paint-white", "#151619"
    parts = []

    def put(key, part, on=None, place=None, **k):
        parts.append({"key": key, "part": part, **({"on": on} if on else {}), **({"place": place} if place else {}), **k})
        return key

    put("body", "hull-section", length_m=10.9, radius_m=body_r, ends=[0.68, 1], paint=white)
    put("drives", f"{NS}.spin-drives", "body", "behind", length_m=2.4, radius_m=2.3)
    put("collar", "hull-section", "body", "front", length_m=0.5, radius_m=2.4, ends=[1, 0.6], paint=black)
    for i in range(2):
        put(f"panel-{i + 1}", "radiator-panel", "body", "hull", along=0.3, clock_deg=90 + 180 * i, length_m=2.6, radius_m=0.12, sym="panels")

    # The sampler that goes down into Adrian's air: let out on the same kind of cable as the crew's stack (LN1 adds the pull).
    put("sampler", "hull-section", "body", "hull", along=0.86, clock_deg=60, length_m=1.0, radius_m=0.35, ends=[0.5, 1], paint="foil-gold")

    # Three fuel hulls, alike: clipped on together and changed together.
    def hulls(name, part, on, place, **k):
        for i in range(3):
            at = {"clock_deg": 120 * i, "along": 1} if place == "hull" else {}
            put(f"{name}-{i + 1}", part, on if place == "hull" else f"{on}-{i + 1}", place, **at, **k, sym=name)

    hulls("quilt", "hull-section", "body", "hull", length_m=1.0, radius_m=HM_R, paint="blanket-white")
    hulls("skirt", "hull-section-fluted", "quilt", "behind", length_m=skirt, radius_m=HM_R, ends=[0.36, 0.96], lean_m=round(ring - 2.3, 2), paint=white)
    hulls("lattice", "truss", "quilt", "front", length_m=0.5, radius_m=HM_R)
    hulls("ribbed", "hull-section-fluted", "lattice", "front", length_m=0.9, radius_m=HM_R, paint="gunmetal")
    hulls("tank", "tank-4m", "ribbed", "front", length_m=round(HM_TANK_M, 2), radius_m=HM_R, fuel="astrophage", paint=white)
    hulls("foil", "hull-section", "tank", "front", length_m=0.5, radius_m=HM_R, paint="foil-gold")
    hulls("cap", "hull-section", "foil", "front", length_m=1.5, radius_m=HM_R, ends=[0.97, 0.78], paint=white)

    # The crew's stack: what is behind the joint runs back over the mast, what is in front carries the laboratory and nose.
    put("mast", "truss", "collar", "front", length_m=16.6, radius_m=0.35)
    put("joint", "swing-joint", "mast", "front", length_m=0.8, radius_m=1.35, paint=black)
    put("hub", "node-4", "joint", "behind")
    for i, c in enumerate(("port2", "port4")):
        put(f"side-{i + 1}", "habitat-2m", "hub", "port", point=c, length_m=1.6, radius_m=0.9)
    put("bunks", "habitat-4m", "hub", "behind", length_m=5.4, radius_m=1.3)
    put("band", "hull-section", "bunks", "behind", length_m=0.5, radius_m=1.35, paint="foil-gold")
    put("stores", "habitat-4m", "band", "behind", length_m=4.4, radius_m=1.2)
    put("neck", "hull-section", "stores", "behind", length_m=1.0, radius_m=1.2, ends=[0.7, 1], paint=black)
    put("foil-front", "hull-section", "joint", "front", length_m=0.5, radius_m=1.35, paint="foil-gold")
    put("lab", "habitat-4m", "foil-front", "front", length_m=5.6, radius_m=1.35)
    put("shoulder", "hull-section", "lab", "front", length_m=0.7, radius_m=1.35, ends=[1, 0.65], paint=black)
    put("control", "habitat-2m", "shoulder", "front", length_m=3.6, radius_m=0.95)
    put("nose", "node-4", "control", "front")
    put("nose-port", "docking-port", "nose", "port", point="port1")
    put("airlock", "docking-port", "nose", "front")
    put("probe", "boom", "airlock", "front", length_m=1.7)
    apart = {"joint": {"let_out_m": 71}}
    across = {"joint": "across"}
    return {
        "format": "sse.design/1", "id": f"{NS}.hail-mary", "name": "Hail Mary", "class": "ship",
        "about": "Humanity's one long shot: three crew, a laboratory, and three hulls full of the very thing that is eating the "
                 "Sun. To work, the crew's stack slides out from between the hulls on cables, swings across them, and the whole "
                 "ship turns about the point between, so the laboratory feels Earth's weight. "
                 f"The book gives it about 2,000 t of fuel. Holding 1.5 g all the way to Tau Ceti, as its {HM_YEARS:.1f}-year trip needs, "
                 f"takes about {round(HM_FUEL_T, -2):,.0f} t, so that is what this one carries.",
        "made": {"build": {"format": "sse.build/1", "name": "Hail Mary", "fuels": ["astrophage"], "crew": 3, "parts": parts}},
        "states": [
            {"id": "whole", "name": "Together, under way", "to": [{"state": "let-out", "s": 1800}]},
            {"id": "let-out", "name": "Slid out on its cables", "mounts": apart,
             "to": [{"state": "across", "s": 600}, {"state": "whole", "s": 1800}]},
            {"id": "across", "name": "Swung across them", "mounts": apart, "poses": across,
             "to": [{"state": "turning", "s": 1800}, {"state": "let-out", "s": 600}]},
            {"id": "turning", "name": "Turning for weight", "mounts": apart, "poses": across,
             "spin": {"rpm": 3.45, "radius_m": 75}, "to": [{"state": "across", "s": 1800}]},
        ],
        "year": 2030, "fit_out": {"crew": 3},
    }


def blip_a():
    """A hub with a stack of fuel above and below it inside fans of lattice plates, and fans of rod racks standing off it.
    All from the Shipyard's own parts but the drive."""
    gold, brass, dark, black = "#B98A3C", "#8F6B34", "#33271A", "#1B1612"
    parts = []

    def put(key, part, on=None, place=None, **k):
        # The Eridians have no sight: their ship carries no lights, alone or docked (Alex, 27 Dec 2026).
        parts.append({"key": key, "part": part, **({"on": on} if on else {}), **({"place": place} if place else {}), "unlit": True, **k})

    put("hub", "habitat-10m", length_m=BA_HUB, radius_m=BA_HUB_R, paint=dark)
    put("drive", f"{NS}.eridian-drive", "hub", "behind")
    put("snout", "hull-section-six", "hub", "front", length_m=9.0, radius_m=4.0, ends=[1, 0.55], paint=brass)
    put("lock", "docking-port", "snout", "front")
    for up, side in ((0, "top"), (180, "low")):
        for i in range(3):
            put(f"fuel-{side}-{i + 1}", "tank-10m", "hub", "hull", along=0.5, clock_deg=up, out_m=round(2 * BA_TANK_R * i, 2), length_m=round(BA_TANK_M, 2), radius_m=BA_TANK_R, fuel="astrophage", paint=black, sym="fuel")
        # Lattice plates, fanned, each a little ahead of the last: the core's jagged gold edge.
        for i in range(7):
            put(f"plate-{side}-{i + 1}", "lattice-plate", "hub", "hull", along=round(0.29 + 0.07 * i, 2), clock_deg=(up + 11 * (i - 3)) % 360, length_m=27.0, radius_m=round(0.03 * (BA_TALL - BA_HUB_R) / 6, 3), paint=gold, sym="plate")
        # Racks of rods, fanned between the plates and clear of the hub.
        for i in range(8):
            put(f"rods-{side}-{i + 1}", "rod-rack", "hub", "hull", along=round(0.5 + (0.12 if i % 2 else -0.12), 2), clock_deg=(up + 9 * (i - 3.5)) % 360, out_m=4.0, length_m=round(BA_ROD * (1 - 0.05 * abs(i - 3.5)), 1), radius_m=round(0.05 * (BA_TALL - BA_HUB_R - 6) / 10, 3), paint=brass if i % 2 else gold, sym="rods")
    return {
        "format": "sse.design/1", "id": f"{NS}.blip-a", "name": "Blip-A", "class": "ship",
        "about": "What the Hail Mary's radar called the other ship, and the name stuck. Racks of xenonite "
                 "rods lie above and below a lattice core, a crew of twenty-three when it left Erid, and one engineer left when it "
                 "was met. Inside it is hot, dark and thick with ammonia. Its shape and size follow the film, where its rods run to "
                 "about 300 m; the book says 139 m. Everything inside, and its weight, is ours.",
        "made": {"build": {"format": "sse.build/1", "name": "Blip-A", "fuels": ["astrophage"], "crew": 23, "parts": parts}},
        "year": 2030, "fit_out": {"crew": 23},
    }


def docked():
    """The two ships made fast: the Hail Mary lies along the Blip-A's hub on a short gangway, as the film shows them, and
    her crew's stack goes out on its cables so that both turn together."""
    hm, ba = hail_mary(), blip_a()
    mine = hm["made"]["build"]["parts"]
    theirs = [{**p, "key": f"blip-{p['key']}", **({"on": f"blip-{p['on']}"} if "on" in p else {}), **({"sym": f"blip-{p['sym']}"} if "sym" in p else {})}
              for p in ba["made"]["build"]["parts"]]
    theirs[0] |= {"on": "body", "place": "hull", "along": 0.2, "clock_deg": 90, "out_m": BA_GANGWAY, "flip": True}
    gangway = {"key": "gangway", "part": "strut-plate", "on": "body", "place": "hull", "along": 0.7, "clock_deg": 90, "length_m": 2.4,
               "radius_m": round(0.2 * (BA_GANGWAY + 0.6) / 8, 3), "paint": "#8F6B34"}
    states = [s for s in json.loads(json.dumps(hm["states"]))]
    states[0]["name"] = "Docked"
    states[3] |= {"name": "Turning together", "spin": {"rpm": PAIR_RPM, "radius_m": PAIR_R}}
    return {
        "format": "sse.design/1", "id": f"{NS}.docked-pair", "name": "Hail Mary and Blip-A, docked", "class": "ship",
        "about": "Two crews of one, a gangway between, and a great deal of arithmetic on the walls. With the Hail Mary's stack let "
                 "out on its cables, both ships turn together, so the laboratory feels Earth's weight. The Blip-A outweighs her "
                 "twenty times over, so they turn about a point inside its hub.",
        "made": {"build": {"format": "sse.build/1", "name": "Hail Mary and Blip-A", "fuels": ["astrophage"], "crew": 2, "parts": [*mine, gangway, *theirs]}},
        "states": states, "year": 2030, "fit_out": {"crew": 2},
    }


def build():
    return {
        "format": "sse.pack/2", "id": "fan.hail-mary", "version": VERSION, "kind": ["universe"], "kernel_range": "^0.1",
        "licence": "Unofficial fan pack: facts and figures about Project Hail Mary (the novel by Andy Weir), written in our "
                   "own words with a source beside each, for free use at the table. No text, art, plans, stills or logos are "
                   "copied. Not affiliated with or endorsed by any rights holder. Our own data: CC BY 4.0.",
        "provides": {
            "reference": {
                "about": "Astrophage as a fuel (fictional).",
                "sources": [{"id": "hail-mary-pack", "status": "authored",
                             "text": "The Hail Mary fan pack: Andy Weir, Project Hail Mary (2021), for what Astrophage does; the figures as each note says."}],
                "mixtures": [MIXTURE], "mixes": [MIX],
            },
            "other": {
                "about": {
                    "label": "Project Hail Mary: Adrian, Erid and two ships (unofficial fan pack)",
                    "title": "Project Hail Mary: Adrian, Erid and two ships (unofficial fan pack)",
                    "text": "Tau Ceti with Adrian, green with Taumoeba and streaked dark red with Astrophage; 40 Eridani with "
                            "Erid, dark under hot ammonia; the Hail Mary and the Blip-A as ships you can open in the Shipyard; "
                            "and Astrophage as a fuel, with the sums done right. The Solar System is SSE4's own.",
                    "fictional": True,
                    "note": "Free fan content. Not built into SSE4, not featured, never sold. Built by scripts/build-hail-mary-pack.py.",
                },
                "notice": {"text": "Unofficial fan content about Project Hail Mary. Not affiliated with or endorsed by Andy Weir, "
                                   "his publishers or the film's makers."},
                "credits": [
                    "Project Hail Mary by Andy Weir (Ballantine Books, 2021): every name and the figures marked as the book's.",
                    "The film Project Hail Mary (2026): the general arrangement of the two ships, built here from the Shipyard's own parts.",
                    "The Hail Mary's proportions and the way she slides out and swings: \"Project Hail Mary Ship\", a 3D model by Quake "
                    "(CC BY 4.0), as shown on meWho Rob's Project Hail Mary page (mewho.com/pphm). No part of the model is copied.",
                    "Star System Explorer 3's example map (Local Neighbourhood, Science Fiction): Adrian's green and red, and its 8 bar of air.",
                ],
                "systems": {"tau_ceti": tau_ceti(), "40_eridani": eridani()},
                "weather_blooms": BLOOMS,
                "palette": {"parts": PARTS},
                "designs": [hail_mary(), blip_a(), docked()],
            },
        },
    }


def main():
    text = json.dumps(build(), indent=1, ensure_ascii=False) + "\n"
    if "--check" in sys.argv:
        if not OUT.exists() or OUT.read_text(encoding="utf-8") != text:
            raise SystemExit("stale: run python3 -I scripts/build-hail-mary-pack.py")
        return
    OUT.write_text(text, encoding="utf-8")
    print(f"Hail Mary: {HM_FUEL_T:,.0f} t of fuel, tank {HM_TANK_M:.1f} m; Blip-A: {BA_FUEL_T:,.0f} t, six tanks of {BA_TANK_M:.1f} m; "
          f"Adrian {ADRIAN_M/1000:,.0f} km, Erid {ERID_M/1000:,.0f} km at {ERID_A/AU:.3f} au; shares {SHARE}")


if __name__ == "__main__":
    main()
