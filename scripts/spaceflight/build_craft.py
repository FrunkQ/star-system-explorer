#!/usr/bin/env python3
"""Every historic craft as a Shipyard build (track HC, packages HC3, HC5, HC6; Alex 15 Dec 2026: "we want every craft
to have a shipyard model... ALL of them. Made out of simple parts - not hugely accurate - the topology - general shape
and solar panel alignment etc", "every soyuz of a generation uses one model", "and reused in space for mir modules").

Writes, from the History of spaceflight catalogue (GCAT, CC BY 4.0) and the tables below:
  store-packs/spaceflight-parts/builds/craft-parts.json  the simple parts every craft is made of (bodies by shape, panels,
                                                         dishes, antennas, legs, wheels, booms, open trusswork) and the
                                                         custom parts the families need (capsules, station modules)
  store-packs/spaceflight-parts/builds/mir.json          Mir built module by module (sse.assembly/1)
  store-packs/spaceflight-parts/builds/tiangong.json     the Tiangong station built module by module
  store-packs/spaceflight-parts/builds/studies.json      rockets designed but never flown (Sea Dragon), and their parts
  store-packs/spaceflight-parts/pack.json `designs`     one sse.design/1 per family and per distinct probe
  store-packs/sol-today/craft-designs.json               which design (or assembly) each catalogue craft is drawn as

One mechanism for every craft, nothing per craft in code:
  * A family (crewed and cargo ships, stations, capsules) is a hand build in FAMILIES, made once and used by every
    flight of that family: GCAT's program column picks it (PROGRAM), a name pattern where one program holds two
    designs (NAMED).
  * Every other craft is built from GCAT's own shape phrase ("Box + 2 Pan + Dish") at GCAT's length, diameter and span:
    the phrase's first body word picks the body part, each further word clips a part on (WORDS). Craft whose phrase and
    sizes come out the same share one design.
Sizes in the hand builds are rounded figures from the agencies' pages and photographs, marked estimated: the drawing's
topology and proportions are the point, not centimetres. Masses ride as the design's `structure_t` (GCAT's dry mass
for a probe, a representative dry mass for a family), so a design weighs about what the craft did.

Run from the repo root: python3 -I scripts/spaceflight/build_craft.py
"""
import hashlib
import json
import math
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import forms  # noqa: E402  (its folder is not on the path under -I)
from form_kit import ORBITER_WINGS  # noqa: E402
import balloons
import mars_landers
import titan_lander
import starship  # noqa: E402
import rover  # noqa: E402
import barge
import rovers_mars  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
PARTS_PACK = os.path.join(ROOT, "store-packs/spaceflight-parts")
HIST_PACK = os.path.join(ROOT, "store-packs/sol-today")

EST = "estimated: rounded from the agencies' pages and photographs; a drawing size, unverified until the paper search"


# ---------------------------------------------------------------------------------------------------------------
# Parts
# ---------------------------------------------------------------------------------------------------------------

def pt(id_, place, at, facing, size=0.8, lines=None):
    return {"id": id_, "place": place, "size_m": size, "lines": lines if lines is not None else ["power"], "at": at, "facing": facing}


def body_points(L, R, crew=False):
    """A body's connection points, on a part L long and R round (scaled with it when stretched or widened): front and
    behind on the axis; top, bottom, left and right at its middle; six wheel points low on its sides (w1-w3 to +y, w4-w6
    to -y, stern to nose) and four leg points under it (l1, l2 at the stern, l3, l4 at the nose)."""
    lines = ["air", "people", "power"] if crew else ["power"]
    out = [pt("front", "front", [L, 0, 0], [1, 0, 0], lines=lines), pt("behind", "behind", [0, 0, 0], [-1, 0, 0], lines=lines)]
    m = L / 2
    out += [pt("top", "port", [m, 0, R], [0, 0, 1], lines=lines), pt("bottom", "port", [m, 0, -R], [0, 0, -1], lines=lines),
            pt("left", "port", [m, R, 0], [0, 1, 0], lines=lines), pt("right", "port", [m, -R, 0], [0, -1, 0], lines=lines)]
    for i, f in enumerate([1 / 6, 1 / 2, 5 / 6]):
        out.append(pt(f"w{i + 1}", "port", [f * L, R, -0.55 * R], [0, 1, 0], lines=[]))
    for i, f in enumerate([1 / 6, 1 / 2, 5 / 6]):
        out.append(pt(f"w{i + 4}", "port", [f * L, -R, -0.55 * R], [0, -1, 0], lines=[]))
    for i, (f, s) in enumerate([(0.15, 1), (0.15, -1), (0.85, 1), (0.85, -1)]):
        out.append(pt(f"l{i + 1}", "port", [f * L, s * 0.65 * R, -R], [0, 0, -1], lines=[]))
    return out


def part(id_, name, kind, hint, L, R, *, profile=None, sides=None, span=None, look=None, points=None, figures=None,
         scale=None, year=None, alone=False, why=EST, crew=False):
    shape = {"hint": hint, "length_m": L, "radius_m": R}
    if profile:
        shape["profile"] = profile
    if span is not None:
        shape["span_m"] = span
    if sides:
        shape["sides"] = sides
    if look:
        shape["look"] = look
    shape["shape_src"] = why
    p = {"id": id_, "name": name, "kind": kind, "alone": alone, "figures": figures or {},
         "points": points if points is not None else body_points(L, R, crew), "shape": shape,
         "scale": scale or {"law": "volume", "stretch": True, "widen": True, "src": "a drawing size only: no figure follows it"},
         "credit": "authored", "check": "unverified"}
    if year:
        p["year"] = year
        p["year_src"] = "first flight"
    return p


def docking(id_, name, L, R, year):
    """What a craft docks by, in front of its crew's way out. The attach card finds a door by its look and its people line."""
    return part(id_, name, "node", "lathe", L, R, look="port", year=year, crew=True,
                points=[q for q in body_points(L, R, True) if q["id"] in ("front", "behind")], why=EST + "; its mass is the craft's")


def lathe_volume(L, R, profile):
    """A lathe's volume from its profile (frusta), for a crew module's room."""
    prof = profile or [[0, 1], [1, 1]]
    v = 0.0
    for (a, ra), (b, rb) in zip(prof, prof[1:]):
        if b <= a:
            continue
        r0, r1, h = ra * R, rb * R, (b - a) * L
        v += math.pi * h * (r0 * r0 + r0 * r1 + r1 * r1) / 3
    return v


def crew_part(id_, name, L, R, profile=None, year=None, sides=None, why=EST, kind="habitat"):
    """A pressurised module or capsule: its room is its shape's volume (the crew sums read it)."""
    vol = round(lathe_volume(L, R, profile), 3)
    figs = {"volume_m3": {"v": vol, "unit": "m3", "src": "geometry", "mark": "derived", "why": "its profile turned about its axis"}} if kind == "habitat" else {}
    return on_parachutes(part(id_, name, kind, "lathe", L, R, profile=profile, sides=sides, year=year, why=why, crew=True,
                figures=figs, alone=True, scale={"law": "volume", "stretch": True, "widen": True, "with_volume": ["volume_m3"] if figs else [], "src": "geometry"}))


SCOM = "Shuttle Crew Operations Manual OI-25"
SCOM_URL = "https://ibiblio.org/apollo/Shuttle/"


def comes_home(p):
    """An orbiter's own tiles and its folded wheels, on its fuselage: what its way down reads (LA3)."""
    rows = {
        "belly_heat_w_m2": (500000.0, "W/m2", "nasa-shuttle-tps", "tiles and carbon-carbon: the tiled row of the ship builder's own rules, unverified"),
        "wheels_sink_m_s": (2.93, "m/s", SCOM_URL, SCOM + " 4.3: no more than 9.6 ft/s at main gear touchdown, up to 211,000 lb"),
        "wheels_speed_m_s": (115.7, "m/s", SCOM_URL, SCOM + " 2.14: main gear tires are rated at 225 knots maximum ground speed"),
    }
    p["figures"].update({k: {"v": v, "unit": u, "src": src, "mark": "estimated" if "unverified" in why else "cited", "why": why} for k, (v, u, src, why) in rows.items()})
    return p


M_FT = 0.3048
# What each capsule comes home on (LA4). A row: value, unit, where from, why; "unverified" in the why marks it estimated.
CSM_WIKI = "https://en.wikipedia.org/wiki/Apollo_command_and_service_module"
ORION_SHEET = "https://www.nasa.gov/wp-content/uploads/2017/12/orion_parachutes.pdf"
ESA_HOME = "https://www.esa.int/articles/the-return-home"
SI_AIR = "https://www.airandspace.si.edu/es/collection-objects/"
CAPSULES = {
    "cap-mercury": {
        "comes_home_kg": (1130, "kg", "authored", "about what a Mercury weighed under its parachute, unverified"),
        "drogue_d_m": (6 * M_FT, "m", "https://si.edu/es/object/parachute-drogue-mercury:nasm_A19731085000", "6 ft across"),
        "main_d_m": (63 * M_FT, "m", SI_AIR + "parachute-ringsail-mercury/nasm_A19720466000", "about 63 ft across, opened at about 10,000 ft"),
        "drogues_open_m": (21000 * M_FT, "m", "authored", "about 21,000 ft, unverified (one source gives 40,000)"),
        "mains_open_m": (10000 * M_FT, "m", SI_AIR + "parachute-ringsail-mercury/nasm_A19720466000", "about 10,000 ft"),
    },
    "cap-gemini": {
        "comes_home_kg": (1980, "kg", "authored", "about what a Gemini weighed under its parachute, unverified"),
        "home_lift_to_drag": (0.2, "1", "authored", "its weight was set off to one side to give a little lift, unverified"),
        "drogue_d_m": (8.3 * M_FT, "m", "authored", "8.3 ft across, unverified"),
        "main_d_m": (84.2 * M_FT, "m", SI_AIR + "parachute-main-gemini/nasm_A19680255000", "84.2 ft across, opened near 10,500 ft"),
        "drogues_open_m": (50000 * M_FT, "m", SI_AIR + "parachute-pilot-gemini/nasm_A19720500000", "50,000 ft"),
        "mains_open_m": (10500 * M_FT, "m", SI_AIR + "parachute-main-gemini/nasm_A20020433000", "about 10,500 ft"),
    },
    "cap-apollo": {
        "comes_home_kg": (5307, "kg", "https://ntrs.nasa.gov/api/citations/19720063748/downloads/19720063748.pdf", "11,700 lb under its parachutes from Apollo 10 on, as a search gives the report"),
        "home_lift_to_drag": (0.3, "1", "authored", "about 0.3 flown; Wikipedia gives 0.368, unverified"),
        "drogues_n": (2, "1", CSM_WIKI, "two ribbon drogues"),
        "drogue_d_m": (16.5 * M_FT, "m", CSM_WIKI, "16.5 ft across, opened at about 24,000 ft"),
        "mains_n": (3, "1", CSM_WIKI, "three ringsail mains"),
        "main_d_m": (83.5 * M_FT, "m", CSM_WIKI, "83.5 ft across, opened at 10,700 ft"),
        "drogues_open_m": (24000 * M_FT, "m", CSM_WIKI, "24,000 ft"),
        "mains_open_m": (10700 * M_FT, "m", CSM_WIKI, "10,700 ft"),
    },
    "soyuz-dm": {
        "comes_home_kg": (2950, "kg", "authored", "about what a Soyuz descent module weighs, unverified"),
        "home_lift_to_drag": (0.26, "1", "authored", "its weight is set off to one side to give a little lift, unverified"),
        "drogue_d_m": (5.53, "m", "authored", "24 m2 of cloth, unverified (one source gives 16 m2)"),
        "main_d_m": (35.68, "m", "https://www1.ru/en/news/2026/08/02/426177-rostex-rasskazal-o-sekretax-prizemleniia-soiuza-gigantskii-parasiut-ploshhadiu-1000-m2-spasaet-ekipazi.html", "about 1,000 m2 of cloth"),
        "drogues_open_m": (10700, "m", "authored", "about 10.7 km, unverified"),
        "mains_open_m": (8500, "m", "authored", "about 8.5 km, unverified"),
        "brake_n": (6 * 16500, "N", "authored", "unverified: six solid rockets, 9 kg of charge in all, burned at about 2,200 m/s over the 0.2 s that Shenzhou's take"),
        "brake_s": (0.2, "s", "authored", "as Shenzhou's, unverified"),
        "brakes_at_m": (1.0, "m", "https://www.esa.int/articles/the-return-home", "1 m above the ground, to slow it to 1.5 m/s"),
    },
    "cap-shenzhou": {
        "comes_home_kg": (3240, "kg", "https://spaceflight101.com/spacecraft/?p=2354", "3,240 kg, unverified: the page may mean another module"),
        "home_lift_to_drag": (0.3, "1", "authored", "as a Soyuz's, unverified"),
        "drogue_d_m": (5.53, "m", "authored", "as a Soyuz's, unverified"),
        "main_d_m": (39.09, "m", "https://news.cgtn.com/news/2021-09-17/Shenzhou-12-returned-How-important-is-the-parachute--13DorfQGnV6/index.html", "1,200 m2 of cloth"),
        "drogues_open_m": (10000, "m", "https://en.wikipedia.org/wiki/Shenzhou_(spacecraft)", "10 km"),
        "mains_open_m": (8000, "m", "authored", "some 15 s after its drogue, unverified"),
        "brake_n": (4 * 29000, "N", "https://en.wikipedia.org/wiki/Shenzhou_(spacecraft)", "four solid rockets of about 29 kN each"),
        "brake_s": (0.2, "s", "https://en.wikipedia.org/wiki/Shenzhou_(spacecraft)", "about 200 milliseconds"),
        "brakes_at_m": (1.0, "m", "https://en.wikipedia.org/wiki/Shenzhou_(spacecraft)", "about 1 m above the ground"),
    },
    "cap-dragon2": {
        "comes_home_kg": (7700, "kg", "https://en.wikipedia.org/wiki/SpaceX_Dragon_2", "7,700 kg empty"),
        "home_lift_to_drag": (0.18, "1", "authored", "about 0.18, unverified"),
        "drogues_n": (2, "1", "https://www.nasa.gov/humans-in-space/top-10-things-to-know-for-nasas-spacex-demo-2-return", "two drogues at about 18,000 ft and 350 mph"),
        "drogue_d_m": (5.8, "m", "authored", "about 19 ft across, unverified"),
        "mains_n": (4, "1", "https://www.nasa.gov/humans-in-space/top-10-things-to-know-for-nasas-spacex-demo-2-return", "four mains at about 6,000 ft and 119 mph"),
        "main_d_m": (116 * M_FT, "m", "authored", "about 116 ft across, unverified"),
        "drogues_open_m": (18000 * M_FT, "m", "https://www.nasa.gov/humans-in-space/top-10-things-to-know-for-nasas-spacex-demo-2-return", "about 18,000 ft"),
        "mains_open_m": (6000 * M_FT, "m", "https://www.nasa.gov/humans-in-space/top-10-things-to-know-for-nasas-spacex-demo-2-return", "about 6,000 ft"),
    },
    "cap-orion": {
        "comes_home_kg": (9300, "kg", "authored", "about what Orion's crew module weighs as it lands, unverified (NASA dropped a 21,000 lb stand-in)"),
        "home_lift_to_drag": (0.27, "1", "authored", "about 0.27, unverified"),
        "drogues_n": (2, "1", ORION_SHEET, "two drogues"),
        "drogue_d_m": (23 * M_FT, "m", ORION_SHEET, "23 ft across"),
        "mains_n": (3, "1", ORION_SHEET, "three mains"),
        "main_d_m": (116 * M_FT, "m", ORION_SHEET, "116 ft across"),
        "drogues_open_m": (25000 * M_FT, "m", ORION_SHEET, "25,000 ft"),
        "mains_open_m": (9000 * M_FT, "m", ORION_SHEET, "9,000 ft"),
    },
}


