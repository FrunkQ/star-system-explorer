"""Write packs/base-physics/formulas/eruption.json: the blocks that make a
volcano erupt on any world whose inside is hot enough (track L5, VE1): how much
lava and gas its heat carries out, where the gas comes from and how hot it is,
how fast a jet heavy with lava drops leaves, what stands above the ground, how
its dust catches the light, how much bare lava glows, and when it throws and
when it rests. Any liquid or ice, driven by any heat, runs the same way (VE3): one of three
flows says what starts it (`sse.base.eruption-lava`: lava; `-ocean`: water
under cracked ice; `-sunlit`: sunlight caught under clear ice), then one flow,
`sse.base.eruption`, makes the plume, and `sse.base.eruption-spell` says when.
`sse.base.eruption-great` is the rare bursts that reach high into thick air (VE4).
Run: python3 scripts/build-eruption-blocks.py (--check says whether it is stale)"""
import json
import math
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PHYS = os.path.join(ROOT, "packs", "base-physics")
OUT = os.path.join(PHYS, "formulas", "eruption.json")
FLOW = os.path.join(PHYS, "flows", "eruption.json")
LAVA = os.path.join(PHYS, "flows", "eruption-lava.json")
OCEAN = os.path.join(PHYS, "flows", "eruption-ocean.json")
SUNLIT = os.path.join(PHYS, "flows", "eruption-sunlit.json")
SPELL = os.path.join(PHYS, "flows", "eruption-spell.json")
GREAT = os.path.join(PHYS, "flows", "eruption-great.json")

ME83 = ("McEwen, A. S. and Soderblom, L. A. 1983, Icarus 55, 191: two classes of volcanic plumes on Io", "10.1016/0019-1035(83)90075-1")
GM08 = ("Geissler, P. E. and McMillan, M. T. 2008, Icarus 197, 505: Galileo observations of volcanic plumes on Io", "10.1016/j.icarus.2008.05.005")
JS12 = ("Jessup, K. L. and Spencer, J. R. 2012, Icarus 218, 378: characterizing Io's Pele, Tvashtar and Pillan plumes, lessons learned from Hubble", "10.1016/j.icarus.2011.11.013")
DA01 = ("Davies, A. G. et al. 2001, J. Geophys. Res. 106, 33079: thermal signature, eruption style, and eruption evolution at Pele and Pillan on Io", "10.1029/2000je001357")
DP23 = ("de Pater, I. et al. 2023, J. Geophys. Res. Planets 128, e2023JE007872: an energetic eruption at Io's Kanehekili Fluctus and a brightening event at Loki Patera observed by JWST", "10.1029/2023je007872")
ZH03 = ("Zhang, J. et al. 2003, Icarus 163, 182: simulation of gas dynamics and radiation in volcanic plumes on Io", "10.1016/s0019-1035(03)00050-2")
GE04 = ("Geissler, P. et al. 2004, Icarus 169, 29: surface changes on Io during the Galileo mission", "10.1016/j.icarus.2003.09.024")
SP97 = ("Spencer, J. R. et al. 1997, Geophys. Res. Lett. 24, 2471: the Pele plume (Io), observations with the Hubble Space Telescope", "10.1029/97gl02592")

SO90 = ("Soderblom, L. A. et al. 1990, Science 250, 410: Triton's geyser-like plumes, discovery and basic characterization", "10.1126/science.250.4979.410")
BR90 = ("Brown, R. H. et al. 1990, Science 250, 431: energy sources for Triton's geyser-like plumes", "10.1126/science.250.4979.431")
SM89 = ("Smith, B. A. et al. 1989, Science 246, 1422: Voyager 2 at Neptune, imaging science results", "10.1126/science.246.4936.1422")
PS20 = ("Papanicolaou, P. and Stamoulis, G. 2020, Fluids 5, 232: vertical round buoyant jets and fountains in a linearly, density-stratified fluid", "10.3390/fluids5040232")
PO17 = ("Porco, C. C. et al. 2017, Astrobiology 17, 876: could it be snowing microbes on Enceladus?", "10.1089/ast.2017.1665")
GA15 = ("Gao, P. et al. 2015, Icarus 264, 227: aggregate particles in the plumes of Enceladus", "10.1016/j.icarus.2015.09.030")
SC08 = ("Schmidt, J. et al. 2008, Nature 451, 685: slow dust in Enceladus' plume from condensation and wall collisions in tiger stripe fractures", "10.1038/nature06491")
SH23 = ("Sharma, H. et al. 2023, Planet. Sci. J. 4, 108: new insights into variations in Enceladus plume particle launch velocities from Cassini-VIMS spectral data", "10.3847/psj/acd5d4")

RO18 = ("Rougier, J. et al. 2018, Earth Planet. Sci. Lett. 482, 621: the global magnitude-frequency relationship for large explosive volcanic eruptions", "10.1016/j.epsl.2017.11.015")
GA23 = ("Galetto, F. et al. 2023, Rev. Geophys. 61, e2022RG000783: spatial and temporal quantification of subaerial volcanism from 1980 to 2019", "10.1029/2022rg000783")
SB24 = ("Schindlbeck-Belo, J. C. et al. 2024, Earth Syst. Sci. Data 16, 1063: PalVol v1, volcanic stratospheric sulfur injection for the last glacial cycle", "10.5194/essd-16-1063-2024")
SE04 = ("Self, S. et al. 2004, Geophys. Res. Lett. 31, L20608: magma volume, volatile emissions, and stratospheric aerosols from the 1815 eruption of Tambora", "10.1029/2004gl020925")
EN25 = ("Enger, E. R. et al. 2025, J. Geophys. Res. Atmos. 130, e2024JD041098: saturation in forcing efficiency and temperature response of large volcanic eruptions", "10.1029/2024jd041098")

HE07 = ("Herzberg, C. et al. 2007, Geochem. Geophys. Geosyst. 8, Q02006: temperatures in ambient mantle and plumes, constraints from basalts, picrites, and komatiites", "10.1029/2006gc001390")


def cite(s, what):
    return f"{s[0]}: {what} doi:{s[1]}"


def src(s, where):
    return {"text": s[0], "doi": s[1], "where": where}


def inp(p, l):
    return {"port": p, "letter": l}


def par(p, l, d, r, desc):
    return {"param": p, "letter": l, "default": d, "range": r, "description": desc}


def port(kind, unit, name):
    return {"kind": kind, "unit": unit, "name": name}


def atom(id_, ins, outs, params, refs, shown, name, formula, inputs, outputs, source, curious, science, examples, constants=None, models=None, positive=None):
    a = {"id": id_, "version": "1.0.0", "cost": "trivial",
         "inputs": [inp(p, l) for p, l in ins],
         "outputs": [inp(p, l) for p, l in outs]}
    if constants:
        a["constants"] = constants
    if params:
        a["params"] = params
    if positive:
        a["positive"] = [{"port": p, "says": s} for p, s in positive]
    a.update({"references": refs, "shown": shown,
              "equation": {"name": name, "formula": formula, "inputs": inputs, "outputs": outputs,
                           "source": source, "explain": {"curious": curious, "science": science},
                           "examples": [dict(e, tolerance=1e-6) for e in examples]}})
    if models:
        a["models"] = models
    return a


SIGMA = 5.670374419e-8
atoms = []


def lava_temperature(M):
    b = 1463.0 + 273.15 - M
    g = min(40.0, (-b + math.sqrt(b * b + 4 * 12.74 * 2924.0)) / (2 * 12.74))
    return {"m": g, "T": 935.0 + 273.15 + 33.0 * g - 0.37 * g * g}


atoms.append(atom(
    "sse.eruption.lava_temperature",
    [("mantle_temperature", "M")],
    [("magnesia", "m"), ("lava_temperature", "T")],
    [],
    [cite(HE07, "the melt a mantle of a given warmth makes, by its magnesia, and how hot that melt erupts."), cite(DA01, "at least 1600 K at Pele and 1870 K at Pillan.")],
    "T_p = 1463 + 12.74 m − 2924/m, T = 935 + 33 m − 0.37 m² (°C, m in % MgO)",
    "How hot a world's lava comes out",
    "b = A + Z - M\nm = min(w, (sqrt(b * b + 4 * B * C) - b) / (2 * B))\nT = D + Z + E * m - F * m * m",
    {"M": port("interior.mantle_temperature", "K", "how hot the rock inside is, with the squeeze of depth taken off"),
     "A": port("model.melt_fit_a", "K", "the fit's middle, in degrees Celsius"),
     "B": port("model.melt_fit_b", "K", "how much hotter the rock for each part in a hundred of magnesia"),
     "C": port("model.melt_fit_c", "K", "how fast that falls away in cool melts"),
     "D": port("model.lava_fit_d", "K", "where a melt with no magnesia would freeze, in degrees Celsius"),
     "E": port("model.lava_fit_e", "K", "how much hotter for each part in a hundred of magnesia"),
     "F": port("model.lava_fit_f", "K", "how that rise eases off"),
     "Z": port("model.celsius_zero", "K", "0 degrees Celsius"),
     "w": port("model.most_magnesia", "1", "magnesia in the mantle itself, parts in a hundred: melt can hold no more")},
    {"m": port("eruption.magnesia", "1", "magnesia in the lava, parts in a hundred"),
     "T": port("eruption.lava_temperature", "K", "how hot the lava is when it comes out")},
    src(HE07, "section 8, figure 5 and its caption"),
    "The hotter a world's inside, the more of the rock melts and the hotter and runnier the lava. Earth's comes out at about 1550 K. Some of Io's may be 300 degrees hotter, as Earth's was three billion years ago.",
    "Two fits to melts of mantle rock: the magnesia in the melt from how hot the mantle is, and the heat at which that melt starts to freeze at the surface. Lava that cools and drops crystals on its way up comes out cooler than this.",
    [dict(M=M, **lava_temperature(M)) for M in (1984.0, 1670.0, 2600.0)],
    models={k: {"value": v, "grade": "measured", "source": "Herzberg et al. 2007, figure 5"} for k, v in (("A", 1463.0), ("B", 12.74), ("C", 2924.0), ("D", 935.0), ("E", 33.0), ("F", 0.37))} |
    {"w": {"value": 40.0, "grade": "assumed", "source": "magnesia in mantle rock, 38 to 45 parts in a hundred"}},
    constants={"Z": "sheet/T0C"}))


def lava_out(P, T, t, c=1200.0, L=4.0e5, a=0.01):
    m = P / (c * max(T - t, 0.0) + L)
    return {"m": m, "G": a * m}


