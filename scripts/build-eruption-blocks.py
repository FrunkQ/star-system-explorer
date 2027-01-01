"""Write packs/base-physics/formulas/eruption.json: the blocks that make a
volcano erupt on any world whose inside is hot enough (track L5, VE1): how much
lava and gas its heat carries out, where the gas comes from and how hot it is,
how fast a jet heavy with lava drops leaves, what stands above the ground, how
its dust catches the light, how much bare lava glows, and when it throws and
when it rests. Two flows join them with the older vent blocks:
`sse.base.eruption` (what a vent does) and `sse.base.eruption-spell` (when).
Run: python3 scripts/build-eruption-blocks.py (--check says whether it is stale)"""
import json
import math
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PHYS = os.path.join(ROOT, "packs", "base-physics")
OUT = os.path.join(PHYS, "formulas", "eruption.json")
FLOW = os.path.join(PHYS, "flows", "eruption.json")
SPELL = os.path.join(PHYS, "flows", "eruption-spell.json")

ME83 = ("McEwen, A. S. and Soderblom, L. A. 1983, Icarus 55, 191: two classes of volcanic plumes on Io", "10.1016/0019-1035(83)90075-1")
GM08 = ("Geissler, P. E. and McMillan, M. T. 2008, Icarus 197, 505: Galileo observations of volcanic plumes on Io", "10.1016/j.icarus.2008.05.005")
JS12 = ("Jessup, K. L. and Spencer, J. R. 2012, Icarus 218, 378: characterizing Io's Pele, Tvashtar and Pillan plumes, lessons learned from Hubble", "10.1016/j.icarus.2011.11.013")
DA01 = ("Davies, A. G. et al. 2001, J. Geophys. Res. 106, 33079: thermal signature, eruption style, and eruption evolution at Pele and Pillan on Io", "10.1029/2000je001357")
DP23 = ("de Pater, I. et al. 2023, J. Geophys. Res. Planets 128, e2023JE007872: an energetic eruption at Io's Kanehekili Fluctus and a brightening event at Loki Patera observed by JWST", "10.1029/2023je007872")
ZH03 = ("Zhang, J. et al. 2003, Icarus 163, 182: simulation of gas dynamics and radiation in volcanic plumes on Io", "10.1016/s0019-1035(03)00050-2")
GE04 = ("Geissler, P. et al. 2004, Icarus 169, 29: surface changes on Io during the Galileo mission", "10.1016/j.icarus.2003.09.024")
SP97 = ("Spencer, J. R. et al. 1997, Geophys. Res. Lett. 24, 2471: the Pele plume (Io), observations with the Hubble Space Telescope", "10.1029/97gl02592")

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
    {"Z": {"value": 273.15, "grade": "derived", "source": "definition of the Celsius scale"}, "w": {"value": 40.0, "grade": "assumed", "source": "magnesia in mantle rock, 38 to 45 parts in a hundred"}}))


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


def gas_source(q, p, u, w, x, P, T, t, G, Tt, Tc, Lv, f=0.04, F=130.0, h=0.05, l=0.45, n=0.72, d=0.07, b=0.15):
    s = 0 if q < 0.5 else 2 if u < p else 1 if (t < F and w < f) else 0
    return {"s": float(s), "V": T if s == 2 else Tt + x * (Tc - Tt), "y": l + x * (n - l) if s == 2 else 1.0,
            "M": h * P / Lv if s == 1 else G, "k": d if s == 2 else b if s == 1 else 0.0,
            "r": 6.5e-8 if s == 2 else 1.0e-7}