def on_parachutes(p):
    """A capsule's landing weight and its parachutes, on its own part (LA4): a shield that names no heat takes what its kind takes."""
    rows = CAPSULES.get(p["id"], {})
    p["figures"].update({k: {"v": round(v, 3), "unit": u, "src": src, "mark": "estimated" if "unverified" in why else "cited", "why": why} for k, (v, u, src, why) in rows.items()})
    return p


SPHERE = [[0, 0.0], [0.05, 0.44], [0.15, 0.71], [0.3, 0.92], [0.5, 1.0], [0.7, 0.92], [0.85, 0.71], [0.95, 0.44], [1, 0.0]]
GENERIC = [
    # Bodies (kind shell: an outer body whose inside no part says; nothing sums from it).
    part("sf-cyl", "body, round", "shell", "lathe", 2, 1, alone=True, why="a plain shape: sized by each craft's own catalogue length and diameter"),
    part("sf-box", "body, box", "shell", "box", 2, 1, alone=True, why="a plain shape: sized by each craft's own catalogue length and width"),
    part("sf-hex", "body, six-sided", "shell", "lathe", 2, 1, sides=6, alone=True, why="a plain shape"),
    part("sf-oct", "body, eight-sided", "shell", "lathe", 2, 1, sides=8, alone=True, why="a plain shape"),
    part("sf-hexadec", "body, sixteen-sided", "shell", "lathe", 2, 1, sides=16, alone=True, why="a plain shape"),
    part("sf-cone", "body, cone", "shell", "lathe", 2, 1, profile=[[0, 1], [1, 0.12]], alone=True, why="a plain shape"),
    part("sf-frustum", "body, cut cone", "shell", "lathe", 2, 1, profile=[[0, 1], [1, 0.55]], alone=True, why="a plain shape"),
    part("sf-pyramid", "body, cut pyramid", "shell", "lathe", 2, 1, sides=4, profile=[[0, 1], [1, 0.6]], alone=True, why="a plain shape"),
    part("sf-rounded-cone", "body, rounded cone (a capsule's shape)", "shell", "lathe", 2, 1, profile=[[0, 0.75], [0.08, 0.97], [0.15, 1], [0.85, 0.45], [1, 0.25]], alone=True, why="a plain shape"),
    part("sf-sphere", "body, sphere", "shell", "lathe", 2, 1, profile=SPHERE, alone=True, why="a plain shape: an ellipsoid when its length and width differ"),
    part("sf-poly", "body, many-faced", "shell", "lathe", 2, 1, profile=SPHERE, sides=8, alone=True, why="a plain shape"),
    part("sf-dcone", "body, double cone", "shell", "lathe", 2, 1, profile=[[0, 0.15], [0.5, 1], [1, 0.15]], alone=True, why="a plain shape"),
    part("sf-step-cyl", "body, stepped", "shell", "lathe", 2, 1, profile=[[0, 1], [0.55, 1], [0.56, 0.6], [1, 0.6]], alone=True, why="a plain shape: a wide drum under a narrower one"),
    part("sf-flared-cyl", "body, flared", "shell", "lathe", 2, 1, profile=[[0, 1], [0.25, 0.6], [1, 0.6]], alone=True, why="a plain shape: a drum flaring out at its base"),
    part("sf-dome", "body, dome", "shell", "lathe", 2, 1, profile=[[0, 1], [0.4, 0.92], [0.75, 0.62], [1, 0.05]], alone=True, why="a plain shape"),
    part("round-array", "round solar array", "solar", "panel", 3.7, 0.05, span=4.1, year=2013),
    # What clips on.
    part("sf-panel", "solar array wing", "solar", "panel", 1, 0.05, span=1,
         figures={"area_m2": {"v": 1.0, "unit": "m2", "src": "geometry", "mark": "derived", "why": "its length times its span, one face"}},
         points=[pt("root", "hull", [0.5, 0, 0], [0, -1, 0])],
         scale={"law": "area", "stretch": True, "widen": True, "with_area": ["area_m2"], "src": "geometry: widening it lengthens its span"},
         why="a plain shape: its span is twenty times its radius, so a craft's span sets it"),
    # The same wing laid flat across the craft's axis (its face along the axis): the four-wing X of Skylab's telescope,
    # ATV and Orion, and most probes' arrays, which stand out from the body like the blades of a fan.
    part("sf-panel-flat", "solar array wing, flat across the axis", "solar", "panel", 1, 0.05, span=1, look="flat",
         figures={"area_m2": {"v": 1.0, "unit": "m2", "src": "geometry", "mark": "derived", "why": "its length times its span, one face"}},
         points=[pt("root", "hull", [0.5, 0, 0], [0, -1, 0])],
         scale={"law": "area", "stretch": True, "widen": True, "with_area": ["area_m2"], "src": "geometry: widening it lengthens its span"},
         why="a plain shape: its span is twenty times its radius, its width (length) lies round the hull, its face along the axis"),
    part("sf-plate", "flat deck or plate", "shell", "panel", 1, 0.05, span=1, points=[pt("root", "hull", [0.5, 0, 0], [0, -1, 0])],
         scale={"law": "area", "stretch": True, "widen": True, "src": "a drawing size only"}, why="a plain shape"),
    part("sf-petal", "petal or flap", "shell", "panel", 1, 0.05, span=1, points=[pt("root", "hull", [0.5, 0, 0], [0, -1, 0])],
         scale={"law": "area", "stretch": True, "widen": True, "src": "a drawing size only"}, why="a plain shape"),
    part("sf-sail", "sail", "shell", "panel", 1, 0.05, span=1, points=[pt("root", "hull", [0.5, 0, 0], [0, -1, 0])],
         scale={"law": "area", "stretch": True, "widen": True, "src": "a drawing size only"}, why="a plain shape"),
    part("sf-rotor", "rotor blade", "shell", "panel", 1, 0.05, span=1, points=[pt("root", "hull", [0.5, 0, 0], [0, -1, 0])],
         scale={"law": "area", "stretch": True, "widen": True, "src": "a drawing size only"}, why="a plain shape"),
    part("sf-dish", "dish antenna", "dish", "dish", 0.3, 1, points=[pt("base", "behind", [0, 0, 0], [-1, 0, 0])],
         figures={"aperture_m": {"v": 2.0, "unit": "m", "src": "geometry", "mark": "derived", "why": "its diameter"}},
         scale={"law": "area", "stretch": True, "widen": True, "with_area": [], "src": "geometry"}, why="a plain shape: a bowl opening forward"),
    part("sf-antenna", "whip antenna", "dish", "truss", 1, 0.02, points=[pt("base", "behind", [0, 0, 0], [-1, 0, 0])],
         scale={"law": "volume", "stretch": True, "widen": False, "src": "a drawing size only"}, why="a plain shape"),
    part("sf-boom", "boom", "truss", "truss", 1, 0.04, points=[pt("base", "behind", [0, 0, 0], [-1, 0, 0]), pt("front", "front", [1, 0, 0], [1, 0, 0])],
         scale={"law": "volume", "stretch": True, "widen": True, "src": "a drawing size only"}, why="a plain shape"),
    part("sf-truss", "truss", "truss", "truss", 2, 0.3, alone=True, why="a plain shape"),
    part("sf-leg", "landing leg", "legs", "lathe", 1, 0.04, points=[pt("root", "behind", [0, 0, 0], [-1, 0, 0], lines=[])], profile=[[0, 1], [0.9, 1], [0.92, 3], [1, 3]],
         scale={"law": "volume", "stretch": True, "widen": True, "src": "a drawing size only"}, why="a plain shape: a strut with a foot pad"),
    part("sf-wheel", "wheel", "legs", "lathe", 0.3, 0.5, look="wheel", points=[pt("hub", "behind", [0, 0, 0], [-1, 0, 0], lines=[])],
         scale={"law": "volume", "stretch": True, "widen": True, "src": "a drawing size only"}, why="a plain shape"),
    part("sf-balloon", "balloon", "shell", "lathe", 2, 1, profile=SPHERE, points=[pt("base", "behind", [0, 0, 0], [-1, 0, 0], lines=[])], why="a plain shape"),
    part("sf-chute", "parachute", "shell", "lathe", 1.5, 1, profile=[[0, 0.1], [0.7, 0.9], [1, 1]], points=[pt("base", "behind", [0, 0, 0], [-1, 0, 0], lines=[])], why="a plain shape"),
    part("sf-cable", "tether", "truss", "truss", 1, 0.01, points=[pt("base", "behind", [0, 0, 0], [-1, 0, 0], lines=[]), pt("front", "front", [1, 0, 0], [1, 0, 0], lines=[])],
         scale={"law": "volume", "stretch": True, "widen": False, "src": "a drawing size only"}, why="a plain shape"),
    # Open trusswork between stages, at any size (Alex 15 Dec 2026: "general trusswork to join stages - useful for N1
    # as well as starship"): drawn as a ring of struts so the stages show through.
    part("open-interstage", "open trusswork between stages", "truss", "truss", 3, 2, look="open", alone=False,
         points=[pt("front", "front", [3, 0, 0], [1, 0, 0], size=4, lines=["power"]), pt("behind", "behind", [0, 0, 0], [-1, 0, 0], size=4, lines=["power"])]
         + [q for q in body_points(3, 2) if q["id"] not in ("front", "behind")],
         scale={"law": "volume", "stretch": True, "widen": True, "src": "a drawing size only: its mass is the stage's it joins"},
         why="a plain shape: struts round its outline at any length and width, like the N-1's open interstages and a hot-staging ring"),
]

ORBITER = "checked by hand: the fuselage from its aft bulkhead to its nose; 37.24 m is the length with its engines"