atoms.append(atom(
    "sse.eruption.lava_out",
    [("power", "P"), ("lava_temperature", "T"), ("ground_temperature", "t")],
    [("lava_flow", "m"), ("magma_gas", "G")],
    [par("gas_share", "a", 0.01, [0.0, 0.1], "Share of the erupted magma's mass that is gas. Lava on Earth carries 0.1 to 5 parts in a hundred; Pele's gas against its lava gives about one.")],
    [cite(DA01, "Pele's heat is that of 250 to 340 cubic metres of lava a second."), cite(ZH03, "11 tonnes of sulphur dioxide a second feed a plume like Pele's.")],
    "ṁ = P / (c (T − T_g) + L), Ġ = a ṁ",
    "How much lava and gas a vent lets out",
    "m = P / (c * max(T - t, 0 * T) + L)\nG = a * m",
    {"P": port("surface.vent_power", "W", "heat the vent gives out"),
     "T": port("eruption.lava_temperature", "K", "how hot the lava is when it comes out"),
     "t": port("climate.surface_temperature", "K", "how warm the ground is"),
     "c": port("eruption.rock_heat", "J kg-1 K-1", "heat a kilogram of rock gives up for each degree it cools"),
     "L": port("material.latent_heat", "J kg-1", "heat a kilogram of rock gives up as it freezes"),
     "a": port("eruption.gas_share", "1", "gas in the magma, by mass")},
    {"m": port("eruption.lava_flow", "kg s-1", "lava the vent lets out each second"),
     "G": port("eruption.magma_gas", "kg s-1", "gas that comes out of that lava each second")},
    src(DA01, "the volume of lava from the heat measured"),
    "A volcano's heat tells you how much lava it lets out. Io's Pele gives off two million million watts, which is about a thousand tonnes of lava every second.",
    "All of the vent's heat is taken as carried out by lava that freezes and cools to the temperature of the ground. Gas dissolved in it comes out with it in a fixed share.",
    [dict(P=P, T=T, t=t, **lava_out(P, T, t)) for P, T, t in ((2.2e12, 1600.0, 110.0), (1.0e10, 1400.0, 300.0))],
    models={"c": {"value": 1200.0, "grade": "assumed", "source": "heat capacity of molten basalt, 1000 to 1500 J/kg/K"},
            "L": {"value": 4.0e5, "grade": "assumed", "source": "heat of freezing of basalt, about 400 kJ/kg"}}))


# What every way of starting says of its gas and its grains: the plume's flow reads these, whatever started it.
SOURCE = {"s": ("eruption.style", "1", "2: hot gas from the magma, as at Pele. 1: frost boiled by lava, as at Prometheus. 3: water under ice. 4: ice warmed by sunlight. 0: no jet"),
          "V": ("atmosphere.temperature", "K", "how hot the gas is before it rushes out"),
          "B": ("eruption.held_pressure", "Pa", "how hard the gas presses before it gets out; 0 where that is far harder than the air and is not worked out"),
          "y": ("eruption.gas_in_jet", "1", "gas in the jet, by mass; the rest is lava drops"),
          "M": ("surface.vent_gas_flow", "kg s-1", "gas the vent throws each second"),
          "k": ("eruption.dust_share", "1", "fine dust for each kilogram of gas"),
          "r": ("eruption.grain_radius", "m", "radius of that dust's grains"),
          "N": ("eruption.grain_bends", "1", "how strongly the grains bend light"),
          "D": ("eruption.grain_density", "kg m-3", "density of a grain"),
          "H": ("eruption.grain_lag", "1", "1 where the grains leave slower than the gas, 0 where they keep up with it"),
          "W": ("eruption.whiteness", "1", "share of the light it meets that a grain throws on: 1 for clear ice, less for soot"),
          "O": ("eruption.cone", "1", "radians: how far from straight up the grains are thrown")}
SOURCE_PORTS = {"s": "style", "V": "gas_temperature", "B": "held_pressure", "y": "gas_in_jet", "M": "gas_flow", "k": "dust_share", "r": "grain_radius", "N": "grain_bends", "D": "grain_density", "H": "grain_lag", "O": "cone", "W": "whiteness"}


def gas_source(q, p, u, w, x, P, T, t, G, Tt, Tc, Lv, f=0.04, F=130.0, h=0.05, l=0.45, n=0.72, d=0.07, b=0.15):
    s = 0 if q < 0.5 else 2 if u < p else 1 if (t < F and w < f) else 0
    return {"s": float(s), "V": T if s == 2 else Tt + x * (Tc - Tt), "y": l + x * (n - l) if s == 2 else 1.0,
            "M": h * P / Lv if s == 1 else G, "k": d if s == 2 else b if s == 1 else 0.0,
            "r": 6.5e-8 if s == 2 else 1.0e-7, "B": 0.0}


SO2 = dict(Tt=197.7, Tc=430.64, Lv=444300.0)
atoms.append(atom(
    "sse.eruption.gas_source",
    [("sulphurous", "q"), ("chance", "p"), ("style_draw", "u"), ("frost_draw", "w"), ("throat_draw", "x"), ("power", "P"), ("lava_temperature", "T"), ("ground_temperature", "t"), ("magma_gas", "G"), ("frost_melts", "A"), ("frost_critical", "C"), ("frost_heat", "J")],
    [(SOURCE_PORTS[k], k) for k in "sVByMkr"],
    [par("frost_share", "f", 0.04, [0.0, 1.0], "How many of the gentler vents run their lava over frost that can boil."),
     par("frost_below", "F", 130.0, [50.0, 250.0], "Ground colder than this keeps sulphur dioxide frost."),
     par("boiling_share", "h", 0.05, [0.0, 1.0], "Share of such a vent's heat that goes into boiling frost."),
     par("heaviest_jet", "l", 0.45, [0.05, 1.0], "Gas in the jet most laden with lava drops, by mass."),
     par("lightest_jet", "n", 0.72, [0.05, 1.0], "Gas in the jet least laden with lava drops, by mass."),
     par("magma_dust", "d", 0.07, [0.0, 1.0], "Dust that freezes out of hot magma gas, by mass of the gas. Hubble saw one part in ten to one in a hundred; a thousand tonnes over Pele in 1999 is about seven in a hundred."),
     par("frost_dust", "b", 0.15, [0.0, 2.0], "Dust that boiling frost lifts, by mass of the gas (Galileo: about a thousand tonnes aloft in each plume).")],
    [cite(ME83, "the two classes of plume, by what feeds them."), cite(GM08, "Prometheus-type plumes come of lava over frost and carry about a thousand tonnes of dust in grains a tenth of a micron across; Pele-type plumes are hot magma gas."), cite(JS12, "Pele's and Tvashtar's grains are 0.05 to 0.08 microns in radius, and dust is a tenth to a hundredth of the gas.")],
    "magma gas where u < p; else frost boiled by lava where T_g < 130 K and w < f; else none",
    "Where a volcano's gas comes from, and how hot it is",
    "s = if 2 * q < 1 then 0 else (if u < p then 2 else (if t < F and w < f then 1 else 0))\nV = if s > 1 then T else A + x * (C - A)\ny = if s > 1 then l + x * (n - l) else 1\nM = if s > 0 and s < 2 then h * P / J else G\nk = if s > 1 then d else (if s > 0 then b else 0)\nr = if s > 1 then i else j\nB = 0 * o",
    {"q": port("eruption.sulphurous", "1", "whether the world's magma gas is sulphur: 1 on dry rock, 0 where water takes it"),
     "p": port("surface.vent_degassing_chance", "1", "the chance the vent degasses at its mouth"),
     "u": port("surface.vent_draw", "1", "the vent's own draw, 0 to 1, for its style"),
     "w": port("surface.vent_draw", "1", "the vent's own draw, 0 to 1, for frost under its lava"),
     "x": port("surface.vent_draw", "1", "the vent's own draw, 0 to 1, for its throat"),
     "P": port("surface.vent_power", "W", "heat the vent gives out"),
     "T": port("eruption.lava_temperature", "K", "how hot the lava is when it comes out"),
     "t": port("climate.surface_temperature", "K", "how warm the ground is"),
     "G": port("eruption.magma_gas", "kg s-1", "gas that comes out of the lava each second"),
     "A": port("eruption.frost_triple_point", "K", "the coldest at which the frost can boil as a liquid"),
     "C": port("material.critical_temperature", "K", "the hottest at which the frost can still be a liquid"),
     "J": port("material.latent_heat", "J kg-1", "heat that boils a kilogram of it"),
     "o": port("model.one_pascal", "Pa", "gives the pressure its unit"),
     "i": port("model.magma_grain", "m", "radius of a grain frozen out of magma gas"),
     "j": port("model.frost_grain", "m", "radius of a grain lifted by boiling frost"),
     "f": port("eruption.frost_share", "1", "gentler vents that find frost"),
     "F": port("eruption.frost_limit", "K", "warmest ground that keeps the frost"),
     "h": port("eruption.boiling_share", "1", "share of the heat that boils frost"),
     "l": port("eruption.gas_in_jet", "1", "gas in the most laden jet"),
     "n": port("eruption.gas_in_jet", "1", "gas in the least laden jet"),
     "d": port("eruption.dust_share", "1", "dust in magma gas"),
     "b": port("eruption.dust_share", "1", "dust in boiled frost")},
    {k: port(*SOURCE[k]) for k in "sVByMkr"},
    src(ME83, "the two classes of plume"),
    "Io has two kinds of volcanic fountain. The giants blast sulphur gas straight out of white-hot magma. The small ones are more like a geyser: lava creeps over frozen sulphur dioxide and boils it.",
    "A strong vent is likelier to degas at its mouth, so its gas is as hot as the lava and carries drops of it. A weaker one on cold ground may run over frost, which boils somewhere between its triple point and its critical point, the only range where it is a liquid. Dust shares and grain sizes are from Hubble and Galileo.",
    [dict(q=q, p=p, u=u, w=w, x=x, P=P, T=1600.0, t=t, G=G, A=SO2["Tt"], C=SO2["Tc"], J=SO2["Lv"], **gas_source(q, p, u, w, x, P, 1600.0, t, G, **SO2))
     for q, p, u, w, x, P, t, G in ((1.0, 0.1, 0.05, 0.5, 0.5, 2.2e12, 110.0, 1.0e4), (1.0, 0.1, 0.5, 0.01, 0.5, 1.0e11, 110.0, 500.0), (1.0, 0.1, 0.5, 0.01, 0.5, 1.0e11, 200.0, 500.0), (0.0, 0.1, 0.05, 0.01, 0.5, 2.2e12, 110.0, 1.0e4))],
    models={"i": {"value": 6.5e-8, "grade": "measured", "source": "Jessup and Spencer 2012: 0.05 to 0.08 microns for Pele in 1999 and Tvashtar in 2007"},
            "j": {"value": 1.0e-7, "grade": "measured", "source": "Geissler and McMillan 2008: about 100 nm"},
            "o": {"value": 1.0, "grade": "derived", "source": "one of the unit itself"}}))


def grains(id_, name, formula_of, bends, density, white, lag, cone_, reach, shown, refs, source, curious, science):
    """What a plume's grains are, for one way of starting it."""
    ans = lambda v: {"N": bends[0], "D": density[0], "H": lag, "O": cone_ if v > 0 else 0.0, "W": white[0]}
    atoms.append(atom(
        id_, [("style", "s")], [(SOURCE_PORTS[k], k) for k in "NDHOW"],
        [par("cone", "a", cone_, [0.01, 1.5], reach)], refs, shown, name,
        f"N = e\nD = m\nH = {lag:g} + 0 * s\nO = if s > 0 then a else 0\nW = w",
        {"s": port("eruption.style", "1", "how the vent throws gas: 0 for not at all"),
         "e": port("eruption.grain_bends", "1", f"how strongly {formula_of} bends light"),
         "m": port("eruption.grain_density", "kg m-3", f"density of {formula_of}"),
         "a": port("eruption.cone", "1", "radians: how far from straight up the grains are thrown"),
         "w": port("eruption.whiteness", "1", f"share of the light it meets that a grain of {formula_of} throws on")},
        {k: port(*SOURCE[k]) for k in "NDHOW"}, source, curious, science,
        [dict(s=v, **ans(v)) for v in (2.0, 0.0)],
        models={"e": dict(zip(("value", "grade", "source"), bends)), "m": dict(zip(("value", "grade", "source"), density)), "w": dict(zip(("value", "grade", "source"), white))}))


