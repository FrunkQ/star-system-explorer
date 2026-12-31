#!/usr/bin/env python3
"""What the famous historic craft look like: a `form` (sse.form/1, packages/renderer/src/part-form.ts) for each part that has
one, in metres in the part's own frame (x from its stern end, y across, z up; clocks in degrees from +z towards +y).

Looks only: a form changes no mass and no figure. Shapes and markings are read off the photographs named in SOURCES, each
NASA's own and in the public domain, and off the published sizes beside them; proportions are to a tenth of a metre or so.

  python3 -I scripts/spaceflight/forms.py   writes the rockets' forms, and the Saturns' own sizes and interstages, into
                                            rockets.json where it stands (build_rockets.py needs GCAT's tables to run, and
                                            calls the same functions); build_craft.py gives the craft theirs
"""
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import forms_flown  # noqa: E402
import starship  # noqa: E402
from form_kit import BLACK, ORBITER_WINGS, RED, WHITE, around, band, bell, flag, form, hull, rods  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
BUILDS = os.path.join(ROOT, "store-packs/spaceflight-parts/builds")

SOURCES = {
    "photo-csm": "NASA photograph AS15-88-11974, Apollo 15's command and service module in lunar orbit, https://images.nasa.gov/details/as15-88-11974 (public domain)",
    "photo-lm-orbit": "NASA photographs AS09-21-3212 (Apollo 9's Spider) and AS11-44-6642 (Apollo 11's ascent stage), https://images.nasa.gov/details/as11-44-6642 (public domain)",
    "photo-lm-moon": "NASA photograph AS11-40-5927, Apollo 11's lunar module at Tranquility Base, https://images.nasa.gov/details/as11-40-5927 (public domain)",
    "photo-saturn-v": "NASA photographs 69-HC-620 (Apollo 11's rollout, 20 May 1969, images.nasa.gov 624109main_1969-05-20-2_full) and 6900558 (its launch from above) (public domain)",
    "sp-4029": "NASA SP-4029, Apollo by the Numbers: stage lengths and widths, https://www.nasa.gov/history/SP-4029.htm",
    **forms_flown.SOURCES,
}

# --- Apollo command and service module ---------------------------------------------------------------------------------
CM_R = 1.955


def command_module():
    # A 33 degree cone on a shallow round heat shield, its edge rounded; the forward ring. The docking probe is a part of its own.
    st = [(-0.36, 0.0), (-0.3, 0.9), (-0.12, 1.55), (0.02, 1.84), (0.14, 1.945), (0.26, CM_R), (0.38, 1.90), (2.62, 0.5, {"hard": True}), (2.7, 0.42), (2.86, 0.42, {"hard": True}), (2.86, 0.3)]
    for i, s in enumerate(st):
        if i < 7:
            s = st[i] = (s[0], s[1], {"hard": False})
    return form(3.2, 1.95, [
        hull(st, material="film-silver", ends=[None, "dark-opening"]),
        # The pitch, yaw and roll jets: pairs of small dark mouths near the base and one pair by the nose.
        hull([(0, 0.055), (0.03, 0.06)], at=[0.62, 0, 1.76], aim=[0.545, 0, 0.838], material="dark-opening", array=[{"n": 2, "step": [0, 0.17, 0]}, around(4)]),
    ], [
        band(0, -0.4, 0.1, material="ablator"),
        band(0, 1.72, 1.74, colour="#55565a"), band(0, 0.40, 0.42, colour="#55565a"),
        # The hatch window, the two that look forward to dock and the two at the sides.
        {"kind": "window", "on": 0, "at": [1.25, 0], "wide_m": 0.25, "high_m": 0.25, "round": True, "frame_m": 0.05, "colour": "#0b0d10"},
        {"kind": "window", "on": 0, "at": [1.66, 30], "wide_m": 0.36, "high_m": 0.22, "frame_m": 0.04, "colour": "#0b0d10", "n": 2, "step_deg": -60},
        {"kind": "window", "on": 0, "at": [1.1, 62], "wide_m": 0.33, "high_m": 0.33, "frame_m": 0.04, "colour": "#0b0d10", "n": 2, "step_deg": -124},
        {"kind": "patches", "on": 0, "at": [1.15, 0], "run_deg": 270, "material": "film-silver", "list": [{"box": [-0.44, -0.5, 0.88, 0.02], "colour": "#4b4c50"}, {"box": [-0.44, 0.36, 0.88, 0.02], "colour": "#4b4c50"}, {"box": [-0.44, -0.5, 0.02, 0.88], "colour": "#4b4c50"}, {"box": [0.42, -0.5, 0.02, 0.88], "colour": "#4b4c50"}]},
    ], "photo-csm; the base 3.91 m across, the cone's half angle 33 degrees")


def apollo_probe():
    # In front of the command module, its front the ring that meets the lunar module's: the probe reaches 0.6 m past it.
    return form(0.3, 0.42, [
        hull([(0, 0.4), (0.3, 0.4)], material="truss-metal", ends=[None, "dark-opening"]),
        rods([[[0.28, 0, 0.27], [0.64, 0, 0.05]], [[0.28, 0, -0.27], [0.64, 0, -0.05]], [[0.28, 0.27, 0], [0.64, 0.05, 0]], [[0.28, -0.27, 0], [0.64, -0.05, 0]], [[0.24, 0, 0], [0.86, 0, 0], 0.045]], 0.018, material="truss-metal", colour="#8f9196"),
        hull([(0.84, 0.075), (0.93, 0.05)], ends=[None, None], material="truss-metal"),
    ], None, "photo-csm")


