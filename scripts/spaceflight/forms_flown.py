"""The shapes and surfaces of the famous craft after Apollo: the Shuttle, Vostok, Mercury, Gemini, Soyuz, Dragon, Orion,
Falcon 9, Voyager and Hubble, and the station's modules. Read by forms.py, whose head says what a form is."""
import math

from form_kit import BLACK, RED, WHITE, around, band, bell, flag, form, handrail, hull, rods
from forms_families import FAMILIES, SOURCES as FAMILY_SOURCES

SOURCES = {
    **FAMILY_SOURCES,
    "photo-shuttle": "NASA photographs ISS028-E-015111 and ISS028-E-015671 (Atlantis from the station, STS-135) and S130-E-012456 (Endeavour's payload bay), https://images.nasa.gov/details/iss028e015111 (public domain)",
    "photo-soyuz": "NASA photographs ISS072-E-000032 (Soyuz MS-25 leaving the station) and ISS014-E-19073 (Soyuz TMA-10 arriving), https://images.nasa.gov/details/iss072e000032 (public domain)",
    "photo-gemini": "NASA photographs S65-63197 and S65-63171, Gemini 7 seen from Gemini 6, https://images.nasa.gov/details/s65-63197 (public domain)",
    "photo-mercury": "NASA photograph S62-00941, Friendship 7 lifted from the sea, https://images.nasa.gov/details/S62-00941 (public domain)",
    "photo-orion": "NASA photographs art001e000670 and art001e001713, Artemis I's Orion from its own array camera, https://images.nasa.gov/details/art001e001713 (public domain)",
    "photo-dragon": "NASA photograph ISS063-E-021563, Crew Dragon Endeavour arriving, https://images.nasa.gov/details/iss063e021563 (public domain)",
    "photo-falcon-9": "NASA photograph KSC-20260927-PH-SPX01_0007, a Falcon 9 and its Dragon on the pad, https://images.nasa.gov (public domain)",
    "photo-cassini": "NASA photograph KSC-97pc732 and JPL's drawings of Cassini, https://images.nasa.gov/details/KSC-97pc732 (public domain)",
    "photo-juno": "NASA/JPL-Caltech pictures PIA16869 and PIA19639, Juno at Jupiter, https://images.nasa.gov/details/PIA16869 (public domain)",
    "photo-dawn": "NASA/JPL-Caltech pictures PIA20919, PIA18922 and PIA12027, Dawn at Ceres and its core, https://images.nasa.gov/details/PIA20919 (public domain)",
    "photo-webb": "NASA/JPL-Caltech picture PIA25790 with Webb in its working shape, and NASA's figures for its mirror and sunshield, https://images.nasa.gov/details/PIA25790 (public domain)",
    "photo-curiosity": "NASA/JPL-Caltech/MSSS photographs PIA16239 and PIA16027, Curiosity by its own cameras, https://images.nasa.gov/details/PIA16239 (public domain)",
    "photo-voyager": "NASA/JPL photographs PIA21477 and PIA21734, Voyager's proof test model, https://images.nasa.gov/details/PIA21477 (public domain)",
    "photo-iss": "NASA photographs S134-E-010593, -010658 and -010665, the station from Endeavour, https://images.nasa.gov/details/s134e010593 (public domain)",
}
RCC = "#6b6c6d"
BLANKET, TILES = "felt-white", "ceramic-tiles"


def letters(on, x, clock, text, high, run=270, colour=BLACK, **kw):
    return {"kind": "letters", "on": on, "at": [x, clock], "text": text, "high_m": high, "run_deg": run, "colour": colour, "material": "paint-smooth", **kw}


def pane(on, x, clock, wide, high, **kw):
    return {"kind": "window", "on": on, "at": [x, clock], "wide_m": wide, "high_m": high, "frame_m": 0.05, "colour": "#0b0d10", **kw}


# --- The Shuttle --------------------------------------------------------------------------------------------------------
def orbiter(marks=None):
    L, R = 34.0, 2.745
    st = [(0, [2.6, 2.7]), (1.5, [2.65, 2.72]), (22.5, [2.65, 2.72]), (25.6, [2.6, 2.66]), (27.8, [2.35, 2.35], -0.3), (29.6, [1.98, 1.82], -0.75), (31.6, [1.42, 1.25], -1.15), (33.1, [0.8, 0.72], -1.42), (33.8, [0.36, 0.34], -1.52), (34.0, [0.02, 0.02], -1.55)]
    body = hull([(x, r, {"square": [0.3, 0.8 if x < 28 else 0.55], "off": [0, (off or [0])[0]]}) for x, r, *off in st], curved=True, material=BLANKET, ends=[TILES, None])
    pod = hull([(-1.2, 0.75), (-0.9, 1.05), (1.5, 1.2), (4.5, 1.1), (6.8, 0.45), (7.4, 0.1)], curved=True, at=[0, 1.75, 2.25], mirror="y", material=BLANKET, ends=[TILES, None])
    flap = hull([(-2.3, [2.4, 0.08], {"square": 0.9}), (0.1, [2.5, 0.22], {"square": 0.9})], at=[0, 0, -2.4], material=TILES)
    return form(L, R, [body, pod, flap], [
        # Black tiles beneath and round the nose, grey carbon at its tip, blankets and white tiles above.
        band(0, 0, 28.4, [115, 245], material=TILES), band(0, 28.4, 33.2, [82, 278], material=TILES), band(0, 33.2, 34.1, material="paint-smooth", colour=RCC),
        # The windscreen's black surround, six panes, and the two that look up.
        band(0, 27.75, 28.95, [-62, 62], material="paint-smooth", colour="#17181b"),
        {"kind": "window", "on": 0, "at": [28.3, 52], "wide_m": 0.68, "high_m": 0.68, "frame_m": 0.04, "colour": "#0b0d10", "n": 6, "step_deg": -20.8},
    ] + (marks if marks is not None else [letters(0, 21.6, 286, "UNITED STATES", 0.62, run=0), letters(0, 21.6, 74, "UNITED STATES", 0.62, run=180)]), "photo-shuttle; 37.24 m long with its engines, 23.79 m in span")


def wing_form(L, R, outline, why, colours):
    """A wing in its own frame: x forward, y out from what it is on, z up. `outline`: (out, stern x, nose x, half thickness)."""
    st = [(out, [(b - a) / 2, t], {"off": [-(a + b) / 2, 0]}) for out, a, b, t in outline]
    return {**form(L, R, [hull(st, aim=[0, 1, 0], **colours[0])], colours[1], why), "flat": True}


def orbiter_wing():
    reach = [(-0.9, 0.2, 18.0, 0.75), (0.8, 0.2, 14.2, 0.7), (2.4, 0.2, 10.4, 0.6), (9.1, 0.7, 3.5, 0.17), (9.22, 0.9, 3.2, 0.03)]
    return wing_form(18.0, 0.6, reach, "photo-shuttle: a double delta, 81 then 45 degrees", ({"material": BLANKET}, [
        band(0, -1, 10, [90, 270], material=TILES), band(0, -1, 10, [262, 280], material="paint-smooth", colour=RCC)]))


def orbiter_fin():
    reach = [(-0.3, 0.4, 8.8, 0.32), (0.6, 0.2, 7.4, 0.3), (7.9, -3.4, 0.0, 0.14), (8.05, -3.3, -0.4, 0.03)]
    return wing_form(9.0, 0.4, reach, "photo-shuttle", ({"material": BLANKET}, [band(0, -1, 9, [262, 278], material=TILES), band(0, -1, 9, [84, 96], material=TILES)]))


def ssme():
    b, d = bell(3.2, 1.15, 0.27, "drive-metal", colour="#4d4a48", chamber=0.7)
    return form(3.2, 1.15, [b, hull([(2.3, 0.3), (2.6, 0.5), (3.2, 0.55)], material="engine-batting")], [{"kind": "rib", "on": 0, "from": 0.05, "to": 2.1, "high_m": 0.025, "wide_m": 0.06, "n": 9}], "4.3 m long, 2.3 m across its mouth; a metre of it is inside the hull")


def oms_engine():
    # The Shuttle's small engine: it stands at its pod's end, which reaches 1.2 m behind the bulkhead it is counted from.
    b, d = bell(2.7, 0.58, 0.15, "drive-metal", chamber=1.3)
    return form(2.7, 0.58, [b, hull([(1.3, 0.15), (1.4, 0.24), (1.7, 0.24), (1.75, 0.16), (2.72, 0.16)], material="drive-metal")], d, "photo-shuttle")