grains("sse.eruption.frost_grains", "What the dust of a lava-driven plume is", "sulphur dioxide ice",
       (1.5, "measured", "sulphur dioxide ice in visible light, the sheet's so2-frost (Schmitt et al. 1994)"), (1980.0, "measured", "sulphur dioxide ice at 77 K, the sheet's so2 (SSHADE)"), (1.0, "measured", "clean sulphur dioxide frost takes up next to no visible light (Schmitt et al. 1994)"),
       0, math.radians(55), "How far from straight up the grains are thrown: angles from 0 to 55 degrees match Voyager's pictures of Prometheus.", "sulphur dioxide frost, carried along by the gas, in a wide fan",
       [cite(ME83, "the plumes of Io are frost carried by its own gas.")], src(ME83, "what the plumes are made of"),
       "The dust over Io's volcanoes is frost: sulphur dioxide that freezes as the gas spreads out into space.", "The frost freezes out of the gas itself and moves with it.")
grains("sse.eruption.sea_grains", "What the grains of an ice moon's jets are", "water ice",
       (1.31, "measured", "water ice in visible light (Warren and Brandt 2008, doi:10.1029/2007jd009744)"), (920.0, "measured", "water ice, 917 to 934 kg a cubic metre"), (1.0, "measured", "clean water ice takes up next to no visible light (Warren and Brandt 2008)"),
       1, math.radians(12.5), "How far from straight up the grains are thrown: Enceladus's jets spread 10 to 15 degrees (Porco et al. 2014).", "water ice, held back by the crack's walls, in a narrow fan",
       [cite(SC08, "grains leave far slower than the vapour.")], src(SC08, "collisions with the walls of the crack"),
       "The snow over Enceladus starts as steam in a crack. Each flake keeps bumping the walls on its way out, so the steam leaves it far behind.", "Grains grow in the crack and hit its walls, and each hit takes speed the gas has too little room to give back.")
grains("sse.eruption.dark_grains", "What the dust of a sunlit geyser is", "dark organic dust",
       (1.5, "assumed", "dark organic dust, 1.5 to 1.7"), (1000.0, "assumed", "loose organic dust"), (0.6, "assumed", "a soot grain this size takes in the light that falls on it and still turns aside as much again past its edge"),
       0, math.radians(5), "How far from straight up the dust is thrown: Triton's columns are a kilometre or less wide and eight high (Soderblom et al. 1990).", "dark dust from under the ice, in a straight column",
       [cite(SO90, "dark columns, a kilometre wide at most.")], src(SO90, "the columns' look"),
       "Triton's geysers are dark against its pink snow: they carry soot up from under the ice.", "The dust is fine enough for the gas to carry it at its own speed.")


def water_jet(z, T, M, f=0.01, k=0.1):
    return {"s": 3.0 if z >= f else 0.0, "V": T, "B": 0.0, "y": 1.0, "G": M, "k": k, "r": 3.0e-6}


def cracked(w, d, c, t):
    a, b = (w / d) ** 4, (c / t) ** 4
    return {"o": a / (1 + a), "k": b / (1 + b), "z": a / (1 + a) * (b / (1 + b))}


atoms.append(atom(
    "sse.eruption.cracked_sea",
    [("water_layer", "w"), ("ice_mean", "d"), ("cracks_reach", "c"), ("ice_thinnest", "t")],
    [("sea", "o"), ("cracks", "k"), ("strength", "z")],
    [],
    [cite(SC08, "the vapour comes from liquid water near its triple point, through cracks."), "Rudolph, M. L. et al. 2022, Geophys. Res. Lett. 49: cooling crusts create concomitant cryovolcanic cracks. https://doi.org/10.1029/2021gl094421"],
    "sea = (w/d)⁴ / (1 + (w/d)⁴), cracks = (c/t)⁴ / (1 + (c/t)⁴), strength = sea × cracks",
    "How surely a sea under ice reaches the sky",
    "a = w / d\nb = c / t\ne = a * a * a * a\nf = b * b * b * b\no = e / (1 + e)\nk = f / (1 + f)\nz = o * k",
    {"w": port("layer.thickness", "m", "how deep the world's water lies, ice and sea together"),
     "d": port("layer.thickness", "m", "how thick the ice is on average"),
     "c": port("layer.thickness", "m", "the thickest ice that cracks can cross"),
     "t": port("layer.thickness", "m", "how thick the ice is where it is thinnest")},
    {"o": port("eruption.sea_below", "1", "how surely liquid lies under the ice"),
     "k": port("eruption.cracks_cross", "1", "how surely cracks cross the ice where it is thinnest"),
     "z": port("surface.plume_strength", "1", "how strongly it erupts, 0 to 1")},
    src(SC08, "liquid water below the south pole"),
    "It takes two things to make an ice moon spout: a sea under the ice, and a crack that goes all the way down to it.",
    "Ice thinner than the water layer leaves liquid under it, and ice thinner than cracks can reach lets it out. Each answer slides smoothly from no to yes, half where the two are equal, and the two are taken as independent.",
    [dict(w=w, d=d, c=c, t=t, **cracked(w, d, c, t)) for w, d, c, t in ((6.5e4, 3.0e4, 1.5e4, 8.0e3), (1.0e5, 1.5e5, 1.5e4, 1.0e5))]))

atoms.append(atom(
    "sse.eruption.water_jet",
    [("strength", "z"), ("triple_point", "T"), ("vapour", "G")],
    [(SOURCE_PORTS[k], k) for k in "sVByMkr"],
    [par("dust_share", "b", 0.1, [0.0, 1.0], "Ice grains for each kilogram of vapour. Cassini: more than 0.06 (Porco et al. 2017), 0.07 if the grains are fluffy (Gao et al. 2015), 0.35 to 0.7 if they are solid (Ingersoll and Ewald 2011)."),
     par("grain_radius", "i", 3.0e-6, [1.0e-8, 1.0e-3], "Radius of the grains that carry most of the light: about 3 microns (Ingersoll and Ewald 2011)."),
     par("least", "f", 0.01, [0.0, 1.0], "Weaker than this, nothing is seen to erupt.")],
    [cite(PO17, "29 kg of ice a second, and at least 0.06 of it for each kilogram of vapour."), cite(GA15, "25 to 166 tonnes of ice in the plume at once."), cite(SC08, "grains leave far slower than the vapour.")],
    "gas at the liquid's triple point; grains 0.1 of it by mass, held back by the crack's walls",
    "What comes out of a crack over a hidden sea",
    "s = if z < f then 0 else 3\nV = T\nB = 0 * o\ny = 1\nM = G\nk = b\nr = i",
    {"z": port("surface.plume_strength", "1", "how strongly it erupts, 0 to 1"),
     "T": port("atmosphere.temperature", "K", "the liquid's triple point, where it boils and freezes at once"),
     "G": port("plume.vapour_rate", "kg s-1", "how much vapour leaves each second"),
     "b": port("eruption.dust_share", "1", "ice for each kilogram of vapour"),
     "i": port("eruption.grain_radius", "m", "radius of the grains"),
     "f": port("surface.plume_strength", "1", "the weakest seen"),
     "o": port("model.one_pascal", "Pa", "gives the pressure its unit")},
    {k: port(*SOURCE[k]) for k in "sVByMkr"},
    src(PO17, "the ice's rate and its share of the vapour"),
    "Open a crack down to a sea with no air above it and the water boils and freezes in the same breath. Out come steam and a fine snow.",
    "The vapour leaves from water at its triple point. Its grains form in the crack and keep bumping its walls, so they leave much slower than the vapour.",
    [dict(z=z, T=273.0, G=G, **{"M" if k == "G" else k: v for k, v in water_jet(z, 273.0, G).items()}) for z, G in ((0.77, 190.0), (0.001, 0.2))],
    models={"o": {"value": 1.0, "grade": "derived", "source": "one of the unit itself"}}))


R_GAS = 8.31446261815324


def sunlit(F, d, t, J, M, p, x, a=0.5, D=2.0, c=0.2, lo=3000.0, hi=9000.0, n=7.0, m=70.0):
    I = a * F
    w = I * min(d, D) / c
    V = 1 / max(1 / (t + w), 1 / t - R_GAS * math.log(m) / (J * M))
    B = p * math.exp(J * M / R_GAS * (1 / t - 1 / V))
    C = lo * (hi / lo) ** x
    return {"s": 4.0 if B > n * p else 0.0, "V": V, "B": B, "y": 1.0, "G": math.pi * C * C * I / J, "k": 0.025, "r": 1.0e-6}


def sunlit_out(**k):
    o = sunlit(**k)
    o["Y"] = o.pop("B")
    o["W"] = o["V"] - k["t"]
    return o


TRITON = dict(F=0.8, d=2.0, t=38.0, J=2.5e5, M=0.028, p=1.4)
atoms.append(atom(
    "sse.eruption.sunlit_ice",
    [("sunlight", "F"), ("ice_depth", "d"), ("ice_temperature", "t"), ("boil_heat", "J"), ("molar_mass", "M"), ("pressure", "p"), ("catch_draw", "x")],
    [("style", "s"), ("gas_temperature", "V"), ("held_pressure", "Y"), ("gas_in_jet", "y"), ("gas_flow", "G"), ("dust_share", "k"), ("grain_radius", "r"), ("warming", "W")],
    [par("gets_in", "a", 0.5, [0.0, 1.0], "Share of the sunlight that goes down through clear ice to dark ground under it. The rest is thrown back."),
     par("clear_depth", "D", 2.0, [0.01, 100.0], "How deep such ice stays clear: Voyager's team asks for a metre or two or more."),
     par("conducts", "c", 0.2, [0.01, 10.0], "How well the ice carries heat. Frozen nitrogen carries it about as badly as wood."),
     par("least_catch", "l", 3000.0, [1.0, 100000.0], "How far round the smallest vent the gas is gathered, seeping sideways under the ice."),
     par("most_catch", "h", 9000.0, [1.0, 100000.0], "The same for the greatest. Several hundred kilograms a second need the sunlight of a patch this wide."),
     par("breaks_at", "n", 7.0, [1.0, 1000.0], "How many times harder than the air the gas must press to break through. About 3.5 K of warming does it on Triton."),
     par("most_held", "m", 70.0, [1.0, 100000.0], "The most the gas is ever held at, in times the air's: past it the ice leaks as fast as the gas is made, however bright the sun."),
     par("dust_share", "b", 0.025, [0.0, 1.0], "Dark dust for each kilogram of gas: 10 kg a second in several hundred (Soderblom et al. 1990)."),
     par("grain_radius", "i", 1.0e-6, [1.0e-8, 1.0e-3], "Radius of the dust's grains.")],
    [cite(SO90, "columns 8 km high, dark clouds trailing over 100 km; up to 10 kg of dust and several hundred or more of nitrogen a second; less than 4 K of warming is plenty."), cite(BR90, "sunlight trapped under clear ice of low conductivity can drive them."), cite(SM89, "the gas under a clear layer of a metre or two.")],
    "ΔT = a F d / k, p_v = p exp(L M/R (1/T − 1/(T + ΔT))), Ṁ = π r² a F / L",
    "How sunlight under clear ice makes a geyser",
    "I = a * F\nw = I * min(d, D) / c\nV = 1 / max(1 / (t + w), 1 / t - R * ln(m) / (J * M))\nW = V - t\nY = p * exp(J * M / R * (1 / t - 1 / V))\nC = l * (h / l) ^ x\nG = pi * C * C * I / J\ns = if Y > n * p then 4 else 0\ny = 1\nk = b\nr = i",
    {"F": port("eruption.sunlight", "W m-2", "sunlight on the ground there, over a whole day"),
     "d": port("eruption.ice_depth", "m", "how deep the ice lies"),
     "t": port("climate.surface_temperature", "K", "how warm the ice's top is"),
     "J": port("material.latent_heat", "J kg-1", "heat that turns a kilogram of it to gas"),
     "M": port("material.molar_mass", "kg mol-1", "how heavy a mole of it is"),
     "p": port("atmosphere.surface_pressure", "Pa", "how hard the air presses"),
     "x": port("surface.vent_draw", "1", "the vent's own draw, 0 to 1, for how wide a patch feeds it"),
     "R": port("constant.R_gas", "J mol-1 K-1", "gas constant"),
     "a": port("eruption.gets_in", "1", "sunlight that gets in"),
     "D": port("eruption.ice_depth", "m", "deepest clear ice"),
     "c": port("eruption.ice_conducts", "W m-1 K-1", "how well the ice carries heat"),
     "l": port("eruption.catch_radius", "m", "the smallest patch"),
     "h": port("eruption.catch_radius", "m", "the greatest patch"),
     "n": port("eruption.breaks_at", "1", "pressure over the air's that breaks the ice"),
     "m": port("eruption.breaks_at", "1", "the most the gas is held at, over the air's pressure"),
     "b": port("eruption.dust_share", "1", "dust for each kilogram of gas"),
     "i": port("eruption.grain_radius", "m", "radius of the dust's grains")},
    {"s": port(*SOURCE["s"]), "V": port(*SOURCE["V"]), "Y": port(*SOURCE["B"]), "y": port(*SOURCE["y"]), "G": port(*SOURCE["M"]), "k": port(*SOURCE["k"]),
     "r": port(*SOURCE["r"]), "W": port("eruption.warming", "K", "how much warmer the ground under the ice is than its top")},
    src(SO90, "the geyser's budget"),
    "Triton is among the coldest places ever seen, yet it has geysers. Weak sunlight shines through clear nitrogen ice and warms the dark ground under it by about four degrees. That is enough to burst out.",
    "Clear ice works like a greenhouse: light gets in, and the heat has to soak out through ice that conducts badly. The ice's own vapour pressure rises steeply with warmth, so a few degrees make it press many times harder than the air. All the sunlight caught round the vent goes into turning ice to gas.",
    [dict(**dict(TRITON, **k), **sunlit_out(**dict(TRITON, **k))) for k in (dict(x=0.7), dict(x=0.2, F=0.3), dict(x=0.5, d=0.05), dict(x=0.5, F=130.0))],
    constants={"R": "sheet/R_gas"}))