def lm_drogue():
    # The tunnel in the lunar module's roof, open upwards: its rim, and the cone the probe slides into.
    return form(0.7, 0.44, [
        hull([(0.58, 0.44), (0.7, 0.44, {"hard": True}), (0.7, 0.38)], ends=["open", "open"], material="truss-metal"),
        hull([(0, 0.07), (0.06, 0.09), (0.64, 0.4)], ends=["dark-opening", "open"], material="panel-nickel", colour="#b9b2a0"),
    ], None, "photo-lm-orbit: the hatch and drogue in the roof")


SM_L = 4.6


def service_module():
    R = 1.955
    quad = 3.05
    return form(SM_L, 1.95, [
        hull([(0, 1.5), (0.0, 1.9, {"hard": True}), (0.06, R), (4.12, R, {"hard": True}), (4.14, R - 0.03), (SM_L, R - 0.03)], material="paint-aluminium", ends=["film-silver", None]),
        # A quad of jets on each of four doors: a block and four nozzles, two along the ship and two round it.
        hull([(0, 0.13, {"square": 0.8}), (0.2, 0.1, {"square": 0.8})], at=[quad, 0, R], aim=[0, 0, 1], material="paint-smooth", colour="#8d8f92", array=[around(4)]),
        hull([(0.09, 0.035), (0.16, 0.05), (0.32, 0.085)], curved=True, at=[quad, 0, R + 0.13], ends=[None, "open"], material="drive-metal", colour="#5d5f63", array=[around(4, about=[0, 0, 1], through=[quad, 0, 0]), around(4)]),
        # The umbilical's cover, over the joint from the service module to the command module.
        hull([(3.55, 0.05), (3.75, [0.2, 0.16], {"square": 0.9}), (4.75, [0.2, 0.2], {"square": 0.9}), (4.98, [0.16, 0.08], {"square": 0.9})], at=[0, 0, 1.9], ends=[None, None], material="paint-aluminium", colour="#b9babb", array=[around(1), {"n": 1}], ),
        # Scoops and vents low on the body.
        hull([(0, [0.13, 0.05], {"square": 0.4}), (0.3, [0.05, 0.02])], at=[2.1, 0, R], material="paint-smooth", colour=WHITE, array=[{"n": 1, "step_deg": 0}, around(3, 120)]),
        rods([[[-0.02, 1.6, 0.4], [-0.16, 1.6, 0.4]], [[-0.02, -1.6, 0.4], [-0.16, -1.6, 0.4]], [[-0.02, 0.4, 1.6], [-0.16, 0.4, 1.6]], [[-0.02, 0.4, -1.6], [-0.16, 0.4, -1.6]]], 0.05, material="drive-metal"),
    ], [
        # The radiators, white: eight for the fuel cells round the top, two long ones low down for the cabin.
        band(0, 3.62, 4.08, [-20, 20], n=8, step_deg=45, material="radiator-white"),
        band(0, 0.62, 1.42, [12, 152], n=2, step_deg=180, material="radiator-white"),
        band(0, 2.15, 3.45, [58, 112], material="paint-smooth", colour="#dcdcd8"),
        {"kind": "letters", "on": 0, "at": [3.36, -28], "text": "UNITED", "high_m": 0.17, "run_deg": 270, "colour": RED, "n": 2, "step_deg": 180, "material": "paint-smooth"},
        {"kind": "letters", "on": 0, "at": [3.14, -28], "text": "STATES", "high_m": 0.17, "run_deg": 270, "colour": RED, "n": 2, "step_deg": 180, "material": "paint-smooth"},
        flag(0, 2.86, -28, 0.26, n=2, step_deg=180),
        band(0, 1.98, 2.0, material="paint-aluminium", colour="#6f7174"),
        {"kind": "rib", "on": 0, "from": 0.1, "to": 3.55, "high_m": 0.012, "wide_m": 0.035, "along": True, "n": 6, "step_deg": 60, "clock": [20, 380]},
    ], "photo-csm; 3.91 m across, the drum 4.6 m of its 7.5 m, the rest its engine's bell")


def sps_bell():
    b, d = bell(2.8, 1.25, 0.2, "drive-metal", colour="#77797d", skirt=(1.05, "#43545f"), chamber=0.5)
    return form(2.8, 1.25, [b, hull([(2.3, 0.2), (2.42, 0.3), (2.8, 0.32)], curved=True, material="drive-metal"),
                            {"family": "ring", "at": [1.06, 0, 0], "r": 0.93, "tube": [0.03, 0.03], "material": "drive-metal"}],
                d, "photo-csm: the bell's two metals, the lower one bluer")