def external_tank():
    R = 4.2
    foam = {"material": "foam-orange"}
    return form(47, R, [
        hull([(0, 0.4), (0.7, 2.6), (1.9, 3.85), (3.2, R), (29.5, R), (36.6, R), (39.5, 3.95), (42.4, 3.1), (45, 1.75), (46.4, 0.62), (46.5, 0.5, {"hard": True}), (47, 0.1)], curved=True, **foam),
        hull([(4, 0.22), (36, 0.22)], at=[0, R * 0.62, R * 0.83], **foam),
        # The struts the orbiter rides on.
        rods([[[33.6, 0, 6.0], [32.2, 1.3, 3.9]], [[33.6, 0, 6.0], [32.2, -1.3, 3.9]], [[6.0, 2.4, 6.0], [5.2, 2.2, 3.4]], [[6.0, -2.4, 6.0], [5.2, -2.2, 3.4]], [[6.0, 2.4, 6.0], [5.2, -2.2, 3.4]]], 0.14, material="paint-smooth", colour="#a8a49c"),
    ], [band(0, 29.6, 36.4, material="foam-orange", colour="#a2592a"), {"kind": "rib", "on": 0, "along": True, "from": 29.7, "to": 36.3, "high_m": 0.06, "wide_m": 0.14, "n": 64}], "photo-shuttle: 46.9 m long and 8.4 m across, bare foam")


def booster():
    R = 1.885
    return form(45.5, R, [
        hull([(0, 2.6), (2.2, R, {"hard": True}), (38.6, R), (40.6, R, {"hard": True}), (44.9, 0.5), (45.5, 0.05)], material="paint-smooth", colour=WHITE, ends=["drive-metal", None]),
        hull([(-1.4, 1.75), (0.4, 0.9)], ends=["open", None], material="drive-metal"),
        hull([(2.5, [0.2, 0.12], {"square": 0.7}), (39, [0.2, 0.12], {"square": 0.7})], at=[0, 0, R], material="paint-smooth", colour=WHITE),
    ], [
        # The joints between its four sections, and the black band on the front one.
        {"kind": "rib", "on": 0, "from": 5.8, "to": 37.0, "high_m": 0.05, "wide_m": 0.3, "n": 5}, band(0, 38.0, 38.5, colour="#1c1d1f"), band(0, 5.2, 5.5, colour="#8a8a86"),
    ], "45.5 m long, 3.71 m across")


# --- Vostok, Mercury, Gemini -------------------------------------------------------------------------------------------
def vostok_sphere():
    R = 1.15
    st = [(R - R * math.cos(math.pi * i / 12), R * math.sin(math.pi * i / 12)) for i in range(13)]
    return form(2.3, R, [
        hull(st, curved=True, material="film-creased", colour="#c9c9c6"),
        # The metal straps that hold it to its instrument module, and the cable's plug.
        {"family": "ring", "at": [R, 0, 0], "aim": [0, 1, 0], "r": 1.17, "tube": [0.05, 0.02], "material": "truss-metal", "array": [{"n": 2, "step_deg": 90, "about": [1, 0, 0]}]},
        hull([(0, 0.5), (0.05, 0.5)], at=[R, 0, R - 0.05], aim=[0, 0, 1], material="paint-smooth", colour="#8f9092"),
        hull([(0, 0.12), (0.28, 0.12)], at=[1.9, 0.86, 0], aim=[0.6, 0.8, 0], material="paint-smooth", colour="#6f7073"),
    ], [pane(0, 1.2, 60, 0.3, 0.3, round=True), pane(0, 1.2, 200, 0.3, 0.3, round=True)], "2.3 m across; shape and straps after the flown sphere and the museum examples, no free photograph used")


def vostok_service():
    ball = [(0.17 - 0.17 * math.cos(math.pi * i / 5), 0.17 * math.sin(math.pi * i / 5), {"hard": False}) for i in range(6)]
    return form(2.25, 1.215, [
        hull([(0, 0.55), (0.55, 0.95, {"hard": True}), (0.75, 1.215, {"hard": True}), (1.2, 1.215, {"hard": True}), (2.05, 0.72, {"hard": True}), (2.25, 0.7)], material="paint-smooth", colour="#9c9d96"),
        # Sixteen balls of gas round its neck.
        hull(ball, at=[1.72, 0, 0.98], material="paint-smooth", colour="#c3c4bd", array=[around(16)]),
        rods([[[0.9, 0.9, 0.8], [0.5, 2.0, 1.8]], [[0.9, -0.9, 0.8], [0.5, -2.0, 1.8]], [[0.9, 0.9, -0.8], [0.5, 2.0, -1.8]], [[0.9, -0.9, -0.8], [0.5, -2.0, -1.8]]], 0.012, material="truss-metal"),
    ], [band(0, 0.75, 1.2, material="radiator-white", colour="#c9cac4"), {"kind": "rib", "on": 0, "from": 0.7, "to": 1.25, "high_m": 0.03, "wide_m": 0.05, "n": 2}], "two cones base to base, 2.43 m across")


def mercury():
    R = 0.945
    sh = {"material": "shingles-black"}
    return form(2.9, R, [
        hull([(-0.16, 0.02), (-0.12, 0.5), (0.0, 0.88), (0.06, R, {"hard": True}), (0.12, 0.93), (1.72, 0.415, {"hard": True}), (2.25, 0.405, {"hard": True}), (2.3, 0.39), (2.38, 0.4), (2.85, 0.33), (2.9, 0.26)], **sh),
        # Three retro rockets in their pack, held on by straps.
        hull([(0, 0.34), (0.3, 0.38), (0.36, 0.3)], at=[-0.5, 0, 0], material="paint-smooth", colour="#8d8e90"),
        hull([(0, 0.13), (0.22, 0.06)], at=[-0.68, 0, 0.18], ends=["open", None], material="drive-metal", array=[around(3)]),
        rods([[[-0.3, 0, 0.36], [0.06, 0, 0.97]], [[-0.3, 0.31, -0.18], [0.06, 0.84, -0.485]], [[-0.3, -0.31, -0.18], [0.06, -0.84, -0.485]]], 0.018, material="truss-metal"),
    ], [
        band(0, -0.2, 0.03, material="ablator"), {"kind": "window", "on": 0, "at": [1.25, 0], "wide_m": 0.28, "high_m": 0.36, "frame_m": 0.04, "colour": "#0b0d10"},
        letters(0, 0.62, 75, "UNITED", 0.13, colour=WHITE), letters(0, 0.44, 75, "STATES", 0.13, colour=WHITE),
        {"kind": "rib", "on": 0, "from": 0.3, "to": 1.6, "high_m": 0.006, "wide_m": 0.02, "n": 5}, {"kind": "rib", "on": 0, "from": 1.72, "to": 2.26, "high_m": 0.012, "wide_m": 0.03, "n": 2},
    ], "photo-mercury: 1.89 m across its shield, black shingles of nickel alloy")


def gemini_capsule():
    R = 1.15
    return form(3.4, R, [
        hull([(0, 1.12), (0.1, 1.13), (1.95, 0.5, {"hard": True}), (2.25, 0.49, {"hard": True}), (3.36, 0.41), (3.4, 0.36)], material="shingles-black", ends=[None, "dark-opening"]),
    ], [
        {"kind": "window", "on": 0, "at": [1.28, 28], "wide_m": 0.34, "high_m": 0.28, "frame_m": 0.04, "colour": "#0b0d10", "n": 2, "step_deg": -56},
        {"kind": "patches", "on": 0, "at": [0.95, 24], "run_deg": 270, "material": "paint-smooth", "n": 2, "step_deg": -48, "list": [{"box": [-0.4, -0.65, 0.8, 0.018], "colour": "#8a8b8c"}, {"box": [-0.4, 0.62, 0.5, 0.018], "colour": "#8a8b8c"}, {"box": [-0.4, -0.65, 0.018, 1.27], "colour": "#8a8b8c"}, {"box": [0.38, -0.65, 0.018, 1.0], "colour": "#8a8b8c"}]},
        letters(0, 0.72, 78, "UNITED", 0.17, colour=WHITE), letters(0, 0.48, 78, "STATES", 0.17, colour=WHITE), flag(0, 0.6, 118, 0.26),
        band(0, 1.95, 2.02, colour="#5b5c5e"), band(0, 2.75, 2.78, colour="#5b5c5e"),
    ], "photo-gemini: black nickel shingles, ribbed")


