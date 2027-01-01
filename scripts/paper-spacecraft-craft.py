"""The 3D half of the Paper spacecraft pack: engine parts for the Shipyard, and the study ships built from them.

Read by scripts/build-paper-spacecraft.py (which holds every study's figures) through `parts(...)` and `designs()`.
Each engine is one part with its study's push and exhaust, drawn from its study's own description; where the study gives
no size or mass, the figure says it is ours. Each ship follows its study's layout, measured off the study's own drawings.
"""
import importlib.util
import math
from pathlib import Path

HERE = Path(__file__).resolve().parent


def _load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


kit = _load("paper_ship_kit", HERE / "build-mothership-ships.py")
fk = _load("paper_form_kit", HERE / "spaceflight" / "form_kit.py")
hull, rods, around, form, band, bell = fk.hull, fk.rods, fk.around, fk.form, fk.band, fk.bell

NS = "sse.paper-spacecraft"
G0 = 9.80665
WHITE, GREY, DARK, STEEL, GOLD, BLACK, SILVER = "#D8D6CD", "#8A8D8E", "#3A3D41", "#9A9C9C", "foil-gold", "radiator-black", "foil-silver"
GILT, ASH = "#B4893A", "#6C6E70"  # radiators: the studies draw the hot ones gold, or grey
COPPER, ORANGE, GREEN, RED, TANK = "#A5653C", "#B8622A", "#4E6B52", "#96352B", "#CFCCC2"


# ---- What a part is written with ----------------------------------------------------------------------------------

def cited(v, unit, src, why=None):
    return {"v": v, "unit": unit, "src": src, "mark": "cited", "check": "unverified", **({"why": why} if why else {})}


def derived(v, unit, src, why):
    return {"v": v, "unit": unit, "src": src, "mark": "derived", "check": "unverified", "why": why}


def ours(v, unit, why):
    return {"v": v, "unit": unit, "src": "pack choice", "mark": "authored", "why": "ours: " + why}


def rad(d):
    return math.radians(d)


def at(x, r, clock):
    """A point `r` out from the axis at a clock (0 up, 90 to +y)."""
    return [round(x, 3), round(r * math.sin(rad(clock)), 3), round(r * math.cos(rad(clock)), 3)]


def cage(n, hoops, spars, rod_m, **kw):
    """Hoops round the axis and spars along it, as one slice repeated `n` times. A hoop is (x, r, thickness); a spar is a
    list of (x, r) and its thickness."""
    step = 360 / n
    out = [[at(x, r, 0), at(x, r, step), *t] for x, r, *t in hoops]
    for line, *t in spars:
        out += [[at(*line[i], 0), at(*line[i + 1], 0), *t] for i in range(len(line) - 1)]
    return rods(out, rod_m, array=[around(n)], **kw)


def outline_volume(L, R, profile):
    """A turned outline's volume, m3."""
    v = 0.0
    for (a, p), (b, q) in zip(profile, profile[1:]):
        v += (b - a) * (p * p + p * q + q * q) / 3
    return round(math.pi * R * R * L * v, 3)


def lathe(L, R, profile, src):
    return {"hint": "lathe", "length_m": L, "radius_m": R, "profile": profile, "look": "outline", "shape_src": src}


def ends(L, wide, lines, front=True, behind=True):
    out = []
    if front:
        out.append({"id": "front", "place": "front", "size_m": wide, "lines": lines, "at": [L, 0, 0], "facing": [1, 0, 0]})
    if behind:
        out.append({"id": "behind", "place": "behind", "size_m": wide, "lines": lines, "at": [0, 0, 0], "facing": [-1, 0, 0]})
    return out


def ports(L, R, wide, lines, n=4):
    out = []
    for i in range(n):
        c = 360 * i / n
        out.append({"id": f"port{i + 1}", "place": "port", "size_m": wide, "lines": lines, "at": at(L / 2, R, c), "facing": [0, round(math.sin(rad(c)), 9), round(math.cos(rad(c)), 9)]})
    return out


FEED = ["propellant", "power"]
ONE_SIZE = {"law": "fixed", "stretch": False, "widen": False, "src": "the study's one size"}


def engine(id, name, L, R, profile, shape_src, figures, mix, form_, where, year, year_src, carries=(), energy="fuel", rules=(), scale=None, mount=3.0, to_read=(), core_kg=None):
    return {
        "id": id, "name": name, "kind": "engine", "figures": figures,
        "points": ends(L, mount, FEED),
        "shape": lathe(L, R, profile, shape_src), "scale": scale or ONE_SIZE,
        "mix": mix, **({"carries": list(carries)} if carries else {}), "energy_from": energy,
        **({"holds": {"of": mix, "kg": core_kg}} if core_kg else {}),  # a solid core is loaded once and stays in
        **({"to_read": list(to_read)} if to_read else {}), "rules": list(rules), "where": where,
        "year": year, "year_src": year_src, "form": form_,
    }


def away(v, why, src="pack choice"):
    return {"kind": "keep_away", "v": v, "why": why, "src": src}


def sheds(v, why, src):
    return {"kind": "radiator_area", "v": v, "why": why, "src": src}


# ---- The engines ---------------------------------------------------------------------------------------------------

def discovery_drive(E):
    e = E["paper.discovery-ii-jupiter"]
    L, R = 24.0, 6.3
    vessel = hull([(8.4, 1.9), (9.6, 3.9), (11.6, 5.0), (16, 5.3), (20.4, 5.0), (22.2, 3.9), (23.2, 2.1)], curved=True, material="gunmetal", colour="#7c8186")
    coils = cage(12, [(12, 6.05, .2), (20, 6.05, .2), (16, 6.25, .26)], [[[(8.7, 1.5), (9.0, 4.1), (11.1, 5.7), (16, 6.0), (20.9, 5.7), (22.8, 4.1), (23.1, 1.5)], .34]], .3, material="copper", colour="#9c5f3a")
    nozzle = cage(12, [(.35, 4.6, .34), (2.3, 3.7, .32), (4.2, 3.0, .3), (6.0, 2.45, .3), (7.6, 2.1, .3)], [[[(0.1, 4.75), (4.2, 3.1), (8.6, 2.05)], .1]], .3, material="gunmetal", colour="#53585d")
    throat = hull([(3.4, 2.3), (6.0, 1.7), (8.6, 1.5)], ends=["open", "dark-opening"], curved=True, material="drive-metal")
    centre = hull([(22.6, 1.5), (24, 1.5)], material="gunmetal", colour="#6b7075")
    beams = hull([(0, .42), (1.7, .42), (1.75, .28), (3.0, .28)], at=at(14.4, 5.2, 15), aim=[0, round(math.sin(rad(15)), 4), round(math.cos(rad(15)), 4)], array=[around(4)], material="paint-white")
    f = form(L, R, [vessel, coils, nozzle, throat, centre, beams], [band(0, 14.6, 17.4, colour="#a7abad"), band(0, 10.4, 10.9, colour="#4b4f54"), band(0, 21.1, 21.6, colour="#4b4f54")],
             why="a small fat torus reactor caged in its coils, and a magnetic nozzle behind, as NASA's drawing of the ship labels them")
    return engine("spherical-torus-fusion-drive", "Spherical torus fusion drive (Discovery II)", L, R,
                  [[0, .74], [.18, .5], [.35, .3], [.4, .62], [.48, .82], [.67, .86], [.85, .82], [.93, .62], [1, .25]], "24 m of engine on the study's side view; its width is ours, from the drawing",
                  {"thrust_n": derived(e["thrust_n"], "N", "williams2005", "6,250 pounds of push, geared for Jupiter; the same engine geared for Saturn pushes 4,690 at 463 km/s"),
                   "exhaust_km_s": derived(e["exhaust_km_s"], "km s-1", "williams2005", "35,435 s"),
                   "mass_t": cited(310.0, "t", "williams2005", "the fusion reactor line of its mass table"),
                   "plant_w_per_kg": cited(8620.0, "W kg-1", "williams2005", "8.62 kW for each kilogram")},
                  "deuterium-helium-3", f,
                  {"light": "a thin blue-white plume carrying 4.8 GW", "heat": "to the radiators", "momentum": "pushes on its own exhaust", "energy": "deuterium and helium-3 fused in a small torus, heating hydrogen"},
                  2300, "ours: a future in which fusion ships are ordinary", carries=["hydrogen"], mount=7.0,
                  rules=[away(100, "neutrons and X-rays from the burn: the study puts the crew at the far end of a 240 m ship")])