def high_gain():
    # Four dishes looking aft on a bent arm: it hangs from the service module's stern, which is at its nose end.
    return form(1.6, 0.8, [
        rods([[[1.75, 0, 0], [0.85, 0, 0]], [[0.85, 0, 0], [0.4, 0, 0]], [[0.4, -0.42, -0.42], [0.4, 0.42, 0.42]], [[0.4, 0.42, -0.42], [0.4, -0.42, 0.42]]], 0.035, material="paint-smooth", colour="#b5b6b5"),
        {"family": "dish", "at": [0.36, 0.43, 0.43], "aim": [-1, 0, 0], "r": 0.4, "depth": 0.14, "material": "paint-smooth", "colour": "#5b5d60", "back": {"material": "paint-smooth", "colour": "#8c8e90"}, "array": [around(4)]},
        hull([(0.24, [0.14, 0.14], {"square": 0.95}), (0.48, [0.14, 0.14], {"square": 0.95})], material="paint-smooth", colour=WHITE),
        rods([[[0.36, 0.43, 0.43], [0.08, 0.43, 0.43]]], 0.02, material="paint-smooth", colour=WHITE, array=[around(4)]),
    ], None, "photo-csm")


# --- Apollo lunar module -----------------------------------------------------------------------------------------------
PANEL_BLACK, PANEL_NICKEL, PANEL_SILVER = {"material": "panel-black"}, {"material": "panel-nickel"}, {"material": "panel-nickel", "colour": "#b9b9b6"}


def lm_ascent():
    # Standing on its engine: x up, its front (the hatch, the windows, the ladder's leg) to +z.
    face = lambda pts: [[round(a, 4), round(b, 4)] for a, b in pts]
    cabin = face([(-0.42, 1), (0.42, 1), (0.92, 0.52), (1, -0.1), (0.8, -0.72), (0.34, -1), (-0.34, -1), (-0.8, -0.72), (-1, -0.1), (-0.92, 0.52)])
    pod = face([(-0.45, 1), (0.45, 1), (1, 0.35), (1, -0.4), (0.5, -1), (-0.5, -1), (-1, -0.4), (-1, 0.35)])
    return form(2.8, 2.0, [
        # The cabin: a drum lying fore and aft, faceted by its panels, its face cut back under the windows.
        hull([(0.44, [1.2, 1.18]), (1.5, [1.2, 1.18]), (1.86, [0.78, 1.02], {"off": [0, -0.04]}), (2.02, [0.42, 0.9], {"off": [0, -0.1]})], outline=cabin, at=[1.42, 0, 0], aim=[0, 0, 1], roll_deg=180, **PANEL_BLACK),
        # The middle, its roof open round the docking tunnel (a part of its own, on the thrust line).
        hull([(0.42, [1.02, 1.0], {"square": 0.9}), (2.62, [1.02, 1.0], {"square": 0.9, "hard": True}), (2.8, [0.72, 0.72], {"square": 0.8, "off": [0, 0.35], "hard": True}), (2.8, [0.42, 0.42], {"off": [0, 0.55]})], at=[0, 0, -0.55], ends=[None, "open"], **PANEL_NICKEL),
        # The fuel tanks out to either side, the oxidiser's nearer in: big faceted boxes.
        hull([(0.75, [0.92, 0.86]), (1.5, [0.92, 0.86]), (2.12, [0.5, 0.48])], outline=pod, at=[0.92, 0, -0.35], aim=[0, 1, 0], **PANEL_BLACK),
        hull([(0.75, [0.84, 0.8]), (1.3, [0.84, 0.8]), (1.86, [0.5, 0.46])], outline=pod, at=[0.98, 0, -0.35], aim=[0, -1, 0], **PANEL_NICKEL),
        # The equipment bay across its back.
        hull([(1.42, [1.12, 1.02]), (2.1, [1.12, 1.02])], outline=face([(-0.6, 1), (0.6, 1), (1, 0.55), (1, -0.85), (0.9, -1), (-0.9, -1), (-1, -0.85), (-1, 0.55)]), at=[1.5, 0, 0], aim=[0, 0, -1], roll_deg=180, material="panel-nickel", colour="#c9c7c0"),
        # A cluster of four jets at each corner, on struts.
        hull([(-0.13, 0.12, {"square": 0.85}), (0.13, 0.12, {"square": 0.85})], at=[1.28, 1.66, 1.66], material="panel-black", colour="#55565a", array=[around(4)]),
        hull([(0.12, 0.03), (0.2, 0.05), (0.36, 0.09)], curved=True, at=[1.28, 1.66, 1.66], ends=[None, "open"], material="drive-metal", colour="#77787c", array=[around(4, about=[0, 1, 1], through=[1.28, 1.66, 1.66]), around(4)]),
        rods([[[1.28, 1.6, 1.6], [1.5, 0.95, 1.1], 0.03], [[1.2, 1.6, 1.6], [0.7, 0.95, 1.1], 0.03], [[1.2, 1.62, 1.62], [0.02, 1.35, 1.35]]], 0.026, material="panel-nickel", colour="#c4c4c0", array=[around(4)]),
    ], [
        # The panels no two alike: black ones that lose heat, bright ones that keep the sun's out.
        band(0, 0.1, 1.5, [-24, 24], **PANEL_NICKEL), band(0, 0.1, 1.5, [100, 145], **PANEL_NICKEL), band(0, 1.5, 2.1, [140, 220], **PANEL_SILVER),
        band(2, 0.7, 1.5, [-30, 60], **PANEL_NICKEL), band(2, 1.5, 2.2, [-30, 30], n=2, step_deg=130, **PANEL_NICKEL),
        band(3, 0.7, 1.9, [30, 120], **PANEL_BLACK),
        {"kind": "window", "on": 0, "at": [1.68, 319], "wide_m": 0.28, "high_m": 0.46, "frame_m": 0.04, "colour": "#080a0d", "n": 2, "step_deg": 82},
        {"kind": "rib", "on": 4, "from": 1.44, "to": 2.08, "high_m": 0.01, "wide_m": 0.05, "n": 2, "material": "film-gold"},
    ], "photo-lm-orbit, photo-lm-moon: 4.3 m across its tanks, 2.8 m tall")