def gemini_adapter():
    return form(2.3, 1.525, [
        hull([(0, 1.525), (0.98, 1.38), (2.3, 1.16)], material="skin-ribbed", ends=["film-gold", None]),
    ], [band(0, 0.96, 0.99, colour="#6a6a66"), band(0, 0, 0.05, colour="#c9a94a"),
        {"kind": "window", "on": 0, "at": [1.6, 45], "wide_m": 0.2, "high_m": 0.3, "colour": "#17181a", "material": "paint-smooth", "n": 4, "step_deg": 90}, flag(0, 1.55, 100, 0.3), pane(0, 0.5, 0, 0.16, 0.16, round=True, n=8, step_deg=45)],
        "photo-gemini: white, 3.05 m across its open end, which a gold sheet closes")


# --- Soyuz -------------------------------------------------------------------------------------------------------------
QUILT = {"material": "blanket-dark"}


def soyuz_orbital():
    R = 1.13
    return form(2.98, R, [
        hull([(0, 0.62), (0.12, 0.72), (0.45, 1.02), (0.85, R), (1.55, R), (2.05, 0.98), (2.4, 0.72), (2.5, 0.66, {"hard": True}), (2.62, 0.64)], curved=True, ends=[None, "dark-opening"], **QUILT),
        # Kurs, its docking radar: a dish on an arm and one on the other side.
        rods([[[1.9, 0.75, 0.6], [2.2, 1.0, 1.25], 0.03], [[1.9, -0.8, 0.5], [2.2, -1.4, 0.75], 0.03]], 0.03, material="truss-metal"),
        {"family": "dish", "at": [2.2, 1.0, 1.25], "aim": [1, 0, 0], "r": 0.24, "depth": 0.07, "material": "paint-smooth", "colour": "#cfd0c8"},
        {"family": "dish", "at": [2.2, -1.4, 0.75], "aim": [1, 0, 0], "r": 0.24, "depth": 0.07, "material": "paint-smooth", "colour": "#cfd0c8"},
    ], [{"kind": "window", "on": 0, "at": [1.25, 60], "wide_m": 0.3, "high_m": 0.3, "round": True, "frame_m": 0.06, "colour": "#0b0d10"},
        {"kind": "window", "on": 0, "at": [1.15, 200], "wide_m": 0.68, "high_m": 0.68, "round": True, "frame_m": 0.05, "colour": "#3a3c37", "material": "blanket-dark"}], "photo-soyuz")


def soyuz_probe():
    # The docking ring in front of a Soyuz or a Progress, and its probe: a part of its own, so a port is known for one.
    return form(0.3, 0.66, [
        hull([(0, 0.6), (0.24, 0.62), (0.3, 0.6)], material="truss-metal", ends=[None, "dark-opening"]),
        {"family": "ring", "at": [0.26, 0, 0], "r": 0.62, "tube": [0.06, 0.05], "material": "truss-metal"},
        hull([(0.29, 0.42), (0.41, 0.2), (0.46, 0.06), (0.86, 0.05), (0.9, 0.09)], material="truss-metal"),
    ], None, "photo-soyuz")


def soyuz_descent():
    return form(2.24, 1.085, [
        hull([(0, 1.06), (0.1, 1.085), (0.5, 1.06), (1.2, 0.94), (1.75, 0.74), (2.05, 0.52), (2.24, 0.5)], curved=True, **QUILT),
        hull([(0, 0.17), (0.35, 0.13)], at=[0.75, 0, 0.95], aim=[0.3, 0, 0.95], material="truss-metal"),
    ], [pane(0, 1.0, 70, 0.26, 0.26, round=True, n=2, step_deg=-140), {"kind": "rib", "on": 0, "from": 0.06, "to": 0.12, "high_m": 0.02, "wide_m": 0.05, "n": 1}], "photo-soyuz")


def soyuz_service():
    return form(2.26, 1.36, [
        hull([(0, 1.36), (0.62, 1.32, {"hard": True}), (0.72, 1.1, {"hard": True}), (1.5, 1.09), (2.26, 1.085)], ends=["film-silver", None], material="paint-smooth", colour="#c8c9c2"),
        rods([[[1.55, 1.05, 0.2], [2.35, 1.06, 0.2]], [[1.55, -1.05, 0.2], [2.35, -1.06, 0.2]]], 0.03, material="truss-metal"),
        hull([(0, 0.05), (0.16, 0.09)], at=[0.35, 0, 1.36], aim=[-0.5, 0, 0.87], ends=[None, "open"], material="drive-metal", array=[around(8)]),
    ], [band(0, 0.72, 1.62, material="radiator-white"), band(0, 1.62, 2.26, **QUILT), {"kind": "rib", "on": 0, "from": 0.03, "to": 0.62, "high_m": 0.03, "wide_m": 0.05, "n": 2}, band(0, 0.62, 0.72, material="paint-smooth", colour="#3b3c3a")], "photo-soyuz: a white radiator drum on a flared skirt")


# --- Dragon, Orion, Falcon 9 ---------------------------------------------------------------------------------------------
def crew_dragon():
    R = 2.0
    return form(4.4, R, [
        hull([(-0.35, 0.1), (-0.25, 1.2), (0.0, 1.86), (0.15, R), (0.4, 1.99), (2.9, 1.18), (3.35, 1.0), (3.9, 0.72), (4.28, 0.36), (4.4, 0.04)], curved=True, material="paint-smooth", colour="#e9e9e6"),
        # The four swellings its abort engines are faired into, their mouths low down.
        hull([(0.1, [0.42, 0.1]), (0.5, [0.46, 0.26]), (1.4, [0.38, 0.22]), (2.4, [0.12, 0.03])], curved=True, at=[0.0, 1.3, 1.3], aim=[0.955, -0.21, -0.21], material="paint-smooth", colour="#e9e9e6", ends=["dark-opening", None], array=[around(4)]),
    ], [
        band(0, -0.4, 0.04, material="ablator"), band(0, 0.04, 0.2, colour="#2a2b2d"), band(0, 3.02, 3.06, colour="#8a8b8c"),
        pane(0, 1.85, 13, 0.34, 0.5, n=2, step_deg=-26), pane(0, 1.85, 77, 0.34, 0.5, n=2, step_deg=-154), flag(0, 1.0, 90, 0.34),
    ], "photo-dragon")


def superdraco():
    # Its mouth, in the swelling the capsule's own form has for it.
    return form(0.6, 0.2, [hull([(0.0, 0.13), (0.1, 0.07)], at=[0.1, 0, -0.4], ends=["open", None], material="drive-metal")], None, "photo-dragon")


def dragon_trunk():
    return form(3.7, 2.0, [
        hull([(0, 1.98), (3.7, 1.98)], material="paint-smooth", colour="#e9e9e6", ends=["open", None]),
        hull([(0.05, [0.035, 0.42], {"square": 0.8}), (1.6, [0.035, 0.32], {"square": 0.8}), (2.3, [0.03, 0.05])], at=[0, 0, 2.1], material="paint-smooth", colour="#dcdcd8", array=[around(4)]),
    ], [band(0, 0.12, 3.5, [2, 178], material="solar-cells")], "photo-dragon: solar cells round one half, a white radiator round the other")


def orion_capsule():
    R = 2.5
    return form(3.3, R, [
        hull([(-0.55, 0.05), (-0.42, 1.2), (-0.12, 2.2), (0.04, 2.45), (0.2, R), (0.36, 2.44), (2.6, 0.98, {"hard": True}), (3.05, 0.9, {"hard": True}), (3.1, 0.72), (3.3, 0.7)], material="film-silver", colour="#c4c5c8", ends=[None, "dark-opening"]),
    ], [band(0, -0.6, 0.1, material="ablator"), band(0, 0.4, 0.44, colour="#55565a"), band(0, 1.5, 1.52, colour="#77787c"), pane(0, 1.65, 17, 0.32, 0.42, n=2, step_deg=-34), pane(0, 1.65, 52, 0.32, 0.42, n=2, step_deg=-104), flag(0, 0.95, 40, 0.42), {"kind": "patches", "on": 0, "at": [0.95, 320], "run_deg": 270, "material": "paint-smooth", "list": [{"box": [-0.5, -0.02, 1.0, 0.04], "colour": "#9c2a30"}]}], "photo-orion: tiles under a bright film")


