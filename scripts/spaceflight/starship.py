"""Starship's third version as it flew in 2026 (flights 12 to 16): its parts, their shapes (sse.form/1), and the ship, the
booster and the two stacked, for build_craft.py. The one Starship V3 every pack uses; the Starship to Mars pack also draws
its longer and its made-up ships with these shapes, so each takes a length and an outline.

Published and used as they stand: lengths and width (52.1 m, 72.3 m, 9 m), tankfuls, pushes, three fixed grid fins each
half as big again as before and set lower, a hot-staging ring that stays on the booster, four docking drogues, catch
fittings just below the ship's forward flaps and on the booster's fins. Where the flaps, fins, ring, side covers and
fittings sit, and how the nose narrows, is measured to about half a metre off the side view in SpaceX's table of its
versions; that picture is not in any pack. Raceways, drogues and the slot the satellites leave by are estimated.
No SpaceX logo, photograph or drawing is used.

A ship stands on its skirt with its engines inside it, so the hull part is measured from the engines' mounts and its skirt
is drawn BELL_L further down; on the ring it is raised by as much (`sink_m` below 0).
"""
import math

from form_kit import around, band, bell, form, hull, rods

R = 4.5
SHIP_L, BOOSTER_L, BELL_L, RING_L = 52.1, 72.3, 3.0, 2.7
BODY_L = SHIP_L - BELL_L
TANK_L = BOOSTER_L - BELL_L - RING_L
DRY, TANKFUL, BOOSTER_DRY, BOOSTER_TANKFUL = 120.0, 1600.0, 220.0, 3650.0
CH4 = "methane-oxygen"
SEA_N = 250e3 * 9.80665  # at sea level; and with no air round it, 350 s against 327 s
VACUUM_N = (1600e3 * 9.80665 - 3 * SEA_N * 350 / 327) / 3
SPACEX, GCAT, WIKI = "spacex-starship", "gcat", "wikipedia-raptor"
SOURCES = {
    SPACEX: "SpaceX, Starship, https://www.spacex.com/vehicles/starship and its update on the third version (its table of the versions seen 28 Dec 2026, the rest as collected for the Starship to Mars pack; facts only)",
    WIKI: "Wikipedia, SpaceX Raptor, https://en.wikipedia.org/wiki/SpaceX_Raptor (read 27 Dec 2026; facts only)",
}
FLEW = {"year": 2026, "year_src": "first flown 22 May 2026"}
FIXED = {"law": "fixed", "stretch": False, "widen": False, "src": "comes in one size"}
WHY = "9 m across, to the published length; its outline measured off SpaceX's own side view, to about half a metre"

NOSE_FROM = 35.1
CATCH_X, SLOT_X, FIN_X = 32.3, 29.4, TANK_L + RING_L - 5.2
FIN_REACH, FIN_WIDE, FIN_DEEP = 3.9, 3.65, 0.6
FIN_L = 2.1  # the grids and, below them, the fittings
FIN_SINK = round(TANK_L - FIN_X + FIN_L - 0.55, 3)  # how far back from the front of the hull they are set
CAP = 4.2  # the nose is tiled all round for this far
STEEL, TILE = {"material": "steel-bare"}, {"material": "ceramic-tiles"}


def nose(length=BODY_L, tip_from=NOSE_FROM, blunt=0.7, past=0.6):
    """The outline of a ship: straight sides, then a pointed arch closed by a round tip, `blunt` metres in radius."""
    n = length - tip_from
    k = n + past  # the arch would come to its point a little beyond the round tip
    rho = (R * R + k * k) / (2 * R)
    out = [[0, 1], [tip_from / length, 1]]
    for left in [n * (1 - i / 8) for i in range(1, 8)] + [0.7, 0.35, 0.12, 0]:
        x = n - left
        arch = math.sqrt(rho * rho - x * x) + R - rho
        tip = math.sqrt(2 * blunt * left - left * left) if left < blunt else blunt
        out.append([round(1 - left / length, 5), round(max(0.02, (min(arch, tip) if left < blunt else arch) / R), 5)])
    out[-1][0] = 1
    return out


SHIP_LINE = nose()