def lm_aerials():
    # In the ascent stage's own frame, standing on its roof and face.
    return form(2.8, 2.0, [
        # The rendezvous radar over the windows, the steerable dish at its shoulder.
        {"family": "dish", "at": [2.78, 0, 1.62], "aim": [0.35, 0, 1], "r": 0.31, "depth": 0.1, "material": "paint-smooth", "colour": WHITE, "back": {"material": "panel-black"}},
        {"family": "dish", "at": [2.75, -1.55, 0.35], "aim": [0.5, -0.8, 0.3], "r": 0.33, "depth": 0.12, "material": "paint-smooth", "colour": "#6a6c70", "back": {"material": "paint-smooth", "colour": WHITE}},
        rods([[[2.5, 0, 1.4], [2.76, 0, 1.6], 0.06], [[2.45, 0, 1.2], [2.6, 0, 1.45], 0.12], [[2.3, -0.9, 0.2], [2.75, -1.55, 0.35], 0.04], [[2.78, 0, 1.62], [2.88, 0, 1.92], 0.012],
              [[2.5, 0.75, -0.6], [2.95, 1.2, -0.9]], [[2.82, 1.1, -1.05], [3.08, 1.3, -0.75], 0.012], [[2.5, -0.75, -1.1], [2.95, -1.1, -1.45]], [[2.82, -1.0, -1.6], [3.08, -1.2, -1.3], 0.012], [[2.4, 0.5, -1.7], [3.75, 0.5, -1.7], 0.012]], 0.025, material="film-gold"),
        # The forward hatch, square, its rim gold; the round tracking light above it.
        hull([(1.9, [0.36, 0.38], {"square": 0.95}), (2.06, [0.36, 0.38], {"square": 0.95})], at=[0.86, 0, 0], aim=[0, 0, 1], material="panel-nickel", colour="#9b9a94"),
        {"family": "ring", "at": [1.66, 0, 2.04], "aim": [0, 0, 1], "r": 0.12, "tube": [0.02, 0.035], "material": "paint-smooth", "colour": WHITE},
        hull([(-0.03, 0.62), (0.5, 0.62)], at=[0, 0, -0.1], material="film-amber"),
    ], None, "photo-lm-orbit, photo-lm-moon")


LM_OCT = [[0.405, 1], [1, 0.405], [1, -0.405], [0.405, -1], [-0.405, -1], [-1, -0.405], [-1, 0.405], [-0.405, 1]]


def lm_descent():
    R = 2.1
    return form(1.7, R, [
        hull([(0.0, 1.98), (0.12, R, {"hard": True}), (1.55, R, {"hard": True}), (1.68, 2.0)], outline=LM_OCT, material="film-amber", ends=["film-gold", "panel-black"]),
        # The bay for the television camera and tools, one for the experiments: open boxes let into two corners.
        hull([(0.28, [0.72, 0.1], {"square": 1}), (1.02, [0.72, 0.1], {"square": 1})], at=[0, 1.49, 1.49], roll_deg=45, material="paint-smooth", colour="#9d9e9d", array=[around(2)]),
        # The porch over the front leg.
        rods([[[1.72, -0.42, 2.0], [1.72, -0.42, 3.0]], [[1.72, 0.42, 2.0], [1.72, 0.42, 3.0]], [[1.72, -0.42, 3.0], [1.72, 0.42, 3.0]], [[1.72, -0.42, 3.0], [2.3, -0.42, 2.7]], [[1.72, 0.42, 3.0], [2.3, 0.42, 2.7]], [[2.3, -0.42, 2.7], [2.3, -0.42, 2.0]], [[2.3, 0.42, 2.7], [2.3, 0.42, 2.0]]], 0.018, material="truss-metal", colour="#a7a8a6"),
        hull([(1.70, [0.42, 0.5], {"square": 1}), (1.73, [0.42, 0.5], {"square": 1})], at=[0, 0, 2.5], material="truss-metal", colour="#7b7c7a"),
    ], [
        # The black panels round its top and over some of its faces; the rest crumpled gold and amber film.
        band(0, 1.12, 1.7, material="film-black"),
        band(0, 0.62, 1.12, [22, 68], n=2, step_deg=90, material="film-black"),
        band(0, 0.05, 1.12, [112, 158], material="film-gold"),
        # The sign and the flag, either side of the ladder: the corner faces beside it are behind the bays.
        {"kind": "patches", "on": 0, "at": [0.5, 345], "run_deg": 270, "material": "paint-smooth", "list": [{"box": [-0.28, -0.16, 0.56, 0.32], "colour": "#d6d4cb"}]},
        {"kind": "letters", "on": 0, "at": [0.57, 345], "text": "UNITED", "high_m": 0.09, "run_deg": 270, "colour": BLACK, "material": "paint-smooth"},
        {"kind": "letters", "on": 0, "at": [0.43, 345], "text": "STATES", "high_m": 0.09, "run_deg": 270, "colour": BLACK, "material": "paint-smooth"},
        flag(0, 0.5, 15, 0.28),
    ], "photo-lm-orbit, photo-lm-moon: 4.2 m across its faces, 1.7 m deep")