def mtf_drive(E):
    e = E["paper.hope-mtf"]
    L, R = 5.2, 6.5
    cone = cage(20, [(0.1, 6.5, .16), (1.3, 5.75, .1), (2.5, 4.85, .1), (3.6, 3.75, .1), (4.5, 2.5, .14)], [[[(0, 6.5), (2.5, 4.85), (4.5, 2.5), (5.0, 1.5)], .1]], .1, material="truss-metal", colour="#a4a7a8")
    skin = hull([(0.25, 6.2), (1.3, 5.55), (2.5, 4.65), (3.6, 3.55), (4.5, 2.3)], ends=["open", "open"], material="carbon-composite", colour="#2f3338")
    coil = cage(20, [(0.55, 6.62), (1.05, 6.28), (1.9, 5.65), (2.3, 5.35), (3.1, 4.6), (3.5, 4.2), (4.1, 3.4), (4.45, 2.9)], [], .17, material="copper", colour="#a9683f")

    def guns(x, r, n, start, lean):
        c = start
        aim = [-round(math.sin(rad(lean)), 4), -round(math.cos(rad(lean)) * math.sin(rad(c)), 4), -round(math.cos(rad(lean)) * math.cos(rad(c)), 4)]
        return hull([(0, .13), (1.4, .13)], at=at(x, r, c), aim=aim, array=[around(n)], material="paint-white", colour="#c9c7bd")

    head = hull([(4.35, 1.9), (4.7, 1.9), (4.75, 1.35), (5.2, 1.35)], material="gunmetal", colour="#767b80")
    pinch = hull([(0, .32), (2.4, .32)], at=[4.55, 0, 1.7], aim=[-.1, 0, .995], array=[around(2)], material="foil-gold")
    f = form(L, R, [cone, skin, coil, head, guns(3.35, 5.0, 12, 15, 35), guns(1.75, 6.55, 24, 7.5, 25), guns(.75, 7.2, 12, 15, 20), pinch],
             why="the study's thrust cone: an open dish of twenty splines and stiffening rings, eight thrust coils, 48 plasma guns in three rings and two guns that start the target")
    return engine("magnetised-target-fusion-drive", "Magnetised target fusion drive (HOPE)", L, R,
                  [[0, 1], [.25, .885], [.48, .746], [.69, .577], [.86, .385], [.96, .3], [1, .22]], "13 m across its open end and 5.2 m deep, from the study's drawings",
                  {"thrust_n": derived(e["thrust_n"], "N", "adams2003-callisto", "twice its 2.071 GW jet over its exhaust speed: the paper gives no push"),
                   "exhaust_km_s": derived(e["exhaust_km_s"], "km s-1", "adams2003-callisto", "77,000 s"),
                   "mass_t": derived(round(2.071e6 * 0.0193 / 1000, 1), "t", "adams2003-callisto", "0.0193 kg for each kilowatt of its 2.071 GW jet")},
                  "deuterium-helium-3", f,
                  {"light": "a quick run of bright flashes", "heat": "to the radiators, most of it at 1,250 K", "momentum": "each burst pushes on the cone's magnets", "energy": "deuterium and helium-3 squeezed by 48 plasma jets until they fuse"},
                  2300, "ours: a future in which fusion ships are ordinary", carries=["hydrogen"], mount=3.0,
                  rules=[away(100, "neutrons and X-rays from each burst"), sheds(1417.5, "the study's hot radiator: 176.5 MW at 1,250 K", "adams2003-callisto")])


def mpd_pod(E):
    e = E["paper.hope-mpd"]
    L, R = 2.6, 1.5
    f = form(L, R, [
        hull([(1.5, 1.5), (2.45, 1.5), (2.6, 1.2)], sides=6, material="blanket-white"),
        hull([(0, .5), (.12, .47), (.5, .31), (1.5, .28)], at=[0, 0, .86], array=[around(5)], ends=["open", "dark-opening"], curved=True, material="steel-bare", colour="#8d8782"),
        hull([(.55, .43), (1.35, .43)], at=[0, 0, .86], array=[around(5)], material="copper", colour="#a9683f"),
        hull([(.35, .06), (1.5, .1)], at=[0, 0, .86], array=[around(5)], material="steel-bare"),
        rods([[at(1.5, .3, 0), at(.9, .3, 0)], [at(.9, .3, 0), at(.9, .5, 0)]], .05, array=[around(5)], material="truss-metal"),
        hull([(1.9, [.32, .22]), (2.4, [.32, .22])], at=[0, 0, 1.36], array=[around(6)], material="paint-white"),
    ], [band(0, 1.5, 1.62, colour="#33363a")], why="five plasma thrusters in one pod, each a wide cup round a central rod with its magnet coil outside")
    return engine("mpd-thruster-pod", "Plasma thruster pod, 18.5 MW (HOPE)", L, R,
                  [[0, .9], [.55, .9], [.58, 1], [.94, 1], [1, .8]], "ours: the study gives no size for the thrusters alone",
                  {"thrust_n": derived(float(f"{e['thrust_n'] / 2:.5g}"), "N", "adams2003-callisto", "half the ship's push: twice 12 MW of jet over its exhaust speed"),
                   "exhaust_km_s": derived(e["exhaust_km_s"], "km s-1", "adams2003-callisto", "8,000 s"),
                   "electric_draw_w": derived(e["electric_w"] / 2, "W", "adams2003-callisto", "half of the ship's 37 MW"),
                   "mass_t": ours(5.0, "t", "the study weighs the power plant and the thrusters together")},
                  "hydrogen", f,
                  {"light": "a pink glow of hydrogen plasma", "heat": "a third of what it draws goes to the radiators", "momentum": "pushes on its own exhaust", "energy": "electricity from the ship's plant"},
                  2100, "ours: when ships carry megawatts of electricity", energy="electric", mount=1.5)


def longshot_drive(E):
    e = E["paper.longshot-icf"]
    L, R = 11.0, 6.0
    f = form(L, R, [
        hull([(0, 5.75), (1.4, 5.7), (3.2, 5.2), (4.9, 4.1), (6.1, 2.5), (6.5, .7)], curved=True, ends=["open", None], material="steel-bare", colour="#8f9294"),
        cage(24, [(.5, 5.95, .3), (2.2, 5.75, .24), (3.9, 5.05, .24), (5.3, 3.75, .24)], [], .26, material="copper", colour="#a9683f"),
        cage(12, [], [[[(0.5, 5.95), (3.9, 5.05), (7.4, 2.4), (9.2, 1.5)], .12]], .12, material="truss-metal"),
        hull([(6.4, .9), (7.2, 1.7), (9.3, 1.7), (9.6, 1.4), (11, 1.4)], material="gunmetal", colour="#777c80"),
        hull([(0, .34), (2.6, .34), (2.7, .2), (3.4, .2)], at=at(7.6, 3.4, 30), aim=[-.86, round(-.51 * math.sin(rad(30)), 4), round(-.51 * math.cos(rad(30)), 4)], array=[around(6)], material="paint-white"),
        hull([(6.9, 4.3), (7.0, 4.4), (7.1, 4.3)], material="foil-gold"),
    ], [band(3, 7.7, 8.1, colour="#c3a24a"), band(3, 8.6, 8.8, colour="#33363a")],
        why="a pulse chamber after Daedalus's, which the study says it follows: a thin bowl inside four field coils, six beam guns and a pellet gun on the axis")
    return engine("pellet-fusion-drive", "Pellet fusion pulse drive (Longshot)", L, R,
                  [[0, .97], [.13, .96], [.29, .88], [.45, .7], [.55, .44], [.63, .73], [.65, .73], [.66, .29], [.85, .29], [1, .24]], "ours: the study describes the chamber and gives no size",
                  {"thrust_n": cited(e["thrust_n"], "N", "beals1988", "read from a poor scan of its tank-sizing appendix"),
                   "exhaust_km_s": derived(e["exhaust_km_s"], "km s-1", "beals1988", "1,020,000 s"),
                   "mass_t": ours(30.0, "t", "what is left for it in the study's 132 t of dry ship; the scan's own table is unreadable")},
                  "deuterium-helium-3", f,
                  {"light": "a flicker of small blue-white blasts", "heat": "most leaves with each blast", "momentum": "each blast pushes on the bowl's magnetic field", "energy": "pellets of deuterium and helium-3 lit by electron beams"},
                  2300, "ours: a future in which fusion ships are ordinary", mount=3.0, rules=[away(100, "neutrons and X-rays from each blast")])


