"""The shapes and surfaces of the rest of the crewed and cargo families, the stations' modules and the plain solar wing every
probe carries. Read by forms_flown.py; forms.py's head says what a form is. Simpler than the famous craft: the right
outline, skins and few marks, each checked against a photograph where NASA has one and said to be estimated where not."""
from form_kit import BLACK, around, band, form, hull, rods

SOURCES = {
    "photo-skylab": "NASA photograph SL4-143-4707, Skylab from its last crew's ship, https://images.nasa.gov/details/sl4-143-4707 (public domain)",
    "photo-progress": "NASA photograph ISS015-E-08017, a Progress arriving at the station, https://images.nasa.gov/details/iss015e08017 (public domain)",
    "photo-cygnus": "NASA photograph iss075e0085136, a Cygnus at the station, https://images.nasa.gov/details/iss075e0085136 (public domain)",
    "photo-starliner": "NASA photograph iss071e170979, Starliner arriving at the station, https://images.nasa.gov/details/iss071e170979 (public domain)",
    "photo-dragon-1": "NASA photograph iss048e042025, a cargo Dragon arriving at the station, https://images.nasa.gov/details/iss048e042025 (public domain)",
    "photo-agena": "NASA photograph S66-25774, the Agena target from Gemini 8, https://images.nasa.gov/details/s66-25774 (public domain)",
    "photo-atv": "NASA photograph ISS026-E-029450, ATV-2 approaching the station, https://images.nasa.gov/details/iss026e029450 (public domain)",
}
QUILT = {"material": "blanket-dark"}
CLOTH = {"material": "blanket-white", "colour": "#b9b8ab"}
PALE = {"material": "felt-white", "colour": "#cbccc6"}
GUESS = "estimated: its usual outline and colours, with no photograph checked"


def pane(on, x, clock, size, **kw):
    return {"kind": "window", "on": on, "at": [x, clock], "wide_m": size, "high_m": size, "round": True, "frame_m": 0.05, "colour": "#0b0d10", **kw}


def ribs(a, b, n, high=0.03, wide=0.06):
    return {"kind": "rib", "on": 0, "from": a, "to": b, "high_m": high, "wide_m": wide, "n": n}


def rails(a, b, R, n=4):
    return rods([[[a, 0.3, R + 0.07], [b, 0.3, R + 0.07]]], 0.018, material="truss-metal", colour="#a08c4a", array=[around(n)])


def port_ring(x, r):
    return {"family": "ring", "at": [x, 0, 0], "r": r, "tube": [0.07, 0.05], "material": "truss-metal"}


def module(stations, cover, why, *, ring=0.62, windows=3, ports=(), extra=(), marks=()):
    """A cabin of the Soviet and Chinese kind: quilted cloth over a stepped drum, handrails, small round windows, docking rings."""
    L, R = stations[-1][0], max(s[1] for s in stations)
    wide = [s[0] for s in stations if s[1] > 0.97 * R]
    a, b = min(wide), max(wide)
    return lambda: form(L, R, [hull(stations, ends=["dark-opening", "dark-opening"], **cover), *([rails(a + 0.2, b - 0.2, R)] if b - a > 0.6 else []), *[port_ring(x, ring) for x in (0.02, L - 0.02)], *extra],
                        [*([ribs(a + 0.1, b - 0.1, max(2, round((b - a) / 1.6)))] if b - a > 0.6 else []), *([pane(0, (a + b) / 2, 120, 0.3, n=windows, step_deg=60)] if windows else []), *marks], why)


def panel_wing():
    """A wing of solar cells on a short arm, one metre by one; it is stretched to each craft's own."""
    return {**form(1, 0.05, [
        {"family": "panel", "outline": [[0, 0.06], [1, 0.06], [1, 1], [0, 1]], "thick_m": 0.004, "material": "solar-cells", "back": {"material": "paint-smooth", "colour": "#a9a79c"}},
        rods([[[0.5, 0, -0.005], [0.5, 1, -0.005]], [[0.5, 0, 0], [0.2, 0.06, 0]], [[0.5, 0, 0], [0.8, 0.06, 0]]], 0.002, material="truss-metal", colour="#b5b3a8"),
    ]), "flat": True}