def lm_gear():
    # In the descent stage's own frame: four legs out along its faces, the one to +z with the ladder.
    top, foot, mid = [1.48, 0, 2.95], [-1.42, 0, 4.55], [-0.28, 0, 3.92]
    lerp = lambda a, b, t: [round(p + (q - p) * t, 4) for p, q in zip(a, b)]
    knee = lerp(top, foot, 0.56)
    legs = [around(4)]
    return form(1.7, 2.1, [
        # The outriggers, wrapped in black, from the corners of the body to the top of each leg.
        rods([[[1.6, 0.85, 2.02], [top[0] + 0.04, 0.05, top[2]], 0.09], [[1.6, -0.85, 2.02], [top[0] + 0.04, -0.05, top[2]], 0.09]], 0.08, material="film-black", array=legs),
        rods([[[0.2, 0.8, 2.05], [top[0] - 0.1, 0.04, top[2]]], [[0.2, -0.8, 2.05], [top[0] - 0.1, -0.04, top[2]]], [[1.45, 0.8, 2.05], [knee[0] + 0.35, 0.05, knee[2] - 0.2], 0.03], [[1.45, -0.8, 2.05], [knee[0] + 0.35, -0.05, knee[2] - 0.2], 0.03]], 0.05, material="film-amber", array=legs),
        # The leg itself, silver above and gold below, sliding one in the other.
        rods([[top, knee, 0.105]], 0.105, material="film-silver", array=legs),
        rods([[knee, [foot[0] - 0.12, 0, foot[2]], 0.085]], 0.085, material="film-gold", array=legs),
        # The braces from the foot of the body to the knee.
        rods([[[0.1, 0.9, 2.0], [mid[0], 0.06, mid[2] - 0.05], 0.045], [[0.1, -0.9, 2.0], [mid[0], -0.06, mid[2] - 0.05], 0.045], [[0.1, 0.9, 2.0], [-0.12, 0.5, 2.95], 0.075], [[0.1, -0.9, 2.0], [-0.12, -0.5, 2.95], 0.075]], 0.045, material="film-black", colour="#6b6c70", array=legs),
        # The foot pads, 0.94 m across, and a long probe under three of them.
{"family": "dish", "at": [foot[0] - 0.13, 0, foot[2]], "r": 0.47, "depth": 0.15, "material": "film-gold", "array": legs},
        rods([[[foot[0] - 0.1, 0, foot[2]], [foot[0] - 1.7, 0.05, foot[2] + 0.05]]], 0.012, material="film-gold", array=[around(3, 90, ), {"n": 1, "step_deg": 90}]),
        # The ladder: nine rungs down the front leg.
        rods([[lerp([top[0], s * 0.23, top[2] + 0.17], [foot[0], s * 0.23, foot[2] + 0.17], 0.03), lerp([top[0], s * 0.23, top[2] + 0.17], [foot[0], s * 0.23, foot[2] + 0.17], 0.74)] for s in (-1, 1)]
             + [[lerp([top[0], -0.23, top[2] + 0.17], [foot[0], -0.23, foot[2] + 0.17], t), lerp([top[0], 0.23, top[2] + 0.17], [foot[0], 0.23, foot[2] + 0.17], t)] for t in [0.05 + 0.085 * i for i in range(9)]], 0.016, material="truss-metal", colour="#b4b5b2"),
    ], None, "photo-lm-orbit, photo-lm-moon: 9.4 m from pad to pad")


# --- Saturn V ----------------------------------------------------------------------------------------------------------
FINS = 0  # The four outer engines, their fairings, the fins and the black panels share the clocks 0, 90, 180 and 270.


def black_quarters(on, a, b, wide=45):
    return band(on, a, b, [FINS - wide / 2, FINS + wide / 2], n=4, step_deg=90, colour=BLACK)


def s_ic():
    R = 5.03
    return form(42.1, R, [
        hull([(0, R), (42.1, R)], material="paint-tank"),
        # A fairing over each outer engine, and a fin on it.
        hull([(-1.3, 2.05, {"off": [0, 4.75]}), (0.6, 1.95, {"off": [0, 4.75]}), (7.6, 0.25, {"off": [0, 4.95]})], ends=["open", None], material="paint-smooth", colour=WHITE, array=[around(4)]),
        {"family": "panel", "outline": [[-0.9, 6.2], [4.6, 5.6], [1.4, 9.6], [-0.9, 9.6]], "thick_m": 0.22, "material": "paint-smooth", "colour": "#b9bab8", "array": [around(4)]},
        # The tunnels for cables and pipes down its sides.
        hull([(2, [0.3, 0.16], {"square": 0.7}), (41, [0.3, 0.16], {"square": 0.7})], at=[0, 0, R], material="paint-tank", array=[{"n": 1}, {"n": 2, "step_deg": 180}]),
        # The base's heat shield, between the engines.
        hull([(-0.15, 4.95), (0, 4.95)], material="paint-smooth", colour="#8b8a85"),
    ], [
        # Ribbed skins where there is no tank: the thrust frame, the ring between the tanks, the skirt at the top.
        band(0, 0, 5.6, material="skin-ribbed"), band(0, 16.4, 23.6, material="skin-ribbed"), band(0, 38.6, 42.1, material="skin-ribbed"),
        black_quarters(0, 0, 16.2), black_quarters(0, 38.4, 42.1),
        {"kind": "letters", "on": 0, "at": [12.6, 45], "text": "USA", "high_m": 1.85, "run_deg": 270, "stacked": True, "colour": RED, "n": 4, "step_deg": 90, "material": "paint-smooth"},
        flag(0, 31.0, 45, 2.7, n=4, step_deg=90),
        {"kind": "band", "on": 1, "from": -1.4, "to": 7.7, "clock": [-40, 40], "colour": BLACK},
    ], "photo-saturn-v; 10.06 m across, fins to 19.2 m")