def daedalus_drive():
    L, R = 26.0, 20.0
    f = form(L, R, [
        hull([(0, 20), (3.5, 19.6), (8, 17.6), (12, 14.4), (15.5, 9.8), (17.4, 5.2), (18, 1.4)], curved=True, ends=["open", None], material="steel-bare", colour="#96999a"),
        cage(24, [(1.2, 20.3, .75), (6.5, 19.0, .6), (11.4, 15.6, .6), (15.3, 10.8, .6)], [], .6, material="copper", colour="#a9683f"),
        cage(12, [], [[[(1.2, 20.3), (6.5, 19.0), (13, 14.6), (20.5, 6.2), (23.5, 4.2)], .3]], .3, material="truss-metal"),
        hull([(17.8, 2.2), (19.4, 5.0), (22.8, 5.0), (23.6, 4.0), (26, 4.0)], material="gunmetal", colour="#777c80"),
        hull([(0, .85), (6.5, .85), (6.8, .5), (8.4, .5)], at=at(20.6, 9.6, 15), aim=[-.86, round(-.51 * math.sin(rad(15)), 4), round(-.51 * math.cos(rad(15)), 4)], array=[around(12)], material="paint-white"),
    ], [band(3, 20.0, 20.6, colour="#c3a24a"), band(3, 22.0, 22.4, colour="#33363a"), {"kind": "rib", "on": 0, "from": 1.0, "to": 17.0, "n": 16, "high_m": .12, "wide_m": .2, "along": True, "material": "steel-bare"}],
        why="the second stage's bell, 40 m across: a thin bowl inside field coils, with beam guns round its waist")
    return engine("daedalus-pulse-drive", "Daedalus fusion pulse drive (second stage)", L, R,
                  [[0, 1], [.13, .98], [.31, .88], [.46, .72], [.6, .49], [.67, .26], [.75, .3], [.79, .3], [.9, .21], [1, .2]], "its bell is 40 m across; its length is ours",
                  {"thrust_n": cited(663000.0, "N", "wiki-daedalus", "the second stage"),
                   "exhaust_km_s": cited(9210.0, "km s-1", "wiki-daedalus", "the second stage"),
                   "mass_t": ours(300.0, "t", "a share of the 980 t that stage weighs empty")},
                  "deuterium-helium-3", f,
                  {"light": "250 small blasts a second, brighter than a star seen from near it", "heat": "most leaves with each blast", "momentum": "each blast pushes on the bowl's magnetic field", "energy": "pellets of deuterium and helium-3 lit by electron beams"},
                  2300, "ours: a future in which fusion ships are ordinary", mount=8.0, rules=[away(500, "neutrons and X-rays from each blast")])


def orion_drive(E):
    e = E["paper.orion-10m"]
    L, R = 21.3, 5.03
    f = form(L, R, [
        hull([(0, 4.7), (.12, 5.03), (.42, 5.03), (.5, 4.6)], material="steel-bare", colour="#85827c"),
        hull([(.45, 4.1), (3.35, 4.1), (3.4, 4.7), (3.75, 4.7), (3.8, 2.0)], material="drive-metal", colour="#55585b"),
        {"family": "ring", "r": 4.45, "tube": [.2, .4], "at": [.85, 0, 0], "array": [{"n": 6, "step": [.47, 0, 0]}], "material": "paint-aluminium", "colour": "#a9aaa6"},
        hull([(3.7, .3), (6.1, .3), (6.12, .52), (9.8, .52)], at=[0, 0, 3.35], array=[around(6)], material="chrome", colour="#b9bcbd"),
        hull([(.1, .62), (9.6, .62)], material="gunmetal"),
        hull([(9.0, 3.9), (9.4, 5.0), (17.6, 5.0), (19.9, 3.6), (21.3, 3.6)], material="paint-smooth", colour="#c9c7bf"),
        rods([[at(9.1, 2.2, 30), at(6.9, 1.2, 30)], [at(9.1, 3.6, 30), at(7.6, 3.35, 0)]], .12, array=[around(6)], material="truss-metal"),
        hull([(10.6, [.55, .16]), (16.6, [.55, .16])], at=[0, 0, 5.05], array=[around(6)], material="paint-aluminium"),
    ], [band(5, 9.4, 10.0, colour="#4a4d50"), band(5, 17.3, 17.65, colour="#4a4d50"), {"kind": "rib", "on": 5, "from": 11.2, "to": 16.4, "n": 5, "high_m": .07, "wide_m": .16, "colour": "#a7a69f"}, band(5, 13.4, 14.2, clock=[24, 36], colour="#9c3329"), band(5, 13.4, 14.2, clock=[204, 216], colour="#9c3329")],
        why="General Atomic's 10 m module: the plate, a stack of gas-filled rings behind it, six long pistons, the tube the charges are fired down and the drum that stores and throws them")
    return engine("nuclear-pulse-drive-10m", "Nuclear pulse drive, 10 m plate (Orion)", L, R,
                  [[0, 1], [.02, 1], [.18, .92], [.19, .8], [.42, .78], [.44, 1], [.83, 1], [.93, .72], [1, .72]], "33 ft across and 70 ft long, from General Atomic's drawings",
                  {"thrust_n": derived(e["thrust_n"], "N", "ga5009-3", "0.3 g on the 599 t Mars ship at the start of its burn; the reports give no average push"),
                   "exhaust_km_s": derived(e["exhaust_km_s"], "km s-1", "ga4891", "1,800 s, the low end of its 1,800 to 2,500"),
                   "mass_t": derived(e["mass_t"], "t", "nance1964", "200,000 lb")},
                  "pulse-units", f,
                  {"light": "a small nuclear flash about once a second", "heat": "an oiled plate that each blast touches for less than a thousandth of a second", "momentum": "each blast pushes on the plate, and two sets of springs hand it on gently", "energy": "small shaped nuclear charges"},
                  1975, "within the reach of 1960s engineering in General Atomic's view", mount=7.0,
                  rules=[{"kind": "pusher_plate", "v": 10.0, "why": "nothing may stand behind the plate", "src": "ga4891"}, away(25, "gamma rays from each charge; its crew ride out burns in a shelter", "ga4891")])


def bells(L, R, throat, chamber, **kw):
    return bell(L, R, throat, kw.pop("material", "paint-aluminium"), chamber=chamber, **kw)


def pewee(E):
    e = E["paper.pewee-25klbf"]
    L, R = 7.0, 0.95
    b, d = bells(3.9, .94, .17, 0.0, skirt=(2.0, "#57504c"), colour="#8d8782")
    f = form(L, R, [b,
        hull([(3.7, .24), (4.05, .6), (4.15, .66), (5.45, .66), (5.6, .52), (5.8, .4)], material="steel-bare", colour="#a3a5a6"),
        hull([(5.6, .62), (5.95, .62)], material="gunmetal", colour="#5d6266"),
        hull([(0, .15), (.6, .15)], at=[5.85, 0, .42], array=[around(2)], material="paint-aluminium"),
        rods([[at(5.5, .62, 0), at(7.0, .82, 30)], [at(5.5, .62, 60), at(7.0, .82, 30)], [at(7.0, .82, 30), at(7.0, .82, 90)]], .035, array=[around(6)], material="truss-metal"),
        rods([[[6.1, .0, .42], [6.1, .5, .3]], [[6.1, .5, .3], [4.0, .72, .1]], [[4.0, .72, .1], [2.9, .62, .05]], [[6.4, .0, .3], [7.0, 0, 0]]], .055, array=[around(2)], material="steel-bare"),
        cage(12, [(3.0, .5, .045), (2.0, .7, .045)], [], .04, material="steel-bare"),
        hull([(4.3, .055), (5.7, .055)], at=[0, 0, .69], array=[around(12)], material="gunmetal"),
    ], d, why="a small solid-core engine: reactor drum with its control drums round it, a shadow shield on top, two pumps, and a long bell whose skirt is bare carbon")
    return engine("nuclear-thermal-engine-25k", "Nuclear thermal engine, 25,000 lbf (Pewee class)", L, R,
                  [[0, 1], [.15, .87], [.3, .67], [.45, .4], [.53, .26], [.59, .7], [.78, .7], [.84, .65], [.86, .5], [1, .86]], "ours: about the size the Mars studies draw it",
                  {"thrust_n": derived(e["thrust_n"], "N", "borowski2009", "25,000 pounds of push"),
                   "exhaust_km_s": derived(e["exhaust_km_s"], "km s-1", "borowski2009", "900 s"),
                   "mass_t": derived(round(e["thrust_n"] / (3.43 * G0) / 1000, 2), "t", "borowski2009", "it pushes about 3.43 times its own weight")},
                  "uranium-235", f,
                  {"light": "almost none: clear hot hydrogen", "heat": "its hydrogen cools it on the way in and carries the heat out", "momentum": "pushes on its own exhaust", "energy": "a solid uranium reactor"},
                  2035, "ours: the Mars studies fly it in the 2030s", carries=["hydrogen"], mount=2.0, core_kg=36.0, rules=[away(40, "gamma rays and neutrons while it runs: a shadow shield and a long tank of hydrogen stand between it and the crew")])