def progress_cargo():
    # The orbital module's shell, then the tank section where a Soyuz has its cabin.
    return form(4.4, 1.13, [
        hull([(0, 1.0), (1.9, 0.98), (2.0, 0.92, {"hard": True}), (2.2, 1.05), (2.6, 1.13), (3.3, 1.13), (3.85, 0.95), (4.2, 0.68), (4.4, 0.62)], ends=[None, "dark-opening"], **QUILT),
        rods([[[3.6, 0.75, 0.6], [3.9, 1.0, 1.3], 0.03], [[3.6, -0.75, 0.6], [3.9, -1.0, 1.3], 0.03]], 0.03, material="truss-metal"),
        {"family": "dish", "at": [3.9, 1.0, 1.3], "aim": [1, 0, 0], "r": 0.26, "depth": 0.08, "material": "paint-smooth", "colour": "#dcdcd4"},
        {"family": "dish", "at": [3.9, -1.0, 1.3], "aim": [1, 0, 0], "r": 0.2, "depth": 0.06, "material": "paint-smooth", "colour": "#dcdcd4"},
    ], [ribs(0.15, 1.8, 3)], "photo-progress")


def dragon_one():
    return form(2.9, 1.85, [
        hull([(0, 1.8), (0.12, 1.85), (0.5, 1.76), (2.1, 1.12), (2.3, 1.02, {"hard": True}), (2.55, 0.9), (2.9, 0.74)], curved=True, material="paint-smooth", colour="#e4e4e0", ends=["ablator", "dark-opening"]),
        port_ring(2.88, 0.7),
    ], [band(0, 0, 0.12, material="ablator"), pane(0, 1.35, 60, 0.32, n=2, step_deg=180), {"kind": "patches", "on": 0, "at": [0.55, 90], "run_deg": 0, "n": 4, "step_deg": 90, "list": [{"box": [-0.22, -0.4, 0.44, 0.8], "colour": "#26282b"}]}], "photo-dragon-1")


def dragon_one_trunk():
    return form(2.8, 1.85, [hull([(0, 1.85), (2.8, 1.85)], material="paint-smooth", colour="#dcdcd8", ends=["dark-opening", None])], [ribs(0.1, 2.7, 3, 0.02), band(0, 2.72, 2.8, material="paint-aluminium")], "photo-dragon-1")


def starliner():
    return form(3.0, 2.28, [
        hull([(0, 2.2), (0.12, 2.28), (0.35, 2.24), (1.9, 1.3), (2.2, 1.12, {"hard": True}), (2.55, 1.08), (3.0, 0.8)], curved=True, material="felt-white", colour="#b9bcc0", ends=["ablator", "dark-opening"]),
        port_ring(2.98, 0.72),
    ], [band(0, 0, 0.3, material="ablator"), band(0, 2.2, 2.6, material="paint-smooth", colour="#e8e8e6"), pane(0, 1.45, 35, 0.34, n=3, step_deg=-35)], "photo-starliner")


def cygnus_cargo():
    R = 1.53
    return form(6.4, R, [
        hull([(0, 1.4), (0.2, 1.5, {"hard": True}), (0.25, R), (5.8, R, {"hard": True}), (6.1, 1.25), (6.4, 0.95)], material="shield-plates", ends=[None, "dark-opening"]),
        port_ring(6.38, 0.8), rails(0.5, 5.6, R),
    ], [ribs(0.3, 5.75, 6, 0.04, 0.08), {"kind": "rib", "on": 0, "from": 0.3, "to": 5.75, "high_m": 0.03, "wide_m": 0.07, "along": True, "n": 10}], "photo-cygnus")