def ring_interstage():
    return form(5.5, 5.03, [hull([(0, 5.03), (5.5, 5.03)], material="skin-ribbed", ends=["open", "open"]),
                            hull([(0.4, 0.1), (0.8, 0.24), (3.6, 0.24), (4.6, 0.02)], at=[0, 0, 5.2], material="paint-smooth", colour=WHITE, array=[around(8)])],
                [black_quarters(0, 0, 5.5)], "photo-saturn-v: the black panels run on up from the first stage")


def s_ii():
    R, L = 5.03, 19.3
    return form(L, R, [
        hull([(0, R), (L, R)], material="paint-tank", ends=["drive-metal", None]),
        hull([(1.5, [0.35, 0.18], {"square": 0.7}), (17.6, [0.35, 0.18], {"square": 0.7})], at=[0, 0, R], material="paint-tank", array=[{"n": 1}, {"n": 2, "step_deg": 180}]),
        # The hydrogen feed lines down its sides, under round covers.
        hull([(0.3, 0.05), (0.8, 0.28), (4.2, 0.28), (4.8, 0.08)], at=[0, 0, R], material="paint-smooth", colour=WHITE, array=[around(5)]),
    ], [
        band(0, 0, 1.9, colour=BLACK, material="skin-ribbed"), band(0, L - 3.4, L, material="skin-ribbed", colour="#e4e3dc"),
        {"kind": "letters", "on": 0, "at": [9.6, 45], "text": "UNITED STATES", "high_m": 0.68, "run_deg": 270, "stacked": True, "colour": RED, "n": 4, "step_deg": 90, "material": "paint-smooth"},
    ], "photo-saturn-v")


def cone_interstage():
    return form(5.8, 5.03, [hull([(0, 5.03), (0.25, 5.03, {"hard": True}), (5.5, 3.36, {"hard": True}), (5.8, 3.34)], material="skin-ribbed", ends=["open", "open"]),
                            hull([(1.4, 0.05), (1.7, 0.3), (3.4, 0.3), (3.8, 0.05)], at=[0.1, 0, 4.32], aim=[0.953, 0, -0.303], material="paint-smooth", colour=WHITE, array=[around(4)])],
                [band(0, 0.25, 5.5, [-65, 65], n=2, step_deg=180, colour=BLACK)], "photo-saturn-v")


def s_ivb():
    R, L = 3.3, 12.9
    return form(L, R, [
        hull([(0, R), (L, R)], material="paint-tank", ends=["drive-metal", None]),
        # The two pods of small engines that steer it, at its foot.
        hull([(0.1, 0.1), (0.5, [0.42, 0.34], {"square": 0.5}), (1.7, [0.42, 0.34], {"square": 0.5}), (2.4, 0.08)], at=[0, 3.45, 0], material="paint-smooth", colour=WHITE, mirror="y"),
        hull([(1.0, [0.3, 0.14], {"square": 0.7}), (11.6, [0.3, 0.14], {"square": 0.7})], at=[0, 0, R], material="paint-tank"),
    ], [
        band(0, 0, 1.7, material="skin-ribbed"), band(0, 8.6, 10.2, material="skin-ribbed"),
        band(0, 1.7, 1.85, colour="#3a3b3d"),
        # The forward skirt and the ring of instruments that flew the whole rocket: black.
        band(0, 10.2, L, colour=BLACK),
    ], "photo-saturn-v; the instrument unit is its top 0.9 m")


def sla():
    return form(8.5, 3.3, [
        hull([(0, 3.3), (2.1, 2.965), (8.5, 1.96)], material="paint-tank", ends=[None, None]),
    ], [
        {"kind": "rib", "on": 0, "from": 2.1, "to": 8.4, "high_m": 0.02, "wide_m": 0.12, "along": True, "n": 4, "clock": [45, 405]},
        {"kind": "rib", "on": 0, "from": 2.05, "to": 2.15, "high_m": 0.03, "wide_m": 0.1},
        {"kind": "window", "on": 0, "at": [2.0, 20], "wide_m": 0.6, "high_m": 0.5, "frame_m": 0.04, "colour": "#cfcfca", "material": "paint-smooth"},
    ], "photo-saturn-v: the four panels that folded back to free the lunar module")