SO2 = dict(Tt=197.7, Tc=430.64, Lv=444300.0)
atoms.append(atom(
    "sse.eruption.gas_source",
    [("sulphurous", "q"), ("chance", "p"), ("style_draw", "u"), ("frost_draw", "w"), ("throat_draw", "x"), ("power", "P"), ("lava_temperature", "T"), ("ground_temperature", "t"), ("magma_gas", "G"), ("frost_melts", "A"), ("frost_critical", "C"), ("frost_heat", "J")],
    [("style", "s"), ("gas_temperature", "V"), ("gas_in_jet", "y"), ("gas_flow", "M"), ("dust_share", "k"), ("grain_radius", "r")],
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
    "s = if 2 * q < 1 then 0 else (if u < p then 2 else (if t < F and w < f then 1 else 0))\nV = if s > 1 then T else A + x * (C - A)\ny = if s > 1 then l + x * (n - l) else 1\nM = if s > 0 and s < 2 then h * P / J else G\nk = if s > 1 then d else (if s > 0 then b else 0)\nr = if s > 1 then i else j",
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
     "i": port("model.magma_grain", "m", "radius of a grain frozen out of magma gas"),
     "j": port("model.frost_grain", "m", "radius of a grain lifted by boiling frost"),
     "f": port("eruption.frost_share", "1", "gentler vents that find frost"),
     "F": port("eruption.frost_limit", "K", "warmest ground that keeps the frost"),
     "h": port("eruption.boiling_share", "1", "share of the heat that boils frost"),
     "l": port("eruption.gas_in_jet", "1", "gas in the most laden jet"),
     "n": port("eruption.gas_in_jet", "1", "gas in the least laden jet"),
     "d": port("eruption.dust_share", "1", "dust in magma gas"),
     "b": port("eruption.dust_share", "1", "dust in boiled frost")},
    {"s": port("eruption.style", "1", "2: hot gas from the magma, as at Pele. 1: frost boiled by lava, as at Prometheus. 0: no jet"),
     "V": port("atmosphere.temperature", "K", "how hot the gas is before it rushes out"),
     "y": port("eruption.gas_in_jet", "1", "gas in the jet, by mass; the rest is lava drops"),
     "M": port("surface.vent_gas_flow", "kg s-1", "gas the vent throws each second"),
     "k": port("eruption.dust_share", "1", "fine dust for each kilogram of gas"),
     "r": port("eruption.grain_radius", "m", "radius of that dust's grains")},
    src(ME83, "the two classes of plume"),
    "Io has two kinds of volcanic fountain. The giants blast sulphur gas straight out of white-hot magma. The small ones are more like a geyser: lava creeps over frozen sulphur dioxide and boils it.",
    "A strong vent is likelier to degas at its mouth, so its gas is as hot as the lava and carries drops of it. A weaker one on cold ground may run over frost, which boils somewhere between its triple point and its critical point, the only range where it is a liquid. Dust shares and grain sizes are from Hubble and Galileo.",
    [dict(q=q, p=p, u=u, w=w, x=x, P=P, T=1600.0, t=t, G=G, A=SO2["Tt"], C=SO2["Tc"], J=SO2["Lv"], **gas_source(q, p, u, w, x, P, 1600.0, t, G, **SO2))
     for q, p, u, w, x, P, t, G in ((1.0, 0.1, 0.05, 0.5, 0.5, 2.2e12, 110.0, 1.0e4), (1.0, 0.1, 0.5, 0.01, 0.5, 1.0e11, 110.0, 500.0), (1.0, 0.1, 0.5, 0.01, 0.5, 1.0e11, 200.0, 500.0), (0.0, 0.1, 0.05, 0.01, 0.5, 2.2e12, 110.0, 1.0e4))],
    models={"i": {"value": 6.5e-8, "grade": "measured", "source": "Jessup and Spencer 2012: 0.05 to 0.08 microns for Pele in 1999 and Tvashtar in 2007"},
            "j": {"value": 1.0e-7, "grade": "measured", "source": "Geissler and McMillan 2008: about 100 nm"}}))

atoms.append(atom(
    "sse.eruption.laden_jet",
    [("gas_speed", "v"), ("gas_in_jet", "y")],
    [("jet_speed", "j")],
    [],
    [cite(SP97, "Pele's plume stood 420 km high in 1996."), cite(ZH03, "a laden, cooler vent matches Pele's height and ring.")],
    "v_jet = v √y",
    "How a load of lava drops slows a volcano's jet",
    "j = v * sqrt(y)",
    {"v": port("plume.gas_speed", "m s-1", "how fast the gas would leave by itself"),
     "y": port("eruption.gas_in_jet", "1", "gas in the jet, by mass")},
    {"j": port("surface.vent_gas_speed", "m s-1", "how fast the jet leaves the vent")},
    src(ZH03, "the speed at the vent that matches Pele"),
    "A fountain of pure gas from Pele would fly 700 kilometres up. It carries drops of lava with it, and they hold it back to 300 or 400.",
    "The gas's energy of motion is shared with the drops it drags along, which are too coarse to give it their heat in the moment they spend in the throat.",
    [dict(v=v, y=y, j=v * math.sqrt(y)) for v, y in ((1290.0, 0.675), (580.0, 1.0))]))