def cygnus_service():
    return form(1.3, 1.5, [
        hull([(0, 1.05), (0.25, 1.3), (1.0, 1.3), (1.3, 1.4)], sides=10, material="foil-gold", colour="#8d6a35"),
        hull([(0, [0.22, 0.12], {"square": 0.9}), (0.5, [0.22, 0.12], {"square": 0.9})], at=[0.35, 0, 1.33], material="paint-aluminium", array=[around(6)]),
        rods([[[0.1, 0.3, 1.0], [1.2, 0.5, 1.42]], [[0.1, -0.3, 1.0], [1.2, -0.5, 1.42]]], 0.03, material="truss-metal", array=[around(4)]),
    ], None, "photo-cygnus")


def round_array():
    """Cygnus's fan of cells, ten-sided on an arm."""
    import math
    pts = [[round(1.85 + 1.85 * math.cos(2 * math.pi * i / 10), 3), round(2.25 + 1.85 * math.sin(2 * math.pi * i / 10), 3)] for i in range(10)]
    return {**form(3.7, 0.05, [
        {"family": "panel", "outline": pts, "thick_m": 0.02, "material": "solar-cells", "back": {"material": "foil-gold", "colour": "#a5782f"}},
        rods([[[1.85, 0, 0], [1.85, 4.1, 0.02], 0.05]] + [[[1.85, 2.25, 0.02], [p[0], p[1], 0.02]] for p in pts], 0.018, material="truss-metal", colour="#b7a272"),
    ], None, "photo-cygnus"), "flat": True}


def htv():
    R = 2.2
    # A white cargo drum before, a gold-wrapped electronics and engine section behind, cells on its own skin.
    return form(9.8, R, [hull([(0, 2.1), (0.15, R), (9.3, R, {"hard": True}), (9.55, 1.5), (9.8, 1.0)], material="felt-white", colour="#dddcd5", ends=["film-gold", "dark-opening"]), port_ring(9.78, 0.85)],
                [band(0, 0, 2.6, material="foil-gold"), ribs(2.6, 9.2, 4, 0.03, 0.08), {"kind": "patches", "on": 0, "at": [6.0, 22], "run_deg": 0, "material": "solar-cells", "n": 8, "step_deg": 45, "list": [{"box": [-3.0, -0.55, 2.7, 1.1], "colour": "#0d1024"}, {"box": [0.2, -0.55, 2.7, 1.1], "colour": "#0d1024"}]}], "estimated: solar cells on its skin, gold wrapping behind")


def atv():
    R = 2.25
    return form(10.3, R, [hull([(0, 2.0), (0.3, R), (9.0, R, {"hard": True}), (9.7, 1.6), (10.3, 0.75)], material="felt-white", colour="#d9d8d0", ends=["foil-gold", "dark-opening"]), port_ring(10.28, 0.66), rails(3.5, 8.6, R)],
                [band(0, 2.9, 3.2, material="paint-smooth", colour="#53554f"), ribs(0.4, 8.9, 5, 0.03, 0.08), {"kind": "letters", "on": 0, "at": [5.7, 60], "text": "ATV", "high_m": 0.8, "run_deg": 180, "colour": BLACK}], "photo-atv")


def shenzhou_service():
    return form(2.94, 1.4, [hull([(0, 1.4), (0.75, 1.27, {"hard": True}), (2.6, 1.25), (2.94, 1.25)], material="paint-smooth", colour="#d5d7d2", ends=["film-silver", None]), rails(0.9, 2.3, 1.25)],
                [band(0, 0.8, 2.0, material="radiator-white"), band(0, 2.35, 2.94, **PALE), ribs(0.05, 0.75, 2)], GUESS)


def shenzhou_cabin():
    return form(2.5, 1.25, [hull([(0, 1.22), (0.12, 1.25), (0.6, 1.2), (1.5, 0.98), (2.1, 0.7), (2.5, 0.54)], curved=True, **PALE)], [pane(0, 1.2, 75, 0.3, n=2, step_deg=-150), ribs(0.05, 0.12, 1)], GUESS)