def orion_service():
    return form(4.0, 2.05, [
        hull([(0, 1.95), (0.1, 2.05), (2.7, 2.05, {"hard": True}), (2.8, 2.4, {"hard": True}), (3.9, 2.48, {"hard": True}), (4.0, 2.44)], material="blanket-white", ends=["film-silver", None]),
        # Six pods of small jets, and the eight that push when the main engine rests.
        hull([(0, [0.24, 0.1], {"square": 0.7}), (0.55, [0.2, 0.1], {"square": 0.7})], at=[0.5, 0, 2.08], material="paint-smooth", colour="#cfd0cc", array=[around(6)]),
        hull([(-0.42, 0.17), (0, 0.06)], at=[0, 1.35, 1.0], ends=["open", None], curved=True, material="paint-smooth", colour="#b5b6b3", array=[around(4)]),
        hull([(-0.42, 0.17), (0, 0.06)], at=[0, 1.0, 1.35], ends=["open", None], curved=True, material="paint-smooth", colour="#b5b6b3", array=[around(4)]),
    ], [band(0, 0.35, 2.6, [-42, 42], n=4, step_deg=90, material="radiator-white"), {"kind": "rib", "on": 0, "from": 2.76, "to": 3.92, "high_m": 0.03, "wide_m": 0.08, "n": 2}], "photo-orion: white radiators and blankets")


def falcon_first(L):
    def make():
        R = 1.825
        return form(L, R, [
            hull([(0, R), (L, R)], material="paint-smooth", colour="#dfdfda", ends=["drive-metal", None]),
            # Four legs folded up its sides, and the four grids it steers by coming home.
            hull([(-0.1, [0.95, 0.42], {"square": 0.3}), (1.2, [0.85, 0.36], {"square": 0.3}), (8.6, [0.5, 0.16]), (10.2, [0.1, 0.02])], at=[0, 0, R - 0.08], material="paint-smooth", colour="#1b1c1e", array=[around(4)]),
            hull([(0, [0.62, 0.05], {"square": 1}), (1.5, [0.62, 0.05], {"square": 1})], at=[L - 5.2, 0, R + 0.1], material="grille", colour="#6d675d", array=[around(4)]),
            hull([(1, [0.16, 0.08], {"square": 0.7}), (L - 7, [0.16, 0.08], {"square": 0.7})], at=[0, 0, R], material="paint-smooth", colour="#dfdfda", array=[{"n": 1}, {"n": 2, "step_deg": 180}]),
        ], [band(0, 0, 1.0, colour="#1b1c1e"), band(0, L - 6.6, L, material="carbon-composite", colour="#141517"), flag(0, L - 9.5, 45, 0.8), {"kind": "rib", "on": 0, "from": 1, "to": L - 7, "high_m": 0.012, "wide_m": 0.06, "n": 7}], "photo-falcon-9: white tank, black interstage, 3.66 m across")
    return make


def falcon_second(L):
    return lambda: form(L, 1.825, [hull([(0, 1.825), (L, 1.825)], material="paint-smooth", colour="#e2e2dd"), hull([(0.6, [0.16, 0.08], {"square": 0.7}), (L - 0.6, [0.16, 0.08], {"square": 0.7})], at=[0, 0, 1.825], material="paint-smooth", colour="#dfdfda")], [{"kind": "rib", "on": 0, "from": 0.4, "to": L - 0.4, "high_m": 0.012, "wide_m": 0.06, "n": 3}], "photo-falcon-9")


# --- The station -------------------------------------------------------------------------------------------------------
def us_module(L, R):
    """A NASA, ESA or JAXA module: a drum under thin bright shield plates, a cone at each end, a ring to dock by."""
    c = min(0.6, L * 0.12)
    return lambda: form(L, R, [
        hull([(0, 1.0), (0.12, 1.0, {"hard": True}), (c, R * 0.97, {"hard": True}), (c + 0.03, R), (L - c - 0.03, R, {"hard": True}), (L - c, R * 0.97, {"hard": True}), (L - 0.12, 1.0, {"hard": True}), (L, 1.0)], material="shield-plates"),
        # Handrails, for whoever is outside.
        handrail(c + 0.2, L - c - 0.2, 0.35, R, 0.09, 0.018, material="truss-metal", colour="#c9a13a", mirror="y", array=[around(4)]),
    ], [band(0, 0, c, material="blanket-white"), band(0, L - c, L, material="blanket-white"), {"kind": "rib", "on": 0, "from": c + 0.02, "to": L - c - 0.02, "high_m": 0.025, "wide_m": 0.06, "n": max(2, round(L / 1.1))}], "photo-iss")


def russian_module(stations):
    L, R = stations[-1][0], max(s[1] for s in stations)
    wide = [s[0] for s in stations if s[1] > 0.97 * R]
    return lambda: form(L, R, [hull(stations, material="blanket-white", colour="#b9b8ab"),
                               handrail(min(wide) + 0.3, max(wide) - 0.3, 0.3, R, 0.07, 0.018, material="truss-metal", array=[around(4)])],
                        [{"kind": "rib", "on": 0, "from": L * 0.12, "to": L * 0.88, "high_m": 0.03, "wide_m": 0.06, "n": 4}, pane(0, L * 0.4, 120, 0.3, 0.3, round=True, n=3, step_deg=60)], "photo-iss")


def truss_segment(L):
    """A length of the station's beam: a white frame with boxes of electronics and pipes along it."""
    n = max(1, round(L / 3.4))
    return lambda: form(L, 2.3, [
        {"family": "lattice", "truss": {"from": [0, 0, 0], "to": [L, 0, 0], "r": 2.05, "sides": 6, "bay_m": 2.2}, "rod_m": 0.09, "material": "paint-smooth", "colour": "#cfcec6"},
        hull([(0.3, [1.35, 0.95], {"square": 0.85}), (L / n - 0.3, [1.35, 0.95], {"square": 0.85})], material="blanket-white", array=[{"n": n, "step": [L / n, 0, 0]}]),
        hull([(0.2, [0.5, 0.16], {"square": 0.8}), (L - 0.2, [0.5, 0.16], {"square": 0.8})], at=[0, 0, 1.75], material="paint-aluminium"),
        hull([(0.6, [0.42, 0.5], {"square": 0.8}), (L / n - 1.0, [0.42, 0.5], {"square": 0.8})], at=[0, 1.55, 0.3], material="blanket-white", colour="#b8b6a8", array=[{"n": n, "step": [L / n, 0, 0]}]),
    ], None, "photo-iss")


def station_array():
    """One wing: two blankets of cells either side of a mast, a box at each end."""
    strip = lambda x: {"family": "panel", "outline": [[x, 1.2], [x + 4.6, 1.2], [x + 4.6, 33.4], [x, 33.4]], "thick_m": 0.02, "material": "solar-cells", "colour": "#2a2530", "back": {"material": "paint-smooth", "colour": "#8d5422"}}
    return {**form(11.6, 0.05, [
        strip(0.7), strip(6.3),
        rods([[[5.8, 0, 0], [5.8, 34, 0], 0.18]], 0.18, material="truss-metal", colour="#a8a49a"),
        rods([[[0.6, 1.1, 0], [11.0, 1.1, 0]], [[0.6, 33.5, 0], [11.0, 33.5, 0]]], 0.16, material="paint-smooth", colour="#d4d2c8"),
    ], None, "photo-iss: 34 m long, brown behind"), "flat": True}


def station_radiator():
    leaf = lambda x: {"family": "panel", "outline": [[x, 0.6], [x + 3.1, 0.6], [x + 3.1, 23.2], [x, 23.2]], "thick_m": 0.03, "material": "radiator-white"}
    return {**form(10.2, 0.05, [leaf(0.2), leaf(3.55), leaf(6.9), rods([[[5.1, 0, 0], [5.1, 1, 0], 0.25], [[0.3, 0.6, 0], [9.9, 0.6, 0]]], 0.12, material="truss-metal")], None, "photo-iss"), "flat": True}


def cupola():
    return form(1.5, 1.475, [
        hull([(0, 1.45), (0.55, 1.475, {"hard": True}), (1.3, 0.78, {"hard": True}), (1.5, 0.62)], outline=[[math.sin(math.pi * k / 3), math.cos(math.pi * k / 3)] for k in range(6)], material="blanket-white"),
    ], [pane(0, 0.92, 30, 0.7, 0.55, n=6, step_deg=60)], "photo-iss: six windows round a seventh, 80 cm across")