def nerva():
    L, R = 6.9, 1.295
    b, d = bells(2.6, .72, .2, 0.0, colour="#958d86")
    f = form(L, R, [b,
        hull([(2.5, .3), (2.8, .95), (2.95, 1.05), (4.9, 1.05), (5.1, .85), (5.25, .6)], material="paint-aluminium", colour="#b1b3b2"),
        hull([(5.2, .8), (5.5, .8)], material="gunmetal", colour="#5d6266"),
        {"family": "hull", "stations": [{"x": 0, "r": 0}, {"x": .08, "r": .22}, {"x": .35, "r": .34}, {"x": .62, "r": .22}, {"x": .7, "r": 0}], "curved": True, "at": [5.55, 0, .78], "array": [around(2)], "material": "foil-silver"},
        rods([[at(5.0, .95, 0), at(6.9, 1.2, 30)], [at(5.0, .95, 60), at(6.9, 1.2, 30)], [at(6.9, 1.2, 30), at(6.9, 1.2, 90)], [at(5.9, 1.08, 15), at(5.9, 1.08, 75)]], .045, array=[around(6)], material="truss-metal"),
        rods([[[6.2, 0, 0], [6.2, .85, .0]], [[6.2, .85, .0], [5.3, 1.2, .0]], [[5.3, 1.2, .0], [2.9, 1.2, .0]], [[2.9, 1.2, .0], [1.9, .6, .0]]], .075, array=[around(2)], material="steel-bare"),
        hull([(0, .2), (.55, .2), (.6, .12), (.9, .12)], at=[5.9, 0, 0], material="steel-bare"),
        hull([(4.85, .07), (5.6, .07)], at=[0, 0, .92], array=[around(12)], material="gunmetal", colour="#87603f"),
    ], [*d, band(1, 3.5, 3.6, colour="#4c5054"), band(1, 4.3, 4.4, colour="#4c5054")], why="the engine tested in Nevada in 1969: pressure drum, twelve control-drum drives on its head, one turbopump under a thrust frame")
    return engine("nerva-xe-engine", "NERVA XE Prime nuclear engine (ground tested 1969)", L, R,
                  [[0, .56], [.2, .4], [.36, .16], [.41, .75], [.43, .82], [.71, .82], [.76, .62], [.8, .62], [.82, .7], [1, .95]], "6.9 m long and 2.59 m across",
                  {"thrust_n": cited(246663.0, "N", "wiki-nerva", "the push it was designed for"),
                   "exhaust_km_s": derived(round(710 * G0 / 1000, 3), "km s-1", "wiki-nerva", "710 s, as built for the test stand; a flight engine was to reach 825 or more"),
                   "mass_t": cited(18.144, "t", "wiki-nerva")},
                  "uranium-235", f,
                  {"light": "almost none: clear hot hydrogen", "heat": "its hydrogen cools it on the way in and carries the heat out", "momentum": "pushes on its own exhaust", "energy": "a solid uranium reactor of 1,100 MW"},
                  1969, "the year it ran", carries=["hydrogen"], mount=2.4, core_kg=170.0, rules=[away(60, "gamma rays and neutrons while it runs")])


def ffre(E):
    e = E["paper.ffre"]
    L, R = 12.4, 3.4
    f = form(L, R, [
        cage(12, [(.2, 3.3, .2), (2.4, 2.75, .16), (4.6, 2.3, .16), (6.8, 2.0, .16), (8.9, 1.9, .2)], [[[(0.1, 3.3), (2.4, 2.75), (4.6, 2.3), (6.8, 2.0), (9.0, 1.9)], .08]], .12, material="truss-metal", colour="#a4a7a8"),
        cage(24, [(9.35, 2.95), (10.2, 2.98), (11.05, 2.98), (11.9, 2.95)], [], .18, material="copper", colour="#a9683f"),
        hull([(8.95, 2.5), (9.05, 2.85), (11.95, 2.85), (12.05, 2.5)], ends=["dark-opening", None], material="gunmetal", colour="#7b8085"),
        hull([(9.0, .16), (12.0, .16)], at=[0, 0, 3.12], array=[around(8)], material="paint-white"),
        hull([(12.0, 1.7), (12.4, 1.7)], material="gunmetal"),
        hull([(0, .3), (1.0, .3), (1.05, .18), (1.5, .18)], at=at(11.0, 2.8, 22.5), aim=[0, round(math.sin(rad(22.5)), 4), round(math.cos(rad(22.5)), 4)], array=[around(4)], material="foil-gold"),
    ], [band(2, 10.4, 10.85, colour="#b89a45")], why="the study's engine: a drum 5.7 m across and 3 m long with its magnets round it, and an open cage of magnets behind that steers the fragments")
    return engine("fission-fragment-engine", "Fission fragment engine", L, R,
                  [[0, .97], [.19, .81], [.37, .68], [.55, .59], [.72, .56], [.73, .84], [.97, .84], [.975, .5], [1, .5]], "the drum is the study's 5.7 m by 3 m; the cage is measured from its picture",
                  {"thrust_n": derived(e["thrust_n"], "N", "werka2012", "10 pounds of push"),
                   "exhaust_km_s": derived(e["exhaust_km_s"], "km s-1", "werka2012", "527,000 s"),
                   "mass_t": cited(113.4, "t", "werka2012", "with its growth allowance")},
                  "uranium-235", f,
                  {"light": "a faint violet beam", "heat": "nine tenths of what it makes: 700 MW to glowing radiators", "momentum": "pushes on the pieces of split atoms it throws", "energy": "uranium dust splitting in a magnetic bottle"},
                  2100, "ours", mount=3.4, rules=[away(80, "gamma rays and neutrons while it runs"), sheds(1954.0, "the study's hot radiator: 699 MW at 1,350 K", "werka2012")])


def light_bulb(E):
    e = E["paper.nuclear-light-bulb"]
    L, R = 8.4, 2.1
    # Five stations each: there are seven, and the nine of a big bell would spend the part's whole budget of triangles.
    b = hull([(0, .56), (.35, .5), (.8, .39), (1.35, .24), (1.75, .12)], ends=["open", "open"], material="paint-aluminium", colour="#8d8782")
    f = form(L, R, [
        {**b, "at": [0, 0, 1.25], "array": [around(6)]}, b,
        hull([(1.6, 1.75), (1.8, 2.0), (6.6, 2.0), (6.9, 1.7), (7.15, 1.1)], material="steel-bare", colour="#a9acad"),
        hull([(1.9, .2), (6.5, .2)], at=[0, 0, 2.02], array=[around(12)], material="gunmetal", colour="#696f74"),
        {"family": "ring", "r": 2.03, "tube": [.16, .12], "at": [2.3, 0, 0], "array": [{"n": 3, "step": [1.95, 0, 0]}], "material": "paint-white"},
        hull([(0, .27), (.85, .27), (.9, .17), (1.1, .17)], at=[7.1, 0, 1.05], array=[around(3, 120)], material="paint-aluminium"),
        rods([[at(6.8, 1.75, 0), at(8.4, 1.25, 30)], [at(6.8, 1.75, 60), at(8.4, 1.25, 30)], [at(8.4, 1.25, 30), at(8.4, 1.25, 90)]], .07, array=[around(6)], material="truss-metal"),
        hull([(3.0, .07), (6.2, .07)], at=[0, 0, 2.03], roll_deg=15, array=[around(12)], material="glass-clear", colour="#9fd0e6"),
    ], [band(2, 2.5, 6.3, colour="#8e9294")], why="seven quartz bulbs side by side in one pressure drum, each with its own small bell")
    return engine("nuclear-light-bulb-engine", "Nuclear light bulb (closed gas core)", L, R,
                  [[0, .86], [.18, .74], [.2, .94], [.22, .97], [.78, .97], [.83, .8], [.86, .55], [1, .6]], "ours: a drum for seven bulbs with their moderator",
                  {"thrust_n": derived(e["thrust_n"], "N", "mclafferty1968", "92,000 pounds of push"),
                   "exhaust_km_s": derived(e["exhaust_km_s"], "km s-1", "mclafferty1968", "1,870 s"),
                   "mass_t": derived(e["mass_t"], "t", "mclafferty1968", "70,000 lb")},
                  "uranium-235", f,
                  {"light": "a bright pale plume of hydrogen", "heat": "its hydrogen cools the walls on the way in and carries the heat out", "momentum": "pushes on its own exhaust", "energy": "uranium burning as a glowing gas behind clear quartz, so none of it leaves"},
                  2100, "ours", carries=["hydrogen"], mount=3.0, rules=[away(60, "gamma rays and neutrons while it runs")])