# Family parts: the custom shapes the hand builds need (capsules, modules, station cores), each made once.
FAM_PARTS = [
    crew_part("cap-vostok", "Vostok descent sphere", 2.3, 1.15, SPHERE, 1960),
    part("svc-vostok", "Vostok instrument module", "shell", "lathe", 2.25, 1.215, profile=[[0, 0.45], [0.5, 1], [1, 0.55]], year=1960),
    crew_part("cap-mercury", "Mercury capsule", 2.9, 0.945, [[0, 0.92], [0.05, 1], [0.55, 0.42], [0.62, 0.42], [0.8, 0.33], [1, 0.12]], 1961),
    crew_part("cap-gemini", "Gemini re-entry module", 3.4, 1.15, [[0, 0.95], [0.04, 1], [0.6, 0.47], [0.65, 0.42], [1, 0.4]], 1964),
    part("svc-gemini", "Gemini adapter", "shell", "lathe", 2.3, 1.525, profile=[[0, 1], [1, 0.75]], year=1964),
    crew_part("cap-apollo", "Apollo command module", 3.2, 1.95, [[0, 0.95], [0.06, 1], [0.9, 0.17], [1, 0.15]], 1966),
    part("svc-apollo", "Apollo service module", "shell", "lathe", 4.6, 1.95, profile=[[0, 0.95], [0.02, 1], [1, 1]], year=1966, why="4.6 m of the module's 7.5 m, read off NASA photograph AS15-88-11974; the rest is its engine's bell, a part of its own"),
    docking("apollo-probe", "Apollo docking probe", 0.3, 0.42, 1968),
    docking("lm-drogue", "lunar module docking tunnel", 0.7, 0.44, 1968),
    docking("soyuz-probe", "Soyuz docking probe", 0.3, 0.66, 1966),
    docking("docking-ring", "docking ring", 0.3, 0.7, 1971),
    part("apollo-high-gain", "Apollo high-gain antenna", "dish", "truss", 1.6, 0.8, year=1968, points=[pt("base", "behind", [0, 0, 0], [-1, 0, 0])], why=EST + "; four dishes on an arm"),
    part("apollo-sla", "Apollo lunar module adapter", "shell", "lathe", 8.5, 3.3, profile=[[0, 1], [0.247, 0.8985], [1, 0.594]], year=1966, why="28 ft tall, 6.6 m across at its foot and the service module's 3.9 m at its top (NASA SP-4029)"),
    part("apollo-escape-tower", "Apollo launch escape system", "shell", "lathe", 10.1, 0.66, profile=[[0, 1], [0.3, 0.5], [1, 0.2]], year=1966, points=[pt("base", "behind", [0, 0, 0], [-1, 0, 0])], why="about 10.1 m with its tower; its cover goes down over the command module"),
    crew_part("lm-ascent", "lunar module ascent stage", 2.8, 2.0, [[0, 0.75], [0.15, 1], [0.8, 1], [1, 0.5]], 1968, sides=8),
    # The descent stage stands on its axis, the descent engine's thrust line: the ascent stage on its front (upper)
    # face, four legs from its corners down past the engine bell (Alex 15 Dec: it was drawn lying on its side).
    part("lm-descent", "lunar module descent stage", "shell", "lathe", 1.7, 2.1, sides=8, year=1968,
         points=body_points(1.7, 2.1) + [pt("gear", "port", [0, 0, 0], [1, 0, 0], lines=[])]),
    # Laid out in the frames of the stages they stand on: no body of their own to build on.
    part("lm-gear", "lunar module landing gear", "legs", "lathe", 1.7, 2.1, year=1968, points=[pt("base", "behind", [0, 0, 0], [-1, 0, 0], lines=[])], why=EST + "; 9.4 m from pad to pad (NASA photograph AS11-40-5927)"),
    part("lm-aerials", "lunar module radar and aerials", "dish", "truss", 2.8, 2.0, year=1968, points=[pt("base", "behind", [0, 0, 0], [-1, 0, 0])], why=EST),
    crew_part("soyuz-om", "Soyuz orbital module", 2.98, 1.13, [[0, 0.75], [0.12, 0.98], [0.5, 1], [0.88, 0.9], [0.95, 0.5], [1, 0.3]], 1966),
    crew_part("soyuz-dm", "Soyuz descent module", 2.24, 1.085, [[0, 1], [0.12, 0.98], [0.75, 0.6], [1, 0.4]], 1966),
    part("soyuz-sm", "Soyuz service module", "shell", "lathe", 2.26, 1.36, profile=[[0, 1], [0.6, 1], [0.7, 0.8], [1, 0.8]], year=1966),
    part("progress-cargo", "Progress cargo and fuel modules", "pod", "lathe", 4.4, 1.13, profile=[[0, 0.85], [0.5, 0.85], [0.55, 1], [0.9, 1], [1, 0.5]], year=1978,
         figures={"volume_m3": {"v": 6.6, "unit": "m3", "src": "geometry", "mark": "estimated", "why": "about the cargo module's room"}}),
    crew_part("cap-shenzhou", "Shenzhou re-entry module", 2.5, 1.25, [[0, 1], [0.15, 0.97], [0.8, 0.6], [1, 0.42]], 1999),
    crew_part("om-shenzhou", "Shenzhou orbital module", 2.8, 1.125, [[0, 0.85], [0.1, 1], [0.9, 1], [1, 0.6]], 1999),
    part("sm-shenzhou", "Shenzhou service module", "shell", "lathe", 2.94, 1.4, profile=[[0, 1], [0.7, 1], [0.8, 0.9], [1, 0.9]], year=1999),
    crew_part("cap-dragon", "Dragon capsule", 2.9, 1.85, [[0, 1], [0.1, 0.98], [0.8, 0.55], [1, 0.4]], 2010),
    crew_part("cap-dragon2", "Crew Dragon capsule", 4.4, 2.0, [[0, 1], [0.08, 0.98], [0.6, 0.55], [0.85, 0.4], [1, 0.15]], 2019),
    part("trunk", "unpressurised trunk", "pod", "lathe", 2.8, 1.85, year=2010),
    part("trunk-dragon2", "Crew Dragon trunk", "pod", "lathe", 3.7, 2.0, year=2019),
    crew_part("cap-starliner", "Starliner capsule", 3.0, 2.28, [[0, 1], [0.1, 0.98], [0.85, 0.45], [1, 0.35]], 2019),
    crew_part("cap-orion", "Orion capsule", 3.3, 2.5, [[0, 0.98], [0.07, 1], [0.9, 0.3], [1, 0.28]], 2014),
    part("esm-orion", "Orion service module", "shell", "lathe", 4.0, 2.05, profile=[[0, 0.95], [0.03, 1], [1, 1]], year=2014, why=EST + "; the drum alone: the main engine is its own part"),
    # The cargo ships that carry their own skins: the drum's size as their designs have always had it.
    part("cygnus-service", "Cygnus service module", "shell", "lathe", 1.3, 1.5, year=2013),
    crew_part("cygnus-cargo", "Cygnus cargo module", 6.4, 1.53, [[0, 0.95], [0.04, 1], [0.96, 1], [1, 0.6]], 2013),
    crew_part("htv-body", "HTV (Kounotori)", 9.8, 2.2, [[0, 0.95], [0.04, 1], [0.96, 1], [1, 0.6]], 2009),
    crew_part("atv-body", "ATV", 10.3, 2.25, [[0, 0.95], [0.04, 1], [0.96, 1], [1, 0.6]], 2008),
    crew_part("tianzhou-body", "Tianzhou", 10.6, 1.675, [[0, 0.95], [0.04, 1], [0.96, 1], [1, 0.6]], 2017),
    crew_part("cyl-module", "pressurised cylinder module", 6.4, 1.53, [[0, 0.95], [0.04, 1], [0.96, 1], [1, 0.6]], 2013),
    crew_part("cap-tks", "TKS return capsule", 2.8, 1.36, [[0, 1], [0.08, 0.98], [0.6, 0.5], [1, 0.3]], 1976),
    crew_part("tks-module", "TKS-derived module (TKS, Zarya, Kvant-2, Kristall, Spektr, Priroda, Nauka)", 12.4, 2.175,
              [[0, 0.95], [0.03, 1], [0.6, 1], [0.66, 0.66], [0.94, 0.66], [1, 0.5]], 1977),
    crew_part("kvant", "Kvant astrophysics module", 5.8, 2.075, [[0, 0.95], [0.05, 1], [0.95, 1], [1, 0.6]], 1987),
    crew_part("dos-core", "DOS station core (Salyut 1, 4, 6, 7, Mir, Zvezda)", 13.1, 2.075,
              [[0, 0.48], [0.08, 0.48], [0.11, 1], [0.48, 1], [0.53, 0.7], [0.8, 0.7], [0.84, 0.55], [1, 0.55]], 1971),
    crew_part("almaz-core", "Almaz station", 14.6, 2.075, [[0, 0.7], [0.05, 1], [0.55, 1], [0.6, 0.7], [0.95, 0.7], [1, 0.45]], 1973),
    crew_part("tg-lab", "Tiangong lab (Tiangong 1 and 2)", 10.4, 1.675, [[0, 0.85], [0.35, 0.85], [0.4, 1], [0.95, 1], [1, 0.6]], 2011),
    crew_part("tianhe", "Tianhe core module", 16.6, 2.1, [[0, 0.65], [0.3, 0.65], [0.35, 1], [0.85, 1], [0.9, 0.67], [1, 0.67]], 2021),
    crew_part("tcm-lab", "Tiangong laboratory module (Wentian, Mengtian)", 17.9, 2.1, [[0, 0.95], [0.03, 1], [0.92, 1], [1, 0.6]], 2022),
    crew_part("skylab-ows", "Skylab workshop (a third stage made into a station)", 14.7, 3.3, [[0, 0.95], [0.03, 1], [0.97, 1], [1, 0.4]], 1973),
    crew_part("bigelow", "inflatable module", 4.4, 1.27, [[0, 0.7], [0.15, 1], [0.85, 1], [1, 0.7]], 2006),
    crew_part("lk-cabin", "lunar cabin (LK)", 2.3, 1.1, SPHERE, 1970),
    # The LK's landing unit (LPA): a low frame standing on its axis, four legs from its corners, the cabin on top.
    part("lk-frame", "LK landing unit", "truss", "truss", 1.1, 1.3, year=1970, look="open",
         points=body_points(1.1, 1.3) + [pt(f"leg{i + 1}", "port", [0.2, round(1.25 * math.cos(a), 3), round(1.25 * math.sin(a), 3)], [-1, 0, 0], lines=[])
                                         for i, a in enumerate(math.radians(d) for d in (45, 135, 225, 315))]),
    part("docking-module", "Mir docking module", "node", "lathe", 4.7, 1.45, year=1995, look="port", points=[q for q in body_points(4.7, 1.45, True) if q["id"] in ("front", "behind")]),
    part("lifting-body", "small lifting body", "shell", "lathe", 3.86, 0.6, profile=[[0, 1], [0.7, 0.8], [1, 0.2]], year=1982),
    comes_home(crew_part("orbiter", "winged orbiter fuselage", 34.0, 2.745, [[0, 0.95], [0.08, 1], [0.8, 1], [0.92, 0.78], [1, 0.3]], 1981, why=ORBITER)),
    comes_home(crew_part("buran-fuselage", "Buran's fuselage", 34.0, 2.745, [[0, 0.95], [0.08, 1], [0.8, 1], [0.92, 0.78], [1, 0.3]], 1988, why=ORBITER)),
    # Voyager: a ten-sided bus with its arms, and the dish it sits behind (photo-voyager).
    part("voyager-bus", "Voyager's bus and booms", "shell", "lathe", 0.47, 0.9, sides=10, year=1977),
    # Cassini: its tanks and electronics in one tall stack under the dish, Huygens on its side (photo-cassini).
    part("cassini-body", "Cassini's body, booms and Huygens", "shell", "lathe", 4.9, 1.1, year=1997),
    part("cassini-dish", "Cassini's dish", "shell", "lathe", 1.0, 2.0, profile=[[0, 0.45], [0.2, 0.5], [1, 1]], year=1997),
    # Juno's six-sided bus with its three wings and its dish; Dawn between its wings; Webb on its shield (photo-juno, -dawn, -webb).
    part("juno-body", "Juno's bus", "shell", "lathe", 3.5, 1.75, sides=6, year=2011),
    part("juno-wings", "Juno's three wings", "shell", "lathe", 2.9, 10.3, sides=6, year=2011),
    part("juno-dish", "Juno's dish", "shell", "lathe", 0.7, 1.25, profile=[[0, 0.45], [0.2, 0.5], [1, 1]], year=2011),
    part("dawn-body", "Dawn's body", "shell", "lathe", 1.77, 0.82, sides=4, year=2007),
    part("dawn-wings", "Dawn's two wings", "shell", "lathe", 1.77, 9.85, sides=4, year=2007),
    *[part(f"webb-{k}", f"Webb's {k}", "shell", "lathe", 3.0, r, sides=6, year=2021) for k, r in (("mirror", 3.3), ("shield", 11.0), ("bus", 3.3))],
    # Curiosity: the warm box, its mast, arm and generator, and the frame its six wheels hang from (photo-curiosity).
    part("rover-msl-body", "Curiosity's body, mast and arm", "shell", "box", 2.2, 0.6, year=2011),
    part("rover-msl-wheels", "Curiosity's wheels and suspension", "legs", "lathe", 2.2, 1.3, points=[{"id": "base", "place": "behind", "size_m": 0.8, "lines": [], "at": [0, 0, 0], "facing": [-1, 0, 0]}], year=2011),
    part("voyager-dish", "Voyager's dish", "shell", "lathe", 0.75, 1.85, profile=[[0, 0.3], [0.2, 0.45], [1, 1]], year=1977),
    # Hubble: a wide drum of instruments behind a long tube (13.2 m by 4.2 m).
    part("hubble-body", "Hubble's body", "shell", "lathe", 13.2, 2.13, profile=[[0, 1], [0.28, 1], [0.29, 0.73], [1, 0.73]], year=1990),
    part("agena", "Agena target stage", "shell", "lathe", 6.3, 0.76, profile=[[0, 0.6], [0.1, 1], [0.9, 1], [1, 0.75]], year=1966),
]


# ---------------------------------------------------------------------------------------------------------------
# Builds
# ---------------------------------------------------------------------------------------------------------------

class B:
    """A build being written: parts in order, each clipped to one already there."""

    def __init__(self, name):
        self.name = name
        self.parts = []
        self.n = 0

    def add(self, part_id, on=None, place=None, key=None, **kw):
        self.n += 1
        key = key or f"p{self.n}"
        x = {"key": key, "part": part_id}
        if on:
            x["on"] = on
            x["place"] = place
        for k, v in kw.items():
            if v is not None:
                x[k] = round(v, 4) if isinstance(v, float) else v
        self.parts.append(x)
        return key

    def panels(self, on, n, chord, span, along=0.5, start=90, sym=None, part_id="sf-panel", flat=False):
        """n panels round a body's hull at even clocks from `start`, each reaching `span` out (sized by its radius);
        `flat` lays them across the axis (sf-panel-flat) instead of along it."""
        sym = sym or f"pan-{self.n + 1}"
        if flat and part_id == "sf-panel":
            part_id = "sf-panel-flat"
        for i in range(n):
            self.add(part_id, on, "hull", along=along, clock_deg=(start + i * 360 / n) % 360, length_m=max(0.1, chord), radius_m=max(0.005, 0.05 * span), sym=sym if n > 1 else None)

    def recipe(self, **kw):
        r = {"format": "sse.build/1", "name": self.name, "parts": self.parts}
        r.update({k: v for k, v in kw.items() if v is not None})
        return r


def design(id_, name, build, *, year, about, cls="ship", structure_t=None, crew=None, lander=None):
    r = build.recipe(structure_t=round(structure_t, 3) if structure_t else None, crew=crew, cargo_t=getattr(build, "cargo_t", None))
    d = {"format": "sse.design/1", "id": id_, "name": name, "class": cls, "about": about, "made": {"build": r}, "year": year}
    if crew:
        d["fit_out"] = {"crew": crew}
    if lander:
        d["lander"] = lander
    return d


# How Apollo's command module came in and down: 4.9 t as it met the sea, three main parachutes 25.4 m across. Its drag and
# lift are its makers' round figures; the parachutes' drag is what brings that weight down at the 9.5 m/s the crews met. It hung from them
# leaning 27.5 degrees, so that an edge of its shield cut into the sea.
CM_COMES_DOWN = {"name": "Apollo command module", "mass_kg": 4930, "area_m2": 12.0, "cd": 1.3, "nose_radius_m": 4.7, "lift_to_drag": 0.3, "steered": True,
                 "chute": {"area_m2": 1520.0, "cd": 0.57, "max_mach": 0.6, "max_q_pa": 6000.0, "hangs_deg": 27.5}, "heat_limit_w_cm2": 700.0, "g_limit": 20.0, "touchdown_m_s": 10.0}


def wing(total, across):
    """One wing's reach from a span given tip to tip across a body this wide."""
    return max(0.5, (total - across) / 2)