def blow(v, u, V, B, p, y, H, g=4 / 3):
    w = math.sqrt(max(1 - (p / B) ** ((g - 1) / g), 0)) if B > 0 else 1.0
    return {"j": v * math.sqrt(y) * w, "w": (u if H > 0.5 else v) * math.sqrt(y) * w}

atoms.append(atom(
    "sse.eruption.laden_jet",
    [("gas_speed", "v"), ("slow_grain_speed", "u"), ("gas_in_jet", "y"), ("held_pressure", "B"), ("pressure", "p"), ("grain_lag", "H")],
    [("dust_speed", "w"), ("jet_speed", "j")],
    [],
    [cite(SP97, "Pele's plume stood 420 km high in 1996."), cite(ZH03, "a laden, cooler vent matches Pele's height and ring."), cite(SH23, "Enceladus's grains leave at 140 to 148 m/s, its vapour at several hundred or more.")],
    "v_jet = v √y √(1 − (p/p_v)^((γ−1)/γ))",
    "How fast a jet leaves, held back by what it carries and by the air",
    "f = if B > 0 * B then sqrt(max(1 - (p / max(B, p)) ^ ((g - 1) / g), 0)) else 1\nj = v * sqrt(y) * f\nw = if 2 * H > 1 then u * sqrt(y) * f else j",
    {"v": port("plume.gas_speed", "m s-1", "how fast the gas would leave by itself, into nothing"),
     "u": port("plume.grain_speed", "m s-1", "how fast grains leave that bump along a crack's walls"),
     "y": port("eruption.gas_in_jet", "1", "gas in the jet, by mass"),
     "B": port("eruption.held_pressure", "Pa", "how hard the gas presses before it gets out; 0 for far harder than the air"),
     "p": port("atmosphere.surface_pressure", "Pa", "how hard the air presses"),
     "H": port("eruption.grain_lag", "1", "1 where the grains leave slower than the gas"),
     "g": port("model.heat_ratio", "1", "heat capacity of the gas at steady pressure over steady volume")},
    {"j": port("surface.vent_gas_speed", "m s-1", "how fast the jet leaves the vent"),
     "w": port("eruption.dust_speed", "m s-1", "how fast its dust leaves")},
    src(ZH03, "the speed at the vent that matches Pele"),
    "A fountain of pure gas from Pele would fly 700 kilometres up. It carries drops of lava with it, and they hold it back to 300 or 400.",
    "The gas's energy of motion is shared with the drops it drags along, which are too coarse to give it their heat in the moment they spend in the throat. Gas that presses only a few times harder than the air outside spreads less, so it leaves slower than it would into nothing.",
    [dict(v=v, u=u, y=y, B=B, p=p, H=H, **blow(v, u, 0, B, p, y, H)) for v, u, y, B, p, H in ((1290.0, 155.0, 0.675, 0.0, 1.0e-4, 0.0), (1000.0, 120.0, 1.0, 0.0, 0.0, 1.0), (316.0, 38.0, 1.0, 11.5, 1.4, 0.0))],
    models={"g": {"value": 4 / 3, "grade": "assumed", "source": "the same as the gas speed's own (sse.surface.vent_gas_speed)"}}))


def in_air(M, v, p, H, g, a=3.5, n=1.4, e=1e-12):
    q = M * v / (max(p, e) / (g * H)) / ((n - 1) / n * g / H)
    return {"T": a * q ** 0.25}


atoms.append(atom(
    "sse.eruption.jet_in_air",
    [("gas_flow", "M"), ("jet_speed", "v"), ("pressure", "p"), ("scale_height", "H"), ("gravity", "g")],
    [("air_top", "T")],
    [],
    [cite(PS20, "the top at 3.5 times the fourth root of the jet's push over how stiffly the air is layered."), cite(SO90, "Triton's columns stop 8 km up and drift off as clouds.")],
    "z = 3.5 (Ṁ v / ρ N²)^¼, N² = (γ−1)/γ · g/H",
    "How high the air lets a jet climb",
    "d = max(p, e) / (g * H)\nq = M * v / d / ((n - 1) / n * g / H)\nT = a * sqrt(sqrt(q))",
    {"M": port("surface.vent_gas_flow", "kg s-1", "gas the vent throws each second"),
     "v": port("surface.vent_gas_speed", "m s-1", "how fast the jet leaves the vent"),
     "p": port("atmosphere.surface_pressure", "Pa", "how hard the air presses"),
     "H": port("atmosphere.scale_height", "m", "the height over which the air thins to a third"),
     "g": port("body.surface_gravity", "m s-2", "surface gravity"),
     "e": port("model.least_air", "Pa", "air thinner than this counts as this much, so it does not divide by nothing"),
     "n": port("model.heat_ratio", "1", "heat capacity of the air at steady pressure over steady volume"),
     "a": port("model.jet_top", "1", "the top, over the fourth root")},
    {"T": port("eruption.air_top", "m", "the highest the jet gets before the air stops it")},
    src(PS20, "section 6"),
    "Blow smoke at the ceiling of a cold, still room and it stops partway, then spreads out flat. Triton's geysers do that eight kilometres up.",
    "A jet drags air along as it climbs, so it slows, and air from below is heavier than the air it reaches. Both stop it at a height that goes as the fourth root of the jet's push. The air is taken as one temperature all the way up.",
    [dict(M=M, v=v, p=p, H=H, g=g, **in_air(M, v, p, H, g)) for M, v, p, H, g in ((300.0, 200.0, 1.4, 14400.0, 0.779), (20.0, 200.0, 1.4, 14400.0, 0.779))],
    models={"e": {"value": 1.0e-12, "grade": "assumed", "source": "far thinner than any air a jet would feel"},
            "n": {"value": 1.4, "grade": "derived", "source": "a gas of two-atom molecules"},
            "a": {"value": 3.5, "grade": "measured", "source": "Papanicolaou and Stamoulis 2020"}}))


def plume(s, S, h, r, g, T=1e12, L=1.0, O=math.radians(55), e=0.1):
    up = s > 0 and (S < 1 or s > 2)
    held = up and s > 2 and T < min(h, L)
    H = (T if held else h) if up else 0.0
    w = math.sin(2 * O) if O < math.pi / 4 else 1.0
    return {"H": H, "K": (e * T if held else r * w) if up else 0.0, "t": 2 * math.sqrt(2 * H / g), "A": 1.0 if held else 0.0}


atoms.append(atom(
    "sse.eruption.plume",
    [("style", "s"), ("stifling", "S"), ("height", "h"), ("ring_radius", "r"), ("gravity", "g"), ("air_top", "T"), ("scale_height", "L"), ("cone", "O")],
    [("plume_height", "H"), ("plume_ring", "K"), ("flight_time", "t"), ("adrift", "A")],
    [],
    [cite(ME83, "plumes fly freely where there is almost no air."), cite(SO90, "Triton's columns, a kilometre wide at most, stop 8 km up in its thin air and drift.")],
    "H = h where nothing stops the jet, the air's own limit where that lies in the thick of the air; t = 2 √(2H/g)",
    "What stands over a volcano: how high, how wide and for how long each grain flies",
    "u = if s > 0 and (S < 1 or s > 2) then 1 else 0\nA = if u > 0 and s > 2 and T < min(h, L) then 1 else 0\nH = if u > 0 then (if A > 0 then T else h) else 0 * h\nK = if u > 0 then (if A > 0 then e * T else r * (if 4 * O < pi then sin(2 * O) else 1)) else 0 * r\nt = 2 * sqrt(2 * H / g)",
    {"s": port("eruption.style", "1", "how the vent throws gas: 0 for not at all"),
     "S": port("surface.plume_stifling", "1", "the air's push over the jet's: 1 or more stops a hot jet, whose ash column the weather makes"),
     "h": port("surface.plume_height", "m", "how high the jet would rise freely"),
     "r": port("surface.plume_ring_radius", "m", "how far out it would land, thrown every way"),
     "g": port("body.surface_gravity", "m s-2", "surface gravity"),
     "T": port("eruption.air_top", "m", "the highest the jet gets before the air stops it"),
     "L": port("atmosphere.scale_height", "m", "the height over which the air thins to a third: a jet that gets past it is out of the air"),
     "O": port("eruption.cone", "1", "radians: how far from straight up the grains are thrown"),
     "e": port("model.jet_spread", "1", "how fast a jet in air widens as it climbs")},
    {"H": port("eruption.plume_height", "m", "how high the plume stands (0: none)"),
     "K": port("eruption.plume_ring", "m", "how far out it lands, or how wide it has grown where the air holds it up (0: none)"),
     "t": port("eruption.flight_time", "s", "how long a grain takes up and down"),
     "A": port("eruption.adrift", "1", "1 where the air holds the plume up and the wind takes it")},
    src(ME83, "ballistic plumes"),
    "On Io a grain thrown from a volcano takes over ten minutes to come down.",
    "Where there is next to no air the grains fly free, straight up and down under the gravity at the ground, a little short for the tallest plumes. Thin air can stop a cold jet partway: it comes to rest and the wind takes it. Thick air stops a hot jet at its mouth.",
    [dict(s=s, S=S, h=h, r=r, g=g, T=T, L=L, O=O, **plume(s, S, h, r, g, T, L, O))
     for s, S, h, r, g, T, L, O in ((2.0, 0.01, 3.6e5, 7.2e5, 1.796, 1.5e5, 8.0e3, math.radians(55)), (1.0, 3.0, 9.0e4, 1.8e5, 1.796, 1.0e3, 8.0e3, math.radians(55)),
                                    (3.0, 0.0, 7.3e4, 1.5e5, 0.113, 1.0e9, 3.0e4, math.radians(12.5)), (4.0, 50.0, 2.6e4, 5.2e4, 0.779, 8.0e3, 1.44e4, math.radians(5)))],
    models={"e": {"value": 0.1, "grade": "measured", "source": "any jet in still air widens by about a tenth of the way it has gone (Papanicolaou and List 1988, doi:10.1017/S0022112088001600)"}}))