def width_at(x, L=BODY_L, line=SHIP_LINE):
    for (a0, r0), (a1, r1) in zip(line, line[1:]):
        if a0 * L <= x <= a1 * L:
            return R * (r0 + (r1 - r0) * (x / L - a0) / (a1 - a0))
    return R


# --- Shapes ------------------------------------------------------------------------------------------------------------
def skin(out=0.0, L=BODY_L, line=SHIP_LINE):
    return [(-BELL_L, R + out)] + [(a * L, max(0.02, r * R + out)) for a, r in line if a > 0]


def ship_hull(L=BODY_L, line=SHIP_LINE, cover=None, tower=True, runs=True, why=WHY):
    """`cover`: its surface, bare steel unless said; `tower`: with the fittings a tower holds it by, and the slot; `runs`: with
    the raceways down its back."""
    cover, more = STEEL if cover is None else cover, L - BODY_L  # what sits by the nose moves up with it
    # Along its back (clock 0): the raceways, the drogues either side of them, the slot under the nose.
    race = [(0.2, [0.75, 0.05]), (1.4, [0.75, 0.3]), (27.4 + more, [0.75, 0.3]), (28.8 + more, [0.75, 0.04])]
    slot = SLOT_X + more
    side, port = math.radians(33), math.radians(13)
    return form(L, R, [
        hull(skin(0.0, L, line), curved=True, ends=["open", None], **cover),
        hull([(0.3, R - 0.05), (0.31, R - 0.05), (1.6, 2.6), (2.2, 0.05)], curved=False, material="drive-metal", ends=["open", None]),
        *([hull([(x, [w, h], {"square": 0.55}) for x, (w, h) in race], at=[0, R * math.sin(side) * 0.99, R * math.cos(side) * 0.99], roll_deg=33, mirror="y", **cover)] if runs else []),
        {"family": "ring", "at": [0.9, -(R + 0.02) * math.sin(port), (R + 0.02) * math.cos(port)], "aim": [0, -math.sin(port), math.cos(port)], "r": 0.42, "tube": [0.1, 0.09], "material": "truss-metal", "array": [{"n": 2, "step": [27.6 + more, 0, 0]}, {"n": 2, "step_deg": 26}]},
        # What the tower's arms hold.
        *([hull([(-0.3, 0.2), (0.36, 0.2, {"hard": True}), (0.37, 0.27, {"hard": True}), (0.46, 0.27)], at=[CATCH_X + more, width_at(CATCH_X + more, L, line), 0], aim=[0, 1, 0], mirror="y", material="truss-metal")] if tower else []),
    ], [
        *([band(0, slot, slot + 0.75, [-46, 46], material="paint-smooth", colour="#0c0d0f"), band(0, slot - 0.16, slot, [-48, 48], material="truss-metal"),
           band(0, slot + 0.75, slot + 0.91, [-48, 48], material="truss-metal")] if tower else []),
        band(0, -BELL_L, -BELL_L + 0.12, material="drive-metal"),
    ], why)


def ship_tiles(L=BODY_L, line=SHIP_LINE):
    cap = [(x, r) for x, r in skin(0.05, L, line) if x > L - CAP]
    cap = [(L - CAP, width_at(L - CAP, L, line) + 0.05), *cap]
    return form(L, R, [hull(skin(0.045, L, line), curved=True, clock=[86, 274], ends=["open", None], **TILE), hull(cap, ends=["open", None], **TILE)], None, "the belly half, a little round each side, and the tip of the nose all round")