def open_gas_core(E):
    e = E["paper.open-cycle-gas-core"]
    L, R = 13.0, 3.0
    b, d = bells(5.2, 1.7, .28, 0.0, colour="#8d8782", skirt=(1.6, "#57504c"))
    fin = [[0, 0], [6.0, 0], [5.4, 7.0], [1.4, 7.0]]
    f = form(L, R, [b,
        hull([(5.0, .5), (5.5, 1.7), (6.6, 2.7), (7.9, 3.0), (9.2, 2.7), (10.3, 1.7), (10.8, .8)], curved=True, material="steel-bare", colour="#a3a6a7"),
        cage(24, [(7.0, 3.0), (7.9, 3.12), (8.8, 3.0)], [], .14, material="copper", colour="#a9683f"),
        {"family": "panel", "outline": fin, "thick_m": .1, "at": [6.4, 0, 1.8], "roll_deg": -90, "array": [around(6)], "material": "radiator-black", "back": {"material": "radiator-black"}},
        rods([[[6.6, 0, 2.6], [6.6, 0, 8.4]], [[9.2, 0, 2.6], [9.2, 0, 8.6]], [[11.8, 0, 1.6], [11.6, 0, 8.4]], [[7.8, 0, 8.8], [11.8, 0, 8.8]]], .1, array=[around(6)], material="truss-metal"),
        hull([(10.6, 1.5), (12.2, 1.5), (13.0, 1.2)], material="gunmetal", colour="#777c80"),
        hull([(0, .3), (1.3, .3)], at=[10.6, 0, 1.75], roll_deg=30, array=[around(3, 120)], material="paint-aluminium"),
        hull([(10.2, .12), (12.2, .12)], at=[0, 0, 1.2], array=[around(6)], material="paint-white"),
    ], d, why="a ball of burning uranium gas inside a pressure sphere, one bell, and the ring of radiators that are half the engine's weight")
    return engine("open-gas-core-engine", "Open gas core engine, 5,000 MW", L, R,
                  [[0, .57], [.12, .5], [.27, .3], [.38, .1], [.42, .57], [.51, .9], [.61, 1], [.71, .9], [.79, .57], [.94, .5], [1, .4]], "ours: a sphere for the study's reactor, with its radiators standing out",
                  {"thrust_n": derived(e["thrust_n"], "N", "ragsdale1991", "50,000 pounds of push"),
                   "exhaust_km_s": derived(e["exhaust_km_s"], "km s-1", "ragsdale1991", "5,200 s"),
                   "mass_t": derived(e["mass_t"], "t", "ragsdale1991", "250,000 lb, half of it the radiators drawn on it")},
                  "uranium-235", f,
                  {"light": "a brilliant plume of hydrogen, with a trace of uranium in it", "heat": "to its own ring of radiators at 1,100 K", "momentum": "pushes on its own exhaust", "energy": "a ball of uranium gas hotter than the Sun's face, held off the walls by flowing hydrogen"},
                  2100, "ours", carries=["hydrogen"], mount=3.0, rules=[away(80, "gamma rays and neutrons while it runs, and a little uranium in the plume")])


def salt_water():
    L, R = 12.0, 3.2
    b, _ = bells(5.4, 3.1, 1.25, 0.0, colour="#77706a", material="steel-bare")
    f = form(L, R, [b,
        hull([(5.2, 1.35), (8.0, 1.35)], material="steel-bare", colour="#9ea1a2"),
        {"family": "ring", "r": 1.5, "tube": [.14, .16], "at": [5.6, 0, 0], "array": [{"n": 5, "step": [.55, 0, 0]}], "material": "paint-aluminium"},
        hull([(8.0, 1.4), (8.4, 2.3), (9.6, 2.3), (10.0, 1.6)], sides=12, material="gunmetal", colour="#5d6266"),
        hull([(8.3, .17), (11.7, .17)], at=[0, 0, 1.5], array=[around(12)], material="paint-smooth", colour="#c9a227"),
        hull([(9.8, .17), (11.7, .17)], at=[0, 0, .85], array=[around(6)], material="paint-smooth", colour="#c9a227"),
        hull([(11.4, 2.0), (12.0, 2.0)], material="gunmetal"),
        rods([[at(9.0, 2.35, 0), at(5.2, 2.0, 30)], [at(9.0, 2.35, 60), at(5.2, 2.0, 30)], [at(5.2, 2.0, 30), at(3.4, 2.05, 30)], [at(5.2, 2.0, 30), at(5.2, 2.0, 90)]], .09, array=[around(6)], material="truss-metal"),
    ], [band(3, 8.7, 9.3, material="hazard-stripes")], why="a bundle of poisoned pipes feeding one open chamber: the salt water only goes critical once it is out of them")
    return engine("nuclear-salt-water-drive", "Nuclear salt water drive (Zubrin)", L, R,
                  [[0, .97], [.12, .85], [.27, .65], [.42, .45], [.45, .52], [.66, .52], [.7, .73], [.8, .73], [.84, .52], [1, .62]], "ours: the study gives the chamber's flow, not this shape",
                  {"thrust_n": cited(1.3e7, "N", "wiki-nswr", "13 million newtons: the 1991 paper's first design"),
                   "exhaust_km_s": cited(66.0, "km s-1", "wiki-nswr"),
                   "mass_t": ours(33.0, "t", "light enough to push forty times its own weight")},
                  "nuclear-salt-water", f,
                  {"light": "a blue-white fire that never stops, brighter than any other here", "heat": "nearly all leaves with the steam", "momentum": "pushes on its own exhaust", "energy": "uranium salt in water, splitting without a pause just outside the pipes"},
                  2100, "ours: nobody has shown that a chamber could live through it", mount=4.0,
                  rules=[{"kind": "couches_past_g", "v": 3, "why": "past about 3 g people need to lie down", "src": "pack choice"}, away(100, "gamma rays and neutrons, and a plume that must never be pointed at anyone")])


def vasimr():
    L, R = 3.0, 0.75
    f = form(L, R, [
        hull([(.5, .62), (.55, .72), (2.3, .72), (2.4, .6)], ends=["dark-opening", None], material="blanket-white"),
        cage(24, [(.75, .76), (1.15, .76), (1.55, .76), (1.95, .76)], [], .09, material="copper", colour="#a9683f"),
        hull([(0, .5), (.25, .38), (.52, .3)], curved=True, ends=["open", "dark-opening"], material="drive-metal"),
        hull([(2.4, .3), (2.75, .3), (3.0, .45)], material="gunmetal"),
        hull([(0, [.26, .16], {"square": .9}), (1.5, [.26, .16], {"square": .9})], at=[.75, 0, .92], array=[around(2)], material="foil-gold"),
        rods([[[2.3, .0, .3], [2.7, .0, .55]], [[2.7, 0, .55], [2.2, 0, .85]]], .05, array=[around(2)], material="steel-bare"),
    ], [band(0, 2.05, 2.25, colour="#3a4a63")], why="a tube of superconducting magnets with its two radio power boxes alongside")
    return engine("vasimr-200", "VASIMR plasma engine, 200 kW (VX-200)", L, R,
                  [[0, .67], [.08, .5], [.17, .4], [.18, .96], [.77, .96], [.8, .4], [.92, .4], [1, .6]], "ours: about the size of the test engine",
                  {"thrust_n": cited(5.0, "N", "wiki-vasimr"),
                   "exhaust_km_s": cited(50.0, "km s-1", "wiki-vasimr", "its best working point, 5,000 s"),
                   "electric_draw_w": cited(200000.0, "W", "wiki-vasimr"),
                   "mass_t": ours(1.0, "t", "no flight engine has been weighed")},
                  "argon", f,
                  {"light": "a soft violet glow of argon", "heat": "about a third of what it draws, to radiators", "momentum": "pushes on its own exhaust", "energy": "electricity from the ship's plant, put in by radio"},
                  2030, "ours: run in a test chamber since 2009, not yet flown", energy="electric", mount=1.0)


# ---- What goes with them -------------------------------------------------------------------------------------------

GROWS = "grows with its room (ours)"


def volume_scale(*fields):
    return {"law": "volume", "stretch": True, "widen": True, "with_volume": ["volume_m3", *fields], "src": GROWS}


def pulse_magazine():
    L, R = 1.0, 1.6
    profile = [[0, .92], [.06, 1], [.94, 1], [1, .92]]
    f = form(L, R, [
        hull([(0, 1.47), (.06, 1.6), (.94, 1.6), (1, 1.47)], material="paint-smooth", colour="#c8c5bb"),
        hull([(.98, .19), (1.02, .19)], at=[0, 0, 1.12], array=[around(12)], material="copper", colour="#a9683f"),
        hull([(.1, .12), (.9, .12)], at=[0, 0, 1.62], array=[around(6)], material="gunmetal"),
    ], [band(0, .3, .42, colour="#9c3329"), band(0, .7, .74, colour="#4a4d50")], why="a drum of charges stacked like coins, with the racks that feed it down")
    return {"id": "pulse-unit-magazine", "name": "Pulse unit magazine", "kind": "store",
            "figures": {"volume_m3": derived(outline_volume(L, R, profile), "m3", "geometry", "its outline turned about its axis"),
                        "mass_t": cited(.181, "t", "atomic-rockets-orion", "400 lb, empty")},
            "points": ends(L, 2.0, FEED), "shape": lathe(L, R, profile, "ours: sixty charges, each 0.36 m by 0.6 m, in one drum"),
            "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "comes in one size: stack them"},
            "holds": {"of": "pulse-units", "kg": 4740.0}, "where": {"light": "none", "heat": "none", "momentum": "none", "energy": "sixty nuclear charges of 79 kg each"},
            "year": 1975, "year_src": "as the drive they feed", "form": f}


def dust_store():
    L, R = 3.0, 1.0
    profile = [[0, .6], [.12, 1], [.88, 1], [1, .6]]
    f = form(L, R, [hull([(0, .6), (.36, 1), (2.64, 1), (3, .6)], material="gunmetal", colour="#80858a"),
                    {"family": "ring", "r": 1.0, "tube": [.08, .1], "at": [.7, 0, 0], "array": [{"n": 3, "step": [.8, 0, 0]}], "material": "steel-bare"},
                    hull([(.4, .09), (2.6, .09)], at=[0, 0, 1.06], array=[around(4)], material="paint-white")],
             [band(0, 1.05, 1.3, material="hazard-stripes")])
    return {"id": "uranium-dust-store", "name": "Uranium dust store", "kind": "store",
            "figures": {"volume_m3": derived(outline_volume(L, R, profile), "m3", "geometry", "its outline turned about its axis"),
                        "mass_t": ours(1.0, "t", "a drum split into many small cells, so that the dust can never come together")},
            "points": ends(L, 1.2, FEED), "shape": lathe(L, R, profile, "ours"),
            "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "comes in one size (ours)"},
            "holds": {"of": "uranium-235", "kg": 4000.0}, "where": {"light": "none", "heat": "a little, from decay", "momentum": "none", "energy": "the study's 4 t of uranium dust"},
            "year": 2100, "year_src": "as the engine it feeds", "form": f}