LAMBDA = (("R", "a", 6.1e-7), ("N", "b", 5.5e-7), ("B", "c", 4.65e-7))


def dust(M, k, t, K, r, e=1.5, d=1980.0):
    D = k * M * t
    z = ((e * e - 1) / (e * e + 2)) ** 2 * 8 / 3
    o = {"D": D}
    x = 2 * math.pi * r / 5.5e-7
    q = 2 + 1.5 / (1 + (x * (e - 1) / 4) ** 2)
    for out, _, lam in LAMBDA:
        y = z * (2 * math.pi * r / lam) ** 4
        o[out] = 0.0 if K <= 0 else 3 * D / (4 * d * r * math.pi * K * K) * (y / (1 + y / q))
    o["G"] = 0.75 * x * x / (2.3 + x * x)
    return o


atoms.append(atom(
    "sse.eruption.dust_veil",
    [("gas_flow", "M"), ("dust_share", "k"), ("flight_time", "t"), ("plume_ring", "K"), ("grain_radius", "r"), ("grain_bends", "e"), ("grain_density", "d")],
    [("dust_aloft", "D"), ("veil_red", "R"), ("veil_green", "N"), ("veil_blue", "B"), ("onward", "G")],
    [],
    [cite(GM08, "about a thousand tonnes of dust in each Prometheus-type plume."), cite(JS12, "one thousand to ten thousand tonnes of dust in Pele-type plumes, bluest in the shortest light."), cite(PO17, "one part in a thousand of the light is turned aside 50 km over Enceladus."), "van de Hulst, H. C. 1957, Light Scattering by Small Particles, Wiley: a small clear grain scatters as the fourth power of its size over the wavelength, a large one twice its own shadow. https://archive.org/details/lightscatteringb0000hulst"],
    "D = k Ṁ t, τ = 3 Q D / (4 ρ r · πK²), Q = Qᵣ/(1 + Qᵣ/q), Qᵣ = (8/3)(2πr/λ)⁴ ((n²−1)/(n²+2))²",
    "How much light a volcano's dust catches",
    "D = k * M * t\nz = (e * e - 1) / (e * e + 2)\ny = 8 * z * z / 3\nw = 2 * pi * r\nx = w / b\nj = x * (e - 1) / 4\nq = l + m / (1 + j * j)\nS = if K > 0 * K then 3 * D / (4 * d * r * pi * K * K) else 0 * D / (d * r * r * r)\nf = y * (w / a) ^ 4\ng = y * (w / b) ^ 4\nh = y * (w / c) ^ 4\nR = S * f / (1 + f / q)\nN = S * g / (1 + g / q)\nB = S * h / (1 + h / q)\nG = o * x * x / (p + x * x)",
    {"M": port("surface.vent_gas_flow", "kg s-1", "gas the vent throws each second"),
     "k": port("eruption.dust_share", "1", "fine dust for each kilogram of gas"),
     "t": port("eruption.flight_time", "s", "how long a grain is in the air"),
     "K": port("eruption.plume_ring", "m", "how far out it lands"),
     "r": port("eruption.grain_radius", "m", "radius of the grains"),
     "e": port("eruption.grain_bends", "1", "how strongly the grains bend light"),
     "d": port("eruption.grain_density", "kg m-3", "density of a grain"),
     "l": port("model.grain_large", "1", "the light a large grain turns aside, over its own shadow"),
     "m": port("model.grain_more", "1", "how much more one about as wide as the light's wave does"),
     "o": port("model.most_onward", "1", "how strongly a large grain throws light onward"),
     "p": port("model.onward_half", "1", "how soon a grain does, by the square of its girth over the light's wave"),
     "a": port("model.red_wavelength", "m", "red light"),
     "b": port("model.green_wavelength", "m", "green light"),
     "c": port("model.blue_wavelength", "m", "blue light")},
    {"D": port("eruption.dust_aloft", "kg", "dust in the air at once"),
     "R": port("eruption.veil_red", "1", "share of red light the dust turns aside, looked down on, on average over the plume"),
     "N": port("eruption.veil_green", "1", "the same for green light"),
     "B": port("eruption.veil_blue", "1", "the same for blue light"),
     "G": port("eruption.onward", "1", "how strongly the grains throw light onward: 0 every way alike, near 1 straight on")},
    src(GM08, "dust masses from how much light the plumes scatter"),
    "A volcano on Io keeps a thousand tonnes of dust in the air, spread so thin that you look straight through it. It shows best against black space, and bluish, like cigarette smoke.",
    "The dust in flight is its supply times the time each grain flies. Clear grains far smaller than the light's wavelength scatter as 1/λ⁴; large ones turn aside twice the light that falls on them, all colours alike, and throw most of it onward. The two are joined smoothly, within a few tens of parts in a hundred of the exact (Mie) answer.",
    [dict(M=M, k=k, t=t, K=K, r=r, e=e, d=d, **dust(M, k, t, K, r, e, d)) for M, k, t, K, r, e, d in ((1.0e4, 0.03, 1260.0, 7.2e5, 6.5e-8, 1.5, 1980.0), (1.1e4, 0.15, 630.0, 1.8e5, 1.0e-7, 1.5, 1980.0), (1.1e4, 0.15, 0.0, 0.0, 1.0e-7, 1.5, 1980.0), (200.0, 0.1, 2500.0, 9.0e4, 3.0e-6, 1.31, 920.0))],
    models={"l": {"value": 2.0, "grade": "derived", "source": "van de Hulst 1957: the limit for a large grain"},
            "m": {"value": 1.5, "grade": "assumed", "source": "the first and highest peak of the exact (Mie) curve is near 4"},
            "o": {"value": 0.75, "grade": "assumed", "source": "micron ice grains, 0.6 to 0.8 (Hedman et al. 2009, doi:10.1088/0004-637x/693/2/1749)"},
            "p": {"value": 2.3, "grade": "assumed", "source": "joins that to the exact answer near 0.2 for grains a fifth of a micron across"},
            "a": {"value": 6.1e-7, "grade": "assumed", "source": "where a screen's red lies"},
            "b": {"value": 5.5e-7, "grade": "assumed", "source": "where a screen's green lies"},
            "c": {"value": 4.65e-7, "grade": "assumed", "source": "where a screen's blue lies"}}))


def glow(P, T, F, t, f=0.06):
    return {"A": f * P / (SIGMA * T ** 4), "C": (F / SIGMA + t ** 4) ** 0.25}


atoms.append(atom(
    "sse.eruption.glow",
    [("power", "P"), ("lava_temperature", "T"), ("floor_flux", "F"), ("ground_temperature", "t")],
    [("glowing_area", "A"), ("crust_temperature", "C")],
    [par("bare_share", "f", 0.06, [0.0, 1.0], "Share of the vent's heat that leaves from bare, glowing lava: cracks, fountains and new flows. The rest leaves through dark crust.")],
    [cite(DA01, "Pele's glow is that of half a square kilometre at 1400 K, a few parts in a hundred of its heat."), cite(DP23, "a quarter of a square kilometre at 1200 K at Kanehekili, and thousands at 300 K.")],
    "A = f P / (σ T⁴), T_crust = (F/σ + T_g⁴)^¼",
    "How much bare lava glows, and how warm the dark crust is",
    "A = f * P / (s * T ^ 4)\nC = sqrt(sqrt(F / s + t ^ 4))",
    {"P": port("surface.vent_power", "W", "heat the vent gives out"),
     "T": port("eruption.lava_temperature", "K", "how hot the lava is when it comes out"),
     "F": port("surface.lava_flux", "W m-2", "the mean heat a square metre of its crusted lava gives out"),
     "t": port("climate.surface_temperature", "K", "how warm the ground is"),
     "s": port("constant.sigma_SB", "W m-2 K-4", "heat a black surface gives off"),
     "f": port("eruption.bare_share", "1", "share of the heat from bare lava")},
    {"A": port("eruption.glowing_area", "m2", "bare lava that glows"),
     "C": port("eruption.crust_temperature", "K", "how warm the crust over the rest is")},
    src(DP23, "a little hot lava and a great deal of warm crust"),
    "Most of a lava lake is a dark skin you could mistake for cold rock. All the glow comes from a few cracks and fountains, half a square kilometre at Pele.",
    "Radiation as from a black surface. Lava at 1600 K gives off so much that a few parts in a hundred of a vent's heat needs under a square kilometre.",
    [dict(P=P, T=T, F=F, t=t, **glow(P, T, F, t)) for P, T, F, t in ((2.2e12, 1600.0, 300.0, 110.0), (1.0e11, 1400.0, 300.0, 737.0))],
    constants={"s": "constants/sigma_SB"}))


def spell(o, L, u, s, a=1.0, b=0.25, c=40.0):
    n = c if s > 3 else 0.0 if s > 2 else a if s > 1 else b
    C = L * (1 + n)
    w = 2 * math.pi * (o / C + u)
    y = math.atan2(math.sin(w), math.cos(w))
    h = math.pi / (1 + n)
    on = s > 0 and abs(y) < h
    gone = (y + h if on else (y - h if y > 0 else y + 2 * math.pi - h)) / (2 * math.pi) * C
    left = (h - y if on else (2 * math.pi - h - y if y > 0 else -h - y)) / (2 * math.pi) * C
    return {"N": 1.0 if on else 0.0, "G": gone, "E": left}