def ship_flaps(L=BODY_L, line=SHIP_LINE):
    def flap(outline, at, roll):
        return {"family": "panel", "outline": outline, "at": at, "roll_deg": roll, "mirror": "y", "thick_m": 0.34, **STEEL, "back": TILE}

    def hinge(x0, x1, y0, y1, z, r):
        return hull([(x0, [r * 0.6, r * 0.6], {"off": [y0, z]}), (x0 + 0.5, r, {"off": [y0, z]}), (x1 - 0.7, r, {"off": [y1, z]}), (x1, [r * 0.3, r * 0.3], {"off": [y1, z]})], mirror="y", **TILE)

    f0, f1 = 39.4 + L - BODY_L, 46.0 + L - BODY_L
    y0, y1 = width_at(f0, L, line) * 0.94, width_at(f1, L, line) * 0.94
    return form(L, R, [
        flap([[-BELL_L + 0.1, 4.3], [10.8, 4.3], [10.8, 4.7], [4.4, 8.2], [-BELL_L + 0.1, 8.2]], [0, 0, 0.15], 0),
        hinge(-BELL_L + 0.1, 11.7, 4.42, 4.42, 0.15, 0.46),
        # Set round towards its back, out of the worst of the heat.
        flap([[f0, y0 - 0.2], [f1, y1 - 0.2], [f1, y1 + 0.3], [f0 + 1.6, 7.25], [f0 - 0.4, 7.25]], [0, 0, 0.9], -12),
        hinge(f0 - 0.2, f1 + 0.5, y0 + 0.02, y1 + 0.02, 1.0, 0.33),
    ], None, "two big flaps at the stern, two small ones by the nose; measured off SpaceX's side view")


def booster_hull(L=TANK_L, why=WHY):
    return form(L, R, [
        hull([(-0.35, R), (L, R)], ends=["open", None], **STEEL),
        hull([(0.02, R - 0.05), (0.3, 0.05)], material="drive-metal", ends=["open", None]),
        # Cable runs up both sides, and the long low covers over its gas bottles.
        hull([(1.0, [0.5, 0.04]), (2.2, [0.5, 0.26]), (L - 3.4, [0.5, 0.26]), (L - 2.2, [0.5, 0.04])], at=[0, 0, R - 0.03], array=[around(2)], **STEEL),
        *(hull([(1.7, [1.1, 0.05]), (3.0, [1.1, 0.42]), (25.4, [1.1, 0.42]), (27.4, [0.8, 0.04])], at=[0, R * math.sin(a) * 0.985, R * math.cos(a) * 0.985], roll_deg=round(math.degrees(a), 3), mirror="y", **STEEL) for a in (math.radians(62), math.radians(118))),
    ], [band(0, -0.35, 3.0, material="drive-metal"), band(0, L - 0.4, L, material="truss-metal")], why)


def hot_stage():
    n = 18
    half = math.pi / n
    r = R - 0.14
    return form(RING_L, R, [
        rods([[[0.08, 0, r], [RING_L - 0.08, r * math.sin(half), r * math.cos(half)]], [[0.08, 0, r], [RING_L - 0.08, -r * math.sin(half), r * math.cos(half)]]], 0.085, material="truss-metal", array=[around(n)]),
        {"family": "ring", "at": [RING_L - 0.12, 0, 0], "r": R - 0.13, "tube": [0.12, 0.13], **STEEL},
        {"family": "ring", "at": [0.12, 0, 0], "r": R - 0.13, "tube": [0.12, 0.13], **STEEL},
        # The steel shield over its forward tank, which takes the ship's fire.
        hull([(0.0, R - 0.3), (0.45, 3.5), (0.85, 2.2), (1.02, 0.9), (1.05, 0.03)], curved=True, material="drive-metal"),
    ], None, "open struts round a shielded dome; its height measured off SpaceX's side view, its 36 struts estimated")


def fin_grid():
    """Three grids that stand straight out and do not fold: two across from each other, one between."""
    r0, thin, d, turn = R + 0.45, 0.035, FIN_DEEP / 2, {"n": 3, "step_deg": 90}
    bars, rungs, mid = 7, 8, FIN_L - 0.55
    held = mid - 1.2
    return form(FIN_L, R, [
        hull([(0, [d, thin], {"square": 1}), (FIN_REACH, [d, thin], {"square": 1})], at=[mid, r0, -FIN_WIDE / 2], aim=[0, 1, 0], material="truss-metal", array=[{"n": bars, "step": [0, 0, FIN_WIDE / (bars - 1)]}, turn]),
        hull([(-FIN_WIDE / 2, [thin, d], {"square": 1}), (FIN_WIDE / 2, [thin, d], {"square": 1})], at=[mid, r0, 0], aim=[0, 0, 1], material="truss-metal", array=[{"n": rungs, "step": [0, FIN_REACH / (rungs - 1), 0]}, turn]),
        # The shaft each turns on, and the fitting the arms hold it by.
        hull([(-0.3, 0.55), (0.55, 0.5)], at=[mid, R, 0], aim=[0, 1, 0], material="drive-metal", array=[turn]),
        hull([(0, [0.5, 0.3], {"square": 0.8}), (0.7, [0.4, 0.25], {"square": 0.8})], at=[held, R - 0.05, 0], aim=[0, 1, 0], material="truss-metal", array=[turn]),
    ], None, "each half as big again as the last version's, set lower; measured off SpaceX's side view")