def soyuz(name, panels_span=None, om=True, dish=False):
    """The Soyuz layout every generation shares: service module at the stern, descent module, orbital module at the nose."""
    b = B(name)
    sm = b.add("soyuz-sm", key="sm")
    dm = b.add("soyuz-dm", sm, "front", key="dm")
    if om:
        b.add("soyuz-probe", b.add("soyuz-om", dm, "front", key="om"), "front", key="dock", sink_m=0.62)
    if panels_span:
        b.panels(sm, 2, 1.4, wing(panels_span, 2.72), along=0.55, sym="arrays")
    if dish:
        b.add("sf-dish", dm, "port", point="top", radius_m=0.75, length_m=0.25)
    return b


def progress(name, panels_span=None):
    b = B(name)
    sm = b.add("soyuz-sm", key="sm")
    b.add("soyuz-probe", b.add("progress-cargo", sm, "front", key="cargo"), "front", key="dock", sink_m=0.28)
    if panels_span:
        b.panels(sm, 2, 1.4, wing(panels_span, 2.72), along=0.55, sym="arrays")
    return b


def capsule_and_trunk(name, cap, trunk_len, R, panels=None, cap_len=None, trunk="trunk"):
    b = B(name)
    t = b.add(trunk, key="trunk", length_m=trunk_len, radius_m=R)
    b.add(cap, t, "front", key="capsule", **({"length_m": cap_len} if cap_len else {}))
    if panels:
        n, chord, span = panels
        b.panels(t, n, chord, span, sym="arrays")
    return b


def saturn_v_apollo():
    """The whole stack, laid out as rockets.ts lays a rocket out (stages s1 up, engines in rings under each), Apollo on top."""
    b = B("Saturn V with Apollo")
    below = None
    for i, st in enumerate(["lv-stage-saturn-s-ic", "lv-stage-s-ii-interstage", "lv-stage-saturn-s-ii", "lv-saturn-v-cone", "lv-stage-saturn-s-ivb"]):
        key = b.add(st, below, "front", key=f"s{i + 1}")
        n = 0
        for e in forms.BELLS.get(st, []):
            for k in range(e["count"]):
                n += 1
                b.add(e["engine"], key, "behind", key=f"{key}-e{n}", radius_m=e["radius_m"], length_m=e["length_m"], ring_m=e.get("ring_m"), clock_deg=k * 360 / e["count"] if e.get("ring_m") else None, sym=f"{key}-engines", mass_in=key)
        below = key
    a = b.add("apollo-sla", below, "front", key="adapter")
    sm = b.add("svc-apollo", a, "front", key="sm")
    b.add("sc-engine-sps", sm, "behind", key="engine")
    cm = b.add("cap-apollo", sm, "front", key="cm")
    b.add("apollo-escape-tower", cm, "front", key="tower")
    # What leaves on its own after the second stage lights, in seconds, as Apollo 11 flew it (the climb reads these).
    for key, after, name in (("s2", 26, "interstage ring"), ("tower", 32, "escape tower")):
        next(p for p in b.parts if p["key"] == key)["lets_go"] = {"after_s": after, "name": name}
    # Apollo's own parts carry no mass: Apollo 11's command and service module, lander, adapter and instrument unit.
    b.cargo_t = 47.6
    return b


def family_designs():
    D = []

    def add(id_, name, b, year, about, **kw):
        D.append(design(id_, name, b, year=year, about=about, **kw))

    b = B("Vostok"); s = b.add("svc-vostok", key="svc"); b.add("cap-vostok", s, "front", key="sphere")
    add("vostok", "Vostok", b, 1960, "The first crewed ship: a crew sphere on its instrument module. Every Vostok and its test flights.", structure_t=4.73, crew=1)
    for id_, nm, lock, t, about in [("voskhod", "Voskhod", False, 5.32, "Vostok's sphere with a backup retro pack on its nose, three seats inside."),
                                    ("voskhod-2", "Voskhod 2", True, 5.68, "Voskhod with the inflatable airlock on its side that Leonov left through for the first spacewalk.")]:
        b = B(nm); s = b.add("svc-vostok", key="svc"); c = b.add("cap-vostok", s, "front", key="sphere")
        b.add("sf-cyl", c, "front", key="retro", length_m=0.6, radius_m=0.3)
        if lock:
            b.add("sf-cyl", c, "port", point="left", key="airlock", length_m=2.5, radius_m=0.6)
        add(id_, nm, b, 1964, about, structure_t=t, crew=3 if not lock else 2)
    b = B("Mercury"); b.add("cap-mercury", key="capsule")
    add("mercury", "Mercury", b, 1961, "The one-person capsule, its retro pack strapped to the heat shield.", structure_t=1.35, crew=1)
    b = B("Gemini"); a = b.add("svc-gemini", key="adapter"); b.add("cap-gemini", a, "front", key="capsule")
    add("gemini", "Gemini", b, 1964, "The two-person capsule on its adapter.", structure_t=3.8, crew=2)
    b = B("Agena target"); g = b.add("agena", key="agena"); b.add("sf-frustum", g, "front", length_m=0.8, radius_m=0.7)
    add("agena-target", "Agena target", b, 1966, "The stage Gemini crews docked to, its docking cone on its nose.", structure_t=3.2)
    for id_, nm, hg, yr in [("apollo-csm", "Apollo command and service module", True, 1968), ("apollo-csm-block-1", "Apollo (block I and boilerplates)", False, 1964)]:
        b = B(nm); sm = b.add("svc-apollo", key="sm"); cm = b.add("cap-apollo", sm, "front", key="cm")
        if hg:
            b.add("apollo-probe", cm, "front", key="dock", sink_m=0.64)
            b.add("apollo-high-gain", sm, "behind", key="high-gain", ring_m=1.75, clock_deg=128)
        add(id_, nm, b, yr, "The cone of the command module on its service module." + (" The high-gain antenna stands off the service module." if hg else ""), structure_t=11.9, crew=3)
    b = B("Apollo command module"); b.add("cap-apollo", key="cm")
    add("apollo-cm", "Apollo command module", b, 1966, "The command module alone, as it was catalogued on the way to and from the Moon. It comes down on the sea under three parachutes.", structure_t=5.8, crew=3, lander=CM_COMES_DOWN)
    b = B("Lunar module"); d = b.add("lm-descent", key="descent")
    b.add("lm-gear", d, "port", point="gear", key="gear")
    # Standing as it landed, along its thrust axis: legs down (-x) from the corners, the ascent stage on the front face.
    a = b.add("lm-ascent", d, "front", key="ascent"); b.add("lm-aerials", a, "port", point="roof", key="aerials")
    b.add("lm-drogue", a, "front", key="dock", sink_m=0.65)
    add("apollo-lm", "Apollo lunar module", b, 1968, "The descent stage on its four legs and the crew's ascent stage on top.", structure_t=4.3, crew=2)
    b = B("Lunar module ascent stage"); a = b.add("lm-ascent", key="ascent"); b.add("lm-aerials", a, "port", point="roof", key="aerials"); b.add("lm-drogue", a, "front", key="dock", sink_m=0.65); add("apollo-lm-ascent", "Apollo lunar module ascent stage", b, 1968, "The ascent stage alone, as it was left in orbit.", structure_t=2.2, crew=2)
    b = B("Lunar module descent stage"); d = b.add("lm-descent", key="descent")
    b.add("lm-gear", d, "port", point="gear", key="gear")
    add("apollo-lm-descent", "Apollo lunar module descent stage", b, 1968, "The descent stage alone.", structure_t=2.0)
    add("saturn-v-apollo", "Saturn V with Apollo", saturn_v_apollo(), 1967, "The Moon rocket as it stood on its pad: three stages, each on its interstage, the lunar module's adapter, Apollo and its escape tower, 110 m tall.", crew=3)
    # Soyuz generations: one design each (Alex: "every soyuz of a generation uses one model").
    for id_, nm, span, om, yr, about in [
        ("soyuz-7k-ok", "Soyuz (7K-OK)", 9.8, True, 1966, "The first Soyuz, its two arrays on the service module; also the first station ferries (7K-OKS) and Apollo-Soyuz's (7K-TM)."),
        ("soyuz-7k-t", "Soyuz ferry (7K-T)", None, True, 1973, "The station ferry with batteries in place of arrays, after Soyuz 11."),
        ("soyuz-t", "Soyuz T", 10.6, True, 1978, "Soyuz T: arrays back, a new computer and three seats."),
        ("soyuz-tm", "Soyuz TM", 10.6, True, 1986, "Soyuz TM, the Mir-era ship."),
        ("soyuz-tma", "Soyuz TMA", 10.7, True, 2002, "Soyuz TMA and TMA-M, made roomier for taller crews."),
        ("soyuz-ms", "Soyuz MS", 10.7, True, 2016, "Soyuz MS, the current ship.")]:
        add(id_, nm, soyuz(nm, span, om), yr, about, structure_t=7.1, crew=3)
    add("zond", "Zond (Soyuz 7K-L1)", soyuz("Zond (Soyuz 7K-L1)", 9.0, om=False, dish=True), 1967, "The Soyuz built to loop round the Moon: no orbital module, a dish on its descent module.", structure_t=5.4)
    add("progress", "Progress (7K-TG)", progress("Progress (7K-TG)"), 1978, "The first cargo ship: Soyuz's service module under cargo and fuel modules.", structure_t=7.0)
    add("progress-m", "Progress M", progress("Progress M", 10.6), 1989, "Progress M, M1, M-M and MS: arrays on the service module.", structure_t=7.2)
    b = progress("Progress M-SO"); b.parts = [x for x in b.parts if x["key"] not in ("cargo", "dock")]; b.add("cyl-module", "sm", "front", key="module", length_m=4.1, radius_m=1.275)
    add("progress-m-so", "Progress M-SO (module carrier)", b, 2001, "A Progress service module carrying a small station module (Pirs, Prichal) up to the station.", structure_t=7.0)
    b = B("Shenzhou"); sm = b.add("sm-shenzhou", key="sm"); dm = b.add("cap-shenzhou", sm, "front", key="dm"); om_ = b.add("om-shenzhou", dm, "front", key="om"); b.add("docking-ring", om_, "front", key="dock", sink_m=0.1)
    b.panels(sm, 2, 2.0, 7.5, sym="arrays")
    add("shenzhou", "Shenzhou", b, 1999, "Service module, re-entry module and orbital module, the service module's two array wings out to the sides.", structure_t=7.8, crew=3)
    b = B("Shenzhou orbital module"); om_ = b.add("om-shenzhou", key="om"); b.panels(om_, 2, 1.0, 4.6, sym="om-arrays")
    add("shenzhou-om", "Shenzhou orbital module", b, 2001, "The orbital module left flying on its own after a crew came home.", structure_t=1.5)
    add("dragon", "Dragon", capsule_and_trunk("Dragon", "cap-dragon", 2.8, 1.85, (2, 2.0, 6.4)), 2010, "The first Dragon: capsule on a trunk, two array wings.", structure_t=4.2)
    b = capsule_and_trunk("Dragon 2", "cap-dragon2", 3.7, 2.0, trunk="trunk-dragon2")
    add("dragon-2", "Dragon 2", b, 2019, "Crew and cargo Dragon 2: the capsule on its trunk, the arrays on the trunk's skin.", structure_t=9.5, crew=4)
    b = capsule_and_trunk("Starliner", "cap-starliner", 2.5, 2.28)
    b.add("docking-ring", "capsule", "front", key="dock", sink_m=0.1)
    add("starliner", "Starliner", b, 2019, "The capsule on its service module, arrays on the service module's base.", structure_t=10.0, crew=4)
    b = B("Orion"); e = b.add("esm-orion", key="esm"); b.add("docking-ring", b.add("cap-orion", e, "front", key="cm"), "front", key="dock", sink_m=0.1); b.panels(e, 4, 2.0, 7.0, along=0.4, start=45, sym="arrays", flat=True)
    add("orion", "Orion", b, 2014, "Orion's capsule on its European service module, with the four array wings in an X.", structure_t=16.0, crew=4)
    b = B("Cygnus"); s = b.add("cygnus-service", key="svc"); b.add("cygnus-cargo", s, "front", key="pcm"); [b.add("round-array", s, "hull", along=0.5, clock_deg=c, sym="arrays") for c in (90, 270)]
    add("cygnus", "Cygnus", b, 2013, "The pressurised cargo module on its service module and two round arrays.", structure_t=7.5)
    b = B("HTV"); b.add("htv-body", key="htv"); add("htv", "HTV (Kounotori)", b, 2009, "A long drum, its arrays on its skin.", structure_t=10.5)
    b = B("ATV"); s = b.add("atv-body", key="atv"); b.panels(s, 4, 1.8, 8.0, along=0.12, start=45, sym="arrays", flat=True)
    add("atv", "ATV", b, 2008, "Europe's cargo ship: a drum with four array wings in an X at its stern.", structure_t=10.5)
    b = B("Tianzhou"); s = b.add("tianzhou-body", key="tz"); b.panels(s, 2, 2.0, 6.0, along=0.15, sym="arrays")
    add("tianzhou", "Tianzhou", b, 2017, "China's cargo ship, two array wings at its stern.", structure_t=6.5)
    b = B("Qingzhou"); b.add("cyl-module", key="qz", length_m=6.0, radius_m=1.6); add("qingzhou", "Qingzhou", b, 2026, "A small cargo drum.", structure_t=4.0)
    b = B("TKS"); m = b.add("tks-module", key="fgb"); b.add("cap-tks", m, "front", key="va"); b.panels(m, 2, 3.0, 6.5, along=0.3, sym="arrays")
    add("tks", "TKS", b, 1976, "The supply ship with its own return capsule on its nose; its module body became Mir's and the ISS's modules.", structure_t=17.5)
    b = B("TKS return capsule"); b.add("cap-tks", key="va"); add("tks-va", "TKS return capsule (VA)", b, 1976, "The return capsule alone, as flown on its own tests.", structure_t=3.8, crew=3)
    b = B("TKS-derived module"); m = b.add("tks-module", key="module"); b.panels(m, 2, 3.0, 7.0, along=0.25, sym="arrays")
    add("tks-module", "TKS-derived module", b, 1987, "The module body Mir's Kvant-2, Kristall, Spektr and Priroda, the ISS's Zarya and Nauka share.", structure_t=19.0)
    b = B("Kvant"); b.add("kvant", key="kvant"); add("kvant", "Kvant", b, 1987, "Mir's astrophysics module, on the core's stern port.", structure_t=11.0)
    b = B("DOS station"); c = b.add("dos-core", key="core"); b.add("docking-ring", c, "front", key="dock", sink_m=0.1); b.panels(c, 2, 3.0, 6.5, along=0.7, sym="arrays"); b.panels(c, 1, 3.0, 6.5, along=0.7, start=0, sym="top-array")
    add("dos-station", "DOS station (Salyut 1, 4, 6, 7)", b, 1971, "A Salyut: the stepped DOS body with its arrays.", structure_t=18.9, cls="station")
    b = B("Almaz"); c = b.add("almaz-core", key="core"); b.panels(c, 2, 2.5, 8.0, along=0.3, sym="arrays")
    add("almaz", "Almaz (Salyut 2, 3, 5)", b, 1973, "The military station.", structure_t=18.9, cls="station")
    b = B("Tiangong lab"); c = b.add("tg-lab", key="lab"); b.add("docking-ring", c, "front", key="dock", sink_m=0.1); b.panels(c, 2, 3.0, 8.5, along=0.2, sym="arrays")
    add("tiangong-lab", "Tiangong 1 and 2", b, 2011, "China's first labs: a two-step drum with two arrays.", structure_t=8.5, cls="station")
    b = B("Skylab"); w = b.add("skylab-ows", key="ows"); m = b.add("sf-cyl", w, "front", key="mda", length_m=5.3, radius_m=1.5); b.add("docking-ring", m, "front", key="dock", sink_m=0.1)
    atm = b.add("sf-oct", m, "port", point="top", key="atm", length_m=4.4, radius_m=1.7); b.panels(atm, 4, 3.0, 13.0, start=0, sym="atm-arrays", flat=True)
    b.panels(w, 1, 9.0, 9.0, along=0.5, start=90, sym="ows-wing")
    add("skylab", "Skylab", b, 1973, "A Saturn V third stage made into a workshop, the solar telescope's four arrays in an X beside it, one workshop wing (the other was torn away at launch).", structure_t=77.0, cls="station")
    b = B("Genesis"); c = b.add("bigelow", key="hab"); b.panels(c, 4, 1.0, 2.0, start=45, sym="arrays", flat=True)
    add("bigelow", "Genesis (inflatable module)", b, 2006, "Bigelow's inflatable test module.", structure_t=1.36, cls="station")
    b = B("Haven Demo"); c = b.add("sf-cyl", key="body", length_m=1.0, radius_m=0.5); b.panels(c, 2, 0.8, 2.0, sym="arrays")
    add("haven-demo", "Haven Demo", b, 2025, "A small test craft for the Haven station.", structure_t=0.4)
    b = B("Mengzhou test ship"); s = b.add("sf-cyl", key="sm", length_m=4.0, radius_m=2.0); b.add("sf-rounded-cone", s, "front", key="cm", length_m=3.0, radius_m=2.25)
    add("mengzhou-test", "New-generation crew ship (test)", b, 2020, "China's next crew ship, flown uncrewed in test.", structure_t=21.6)
    b = B("Lunar cabin"); f = b.add("lk-frame", key="frame")
    for p_ in ["leg1", "leg2", "leg3", "leg4"]:
        b.add("sf-leg", f, "port", point=p_, length_m=1.8, radius_m=0.06, sym="legs")
    b.add("lk-cabin", f, "front", key="cabin")
    add("lk", "LK lunar cabin", b, 1970, "The Soviet lunar lander, tested in Earth orbit: the cabin on its landing frame, standing on four legs.", structure_t=5.5, crew=1)
    # The legs stay on the Moon as the pad the cabin climbs away from (NSSDCA 1970-103A). It weighed 3.8 t as it left
    # (https://www.russianspaceweb.com/lk.html); the frame is what remains of the whole.
    b = B("LK as it lifts off"); b.add("lk-cabin", key="cabin")
    add("lk-ascent", "LK lunar cabin, lifted off", b, 1970, "The Soviet lunar lander once it has left its legs on the Moon.", structure_t=3.8, crew=1)
    b = B("LK landing frame"); f = b.add("lk-frame", key="frame")
    for p_ in ["leg1", "leg2", "leg3", "leg4"]:
        b.add("sf-leg", f, "port", point=p_, length_m=1.8, radius_m=0.06, sym="legs")
    add("lk-landing-frame", "LK landing frame", b, 1970, "The four-legged frame the Soviet lunar lander stood on and left behind.", structure_t=1.7)
    b = B("Lifting body"); c = b.add("lifting-body", key="body"); b.panels(c, 2, 1.4, 0.8, along=0.2, sym="wings", part_id="sf-plate")
    b.add("sf-plate", c, "hull", along=0.12, clock_deg=0, length_m=0.8, radius_m=0.05 * 0.5)
    add("bor-4", "BOR-4", b, 1982, "A small lifting body flown to test the Buran's tiles.", structure_t=1.45)
    for id_, nm, main, yr, about in [("space-shuttle-orbiter", "Space Shuttle orbiter", True, 1981, "The orbiter: fuselage, delta wings, fin, three main engines and two manoeuvring engines."),
                                     ("buran-orbiter", "Buran", False, 1988, "The Soviet orbiter, flown once uncrewed: no main engines of its own (the Energiya's core carried them).")]:
        b = B(nm); o = b.add("orbiter" if main else "buran-fuselage", key="ov")
        [b.add("lv-orbiter-wing", o, "hull", along=0.3, sym="wings", **at) for at in ORBITER_WINGS]
        b.add("lv-orbiter-fin", o, "hull", along=0.12, clock_deg=0)
        if main:
            for i, cl in enumerate([0, 120, 240]):
                b.add("lv-engine-ssme", o, "behind", ring_m=1.5, clock_deg=cl, radius_m=1.15, length_m=3.2, sym="ssme")
            for cl in (39, 321):
                b.add("lv-engine-aj10-190", o, "behind", ring_m=2.77, clock_deg=cl, radius_m=0.58, length_m=2.7, sym="oms")
        add(id_, nm, b, yr, about, structure_t=78.0, crew=7 if main else None)
    b = B("Voyager"); v = b.add("voyager-bus", key="bus"); b.add("voyager-dish", v, "front", key="dish")
    add("voyager", "Voyager", b, 1977, "The ten-sided bus behind its dish, cameras on one arm, three nuclear generators on another, the magnetometer's boom trailing (drawn at its first 13 m).", structure_t=0.722, cls="probe")
    b = B("Cassini"); v = b.add("cassini-body", key="body"); b.add("cassini-dish", v, "front", key="dish")
    add("cassini", "Cassini", b, 1997, "The tall stack of tanks and electronics behind its 4 m dish, the Huygens probe on its side, three nuclear generators at the foot, and the magnetometer's boom out (drawn at its full 11 m).", structure_t=2.125, cls="probe")
    b = B("Juno"); v = b.add("juno-body", key="body"); b.add("juno-wings", v, "front", key="wings", sink_m=3.5); b.add("juno-dish", v, "front", key="dish")
    add("juno", "Juno", b, 2011, "A six-sided bus spinning twice a minute, its dish on top, with three wings of solar cells about 20 m across: the farthest from the Sun any craft had run on sunlight. One wing ends in the magnetometers' frame.", structure_t=1.593, cls="probe")
    b = B("Dawn"); v = b.add("dawn-body", key="body"); b.add("dawn-wings", v, "front", key="wings", sink_m=1.77)
    add("dawn", "Dawn", b, 2007, "A box between two wings of solar cells, 19.7 m from tip to tip, that feed its three ion engines. It went round Vesta, left, and went round Ceres.", structure_t=0.747, cls="probe")
    b = B("James Webb Space Telescope"); v = b.add("webb-mirror", key="mirror"); [b.add(f"webb-{k}", v, "front", key=k, sink_m=3.0) for k in ("shield", "bus")]
    add("webb", "James Webb Space Telescope", b, 2021, "As it works: eighteen gold mirrors 6.5 m across standing on the cold side of a five-layer sunshield the size of a tennis court, the bus and its solar cells on the warm side.", structure_t=5.861, cls="probe")
    b = B("Curiosity"); v = b.add("rover-msl-body", key="body"); b.add("rover-msl-wheels", v, "front", key="wheels", sink_m=2.2)
    add("curiosity", "Curiosity", b, 2011, "The car-sized rover as it drives: six wheels, the camera mast up, the arm folded in front and the nuclear generator behind.", structure_t=0.899, cls="probe")
    b = B("Hubble Space Telescope"); h = b.add("hubble-body", key="body"); b.panels(h, 2, 2.6, 7.1, along=0.42, sym="arrays")
    add("hubble", "Hubble Space Telescope", b, 1990, "The telescope as it has flown since 2002: its door open, two stiff array wings, two dishes on masts.", structure_t=11.11, cls="probe")
    b = B("OV4"); b.add("sf-cyl", key="body", length_m=17.5, radius_m=1.5)
    add("ov4", "OV4-3 (MOL mock-up)", b, 1966, "The Manned Orbiting Laboratory's mock-up, a Titan II tank flown on the Gemini B test of November 1966 (about 9.7 t).", structure_t=9.68)
    return D