# --- Voyager and Hubble --------------------------------------------------------------------------------------------------
def voyager_bus():
    ten = [[math.sin(2 * math.pi * (k + 0.5) / 10), math.cos(2 * math.pi * (k + 0.5) / 10)] for k in range(10)]
    boom = lambda a, b, r=0.02: [a, b, r]
    # The arm with the cameras goes out one way, the three generators the other.
    sci = [boom([0.2, 0.75, s * 0.18], [0.55, 2.6, s * 0.12]) for s in (1, -1)] + [boom([-0.1, 0.75, 0], [0.45, 2.6, 0])] + [boom([0.2 + 0.12 * i, 0.75 + 0.62 * i, (-1) ** i * 0.18], [0.32 + 0.12 * i, 1.37 + 0.62 * i, -((-1) ** i) * 0.16], 0.012) for i in range(3)]
    rtg = [boom([0.1, -0.75, s * 0.2], [-0.5, -1.9, s * 0.1]) for s in (1, -1)]
    return form(0.47, 0.9, [
        hull([(0, 0.89), (0.47, 0.89)], outline=ten, material="film-black"),
        rods(sci + rtg + [boom([0.47, 0.6 * math.sin(a), 0.6 * math.cos(a)], [0.62, 0.55 * math.sin(a), 0.55 * math.cos(a)]) for a in [k * math.pi / 3 for k in range(6)]], 0.02, material="truss-metal", colour="#b8b8b4"),
        # Generators: three finned drums in a row.
        hull([(0, 0.2), (0.5, 0.2)], at=[-0.55, -1.95, 0], aim=[-0.45, -0.893, 0], material="paint-smooth", colour="#d6d5cd", array=[{"n": 3, "step": [-0.26, -0.51, 0]}]),
        # The cameras' platform at the end of its arm.
        hull([(-0.35, [0.22, 0.16], {"square": 0.8}), (0.35, [0.22, 0.16], {"square": 0.8})], at=[0.55, 2.75, 0], material="film-black"),
        hull([(-0.1, 0.13), (0.75, 0.13)], at=[0.6, 2.75, 0.32], material="paint-smooth", colour="#cfcec6", ends=[None, "dark-opening"]),
        # The golden record on one face, and the tank in the middle.
        hull([(0, 0.155), (0.02, 0.155)], at=[0.235, 0, 0.86], aim=[0, 0, 1], material="chrome", colour="#e2b04a"),
        hull([(-0.32, 0.1), (-0.2, 0.3), (0, 0.36)], material="film-black"),
        {"family": "lattice", "truss": {"from": [0.1, 0.5, -0.75], "to": [-0.6, 5.5, -11.8], "r": 0.12, "sides": 3, "bay_m": 0.45}, "rod_m": 0.008, "material": "truss-metal", "colour": "#c9b26a"},
    ], [{"kind": "patches", "on": 0, "at": [0.235, 72], "run_deg": 270, "material": "radiator-white", "n": 3, "step_deg": 72, "list": [{"box": [-0.2, -0.17, 0.4, 0.34], "colour": "#b9bab6"}]}], "photo-voyager: a ten-sided bus 1.8 m across, its booms out")


def voyager_dish():
    return form(0.75, 1.85, [
        {"family": "dish", "at": [0.12, 0, 0], "r": 1.85, "depth": 0.5, "material": "paint-smooth", "colour": "#e4e3dc"},
        hull([(0.0, 0.5), (0.2, 0.75), (0.24, 0.75)], material="film-black"),
        hull([(1.02, 0.18), (1.12, 0.27), (1.3, 0.27)], material="paint-smooth", colour="#dcdbd4"),
        rods([[[0.5, 0, 1.3], [1.15, 0, 0.24]], [[0.5, 1.126, -0.65], [1.15, 0.21, -0.12]], [[0.5, -1.126, -0.65], [1.15, -0.21, -0.12]]], 0.022, material="paint-smooth", colour="#dcdbd4"),
    ], None, "photo-voyager: 3.66 m across")


def cassini_body():
    twelve = [[math.sin(2 * math.pi * (k + 0.5) / 12), math.cos(2 * math.pi * (k + 0.5) / 12)] for k in range(12)]
    # The boom out one side, the three radio antennas another way.
    return form(4.9, 1.1, [
        # The tanks in their gold blankets, the engines' skirt below, the electronics' twelve bays above.
        hull([(0, 0.75), (0.25, 1.0, {"hard": True}), (0.9, 1.0, {"hard": True}), (0.95, 0.8, {"hard": True}), (3.5, 0.8, {"hard": True}), (3.7, 0.95), (4.0, 0.95), (4.9, 0.6)], material="foil-gold", colour="#b98a3a", ends=["film-black", None]),
        hull([(3.95, 1.0), (4.55, 1.0)], outline=twelve, material="film-black"),
        # Huygens, a gold saucer face out.
        hull([(0, 0.5), (0.1, 1.0), (0.25, 1.3), (0.35, 1.35, {"hard": True}), (0.42, 1.3), (0.95, 0.35), (1.0, 0.1)], curved=True, at=[2.3, 0.8, 0], aim=[0, 1, 0], material="foil-gold", colour="#c07a2c"),
        # The three generators at its foot.
        hull([(0, 0.21), (1.13, 0.21)], at=[0.5, 0, 1.0], aim=[-0.25, 0, 0.968], material="paint-smooth", colour="#3a3b3d", array=[{"n": 3, "step_deg": 90, "about": [1, 0, 0]}]),
        # The cameras' pallet.
        hull([(-0.55, [0.42, 0.28], {"square": 0.9}), (0.55, [0.42, 0.28], {"square": 0.9})], at=[3.3, -1.1, 0.1], material="film-black"),
        hull([(-0.2, 0.17), (1.0, 0.17)], at=[3.3, -1.45, 0.35], aim=[0, 0, 1], material="paint-smooth", colour="#cfcec6", ends=[None, "dark-opening"], array=[{"n": 2, "step": [0.42, 0, 0]}]),
        {"family": "lattice", "truss": {"from": [4.2, -0.7, -0.8], "to": [4.2, -5.6, -10.6], "r": 0.12, "sides": 3, "bay_m": 0.45}, "rod_m": 0.009, "material": "truss-metal", "colour": "#c9b26a"},
        rods([[[3.7, -0.9, -0.2], [5.2, -7.0, 5.2]], [[3.7, -0.9, -0.2], [0.4, -6.4, 6.0]], [[3.7, -0.9, -0.2], [1.6, -9.6, -1.2]]], 0.014, material="truss-metal", colour="#d5d3c8"),
    ], [{"kind": "rib", "on": 0, "from": 1.1, "to": 3.4, "high_m": 0.02, "wide_m": 0.06, "n": 4}, {"kind": "patches", "on": 1, "at": [4.25, 45], "run_deg": 270, "material": "radiator-white", "n": 4, "step_deg": 90, "list": [{"box": [-0.2, -0.22, 0.4, 0.44], "colour": "#c9cac6"}]}], "photo-cassini: 6.7 m tall, 4 m across its dish")


def cassini_dish():
    return form(1.0, 2.0, [
        {"family": "dish", "at": [0.16, 0, 0], "r": 2.0, "depth": 0.55, "material": "paint-smooth", "colour": "#ebeae4"},
        hull([(-0.35, 0.95), (0.1, 1.0), (0.24, 0.9)], material="paint-smooth", colour="#dcdbd4"),
        # The small mirror at the focus on its struts, and the horn it feeds.
        hull([(1.35, 0.1), (1.42, 0.36), (1.52, 0.36), (1.66, 0.16)], material="paint-smooth", colour="#e4e3dc"),
        hull([(0.18, 0.2), (0.6, 0.13)], material="paint-smooth", colour="#c9c8c0", ends=[None, "dark-opening"]),
        rods([[[0.42, 0, 1.35], [1.45, 0, 0.32]]], 0.03, material="paint-smooth", colour="#dcdbd4", array=[around(3)]),
    ], None, "photo-cassini: 4 m across")


def juno_body():
    six = [[math.sin(math.pi * k / 3), math.cos(math.pi * k / 3)] for k in range(6)]
    return form(3.5, 1.75, [
        hull([(0.5, 1.5), (2.2, 1.5)], outline=six, material="film-black"),
        # The titanium vault its electronics hide in, and the engine's skirt.
        hull([(2.2, [0.5, 0.5], {"square": 0.95}), (3.5, [0.5, 0.5], {"square": 0.95})], material="film-creased", colour="#a9a49a"),
        hull([(0, 0.5), (0.5, 0.9)], material="film-black"),
        rods([[[1.5, 0, 0.8], [1.5, 0, 1.9], 0.05], [[1.0, 0.4, 1.2], [1.5, 0.5, 1.9]], [[1.0, -0.4, 1.2], [1.5, -0.5, 1.9]]], 0.04, material="truss-metal", colour="#b8b8b4", array=[around(3)]),
        # The microwave radiometer's flat white panel on one side.
        hull([(0.55, [0.78, 0.04], {"square": 0.96}), (2.15, [0.78, 0.04], {"square": 0.96})], at=[0, 0, -1.36], material="paint-smooth", colour="#dddcd4"),
    ], None, "photo-juno: the bus 3.5 m tall and across")