def raptor(radius):
    # What shows below the mount: the bell, and the bare pipework of an engine that needs no shield.
    throat = 1.9
    b, d = bell(throat, radius, 0.16, "drive-metal", colour="#5d5a57", skirt=(0.06, "#2c2b2b"))
    return form(BELL_L, radius, [b, hull([(throat - 0.05, 0.17), (throat + 0.12, 0.3), (throat + 0.5, 0.42), (BELL_L - 0.2, 0.38), (BELL_L, 0.3)], material="truss-metal", ends=["dark-opening", None])], d, "its mouth to size; its machinery only hinted at")


# --- Parts -------------------------------------------------------------------------------------------------------------
def fig(v, unit, src, why, mark="cited", **k):
    return {"v": round(v, 6), "unit": unit, "src": src, "mark": mark, "why": why, **k}


def pt(id_, place, at, facing, size=9, lines=()):
    return {"id": id_, "place": place, "size_m": size, "lines": list(lines), "at": at, "facing": facing}


def belly_m2(L=BODY_L, line=SHIP_LINE):
    return sum(math.pi * R * (r0 + r1) / 2 * (a1 - a0) * L for (a0, r0), (a1, r1) in zip(line, line[1:]))


def body(pid, name, length, line, figures, caught):
    """`caught`: how far up and how far out the tower's arms take its weight, on the skin under what rests on their rails."""
    lines = ("propellant", "power")
    return {"id": pid, "name": name, "kind": "stage", "alone": True, "figures": figures,
            "points": [pt("front", "front", [length, 0, 0], [1, 0, 0], lines=lines), pt("behind", "behind", [0, 0, 0], [-1, 0, 0], lines=lines), pt("inside", "bay", [length / 2, 0, 0], [1, 0, 0], lines=lines),
                       *(pt(f"catch-{n}", "port", [round(caught[0], 3), s * round(caught[1], 3), 0], [0, s, 0], 0.4) for n, s in ((1, -1), (2, 1)))],
            "shape": {"hint": "lathe", "length_m": length, "radius_m": R, "profile": line, "shape_src": WHY}, "scale": FIXED, "mix": CH4, "credit": "authored", **FLEW}


def fitted(pid, name, kind, length, area, about):
    """Something laid over a body from end to end, drawn in the body's own frame."""
    return {"id": pid, "name": name, "kind": kind, "alone": False, "figures": {"area_m2": fig(area, "m2", "geometry", "worked out from its outline", "derived")},
            "points": [pt("on", "bay", [length / 2, 0, 0], [1, 0, 0])], "shape": {"hint": "lathe", "length_m": length, "radius_m": R, "profile": [[0, 1], [1, 1]], "shape_src": about},
            "scale": {**FIXED, "src": "fits the body it lies on"}, "credit": "authored", **FLEW}


def tiled(part):
    """The heat the tiles take: the figure the ship's landing has always been flown with."""
    part["figures"]["max_heat_flux_w_m2"] = fig(1.5e6, "W/m2", "ours", "our guess: the tiles and the blanket under them come back from orbit whole; SpaceX has not published what they take", "authored")
    return part


def steel(part):
    """The heat a bare steel hull sheds, glowing at the hottest its metal bears: 0.8 x 5.670e-8 x 1143^4."""
    part["figures"]["max_heat_flux_w_m2"] = fig(77400.0, "W/m2", "ours", "a bare stainless hull glowing at 1,143 K, the usual limit of 304 steel heated now and then in air (870 C), at an emissivity of 0.8 for oxidised steel: both from memory, unverified", "derived")
    return part