atoms.append(atom(
    "sse.eruption.spell",
    [("date", "o"), ("spell", "L"), ("round_draw", "u"), ("style", "s")],
    [("throwing", "N"), ("since", "G"), ("until", "E")],
    [par("magma_rest", "a", 1.0, [0.0, 100.0], "How long a vent that throws magma gas rests between spells, over how long it throws."),
     par("frost_rest", "b", 0.25, [0.0, 100.0], "How long a vent that boils frost rests between spells, over how long it throws."),
     par("sun_rest", "c", 40.0, [0.0, 10000.0], "The same for a vent that sunlight drives: Voyager saw about 120 streaks laid by old ones on Triton, and two to four throwing.")],
    [cite(GE04, "plumes of both kinds come and go or go on for years; their rings fade in months to years."), cite(ME83, "the giants throw for days to weeks, the small ones for years.")],
    "on where |ψ| < π/(1 + r), ψ = 2π (t/C + u) wrapped, C = L (1 + r)",
    "Whether a volcano is throwing gas today or resting",
    "n = if s > 3 then c else (if s > 2 then 0 else (if s > 1 then a else b))\nC = L * (1 + n)\nw = 2 * pi * (o / C + u)\ny = atan2(sin(w), cos(w))\nh = pi / (1 + n)\nN = if s > 0 and abs(y) < h then 1 else 0\nG = C * (if N > 0 then y + h else (if y > 0 then y - h else y + 2 * pi - h)) / (2 * pi)\nE = C * (if N > 0 then h - y else (if y > 0 then 2 * pi - h - y else 0 - h - y)) / (2 * pi)",
    {"o": port("eruption.date", "s", "the date, from the universe's present"),
     "L": port("eruption.spell_length", "s", "how long the vent throws at a time"),
     "u": port("surface.vent_draw", "1", "the vent's own draw, 0 to 1, for where it is in its round"),
     "s": port("eruption.style", "1", "how the vent throws gas: 0 for not at all"),
     "a": port("eruption.rest_share", "1", "rest over spell, magma gas"),
     "b": port("eruption.rest_share", "1", "rest over spell, boiled frost"),
     "c": port("eruption.rest_share", "1", "rest over spell, ice warmed by sunlight")},
    {"N": port("eruption.throwing", "1", "1 while it throws, 0 while it rests"),
     "G": port("eruption.since", "s", "how long it has been so"),
     "E": port("eruption.until", "s", "how long it will go on so")},
    src(GE04, "episodic and lasting plumes over five years"),
    "Visit Io a month later and the skyline has changed. One giant has gone quiet and another has woken.",
    "Each vent throws and rests in a steady round of its own. Real ones are irregular; what is right is how long a spell lasts and how many vents throw at once. The lava goes on giving off its heat between spells.",
    [dict(o=o, L=L, u=u, s=s, **spell(o, L, u, s)) for o, L, u, s in ((8.0e8, 1.5e6, 0.3, 2.0), (8.0e8, 3.0e8, 0.3, 1.0), (1.0e6, 1.5e6, 0.45, 2.0), (1.0e6, 1.5e6, 0.3, 2.0), (0.0, 1.0e6, 0.0, 0.0))]))

# VE4: the rare great bursts, whose haze high in the air cools the world for years.
R_GAS = 8.31446261815324


def bursts(F, w, p, T, a=0.036, G=0.04, g=0.003, c=0.75, D=2500.0, M=0.018):
    n = g + w * (G - g)
    v = n * R_GAS * T / (M * max(p, 1.0))
    f = v / (v + (1 - n) / D)
    return {"n": n, "f": f, "E": F * a * n / G * min(1.0, max(0.0, (f - c) / (0.95 - c)))}


atoms.append(atom(
    "sse.eruption.bursts",
    [("lava_flow", "F"), ("wet", "w"), ("pressure", "p"), ("lava_temperature", "T")],
    [("magma_gas_share", "n"), ("froth", "f"), ("burst_flow", "E")],
    [par("burst_share", "a", 0.036, [0.0, 1.0], "Share of a wet world's lava that bursts out of the ground rather than wells up, most of it under the sea. Set so that Earth has an eruption of Pinatubo's size in 110 years (Rougier et al. 2018)."),
     par("wet_gas", "G", 0.04, [0.001, 0.2], "Gas in magma that sea water has got into, by mass."),
     par("dry_gas", "g", 0.003, [0.0, 0.2], "Gas in magma on a world with no sea to feed it, by mass."),
     par("froth_breaks", "c", 0.75, [0.3, 0.94], "Share of bubbles, by volume, at which froth flies apart into ash.")],
    [cite(RO18, "how often Earth has great eruptions."), cite(GA23, "about 43 parts in a hundred of what volcanoes on land put out is thrown out, the rest is lava.")],
    "E = a (n/n_w) F clamp((φ − φ_c)/(0.95 − φ_c)), φ = bubbles by volume at the ground's pressure",
    "How much of a world's lava bursts out",
    "n = g + w * (G - g)\nv = n * R * T / (M * max(p, o))\nf = v / (v + (1 - n) / D)\nE = F * a * n / G * min(1, max(0, (f - c) / (b - c)))",
    {"F": port("eruption.lava_flow", "kg s-1", "lava the whole world lets out each second"),
     "w": port("eruption.wet", "1", "1 where a sea feeds water to its magma, 0 on a dry world"),
     "p": port("atmosphere.surface_pressure", "Pa", "how hard the air presses on the ground"),
     "T": port("eruption.lava_temperature", "K", "how hot the lava is when it comes out"),
     "a": port("eruption.burst_share", "1", "share of a wet world's lava that bursts out"),
     "G": port("eruption.gas_share", "1", "gas in wet magma, by mass"),
     "g": port("eruption.gas_share", "1", "gas in dry magma, by mass"),
     "c": port("eruption.froth", "1", "bubbles by volume at which froth flies apart"),
     "b": port("model.froth_all_breaks", "1", "bubbles by volume at which all of it does"),
     "D": port("model.magma_density", "kg m-3", "density of magma with no bubbles"),
     "M": port("model.magma_gas_molar_mass", "kg mol-1", "what a mole of the gas weighs: steam"),
     "o": port("model.one_pascal", "Pa", "the least air that is told from none"),
     "R": port("constant.R_gas", "J mol-1 K-1", "gas constant")},
    {"n": port("eruption.gas_share", "1", "gas in the magma, by mass"),
     "f": port("eruption.froth", "1", "bubbles in the magma at the ground, by volume"),
     "E": port("eruption.burst_flow", "kg s-1", "magma thrown out in bursts, averaged over a long time")},
    src(RO18, "table 2, for the share"),
    "Magma bursts for the reason a shaken bottle does. Gas that was squeezed into it comes out as bubbles, and when three parts in four are bubbles the froth flies apart. Under air as thick as Venus's the bubbles stay small, and the lava just wells up.",
    "The bubbles are worked out at the ground's own air pressure, for gas that has all come out of the melt. Water is what makes Earth's magma burst, and it gets there where sea floor sinks. A dry world's magma holds less than a tenth as much gas.",
    [dict(F=F, w=w, p=p, T=T, **bursts(F, w, p, T)) for F, w, p, T in ((9.3e5, 1.0, 1.014e5, 1550.0), (2.3e6, 0.0, 9.2e6, 1800.0), (4.0e7, 0.0, 1.0e-4, 1800.0))],
    constants={"R": "sheet/R_gas"},
    models={"b": {"value": 0.95, "grade": "assumed", "source": "froth is ash well before it is all gas"},
            "D": {"value": 2500.0, "grade": "measured", "source": "density of magma as solid rock, as weather's ash reads it"},
            "M": {"value": 0.018, "grade": "measured", "source": "steam, 18 g/mol"},
            "o": {"value": 1.0, "grade": "assumed", "source": "one pascal"}}))


def great_sizes(E, v, m=2.0e12, l=1.0e11, h=1.0e16, b=1.04):
    X, Y = h / m, l / m
    t = X ** -b
    I = (math.log(X / Y) if abs(b - 1) * 1024 < 1 else b / (1 - b) * (X ** (1 - b) - Y ** (1 - b))) / (1 - t)
    return {"N": E / (m * I), "q": m * (t + v * (1 - t)) ** (-1 / b)}


atoms.append(atom(
    "sse.eruption.great_sizes",
    [("burst_flow", "E"), ("rank_draw", "v")],
    [("how_often", "N"), ("mass", "q")],
    [par("least", "m", 2.0e12, [1.0e11, 1.0e14], "The smallest eruption counted as great, kg: about a sixth of Pinatubo. Smaller ones leave no cooling that could be measured."),
     par("smallest_burst", "l", 1.0e11, [1.0e8, 1.0e12], "The smallest burst that shares in what is thrown out, kg."),
     par("largest", "h", 1.0e16, [1.0e14, 1.0e18], "The largest a world can have, kg: the Fish Canyon Tuff, Earth's greatest known."),
     par("steepness", "b", 1.04, [0.5, 2.0], "How fast eruptions get rarer with size: ten times the mass, about eleven times as rare.")],
    [cite(RO18, "return times of 14, 110, 1,200 and 17,000 years for 10^12, 10^13, 10^14 and 10^15 kg and over.")],
    "N(>m) ∝ m^(−b) up to the largest, with ∫ m dN = E",
    "How often a great eruption comes, and how big one is",
    "X = h / m\nY = l / m\nt = X ^ (-b)\nI = (if abs(b - 1) * 32 ^ 2 < 1 then ln(X / Y) else b / (1 - b) * (X ^ (1 - b) - Y ^ (1 - b))) / (1 - t)\nN = E / (m * I)\nq = m * (t + v * (1 - t)) ^ (-1 / b)",
    {"E": port("eruption.burst_flow", "kg s-1", "magma thrown out in bursts, averaged over a long time"),
     "v": port("surface.vent_draw", "1", "this eruption's own draw, 0 to 1: the share of great eruptions that are bigger than it"),
     "m": port("eruption.great_mass", "kg", "the smallest counted"),
     "l": port("eruption.great_mass", "kg", "the smallest that shares in the flow"),
     "h": port("eruption.great_mass", "kg", "the largest"),
     "b": port("eruption.steepness", "1", "how fast they get rarer with size")},
    {"N": port("eruption.great_often", "s-1", "great eruptions in a second, on average"),
     "q": port("eruption.great_mass", "kg", "magma this one throws out")},
    src(RO18, "table 2, the authors' own estimates"),
    "Earth has an eruption like Pinatubo's about once a century, one like Tambora's about once in twelve centuries, and one ten times that about every seventeen thousand years.",
    "The sizes follow one power law, and the count follows from it: all the eruptions together must throw out what the world's magma supplies. A world with ten times the lava has each size ten times as often.",
    [dict(E=E, v=v, **great_sizes(E, v)) for E, v in ((3.2e4, 1.0), (3.2e4, 0.1), (3.2e5, 0.001))]))


def great_burst(q, g, s=1.9e-3, e=0.8, w=0.7, r=3.0e8, k=0.5, m=1.0e13):
    z = r * (q / m) ** k
    return {"S": s * m * (q / m) ** e * math.exp(math.log(10) * w * (2 * g - 1)), "z": z, "D": q / z}


atoms.append(atom(
    "sse.eruption.great_burst",
    [("mass", "q"), ("sulphur_draw", "g")],
    [("sulphur", "S"), ("rate", "z"), ("duration", "D")],
    [par("sulphur_share", "s", 1.9e-3, [0.0, 0.1], "Sulphur dioxide from an eruption of 10^13 kg, as a share of its mass."),
     par("sulphur_power", "e", 0.8, [0.3, 1.5], "How the sulphur grows with the mass."),
     par("sulphur_spread", "w", 0.7, [0.0, 2.0], "How far one eruption may be from the next, in powers of ten each way."),
     par("rate_at", "r", 3.0e8, [1.0e6, 1.0e11], "Magma a second from an eruption of 10^13 kg, kg/s: Pinatubo's nine hours."),
     par("rate_power", "k", 0.5, [0.0, 1.0], "How the rate grows with the mass.")],
    [cite(SB24, "sulphur against size for eruptions since the last ice age, table 1 and figure 4."), cite(SE04, "Tambora's 30 to 33 cubic kilometres of magma and 53 to 58 million tonnes of sulphur dioxide in about a day.")],
    "S = s m₀ (m/m₀)^0.8 · 10^(w(2g − 1)), ṁ = r (m/m₀)^½, D = m/ṁ",
    "What one great eruption lets go, and how fast",
    "z = r * (q / m) ^ k\nD = q / z\nS = s * m * (q / m) ^ e * 10 ^ (w * (2 * g - 1))",
    {"q": port("eruption.great_mass", "kg", "magma it throws out"),
     "g": port("surface.vent_draw", "1", "its own draw, 0 to 1, for how sulphurous it is"),
     "s": port("eruption.sulphur_share", "1", "sulphur dioxide over magma, by mass"),
     "e": port("eruption.steepness", "1", "how sulphur grows with size"),
     "w": port("eruption.sulphur_spread", "1", "the spread, in powers of ten"),
     "r": port("eruption.great_rate", "kg s-1", "magma a second at the reference size"),
     "k": port("eruption.steepness", "1", "how the rate grows with size"),
     "m": port("model.great_reference", "kg", "the size the figures are given at")},
    {"S": port("eruption.great_sulphur", "kg", "sulphur dioxide it puts into the air"),
     "z": port("eruption.great_rate", "kg s-1", "magma it throws out each second"),
     "D": port("eruption.great_duration", "s", "how long it goes on")},
    src(SB24, "table 1"),
    "The sulphur matters more than the ash. Ash falls in days; sulphur turns to a fine haze of acid drops that hangs above the weather for years. El Chichon threw out a tenth of Pinatubo's rock and nearly half its sulphur.",
    "A line through the ice-core and satellite figures, with their scatter drawn for each eruption. It comes from Earth's magmas; a world whose rock holds more sulphur would give more.",
    [dict(q=q, g=g, **great_burst(q, g)) for q, g in ((1.26e13, 0.5), (8.0e13, 0.2), (1.26e15, 0.5))],
    models={"m": {"value": 1.0e13, "grade": "assumed", "source": "magnitude 6, near Pinatubo's"}}))