# ---------------------------------------------------------------------------------------------------------------
# Programs and names to designs
# ---------------------------------------------------------------------------------------------------------------

PROGRAM = {
    "Vostok1": "vostok", "Vostok3A": "vostok", "Voskhod": "voskhod", "Mercury MA": "mercury", "Gemini": "gemini",
    "TDA": "agena-target", "Apollo I": "apollo-csm-block-1", "Apollo BPS": "apollo-csm-block-1", "Apollo II": "apollo-csm",
    "LM AS": "apollo-lm-ascent", "LM DS": "apollo-lm-descent", "LTA": "apollo-lm", "Saturn V": "skylab",
    "7K-OK": "soyuz-7k-ok", "7K-TX": "soyuz-7k-ok", "7K-TM": "soyuz-7k-ok", "7K-T": "soyuz-7k-t", "7K-TA": "soyuz-7k-t",
    "7K-S": "soyuz-t", "7K-ST": "soyuz-t", "7K-STM": "soyuz-tm", "7K-STM1": "soyuz-tm", "7K-STMI": "soyuz-tm",
    "7K-STMA": "soyuz-tma", "7K-STMM": "soyuz-tma", "Soyuz MS": "soyuz-ms", "L-1": "zond", "L-1e": "zond",
    "Progress": "progress", "Progress M": "progress-m", "Progress M1": "progress-m", "Progress MM": "progress-m",
    "Progress MS": "progress-m", "Progress M-SO": "progress-m-so",
    "STS": "space-shuttle-orbiter", "OV-099": "space-shuttle-orbiter", "OV-102": "space-shuttle-orbiter", "OV-103": "space-shuttle-orbiter",
    "OV-104": "space-shuttle-orbiter", "OV-105": "space-shuttle-orbiter", "Buran1": "buran-orbiter", "BOR-4": "bor-4", "OV4": "ov4",
    "Shenzhou": "shenzhou", "Shenzhou OM": "shenzhou-om", "Dragon": "dragon", "Dragon 2": "dragon-2", "Dragon 2 Cargo": "dragon-2",
    "Starliner": "starliner", "Artemis": "orion", "Cygnus": "cygnus", "HTV": "htv", "ATV": "atv", "Tianzhou": "tianzhou",
    "Qingzhou": "qingzhou", "TKS": "tks", "TKS VA": "tks-va", "TsM": "tks-module", "TsM-e": "kvant", "DOS": "dos-station",
    "Almaz": "almaz", "Tiangong": "tiangong-lab", "Bigelow": "bigelow", "VAST": "haven-demo", "XZF": "mengzhou-test", "T2K": "lk",
    "ISS Node": "assembly:iss", "ISS Module": "assembly:iss", "ISS-SO": "assembly:iss",
}

# Where one program holds craft drawn differently, a name pattern picks (checked before the program).
NAMED = [
    (r"^Mir$|Mir (base|core)", "assembly:mir"),
    (r"Kvant|Kristall|Spektr|Priroda", "assembly:mir"),
    (r"Zvezda|Zarya|Nauka|Poisk|Prichal|Pirs", "assembly:iss"),
    (r"Tianhe|Wentian|Mengtian", "assembly:tiangong"),
    (r"Apollo \d+$|^Apollo 8$|^Artemis I+$|Orion EFT", None),  # handled by DEPARTED_NAMED below for departed craft
]
# Departed craft that are a family's (the lunar Apollos, the LMs left on or round the Moon, Zond's loops, Artemis).
DEPARTED_NAMED = [
    (r"^Voyager [12]$", "voyager"),
    (r"^Cassini$", "cassini"),
    (r"^Juno$", "juno"),
    (r"^Dawn$", "dawn"),
    (r"^(JWST|James Webb Space Telescope)$", "webb"),
    (r"^Curiosity$", "curiosity"),
    (r"^Apollo (8|10|11|12|13|14|15|16|17)$", "apollo-csm"),
    (r"^Zond-[45678]$", "zond"),
    (r"^Artemis I+$", "orion"),
]


# ---------------------------------------------------------------------------------------------------------------
# Departed craft picked by catalogue number, where the name alone misleads (checked first). GCAT gives a lunar module
# three rows: the whole lander until it lifts off (its launch number), the ascent stage from then on (a number ending
# U01 to U03), and the descent stage, which stays standing on the Moon (`left_by` in the catalogue). Snoopy is the
# ascent stage: its descent stage was let go in lunar orbit and the rest left for the Sun.
# Apollo 8's and 10's rows are the command module alone (a cone).
DEPARTED_JCAT = {
    "D00148": "zond",  # Kosmos-146, a Zond (7K-L1) test
    "D00217": "apollo-cm", "D00253": "apollo-cm",  # Apollo 8, Charlie Brown (Apollo 10's CM)
    "D00222": "apollo-lm",  # LTA-B, a lunar module test article on Apollo 6
    "D00326": "apollo-lm",  # Aquarius, the whole LM (Apollo 13's lifeboat)
    **{j: "apollo-lm" for j in ("D00274", "D00293", "D00348", "D00385", "D00442", "D00464")},
    **{j: "apollo-lm-ascent" for j in ("D00244", "D01052", "D01055", "D01060", "D01063", "D01068", "D01071")},
}
# Crewed rows picked by catalogue number: Voskhod 2 and its uncrewed test carried the airlock.
CREWED_JCAT = {"S01274": "voskhod-2", "S01093": "voskhod-2"}