def engine(pid, name, radius, figures, why):
    return {"id": pid, "name": name, "kind": "engine", "alone": False, "cooled": True, "figures": figures, "points": [pt("mount", "front", [BELL_L, 0, 0], [1, 0, 0], 1.0, ("propellant", "power"))],
            "shape": {"hint": "lathe", "length_m": BELL_L, "radius_m": radius, "profile": [[0, 1], [0.62, 0.4], [1, 0.4]], "shape_src": why}, "scale": FIXED, "mix": CH4, "energy_from": "fuel", "credit": "authored", **FLEW}


def parts():
    push, g = SEA_N, 9.80665e-3
    speed = lambda isp, where: fig(isp * g, "km s-1", WIKI, f"{isp} s {where}; SpaceX has not published the figure for this engine", check="unverified")
    swivel = lambda deg, why: fig(deg, "deg", "ours", why, "authored")
    out = [
        (steel(body("starship-v3-hull", "Starship V3 hull and tanks", BODY_L, SHIP_LINE, {
            "dry_t": fig(DRY, "t", GCAT, "GCAT's weight for the third ship with its tanks empty; it varies by ship, and SpaceX has not published one"),
            "propellant_t": fig(TANKFUL, "t", SPACEX, "the ship's published tankful")}, (CATCH_X - 0.27, width_at(CATCH_X)))), ship_hull),
        (tiled(fitted("starship-v3-tiles", "Heat tiles, belly side", "shield", BODY_L, belly_m2(), "the belly half of the hull, as the ship is tiled")), ship_tiles),
        (fitted("starship-v3-flaps", "Four flaps", "shell", BODY_L, 100.0, "two big flaps at the stern and two small ones by the nose, measured off SpaceX's side view"), ship_flaps),
        (steel(body("super-heavy-v3-hull", "Super Heavy V3 hull and tanks", TANK_L, [[0, 1], [1, 1]], {
            "dry_t": fig(BOOSTER_DRY, "t", GCAT, "GCAT's weight for the third booster, empty"),
            "propellant_t": fig(BOOSTER_TANKFUL, "t", SPACEX, "the booster's published tankful")}, (FIN_X - 1.55, R))), booster_hull),
        (fitted("super-heavy-v3-fins", "Three grid fins", "shell", FIN_L, 3 * FIN_REACH * FIN_WIDE, "three fixed fins, sunk back from the front of the hull to where they stand; size and place measured off SpaceX's side view"), fin_grid),
        ({"id": "super-heavy-v3-ring", "name": "Hot-staging ring", "kind": "shell", "alone": False, "figures": {"area_m2": fig(2 * math.pi * R * RING_L, "m2", "geometry", "round the ring", "derived")},
          "points": [pt("front", "front", [RING_L, 0, 0], [1, 0, 0]), pt("behind", "behind", [0, 0, 0], [-1, 0, 0])],
          "shape": {"hint": "lathe", "length_m": RING_L, "radius_m": R, "profile": [[0, 1], [1, 1]], "look": "open", "shape_src": "an open ring that stays on the booster, so the ship can light its engines before it lets go"},
          "scale": FIXED, "credit": "authored", **FLEW}, hot_stage),
        (engine("raptor-3-sea", "Raptor 3, sea level", 0.65, {
            "thrust_n": fig(push * 350 / 327, "N", SPACEX, "its sea-level push, raised as its exhaust speeds up with no air round it", "derived"),
            "exhaust_km_s": speed(350, "with no air round it"), "thrust_sea_n": fig(push, "N", SPACEX, "250 tonnes of push at sea level"), "exhaust_sea_km_s": speed(327, "at sea level"), "swivel_deg": swivel(15, "about 15 degrees, as SpaceX has said of the engine; from memory, unverified")},
            "the bell below its mount; its mouth 1.3 m across, as Wikipedia lists the engine"), lambda: raptor(0.65)),
        (engine("raptor-3-vacuum", "Raptor 3, vacuum", 1.15, {
            "thrust_n": fig(VACUUM_N, "N", SPACEX, "what is left of the ship's published 1,600 tonnes of push once its three other engines are taken off; GCAT lists 255 tonnes", "derived"), "exhaust_km_s": speed(380, "with no air round it"), "swivel_deg": swivel(0, "fixed in its mount")},
            "the bell below its mount; its mouth 2.3 m across is estimated, as no width is published"), lambda: raptor(1.15)),
    ]
    return [{**p, "form": shape()} for p, shape in out]