def veil_cools(x, C):
    return {"y": C * (1 - math.exp(-x / C))}


atoms.append(atom(
    "sse.eruption.veil_cools",
    [("alone", "x"), ("most", "C")],
    [("cooling", "y")],
    [],
    [cite(EN25, "however much sulphur goes up, the forcing stops at about 65 W/m2 and the cooling at about 10 K.")],
    "ΔT = C (1 − e^(−x/C))",
    "How much haze can cool a world at most",
    "y = C * (1 - exp(-x / C))",
    {"x": port("eruption.veil_cooling", "K", "cooling if each part of the haze did as much as the first"),
     "C": port("eruption.veil_cooling", "K", "the most it can come to")},
    {"y": port("eruption.veil_cooling", "K", "the cooling there is")},
    src(EN25, "abstract: about 10 K at most"),
    "Twice the haze does not cool twice as much. With more sulphur in the air the drops grow bigger, fall sooner and turn back less light for their weight.",
    "A small haze cools in proportion. A great one runs up against a limit that several climate models agree on.",
    [dict(x=x, C=C, **veil_cools(x, C)) for x, C in ((0.36, 10.0), (1.1, 10.0), (60.0, 10.0))],
    positive=[("most", "the most it can come to")]))

def haze_over(R, T, E=6.371e6, K=288.0):
    h = (E / R) ** 2
    return {"h": h, "c": h * T / K}


atoms.append(atom(
    "sse.eruption.haze_over",
    [("radius", "R"), ("ground_temperature", "T")],
    [("thicker", "h"), ("stronger", "c")],
    [],
    [cite(EN25, "haze dims sunlight by a share that goes with how thick it is.")],
    "h = (R⊕/R)², c = h T/T⊕",
    "How far the same sulphur goes on another world",
    "h = (E / R) ^ 2\nc = h * T / K",
    {"R": port("body.radius", "m", "the world's radius"),
     "T": port("climate.surface_temperature", "K", "how warm its ground is"),
     "E": port("constant.R_earth_mean", "m", "radius of the Earth, where the sulphur's effect was measured"),
     "K": port("model.earth_warmth", "K", "how warm the Earth's ground is")},
    {"h": port("eruption.haze_thicker", "1", "how much thicker the haze lies than it would on Earth"),
     "c": port("eruption.haze_stronger", "1", "how much more it cools than it would on Earth")},
    src(EN25, "the forcing against the haze's depth"),
    "An eruption like Pinatubo's on a world half as wide as Earth would spread the same haze over a quarter of the ground, so it would be four times as thick.",
    "The haze spreads over the whole world, so its depth goes with the area. It turns back a share of the sunlight, and a world that loses a share of its sunlight cools by a quarter of that share of its own temperature.",
    [dict(R=R, T=T, **haze_over(R, T)) for R, T in ((3.39e6, 214.0), (7e6, 300.0))],
    constants={"E": "sheet/R_earth_mean"},
    models={"K": {"value": 288.0, "grade": "measured", "source": "Earth's mean ground temperature"}},
    positive=[("radius", "the world's radius")]))

d = {"format": "sse.formulas/1", "family": "eruption",
     "about": "Physics blocks whose maths is a formula: a volcanic vent at work on any world whose inside is hot enough (track L5, VE1). Its heat comes from the world's own core history; the flows sse.base.eruption and sse.base.eruption-spell join these to the older vent blocks in the surface family.",
     "atoms": atoms}


def make(path_nodes, doc, tests):
    """A flow from its nodes: what an earlier block makes feeds a later one of the same kind; the rest is an input."""
    surface = {a["id"]: a for f in ("surface", "air", "heat") for a in json.load(open(os.path.join(PHYS, "formulas", f + ".json"), encoding="utf-8"))["atoms"]}
    by = {**surface, **{a["id"]: a for a in atoms}}
    made, inputs, wires, pubs = {}, {}, [], []
    for node, block, names in path_nodes:
        a = by[block]
        for i in a["inputs"]:
            kind = a["equation"]["inputs"][i["letter"]]["kind"]
            name = names.get(i["port"], i["port"])
            # "in.": the flow's own input, whatever an earlier block makes.
            own, name = name.startswith("in."), name.removeprefix("in.")
            if "." in name:
                wires.append({"from": name, "to": f"{node}.{i['port']}"})
            elif not own and kind in made and name == i["port"] and not name.endswith("_draw"):
                wires.append({"from": made[kind], "to": f"{node}.{i['port']}"})
            else:
                # A block of a shell's layers takes the world's own figure by its own word for it.
                if inputs.get(name, "layer.").startswith("layer."):
                    inputs[name] = kind
                assert inputs[name] == kind or kind.startswith("layer."), (name, inputs[name], kind)
                wires.append({"from": f"in.{name}", "to": f"{node}.{i['port']}"})
        for o in a["outputs"]:
            kind = a["equation"]["outputs"][o["letter"]]["kind"]
            made[kind] = f"{node}.{o['port']}"
    for kind in doc.pop("gives"):
        pubs.append({"kind": kind, "from": made[kind]} if isinstance(kind, str) else {"kind": kind[0], "from": made.get(kind[1], kind[1])})
    return {"format": "sse.flow/1", **doc, "inputs": [{"name": n, "kind": k} for n, k in inputs.items()],
            "nodes": [{"id": n, "atom": b} for n, b, _ in path_nodes], "wires": wires, "publishes": pubs, "tests": tests}


def q(v, u):
    return {"value": v, "unit": u}


# What the three sources publish, each under its own name (no two flows publish one kind), and the plume's flow reads by these.
SAYS = {"style": "eruption.style", "gas_temperature": "atmosphere.temperature", "held_pressure": "eruption.held_pressure", "gas_in_jet": "eruption.gas_in_jet", "gas_flow": "surface.vent_gas_flow",
        "dust_share": "eruption.dust_share", "grain_radius": "eruption.grain_radius", "grain_bends": "eruption.grain_bends", "grain_density": "eruption.grain_density", "grain_lag": "eruption.grain_lag",
        "cone": "eruption.cone", "whiteness": "eruption.whiteness"}


def says(way):
    return [(f"{way}.{name}", kind) for name, kind in SAYS.items()]


def starts_if(field):
    return [{"at": "vent.worked", "when": {"if": "range", "field": field, "above": 0}}]


IO = {"power": q(2.2e12, "w"), "mantle_temperature": q(1984.0, "k"), "ground_temperature": q(110.0, "k"), "half_power": q(2.0e13, "w"), "sulphurous": q(1.0, "one"),
      "style_draw": q(0.05, "one"), "frost_draw": q(0.5, "one"), "throat_draw": q(0.5, "one"), "frost_melts": q(197.7, "k"), "frost_critical": q(430.64, "k"), "frost_heat": q(444300.0, "j_kg"),
      "floor_flux": q(300.0, "w_m2")}
lava = make([
    ("melt", "sse.eruption.lava_temperature", {}),
    ("lava", "sse.eruption.lava_out", {}),
    ("chance", "sse.surface.vent_degassing_chance", {}),
    ("gas", "sse.eruption.gas_source", {}),
    ("frost", "sse.eruption.frost_grains", {}),
    ("floor", "sse.surface.lava_lake_radius", {"flux": "floor_flux"}),
    ("glow", "sse.eruption.glow", {}),
], {"id": "sse.base.eruption-lava", "version": "0.1.0", "hook": "surface.eruption-lava", "starts": starts_if("surface.vent_power"),
    "gives": says("lava_vent") + ["eruption.lava_temperature", "eruption.lava_flow", "surface.patera_radius", "eruption.glowing_area", "eruption.crust_temperature"]},
    [{"name": "Io's Pele: 2.2 TW of lava boils out about 11 tonnes of hot magma gas a second (Zhang et al. 2003)",
      "inputs": IO,
      "expect": {"lava_vent.style": {"value": 2.0, "unit": "one", "tol": 0.001}, "lava_vent.gas_flow": {"value": 1.1e4, "unit": "kg_s", "tol": 3.0e3}}},
     {"name": "Io's Prometheus: a smaller vent's lava runs over frost and boils it",
      "inputs": {**IO, "power": q(1.0e11, "w"), "style_draw": q(0.5, "one"), "frost_draw": q(0.01, "one")},
      "expect": {"lava_vent.style": {"value": 1.0, "unit": "one", "tol": 0.001}}}])

ENCELADUS = {"radius": q(2.521e5, "m"), "heat_flow": q(0.02, "w_m2"), "tidal_heat": q(0.0195, "w_m2"), "ground_temperature": q(75.0, "k"), "ice_melts": q(273.15, "k"), "water_layer": q(6.5e4, "m"),
             "cracks_reach": q(1.5e4, "m"), "triple_point": q(273.0, "k"), "boil_heat": q(2.5e6, "j_kg")}
ocean = make([
    ("shell", "sse.heat.ice_shell_thickness", {"surface_temperature": "ground_temperature", "base_temperature": "ice_melts"}),
    ("poles", "sse.surface.polar_heat", {}),
    ("thin", "sse.heat.ice_shell_thickness", {"heat_flow": "poles.polar_heat", "surface_temperature": "ground_temperature", "base_temperature": "ice_melts"}),
    ("open", "sse.eruption.cracked_sea", {"water_layer": "in.water_layer", "ice_mean": "shell.thickness", "cracks_reach": "in.cracks_reach", "ice_thinnest": "thin.thickness"}),
    ("boil", "sse.surface.vapour_rate", {"heat_flow": "in.heat_flow", "latent_heat": "boil_heat"}),
    ("jet", "sse.eruption.water_jet", {}),
    ("ice", "sse.eruption.sea_grains", {}),
], {"id": "sse.base.eruption-ocean", "version": "0.1.0", "hook": "surface.eruption-ocean", "starts": starts_if("body.internal_heat_flux"),
    "gives": says("sea_vent") + ["surface.plume_strength", "eruption.sea_below", "eruption.cracks_cross"]},
    [{"name": "Enceladus: about 200 kg of vapour a second through its south pole's cracks (Hansen et al. 2011)",
      "inputs": ENCELADUS,
      "expect": {"sea_vent.style": {"value": 3.0, "unit": "one", "tol": 0.001}, "sea_vent.gas_flow": {"value": 200.0, "unit": "kg_s", "tol": 120.0}}},
     {"name": "The same moon with no tides: its ice is too thick for cracks to cross, and nothing comes out",
      "inputs": {**ENCELADUS, "heat_flow": q(0.001, "w_m2"), "tidal_heat": q(0.0, "w_m2")},
      "expect": {"sea_vent.style": {"value": 0.0, "unit": "one", "tol": 0.001}}}])