# ---------------------------------------------------------------------------------------------------------------
# GCAT's shape phrase to a build
# ---------------------------------------------------------------------------------------------------------------

BODY_WORDS = {
    "box": "sf-box", "boxp": "sf-box", "cyl": "sf-cyl", "cylinder": "sf-cyl", "cone": "sf-cone", "sphere": "sf-sphere",
    "ell": "sf-sphere", "irr": "sf-box", "poly": "sf-poly", "polyhedron": "sf-poly", "disc": "sf-cyl", "disk": "sf-cyl",
    "rounded cone": "sf-rounded-cone", "dcone": "sf-dcone", "step cyl": "sf-step-cyl", "flared cyl": "sf-flared-cyl",
    "oct cyl": "sf-oct", "oct": "sf-oct", "cyl oct tapered": "sf-oct", "hex cyl": "sf-hex", "hexadec cyl": "sf-hexadec",
    "cone frustrum": "sf-frustum", "trunc pyr": "sf-pyramid", "dome": "sf-dome", "truss": "open-interstage", "helix": "sf-truss",
    "plate": "sf-plate", "oct disks": "sf-oct",
}
ADD_WORDS = {
    "pan": "panel", "panel": "panel", "panels": "panel", "ant": "antenna", "antenna": "antenna", "antennae": "antenna",
    "dish": "dish", "leg": "leg", "legs": "leg", "wheel": "wheel", "wheels": "wheel", "boom": "boom", "booms": "boom",
    "petal": "petal", "sail": "sail", "inf sphere": "balloon", "chute": "chute", "cable": "cable", "rotor": "rotor",
}
DEFAULT_COUNT = {"panel": 2, "leg": 4, "wheel": 6, "boom": 2, "antenna": 1}


def words_of(shape):
    """GCAT's phrase as (count, word) pairs, its own spelling folded to our words ("Box+2 pan" is "Box + 2 Pan")."""
    out = []
    for tok in re.split(r"\+", shape or ""):
        tok = tok.strip().rstrip("?").strip().lower()
        if not tok:
            continue
        m = re.match(r"^(\d+)\s+(.*)$", tok)
        n, w = (int(m.group(1)), m.group(2).strip()) if m else (None, tok)
        plural = w.endswith("s") and w not in ("legs", "wheels", "panels", "booms") and w[:-1] in ADD_WORDS
        if w in ("panels", "legs", "wheels", "booms") or plural:
            n = n or DEFAULT_COUNT.get(ADD_WORDS.get(w, ADD_WORDS.get(w[:-1], "")), 2)
        out.append((n or 1, w))
    return out


def shape_build(name, shape, L, D, S):
    """A craft from its shape phrase at its sizes: the first body word is the body, later bodies stack on its nose,
    everything else clips round it. Returns the build and what of the phrase it did not know."""
    L = L if L and L > 0 else (D if D and D > 0 else 1.0)
    D = D if D and D > 0 else L
    S = S if S and S > 0 else max(L, D)
    R = D / 2
    b = B(name)
    words = words_of(shape)
    unknown = []
    bodies = [(n, w) for n, w in words if w in BODY_WORDS]
    adds = [(n, w) for n, w in words if w not in BODY_WORDS]
    if not bodies:
        bodies = [(1, "cyl")]
    # The root body takes most of the length when bodies stack; a box's radius is half its width.
    main_n, main_w = bodies[0]
    stack = bodies[1:]
    main_len = L if not stack else L * 0.6
    wheeled = any(ADD_WORDS.get(w) == "wheel" or ADD_WORDS.get(w.rstrip("s")) == "wheel" for _, w in adds)
    if wheeled:
        # A rover: GCAT's width is wheel to wheel, so the body is a low box inside it and the wheels stand out from it.
        R = max(0.1, 0.3 * D)
    plate = BODY_WORDS[main_w] == "sf-plate"
    root = b.add("sf-box" if plate else BODY_WORDS[main_w], key="body", length_m=main_len if not plate else max(0.2, L * 0.3), radius_m=R if not plate else max(0.1, R * 0.25))
    if plate:
        b.panels(root, 2, L, max(0.3, R * 0.8), sym="deck", part_id="sf-plate")
    top = root
    for i, (n, w) in enumerate(stack):
        pid = BODY_WORDS[w]
        share = L * 0.4 / len(stack)
        rr = {"sf-truss": 0.15, "sf-cyl": 0.6, "sf-box": 0.7, "sf-dome": 1.0, "sf-cone": 1.0, "sf-plate": 1.0}.get(pid, 0.8) * R
        if w in ("disk", "disc"):
            rr, share = R * 1.25, max(0.1, share * 0.3)
        if pid == "sf-plate":
            b.panels(top, 2, share, R, along=0.95, sym=f"plate{i}", part_id="sf-plate")
            continue
        top = b.add(pid, top, "front", key=f"body{i + 2}", length_m=max(0.05, share), radius_m=max(0.02, rr))
    out = max(0.0, (S - D) / 2)  # how far appendages reach past the body, each side
    port_cycle = ["top", "left", "right", "bottom"]
    ports_used = []

    def next_port():
        for p_ in port_cycle:
            if p_ not in ports_used:
                ports_used.append(p_)
                return p_
        return None

    for n, w in adds:
        kind = ADD_WORDS.get(w) or ADD_WORDS.get(w.rstrip("s"))
        if kind is None:
            unknown.append(w)
            continue
        if kind == "panel":
            span = out if out > 0.2 * R else max(0.4 * R, 0.3)
            start = 90 if n in (1, 2) else (0 if n == 3 else 45)
            b.panels(root, n, max(0.2, 0.6 * main_len), span, start=start, sym=f"arrays{b.n}", flat=True)
        elif kind == "petal":
            b.panels(root, n, max(0.2, 0.4 * main_len), max(0.3, R * 0.9), along=0.1, start=45 if n == 4 else 90, sym=f"petals{b.n}", part_id="sf-petal")
        elif kind == "sail":
            b.panels(root, 2 * n, max(0.3, main_len), max(out, 2 * R), start=90, sym=f"sail{b.n}", part_id="sf-sail")
        elif kind == "rotor":
            b.panels(top, n, 0.15 * L, max(out, R), along=0.98, start=0, sym=f"rotor{b.n}", part_id="sf-rotor")
        elif kind == "dish":
            for k in range(n):
                if k == 0:
                    b.add("sf-dish", top, "front", radius_m=max(0.1, min(R * 1.2, max(out, R))), length_m=max(0.05, 0.25 * R))
                else:
                    p_ = next_port()
                    if p_:
                        b.add("sf-dish", root, "port", point=p_, radius_m=max(0.1, 0.5 * R), length_m=max(0.05, 0.15 * R))
        elif kind == "antenna":
            # A wire antenna's full span (IMP 6's 92 m) would shrink the craft to a dot: drawn at most three body sizes.
            reach = min(max(0.3, out if out > 0 else 0.8 * D), 3 * max(L, D))
            for k in range(n):
                p_ = next_port()
                if p_:
                    b.add("sf-antenna", root, "port", point=p_, length_m=reach)
                else:
                    b.add("sf-antenna", top, "front", length_m=reach)
        elif kind == "boom":
            for k in range(n):
                p_ = next_port() if k == 0 else ("right" if "left" in ports_used and "right" not in ports_used else next_port())
                if p_:
                    b.add("sf-boom", root, "port", point=p_, length_m=max(0.5, out if out > 0 else L), radius_m=max(0.01, 0.03 * R))
        elif kind == "leg":
            for k, p_ in enumerate(["l1", "l2", "l3", "l4"][: max(1, min(4, n))] if n <= 4 else ["l1", "l2", "l3", "l4"]):
                b.add("sf-leg", root, "port", point=p_, length_m=max(0.2, 0.6 * R), radius_m=max(0.01, 0.04 * R), sym="legs")
        elif kind == "wheel":
            # GCAT counts a rover's wheels by side or by bogie ("Box + 2 Wheel" is Sojourner's six): fewer than four is
            # read as wheels on both sides, four as four, more as six.
            pts = ["w1", "w3", "w4", "w6"] if n == 4 else ["w1", "w2", "w3", "w4", "w5", "w6"]
            for p_ in pts:
                b.add("sf-wheel", root, "port", point=p_, length_m=max(0.05, 0.3 * R), radius_m=max(0.05, min(0.17 * L, 0.6 * D / 2)), sym="wheels")
        elif kind == "balloon":
            c = b.add("sf-cable", top, "front", length_m=max(1.0, 2 * L))
            b.add("sf-balloon", c, "front", length_m=max(1.0, S), radius_m=max(0.5, S / 2))
        elif kind == "chute":
            b.add("sf-chute", top, "front", length_m=max(0.5, D), radius_m=max(0.3, D))
        elif kind == "cable":
            continue  # drawn with the balloon it holds
    return b, unknown


# ---------------------------------------------------------------------------------------------------------------
# Assemblies: Mir and Tiangong, built module by module (the ISS's is build_iss_assembly.py's)
# ---------------------------------------------------------------------------------------------------------------

def P(from_, **kw):
    return {"from": from_, **kw}


def el(key, part_id, placements, why, mark="estimated", src="mir-sources", **kw):
    e = {"key": key, "part": part_id, "placements": placements, "src": src, "mark": mark, "why": why}
    e.update(kw)
    return e


# The DOS core's forward node: a port each way round it, so modules stand out from it as on Mir.
DOS_NODE = [
    pt("node-up", "port", [12.4, 0, 1.15], [0, 0, 1], lines=["air", "people", "power"]),
    pt("node-down", "port", [12.4, 0, -1.15], [0, 0, -1], lines=["air", "people", "power"]),
    pt("node-left", "port", [12.4, 1.15, 0], [0, 1, 0], lines=["air", "people", "power"]),
    pt("node-right", "port", [12.4, -1.15, 0], [0, -1, 0], lines=["air", "people", "power"]),
]


def mir_assembly():
    els = [
        el("core", "dos-core", [P("1986-02-20")], "the core (DOS-7), launched on a Proton", mark="recorded"),
        el("core-wing-l", "sf-panel", [P("1986-02-20", on="core", place="hull", along=0.7, clock_deg=90, length_m=3.6, radius_m=0.5)], "its two arrays, about 10.6 m out each"),
        el("core-wing-r", "sf-panel", [P("1986-02-20", on="core", place="hull", along=0.7, clock_deg=270, length_m=3.6, radius_m=0.5)], "its two arrays"),
        el("core-wing-top", "sf-panel", [P("1987-06-01", on="core", place="hull", along=0.7, clock_deg=0, length_m=3.6, radius_m=0.3)], "the dorsal array added by the crew in 1987"),
        el("kvant", "kvant", [P("1987-04-12", on="core", place="behind", flip=True)], "docked to the core's stern port; never moved", mark="recorded"),
        el("kvant-2", "tks-module", [P("1989-12-06", on="core", place="port", point="node-up", flip=True, length_m=12.2)], "docked at the front port, then moved by its arm to the node's upper port, opposite Kristall"),
        el("kvant-2-wings", "sf-panel", [P("1989-12-06", on="kvant-2", place="hull", along=0.25, clock_deg=90, length_m=3.0, radius_m=0.5)], "its two arrays", sym="k2"),
        el("kvant-2-wings-b", "sf-panel", [P("1989-12-06", on="kvant-2", place="hull", along=0.25, clock_deg=270, length_m=3.0, radius_m=0.5)], "its two arrays", sym="k2"),
        el("kristall", "tks-module", [P("1990-06-10", on="core", place="front", flip=True, length_m=11.9), P("1990-06-11", on="core", place="port", point="node-down", flip=True, length_m=11.9)],
           "arrived at the front port and was moved to the node's lower port the next day (its 1995 moves are not drawn)"),
        el("kristall-wings", "sf-panel", [P("1990-06-10", on="kristall", place="hull", along=0.3, clock_deg=90, length_m=3.0, radius_m=0.75)], "its two folding arrays", sym="kr"),
        el("kristall-wings-b", "sf-panel", [P("1990-06-10", on="kristall", place="hull", along=0.3, clock_deg=270, length_m=3.0, radius_m=0.75)], "its two folding arrays", sym="kr"),
        el("spektr", "tks-module", [P("1995-06-01", on="core", place="port", point="node-left", flip=True, length_m=14.4)], "on a side port of the node"),
    ] + [el(f"spektr-wing-{i}", "sf-panel", [P("1995-06-01", on="spektr", place="hull", along=0.25, clock_deg=c, length_m=2.5, radius_m=0.5)], "its four arrays", sym="sp") for i, c in enumerate([45, 135, 225, 315])] + [
        el("docking-module", "docking-module", [P("1995-11-15", on="kristall", place="behind")], "brought by Atlantis (STS-74) and left on Kristall's far port", mark="recorded"),
        el("priroda", "tks-module", [P("1996-04-26", on="core", place="port", point="node-right", flip=True, length_m=11.5)], "the last module, on the node's remaining side port"),
    ]
    return {"format": "sse.assembly/1", "id": "mir", "name": "Mir", "about": "Mir built piece by piece: the core, then Kvant on its stern and four TKS-derived modules round its forward node (the same module body as the ISS's Zarya and Nauka), each from the day it joined. Ports are each module's last; the moves of 1995 are not drawn. x points forward, z up.",
            "sources": {"mir-sources": "NASA history office, Mir Hardware Heritage (SP-4225 and its diagrams), https://www.nasa.gov/history/SP-4225/diagrams/mir/mir-diagram.htm (unverified until the paper search)"},
            "elements": els}


TG_NODE = [pt("node-left", "port", [1.0, 1.3, 0], [0, 1, 0], lines=["air", "people", "power"]), pt("node-right", "port", [1.0, -1.3, 0], [0, -1, 0], lines=["air", "people", "power"])]