def plume(s, S, h, r, g):
    up = s > 0 and S < 1
    H = h if up else 0.0
    return {"H": H, "K": r if up else 0.0, "t": 2 * math.sqrt(2 * H / g)}


atoms.append(atom(
    "sse.eruption.plume",
    [("style", "s"), ("stifling", "S"), ("height", "h"), ("ring_radius", "r"), ("gravity", "g")],
    [("plume_height", "H"), ("plume_ring", "K"), ("flight_time", "t")],
    [],
    [cite(ME83, "plumes fly freely where there is almost no air.")],
    "H = h where the vent throws a jet the air cannot stop, t = 2 √(2H/g)",
    "What stands over a volcano: how high, how wide and for how long each grain flies",
    "H = if s > 0 and S < 1 then h else 0 * h\nK = if s > 0 and S < 1 then r else 0 * r\nt = 2 * sqrt(2 * H / g)",
    {"s": port("eruption.style", "1", "how the vent throws gas: 0 for not at all"),
     "S": port("surface.plume_stifling", "1", "the air's push over the jet's: 1 or more stops it"),
     "h": port("surface.plume_height", "m", "how high the jet would rise freely"),
     "r": port("surface.plume_ring_radius", "m", "how far out it would land"),
     "g": port("body.surface_gravity", "m s-2", "surface gravity")},
    {"H": port("eruption.plume_height", "m", "how high the plume stands (0: none)"),
     "K": port("eruption.plume_ring", "m", "how far out it lands (0: none)"),
     "t": port("eruption.flight_time", "s", "how long a grain is in the air")},
    src(ME83, "ballistic plumes"),
    "On Io a grain thrown from a volcano takes over ten minutes to come down.",
    "No jet, or air that pushes back harder than the jet, means no plume. The flight is straight up and down under the gravity at the ground, a little short for the tallest plumes.",
    [dict(s=s, S=S, h=h, r=r, g=1.796, **plume(s, S, h, r, 1.796)) for s, S, h, r in ((2.0, 0.01, 3.6e5, 7.2e5), (1.0, 3.0, 9.0e4, 1.8e5), (0.0, 0.0, 9.0e4, 1.8e5))]))

LAMBDA = (("R", "a", 6.1e-7), ("N", "b", 5.5e-7), ("B", "c", 4.65e-7))


def dust(M, k, t, K, r, e=1.5, d=1980.0, q=3.5):
    D = k * M * t
    z = ((e * e - 1) / (e * e + 2)) ** 2 * 8 / 3
    o = {"D": D}
    for out, _, lam in LAMBDA:
        x = z * (2 * math.pi * r / lam) ** 4
        o[out] = 0.0 if K <= 0 else 3 * D / (4 * d * r * math.pi * K * K) * (x / (1 + x / q))
    return o