def shenzhou_orbital():
    return form(2.8, 1.125, [hull([(0, 0.7), (0.3, 1.0), (0.5, 1.125), (2.1, 1.125), (2.45, 0.85), (2.8, 0.68)], ends=[None, "dark-opening"], **PALE), port_ring(2.78, 0.66), rails(0.6, 2.0, 1.125)], [pane(0, 1.4, 60, 0.4), ribs(0.5, 2.1, 2)], GUESS)


def tks_capsule():
    return form(2.8, 1.36, [hull([(0, 1.3), (0.12, 1.36), (1.4, 0.8), (1.7, 0.62, {"hard": True}), (2.8, 0.42)], material="felt-white", colour="#c5c6bd", ends=["ablator", None])], [band(0, 0, 0.12, material="ablator"), pane(0, 0.9, 60, 0.28, n=2, step_deg=-120), band(0, 1.7, 2.8, material="paint-smooth", colour="#8b8d86")], GUESS)


def skylab():
    R = 3.3
    # Its shield tore away as it left the ground, so the workshop's middle is bare gold film, with the crew's orange awning over the sunny side.
    awning = {"family": "panel", "outline": [[5.2, -3.3], [12.0, -3.3], [12.0, 3.3], [5.2, 3.3]], "thick_m": 0.02, "at": [0, 0, R + 0.35], "material": "felt-white", "colour": "#b9764f"}
    return form(14.7, R, [hull([(0, 2.3), (0.35, R, {"hard": True}), (13.2, R, {"hard": True}), (14.4, 2.1), (14.7, 1.6)], material="film-gold", colour="#b9793f", ends=["paint-aluminium", None]), awning,
                          hull([(-0.5, 2.6), (0, 2.6)], sides=8, material="radiator-white")],
                [band(0, 0.35, 3.0, material="paint-smooth", colour="#d9d8d0"), band(0, 0.9, 1.7, material="paint-smooth", colour=BLACK), band(0, 12.0, 13.2, material="paint-smooth", colour=BLACK), band(0, 13.2, 14.7, material="paint-smooth", colour="#d9d8d0"), ribs(3.2, 11.9, 4, 0.03, 0.12)], "photo-skylab")


def agena():
    R = 0.76
    return form(6.3, R, [
        hull([(0, 0.5), (0.5, R, {"hard": True}), (5.3, R, {"hard": True}), (5.35, 0.7, {"hard": True}), (5.5, 0.72, {"hard": True}), (6.3, 0.76)], material="paint-smooth", colour="#d8d7ce", ends=["dark-opening", "dark-opening"]),
        rods([[[0.6, 0, R + 0.02], [5.2, 0, R + 0.02], 0.05]], 0.05, material="paint-aluminium", array=[around(2)]),
        port_ring(6.28, 0.74),
    ], [band(0, 1.0, 1.7, material="paint-smooth", colour=BLACK), {"kind": "band", "on": 0, "from": 1.7, "to": 4.6, "clock": [70, 110], "material": "paint-smooth", "colour": BLACK}, {"kind": "band", "on": 0, "from": 1.7, "to": 4.6, "clock": [250, 290], "material": "paint-smooth", "colour": BLACK}, band(0, 4.6, 5.3, material="paint-aluminium"), ribs(0.5, 5.3, 3, 0.015, 0.05)], "photo-agena")


def jem_deck():
    # Kibo's outside deck: a box with experiment boxes standing along both sides.
    box = {"square": 0.95}
    return form(5.0, 2.0, [
        hull([(0, [2.0, 0.95], box), (5.0, [2.0, 0.95], box)], material="shield-plates"),
        hull([(0.2, [0.4, 0.5], box), (1.1, [0.4, 0.5], box)], at=[0, 2.45, 0.2], mirror="y", material="blanket-white", array=[{"n": 4, "step": [1.2, 0, 0]}]),
        hull([(0.3, [0.5, 0.4], box), (1.2, [0.5, 0.4], box)], at=[0.8, 0, 1.3], material="foil-gold", array=[{"n": 2, "step": [2.0, 0, 0]}]),
    ], None, "photo-iss")


