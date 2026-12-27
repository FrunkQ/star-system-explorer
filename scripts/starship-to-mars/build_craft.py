#!/usr/bin/env python3
"""The Starship to Mars craft pack (`store-packs/starship-to-mars-craft/`): SpaceX's published third Starship, a tanker
and a depot, a ship of our own made only for the Mars run, and the base their cargo becomes.

Unofficial. Every outline is ours, drawn from published lengths and widths; no logo, photograph or drawing of SpaceX's
is used. A figure's mark says where it comes from: `cited` is published or in GCAT, `authored` is our own guess.

The recipe maker is For All Mankind's (`scripts/for-all-mankind/build_craft.py`), so both packs build the same way.

Usage: python3 -I scripts/starship-to-mars/build_craft.py [--check]
"""
import math
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "for-all-mankind"))
import build_craft as made  # noqa: E402

ROOT = HERE.parent.parent
OUT = ROOT / "store-packs" / "starship-to-mars-craft"
NS = "fan.starship-to-mars-craft"
VERSION = "0.1.0"
CH4 = "methane-oxygen"

STEEL, DARK, TILE, WHITE, GREY, OCHRE = "#B9BCBE", "#4A4E53", "#1D1E21", "#D9D8D2", "#8A8E8D", "#B8792E"
SPACEX, GCAT, WIKI = "spacex-starship", "gcat", "wikipedia-raptor"

R = 4.5
SHIP_L, BOOSTER_L, BELL_L = 52.1, 72.3, 1.5
BODY_L = SHIP_L - BELL_L
RING_L = 1.9
TANK_L = BOOSTER_L - BELL_L - RING_L

# The published ship, and what we take off or add to make one that never lands on Earth, tonnes.
DRY, TANKFUL = 120.0, 1600.0
OURS_OFF = {"three sea-level engines": 4.6, "flaps and the points a tower catches it by": 9.0}
OURS_ON = {"landing legs": 5.0}
MARS_DRY = round(DRY - sum(OURS_OFF.values()) + sum(OURS_ON.values()), 1)

made.NS = NS
made.OWN = {"ship-body", "mars-ship-body", "depot-body", "booster-body", "hot-stage-ring", "heat-tiles", "flaps", "grid-fins", "cargo-door", "windows", "raptor-3-sea", "raptor-3-vacuum"}


def fig(v, unit, src, why, mark="cited", **k):
    return {"v": round(v, 6), "unit": unit, "src": src, "mark": mark, "why": why, **k}


def nose(length, tip_from, blunt=1.1):
    """The outline of a ship: straight sides, then a pointed arch closed by a round tip, `blunt` metres in radius."""
    n = length - tip_from
    k = n + 1.5  # the arch would come to its point a little beyond the round tip
    rho = (R * R + k * k) / (2 * R)
    out = [[0, 1], [tip_from / length, 1]]
    for left in [n * (1 - i / 9) for i in range(1, 9)] + [0.7, 0.35, 0.12, 0]:
        x = n - left
        arch = math.sqrt(rho * rho - x * x) + R - rho
        tip = math.sqrt(2 * blunt * left - left * left) if left < blunt else blunt
        out.append([round(1 - left / length, 5), round(max(0.02, (min(arch, tip) if left < blunt else arch) / R), 5)])
    out[-1][0] = 1
    return out


SHIP_LINE = nose(BODY_L, 33.5)


def width(line, at):
    for (a0, r0), (a1, r1) in zip(line, line[1:]):
        if a0 <= at <= a1:
            return r0 + (r1 - r0) * (at - a0) / (a1 - a0) if a1 > a0 else r1
    return line[-1][1]