def fission_plant():
    L, R = 9.0, 2.2
    profile = [[0, .3], [.06, .5], [.3, .5], [.32, .6], [.42, 1], [.46, 1], [.5, .8], [.95, .8], [1, .5]]
    f = form(L, R, [
        hull([(0, .7), (.4, 1.1), (2.7, 1.1), (2.9, .8)], material="steel-bare", colour="#9fa2a4"),
        hull([(.5, .12), (2.6, .12)], at=[0, 0, 1.16], array=[around(12)], material="gunmetal"),
        hull([(2.85, 1.25), (3.8, 2.2), (4.1, 2.2)], material="gunmetal", colour="#4f5458"),
        hull([(4.4, .5), (4.7, .72), (7.9, .72), (8.2, .5)], at=[0, 0, 1.0], array=[around(2)], material="blanket-white"),
        hull([(4.6, .38), (7.4, .38)], at=[0, 1.15, 0], array=[around(2)], material="foil-gold"),
        rods([[[4.1, .9, .9], [8.9, .9, .9]], [[4.1, .9, .9], [6.5, -.9, .9]], [[6.5, -.9, .9], [8.9, .9, .9]], [[8.9, .9, .9], [8.9, -.9, .9]]], .07, array=[around(4)], material="truss-metal"),
        rods([[[2.6, 0, .9], [4.4, 0, 1.5]], [[4.4, 0, 1.5], [5.2, 0, 1.7]], [[5.2, 0, 1.7], [7.6, 0, 1.7]]], .1, array=[around(4)], material="steel-bare"),
        hull([(8.7, 1.1), (9.0, 1.1)], material="gunmetal"),
    ], [band(3, 5.9, 6.2, colour="#3a4a63")], why="a small reactor at the far end, a shadow shield, and two turbines that turn its heat into electricity")
    return {"id": "fission-power-plant", "name": "Fission power plant, 37 MW", "kind": "power",
            "figures": {"volume_m3": derived(outline_volume(L, R, profile), "m3", "geometry", "its outline turned about its axis"),
                        "electric_w": cited(3.7e7, "W", "adams2003-callisto", "the electric Callisto ship's plant"),
                        "mass_t": derived(118.6, "t", "adams2003-callisto", "5.36 kg for each kilowatt of its 24 MW jet, less 10 t for the thrusters")},
            "points": ends(L, 2.2, FEED), "shape": lathe(L, R, profile, "ours, after the reactor, shield and turbines at the stern of the study's ship"),
            "scale": volume_scale("mass_t", "electric_w"), "rules": [away(80, "a shadow shield covers only what is straight ahead of it"), {"kind": "shadow_cone", "v": 7.5, "why": "the study's shield shades a cone this wide each side of the line", "src": "adams2003-callisto"}],
            "where": {"light": "none outside", "heat": "to the radiators, about four fifths of what it makes", "momentum": "none", "energy": "uranium split in a small reactor"},
            "year": 2100, "year_src": "ours: when ships carry megawatts of electricity", "form": f}


def pipe_radiator():
    n = 8
    strips = {"family": "panel", "outline": [[.06, 0], [1.94, 0], [1.94, 1.17], [.06, 1.17]], "thick_m": .035, "at": [0, .5, 0], "array": [{"n": n, "step": [0, 1.19, 0]}]}
    pipes = {"family": "lattice", "rods": [[[.05, 0, 0], [.05, 10, 0]], [[1.95, 0, 0], [1.95, 10, 0]], [[1.0, 0, 0], [1.0, 10, 0]], [[.05, 10, 0], [1.95, 10, 0]]], "rod_m": .05, "material": "truss-metal", "colour": "#b9bbb8"}
    ribs = {"family": "lattice", "rods": [[[.05, .45, 0], [1.95, .45, 0]]], "rod_m": .035, "array": [{"n": n, "step": [0, 1.19, 0]}], "material": "truss-metal", "colour": "#a7aaa8"}
    return {"id": "heat-pipe-radiator", "name": "Heat pipe radiator", "kind": "radiator",
            "figures": {"area_m2": derived(20.0, "m2", "geometry", "one face")},
            "points": [{"id": "root", "place": "hull", "size_m": .8, "lines": ["power"], "at": [1.0, 0, 0], "facing": [0, -1, 0]}],
            "shape": {"hint": "panel", "length_m": 2.0, "radius_m": .05, "span_m": 10.0, "shape_src": "ours: rows of flat panels on three pipes"},
            "scale": {"law": "area", "stretch": True, "widen": True, "with_area": ["area_m2"], "src": "geometry"},
            "year": 2030, "year_src": "ours", "form": {**form(2.0, .05, [strips, pipes, ribs], why="panels fed by coolant pipes, as the studies draw them"), "flat": True}}


def soft_habitat():
    L, R = 11.0, 4.1
    profile = [[0, .3], [.07, .35], [.12, .8], [.2, 1], [.8, 1], [.88, .8], [.93, .35], [1, .3]]
    f = form(L, R, [
        hull([(.75, 1.4), (1.1, 2.9), (1.9, 3.8), (2.9, 4.1), (8.1, 4.1), (9.1, 3.8), (9.9, 2.9), (10.25, 1.4)], curved=True, material="felt-white", colour="#d9d7ce"),
        hull([(0, 1.25), (.85, 1.55)], material="paint-aluminium"), hull([(10.15, 1.55), (11, 1.25)], material="paint-aluminium"),
        hull([(0, [.35, .12], {"square": .8}), (4.6, [.35, .12], {"square": .8})], at=[3.2, 0, 4.12], array=[around(4)], roll_deg=45, material="foil-silver"),
        rods([[[1.4, .7, 3.45], [3.0, .7, 4.2]], [[3.0, .7, 4.2], [8.0, .7, 4.2]], [[8.0, .7, 4.2], [9.6, .7, 3.45]]], .035, array=[around(4)], material="truss-metal"),
    ], [{"kind": "rib", "on": 0, "from": 3.0, "to": 8.0, "n": 5, "high_m": .05, "wide_m": .16, "colour": "#c4c2b8"},
        {"kind": "window", "on": 0, "at": [7.4, 90], "wide_m": .55, "high_m": .55, "round": True, "frame_m": .1, "n": 2, "step_deg": 180},
        {"kind": "window", "on": 0, "at": [3.8, 90], "wide_m": .55, "high_m": .55, "round": True, "frame_m": .1, "n": 2, "step_deg": 180}], why="a soft-walled home blown up round a hard core, after NASA's TransHab")
    return {"id": "inflatable-habitat", "name": "Inflatable habitat (TransHab)", "kind": "habitat", "alone": True,
            "figures": {"volume_m3": derived(outline_volume(L, R, profile), "m3", "geometry", "its outline turned about its axis")},
            "points": [*ends(L, 1.27, ["air", "people", "power"]), *ports(L, R, .8, ["air", "people", "power"])],
            "shape": lathe(L, R, profile, "8.2 m across and 11 m long, NASA's TransHab"), "scale": volume_scale(), "year": 2030, "year_src": "ours: designed in 1997, never flown", "form": f}


def parts(E):
    """Every part the pack brings. `E`: the study engines' figures, by id."""
    return [
        nerva(), pewee(E), light_bulb(E), open_gas_core(E), salt_water(), orion_drive(E), ffre(E), vasimr(), mpd_pod(E),
        discovery_drive(E), mtf_drive(E), longshot_drive(E), daedalus_drive(),
        pulse_magazine(), dust_store(), fission_plant(), pipe_radiator(), soft_habitat(),
    ]



# ---- The ships -----------------------------------------------------------------------------------------------------

kit.NS = NS
LH2, DHE3 = "hydrogen", "deuterium-helium-3"
Ship = kit.Ship


def fins(s, key, on, chord, span, along=.5, paint=BLACK):
    """A pair of radiators, one each side."""
    s.vanes(on, 2, chord, span, start=90, along=along, part="heat-pipe-radiator", paint=paint, key=key)


def cluster(s, key, L, n, tank_l, tank_r, fuel=LH2, out=0.0, start=0.0, R=1.5, paint=TANK):
    """A length of truss with tanks round it."""
    s.put(f"frame-{key}", "truss", L=L, R=R, paint=STEEL)
    s.around(f"tank-{key}", "tank-10m" if tank_l > 2.2 * tank_r else "tank-round", f"frame-{key}", n, start=start, out_m=out, L=tank_l, R=tank_r, fuel=fuel, paint=paint)