def tiangong_assembly():
    els = [
        el("tianhe", "tianhe", [P("2021-04-29")], "the core module, launched on a Long March 5B", mark="recorded", src="cmsa"),
        el("tianhe-wing-l", "sf-panel", [P("2021-04-29", on="tianhe", place="hull", along=0.6, clock_deg=90, length_m=2.8, radius_m=0.6)], "its two arrays", src="cmsa"),
        el("tianhe-wing-r", "sf-panel", [P("2021-04-29", on="tianhe", place="hull", along=0.6, clock_deg=270, length_m=2.8, radius_m=0.6)], "its two arrays", src="cmsa"),
        el("wentian", "tcm-lab", [P("2022-07-24", on="tianhe", place="front", flip=True), P("2022-09-30", on="tianhe", place="port", point="node-left", flip=True)], "docked at the front port and moved round to a side port", src="cmsa"),
        el("wentian-wings", "sf-panel", [P("2022-07-24", on="wentian", place="hull", along=0.15, clock_deg=0, length_m=4.0, radius_m=1.4)], "its long arrays", src="cmsa", sym="wt"),
        el("wentian-wings-b", "sf-panel", [P("2022-07-24", on="wentian", place="hull", along=0.15, clock_deg=180, length_m=4.0, radius_m=1.4)], "its long arrays", src="cmsa", sym="wt"),
        el("mengtian", "tcm-lab", [P("2022-10-31", on="tianhe", place="front", flip=True), P("2022-11-03", on="tianhe", place="port", point="node-right", flip=True)], "docked at the front port and moved round to the other side port", src="cmsa"),
        el("mengtian-wings", "sf-panel", [P("2022-10-31", on="mengtian", place="hull", along=0.15, clock_deg=0, length_m=4.0, radius_m=1.4)], "its long arrays", src="cmsa", sym="mt"),
        el("mengtian-wings-b", "sf-panel", [P("2022-10-31", on="mengtian", place="hull", along=0.15, clock_deg=180, length_m=4.0, radius_m=1.4)], "its long arrays", src="cmsa", sym="mt"),
    ]
    return {"format": "sse.assembly/1", "id": "tiangong", "name": "Tiangong", "about": "China's station built piece by piece: Tianhe, then the Wentian and Mengtian labs, each docked at the front and moved to a side port. Sizes and ports estimated from photographs. x points forward, z up.",
            "sources": {"cmsa": "China Manned Space Agency mission pages, https://www.cmse.gov.cn/ (unverified until the paper search)"}, "elements": els}


# ---------------------------------------------------------------------------------------------------------------
# Rockets designed but never flown
# ---------------------------------------------------------------------------------------------------------------

def studies():
    src = "Truax, R. C. (1963), Sea Dragon concept, Aerojet-General study for NASA MSFC, NTRS 19630034440, https://ntrs.nasa.gov/citations/19630034440 (figures via its summary; unverified until the paper search)"

    def stage(id_, name, L, R, dry, wet, thrust, burn, engine, profile=None):
        return {"id": id_, "name": name, "kind": "stage", "alone": True,
                "figures": {"wet_t": {"v": wet, "unit": "t", "src": "sea-dragon", "mark": "cited", "check": "unverified"},
                            "dry_t": {"v": dry, "unit": "t", "src": "sea-dragon", "mark": "estimated", "check": "unverified", "why": "a pressure-fed stage's thick walls: about a tenth of its fuelled mass"},
                            "propellant_t": {"v": wet - dry, "unit": "t", "src": "sea-dragon", "mark": "derived", "why": "wet less dry"},
                            "thrust_n": {"v": thrust, "unit": "N", "src": "sea-dragon", "mark": "cited", "check": "unverified"},
                            "burn_s": {"v": burn, "unit": "s", "src": "sea-dragon", "mark": "cited", "check": "unverified"},
                            "engine_count": {"v": 1, "unit": "", "src": "sea-dragon", "mark": "cited"}},
                "points": [pt("front", "front", [L, 0, 0], [1, 0, 0], size=2 * R, lines=["propellant", "power"]), pt("behind", "behind", [0, 0, 0], [-1, 0, 0], size=2 * R, lines=["propellant", "power"])],
                "shape": {"hint": "lathe", "length_m": L, "radius_m": R, **({"profile": profile} if profile else {}), "shape_src": "estimated: the 150 m, 23 m vehicle shared between its two stages"},
                "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "a study's figures"},
                "engine": engine, "year": 1962, "year_src": "the study's year: never built or flown", "credit": "sea-dragon", "check": "unverified"}

    def engine(id_, name, thrust, L, R, isp_s, why):
        return {"id": id_, "name": name, "kind": "engine", "alone": False,
                "figures": {"thrust_n": {"v": thrust, "unit": "N", "src": "sea-dragon", "mark": "cited", "check": "unverified"},
                            "exhaust_km_s": {"v": round(isp_s * G0 / 1000, 4), "unit": "km s-1", "src": "sea-dragon", "mark": "estimated", "check": "unverified", "why": why}},
                "points": [pt("mount", "front", [L, 0, 0], [1, 0, 0], size=R, lines=["propellant", "power"])],
                "shape": {"hint": "lathe", "length_m": L, "radius_m": R, "profile": [[0, 1], [0.7, 0.45], [1, 0.35]], "shape_src": "estimated: one very large pressure-fed bell"},
                "scale": {"law": "volume", "stretch": True, "widen": True, "src": "a drawing size only"}, "year": 1962, "year_src": "the study's year", "credit": "sea-dragon", "check": "unverified"}

    parts = [
        stage("sd-stage-1", "Sea Dragon first stage", 80.0, 11.5, 1300.0, 11600.0, 355.8e6, 81, "sd-engine-1"),
        stage("sd-stage-2", "Sea Dragon second stage", 55.0, 11.5, 530.0, 5900.0, 62.8e6, 260, "sd-engine-2", profile=[[0, 1], [0.8, 1], [1, 0.55]]),
        engine("sd-engine-1", "Sea Dragon first-stage engine (RP-1 and oxygen, pressure-fed)", 355.8e6, 12.0, 9.0, 265, "265 s of specific impulse, which burns its propellant in about the study's 81 s"),
        engine("sd-engine-2", "Sea Dragon second-stage engine (hydrogen and oxygen, pressure-fed)", 62.8e6, 10.0, 8.0, 409, "409 s of specific impulse in space, as summaries of the study give for hydrogen at a tank's own pressure"),
    ]
    rockets = [{"id": "sea-dragon", "name": "Sea Dragon", "family": "Sea Dragon", "year": 1962, "launches": 0, "flown": False,
                "about": "Robert Truax's 1962 design at Aerojet: 150 m tall and 23 m across, floated out and launched from the sea, to put about 550 t in orbit. Never built or flown.",
                "payload_t": 550,
                "stack": [{"no": 1, "stage": "sd-stage-1", "count": 1}, {"no": 2, "stage": "sd-stage-2", "count": 1}]}]
    return {"about": "Rockets designed but never flown, built from the same kind of parts as the flown ones. Authored by scripts/spaceflight/build_craft.py.",
            "sources": {"sea-dragon": src}, "parts": forms.dress(parts) + balloons.parts(pt) + mars_landers.parts(pt) + titan_lander.parts(pt), "rockets": rockets}


# ---------------------------------------------------------------------------------------------------------------
# Spacecraft engines (Alex 15 Dec 2026: "no engines on ascent and descnt modules - how do they move"). GCAT's engine
# table covers launchers only, so a craft's own main engine is a part here, with thrust and specific impulse only
# where a source states them; an engine no source here figures is drawn as `sf-engine`, with no figures.
# ---------------------------------------------------------------------------------------------------------------

G0 = {c["id"]: c["value"]["v"] for c in json.load(open(os.path.join(ROOT, "packs/base-reference/pack.json"), encoding="utf-8"))["provides"]["reference"]["constants"]}["g0"]
LBF = 4.4482216152605
KGF = G0

ENGINE_SOURCES = {
    "sp-4029": "NASA SP-4029, Apollo by the Numbers, Launch Vehicle/Spacecraft Key Facts: service propulsion engine rated thrust 20,500 lbf, https://www.nasa.gov/wp-content/uploads/static/history/SP-4029/Apollo_18-12_Launch_Vehicle-Spacecraft_Key_Facts.htm",
    "enginehistory-sps": "Aircraft Engine Historical Society, The SM Service Propulsion System: specific impulse 314 s, https://enginehistory.org/Rockets/RPE09.30/RPE09.31.shtml",
    "alsj-lm-propulsion": "Apollo Lunar Surface Journal, LM news reference, Main Propulsion: descent engine 9,900 lb at full throttle, ascent engine 3,500 lb in vacuum, https://www.nasa.gov/wp-content/uploads/static/history/alsj/LM09_Main_Propulsion_ppMP1-22.pdf",
    "wiki-ktdu-35": "Wikipedia, KTDU-35: main engine S5.60, 4.09 kN vacuum, 278 s; Soyuz 7K-OK to 7K-T and Progress 7K-TG, https://en.wikipedia.org/wiki/KTDU-35",
    "wiki-ktdu-80": "Wikipedia, KTDU-80: main engine S5.80, 2.95 kN, 302 s; Soyuz TM onward and Progress, https://en.wikipedia.org/wiki/KTDU-80",
    "wiki-s5-4": "Wikipedia, S5.4 (TDU-1): 15.83 kN vacuum, 266 s; Vostok and Voskhod braking engine, https://en.wikipedia.org/wiki/S5.4",
    "wiki-draco": "Wikipedia, SpaceX Draco: Draco 400 N vacuum, 300 s; SuperDraco 73,000 N, eight on Crew Dragon, https://en.wikipedia.org/wiki/SpaceX_Draco",
    "rsw-blok-e": "RussianSpaceWeb, LK Blok E: RD-858 main thrust 2,050 kgf, specific impulse 315 s, https://www.russianspaceweb.com/lk-block-e.html",
    "l3harris-r4d": "L3Harris (Aerojet Rocketdyne) bipropellant rocket engines data sheet: R-4D-11 378 to 511 N, 311 s at 164:1, https://www.l3harris.com/sites/default/files/2024-02/L24789-AJRD-LHX-Bipropellant-Rocket-Engines-SpecSheet-APPROVED-022224.pdf",
}


def sc_engine(id_, name, L, R, year, thrust=None, isp=None, src=None, thrust_mark="cited", thrust_why=None, cooled=True):
    """`cooled`: whether its own fuel or a lining keeps its bell cool. The app takes that for any engine that burns its fuel, but
    these name no fuel mix, so it is said here; False where a source says the bell sheds its heat by glowing."""
    figs = {}
    if thrust is not None:
        figs["thrust_n"] = {"v": round(thrust, 1), "unit": "N", "src": src[0], "mark": thrust_mark, "check": "unverified", **({"why": thrust_why} if thrust_why else {})}
    if isp is not None:
        figs["isp_s"] = {"v": isp, "unit": "s", "src": src[-1], "mark": "cited", "check": "unverified"}
        figs["exhaust_km_s"] = {"v": round(isp * G0 / 1000, 4), "unit": "km s-1", "src": src[-1], "mark": "derived", "why": "the specific impulse times the master data sheet's standard gravity"}
    return {"id": id_, "name": name, "kind": "engine", "alone": False, "cooled": cooled, "figures": figs,
            "points": [pt("mount", "front", [L, 0, 0], [1, 0, 0], size=R, lines=["propellant", "power"])],
            "shape": {"hint": "lathe", "length_m": L, "radius_m": R, "profile": [[0, 1], [0.7, 0.45], [1, 0.35]], "shape_src": EST},
            "scale": {"law": "volume", "stretch": True, "widen": True, "src": "a drawing size only: no figure follows it"},
            "year": year, "year_src": "first flight", "credit": "authored", "check": "unverified"}


SC_ENGINES = [
    sc_engine("sc-engine-sps", "Apollo service propulsion engine (AJ10-137)", 2.8, 1.25, 1966, 20500 * LBF, 314, ["sp-4029", "enginehistory-sps"], cooled=False),  # its nozzle extension was cooled by radiation: airandspace.si.edu, A19780061002
    sc_engine("sc-engine-lm-descent", "lunar module descent engine", 1.5, 0.75, 1968, 9900 * LBF, None, ["alsj-lm-propulsion"], cooled=False),  # a very thin bare columbium extension: enginehistory.org, RPE09.42
    sc_engine("sc-engine-lm-ascent", "lunar module ascent engine", 0.8, 0.4, 1968, 3500 * LBF, None, ["alsj-lm-propulsion"]),  # lined to its mouth: NASA NTRS 19700026405 or 19700026467
    sc_engine("sc-engine-ktdu-35", "Soyuz main engine (KTDU-35, S5.60)", 0.6, 0.25, 1966, 4090, 278, ["wiki-ktdu-35"]),
    sc_engine("sc-engine-s5-80", "Soyuz and Progress main engine (KTDU-80, S5.80)", 0.6, 0.25, 1986, 2950, 302, ["wiki-ktdu-80"]),
    sc_engine("sc-engine-tdu-1", "Vostok braking engine (TDU-1, S5.4)", 0.7, 0.25, 1960, 15830, 266, ["wiki-s5-4"]),
    sc_engine("sc-engine-draco", "Draco thruster", 0.3, 0.08, 2010, 400, 300, ["wiki-draco"]),
    sc_engine("sc-engine-superdraco", "SuperDraco engine pair", 0.6, 0.2, 2015, 2 * 73000, None, ["wiki-draco"], thrust_mark="derived", thrust_why="two SuperDracos of 73,000 N each in a pod"),
    sc_engine("sc-engine-rd-858", "LK lander main engine (RD-858, Blok E)", 0.8, 0.3, 1970, 2050 * KGF, 315, ["rsw-blok-e"]),
    sc_engine("sc-engine-r-4d-11", "R-4D-11 thruster", 0.6, 0.15, 2008, 445, 311, ["l3harris-r4d"], thrust_mark="estimated", thrust_why="the middle of the maker's 378 to 511 N", cooled=False),  # radiation-cooled: apolloartifacts.com on the R-4D
    sc_engine("sf-engine", "spacecraft main engine (figures not yet cited)", 0.6, 0.25, 1957),
]