SUN = {"sunlight": q(0.85, "w_m2"), "ice_depth": q(3.0, "m"), "ice_temperature": q(38.0, "k"), "boil_heat": q(2.5e5, "j_kg"), "molar_mass": q(0.028, "kg_mol"), "pressure": q(1.4, "pa"), "catch_draw": q(0.8, "one")}
sun = make([("warm", "sse.eruption.sunlit_ice", {}), ("dust", "sse.eruption.dark_grains", {})],
           {"id": "sse.base.eruption-sunlit", "version": "0.1.0", "hook": "surface.eruption-sunlit", "starts": starts_if("eruption.sunlight"), "gives": says("sunlit_vent") + ["eruption.warming"]},
           [{"name": "Triton: weak sunlight under clear nitrogen ice warms the ground by about 4 degrees, which drives out several hundred kilograms of gas a second (Soderblom et al. 1990)",
             "inputs": SUN,
             "expect": {"sunlit_vent.style": {"value": 4.0, "unit": "one", "tol": 0.001}, "sunlit_vent.gas_temperature": {"value": 42.0, "unit": "k", "tol": 1.0}, "sunlit_vent.gas_flow": {"value": 300.0, "unit": "kg_s", "tol": 150.0}}},
            {"name": "A tenth of the sunlight does not break the ice",
             "inputs": {**SUN, "sunlight": q(0.085, "w_m2")},
             "expect": {"sunlit_vent.style": {"value": 0.0, "unit": "one", "tol": 0.001}}}])

PELE = {"style": q(2.0, "one"), "gas_temperature": q(1440.0, "k"), "held_pressure": q(0.0, "pa"), "gas_in_jet": q(0.675, "one"), "gas_flow": q(1.1e4, "kg_s"), "dust_share": q(0.03, "one"), "grain_radius": q(6.5e-8, "m"),
        "grain_bends": q(1.5, "one"), "grain_density": q(1980.0, "kg_m3"), "grain_lag": q(0.0, "one"), "cone": q(math.radians(55), "one"), "molar_mass": q(0.064058, "kg_mol"), "air_temperature": q(110.0, "k"),
        "air_molecule": q(1.0637e-25, "kg"), "gravity": q(1.796, "m_s2"), "pressure": q(1.0e-4, "pa"), "radius": q(1.8216e6, "m")}
PROM = {**PELE, "style": q(1.0, "one"), "gas_temperature": q(300.0, "k"), "gas_in_jet": q(1.0, "one"), "dust_share": q(0.15, "one"), "grain_radius": q(1.0e-7, "m")}
flow = make([
    ("rush", "sse.surface.vent_gas_speed", {"temperature": "gas_temperature"}),
    ("jet", "sse.eruption.laden_jet", {"slow_grain_speed": "rush.grain_speed"}),
    ("air", "sse.air.scale_height", {"temperature": "air_temperature", "mean_mass": "air_molecule"}),
    ("stifle", "sse.surface.plume_stifling", {"scale_height": "air.h", "gas_speed": "jet.jet_speed"}),
    ("flight", "sse.surface.plume_flight", {"speed": "jet.dust_speed"}),
    ("held", "sse.eruption.jet_in_air", {"scale_height": "air.h"}),
    ("plume", "sse.eruption.plume", {"scale_height": "air.h"}),
    ("dust", "sse.eruption.dust_veil", {}),
], {"id": "sse.base.eruption", "version": "0.2.0", "hook": "surface.eruption", "starts": starts_if("eruption.style"),
    "gives": ["plume.gas_speed", "plume.grain_speed", ("eruption.dust_speed", "jet.dust_speed"), "surface.vent_gas_speed", "eruption.plume_height", "eruption.plume_ring", "eruption.flight_time", "eruption.adrift",
              "eruption.dust_aloft", "eruption.veil_red", "eruption.veil_green", "eruption.veil_blue", "eruption.onward"]},
    [{"name": "Io's Pele throws a plume 300 to 500 km high (Voyager 300 km, Hubble 420 km, Galileo 460 km), with a thousand tonnes of dust or a little less aloft (Jessup and Spencer 2012)",
      "inputs": PELE,
      "expect": {"eruption.plume_height": {"value": 4.0e5, "unit": "m", "tol": 1.0e5}, "eruption.dust_aloft": {"value": 7.0e5, "unit": "kg", "tol": 5.0e5}}},
     {"name": "Io's Prometheus: 50 to 150 km high (McEwen et al. 1998), with about a thousand tonnes of dust aloft (Geissler and McMillan 2008)",
      "inputs": PROM,
      "expect": {"eruption.plume_height": {"value": 1.0e5, "unit": "m", "tol": 5.0e4}, "eruption.dust_aloft": {"value": 1.0e6, "unit": "kg", "tol": 7.0e5}}},
     {"name": "Prometheus under Venus's air throws nothing: the air stops it at the mouth",
      "inputs": {**PROM, "air_temperature": q(737.0, "k"), "air_molecule": q(7.2e-26, "kg"), "gravity": q(8.87, "m_s2"), "pressure": q(9.2e6, "pa"), "radius": q(6.0518e6, "m")},
      "expect": {"eruption.plume_height": {"value": 0.0, "unit": "m", "tol": 1.0}}},
     {"name": "Enceladus: ice grains leave at 110 to 150 m/s (Sharma et al. 2023: 140 to 148) and rise about 70 km, with 25 to 166 tonnes of them aloft (Gao et al. 2015)",
      "inputs": {"style": q(3.0, "one"), "gas_temperature": q(273.0, "k"), "held_pressure": q(0.0, "pa"), "gas_in_jet": q(1.0, "one"), "gas_flow": q(200.0, "kg_s"), "dust_share": q(0.1, "one"), "grain_radius": q(3.0e-6, "m"),
                 "grain_bends": q(1.31, "one"), "grain_density": q(920.0, "kg_m3"), "grain_lag": q(1.0, "one"), "cone": q(math.radians(12.5), "one"), "molar_mass": q(0.01801528, "kg_mol"), "air_temperature": q(75.0, "k"),
                 "air_molecule": q(2.99e-26, "kg"), "gravity": q(0.113, "m_s2"), "pressure": q(0.0, "pa"), "radius": q(2.521e5, "m")},
      "expect": {"eruption.dust_speed": {"value": 130.0, "unit": "m_s", "tol": 20.0}, "eruption.plume_height": {"value": 7.5e4, "unit": "m", "tol": 3.0e4}, "eruption.dust_aloft": {"value": 5.0e4, "unit": "kg", "tol": 2.5e4}}},
     {"name": "Triton: the thin air stops a geyser about 8 km up (Soderblom et al. 1990), where the wind takes it",
      "inputs": {"style": q(4.0, "one"), "gas_temperature": q(42.25, "k"), "held_pressure": q(14.0, "pa"), "gas_in_jet": q(1.0, "one"), "gas_flow": q(300.0, "kg_s"), "dust_share": q(0.025, "one"), "grain_radius": q(1.0e-6, "m"),
                 "grain_bends": q(1.5, "one"), "grain_density": q(1000.0, "kg_m3"), "grain_lag": q(0.0, "one"), "cone": q(math.radians(5), "one"), "molar_mass": q(0.028, "kg_mol"), "air_temperature": q(38.0, "k"),
                 "air_molecule": q(4.652e-26, "kg"), "gravity": q(0.779, "m_s2"), "pressure": q(1.4, "pa"), "radius": q(1.3534e6, "m")},
      "expect": {"eruption.plume_height": {"value": 8.0e3, "unit": "m", "tol": 1.5e3}, "eruption.adrift": {"value": 1.0, "unit": "one", "tol": 0.001}}}])
spells = make([("spell", "sse.eruption.spell", {})],
              {"id": "sse.base.eruption-spell", "version": "0.1.0", "hook": "surface.eruption-spell",
               "starts": [{"at": "vent.worked", "when": {"if": "range", "field": "eruption.style", "above": 0}}],
               "gives": ["eruption.throwing", "eruption.since", "eruption.until"]},
              [{"name": "A giant with three-week spells, a quarter of the way round from the middle of one: it rests as long as it throws",
                "inputs": {"date": q(0.0, "s"), "spell": q(1.8e6, "s"), "round_draw": q(0.5, "one"), "style": q(2.0, "one")},
                "expect": {"eruption.throwing": {"value": 0.0, "unit": "one", "tol": 0.001}, "eruption.until": {"value": 9.0e5, "unit": "s", "tol": 10.0}}}])

EARTH = {"power": q(1.777e12, "w"), "mantle_temperature": q(1625.0, "k"), "ground_temperature": q(288.0, "k"), "wet": q(1.0, "one"), "pressure": q(1.014e5, "pa"), "rank_draw": q(0.187, "one"), "sulphur_draw": q(0.5, "one")}
great = make([
    ("melt", "sse.eruption.lava_temperature", {}),
    ("lava", "sse.eruption.lava_out", {}),
    ("bursts", "sse.eruption.bursts", {}),
    ("sizes", "sse.eruption.great_sizes", {}),
    ("one", "sse.eruption.great_burst", {"mass": "sizes.mass"}),
], {"id": "sse.base.eruption-great", "version": "0.1.0", "hook": "surface.eruption-great", "starts": starts_if("surface.vent_power"),
    "gives": ["eruption.great_often", ("eruption.great_mass", "sizes.mass"), "eruption.great_sulphur", ("eruption.great_rate", "one.rate"), "eruption.great_duration"]},
    [{"name": "Earth: a great eruption about every 20 years, one of Pinatubo's size in about 110 (Rougier et al. 2018), with about 20 million tonnes of sulphur dioxide in about nine hours",
      "inputs": EARTH,
      "expect": {"eruption.great_often": {"value": 1.58e-9, "unit": "hz", "tol": 2.0e-10}, "eruption.great_mass": {"value": 1.0e13, "unit": "kg", "tol": 1.5e12}, "eruption.great_sulphur": {"value": 1.9e10, "unit": "kg", "tol": 4.0e9},
                 "eruption.great_duration": {"value": 3.3e4, "unit": "s", "tol": 4.0e3}}},
     {"name": "The same world under Venus's air, and dry: its lava wells up and nothing bursts",
      "inputs": {**EARTH, "wet": q(0.0, "one"), "pressure": q(9.2e6, "pa")},
      "expect": {"eruption.great_often": {"value": 0.0, "unit": "hz", "tol": 1.0e-14}}}])

for path, doc, indent in ((OUT, d, 1), (FLOW, flow, 2), (LAVA, lava, 2), (OCEAN, ocean, 2), (SUNLIT, sun, 2), (SPELL, spells, 2), (GREAT, great, 2)):
    text = json.dumps(doc, indent=indent, ensure_ascii=False) + "\n"
    if "--check" in sys.argv:
        with open(path, encoding="utf-8") as f:
            if f.read() != text:
                sys.exit(f"{os.path.basename(path)} is stale: run python3 scripts/build-eruption-blocks.py")
    else:
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)