def beam():
    return form(4.0, 1.6, [hull([(0, 1.1), (0.25, 1.15, {"hard": True}), (0.6, 1.5), (1.4, 1.6), (2.6, 1.6), (3.4, 1.5), (3.75, 1.15, {"hard": True}), (4.0, 1.1)], curved=True, material="felt-white", colour="#d2d0c6")], [ribs(0.6, 3.4, 5, 0.04, 0.12)], "photo-iss")


def genesis():
    return form(4.4, 1.27, [hull([(0, 0.85), (0.5, 0.9, {"hard": True}), (0.8, 1.2), (1.6, 1.27), (2.8, 1.27), (3.6, 1.2), (3.9, 0.9, {"hard": True}), (4.4, 0.85)], curved=True, material="felt-white", colour="#d8d6cc")], [ribs(0.8, 3.6, 5, 0.03, 0.1)], GUESS)


def docking_ring():
    # Its collar, the soft ring standing before it, and the three guide petals that turn two craft to match.
    return form(0.3, 0.7, [
        hull([(0, 0.7), (0.2, 0.7, {"hard": True}), (0.2, 0.58)], ends=[None, "open"], material="truss-metal"),
        hull([(0.05, 0.4), (0.06, 0.4)], ends=["dark-opening", "dark-opening"], material="paint-aluminium"),
        {"family": "ring", "at": [0.27, 0, 0], "r": 0.6, "tube": [0.03, 0.04], "material": "drive-metal"},
        hull([(0.2, [0.14, 0.02], {"square": 0.8}), (0.3, [0.07, 0.015], {"square": 0.8})], at=[0, 0, 0.52], material="paint-aluminium", array=[around(3)]),
    ], None, "photo-iss: the general shape; each craft's own differs")


def mating_adapter():
    return form(1.86, 0.95, [hull([(0, 0.95), (0.4, 0.95), (1.4, 0.78), (1.86, 0.76)], ends=["dark-opening", "dark-opening"], material="blanket-dark", colour="#2b2c2c"), port_ring(1.84, 0.7)], [ribs(0.1, 1.7, 3)], "photo-iss: black, off its axis in life")


def lk_cabin():
    return form(2.3, 1.1, [hull([(0, 0.55), (0.35, 0.95), (0.9, 1.1), (1.5, 1.05), (2.0, 0.75), (2.3, 0.35)], curved=True, material="blanket-dark", colour="#6d6f66")], [{"kind": "window", "on": 0, "at": [1.15, 90], "wide_m": 0.36, "high_m": 0.36, "round": True, "frame_m": 0.07, "colour": "#0b0d10"}], GUESS)


def lifting():
    return form(3.86, 0.6, [hull([(0, [0.75, 0.55]), (1.6, [0.7, 0.5]), (3.0, [0.45, 0.34]), (3.7, [0.15, 0.13]), (3.86, 0.02)], curved=True, material="felt-white", colour="#cfcfc9", ends=["ceramic-tiles", None])], [band(0, 0, 3.86, [100, 260], material="ceramic-tiles")], GUESS)


def small(L, R, neck=0.66):
    return module([(0, neck), (0.35, R), (L - 0.5, R), (L - 0.12, neck), (L, neck)], CLOTH, "photo-iss", windows=2)