def escape_tower():
    # In front of the command module: the cover over it, the lattice, and the solid rocket with its canted nozzles.
    a, b = 0.62, 0.34
    legs = [[[-0.35, y * a, z * a], [2.75, y * b, z * b]] for y, z in ((1, 1), (1, -1), (-1, -1), (-1, 1))]
    cross = []
    for i in range(3):
        t0, t1 = i / 3, (i + 1) / 3
        r0, r1 = a + (b - a) * t0, a + (b - a) * t1
        x0, x1 = -0.35 + 3.1 * t0, -0.35 + 3.1 * t1
        for k in range(4):
            p, q = [((1, 1), (1, -1), (-1, -1), (-1, 1))[(k + j) % 4] for j in (0, 1)]
            cross.append([[x0, p[0] * r0, p[1] * r0], [x1, q[0] * r1, q[1] * r1], 0.03])
    return form(10.1, 0.66, [
        hull([(-3.16, 2.0), (-2.86, 1.98), (-0.55, 0.62), (-0.3, 0.5)], material="paint-smooth", colour="#d8d6cd", ends=["open", None]),
        rods(legs + cross, 0.045, material="paint-smooth", colour="#c9c8c2"),
        hull([(2.7, 0.66), (3.1, 0.6), (3.7, 0.34, {"hard": True}), (8.6, 0.33, {"hard": True}), (8.75, 0.36), (9.3, 0.33), (10.1, 0.03)], material="paint-smooth", colour=WHITE),
        hull([(0, 0.24), (0.5, 0.1)], at=[2.75, 0, 0.72], aim=[0.88, 0, -0.47], ends=["open", None], material="drive-metal", array=[around(4)]),
    ], [
        {"kind": "window", "on": 0, "at": [-1.9, 0], "wide_m": 0.25, "high_m": 0.25, "round": True, "frame_m": 0.03, "colour": "#0b0d10"},
        band(2, 7.7, 7.8, colour="#7a7a76"), band(2, 5.2, 5.3, colour="#7a7a76"),
    ], "photo-saturn-v; the pyramid tower and motor of the launch escape system")


def f_1():
    b, d = bell(5.6, 1.86, 0.44, "drive-metal", colour="#57524b", skirt=(2.75, "#3d3a36"), chamber=1.6)
    return form(5.6, 1.86, [
        b, {"family": "ring", "at": [2.8, 0, 0], "r": 1.42, "tube": [0.2, 0.2], "material": "engine-batting"},
        hull([(3.95, 0.46), (4.3, 0.62), (5.1, 0.62), (5.6, 0.4)], curved=True, material="engine-batting"),
        hull([(3.5, 0.36), (5.5, 0.36)], at=[0, 0.95, 0.3], material="engine-batting"),
        rods([[[2.9, 1.3, 0.4], [3.9, 1.0, 0.3], 0.18], [[5.0, 0.5, 0.2], [5.0, 0.95, 0.3], 0.12]], 0.1, material="engine-batting"),
    ], d + [{"kind": "rib", "on": 0, "from": 0.3, "to": 2.6, "high_m": 0.03, "wide_m": 0.06, "n": 7}], "photo-saturn-v and the F-1's own figures: 5.6 m long, 3.7 m across its mouth")


def j_2():
    b, d = bell(3.4, 1.02, 0.2, "drive-metal", colour="#6a665f", chamber=1.2)
    return form(3.4, 1.02, [b, hull([(2.2, 0.2), (2.45, 0.3), (3.0, 0.3), (3.4, 0.16)], curved=True, material="drive-metal"),
                            {"family": "ring", "at": [1.35, 0, 0], "r": 0.62, "tube": [0.07, 0.07], "material": "drive-metal"},
                            hull([(2.0, 0.17), (2.9, 0.17)], at=[0, 0.5, 0], material="drive-metal", colour="#8b8c8e", mirror="y")], d, "3.4 m long, 2 m across its mouth")


FORMS = {
    "cap-apollo": command_module, "apollo-probe": apollo_probe, "lm-drogue": lm_drogue, "svc-apollo": service_module, "sc-engine-sps": sps_bell, "apollo-high-gain": high_gain,
    "lm-ascent": lm_ascent, "lm-aerials": lm_aerials, "lm-descent": lm_descent, "lm-gear": lm_gear,
    "lv-stage-saturn-s-ic": s_ic, "lv-stage-s-ii-interstage": ring_interstage, "lv-stage-saturn-s-ii": s_ii, "lv-saturn-v-cone": cone_interstage, "lv-stage-saturn-s-ivb": s_ivb,
    "apollo-sla": sla, "apollo-escape-tower": escape_tower, "lv-engine-f-1": f_1, "lv-engine-j-2": j_2,
    **forms_flown.FORMS, **starship.STAGE_FORMS,
}


def rounded(v):
    if isinstance(v, float):
        v = round(v, 4)
        return int(v) if v == int(v) else v
    if isinstance(v, list):
        return [rounded(x) for x in v]
    if isinstance(v, dict):
        return {k: rounded(x) for k, x in v.items()}
    return v


def dress(parts):
    """Every part that has a form is given it."""
    for p in parts:
        if p["id"] in FORMS:
            p["form"] = rounded(FORMS[p["id"]]())
    return parts