def discovery():
    s = Ship("discovery-ii", "Discovery II", "NASA's 2001 answer to the film 2001: a 240 m crewed ship to Jupiter in four months. A small fusion reactor at the stern, four gold hydrogen tanks, a wall of radiators either side of a long truss, "
             "and the crew at the far end on three turning arms. Six crew.", 6, 100.0, fuels=(LH2, DHE3))
    s.put("drive", "spherical-torus-fusion-drive")
    s.put("machinery", "frame-six", L=17.0, R=3.5, paint=STEEL)
    for i, c in enumerate((0.0, 180.0)):
        s.put(f"turbine-{i + 1}", "hull-section", "hull", "machinery", clock_deg=c, along=.5, out_m=-1.2, L=13.0, R=2.0, ends=[.7, .7], paint=WHITE, sym="turbine")
    s.put("tankframe", "frame-six", L=39.0, R=3.5, paint=STEEL)
    s.around("tank", "tank-10m", "tankframe", 4, start=45, L=37.0, R=5.0, fuel=LH2, paint=GOLD)
    s.put("fuel", "tank-10m", "bay", "tankframe", L=16.0, R=2.6, fuel=DHE3, paint=SILVER)
    for i, (gap, L, chord) in enumerate(((4.5, 42.0, 20.0), (1.0, 94.0, 30.0))):
        s.put(f"gap-{i + 1}", "frame-six", L=gap, R=3.5, paint=STEEL)
        s.put(f"spine-{i + 1}", "frame-six", L=L, R=3.5, paint=STEEL)
        n = round(L / chord)
        for j in range(2 * n):
            fins(s, f"panel-{i + 1}-{j + 1}", f"spine-{i + 1}", round(L / (2 * n) - .5, 2), 25.0, round((j + .5) / (2 * n), 4))
    s.put("neck", "frame-six", L=8.0, R=3.5, paint=STEEL)
    s.put("dish", "dish", "hull", "neck", clock_deg=0, along=.5, R=2.0, paint=WHITE)
    s.put("hub", "wheel-hub", L=7.5, R=3.75, paint=WHITE)
    for i, port in enumerate((1, 5, 9)):
        s.put(f"arm-{i + 1}", "wheel-spoke", "port", "hub", point=f"port{port}", L=5.8, R=1.2, paint=GREY, sym="arm")
        s.put(f"room-{i + 1}", "habitat-10m", "hull", "hub", clock_deg=120.0 * i, along=.5, out_m=5.6, L=5.6, R=3.75, paint=WHITE, sym="room")
    s.put("tunnel", "hull-section", L=3.0, R=1.6, ends=[1, .8], paint=WHITE)
    s.put("port", "docking-port", paint=STEEL)
    return s


def hope_nose(s, radiator):
    """What both of the HOPE ships carry at the front: thruster tanks, crew radiators, and the inflatable home."""
    s.put("plate", "hull-section", L=.4, R=4.6, paint=GREY)
    s.put("crew-truss", "truss", L=radiator + 8.0, R=1.5, paint=STEEL)
    fins(s, "crew-panel", "crew-truss", radiator, 7.0)
    s.put("dish", "dish", "hull", "crew-truss", clock_deg=0, along=.92, R=1.6, paint=WHITE)


def hope_fusion():
    s = Ship("hope-fusion", "HOPE fusion ship", "NASA's 2003 ship to Callisto with a fusion drive: a great open cone at the stern that fires a burst of fusion again and again. Gold radiators for its hottest heat, dark ones for the rest, "
             "and a lander, a surface home and a fuel plant round the hub at the front. Six crew.", 6, 150.0, fuels=(LH2, DHE3), shield=20.0)
    s.put("drive", "magnetised-target-fusion-drive")
    s.put("water", "hull-section", L=5.5, R=2.0, ends=[.8, 1], paint=ORANGE)
    s.put("hot-truss", "truss", L=19.0, R=1.5, paint=STEEL)
    fins(s, "hot-panel", "hot-truss", 9.2, 19.0, .25, paint=GILT)
    fins(s, "hot-panel-b", "hot-truss", 9.2, 19.0, .75, paint=GILT)
    s.put("coil-truss", "truss", L=8.0, R=1.5, paint=STEEL)
    for c in (0.0, 180.0):
        s.put(f"magnet-store-{int(c)}", "hull-section-flat", "hull", "coil-truss", clock_deg=c, along=.25, out_m=-.1, L=2.4, R=.95, paint=GREEN, sym="magnet-store")
    s.put("starter", "fission-power-plant", "hull", "coil-truss", clock_deg=180, along=.78, out_m=-.1, L=3.2, R=.8)
    s.put("warm-truss", "truss", L=21.0, R=1.5, paint=STEEL)
    fins(s, "warm-panel", "warm-truss", 9.6, 22.0, .25)
    fins(s, "warm-panel-b", "warm-truss", 9.6, 22.0, .75)
    s.around("igniter", "tank-round", "warm-truss", 2, start=0, along=.5, L=1.8, R=.9, fuel=DHE3, paint=RED)
    cluster(s, "aft", 17.0, 5, 16.3, 2.5, out=.35)
    s.put("frame-fore", "truss", L=17.0, R=1.5, paint=STEEL)
    for i in range(4):
        s.put(f"tank-fore-{i + 1}", "tank-10m", "hull", "frame-fore", clock_deg=45.0 + 90 * i, L=16.3, R=2.5, fuel=DHE3 if i == 3 else LH2, paint=GOLD if i == 3 else TANK, sym="tank-fore")
    cluster(s, "jets", 4.0, 6, 3.4, 1.7, out=.3, paint=SILVER)
    cluster(s, "jets-b", 3.2, 5, 2.7, 1.35, out=.2, start=30, paint=SILVER)
    hope_nose(s, 11.0)
    s.put("hub", "node-4", L=7.0, R=1.8, paint=WHITE)
    s.put("lander", "crew-capsule", "port", "hub", point="port1", L=6.0, R=2.6, paint=WHITE)
    s.put("surface-home", "habitat-4m", "port", "hub", point="port2", L=6.5, R=2.1, paint=WHITE)
    s.put("works", "hull-section-flat", "port", "hub", point="port4", L=5.0, R=1.9, paint=GOLD)
    s.put("home", "inflatable-habitat")
    s.put("port", "docking-port", paint=STEEL)
    return s


def hope_electric():
    s = Ship("hope-electric", "HOPE electric ship", "The same voyage to Callisto on electricity: a reactor at the stern, plasma thrusters beside it, 86 m of gold radiators that widen inside its shield's shadow, and twenty-five tanks of hydrogen. "
             "243 m long, and it takes more than two years to arrive. Six crew.", 6, 58.0, fuels=(LH2,), shield=20.0)
    s.put("plant", "fission-power-plant", L=10.0)
    s.around("pod", "mpd-thruster-pod", "plant", 2, start=0, along=.13, out_m=1.2)
    s.around("post", "strut-plate", "plant", 2, start=0, along=.22, out_m=-1.2, L=1.2, R=.0675, paint=STEEL)
    s.put("hot-truss", "truss", L=87.0, R=1.5, paint=STEEL)
    for i in range(10):
        fins(s, f"hot-panel-{i + 1}", "hot-truss", 8.2, round(2.6 + 1.85 * i, 2), round((i + .5) / 10, 3), paint=GILT)
    s.put("warm-truss", "truss", L=17.0, R=1.5, paint=STEEL)
    fins(s, "warm-panel", "warm-truss", 12.6, 14.5, .55)
    for i in range(5):
        cluster(s, f"row-{i + 1}", 16.6, 5, 15.6, 2.5, out=.35)
    cluster(s, "jets", 4.0, 6, 3.4, 1.7, out=.3, paint=SILVER)
    hope_nose(s, 11.0)
    s.put("lock", "node-4", L=2.5, R=1.4, paint=WHITE)
    s.put("home", "inflatable-habitat")
    s.put("port", "docking-port", paint=STEEL)
    return s


def longshot():
    s = Ship("longshot", "Longshot", "A 1988 student design for a probe to Alpha Centauri: a century of flight, no crew. Six long tanks of fusion fuel drop away in pairs as they empty. A small reactor runs it all, "
             "and six lasers send home what it finds.", 0, 20.0, fuels=(DHE3,))
    s.put("drive", "pellet-fusion-drive")
    s.put("collar", "truss", L=2.0, R=1.4, paint=STEEL)
    s.put("shade", "hull-section", L=.5, R=5.2, ends=[1, .9], paint=GOLD)
    s.put("plant", "fission-power-plant", L=5.0, R=1.5)
    s.put("mount", "hull-section", L=1.0, R=2.7, ends=[.4, 1], paint=GREY)
    s.put("spine", "frame-six", L=33.0, R=2.6, paint=STEEL)
    s.around("tank", "tank-4m", "spine", 6, start=30, L=31.68, R=2.5, fuel=DHE3, paint=TANK)
    s.put("shoulder", "hull-section", L=2.0, R=2.6, ends=[1, .75], paint=GREY)
    s.put("probe", "hull-section-six", L=6.0, R=2.1, paint=GOLD)
    for i in range(3):
        s.put(f"laser-{i + 1}", "hull-section", "hull", "probe", clock_deg=120.0 * i, along=.3, L=2.0, R=.5, ends=[1, .8], paint=WHITE, sym="laser")
        s.put(f"laser-aft-{i + 1}", "hull-section", "hull", f"tank-{2 * i + 1}", clock_deg=30.0 + 120 * i, along=.9, out_m=-.1, L=2.0, R=.5, ends=[1, .8], paint=WHITE, sym="laser-aft")
    s.put("dish", "dish", "hull", "probe", clock_deg=60, along=.7, R=1.6, paint=WHITE)
    s.put("boom", "hull-section", L=3.0, R=.8, ends=[1, .8], paint=SILVER)
    s.put("shield", "hull-section", L=.7, R=3.6, ends=[1, .8], paint=GREY)
    return s