atoms.append(atom(
    "sse.eruption.dust_veil",
    [("gas_flow", "M"), ("dust_share", "k"), ("flight_time", "t"), ("plume_ring", "K"), ("grain_radius", "r")],
    [("dust_aloft", "D"), ("veil_red", "R"), ("veil_green", "N"), ("veil_blue", "B")],
    [],
    [cite(GM08, "about a thousand tonnes of dust in each Prometheus-type plume."), cite(JS12, "one thousand to ten thousand tonnes of dust in Pele-type plumes, bluest in the shortest light."), "van de Hulst, H. C. 1957, Light Scattering by Small Particles, Wiley: a small clear grain scatters as the fourth power of its size over the wavelength. https://archive.org/details/lightscatteringb0000hulst"],
    "D = k Ṁ t, τ = 3 Q D / (4 ρ r · πK²), Q = Qᵣ/(1 + Qᵣ/3.5), Qᵣ = (8/3)(2πr/λ)⁴ ((n²−1)/(n²+2))²",
    "How much light a volcano's dust catches",
    "D = k * M * t\nz = (e * e - 1) / (e * e + 2)\ny = 8 * z * z / 3\nw = 2 * pi * r\nS = if K > 0 * K then 3 * D / (4 * d * r * pi * K * K) else 0 * D / (d * r * r * r)\nf = y * (w / a) ^ 4\ng = y * (w / b) ^ 4\nh = y * (w / c) ^ 4\nR = S * f / (1 + f / q)\nN = S * g / (1 + g / q)\nB = S * h / (1 + h / q)",
    {"M": port("surface.vent_gas_flow", "kg s-1", "gas the vent throws each second"),
     "k": port("eruption.dust_share", "1", "fine dust for each kilogram of gas"),
     "t": port("eruption.flight_time", "s", "how long a grain is in the air"),
     "K": port("eruption.plume_ring", "m", "how far out it lands"),
     "r": port("eruption.grain_radius", "m", "radius of the grains"),
     "e": port("model.grain_index", "1", "how strongly the grains bend light"),
     "d": port("material.density", "kg m-3", "density of a grain"),
     "q": port("model.grain_most", "1", "the most light a grain of any size turns aside, over its own shadow"),
     "a": port("model.red_wavelength", "m", "red light"),
     "b": port("model.green_wavelength", "m", "green light"),
     "c": port("model.blue_wavelength", "m", "blue light")},
    {"D": port("eruption.dust_aloft", "kg", "dust in the air at once"),
     "R": port("eruption.veil_red", "1", "share of red light the dust turns aside, looked down on, on average over the plume"),
     "N": port("eruption.veil_green", "1", "the same for green light"),
     "B": port("eruption.veil_blue", "1", "the same for blue light")},
    src(GM08, "dust masses from how much light the plumes scatter"),
    "A volcano on Io keeps a thousand tonnes of dust in the air, spread so thin that you look straight through it. It shows best against black space, and bluish, like cigarette smoke.",
    "The dust in flight is its supply times the time each grain flies. Clear grains far smaller than the light's wavelength scatter as 1/λ⁴; the limit for larger ones is joined on smoothly. Within a few tens of parts in a hundred of the exact (Mie) answer at these sizes.",
    [dict(M=M, k=k, t=t, K=K, r=r, **dust(M, k, t, K, r)) for M, k, t, K, r in ((1.0e4, 0.03, 1260.0, 7.2e5, 6.5e-8), (1.1e4, 0.15, 630.0, 1.8e5, 1.0e-7), (1.1e4, 0.15, 0.0, 0.0, 1.0e-7))],
    models={"e": {"value": 1.5, "grade": "measured", "source": "sulphur dioxide ice in visible light, the sheet's so2-frost (Schmitt et al. 1994)"},
            "d": {"value": 1980.0, "grade": "measured", "source": "sulphur dioxide ice at 77 K, the sheet's so2 (SSHADE)"},
            "q": {"value": 3.5, "grade": "assumed", "source": "the first and highest peak of the exact (Mie) curve is near 4 and large grains settle at 2"},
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


def spell(o, L, u, s, a=1.0, b=0.25):
    n = a if s > 1 else b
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
     par("frost_rest", "b", 0.25, [0.0, 100.0], "How long a vent that boils frost rests between spells, over how long it throws.")],
    [cite(GE04, "plumes of both kinds come and go or go on for years; their rings fade in months to years."), cite(ME83, "the giants throw for days to weeks, the small ones for years.")],
    "on where |ψ| < π/(1 + r), ψ = 2π (t/C + u) wrapped, C = L (1 + r)",
    "Whether a volcano is throwing gas today or resting",
    "n = if s > 1 then a else b\nC = L * (1 + n)\nw = 2 * pi * (o / C + u)\ny = atan2(sin(w), cos(w))\nh = pi / (1 + n)\nN = if s > 0 and abs(y) < h then 1 else 0\nG = C * (if N > 0 then y + h else (if y > 0 then y - h else y + 2 * pi - h)) / (2 * pi)\nE = C * (if N > 0 then h - y else (if y > 0 then 2 * pi - h - y else 0 - h - y)) / (2 * pi)",
    {"o": port("eruption.date", "s", "the date"),
     "L": port("eruption.spell_length", "s", "how long the vent throws at a time"),
     "u": port("surface.vent_draw", "1", "the vent's own draw, 0 to 1, for where it is in its round"),
     "s": port("eruption.style", "1", "how the vent throws gas: 0 for not at all"),
     "a": port("eruption.rest_share", "1", "rest over spell, magma gas"),
     "b": port("eruption.rest_share", "1", "rest over spell, boiled frost")},
    {"N": port("eruption.throwing", "1", "1 while it throws, 0 while it rests"),
     "G": port("eruption.since", "s", "how long it has been so"),
     "E": port("eruption.until", "s", "how long it will go on so")},
    src(GE04, "episodic and lasting plumes over five years"),
    "Visit Io a month later and the skyline has changed. One giant has gone quiet and another has woken.",
    "Each vent throws and rests in a steady round of its own. Real ones are irregular; what is right is how long a spell lasts and how many vents throw at once. The lava goes on giving off its heat between spells.",
    [dict(o=o, L=L, u=u, s=s, **spell(o, L, u, s)) for o, L, u, s in ((8.0e8, 1.5e6, 0.3, 2.0), (8.0e8, 3.0e8, 0.3, 1.0), (1.0e6, 1.5e6, 0.45, 2.0), (1.0e6, 1.5e6, 0.3, 2.0), (0.0, 1.0e6, 0.0, 0.0))]))