# GCAT's stage lengths take in the interstage each stage stands on (its S-II is 24.8 m, its S-IVB 18.7 m with the
# instrument unit), and give the interstages no size. Told apart here, since they part company in flight: (length, radius).
SATURN_SIZES = {
    "lv-stage-s-ii-interstage": (5.5, 5.03, "the ring the second stage stands on, 5.5 m of GCAT's 24.8 m"),
    "lv-stage-saturn-s-ii": (19.3, 5.03, "GCAT's 24.8 m less the ring it stands on"),
    "lv-stage-saturn-s-ivb": (12.9, 3.3, "GCAT's 18.7 m less the interstage it stands on, its instrument unit on top"),
    "lv-stage-ov": (34.0, 2.745, "the fuselage from its aft bulkhead to its nose; 37.24 m is the length with its engines"),
    **starship.STAGE_SIZES,
}
AFT = {"lv-saturn-v-cone": ("Saturn V S-IVB interstage", [[0, 1], [1, 0.6561]], 5.03), "lv-saturn-ib-ring": ("Saturn IB S-IVB interstage", [[0, 1], [1, 1]], 3.3)}
STANDS_ON = {"saturn-v": "lv-saturn-v-cone", "saturn-ib": "lv-saturn-ib-ring", "uprated-saturn-i": "lv-saturn-ib-ring"}
# The bells at their own size, on the ring they stood on (metres).
BELLS = {
    "lv-stage-ov": [{"engine": "lv-engine-ssme", "count": 3, "ring_m": 1.5, "radius_m": 1.15, "length_m": 3.2}, {"engine": "lv-engine-aj10-190", "count": 2, "clocks_deg": [39, 321], "ring_m": 2.77, "radius_m": 0.58, "length_m": 2.7}],
    "lv-stage-saturn-s-ic": [{"engine": "lv-engine-f-1", "count": 4, "ring_m": 4.62, "radius_m": 1.86, "length_m": 5.6}, {"engine": "lv-engine-f-1", "count": 1, "radius_m": 1.86, "length_m": 5.6}],
    "lv-stage-saturn-s-ii": [{"engine": "lv-engine-j-2", "count": 4, "ring_m": 2.67, "radius_m": 1.02, "length_m": 3.4}, {"engine": "lv-engine-j-2", "count": 1, "radius_m": 1.02, "length_m": 3.4}],
    "lv-stage-saturn-s-ivb": [{"engine": "lv-engine-j-2", "count": 1, "radius_m": 1.02, "length_m": 3.4}],
    **starship.STAGE_BELLS,
}


def saturn(d):
    """The Saturns' stages at their own lengths, each on its interstage, with their engines' own bells."""
    parts = {p["id"]: p for p in d["parts"]}
    for id_, (L, R, why) in SATURN_SIZES.items():
        p = parts[id_]
        p["shape"] = {"hint": "lathe", "length_m": L, "radius_m": R, "profile": p["shape"]["profile"] if id_ == "lv-stage-ov" else [[0, 1], [1, 1]], "shape_src": "checked by hand: " + why}
        for q in p["points"]:
            q["size_m"] = 2 * R
            if q["place"] == "front":
                q["at"] = [L, 0, 0]
    ring = parts["lv-stage-s-ii-interstage"]
    for id_, (name, profile, R) in AFT.items():
        p = json.loads(json.dumps({k: v for k, v in ring.items() if k not in ("form", "maker")}))
        p.update({"id": id_, "name": name, "credit": "authored"})
        p["shape"] = {"hint": "lathe", "length_m": 5.8, "radius_m": R, "profile": profile, "shape_src": "checked by hand: 5.8 m of GCAT's 18.7 m third stage; its mass is in that stage's"}
        p["points"][0]["at"] = [5.8, 0, 0]
        for f in p["figures"].values():
            f.update({"v": 0, "mark": "derived", "why": "in the stage it carries"})
        parts[id_] = p
    d["parts"] = sorted(parts.values(), key=lambda p: p["id"])
    for r in d["rockets"]:
        for s in r["stack"]:
            if s.get("stage") in BELLS:
                s["engines"] = BELLS[s["stage"]]
            for x in s.get("extras", []):
                if x["part"] == "lv-orbiter-wing":
                    x.update(ORBITER_WINGS[x["key"] == "wing-l"])
        on = STANDS_ON.get(r["id"])
        if on and not any(s.get("stage") == on for s in r["stack"]):
            i = next(i for i, s in enumerate(r["stack"]) if s.get("stage") == "lv-stage-saturn-s-ivb")
            r["stack"].insert(i, {"no": "D", "stage": on, "count": 1})
    return d


def volumes():
    """Each cabin whose drawn hull holds more than a tenth more or less than its stated volume, for someone to look into: nothing is changed."""
    for f in ("parts", "craft-parts", "rockets"):
        for p in json.load(open(os.path.join(BUILDS, f + ".json"), encoding="utf-8"))["parts"]:
            said = p["figures"].get("volume_m3", {}).get("v")
            st = p["form"]["bodies"][0].get("stations") if "form" in p else None
            if not said or not st:
                continue
            size = [(q["x"], *(q["r"] if isinstance(q["r"], list) else (q["r"], q["r"]))) for q in st]
            holds = sum(math.pi * (b[0] - a[0]) * (a[1] * a[2] + b[1] * b[2] + (a[1] * b[2] + a[2] * b[1]) / 2) / 3 for a, b in zip(size, size[1:]))
            if abs(holds / said - 1) > 0.1:
                print(f"{p['id']}: drawn {holds:.1f} m3, stated {said:.1f} m3")


if __name__ == "__main__":
    if "--volumes" in sys.argv:
        volumes()
        sys.exit()
    path = os.path.join(BUILDS, "rockets.json")
    d = saturn(json.load(open(path, encoding="utf-8")))
    dress(d["parts"])
    json.dump(d, open(path, "w", encoding="utf-8"), separators=(",", ":"), ensure_ascii=False)
