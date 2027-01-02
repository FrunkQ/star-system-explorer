"""The rovers driven on Mars, and the helicopter that flew there: their parts, looks and designs.

Overall sizes, wheels, masses and speeds are the agencies' (SOURCES). What stands on each is read off the photographs, to
about five centimetres. Looks (`form`) change no figure. build_craft.py puts these with the other historic craft.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from vehicle_kit import FIXED, around, box, ends, form, hubs, hull, loft, paint, plate, pt, railed, rods, solids, tilted, tube, wheel  # noqa: E402

SOURCES = {
    "mpf-kit": "NASA/JPL 1996 Mars Missions press kit: Sojourner 65 by 48 by 30 cm, wheels 13 cm across, 1 cm a second, https://www.jpl.nasa.gov/news/press_kits/m96pkt.pdf",
    "mer-naif": "NASA/JPL NAIF, Mars Exploration Rover instrument host catalogue: 141 by 122 cm at the wheels, 225 by 151 cm at the solar panels, 154 cm to the top of its mast, wheels 26 cm across, https://naif.jpl.nasa.gov/pub/naif/pds/data/mer1-m-spice-6-v1.0/mer1sp_1000/catalog/insthost.cat",
    "m2020-parts": "NASA, Perseverance Rover Components: 3 m long, 2.7 m wide, 2.2 m tall, 1,025 kg, wheels 52.5 cm across with 48 grousers, 152 m an hour, https://science.nasa.gov/mission/mars-2020-perseverance/rover-components/",
    "zhurong-wiki": "Wikipedia, Zhurong (rover): 2.6 by 3 by 1.85 m, 240 kg, 200 m an hour, https://en.wikipedia.org/wiki/Zhurong_(rover)",
    "ingenuity-rotor": "Koning 2024, Mars Helicopter Ingenuity Rotor Geometry, NASA/TM-20240001510: rotors 1.21 m across, 9.9 cm apart, https://rotorcraft.arc.nasa.gov/Publications/files/NASA-TM-20240001510.pdf",
    "ingenuity-wiki": "Wikipedia, Ingenuity (helicopter): 49 cm tall, 1.8 kg, https://en.wikipedia.org/wiki/Ingenuity_(helicopter)",
    "photo-rovers": "NASA/JPL-Caltech photographs PIA04421 and PIA11431 (Sojourner, Spirit's sister and Curiosity's test rover side by side), PIA24542 and PIA24836 (Perseverance on Mars), PIA23882 (Ingenuity), https://photojournal.jpl.nasa.gov/ (public domain)",
}
SEEN = "read off photo-rovers against the sizes given"
ALLOY = paint("#b9babb", "truss-metal")
BLACK = paint("#1c1d20")
WHITE = paint("#e6e5df")
GOLD = paint("#a8792e")
CELLS = {"material": "solar-cells"}


def fig(v, unit, src, why, mark="cited"):
    return {"v": v, "unit": unit, "src": src, "mark": mark, "check": "unverified", "why": why}


def motor(watts, speed, src, how):
    return {"drive_w": fig(watts, "W", "ours", "estimated: a small geared motor, enough for the speed it kept up a slope", "estimated"),
            "geared_m_s": fig(speed, "m s-1", src, how), "efficiency": fig(0.5, "1", "ours", "estimated: a small motor through a very low gear", "estimated")}


# --- Sojourner ---------------------------------------------------------------------------------------------------------
SO_L, SO_R, SO_W = 0.63, 0.065, 0.079
SO_HUB, SO_Z = 0.24 - SO_W, -0.105


def sojourner_body():
    legs = [[[0.36, 0.13, -0.03], [0.53, 0.15, -0.035]], [[0.36, 0.13, -0.03], [0.2, 0.15, -0.04]], [[0.53, 0.15, -0.035], [0.565, 0.152, SO_Z]],
            [[0.2, 0.15, -0.04], [0.065, 0.152, -0.05]], [[0.2, 0.15, -0.04], [0.315, 0.152, -0.05]], [[0.065, 0.152, -0.05], [0.065, 0.152, SO_Z]], [[0.315, 0.152, -0.05], [0.315, 0.152, SO_Z]]]
    return form(SO_L, 0.3, [
        box(0.1, 0.52, -0.12, 0.12, -0.075, 0.075, **GOLD),
        box(0.02, 0.6, -0.18, 0.18, 0.1, 0.112, material="paint-smooth", colour="#c9b98c"),
        # Its cells, in strips with the deck showing between.
        box(0.03, 0.115, -0.172, 0.172, 0.112, 0.116, array=[{"n": 6, "step": [0.0955, 0, 0]}], **CELLS),
        rods([r + [0.009] for r in legs], 0.009, mirror="y", **ALLOY),
        rods([[[0.05, 0.15, 0.1], [0.05, 0.15, 0.62], 0.004], [[0.05, 0.15, 0.1], [0.05, 0.15, 0.2], 0.009], [[0.0, -0.06, 0.0], [0.0, 0.06, 0.0], 0.03], [[0.1, 0, 0.0], [0.0, 0, 0.0], 0.012]], 0.006, **ALLOY),
        # Two cameras and five laser stripers look out over the front.
        hull([(0, 0.014), (0.03, 0.014)], at=[0.52, 0.075, 0.04], mirror="y", ends=[None, "dark-opening"], **BLACK),
        box(0.515, 0.55, -0.1, 0.1, 0.06, 0.09, **paint("#8f7a45")),
    ], [], "mpf-kit: 65 by 48 by 30 cm; " + SEEN)


# --- Spirit and Opportunity ----------------------------------------------------------------------------------------------
MER_L, MER_R, MER_W = 1.41, 0.13, 0.16
MER_HUB, MER_Z = 0.61 - MER_W, -0.5
DECK = -0.02


def mer_body():
    bronze = paint("#6d5238")
    y = MER_HUB - 0.03
    legs = [[[0.8, 0.33, -0.2], [1.27, 0.44, -0.24]], [[1.27, 0.44, -0.24], [1.28, y, -0.36]], [[1.28, y, -0.36], [1.28, y, MER_Z]],
            [[0.8, 0.33, -0.2], [0.37, y, -0.32]], [[0.37, y, -0.32], [0.13, y, -0.4]], [[0.13, y, -0.4], [0.13, y, MER_Z]], [[0.37, y, -0.32], [0.6, y, -0.4]], [[0.6, y, -0.4], [0.6, y, MER_Z]]]
    return form(MER_L, 0.6, [
        # The warm box, gold inside its films, wider at its lid.
        box(0.34, 1.08, -0.24, 0.24, -0.4, -0.22, **paint("#a5803c", "film-gold")),
        box(0.3, 1.12, -0.31, 0.31, -0.22, -0.05, **paint("#b08a45", "film-gold")),
        rods([[*r, 0.02] for r in legs], 0.02, mirror="y", **ALLOY),
        hull([(-0.05, 0.05), (0.05, 0.05)], at=[0.8, 0.33, -0.2], aim=[0, 1, 0], mirror="y", **bronze),
        hull([(-0.045, 0.042), (0.075, 0.042)], at=[1.28, y, -0.34], aim=[0, 0, -1], mirror="y", **bronze),
        # Boards, cables and boxes under the lid.
        box(0.42, 0.5, 0.31, 0.35, -0.2, -0.07, mirror="y", array=[{"n": 5, "step": [0.13, 0, 0]}], **paint("#8d6b32")),
        # The arm, folded under its nose, with its fist of tools.
        rods([[[1.12, 0.2, -0.24], [1.36, 0.22, -0.26], 0.025], [[1.36, 0.22, -0.26], [1.36, -0.16, -0.27], 0.022], [[1.12, 0.2, -0.24], [1.1, 0.2, -0.16], 0.03]], 0.022, **paint("#c9c9c4")),
        hull([(-0.09, 0.055), (0.09, 0.055)], at=[1.36, -0.2, -0.3], aim=[0.3, 0, -1], **paint("#9a9b9c")),
    ], [], "mer-naif: 141 by 122 cm at the wheels; " + SEEN)


def mer_deck():
    edge = paint("#24262c", "panel-black")
    return form(MER_L, 0.6, [
        # Its cells: the deck, two wings swept back, and two leaves behind.
        plate([[1.28, 0.24], [1.28, -0.24], [1.06, -0.46], [0.1, -0.46], [-0.02, -0.3], [-0.02, 0.3], [0.1, 0.46], [1.06, 0.46]], DECK, 0.018, back=edge, **CELLS),
        plate([[1.03, 0.485], [0.12, 0.485], [0.16, 1.02], [0.34, 1.12], [0.62, 1.12]], DECK + 0.02, 0.016, mirror="y", back=edge, **CELLS),
        plate([[-0.04, 0.29], [0.08, 0.47], [-0.06, 0.6], [-0.2, 0.52], [-0.23, 0.04], [-0.04, 0.02]], DECK + 0.02, 0.016, mirror="y", back=edge, **CELLS),
        # Hinges, sundial, and the frame round the mast's foot.
        box(0.2, 0.3, 0.455, 0.49, DECK, DECK + 0.045, mirror="y", array=[{"n": 3, "step": [0.33, 0, 0]}], **ALLOY),
        tube([0.32, -0.18, DECK], [0, 0, 1], 0.05, 0.045, **paint("#b9a272")),
        box(0.98, 1.24, -0.14, 0.14, DECK, DECK + 0.09, nose=(-0.1, 0.1, DECK, DECK + 0.05), **paint("#cfcec8")),
    ], [], "mer-naif: 225 by 151 cm at its solar panels; " + SEEN)


def mer_mast():
    top = 0.8
    return form(MER_L, 0.6, [
        hull([(0, 0.075), (0.12, 0.065), (0.14, 0.055, {"hard": True}), (0.56, 0.05), (0.6, 0.068), (0.7, 0.068), (0.72, 0.045, {"hard": True}), (0.84, 0.045)], at=[1.1, 0, DECK + 0.05], aim=[0, 0, 1], **WHITE),
        rods([[[0.92, 0.12, DECK], [1.06, 0.03, 0.42], 0.013], [[0.92, -0.12, DECK], [1.06, -0.03, 0.42], 0.013], [[1.1, -0.2, top + 0.06], [1.1, 0.2, top + 0.06], 0.03]], 0.013, **WHITE),
        # The camera bar: the wide pair at its ends, the driving pair between.
        box(1.04, 1.17, -0.18, 0.18, top + 0.03, top + 0.1, **paint("#d2d1ca")),
        box(1.05, 1.2, 0.13, 0.2, top + 0.02, top + 0.12, mirror="y", **paint("#8b7a55")),
        hull([(0, 0.026), (0.05, 0.026)], at=[1.19, 0.165, top + 0.075], mirror="y", ends=[None, "dark-opening"], **BLACK),
        hull([(0, 0.018), (0.035, 0.018)], at=[1.17, 0.07, top + 0.065], mirror="y", ends=[None, "dark-opening"], **BLACK),
        # The dish to Earth on its post, and the two stub aerials.
        hull([(0, 0.14), (0.025, 0.14)], at=[0.72, 0.24, 0.24], aim=[-0.45, 0.25, 0.75], **paint("#b79a5c")),
        rods([[[0.76, 0.22, DECK], [0.735, 0.232, 0.24], 0.022], [[0.62, -0.26, DECK], [0.62, -0.26, 0.5], 0.012], [[0.12, 0.2, DECK], [0.12, 0.2, 0.3], 0.007]], 0.02, **WHITE),
    ], [], "mer-naif: 154 cm to the top of its mast; " + SEEN)


# --- Perseverance ------------------------------------------------------------------------------------------------------
P_L, P_R, P_W = 2.9, 0.2625, 0.34
P_HUB, P_Z = 1.35 - P_W, -0.62
P_X = (0.27, 1.42, 2.6)


def percy_body():
    y = P_HUB - 0.07
    dark = paint("#303236")
    legs = [[[1.75, 0.66, -0.04], [2.56, 0.9, -0.06], 0.055], [[2.56, 0.9, -0.06], [2.6, y, -0.2], 0.05], [[1.75, 0.66, -0.04], [0.92, 0.9, -0.2], 0.055],
            [[0.92, 0.9, -0.2], [1.36, y, -0.36], 0.045], [[1.36, y, -0.36], [1.42, y, P_Z], 0.045], [[0.92, 0.9, -0.2], [0.3, y, -0.14], 0.045], [[0.3, y, -0.14], [0.27, y, -0.24], 0.05]]
    c_arm = [[[x, y, -0.2], [x, y - 0.13, -0.32], 0.035] for x in (P_X[0], P_X[2])] + [[[x, y - 0.13, -0.32], [x, y - 0.05, P_Z], 0.035] for x in (P_X[0], P_X[2])] + [[[x, y - 0.05, P_Z], [x, y + 0.08, P_Z], 0.05] for x in P_X]
    return form(P_L, 1.0, [
        # The warm box: white sides, darker belly plates, the caching works' hollow at its nose.
        loft((0.7, 0.52, -0.16, 0.22), (0.8, 0.56, -0.2, 0.24), (2.4, 0.56, -0.2, 0.24), (2.52, 0.5, -0.14, 0.22), corner=0.1, **WHITE),
        box(0.85, 2.36, -0.44, 0.44, -0.27, -0.2, **paint("#6e7073")),
        rods(legs, 0.05, mirror="y", **dark),
        rods(c_arm, 0.035, mirror="y", **paint("#8d8f92")),
        hull([(-0.09, 0.09), (0.08, 0.09)], at=[1.75, 0.62, -0.04], aim=[0, 1, 0], mirror="y", **paint("#9a9c9f")),
        hull([(0, 0.075), (0.17, 0.085)], at=[P_X[0], y, -0.06], aim=[0, 0, -1], mirror="y", array=[{"n": 2, "step": [P_X[2] - P_X[0], 0, 0]}], **paint("#9a9c9f")),
        # The generator behind, slung low and tilted up, its eight fins, and the heat plates either side.
        hull([(0, 0.13), (0.05, 0.15), (0.6, 0.15), (0.65, 0.1)], at=[0.72, 0, 0.12], aim=[-0.93, 0, 0.36], **paint("#7d8083")),
        tilted([0.64, 0, 0.32], [-0.93, 0, 0.36], 0.56, 0.012, 0.16, array=[around(8, about=[-0.93, 0, 0.36], through=[0.72, 0, 0.12])], **paint("#8a8d90")),
    ], [], "m2020-parts: 3 m long, 2.7 m wide; " + SEEN)


def percy_deck():
    z = 0.24
    grey = paint("#8d9094")
    return form(P_L, 1.0, [
        # The lid, and the deck's boxes: sample tubes' works, radio, weather, the aluminium plates the names ride on.
        loft((0.72, 0.6, z, z + 0.035), (2.45, 0.6, z, z + 0.035), corner=0.06, **paint("#efeeea")),
        box(0.75, 0.98, -0.5, 0.1, z + 0.035, z + 0.16, nose=(-0.46, 0.08, z + 0.035, z + 0.14), **WHITE),
        box(1.92, 2.3, 0.12, 0.5, z + 0.035, z + 0.12, **grey),
        box(2.36, 2.42, -0.2, 0.3, z + 0.035, z + 0.075, **paint("#2c2e31")),
        box(1.12, 1.28, -0.52, -0.3, z + 0.035, z + 0.1, array=[{"n": 3, "step": [0.27, 0, 0]}], **paint("#c4a15a")),
        hull([(0, 0.17), (0.03, 0.17)], at=[1.62, 0.02, z + 0.035], aim=[0, 0, 1], **paint("#d3d2cb")),
        # The dish to Earth, six-sided, and the round-topped aerial to the orbiters.
        hull([(0, 0.16), (0.045, 0.16)], sides=6, at=[1.12, 0.42, 0.58], aim=[0.45, 0.25, 0.85], **paint("#d8d7cf")),
        rods([[[0.84, -0.4, z + 0.1], [0.84, -0.4, z + 0.38], 0.075], [[1.35, 0.1, z + 0.045], [1.9, 0.3, z + 0.045], 0.012], [[1.3, -0.18, z + 0.045], [2.2, -0.28, z + 0.045], 0.014], [[1.3, -0.14, z + 0.045], [2.2, -0.24, z + 0.045], 0.01], [[1.0, 0.2, z + 0.045], [1.6, 0.2, z + 0.045], 0.012],
              [[1.1, 0.42, z], [1.1, 0.42, 0.56], 0.028], [[2.2, -0.05, z], [2.2, -0.05, 0.5], 0.012], [[0.95, 0.5, z], [0.95, 0.5, 0.42], 0.02]]
             + [[[x, 0.565, z - 0.05], [x + 0.32, 0.565, z - 0.05], 0.011] for x in (0.9, 1.3, 1.7)] + [[[x, 0.57, -0.1], [x + 0.5, 0.57, 0.12], 0.011] for x in (0.85, 1.5)], 0.02, **paint("#77797b")),
    ], [], SEEN)


def percy_mast():
    x, y = 2.24, -0.42
    head = 1.2
    return form(P_L, 1.0, [
        hull([(0, 0.075), (0.16, 0.07), (0.18, 0.052, {"hard": True}), (0.78, 0.048), (0.8, 0.075, {"hard": True}), (0.92, 0.075)], at=[x, y, 0.24], aim=[0, 0, 1], **WHITE),
        # Its head: the laser's big round window over the two colour cameras and the pair it drives by.
        box(x - 0.16, x + 0.2, y - 0.22, y + 0.2, head - 0.02, head + 0.25, **WHITE),
        box(x - 0.08, x + 0.16, y - 0.24, y + 0.22, head - 0.12, head - 0.02, **paint("#c2c2bd")),
        hull([(0, 0.088), (0.02, 0.088)], at=[x + 0.2, y - 0.09, head + 0.13], ends=[None, "glass-dark"], **paint("#303236")),
        hull([(0, 0.036), (0.05, 0.036)], at=[x + 0.16, y - 0.1, head - 0.07], array=[{"n": 2, "step": [0, 0.18, 0]}], ends=[None, "dark-opening"], **BLACK),
        hull([(0, 0.02), (0.04, 0.02)], at=[x + 0.16, y - 0.2, head - 0.07], array=[{"n": 2, "step": [0, 0.38, 0]}], ends=[None, "dark-opening"], **BLACK),
        # The arm, folded across the nose, and the drill and instruments in its fist.
        rods([[[2.5, 0.35, 0.02], [2.74, 0.42, 0.0], 0.075], [[2.74, 0.42, 0.0], [2.98, 0.5, 0.16], 0.06], [[2.98, 0.5, 0.16], [3.0, -0.32, 0.1], 0.052], [[3.0, -0.32, 0.1], [2.94, -0.42, -0.04], 0.06]], 0.055, **paint("#bfc0be")),
        tilted([2.92, -0.44, 0.12], [0.1, 0, -1], 0.42, 0.24, 0.26, **paint("#7d8084")),
    ], [], "m2020-parts: 2.2 m to the top of its mast; " + SEEN)


# --- Zhurong -----------------------------------------------------------------------------------------------------------
Z_L, Z_R, Z_W = 1.9, 0.15, 0.2
Z_HUB, Z_Z = 0.9 - Z_W, -0.52


def zhurong_body():
    y = Z_HUB - 0.05
    legs = [[[1.05, 0.44, -0.14], [1.6, y, -0.2]], [[1.6, y, -0.2], [1.72, y, -0.3]], [[1.72, y, -0.3], [1.72, y, Z_Z]], [[1.05, 0.44, -0.14], [0.55, y, -0.26]],
            [[0.55, y, -0.26], [0.17, y, -0.34]], [[0.17, y, -0.34], [0.17, y, Z_Z]], [[0.55, y, -0.26], [0.95, y, -0.34]], [[0.95, y, -0.34], [0.95, y, Z_Z]]]
    return form(Z_L, 0.8, [
        loft((0.4, 0.38, -0.3, 0.0), (0.46, 0.42, -0.34, 0.02), (1.46, 0.42, -0.34, 0.02), (1.54, 0.36, -0.28, 0.0), corner=0.12, **paint("#b98f3f", "film-gold")),
        loft((0.42, 0.44, 0.02, 0.05), (1.52, 0.44, 0.02, 0.05), corner=0.08, **paint("#d9d8d2")),
        rods([[*r, 0.028] for r in legs], 0.028, mirror="y", **paint("#c9c9c6")),
        hull([(-0.05, 0.06), (0.06, 0.06)], at=[1.05, 0.44, -0.14], aim=[0, 1, 0], mirror="y", **ALLOY),
        # The two round windows in its lid that soak up the Sun by day and keep it warm at night.
        hull([(0, 0.15), (0.03, 0.15)], at=[0.92, 0.17, 0.05], aim=[0, 0, 1], mirror="y", ends=[None, "glass-dark"], **paint("#c4a15a")),
        # The mast with its two eyes, and the dish to the orbiter.
        rods([[[1.4, 0, 0.05], [1.4, 0, 1.06], 0.04], [[1.4, 0, 0.9], [1.4, 0, 1.0], 0.06], [[1.4, -0.2, 1.03], [1.4, 0.2, 1.03], 0.035], [[0.62, 0, 0.05], [0.56, 0, 0.5], 0.03], [[1.52, 0.3, 0.0], [1.52, 0.3, 0.62], 0.008]], 0.03, **WHITE),
        box(1.36, 1.5, 0.09, 0.2, 0.98, 1.12, mirror="y", **WHITE),
        {"family": "dish", "at": [0.55, 0, 0.5], "aim": [-0.35, 0, 0.94], "r": 0.27, "depth": 0.07, "back": paint("#cfcec8"), **paint("#d5b775")},
    ], [], "zhurong-wiki: 1.85 m tall; " + SEEN)


def zhurong_wings():
    edge = paint("#cfcec8")
    z = 0.09
    return form(Z_L, 0.8, [
        # Four leaves, spread like a butterfly's wings.
        plate([[1.5, 0.47], [0.82, 0.47], [0.78, 1.34], [0.92, 1.5], [1.42, 1.5], [1.56, 1.34]], z, 0.02, mirror="y", back=edge, **CELLS),
        plate([[0.74, 0.47], [0.36, 0.3], [-0.42, 0.62], [-0.5, 0.86], [-0.2, 1.36], [0.04, 1.42], [0.7, 0.98]], z, 0.02, mirror="y", back=edge, **CELLS),
        rods([[[1.16, 0.4, 0.04], [1.16, 0.5, z]], [[0.6, 0.38, 0.04], [0.55, 0.46, z]], [[1.16, 0.47, z + 0.014], [1.16, 1.5, z + 0.014], 0.008], [[0.5, 0.42, z + 0.014], [-0.2, 1.3, z + 0.014], 0.008]], 0.022, mirror="y", **ALLOY),
        hull([(0, 0.03), (0.05, 0.03)], at=[1.5, 0.145, 1.05], mirror="y", ends=[None, "dark-opening"], **BLACK),
    ], [], "zhurong-wiki: 2.6 m by 3 m with its panels spread; " + SEEN)


# --- Ingenuity ---------------------------------------------------------------------------------------------------------
# It stands on its feet with x up.
I_L = 0.49


def ingenuity_body():
    foot = [0.012, 0.3, 0.3]
    hip = [0.235, 0.06, 0.06]
    return form(I_L, 0.35, [
        box(0.125, 0.265, -0.068, 0.068, -0.09, 0.09, **paint("#c8c8c6", "film-silver")),
        rods([[hip, foot, 0.0065], [[0.25, 0.05, 0.05], hip, 0.012]], 0.0065, mirror="y", array=[{"n": 2, "step_deg": 180}], **BLACK),
        hull([(-0.028, [0.016, 0.004]), (0.03, [0.02, 0.005])], at=[0.007, 0.3, 0.3], aim=[0, 0.7, 0.7], mirror="y", array=[{"n": 2, "step_deg": 180}], **BLACK),
        # The mast, with each rotor's hub and its swashplate.
        hull([(0.265, 0.016), (0.3, 0.016), (0.301, 0.036, {"hard": True}), (0.318, 0.036), (0.319, 0.018, {"hard": True}), (0.4, 0.018), (0.401, 0.036, {"hard": True}), (0.418, 0.036), (0.419, 0.015, {"hard": True}), (0.462, 0.015)], **paint("#4b4d51")),
        # The panel that charged it, and the whip on top.
        box(0.462, 0.468, -0.083, 0.083, -0.21, 0.21, **CELLS),
        rods([[[0.468, 0, 0], [0.54, 0, 0], 0.0015], [[0.26, 0.045, 0.02], [0.3, 0.03, 0.02], 0.005], [[0.26, -0.045, -0.02], [0.3, -0.03, -0.02], 0.005]], 0.004, **paint("#c4a15a")),
        hull([(0, 0.014), (0.02, 0.014)], at=[0.17, 0.068, 0.03], aim=[0, 1, 0], ends=[None, "dark-opening"], **BLACK),
    ], [], "ingenuity-wiki: 49 cm tall; " + SEEN)


def ingenuity_rotor():
    blade = [(0.03, [0.012, 0.009]), (0.07, [0.018, 0.007]), (0.16, [0.05, 0.0045]), (0.26, [0.052, 0.0035]), (0.45, [0.036, 0.0025]), (0.57, [0.027, 0.002]), (0.605, [0.012, 0.0012])]
    return form(0.03, 0.605, [
        # Two blades, broad near the root, set at an angle to the air.
        hull(blade, curved=True, at=[0.015, 0, 0], aim=[0, 0, 1], roll_deg=78, array=[around(2)], **paint("#202226", "carbon-composite")),
        rods([[[0.015, 0, 0.0], [0.015, 0, 0.05], 0.01], [[0.015, 0, 0.03], [0.05, 0.04, 0.03], 0.006]], 0.008, array=[around(2)], **BLACK),
    ], [], "ingenuity-rotor: 0.605 m from its middle to the tips; " + SEEN)


# --- Parts and designs -------------------------------------------------------------------------------------------------
WHEELS = {
    "rover-mpf-wheel": ("Sojourner's wheel, with its own motor", SO_W, SO_R, 1996, motor(1.0, 0.01, "mpf-kit", "1 cm a second"),
                        lambda: wheel(SO_W, SO_R, tyre=paint("#b5b6b4", "truss-metal"), hub=paint("#a9aaa8", "truss-metal"), cleats=28, cleat=0.004, cleat_wide=0.003, rim=0.88, spokes=5, disc=0.7, cap="#8c8d8c", why="mpf-kit: 13 cm across; " + SEEN)),
    "rover-mer-wheel": ("Spirit and Opportunity's wheel, with its own motor", MER_W, MER_R, 2003, motor(4.0, 0.05, "mer-naif", "about 5 cm a second at most"),
                        lambda: wheel(MER_W, MER_R, tyre=paint("#222327"), hub=paint("#a7592c"), cleats=30, cleat=0.004, cleat_wide=0.004, bulge=0.1, rim=0.82, disc=0.62, cap="#b9b6ae", why="mer-naif: 26 cm across; " + SEEN)),
    "rover-m2020-wheel": ("Perseverance's wheel, with its own motor", P_W, P_R, 2020, motor(20.0, 0.042, "m2020-parts", "152 m an hour"),
                          lambda: wheel(P_W, P_R, tyre=paint("#8d8f92", "paint-aluminium"), hub=paint("#5e6165", "paint-aluminium"), cleats=48, cleat=0.004, cleat_wide=0.007, bulge=0.03, rim=0.95, spokes=6, disc=0.55, cap="#c2c2bd", cleat_colour="#6d7074", why="m2020-parts: 52.5 cm across, 48 bars on its tread; " + SEEN)),
    "rover-zhurong-wheel": ("Zhurong's wheel, with its own motor", Z_W, Z_R, 2020, motor(8.0, 0.056, "zhurong-wiki", "200 m an hour"),
                            lambda: wheel(Z_W, Z_R, tyre=paint("#a9aaa8", "paint-aluminium"), hub=paint("#8f9192", "paint-aluminium"), cleats=20, cleat=0.007, cleat_wide=0.006, rim=0.9, spokes=8, disc=0.6, cap="#b98f3f", why="estimated: 30 cm across; " + SEEN)),
}
# (id, name, length, radius, year, look, extra points)
three = lambda xs, y, z: hubs([(x, y, z) for x in xs], 0.1)
BODIES = [
    ("rover-mpf-body", "Sojourner's body, panel and suspension", SO_L, 0.3, 1996, sojourner_body, three((0.065, 0.315, 0.565), SO_HUB, SO_Z), {"turn_radius_m": fig(0.0, "m", "ours", "it turned on the spot", "estimated"), "store_j": fig(5.4e5, "J", "ours", "estimated: 150 watt hours of lithium cells", "estimated")}),
    ("rover-mer-body", "Spirit and Opportunity's body, arm and suspension", MER_L, 0.6, 2003, mer_body, three((0.13, 0.6, 1.28), MER_HUB, MER_Z), {"turn_radius_m": fig(0.95, "m", "mer-naif", "1.9 m across, turning in place"), "store_j": fig(2.2e6, "J", "ours", "estimated: about 600 watt hours of lithium cells", "estimated")}),
    ("rover-mer-deck", "Spirit and Opportunity's solar panels", MER_L, 0.6, 2003, mer_deck, None, {}),
    ("rover-mer-mast", "Spirit and Opportunity's mast, cameras and dish", MER_L, 0.6, 2003, mer_mast, None, {}),
    ("rover-m2020-body", "Perseverance's body, generator and suspension", P_L, 1.0, 2020, percy_body, three(P_X, P_HUB, P_Z), {"turn_radius_m": fig(1.5, "m", "ours", "estimated: it turns on the spot, about half its length round", "estimated"), "store_j": fig(1.1e7, "J", "ours", "estimated: two lithium batteries, about 3 kilowatt hours", "estimated")}),
    ("rover-m2020-deck", "Perseverance's deck, dish and aerials", P_L, 1.0, 2020, percy_deck, None, {}),
    ("rover-m2020-mast", "Perseverance's mast, cameras and arm", P_L, 1.0, 2020, percy_mast, None, {}),
    ("rover-zhurong-body", "Zhurong's body, mast and suspension", Z_L, 0.8, 2020, zhurong_body, three((0.17, 0.95, 1.72), Z_HUB, Z_Z), {"turn_radius_m": fig(1.0, "m", "ours", "estimated: it turns on the spot", "estimated"), "store_j": fig(3.0e6, "J", "ours", "estimated: a battery for a night on Mars", "estimated")}),
    ("rover-zhurong-wings", "Zhurong's solar panels", Z_L, 0.8, 2020, zhurong_wings, None, {}),
]


# One of its two rotors. They turn in the same ring of air, so each counts for half of it.
_UNSURE = "from memory, not yet checked against NASA's papers: "
BLADES = {k: {"v": v, "unit": u, "src": s, "mark": "estimated", "why": w, "check": "unverified"} for k, v, u, s, w in [
    ("mass_t", 0.00005, "t", "authored", _UNSURE + "about 35 to 70 g each"),
    ("blade_m2", 0.085, "m2", "authored", _UNSURE + "its blades cover 0.148 of the ring they sweep, both rotors together"),
    ("disc_m2", 0.575, "m2", "ingenuity-rotor", "half of a ring 1.21 m across"),
    ("tip_m_s", 177.0, "m s-1", "ingenuity-wiki", "2,800 turns a minute, the fastest it was flown at"),
    ("lift_coef", 0.8, "1", "authored", _UNSURE + "the most such thin blades lift in such thin air"),
    ("fly_w", 175.0, "W", "authored", _UNSURE + "about 350 W for both"),
    ("merit", 0.5, "1", "authored", _UNSURE + "small blades in thin air waste about half")]}


def parts(part):
    out = []
    for id_, name, L, R, year, look, wheels, figures in BODIES:
        p = part(id_, name, "truss", "box", L, R, points=ends(L, 0.3) + (wheels or []), figures=figures, year=year, alone=bool(wheels), scale={**FIXED, "src": "one size"}, why=SEEN)
        p["form"] = look() if id_ in ("rover-mpf-body", "rover-mer-body", "rover-m2020-body") else railed(look(), {"rover-mer-deck": -0.1, "rover-mer-mast": -0.1}.get(id_, 0.0))
        p["shape"]["solids"] = solids(p["form"])
        out.append(p)
    for id_, (name, W, R, year, figures, look) in WHEELS.items():
        p = part(id_, name, "legs", "lathe", W, R, look="wheel", points=[pt("hub", "behind", [0, 0, 0], [-1, 0, 0], 0.1)], figures=figures, year=year, scale={**FIXED, "src": "one size"}, why=SEEN)
        p["form"] = look()
        out.append(p)
    p = part("ingenuity-body", "Ingenuity's body, legs and solar panel", "truss", "box", I_L, 0.35, points=ends(I_L, 0.1), year=2020, alone=True, figures={
        "mass_t": {"v": 0.0017, "unit": "t", "src": "ingenuity-wiki", "mark": "cited", "why": "1.8 kg in all, less its rotors"},
        "feet": {"v": 4, "unit": "1", "src": "ingenuity-wiki", "mark": "cited", "why": "four sprung legs"},
        "max_heat_flux_w_m2": {"v": 2000.0, "unit": "W m-2", "src": "authored", "mark": "estimated", "why": "a light shell of foil and plastic round a battery: about what would keep its skin at 160 C", "check": "unverified"}}, scale={**FIXED, "src": "one size"}, why=SEEN)
    p["form"] = ingenuity_body()
    r = part("ingenuity-rotor", "Ingenuity's rotor, two blades", "truss", "box", 0.03, 0.605, points=ends(0.03, 0.1), year=2020, figures={**BLADES, "turns_hz": {"v": 2.2, "unit": "Hz", "src": "authored", "mark": "estimated", "why": "as fast as reads well on a screen; at its true speed it would seem to stand still"}}, scale={**FIXED, "src": "one size"}, why=SEEN)
    r["form"] = ingenuity_rotor()
    return [*out, p, r]


def rolls(B, design, id_, name, body, overlays, wheel_id, L, *, year, tonnes, about):
    b = B(name)
    c = b.add(body, key="body")
    for i, o in enumerate(overlays):
        b.add(o, c, "front", key=o.rsplit("-", 1)[1], sink_m=L)
    for i in range(6):
        b.add(wheel_id, c, "port", point=f"w{i + 1}", key=f"wheel-{i + 1}", sym="wheels")
    d = design(id_, name, b, year=year, cls="vehicle", structure_t=tonnes, about=about)
    d["made"]["build"].update(structure_t=tonnes, crew=0)
    d["vehicle"] = {"moves": "rolls"}
    return d


def designs(B, design):
    b = B("Ingenuity")
    c = b.add("ingenuity-body", key="body")
    b.add("ingenuity-rotor", c, "front", key="rotor-low", sink_m=round(I_L - 0.295, 4))
    b.add("ingenuity-rotor", c, "front", key="rotor-high", sink_m=round(I_L - 0.394, 4), turn_deg=62)
    fly = design("ingenuity", "Ingenuity", b, year=2020, cls="vehicle", about="The helicopter Perseverance carried to Mars: 1.8 kg, two rotors turning opposite ways in air a hundredth as thick as ours, and a solar panel on top. It has no main engine: electric motors turn the rotors. It was built for five flights and made 72.")
    fly["made"]["build"].update(crew=0)
    fly["vehicle"] = {"moves": "flies_on_air"}
    return [
        rolls(B, design, "sojourner", "Sojourner", "rover-mpf-body", [], "rover-mpf-wheel", SO_L, year=1996, tonnes=0.0106,
              about="The first rover to drive on another planet, in 1997: 65 cm long and 10.6 kg, with a flat solar panel for a roof. It kept within about 12 m of the lander that carried it."),
        rolls(B, design, "mars-exploration-rover", "Mars Exploration Rover", "rover-mer-body", ["rover-mer-deck", "rover-mer-mast"], "rover-mer-wheel", MER_L, year=2003, tonnes=0.185,
              about="Spirit and Opportunity, twins built to last 90 days on Mars. Spirit drove for over five years; Opportunity lasted over fourteen and covered 45 km. Solar panels for wings, a mast of cameras at about eye height, and an arm of tools."),
        rolls(B, design, "perseverance", "Perseverance", "rover-m2020-body", ["rover-m2020-deck", "rover-m2020-mast"], "rover-m2020-wheel", P_L, year=2020, tonnes=1.025,
              about="The car-sized rover that landed in Jezero crater in 2021 to look for signs of old life and put away samples of rock: a laser and cameras on its mast, a drill in its fist, and a nuclear generator behind."),
        rolls(B, design, "zhurong", "Zhurong", "rover-zhurong-body", ["rover-zhurong-wings"], "rover-zhurong-wheel", Z_L, year=2020, tonnes=0.24,
              about="China's first rover on Mars, landed in Utopia Planitia in 2021: four solar panels spread like a butterfly's wings, and two dark windows in its lid that stored the day's heat for the night."),
        fly,
    ]


BY_JCAT = {"D00734": "sojourner", "D00807": "mars-exploration-rover", "D00815": "mars-exploration-rover", "D01038": "perseverance", "D01032": "zhurong", "D01043": "ingenuity"}