d = {"format": "sse.formulas/1", "family": "eruption",
     "about": "Physics blocks whose maths is a formula: a volcanic vent at work on any world whose inside is hot enough (track L5, VE1). Its heat comes from the world's own core history; the flows sse.base.eruption and sse.base.eruption-spell join these to the older vent blocks in the surface family.",
     "atoms": atoms}


def make(path_nodes, doc, tests):
    """A flow from its nodes: what an earlier block makes feeds a later one of the same kind; the rest is an input."""
    surface = {a["id"]: a for f in ("surface", "air") for a in json.load(open(os.path.join(PHYS, "formulas", f + ".json"), encoding="utf-8"))["atoms"]}
    by = {**surface, **{a["id"]: a for a in atoms}}
    made, inputs, wires, pubs = {}, {}, [], []
    for node, block, names in path_nodes:
        a = by[block]
        for i in a["inputs"]:
            kind = a["equation"]["inputs"][i["letter"]]["kind"]
            name = names.get(i["port"], i["port"])
            if "." in name:
                wires.append({"from": name, "to": f"{node}.{i['port']}"})
            elif kind in made and name == i["port"] and not name.endswith("_draw"):
                wires.append({"from": made[kind], "to": f"{node}.{i['port']}"})
            else:
                inputs.setdefault(name, kind)
                assert inputs[name] == kind, (name, inputs[name], kind)
                wires.append({"from": f"in.{name}", "to": f"{node}.{i['port']}"})
        for o in a["outputs"]:
            kind = a["equation"]["outputs"][o["letter"]]["kind"]
            made[kind] = f"{node}.{o['port']}"
    for kind in doc.pop("gives"):
        pubs.append({"kind": kind, "from": made[kind]})
    return {"format": "sse.flow/1", **doc, "inputs": [{"name": n, "kind": k} for n, k in inputs.items()],
            "nodes": [{"id": n, "atom": b} for n, b, _ in path_nodes], "wires": wires, "publishes": pubs, "tests": tests}


def q(v, u):
    return {"value": v, "unit": u}


IO = {"power": q(2.2e12, "w"), "mantle_temperature": q(1984.0, "k"), "ground_temperature": q(110.0, "k"), "half_power": q(2.0e13, "w"), "sulphurous": q(1.0, "one"),
      "style_draw": q(0.05, "one"), "frost_draw": q(0.5, "one"), "throat_draw": q(0.5, "one"), "frost_melts": q(197.7, "k"), "frost_critical": q(430.64, "k"), "frost_heat": q(444300.0, "j_kg"),
      "molar_mass": q(0.064058, "kg_mol"), "air_temperature": q(110.0, "k"), "air_molecule": q(1.0637e-25, "kg"), "gravity": q(1.796, "m_s2"), "pressure": q(1.0e-4, "pa"),
      "radius": q(1.8216e6, "m"), "floor_flux": q(300.0, "w_m2")}