def juno_wings():
    """Three wings a third of a turn apart, faces to the Sun with the dish: four leaves each, the first a little narrower,
    and one wing's last leaf is the magnetometers' frame. Drawn over the bus, in the same place."""
    out = {"at": [1.5, 0, 0], "aim": [0, 0, 1], "roll_deg": 90}
    leaf = lambda a, b, w, n: {"family": "panel", "outline": [[a, -w], [b, -w], [b, w], [a, w]], "thick_m": 0.05, "material": "paint-smooth", "colour": "#7d605b",
                               "back": {"material": "paint-smooth", "colour": "#7d605b"}, "array": [around(n, 120)], **out}
    mag = [[[8.15, -1.1, 0], [10.2, -0.5, 0]], [[8.15, 1.1, 0], [10.2, 0.5, 0]], [[8.15, -1.1, 0], [8.15, 1.1, 0]], [[9.2, -0.8, 0], [9.2, 0.8, 0]], [[10.2, -0.5, 0], [11.6, -0.2, 0]],
           [[10.2, 0.5, 0], [11.6, 0.2, 0]], [[10.2, -0.5, 0], [10.2, 0.5, 0]], [[11.6, -0.3, 0], [11.6, 0.3, 0]]]
    return form(2.9, 10.3, [
        leaf(1.75, 3.7, 1.1, 3), leaf(3.78, 5.9, 1.32, 3), leaf(5.98, 8.1, 1.32, 3), leaf(8.18, 10.3, 1.32, 2),
        # The hinges between the leaves, and the arm each wing stands out on.
        rods([[[a, y, 0], [b, y, 0]] for a, b in ((1.2, 1.9), (3.6, 3.9), (5.8, 6.1), (8.0, 8.3)) for y in (-0.8, 0.8)], 0.05, material="truss-metal", colour="#b8b8b4", array=[around(3, 120)], **out),
        rods(mag, 0.07, material="paint-smooth", colour="#c9c7bd", at=[1.5, 0, 0], aim=[0, -0.866025, -0.5], roll_deg=90),
    ], None, "photo-juno: about 20 m across its three wings")


def juno_dish():
    return form(0.7, 1.25, [
        {"family": "dish", "at": [0.12, 0, 0], "r": 1.25, "depth": 0.35, "material": "blanket-white", "colour": "#dcd9cf"},
        hull([(0, 0.55), (0.2, 0.6)], material="film-black"),
        hull([(0.55, 0.16), (0.7, 0.16)], material="paint-smooth", colour="#dcdbd4"),
        rods([[[0.3, 0, 0.8], [0.6, 0, 0.14]]], 0.02, material="paint-smooth", colour="#dcdbd4", array=[around(3)]),
    ], None, "photo-juno: 2.5 m across")


def dawn_body():
    box = {"square": 0.96}
    ion = {"material": "drive-metal", "colour": "#8c8d8f", "ends": [None, "dark-opening"]}
    return form(1.77, 0.82, [
        hull([(0.12, [0.635, 0.82], box), (1.77, [0.635, 0.82], box)], material="film-black"),
        # The ring it rode its rocket on.
        hull([(-0.12, 0.52), (0.12, 0.52)], material="foil-gold", colour="#a8894e", ends=["film-black", None]),
        # Three ion engines: one down the middle, one tilted out from the foot of either broad face.
        hull([(-0.42, 0.13), (-0.1, 0.2), (0.0, 0.2)], at=[-0.28, 0, 0], aim=[-1, 0, 0], **ion),
        hull([(-0.42, 0.13), (-0.1, 0.2), (0.0, 0.2)], at=[-0.12, 0, 0.98], aim=[-0.8, 0, 0.6], mirror="z", **ion),
        # The big dish on one broad face, and the cameras and spectrometer on the end away from the engines.
        {"family": "dish", "at": [0.98, 0, 0.9], "aim": [0, 0, 1], "r": 0.76, "depth": 0.22, "material": "paint-smooth", "colour": "#e6e5de"},
        rods([[[0.98, 0.45, 1.05], [0.98, 0, 1.45]], [[0.75, -0.39, 1.05], [0.98, 0, 1.45]], [[1.2, -0.39, 1.05], [0.98, 0, 1.45]]], 0.014, material="paint-smooth", colour="#dcdbd4"),
        hull([(0, 0.11), (0.5, 0.11)], at=[1.72, 0.3, 0.35], material="film-creased", ends=[None, "dark-opening"], array=[{"n": 2, "step": [0, -0.34, 0]}]),
        hull([(0, [0.2, 0.16], box), (0.42, [0.2, 0.16], box)], at=[1.75, 0.1, -0.35], material="foil-gold", colour="#b98a3a"),
    ], None, "photo-dawn: 1.64 by 1.27 by 1.77 m, its dish 1.52 m")


def dawn_wings():
    return form(1.77, 9.85, [
        {"family": "panel", "outline": [[-1.13, 1.62], [1.13, 1.62], [1.13, 3.2], [-1.13, 3.2]], "thick_m": 0.03, "at": [1.0, 0, 0], "mirror": "y", "array": [{"n": 5, "step": [0, 1.65, 0]}],
         "material": "solar-cells", "colour": "#1f2230", "back": {"material": "paint-smooth", "colour": "#c9c5b8"}},
        rods([[[1.0, 0.6, 0], [1.0, 1.7, 0], 0.05], [[0.35, 1.62, 0], [1.65, 1.62, 0], 0.03]], 0.04, material="truss-metal", colour="#b8b8b4", mirror="y"),
        rods([[[x, 3.1, 0], [x, 3.4, 0]] for x in (0.3, 1.7)], 0.03, material="truss-metal", colour="#b8b8b4", mirror="y", array=[{"n": 4, "step": [0, 1.65, 0]}]),
        rods([[[0.2, 0.25, 0.75], [0.12, 0.12, 1.0]], [[0.2, -0.25, 0.75], [0.12, -0.12, 1.0]]], 0.03, material="truss-metal", colour="#b06a3c", mirror="z"),
        hull([(0.3, [0.5, 0.02], {"square": 0.96}), (1.65, [0.5, 0.02], {"square": 0.96})], at=[0, 0, -0.84], material="radiator-white"),
    ], None, "photo-dawn: 19.7 m across its wings")


# Webb as it works: the shield lies level and the mirror stands on its cold side, looking level too. x is where it looks.
WEBB_UP = 4.6


def webb_mirror():
    # Eighteen six-sided mirrors, 1.32 m from flat to flat, round the gap in the middle: three rings of six.
    s, about = 1.33, {"about": [1, 0, 0], "through": [0, 0, WEBB_UP]}
    six = [[math.sin(math.radians(60 * k + 30)), math.cos(math.radians(60 * k + 30))] for k in range(6)]
    ring = lambda y, z: hull([(0, 0.7), (0.05, 0.755, {"hard": True}), (0.09, 0.755)], outline=six, at=[round(0.0125 * (y * y + z * z), 3), round(y, 3), round(WEBB_UP + z, 3)], material="paint-smooth", colour="#e0a52e", array=[around(6, **about)])
    return form(3.0, 3.3, [
        ring(0, s), ring(0, 2 * s), ring(s * 0.866025, s * 1.5),
        # The frame behind the mirrors with the instruments' box, on its short tower.
        hull([(-0.35, 2.6), (-0.05, 2.9)], outline=six, at=[0, 0, WEBB_UP], material="film-black"),
        hull([(-2.4, [1.0, 1.1], {"square": 0.96}), (-0.4, [1.15, 1.25], {"square": 0.96})], at=[0, 0, WEBB_UP - 0.2], material="film-black"),
        hull([(-1.2, 0.55), (2.6, 0.55)], at=[-0.9, 0, 0.1], aim=[0, 0, 1], material="film-black"),
        # The small mirror out in front on its three long legs.
        rods([[[0.1, 0, WEBB_UP + 3.2], [7.2, 0, WEBB_UP + 0.1]], [[0.1, 2.7, WEBB_UP - 1.7], [7.2, 0.1, WEBB_UP - 0.08]], [[0.1, -2.7, WEBB_UP - 1.7], [7.2, -0.1, WEBB_UP - 0.08]]], 0.055, material="paint-smooth", colour="#8a8b90"),
        hull([(0, 0.37), (0.12, 0.37), (0.3, 0.2)], at=[7.12, 0, WEBB_UP], material="film-black", ends=["chrome", None]),
    ], None, "photo-webb: 6.5 m across, its small mirror 7.2 m out")