def orion():
    s = Ship("orion-mars", "Orion Mars ship", "The 1964 design: about once a second a small nuclear charge goes off behind the plate, and two sets of springs turn the kick into a push. Sixty magazines of charges, two Mars landers and a crew of eight, "
             "with a shelter in the nose that can fly off on its own.", 8, 60.0, fuels=("pulse-units",), shield=20.0)
    s.put("drive", "nuclear-pulse-drive-10m")
    s.put("spine", "hull-section", L=11.5, R=1.65, paint=GREY)
    for i in range(6):
        for j in range(10):
            on = {"place": "hull", "on": "spine", "clock_deg": 60.0 * i, "along": .06, "out_m": .02} if j == 0 else {"place": "front", "on": f"mag-{i + 1}-{j}"}
            s.put(f"mag-{i + 1}-{j + 1}", "pulse-unit-magazine", sym=f"mag-{j + 1}", **on)
    s.put("deck", "hull-section-six", L=.5, R=4.9, paint=STEEL)
    s.put("payload", "hull-section", L=8.5, R=1.65, ends=[1, .9], paint=WHITE)
    for i, c in enumerate((90.0, 270.0)):
        s.put(f"lander-{i + 1}", "crew-capsule", "hull", "payload", clock_deg=c, along=.42, out_m=-.35, L=6.4, R=2.5, paint=WHITE, sym="lander")
        s.put(f"stores-{i + 1}", "hull-section", "hull", "payload", clock_deg=c + 90, along=.4, L=5.2, R=1.0, ends=[.9, .6], paint=GOLD, sym="stores")
    s.put("quarters", "habitat-10m", L=5.6, R=2.9, paint=WHITE)
    s.put("shelter", "habitat-4m", L=3.2, R=1.6, paint=GREY)
    s.around("escape", "hull-section", "shelter", 4, start=45, along=.3, out_m=-.1, L=2.6, R=.32, ends=[.7, 1], paint=DARK)
    s.put("nose", "crew-capsule", L=3.4, R=1.6, paint=WHITE)
    return s


def dra():
    s = Ship("mars-nuclear", "Nuclear Mars ship", "NASA's 2009 plan for people on Mars: three small nuclear engines on one stage, two hydrogen tanks to drop once empty, solar arrays in a cross, a soft-walled home and a capsule to come down in. "
             "Six crew, out and back in about 900 days.", 6, 30.0, fuels=(LH2,))
    s.put("thrust", "hull-section", L=3.2, R=4.45, ends=[.62, 1], paint=GREY)
    for i in range(3):
        s.put(f"engine-{i + 1}", "nuclear-thermal-engine-25k", "behind", "thrust", ring_m=1.75, clock_deg=120.0 * i, sym="engine")
    s.put("core", "tank-10m", L=17.5, R=4.45, fuel=LH2, paint=WHITE)
    s.put("skirt", "hull-section", L=2.6, R=4.45, ends=[1, .42], paint=GREY)
    s.put("saddle", "truss", L=22.0, R=1.5, paint=STEEL)
    for i, c in enumerate((90.0, 270.0)):
        s.put(f"drop-{i + 1}", "tank-10m", "hull", "saddle", clock_deg=c, along=.5, L=18.4, R=3.6, fuel=LH2, paint=WHITE, sym="drop")
    s.put("short", "truss", L=9.0, R=1.5, paint=STEEL)
    s.put("larder", "hull-section", "hull", "short", clock_deg=180, along=.45, out_m=-.45, L=5.0, R=1.6, ends=[.8, .8], paint=WHITE)
    s.put("dock", "node-4", L=2.5, R=1.6, paint=WHITE)
    s.put("home", "inflatable-habitat", L=9.5, R=3.7)
    s.vanes("short", 4, 5.6, 22.0, start=45, along=.86, part="solar-panel", key="array")
    s.put("dish", "dish", "hull", "short", clock_deg=0, along=.4, R=1.3, paint=WHITE)
    s.put("service", "hull-section", L=3.6, R=2.0, ends=[.7, 1], paint=SILVER)
    s.put("capsule", "crew-capsule", L=3.3, R=2.5, paint=WHITE)
    return s


def fragment_ship():
    s = Ship("fission-fragment-ship", "Fission fragment ship", "NASA's 2012 look at a ship pushed by the pieces of split atoms: a push of four and a half kilograms' weight, kept up for years. Four tonnes of fuel, and radiators "
             "62 m across that glow orange. Six crew.", 6, 30.0, fuels=("uranium-235",))
    s.put("drive", "fission-fragment-engine")
    s.put("shade", "hull-section", L=.8, R=3.2, ends=[.8, 1], paint=GOLD)
    s.put("machinery", "frame-six", L=9.0, R=1.5, paint=STEEL)
    s.put("dust", "uranium-dust-store", "bay", "machinery")
    for i, c in enumerate((90.0, 270.0)):
        s.put(f"turbine-{i + 1}", "hull-section", "hull", "machinery", clock_deg=c, along=.45, out_m=-.1, L=5.5, R=.9, ends=[.7, .7], paint=WHITE, sym="turbine")
    s.around("jets-aft", "hull-section-flat", "machinery", 2, start=0, along=.8, out_m=-.1, L=2.2, R=.8, paint=GOLD)
    s.put("spine", "frame-six", L=72.0, R=1.5, paint=STEEL)
    for i, span in enumerate((6.5, 12.0, 18.0, 24.0, 29.5, 29.5)):
        fins(s, f"panel-{i + 1}", "spine", 11.4, span, round((i + .5) / 6, 4), paint=ASH)
    s.put("fore", "frame-six", L=14.0, R=1.5, paint=STEEL)
    fins(s, "cool-panel", "fore", 5.0, 15.5, .28, paint="radiator-white")
    s.around("jets-fore", "hull-section-flat", "fore", 2, start=0, along=.72, out_m=-.1, L=2.2, R=.8, paint=GOLD)
    s.put("dish", "dish", "hull", "fore", clock_deg=0, along=.4, R=1.5, paint=WHITE)
    s.put("home", "inflatable-habitat", L=10.5, R=6.0)
    s.put("port", "docking-port", paint=STEEL)
    return s


def rings(first, step, n, colour, wide=.5):
    return [(round(first + step * i, 2), round(first + step * i + wide, 2), colour) for i in range(n)]


# Painted bands, metres from the stern.
BANDS = {
    "discovery-ii": [(42.5, 45.5, GREY), (75.5, 78.5, GREY)],
    "mars-nuclear": [(9.6, 10.1, DARK), (26.6, 27.1, DARK), (36.0, 36.5, DARK), (49.5, 50.0, DARK)],
    "hope-fusion": [*rings(61.0, 11.5, 2, GREY, .9), *rings(78.0, 11.5, 2, GREY, .9)],
    "hope-electric": [b for i in range(5) for b in rings(116.3 + 16.6 * i, 11.0, 2, GREY, .9)],
    "longshot": [*rings(29.0, 8.0, 4, GREY, .7)],
}
YEARS = {"discovery-ii": 2300, "hope-fusion": 2300, "hope-electric": 2100, "longshot": 2300, "orion-mars": 1975, "mars-nuclear": 2037, "fission-fragment-ship": 2100}


def designs():
    out = []
    for make in (discovery, dra, orion, hope_fusion, hope_electric, fragment_ship, longshot):
        s = make()
        for p in s.parts:
            for k in [k for k, v in p.items() if v is None]:
                del p[k]
        s.look = {"plate": "paint-smooth", "bands": [], "number": None}
        s.livery(BANDS.get(s.slug, ()))
        d = {**s.design(), "year": YEARS[s.slug]}
        if s.slug == "discovery-ii":
            turning = ["arm-1", "arm-2", "arm-3", "room-1", "room-2", "room-3"]
            d["states"] = [
                {"id": "turning", "name": "Crew arms turning", "sections": [{"parts": turning, "spin": {"rpm": 3.25, "axis": [1, 0, 0]}}], "to": [{"state": "still", "s": 1800}]},
                {"id": "still", "name": "Held still", "to": [{"state": "turning", "s": 1800}]},
            ]
        out.append(d)
    return out