flow = make([
    ("melt", "sse.eruption.lava_temperature", {}),
    ("lava", "sse.eruption.lava_out", {}),
    ("chance", "sse.surface.vent_degassing_chance", {}),
    ("gas", "sse.eruption.gas_source", {}),
    ("rush", "sse.surface.vent_gas_speed", {}),
    ("jet", "sse.eruption.laden_jet", {"gas_in_jet": "gas.gas_in_jet"}),
    ("air", "sse.air.scale_height", {"temperature": "air_temperature", "mean_mass": "air_molecule"}),
    ("stifle", "sse.surface.plume_stifling", {}),
    ("flight", "sse.surface.plume_flight", {}),
    ("plume", "sse.eruption.plume", {}),
    ("dust", "sse.eruption.dust_veil", {}),
    ("floor", "sse.surface.lava_lake_radius", {"flux": "floor_flux"}),
    ("glow", "sse.eruption.glow", {}),
], {"id": "sse.base.eruption", "version": "0.1.0", "hook": "surface.eruption",
    "starts": [{"at": "vent.worked", "when": {"if": "range", "field": "surface.vent_power", "above": 0}}],
    "gives": ["eruption.style", "eruption.lava_temperature", "eruption.lava_flow", "surface.vent_gas_flow", "surface.vent_gas_speed", "eruption.plume_height", "eruption.plume_ring", "eruption.flight_time",
              "eruption.dust_aloft", "eruption.veil_red", "eruption.veil_green", "eruption.veil_blue", "surface.patera_radius", "eruption.glowing_area", "eruption.crust_temperature"]},
    [{"name": "Io's Pele: 2.2 TW of lava throws a plume 300 to 500 km high (Voyager 300 km, Hubble 420 km, Galileo 460 km), with about 11 tonnes of gas a second (Zhang et al. 2003) and a thousand tonnes of dust or a little less aloft (Jessup and Spencer 2012)",
      "inputs": IO,
      "expect": {"eruption.style": {"value": 2.0, "unit": "one", "tol": 0.001}, "eruption.plume_height": {"value": 4.0e5, "unit": "m", "tol": 1.0e5}, "surface.vent_gas_flow": {"value": 1.1e4, "unit": "kg_s", "tol": 3.0e3}, "eruption.dust_aloft": {"value": 7.0e5, "unit": "kg", "tol": 4.0e5}}},
     {"name": "Io's Prometheus: lava over frost throws a plume 50 to 150 km high (McEwen et al. 1998), with about a thousand tonnes of dust aloft (Geissler and McMillan 2008)",
      "inputs": {**IO, "power": q(1.0e11, "w"), "style_draw": q(0.5, "one"), "frost_draw": q(0.01, "one")},
      "expect": {"eruption.style": {"value": 1.0, "unit": "one", "tol": 0.001}, "eruption.plume_height": {"value": 1.0e5, "unit": "m", "tol": 5.0e4}, "eruption.dust_aloft": {"value": 1.0e6, "unit": "kg", "tol": 7.0e5}}},
     {"name": "The same vent under Venus's air throws nothing: the air stops it at the mouth",
      "inputs": {**IO, "ground_temperature": q(737.0, "k"), "air_temperature": q(737.0, "k"), "air_molecule": q(7.2e-26, "kg"), "gravity": q(8.87, "m_s2"), "pressure": q(9.2e6, "pa"), "radius": q(6.0518e6, "m")},
      "expect": {"eruption.plume_height": {"value": 0.0, "unit": "m", "tol": 1.0}}}])
spells = make([("spell", "sse.eruption.spell", {})],
              {"id": "sse.base.eruption-spell", "version": "0.1.0", "hook": "surface.eruption-spell",
               "starts": [{"at": "vent.worked", "when": {"if": "range", "field": "eruption.style", "above": 0}}],
               "gives": ["eruption.throwing", "eruption.since", "eruption.until"]},
              [{"name": "A giant with three-week spells, a quarter of the way round from the middle of one: it rests as long as it throws",
                "inputs": {"date": q(0.0, "s"), "spell": q(1.8e6, "s"), "round_draw": q(0.5, "one"), "style": q(2.0, "one")},
                "expect": {"eruption.throwing": {"value": 0.0, "unit": "one", "tol": 0.001}, "eruption.until": {"value": 9.0e5, "unit": "s", "tol": 10.0}}}])

for path, doc, indent in ((OUT, d, 1), (FLOW, flow, 2), (SPELL, spells, 2)):
    text = json.dumps(doc, indent=indent, ensure_ascii=False) + "\n"
    if "--check" in sys.argv:
        with open(path, encoding="utf-8") as f:
            if f.read() != text:
                sys.exit(f"{os.path.basename(path)} is stale: run python3 scripts/build-eruption-blocks.py")
    else:
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)