def webb_shield():
    # The kite, five skins a hand apart, each a little smaller than the one below; the pallets that hold it, and the trim flap.
    kite = [[10.6, 1.6], [10.6, -1.6], [2.2, -7.08], [-3.4, -7.08], [-10.6, -1.4], [-10.6, 1.4], [-3.4, 7.08], [2.2, 7.08]]
    skin = lambda i: {"family": "panel", "outline": [[round(x * (1 - 0.018 * i), 3), round(y * (1 - 0.025 * i), 3)] for x, y in kite], "thick_m": 0.02, "at": [0, 0, round(-0.75 + 0.2 * i, 3)], "material": "paint-smooth", "colour": "#c9c2d6" if i else "#c9a9bd"}
    return form(3.0, 11.0, [
        *[skin(i) for i in range(5)],
        rods([[[x, y, -0.95], [(8.3 if x > 0 else 8.95) * x, y, -0.95]] for x in (1.2, -1.2) for y in (0.9, -0.9)], 0.09, material="truss-metal", colour="#8b8b88"),
        {"family": "panel", "outline": [[-12.4, -1.1], [-10.6, -1.3], [-10.6, 1.3], [-12.4, 1.1]], "thick_m": 0.03, "at": [0, 0, -0.95], "material": "film-silver"},
    ], None, "photo-webb: the shield 21.2 by 14.2 m")


def webb_bus():
    # The warm side: the bus, its cells leaning back and its dish to Earth; and the light's way in at the mirror's middle.
    return form(3.0, 3.3, [
        hull([(-1.4, [1.4, 0.55], {"square": 0.96}), (1.4, [1.4, 0.55], {"square": 0.96})], at=[0, 0, -1.6], material="film-silver", colour="#c9b9c4"),
        {"family": "panel", "outline": [[0.1, -0.65], [1.25, -0.65], [1.25, 0.65], [0.1, 0.65]], "thick_m": 0.03, "at": [1.3, 0, -2.0], "aim": [0.94, 0, -0.34], "material": "solar-cells", "colour": "#232a4a", "array": [{"n": 5, "step": [1.128, 0, -0.408]}]},
        rods([[[-0.6, 0, -2.1], [-0.6, 0, -2.6]]], 0.05, material="truss-metal", colour="#8b8b88"),
        {"family": "dish", "at": [-0.6, 0, -2.6], "aim": [0, 0, -1], "r": 0.3, "depth": 0.1, "material": "paint-smooth", "colour": "#e6e5de"},
        hull([(0, 0.45), (1.6, 0.26)], at=[0, 0, WEBB_UP], material="film-black", ends=[None, "dark-opening"]),
    ], None, "photo-webb")


def rover_body():
    box = {"square": 0.96}
    white = {"material": "paint-smooth", "colour": "#e6e5df"}
    return form(2.2, 0.6, [
        # The warm box: white deck, a wider lid over it.
        hull([(0.35, [0.5, 0.2], box), (2.15, [0.5, 0.2], box)], **white),
        hull([(0.3, [0.62, 0.035], box), (2.2, [0.62, 0.035], box)], at=[0, 0, 0.22], material="paint-smooth", colour="#f0efea"),
        # The generator, tilted up behind, between its two white heat plates.
        hull([(0, 0.2), (0.62, 0.2)], at=[0.3, 0, 0.12], aim=[-0.9, 0, 0.436], material="paint-smooth", colour="#8b8d8e"),
        hull([(-0.72, [0.02, 0.27], box), (0.0, [0.02, 0.27], box)], at=[0.36, 0.34, 0.14], aim=[0.9, 0, -0.436], mirror="y", **white),
        # The mast at the front right corner, its head's two boxes and the big round eye.
        rods([[[1.95, -0.42, 0.24], [1.95, -0.42, 1.02], 0.05], [[1.95, -0.42, 0.3], [1.75, -0.42, 0.24], 0.04], [[2.2, 0.15, -0.02], [2.62, 0.55, 0.18], 0.065], [[2.62, 0.55, 0.18], [2.72, -0.35, 0.1], 0.055], [[1.0, 0.42, 0.24], [1.0, 0.42, 0.62], 0.03], [[0.7, -0.45, 0.24], [0.7, -0.45, 0.7], 0.035]], 0.05, material="paint-smooth", colour="#b9bab8"),
        hull([(-0.13, [0.24, 0.12], box), (0.16, [0.24, 0.12], box)], at=[1.95, -0.42, 1.16], **white),
        # The arm's turret of tools, folded before the nose.
        hull([(-0.17, 0.15), (0.17, 0.15)], at=[2.74, -0.42, 0.08], aim=[0, 1, 0], material="paint-smooth", colour="#77797a"),
        # The dish to Earth, a flat six-sided plate on its post.
        hull([(0, 0.17), (0.05, 0.17)], sides=6, at=[1.0, 0.42, 0.64], aim=[0.3, 0.2, 0.93], material="paint-smooth", colour="#d8d7cf"),
    ], [
        {"kind": "band", "on": 0, "from": 0.35, "to": 2.15, "clock": [100, 260], "material": "paint-smooth", "colour": "#5a5b5c"}], "photo-curiosity: 3 m long, 2.1 m to the top of its mast")


def rover_wheels():
    # Drawn over the body, in the same place: x to the rover's nose, z up. The belly rides 60 cm off the ground.
    y, z = 1.12, -0.62
    legs = [
        # The rocker to the front wheel and to the pivot of the bogie behind, the bogie to the other two.
        [[1.35, 0.56, 0.02], [2.45, 0.92, -0.12], 0.05], [[2.45, 0.92, -0.12], [2.45, 0.95, z], 0.045],
        [[1.35, 0.56, 0.02], [0.72, 0.92, -0.2], 0.05],
        [[0.72, 0.92, -0.2], [1.22, 0.95, z + 0.12], 0.045], [[1.22, 0.95, z + 0.12], [1.22, 0.95, z], 0.045],
        [[0.72, 0.92, -0.2], [0.0, 0.92, -0.22], 0.045], [[0.0, 0.92, -0.22], [0.0, 0.95, z], 0.045],
    ]
    return form(2.2, 1.3, [
        hull([(-0.2, 0.235), (-0.18, 0.25, {"hard": True}), (0.18, 0.25, {"hard": True}), (0.2, 0.235)], at=[0.0, y, z], aim=[0, 1, 0], material="paint-aluminium", colour="#8a8c8e", mirror="y", ends=["dark-opening", "dark-opening"], array=[{"n": 3, "step": [1.225, 0, 0]}]),
        hull([(-0.22, 0.07), (0.22, 0.07)], at=[0.0, y, z], aim=[0, 1, 0], material="paint-smooth", colour="#c9c9c4", mirror="y", array=[{"n": 3, "step": [1.225, 0, 0]}]),
        rods(legs, 0.045, material="paint-smooth", colour="#2e2f31", mirror="y"),
        # The mast's big laser eye, and the two cameras under it.
        hull([(0, 0.085), (0.05, 0.085)], at=[2.1, -0.36, 1.19], material="paint-smooth", colour="#c9c9c4", ends=[None, "dark-opening"]),
        hull([(0, 0.035), (0.05, 0.035)], at=[2.1, -0.6, 1.12], material="film-black", array=[{"n": 2, "step": [0, 0.1, 0]}]),
    ], [{"kind": "rib", "on": 0, "from": -0.18, "to": 0.18, "high_m": 0.012, "wide_m": 0.012, "along": True, "n": 24}], "photo-curiosity: wheels 50 cm across, 40 cm wide")