def body(pid, name, length, line, dry, wet, about, more=None):
    lines = ["propellant", "power"]
    return {"id": f"{NS}.{pid}", "name": name, "kind": "stage",
            "figures": {"dry_t": dry, "propellant_t": wet, **(more or {})},
            "points": [{"id": "front", "place": "front", "size_m": 9, "lines": lines, "at": [length, 0, 0], "facing": [1, 0, 0]},
                       {"id": "behind", "place": "behind", "size_m": 9, "lines": lines, "at": [0, 0, 0], "facing": [-1, 0, 0]},
                       {"id": "inside", "place": "bay", "size_m": 9, "lines": lines, "at": [length / 2, 0, 0], "facing": [1, 0, 0]}],
            "shape": {"hint": "lathe", "length_m": length, "radius_m": R, "profile": line, "shape_src": f"ours, to the published length and width: {about}"},
            "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "comes in one size"}, "mix": CH4, "year": 2026, "year_src": "first flown 22 May 2026"}


def fitted(pid, name, kind, solids, area, about, length=BODY_L):
    """Something laid over a body from end to end, drawn in the body's own frame."""
    return {"id": f"{NS}.{pid}", "name": name, "kind": kind, "figures": {"area_m2": fig(area, "m2", "geometry", "worked out from its outline", "derived")},
            "points": [{"id": "on", "place": "bay", "size_m": 9, "lines": [], "at": [length / 2, 0, 0], "facing": [1, 0, 0]}],
            "shape": {"hint": "box", "length_m": length, "radius_m": R, "span_m": 2 * R, "solids": solids, "shape_src": f"ours: {about}"},
            "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "fits the body it lies on"}, "year": 2026, "year_src": "first flown 22 May 2026"}


def tiles():
    """Half the ship round, its belly side, a finger's width proud of the steel."""
    stations = []
    for a, r in SHIP_LINE:
        r = r * 1.012
        ring = [[round(r * math.cos(math.radians(180 + 9 * i)), 5), round(r * math.sin(math.radians(180 + 9 * i)), 5)] for i in range(21)]
        stations.append({"at": a, "corners": ring})
    area = sum(math.pi * R * (r0 + r1) / 2 * (a1 - a0) * BODY_L for (a0, r0), (a1, r1) in zip(SHIP_LINE, SHIP_LINE[1:]))
    return fitted("heat-tiles", "Heat tiles, belly side", "shield", [{"stations": stations}], area, "the belly half of the hull, as the published ship is tiled")


def flaps():
    """Two at the stern and two smaller ones by the nose."""
    def one(side, rows, z, thick=0.05):
        out = []
        for at, root, tip in rows:
            y0, y1 = sorted((side * root, side * tip))
            out.append({"at": round(at, 5), "corners": [[round(y0, 4), z - thick], [round(y1, 4), z - thick], [round(y1, 4), z + thick], [round(y0, 4), z + thick]]})
        return {"stations": out}
    aft = [(0.01, 0.97, 1.92), (0.14, 0.97, 1.92), (0.235, 0.97, 1.12)]
    fore = [(0.70, 0.93, 1.62), (0.76, 0.86, 1.55), (0.85, 0.6, 0.78)]
    area = 2 * R * R * 2 * 0.5 * (0.19 * 0.95 + 0.1 * 0.6) * BODY_L / R
    return fitted("flaps", "Four flaps", "shell", [one(s, rows, z) for s in (1, -1) for rows, z in ((aft, -0.05), (fore, 0.12))], area, "two big flaps at the stern and two small ones by the nose")


def grid_fins(at=0.94, deep_m=0.7, reach_m=4.2, wide_m=3.4, length=TANK_L):
    """Three open grids standing out round the booster's top, the air going through them end to end."""
    def bar(turn, r0, r1, t0, t1):
        c, k = math.cos(math.radians(turn)), math.sin(math.radians(turn))
        ring = [[round((r * c - t * k) / R, 5), round((r * k + t * c) / R, 5)] for r, t in ((r0, t0), (r1, t0), (r1, t1), (r0, t1))]
        return {"stations": [{"at": round(at + d * deep_m / 2 / length, 5), "corners": ring} for d in (-1, 1)]}
    root, half, thin = R * 0.99, wide_m / 2, 0.09
    out = []
    for turn in (0, 90, 180):
        for i in range(5):
            t = -half + wide_m * i / 4
            out.append(bar(turn, root, R + reach_m, t - thin, t + thin))
        for i in range(1, 6):
            r = R + reach_m * i / 5
            out.append(bar(turn, r - thin, r + thin, -half, half))
    return fitted("grid-fins", "Three grid fins", "shell", out, 3 * reach_m * wide_m, "three big fins, as the third version has", length)


def patch(at0, at1, y, tone, z0=0.0):
    """A panel on the ship's back."""
    out = []
    for at in (at0, at1):
        r = width(SHIP_LINE, at) * 1.015
        out.append({"at": at, "corners": [[-y, z0], [y, z0], [y, round(math.sqrt(max(r * r - y * y, 0.01)), 5)], [0.0, round(r, 5)], [-y, round(math.sqrt(max(r * r - y * y, 0.01)), 5)]]})
    return {"tone": tone, "stations": out}


def engine(pid, name, length, radius, sea, vac, isp_sea, isp_vac, thrust_why):
    g = 9.80665e-3
    figures = {"thrust_n": fig(vac, "N", GCAT if sea is None else SPACEX, thrust_why, "cited" if sea is None else "derived"),
               "exhaust_km_s": fig(isp_vac * g, "km s-1", WIKI, f"{isp_vac} s with no air round it; SpaceX has not published the figure for this engine", check="unverified")}
    if sea is not None:
        figures["thrust_sea_n"] = fig(sea, "N", SPACEX, "250 tonnes of push at sea level")
        figures["exhaust_sea_km_s"] = fig(isp_sea * g, "km s-1", WIKI, f"{isp_sea} s at sea level; SpaceX has not published the figure for this engine", check="unverified")
    return {"id": f"{NS}.{pid}", "name": name, "kind": "engine", "figures": figures,
            "points": [{"id": "mount", "place": "front", "size_m": 1.0, "lines": ["propellant", "power"], "at": [length, 0, 0], "facing": [1, 0, 0]}],
            "shape": {"hint": "lathe", "length_m": length, "radius_m": radius, "profile": [[0, 1], [0.86, 0.4], [1, 0.4]], "shape_src": "ours: only the part of the bell that shows below the skirt"},
            "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "comes in one size"}, "mix": CH4, "energy_from": "fuel", "year": 2026, "year_src": "first flown 22 May 2026"}


def parts():
    full = fig(TANKFUL, "t", SPACEX, "the ship's published tankful")
    dry = fig(DRY, "t", GCAT, "GCAT's weight for the third ship with its tanks empty; it varies by ship, and SpaceX has not published one")
    ours = "; ".join([*(f"less {t} t: {w}" for w, t in OURS_OFF.items()), *(f"plus {t} t: {w}" for w, t in OURS_ON.items())])
    ring = {"id": f"{NS}.hot-stage-ring", "name": "Hot-staging ring", "kind": "shell", "figures": {"area_m2": fig(2 * math.pi * R * RING_L, "m2", "geometry", "round the ring", "derived")},
            "points": [{"id": "front", "place": "front", "size_m": 9, "lines": [], "at": [RING_L, 0, 0], "facing": [1, 0, 0]}, {"id": "behind", "place": "behind", "size_m": 9, "lines": [], "at": [0, 0, 0], "facing": [-1, 0, 0]}],
            "shape": {"hint": "lathe", "length_m": RING_L, "radius_m": R, "profile": [[0, 1], [1, 1]], "look": "open", "shape_src": "ours: an open ring, so the ship can light its engines before it lets go"},
            "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "comes in one size"}, "year": 2026, "year_src": "first flown 22 May 2026"}
    return [
        body("ship-body", "Starship V3 hull and tanks", BODY_L, SHIP_LINE, dry, full, "straight sides and a pointed nose"),
        body("mars-ship-body", "Mars-only ship hull and tanks", BODY_L, SHIP_LINE, fig(MARS_DRY, "t", "ours", f"our guess, from the published ship's {DRY:.0f} t: {ours}", "authored"),
             fig(TANKFUL, "t", "ours", "our guess: the same tanks as the published ship", "authored"), "the published ship's hull"),
        body("depot-body", "Depot hull and tanks", BODY_L, SHIP_LINE, fig(100.0, "t", "ours", "our guess: a ship with no tiles, no flaps and no cargo bay, and more insulation", "authored"),
             fig(TANKFUL, "t", "ours", "our guess: one ship's tankful", "authored"), "a ship's hull with nothing on it for coming home"),
        body("booster-body", "Super Heavy V3 hull and tanks", TANK_L, [[0, 1], [1, 1]], fig(220.0, "t", GCAT, "GCAT's weight for the third booster, empty"), fig(3650.0, "t", SPACEX, "the booster's published tankful"), "a plain tube"),
        ring, tiles(), flaps(), grid_fins(),
        fitted("cargo-door", "Cargo door", "shell", [patch(0.62, 0.8, 0.42, "trim")], 60.0, "a door on its back, under the nose"),
        fitted("windows", "Cabin windows", "shell", [patch(a, a + 0.018, 0.3, "dark") for a in (0.74, 0.79, 0.84)], 12.0, "three rows under the nose; the published pictures show a big window, and ours are plain"),
        engine("raptor-3-sea", "Raptor 3, sea level", BELL_L, 0.65, 250e3 * 9.80665, 250e3 * 9.80665 * 350 / 327, 327, 350, "its sea-level push, raised as its exhaust speeds up with no air round it"),
        engine("raptor-3-vacuum", "Raptor 3, vacuum", BELL_L, 1.15, None, 2.5e6, None, 380, "GCAT's figure for the engine with the wide bell"),
    ]


# --- the ships ------------------------------------------------------------------------------------------------------

class Ship(made.Build):
    def cluster(self, key, part, on, n, ring, start=0.0):
        self.around(key, part, on, n, start=start, place="behind", ring_m=ring, mass_in=on, paint=DARK)

    def over(self, key, part, on, paint):
        self.put(key, part, "bay", on, paint=paint, mass_in=on)


def upper(s, key="s1", hull="ship-body", place="front", on=None, sea=3, vac=3, tiles=True, wings=True, cargo=True, cabin=False, paint=STEEL):
    """One ship: its hull, its engines and what is laid over it."""
    s.put(key, hull, place, on, paint=paint)
    s.last = key
    if sea:
        s.cluster(f"{key}-sea", "raptor-3-sea", key, sea, 1.05)
    s.cluster(f"{key}-vacuum", "raptor-3-vacuum", key, vac, 3.05, 60.0 if vac == 3 else 45.0)
    if tiles:
        s.over(f"{key}-tiles", "heat-tiles", key, TILE)
    if wings:
        s.over(f"{key}-flaps", "flaps", key, DARK)
    if cargo:
        s.over(f"{key}-door", "cargo-door", key, GREY)
    if cabin:
        s.over(f"{key}-windows", "windows", key, TILE)
    return s


def booster(s, key="s1"):
    s.put(key, "booster-body", paint=STEEL)
    s.cluster(f"{key}-inner", "raptor-3-sea", key, 3, 0.85)
    s.cluster(f"{key}-middle", "raptor-3-sea", key, 10, 2.35)
    s.cluster(f"{key}-outer", "raptor-3-sea", key, 20, 3.8)
    s.put("ring", "hot-stage-ring", "front", key, paint=DARK, mass_in=key)
    s.over("fins", "grid-fins", key, DARK)
    s.last = "ring"
    return s


def ship(slug, name, about, crew=0, cargo=0.0, year=2026):
    return Ship(slug, name, "ship", year, about, crew, cargo, (CH4,))


def ships():
    v3 = "SpaceX's published third Starship: 52 m of steel, 1,600 t of methane and oxygen, three engines for thick air and three for none."
    out = [
        upper(ship("ship", "Starship V3, cargo", f"{v3} Carries 100 t, comes in belly first, and is caught by its tower.", 0, 100.0)),
        upper(ship("ship-crew", "Starship V3, crew", f"{v3} Fitted out for people. SpaceX says up to 100 in time; the first crews here are our own guess.", 12, 60.0, 2031), cabin=True),
        upper(ship("tanker", "Starship V3 tanker", "The published ship with no cargo bay and no windows: SpaceX has said tankers are much the same ship. It takes up 100 t of spare propellant, passes it on, and comes home to do it again.", 0, 0.0, 2027), cargo=False),
        upper(ship("depot", "Orbital depot", "A ship that stays in orbit as a tank, filled by tankers and emptied by ships going to Mars. SpaceX and NASA have said there will be one; this shape, white and bare, is our guess.", 0, 0.0, 2028), hull="depot-body", tiles=False, wings=False, cargo=False, paint=WHITE),
    ]
    ours = ship("mars-ship", "Mars-only ship (our design)", f"Our own idea of a ship that never lands on Earth: every engine has the wide bell that suits Mars's thin air, and it has legs, and no flaps or catch points. {MARS_DRY:.0f} t empty against {DRY:.0f} t. "
                "Nobody has published such a ship; it is here to show what leaving Earth's landing out would save.", 0, 100.0, 2031)
    upper(ours, hull="mars-ship-body", sea=0, vac=4, wings=False)
    ours.around("leg", "landing-leg", "s1", 6, start=30, along=0.03, L=5.0, R=0.16, mass_in="s1", paint=DARK)
    out.append(ours)
    alone = ship("booster", "Super Heavy V3", "The published booster: 33 engines, 3,650 t of propellant, and back at its pad in minutes, caught in the air by its tower.")
    out.append(booster(alone))
    for slug, name, about, k in (("stack", "Starship V3 on its booster", "The whole rocket, 124 m tall, as it stands on its pad.", {}),
                                 ("tanker-stack", "Tanker on its booster", "A tanker ready to go, as it stands on its pad.", {"cargo": False})):
        s = booster(ship(slug, name, about, 0, 0.0))
        out.append(upper(s, "s2", place="front", on="ring", **k))
    return out


# How each comes down: what it weighs without propellant, what is left for the landing, and how many engines it lands on.
BARE = {"bands": [], "number": None, "soot_m": 0}  # plain steel: no stripe, number or old soot
LANDS = {"ship": (DRY + 100.0, 60.0, 3, "sea"), "ship-crew": (DRY + 60.0, 44.0, 3, "sea"), "tanker": (DRY, 30.0, 3, "sea"), "mars-ship": (MARS_DRY + 100.0, 57.0, 3, "vacuum")}


def lander(name, empty, left, engines, kind):
    """It falls on its belly, steers by rolling, and turns onto its tail as its engines light. The belly's size is worked
    out from the model; how it meets the air is our own estimate, as nobody has published it."""
    thrust, isp = (250e3 * 9.80665 * 350 / 327, 350.0) if kind == "sea" else (2.5e6, 380.0)
    flaps_m2 = 0.0 if kind == "vacuum" else 70.0
    push = engines * thrust
    sea = {"thrust_n": push, "isp_s": isp, "vacuum_thrust_n": push, "vacuum_isp_s": isp}
    return {"name": name, "mass_kg": round((empty + left) * 1000), "area_m2": round(430.0 + flaps_m2, 1), "cd": 1.5, "nose_radius_m": R, "engine": {**{k: round(v, 1) for k, v in sea.items()}, "propellant_kg": left * 1000},
            "heat_limit_w_cm2": 150.0, "g_limit": 6.0, "touchdown_m_s": 3.0, "lift_to_drag": 0.35, "steered": True, "flip": {"s": 6.0, "area_m2": round(math.pi * R * R, 1), "cd": 1.0}}


# --- the base -------------------------------------------------------------------------------------------------------

def base():
    """The first base, a layout of our own: fuel works first, then rooms for people."""
    b = made.Base("arcadia-base", "Arcadia base", "site", 2034, "Our own guess at the first base, on the ice of Arcadia Planitia. It begins as a fuel works with nobody there: SpaceX has published the aim, to make the fuel for the trip home from Mars's own ice and air, but no plan of the place.",
                  52, day="2029-08-15", style="prefab", cover=0.0)
    b.room("works-hub", "room-plant", 0, 0, 0, GREY, why="our layout: where Mars air, water and power meet to make methane and oxygen")
    b.room("pumps", "works-compressors", 5, 0, 0, GREY, why="our layout: draws in and squeezes the thin air")
    b.room("splitter", "works-rack", -3, 0, 0, GREY, why="our layout: splits water and makes methane")
    b.room("well", "works-wellhead", -8, 1, 0, GREY, why="our layout: melts buried ice and pumps it up; 370 t of it for one ship's fuel")
    for i in range(4):
        b.room(f"tank-{i + 1}", "room-tank", 0 + 3 * i, 8, 0, WHITE, why="our layout: liquid oxygen and methane, kept cold")
    for i in range(8):
        b.room(f"reactor-{i + 1}", "room-reactor", 34 + 4 * (i % 4), -14 - 5 * (i // 4), 0, GREY, why="our layout: about 1,000 kW between them, as twenty-five of the 40 kW reactors NASA plans for the Moon would give")
    b.on("2031-08-20")
    b.room("way", "room-passage-4", -3, 9, 0, WHITE, why="our guess: the first people, August 2031")
    b.room("command", "room-command", -6, 9, 90, WHITE)
    b.room("lock", "room-airlock", -3, 13, 0, GREY)
    b.room("quarters-1", "room-quarters", -6, 13, 90, WHITE)
    b.room("mess", "room-mess", -2, 13, 0, WHITE)
    b.room("greenhouse-1", "room-greenhouse", 2, 13, 0, WHITE)
    b.room("lab", "room-lab", 6, 13, 0, WHITE)
    b.room("garage", "room-garage", 10, 13, 0, OCHRE)
    b.on("2034-02-10")
    for i in range(3):
        b.room(f"quarters-{i + 2}", "room-quarters", -10 - 4 * i, 13, 0, WHITE, why="our guess: once the third fleet has landed, early 2034")
        b.room(f"greenhouse-{i + 2}", "room-greenhouse", 2 + 4 * i, 18, 0, WHITE)
    b.room("medbay", "room-medbay", -2, 18, 0, WHITE)
    b.room("workshop", "room-workshop", -6, 18, 0, OCHRE)
    b.fuels = [CH4]
    return b


NOTICE = ("Unofficial and free, made by fans of the idea. Not affiliated with, or endorsed by, SpaceX, NASA or anyone else named. The names belong to their owners. "
          "No SpaceX logos, photographs, video or drawings are used: every model here is our own.")
CREDITS = [
    "Lengths, tankfuls, pushes and loads: SpaceX's own Starship and Mars pages, https://www.spacex.com/vehicles/starship and https://www.spacex.com/humanspaceflight/mars (read 27 Dec 2026; facts only).",
    "Empty weights and the vacuum engine's push: GCAT, Jonathan C. McDowell, https://planet4589.org/space/gcat/ , CC BY 4.0.",
    "Exhaust speeds: as listed by Wikipedia, https://en.wikipedia.org/wiki/SpaceX_Raptor (read 27 Dec 2026); SpaceX has not published them for this engine.",
    "Power and gear to make fuel on Mars: Oleson, Kleinhenz and Johnson 2024, Kiloton Class ISRU Systems for LO2/LCH4 Propellant Production on the Mars Surface, NASA, https://ntrs.nasa.gov/citations/20230017069 .",
]


def build():
    made.sizes()
    site = base()
    designs = [{**s.design(), **({"lander": lander(s.name, *LANDS[s.slug]), "look": BARE} if s.slug in LANDS else {})} for s in ships()]
    designs += [site.design("fuel-works", "Mars fuel works", "The fuel works by itself, before anybody comes: pumps, a well into the ice, tanks and reactors.", "2029-08-15", 2029, 0),
                site.design("arcadia-base-2031", "Arcadia base, 2031", day="2031-08-20", year=2031, crew=12), site.design("arcadia-base-2034", "Arcadia base, 2034", year=2034, crew=52)]
    files = {f"builds/{site.slug}.json": made.dump(own_sources(site.assembly()))}
    pack = {
        "format": "sse.pack/2", "id": NS, "version": VERSION, "kind": ["universe"], "kernel_range": "^0.1", "requires": [], "licence": "CC-BY-4.0",
        "provides": {"other": {
            "about": {"label": "Starship to Mars: craft", "title": "Starship to Mars: craft",
                      "text": "An unofficial pack: the published third Starship and its booster as Shipyard models, with a tanker, an orbital depot, a Mars base that makes its own fuel, and a ship of our own made only for the Mars run, to set beside the real one. "
                              "Load it alone to look inside and fly them, or with the Starship to Mars timeline to see them do it.",
                      "fictional": False, "note": "Written by scripts/starship-to-mars/build_craft.py. A figure marked cited is published; authored is our own guess."},
            "notice": {"text": NOTICE}, "credits": CREDITS, "files": {"builds": "builds/"}, "builds": {"assemblies": sorted(files)},
            "palette": {"parts": parts()}, "designs": designs,
        }},
    }
    return {"pack.json": made.dump(pack), **files}


def own_sources(doc):
    doc["sources"] = {"ours": "Our own guess: nobody has published a plan of the base"}
    for e in doc["elements"]:
        e["src"] = "ours"
        if e["why"].startswith("our layout; the show"):
            e["why"] = "our guess"
    return doc


def main():
    files = build()
    if "--check" in sys.argv:
        held = {p.relative_to(OUT).as_posix() for p in OUT.rglob("*.json")} if OUT.exists() else set()
        if held != set(files) or any((OUT / f).read_text(encoding="utf-8") != t for f, t in files.items()):
            raise SystemExit("stale: run python3 -I scripts/starship-to-mars/build_craft.py")
        return
    for f, t in files.items():
        (OUT / f).parent.mkdir(parents=True, exist_ok=True)
        (OUT / f).write_text(t, encoding="utf-8")


if __name__ == "__main__":
    main()