# design id -> engines: (part, where, count, ring_m, length_m, radius_m); where is "stern" (behind the root part) or
# ("hull", key) round that part. None: the craft had no main engine of its own, said in its about line.
ENGINE_FIT = {
    "vostok": [("sc-engine-tdu-1", "stern", 1, 0, None, None)], "voskhod": [("sc-engine-tdu-1", "stern", 1, 0, None, None)], "voskhod-2": [("sc-engine-tdu-1", "stern", 1, 0, None, None)],
    "voyager": None, "hubble": None, "juno": [("sf-engine", "stern", 1, 0, 0.45, 0.2)], "dawn": None, "webb": None, "curiosity": None, "cassini": [("sf-engine", "stern", 2, 0.4, 0.5, 0.16)],
    "mercury": None, "gemini": [("sf-engine", "stern", 1, 0, 0.4, 0.15)],
    "agena-target": [("lv-engine-bell-8096", "stern", 1, 0, 1.5, 0.5)],
    "apollo-csm": [("sc-engine-sps", "stern", 1, 0, None, None)], "apollo-csm-block-1": [("sc-engine-sps", "stern", 1, 0, None, None)],
    "apollo-lm": [("sc-engine-lm-descent", "stern", 1, 0, None, None)],
    "apollo-lm-ascent": [("sc-engine-lm-ascent", "stern", 1, 0, None, None)], "apollo-lm-descent": [("sc-engine-lm-descent", "stern", 1, 0, None, None)],
    "soyuz-7k-ok": [("sc-engine-ktdu-35", "stern", 1, 0, None, None)], "soyuz-7k-t": [("sc-engine-ktdu-35", "stern", 1, 0, None, None)],
    "soyuz-t": [("sf-engine", "stern", 1, 0, None, None)],
    "soyuz-tm": [("sc-engine-s5-80", "stern", 1, 0, None, None)], "soyuz-tma": [("sc-engine-s5-80", "stern", 1, 0, None, None)], "soyuz-ms": [("sc-engine-s5-80", "stern", 1, 0, None, None)],
    "zond": [("sf-engine", "stern", 1, 0, None, None)],
    "progress": [("sc-engine-ktdu-35", "stern", 1, 0, None, None)], "progress-m": [("sc-engine-s5-80", "stern", 1, 0, None, None)], "progress-m-so": [("sc-engine-s5-80", "stern", 1, 0, None, None)],
    "shenzhou": [("sf-engine", "stern", 4, 0.8, None, None)], "shenzhou-om": None,
    "dragon": [("sc-engine-draco", ("hull", "capsule"), 4, 0, None, None)],
    "dragon-2": [("sc-engine-superdraco", ("hull", "capsule"), 4, 0, None, None)],
    "starliner": [("sf-engine", "stern", 4, 1.2, 0.5, 0.2)], "orion": [("lv-engine-aj10-190", "stern", 1, 0, 1.9, 0.55)],
    "cygnus": [("sf-engine", "stern", 1, 0, 0.5, 0.2)], "htv": [("sf-engine", "stern", 4, 1.2, 0.5, 0.15)],
    "atv": [("sc-engine-r-4d-11", "stern", 4, 1.2, None, None)], "tianzhou": [("sf-engine", "stern", 4, 1.0, 0.5, 0.15)],
    "qingzhou": [("sf-engine", "stern", 1, 0, None, None)],
    "tks": [("sf-engine", "stern", 2, 1.0, None, None)], "tks-va": None, "tks-module": [("sf-engine", "stern", 2, 1.0, None, None)],
    "kvant": None, "dos-station": [("sf-engine", "stern", 2, 0.6, None, None)], "almaz": [("sf-engine", "stern", 2, 0.6, None, None)],
    "tiangong-lab": [("sf-engine", "stern", 2, 0.6, None, None)], "skylab": None, "bigelow": None,
    "haven-demo": [("sf-engine", "stern", 1, 0, 0.2, 0.08)], "mengzhou-test": [("sf-engine", "stern", 1, 0, None, None)],
    "saturn-v-apollo": [], "lk": [("sc-engine-rd-858", "stern", 1, 0, None, None)], "lk-ascent": [("sc-engine-rd-858", "stern", 1, 0, None, None)], "lk-landing-frame": None, "bor-4": None, "apollo-cm": None,
    "space-shuttle-orbiter": [], "buran-orbiter": [("sf-engine", "stern", 2, 1.0, 0.8, 0.3)], "ov4": None,
}
NO_ENGINE = {
    "dawn": " It has no main engine: the ion engines push very gently, for years on end.", "webb": " It has no main engine: small thrusters keep it on station.",
    "voyager": " It has no main engine: small thrusters turn it and trim its course.",
    "curiosity": " It has no main engine: a sky crane set it down, and motors in its wheels drive it.",
    "hubble": " It has no main engine: the Shuttle put it up and lifted it again.",
    "mercury": " It had no main engine: its only rockets were the three solid retro-rockets in the retro pack.",
    "shenzhou-om": " The orbital module flew on alone with no main engine.",
    "tks-va": " The return capsule had no main engine, only small solid rockets for its landing.",
    "kvant": " Kvant had no main engine: a tug brought it to Mir and was cast off.",
    "skylab": " Skylab had no main engine; it was steered by gyroscopes and cold-gas thrusters.",
    "bigelow": " Genesis had no main engine.",
    "lk-landing-frame": " It had no main engine: the cabin took it along.",
    "bor-4": " A test glider with no main engine.",
    "ov4": " It had no main engine.",
    "apollo-cm": " The command module had no main engine (the service module's carried it), only small thrusters to steer its re-entry.",
}


def fit_engines(designs):
    """Every family design gets its main engine (ENGINE_FIT), or says it had none."""
    for d in designs:
        fit = ENGINE_FIT[d["id"]]
        parts = d["made"]["build"]["parts"]
        if fit is None:
            d["about"] += NO_ENGINE[d["id"]]
            continue
        root = parts[0]["key"]
        for part_id, where, count, ring, L, R in fit:
            for i in range(count):
                x = {"key": f"engine-{i + 1}" if count > 1 else "engine", "part": part_id}
                if where == "stern":
                    x.update({"on": root, "place": "behind"})
                    if count > 1:
                        x.update({"ring_m": ring, "clock_deg": round(45 + i * 360 / count, 3), "sym": "engines"})
                elif where[0] == "hull":
                    x.update({"on": where[1], "place": "hull", "along": 0.08, "clock_deg": round(45 + i * 360 / count, 3), **({"sym": "engines"} if count > 1 else {})})
                else:
                    x.update({"on": where[1], "place": "port", "point": where[2]})
                if L:
                    x["length_m"] = L
                if R:
                    x["radius_m"] = R
                parts.append(x)


# ---------------------------------------------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------------------------------------------

# Craft people drove or rode that McDowell's list of flights has no legs for: the lunar roving vehicles.
RIDDEN = re.compile(r"^LRV-")


def say_nobody_aboard(designs, index):
    """`crew: 0` on every craft that has flown and that nobody has ever flown in, so its push limit is its joints' and
    not a crew's (VS4). Read from the records: the catalogue says which craft each design draws, crews.json (McDowell's
    list) who was aboard which. A design with no catalogued flight, or one people have been aboard, is left as it is."""
    read = lambda name: json.load(open(os.path.join(HIST_PACK, name), encoding="utf-8"))
    gcat = {log["construct"]: log["gcat"] for log in read("logs/index.json")["logs"]}
    ridden = {index.get(gcat.get(leg["on"])) for leg in read("crews.json")["aboard"]}
    flown = set(index.values())
    for d in designs:
        build, key = d["made"]["build"], f"design:{d['id']}"
        if build.get("crew") is None and key in flown and key not in ridden and not RIDDEN.match(d["name"]):
            build["crew"] = 0


def main():
    cat = json.load(open(os.path.join(HIST_PACK, "catalogue.json"), encoding="utf-8"))
    stations = json.load(open(os.path.join(HIST_PACK, "stations.json"), encoding="utf-8"))
    families = family_designs()
    index = dict(starship.BY_JCAT)
    fit_engines(families)
    families += starship.designs()
    families += balloons.designs() + mars_landers.designs() + titan_lander.designs()
    families += rover.designs(B, design) + rovers_mars.designs(B, design)
    families += barge.designs()
    fam_ids = {d["id"] for d in families}
    unknown_words = {}
    probes = {}  # recipe hash -> design
    for row in cat["departed"]:
        name = row["name"]
        to = DEPARTED_JCAT.get(row["jcat"]) or rover.BY_JCAT.get(row["jcat"]) or rovers_mars.BY_JCAT.get(row["jcat"]) or ("apollo-lm-descent" if row.get("left_by") else None) or next((d for pat, d in DEPARTED_NAMED if re.search(pat, name)), None)
        if to:
            index[row["jcat"]] = f"design:{to}"
            continue
        b, unk = shape_build(name, row.get("shape"), row.get("length_m"), row.get("diameter_m"), row.get("span_m"))
        for w in unk:
            unknown_words[w] = unknown_words.get(w, 0) + 1
        key = hashlib.sha256(json.dumps(b.parts, sort_keys=True).encode()).hexdigest()[:10]
        dry = row.get("dry_mass_kg") or row.get("mass_kg") or 0
        if key not in probes:
            yr = int(row["launched"][:4])
            probes[key] = {"design": design(f"craft-{row['jcat'].lower()}", name, b, year=yr, cls="probe",
                                            about=f"Built from the catalogue's shape, \"{row.get('shape') or 'not given'}\", at its length, width and span.",
                                            structure_t=dry / 1000 if dry else None),
                           "names": [name]}
        else:
            probes[key]["names"].append(name)
        index[row["jcat"]] = f"design:{probes[key]['design']['id']}"
    for d in probes.values():
        if len(d["names"]) > 1:
            others = sorted(set(d["names"][1:]) - {d["names"][0]})
            if others:
                d["design"]["about"] += " The same model serves " + ", ".join(others[:8]) + (f" and {len(others) - 8} more" if len(others) > 8 else "") + "."
    unmapped = {}
    for row in cat["crewed"]:
        jcat, name, prog = row[0], row[2], row[4]
        to = CREWED_JCAT.get(jcat) or next((d for pat, d in NAMED if d and re.search(pat, name)), None) or PROGRAM.get(prog)
        if to is None:
            unmapped[prog] = unmapped.get(prog, 0) + 1
            continue
        index[jcat] = to if to.startswith("assembly:") else f"design:{to}"
    for row in stations["stations"]:
        jcat, name = row[0], row[2]
        if jcat in index:
            continue
        to = next((d for pat, d in NAMED if d and re.search(pat, name)), None)
        if to is None:
            to = {"DOS": "dos-station", "Almaz": "almaz"}.get(row[5]) or ("skylab" if "Skylab" in name else "tiangong-lab" if "Tiangong" in name else None)
        if to:
            index[jcat] = to if to.startswith("assembly:") else f"design:{to}"
    # By a flight log's own name: the rocket itself, which no catalogue lists, and the whole of Apollo 11's Columbia,
    # whose catalogue row is the cone that came home.
    index["falcon-9-flight-20"] = "rocket:falcon-9-ft3"
    index["apollo-11"] = "design:apollo-csm"
    for v in index.values():
        if v.startswith("design:"):
            assert v[7:] in fam_ids or any(p["design"]["id"] == v[7:] for p in probes.values()), v
    designs = families + [p["design"] for p in probes.values()]
    say_nobody_aboard(designs, index)
    # Probe designs that share a recipe were folded together above; the pack's cap is the Yard's (500).
    assert len(designs) <= 500, len(designs)

    os.makedirs(os.path.join(PARTS_PACK, "builds"), exist_ok=True)
    w = lambda path, obj: open(path, "w", encoding="utf-8").write(json.dumps(obj, indent=1, ensure_ascii=False) + "\n")
    dos = next(p for p in FAM_PARTS if p["id"] == "dos-core")
    dos["points"] = [x for x in dos["points"] if x["place"] != "port"] + DOS_NODE
    th = next(p for p in FAM_PARTS if p["id"] == "tianhe")
    th["points"] = [x for x in th["points"] if x["place"] != "port"] + [dict(x, at=[0.93 * 16.6, x["at"][1], x["at"][2]]) for x in TG_NODE]
    asc = next(p for p in FAM_PARTS if p["id"] == "lm-ascent")
    asc["points"].append(pt("roof", "port", [0, 0, 0], [1, 0, 0]))
    w(os.path.join(PARTS_PACK, "builds/craft-parts.json"), {
        "about": "The simple parts every historic craft is built from (bodies by shape, arrays, dishes, antennas, legs, wheels, booms, open trusswork) and the custom shapes the families need. Drawing sizes, marked estimated. Written by scripts/spaceflight/build_craft.py; do not edit by hand.",
        "sources": {**ENGINE_SOURCES, **forms.SOURCES, **starship.SOURCES, **rover.SOURCES, **rovers_mars.SOURCES, **barge.SOURCES},
        "parts": forms.dress(GENERIC + FAM_PARTS + SC_ENGINES) + forms.rounded(starship.parts()) + forms.rounded(rover.parts(part, pt)) + forms.rounded(rovers_mars.parts(part)) + forms.rounded(barge.parts())})
    w(os.path.join(PARTS_PACK, "builds/mir.json"), mir_assembly())
    w(os.path.join(PARTS_PACK, "builds/tiangong.json"), tiangong_assembly())
    w(os.path.join(PARTS_PACK, "builds/studies.json"), studies())
    w(os.path.join(PARTS_PACK, "builds/designs.json"), {"about": "Every historic craft's design, one per family and one per distinct probe. Copied into pack.json `designs` by this script.", "count": len(designs)})
    pack_path = os.path.join(PARTS_PACK, "pack.json")
    pack = json.load(open(pack_path, encoding="utf-8"))
    pack["provides"]["other"]["designs"] = designs
    w(pack_path, pack)
    os.remove(os.path.join(PARTS_PACK, "builds/designs.json"))
    w(os.path.join(HIST_PACK, "craft-designs.json"), {
        "about": "Which Shipyard design (in the Spaceflight history parts pack, sse.spaceflight-parts) or built station each catalogue craft is drawn as, by its GCAT id. Written by scripts/spaceflight/build_craft.py; do not edit by hand.",
        "by_jcat": dict(sorted(index.items()))})
    total = len(cat["departed"]) + len(cat["crewed"])
    print(f"{len(families)} family designs, {len(probes)} probe designs from {len(cat['departed'])} departed craft; {len(index)} catalogue craft drawn of {total} (+ stations)")
    if unmapped:
        print("programs with no design:", unmapped)
    if unknown_words:
        print("shape words not known:", unknown_words)


if __name__ == "__main__":
    main()