def hubble():
    R = 2.13
    return form(13.2, R, [
        hull([(0, R - 0.03), (0.15, R), (3.6, R, {"hard": True}), (3.75, 1.55, {"hard": True}), (13.2, 1.55)], material="film-creased", ends=["film-silver", "dark-opening"]),
        # The door over its mirror, open, and the two high-gain dishes on their masts.
        hull([(0, 1.5), (0.06, 1.5)], at=[12.86, 0, 3.0], aim=[0.966, 0, 0.259], material="film-creased"),
        rods([[[4.6, 0, 1.5], [7.4, 0, 3.6], 0.04], [[4.6, 0, -1.5], [7.4, 0, -3.6], 0.04], [[13.1, 0.4, 1.4], [13.27, 0.4, 1.7], 0.05], [[13.1, -0.4, 1.4], [13.27, -0.4, 1.7], 0.05]], 0.04, material="truss-metal"),
        {"family": "dish", "at": [7.4, 0, 3.6], "aim": [0, 0, 1], "r": 0.65, "depth": 0.18, "material": "paint-smooth", "colour": "#d9d9d3"},
        {"family": "dish", "at": [7.4, 0, -3.6], "aim": [0, 0, -1], "r": 0.65, "depth": 0.18, "material": "paint-smooth", "colour": "#d9d9d3"},
        rods([[[2, 0.5, 2.2], [3.4, 0.5, 2.2]], *[[[x, 0.5, 2.0], [x, 0.5, 2.2]] for x in (2, 3.4)], [[5, 0.4, 1.63], [12.4, 0.4, 1.63]], *[[[x, 0.4, 1.45], [x, 0.4, 1.63]] for x in (5, 8.7, 12.4)]], 0.02, material="paint-smooth", colour="#c9a13a", array=[around(4)]),
    ], [band(0, 0.4, 3.4, [8, 82], n=4, step_deg=90, material="film-creased", colour="#b4b5b8"), {"kind": "rib", "on": 0, "from": 0.2, "to": 3.5, "high_m": 0.03, "wide_m": 0.07, "n": 3}, {"kind": "rib", "on": 0, "from": 4.4, "to": 13.1, "high_m": 0.025, "wide_m": 0.05, "n": 6}, band(0, 13.0, 13.3, colour="#2a2b2e")], "13.2 m long, 4.2 m across its instruments")


# --- Sea Dragon --------------------------------------------------------------------------------------------------------
SEA = {"material": "paint-smooth", "colour": "#d9d8d0"}


def sea_first():
    """Built like a ship's hull in a shipyard: thick steel plate on ring frames, painted, a bare steel stern the sea has stained."""
    R = 11.5
    return form(80, R, [hull([(0, 10.6), (2.5, R, {"hard": True}), (80, R)], ends=["drive-metal", None], **SEA),
                        hull([(6, [0.7, 0.45], {"square": 0.7}), (74, [0.7, 0.45], {"square": 0.7})], at=[0, 0, R], array=[around(4)], **SEA),
                        # Tow points and the ballast's lashings round the stern, by which it is stood up in the water.
                        hull([(0, [0.9, 0.6], {"square": 0.8}), (3.2, [0.6, 0.4], {"square": 0.8})], at=[2.6, 0, R + 0.3], material="paint-aluminium", array=[around(8, about=[1, 0, 0])])],
                [{"kind": "rib", "on": 0, "from": 3, "to": 79, "high_m": 0.12, "wide_m": 0.45, "n": 16}, band(0, 0, 8, material="paint-smooth", colour="#7c4a3c"), band(0, 8, 8.7, material="paint-smooth", colour=BLACK), band(0, 40, 48, [0, 90], material="paint-smooth", colour=BLACK), band(0, 40, 48, [180, 270], material="paint-smooth", colour=BLACK),
                 letters(0, 63.5, 292, "UNITED STATES", 2.6, 0), letters(0, 63.5, 68, "UNITED STATES", 2.6, 180)], "estimated: the 1963 study's outline and shipyard build; colours ours")


def sea_second():
    R = 11.5
    return form(55, R, [hull([(0, R), (3, R), (42, R), (46, 10.9), (50, 9.2), (53, 7.4), (54.6, 5.4), (55, 4.6)], curved=True, ends=[None, "panel-black"], **SEA), hull([(3, [0.7, 0.45], {"square": 0.7}), (41, [0.7, 0.45], {"square": 0.7})], at=[0, 0, R], array=[around(4)], **SEA)],
                [{"kind": "rib", "on": 0, "from": 1, "to": 41, "high_m": 0.12, "wide_m": 0.45, "n": 9}, band(0, 0, 3, material="paint-smooth", colour=BLACK), band(0, 42, 42.8, material="paint-smooth", colour=BLACK), band(0, 52.6, 56, material="paint-smooth", colour=BLACK), flag(0, 22, 45, 3.4), flag(0, 22, 225, 3.4)], "estimated: the 1963 study's outline and shipyard build; colours ours")


def sea_engine(L, R):
    def made():
        b, _ = bell(L, R, R * 0.36, "drive-metal", colour="#5c534d", chamber=L * 0.22)
        return form(L, R, [b, hull([(L * 0.76, R * 0.38), (L * 0.82, R * 0.46, {"hard": True}), (L, R * 0.46)], material="drive-metal"), rods([[[L * 0.45, 0, R * 0.62], [L, 0, R * 0.8], R * 0.03]], R * 0.03, material="truss-metal", array=[around(8)])],
                    [{"kind": "rib", "on": 0, "from": L * 0.02, "to": L * 0.7, "high_m": R * 0.02, "wide_m": L * 0.02, "n": 11}], "estimated: one very large pressure-fed bell")
    return made


FORMS = {
    **FAMILIES,
    "sd-stage-1": sea_first, "sd-stage-2": sea_second, "sd-engine-1": sea_engine(12.0, 9.0), "sd-engine-2": sea_engine(10.0, 8.0),
    "orbiter": orbiter, "lv-stage-ov": orbiter, "buran-fuselage": lambda: orbiter([]), "lv-orbiter-wing": orbiter_wing, "lv-orbiter-fin": orbiter_fin, "lv-engine-ssme": ssme, "lv-engine-aj10-190": oms_engine,
    "lv-stage-et": external_tank, "lv-stage-srm-strap-on": booster,
    "cap-vostok": vostok_sphere, "svc-vostok": vostok_service, "cap-mercury": mercury, "cap-gemini": gemini_capsule, "svc-gemini": gemini_adapter,
    "soyuz-om": soyuz_orbital, "soyuz-probe": soyuz_probe, "soyuz-dm": soyuz_descent, "soyuz-sm": soyuz_service,
    "cap-dragon2": crew_dragon, "sc-engine-superdraco": superdraco, "trunk-dragon2": dragon_trunk, "cap-orion": orion_capsule, "esm-orion": orion_service,
    **{f"lv-stage-falcon-9-st-1-1d{v}": falcon_first(L) for v, L in (("", 42), ("-4", 43.5), ("-5", 43.5), ("-ft", 43.5))},
    **{f"lv-stage-falcon-9-st-2{v}": falcon_second(L) for v, L in (("-1d", 12.6), ("-1d-4", 12.6), ("-1d-5", 12.6))},
    "juno-body": juno_body, "juno-wings": juno_wings, "juno-dish": juno_dish, "dawn-body": dawn_body, "dawn-wings": dawn_wings, "webb-mirror": webb_mirror, "webb-shield": webb_shield, "webb-bus": webb_bus,
    "cassini-body": cassini_body, "cassini-dish": cassini_dish, "rover-msl-body": rover_body, "rover-msl-wheels": rover_wheels, "voyager-bus": voyager_bus, "voyager-dish": voyager_dish, "hubble-body": hubble,
    **{f"iss-{k}": us_module(L, R) for k, L, R in (("unity", 5.47, 2.285), ("destiny", 8.53, 2.135), ("quest", 5.5, 2.0), ("harmony", 7.2, 2.2), ("columbus", 6.9, 2.25), ("elm-ps", 4.2, 2.2), ("jem-pm", 11.2, 2.2), ("tranquility", 6.7, 2.24), ("leonardo", 6.4, 2.285))},
    "iss-zarya": russian_module([(0, 0.7), (0.5, 1.45), (0.9, 1.45), (3.4, 2.05), (9.4, 2.05), (10.2, 1.45), (11.6, 1.1), (12.6, 0.7)]),
    "iss-nauka": russian_module([(0, 1.3), (0.5, 2.0), (6.4, 2.125), (7.6, 1.5), (11.2, 1.45), (12.4, 1.1), (13.12, 0.7)]),
    "iss-zvezda": russian_module([(0, 1.2), (0.3, 2.075), (4.6, 2.075), (5.5, 1.48), (10.4, 1.48), (11.2, 1.1), (12.4, 1.1), (13.1, 0.7)]),
    "iss-cupola": cupola, "iss-saw": station_array, "iss-radiator": station_radiator,
    **{f"iss-{k}": truss_segment(L) for k, L in (("p6", 13.7), ("s0", 13.4), ("s1", 13.7), ("p1", 13.7), ("p34", 13.7), ("p5", 3.4), ("s34", 13.7), ("s5", 3.4), ("s6", 13.7), ("z1", 4.9))},
}