# The same shapes on GCAT's own stages, for the list of rockets flown (forms.py): the ship from its skirt up, its engines in
# the open ring below it; the booster without its engines' length, its ring and fins with it.
def joined(length, *pieces):
    """One form out of several, each moved forward by its own metres. A form holds eight bodies, so each says which it keeps."""
    bodies, details = [], []
    for f, by, kept in pieces:
        details += [{**d, "on": len(bodies) + kept.index(d["on"])} for d in f.get("details", []) if d["on"] in kept]
        for i in kept:
            x, y, z = f["bodies"][i].get("at", [0, 0, 0])
            bodies.append({**f["bodies"][i], "at": [round(x + by, 4), y, z]})
    return form(length, R, bodies, details, WHY)


def ship_stage():
    return joined(SHIP_L, (ship_hull(), BELL_L, [0, 2]), (ship_tiles(), BELL_L, [0, 1]), (ship_flaps(), BELL_L, [0, 1, 2, 3]))


def booster_stage():
    return joined(TANK_L + RING_L, (booster_hull(), 0, [0, 2, 3, 4]), (hot_stage(), TANK_L, [0, 1]), (fin_grid(), FIN_X - FIN_L + 0.55, [0, 1]))


STAGE_FORMS = {"lv-stage-starship-v3": ship_stage, "lv-stage-super-heavy-v3": booster_stage}
STAGE_SIZES = {"lv-stage-super-heavy-v3": (TANK_L + RING_L, R, "the published 72.3 m less the engines below it")}
STAGE_BELLS = {
    "lv-stage-super-heavy-v3": [{"engine": "lv-engine-raptor-3-sl", "count": n, "ring_m": ring, "radius_m": 0.65, "length_m": BELL_L} for n, ring in ((3, 0.85), (10, 2.35), (20, 3.8))],
    "lv-stage-starship-v3": [{"engine": "lv-engine-raptor-3-sl", "count": 3, "ring_m": 1.05, "radius_m": 0.65, "length_m": 1.5}, {"engine": "lv-engine-raptor-3-vac", "count": 3, "ring_m": 3.05, "radius_m": 1.15, "length_m": 1.5}],
}


# --- Designs -----------------------------------------------------------------------------------------------------------
def ring_of(key, part, on, n, ring_m, start=0.0):
    return [{"key": f"{key}-{i + 1}", "part": part, "on": on, "place": "behind", "ring_m": ring_m, "clock_deg": round((start + 360 * i / n) % 360, 3), "sym": key, "mass_in": on} for i in range(n)]


def ship(key="ship", **on):
    return [{"key": key, "part": "starship-v3-hull", **on}, *ring_of(f"{key}-sea", "raptor-3-sea", key, 3, 1.05), *ring_of(f"{key}-vacuum", "raptor-3-vacuum", key, 3, 3.05, 60.0),
            *({"key": f"{key}-{what}", "part": f"starship-v3-{what}", "on": key, "place": "bay", "mass_in": key} for what in ("tiles", "flaps"))]


def booster(key="booster"):
    return [{"key": key, "part": "super-heavy-v3-hull"}, *ring_of(f"{key}-inner", "raptor-3-sea", key, 3, 0.85), *ring_of(f"{key}-middle", "raptor-3-sea", key, 10, 2.35), *ring_of(f"{key}-outer", "raptor-3-sea", key, 20, 3.8),
            {"key": "ring", "part": "super-heavy-v3-ring", "on": key, "place": "front", "mass_in": key}, {"key": "fins", "part": "super-heavy-v3-fins", "on": key, "place": "front", "sink_m": FIN_SINK, "mass_in": key}]