FAMILIES = {
    "sf-panel": panel_wing, "sf-panel-flat": panel_wing, "iss-zarya-wing": None, "iss-zvezda-wing": None,
    "progress-cargo": progress_cargo, "cap-dragon": dragon_one, "trunk": dragon_one_trunk, "cap-starliner": starliner,
    "cygnus-cargo": cygnus_cargo, "cygnus-service": cygnus_service, "round-array": round_array, "htv-body": htv, "atv-body": atv,
    "tianzhou-body": module([(0, 1.4), (3.2, 1.4), (3.6, 1.675), (9.9, 1.675), (10.6, 0.9)], PALE, GUESS, ring=0.8),
    "cap-shenzhou": shenzhou_cabin, "om-shenzhou": shenzhou_orbital, "sm-shenzhou": shenzhou_service,
    "cap-tks": tks_capsule,
    "tks-module": module([(0, 1.9), (0.4, 2.175), (7.4, 2.175), (8.2, 1.45), (11.6, 1.45), (12.4, 0.9)], CLOTH, GUESS),
    "kvant": module([(0, 0.9), (0.35, 2.0), (0.6, 2.075), (5.0, 2.075), (5.4, 1.4), (5.8, 0.8)], CLOTH, GUESS),
    "dos-core": module([(0, 1.0), (1.0, 1.05), (1.4, 2.075), (6.3, 2.075), (7.0, 1.46), (10.5, 1.46), (11.0, 1.14), (12.4, 1.14), (13.1, 0.8)], CLOTH, GUESS, windows=4),
    "almaz-core": module([(0, 1.4), (0.7, 2.075), (8.0, 2.075), (8.8, 1.45), (13.8, 1.45), (14.6, 0.9)], CLOTH, GUESS, windows=4),
    "tg-lab": module([(0, 1.42), (3.6, 1.42), (4.2, 1.675), (9.8, 1.675), (10.4, 0.95)], PALE, GUESS, ring=0.8),
    "tianhe": module([(0, 1.36), (5.0, 1.36), (5.8, 2.1), (14.1, 2.1), (14.9, 1.4), (16.6, 1.4)], PALE, GUESS, ring=0.8, windows=4),
    "tcm-lab": module([(0, 2.0), (0.5, 2.1), (16.4, 2.1), (17.9, 1.2)], PALE, GUESS, ring=0.8, windows=4),
    "docking-module": module([(0, 0.8), (0.4, 1.45), (4.2, 1.45), (4.7, 0.8)], {"material": "felt-white", "colour": "#b5713f"}, "estimated: it was wrapped in orange cloth", windows=0),
    "iss-pirs": small(4.91, 1.275), "iss-poisk": small(4.04, 1.275), "iss-rassvet": small(6.0, 1.175),
    "iss-prichal": module([(0, 0.66), (0.5, 0.75), (1.3, 1.4), (2.2, 1.65), (3.1, 1.4), (4.0, 0.75), (4.91, 0.66)], CLOTH, "photo-iss", windows=0),
    "iss-jef": jem_deck, "iss-beam": beam, "iss-pma": mating_adapter, "docking-ring": docking_ring, "bigelow": genesis, "skylab-ows": skylab, "agena": agena,
    "lk-cabin": lk_cabin, "lifting-body": lifting,
}


def _soviet_wing(span):
    """The station's Russian wings: jointed leaves of cells, dark in front and pale behind."""
    n = round(span / 1.5)
    w = span / n
    return lambda: {**form(3.35, 0.05, [
        {"family": "panel", "outline": [[0.05, 0.5], [3.3, 0.5], [3.3, 0.45 + w], [0.05, 0.45 + w]], "thick_m": 0.02, "material": "solar-cells", "back": {"material": "paint-smooth", "colour": "#8e8f84"}, "array": [{"n": n - 1, "step": [0, w, 0]}]},
        rods([[[1.67, 0, 0], [1.67, span - w + 0.4, 0]]], 0.04, material="truss-metal", colour="#b5b3a8"),
    ], None, "photo-iss"), "flat": True}


FAMILIES["iss-zarya-wing"] = _soviet_wing(10.67)
FAMILIES["iss-zvezda-wing"] = _soviet_wing(14.0)