# How the booster comes home. Its engines, their least push and the lots it lands on are published
# (tests/launch/starship-flight-16.json says where); what it keeps in its tanks, the push it climbs on, how it meets the air
# and the speed at which it goes to 3 engines are ours, chosen so that it is let go and caught at SpaceX's published times.
COMES_HOME = {"keep_t": 420.0, "push": 0.9, "wait_s": 5.0, "takes_s": 249.0, "burn": 13, "land": [{"count": 13, "to_m_s": 50.0}, {"count": 3}], "least_thrust": 0.4,
              "area_m2": round(math.pi * R * R, 1), "cd": 1.7, "nose_radius_m": R, "heat_limit_w_cm2": 100.0, "g_limit": 5.0, "touchdown_m_s": 3.0, "held_m": round(FIN_X - 1.55 + BELL_L, 1)}


def flies_home(rows):
    """The same booster under a ship: it goes back to the tower once it lets go."""
    return [{**rows[0], "comes_home": COMES_HOME}, *rows[1:]]


def is_caught(rows):
    """The ship by itself comes down into the arms of the tower it was stacked by."""
    return [{**rows[0], "caught": {"held_m": round(CATCH_X - 0.27 + BELL_L, 1), "rocket": "starship-v3-stack"}}, *rows[1:]]


def lander():
    """It falls on its belly, steers by rolling, and turns onto its tail as its engines light. The belly's size is worked out
    from the model; how it meets the air is our own estimate, as nobody has published it."""
    push, left = 3 * SEA_N * 350 / 327, 60.0
    return {"name": "Starship V3", "mass_kg": round((DRY + left) * 1000), "area_m2": 500.0, "cd": 1.5, "nose_radius_m": R,
            "engine": {"thrust_n": round(push, 1), "isp_s": 350.0, "vacuum_thrust_n": round(push, 1), "vacuum_isp_s": 350.0, "propellant_kg": left * 1000},
            "heat_limit_w_cm2": 150.0, "g_limit": 6.0, "touchdown_m_s": 3.0, "lift_to_drag": 0.35, "steered": True, "flip": {"s": 6.0, "area_m2": round(math.pi * R * R, 1), "cd": 1.0}}


# A new hull: no stripe, number, soot, knocks or made-up hatches.
NEW = {"bands": [], "number": None, "soot_m": 0, "wear": 0, "fittings": False}


def designs():
    def one(slug, name, about, rows, **k):
        cargo = {"cargo_t": k.pop("cargo_t")} if "cargo_t" in k else {}
        return {"format": "sse.design/1", "id": slug, "name": name, "class": "ship", "about": about, "made": {"build": {"format": "sse.build/1", "name": name, "fuels": [CH4], **cargo, "parts": rows}}, "look": {**NEW, "plate": "steel-bare"}, "year": 2026, **k}
    return [
        one("starship-v3", "Starship V3", "The third Starship as it flew in 2026: 52 m of bare steel, tiled black on its belly, with a slot under its nose that satellites leave by. It comes in belly first and its tower catches it by two fittings under its forward flaps; Ship 42 was the first caught, on 14 November 2026.",
            is_caught(ship()), cargo_t=100.0, lander=lander()),
        one("super-heavy-v3", "Super Heavy V3", "Starship's booster as it flew in 2026: 33 engines, three fixed grid fins, and a hot-staging ring that stays on. It flies back within minutes and its tower catches it by its fins; Booster 23 was the first of this version caught, on 21 December 2026.", booster()),
        one("starship-v3-stack", "Starship V3 on Super Heavy", "The whole rocket, 124 m tall, as it stood on Pad 2 at Starbase. Flight 16, on 21 and 22 December 2026, was the first to bring both its stages home. Stood on a catch tower's pad and launched, its booster flies back to the arms.",
            flies_home(booster()) + ship(on="ring", place="front", sink_m=-BELL_L), cargo_t=48.0),
    ]


# By GCAT's id, and by our own for the rocket stacked on its pad (starship_flights.py).
BY_JCAT = {**{j: "design:starship-v3" for j in ("A11856", "A11929", "S100881", "S101384", "S101777")},
           **{j: "design:super-heavy-v3" for j in ("R86357", "R86611", "R86825", "R86967", "R87133")},
           **{f"starship-flight-{n}-rocket": "design:starship-v3-stack" for n in range(12, 17)}}
