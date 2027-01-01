"""Write packs/base-physics/formulas/fault.json: the blocks that say when a
world's icy crust cracks and drops into great cliffs, and what the cliffs are
like (track TX, "Build Miranda's giant cliffs"). An ocean under the ice swells
as it freezes and stretches the crust; what the ice cannot stretch, it breaks.
How tall a cliff grows comes from the strength the fault gives up against the
weight the bent crust has to hold, so low gravity makes tall cliffs.
crates/sse-surface/src/faults.rs runs the first three through a world's life;
the flow sse.base.fault-cliffs joins the rest.
Run: python3 scripts/build-fault-blocks.py (--check says whether it is stale)"""
import json
import math
import os
import sys

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "packs", "base-physics", "formulas", "fault.json")


def src(text, doi=None, url=None, where=""):
    s = {"text": text}
    s.update({"doi": doi} if doi else {"url": url})
    s["where"] = where
    return s


NIM04 = "Nimmo, F. 2004, Journal of Geophysical Research 109, E12001: stresses generated in cooling viscoelastic ice shells, application to Europa. doi:10.1029/2004JE002347"
MAN07 = "Manga, M. and Wang, C.-Y. 2007, Geophysical Research Letters 34, L07202: pressurized oceans and the eruption of liquid water on Europa and Enceladus. doi:10.1029/2007GL029297"
HAM16 = "Hammond, N. P., Barr, A. C. and Parmentier, E. M. 2016, Geophysical Research Letters 43, 6775: recent tectonic activity on Pluto driven by phase changes in the ice shell. doi:10.1002/2016GL069220"
TS14 = "Turcotte, D. L. and Schubert, G. 2014, Geodynamics, 3rd edition, Cambridge University Press. doi:10.1017/CBO9780511843877"
SC98 = "Scholz, C. H. and Contreras, J. C. 1998, Geology 26, 967: mechanics of continental rift architecture (a fault stops growing when bending the crust costs more than the fault's own weakness saves). doi:10.1130/0091-7613(1998)026<0967:MOCRA>2.3.CO;2"
SF12 = "Schulson, E. M. and Fortt, A. L. 2012, Journal of Geophysical Research 117, B12204: friction of ice on ice, 0.15 to 0.76 between 98 and 263 K. doi:10.1029/2012JB009219"
BEY17 = "Beyer, R. A. and others 2017, Icarus 287, 161: Charon tectonics (most of the stretch is in the few largest faults). doi:10.1016/j.icarus.2016.12.018"
PAP97 = "Pappalardo, R. T., Reynolds, S. J. and Greeley, R. 1997, Journal of Geophysical Research 102, 13369: extensional tilt blocks on Miranda. doi:10.1029/97JE00802"
BED15 = "Beddingfield, C. B., Burr, D. M. and Emery, J. P. 2015, Icarus 247, 35: fault geometries on Uranus' satellite Miranda. doi:10.1016/j.icarus.2014.09.048"
FAS14 = "Fassett, C. I. and Thomson, B. J. 2014, JGR Planets 119, 2255: lunar crater degradation read as topographic diffusion. doi:10.1002/2014JE004698"
WAG11 = "Wagner, W., Riethmann, T., Feistel, R. and Harvey, A. H. 2011, Journal of Physical and Chemical Reference Data 40, 043103: the melting pressure of the forms of ice. doi:10.1063/1.3657937"
KIR87 = "Kirby, S. H., Durham, W. B., Beeman, M. L., Heard, H. C. and Daley, M. A. 1987, Journal de Physique Colloques 48, C1-227: inelastic properties of ice Ih at low temperatures and high pressures. doi:10.1051/jphyscol:1987131"


def inp(p, l):
    return {"port": p, "letter": l}


def port(kind, unit, name):
    return {"kind": kind, "unit": unit, "name": name}


atoms = []


def atom(id_, ins, outs, refs, shown, name, formula, ports, source, curious, science, f, examples, models=None, constants=None, positive=()):
    """`ports`: letter -> (kind, unit, name) for inputs then outputs. `f`: the same sum in Python, for the worked examples."""
    letters = [l for _, l in ins]
    eqs = []
    for e in examples:
        row = dict(zip(letters, e))
        row.update(zip([l for _, l in outs], f(*e)))
        eqs.append(dict(row, tolerance=1e-6))
    a = {"id": "sse.fault." + id_, "version": "1.0.0", "cost": "trivial",
         "inputs": [inp(p, l) for p, l in ins], "outputs": [inp(p, l) for p, l in outs]}
    inputs = {l: port(*ports[l]) for l in letters}
    if constants:
        a["constants"] = {k: path for k, (path, *_) in constants.items()}
        for k, (_, kind, unit, what) in constants.items():
            inputs[k] = {"kind": kind, "unit": unit, "name": what}
    # A model number with a range is one a GM can change: a setting of the block.
    knobs = {k: m for k, m in (models or {}).items() if len(m) > 6}
    for k, (v, g, s, kind, unit, what, span) in knobs.items():
        a.setdefault("params", []).append({"param": kind.split(".")[1], "letter": k, "default": v, "range": span,
                                           "description": "%s (%s: %s)" % (what, g, s.split(":")[0])})
        inputs[k] = {"kind": kind, "unit": unit, "name": what}
    models = {k: m for k, m in (models or {}).items() if k not in knobs}
    if models:
        a["models"] = {k: {"value": v, "grade": g, "source": s} for k, (v, g, s, *_) in models.items()}
        for k, (_, _, _, kind, unit, what) in models.items():
            inputs[k] = {"kind": kind, "unit": unit, "name": what}
    if positive:
        a["positive"] = [{"port": p, "says": s} for p, s in positive]
    a.update({"references": refs, "shown": shown,
              "equation": {"name": name, "formula": formula, "inputs": inputs,
                           "outputs": {l: port(*ports[l]) for _, l in outs},
                           "source": source, "explain": {"curious": curious, "science": science}, "examples": eqs}})
    atoms.append(a)


KI = 612.0
KI_ROW = {"kI": ("sheet/h2o/conductivity_solid", "model.ice_conductivity_coefficient", "W m-1", "ice's conductivity times temperature (k = 612/T)")}
DENSITY_ICE = ("material.ice_density", "kg m-3", "how dense the icy crust is")
DENSITY_SEA = ("material.liquid_density", "kg m-3", "how dense the sea under it is")
GRAVITY = ("body.surface_gravity", "m s-2", "pull of the world's gravity")
RADIUS = ("body.radius", "m", "the world's radius")
SHELL = ("layer.thickness", "m", "thickness of the ice shell")
HEAT = ("layer.conductive_heat_flow", "W m-2", "heat flowing out through the shell")
COLD = ("climate.surface_temperature", "K", "how warm the ground is")
RIGID = ("material.rigidity", "Pa", "how hard the crust is to shear")
POISSON = ("material.poisson_ratio", "1", "how much the crust thins when it is stretched")
STIFF = ("fault.stiff_depth", "m", "depth of crust cold enough to snap")

# 1. How far a freezing ocean swells a world.
P0, DP1, DP2, GAIN = 208.566e6, 1.05e-7, 5.0e-8, 0.09


def swelling(L, d, g, R, a, b):
    p1 = a * g * d
    p2 = P0 + max(P0 - p1, 0) * DP1 / DP2
    z = min(max((p1 + b * g * (L - d) - p2) / (b * g), 0), L - d)
    rb = R - L
    rt = rb + z
    up = (1 - a / b) * (R ** 3 - (R - d) ** 3) / (3 * R * R)
    return (up - GAIN * (rt ** 3 - rb ** 3) / (3 * R * R), z)


atom("ocean_swelling",
     [("water_layer", "L"), ("shell", "d"), ("gravity", "g"), ("radius", "R"), ("ice_density", "a"), ("sea_density", "b")],
     [("swelling", "s"), ("deep_ice", "z")], [NIM04, MAN07, WAG11],
     "s = (1 − ρ_ice/ρ_sea) V_shell/4πR² − k V_deep/4πR²", "How far a freezing ocean swells its world",
     "p = a * g * d\nq = P0 + max(P0 - p, 0) * m / n\nz = clamp((p + b * g * (L - d) - q) / (b * g), 0, L - d)\nB = R - L\nT = B + z\ns = (1 - a / b) * (R * R * R - (R - d) * (R - d) * (R - d)) / (3 * R * R) - k * (T * T * T - B * B * B) / (3 * R * R)",
     {"L": ("layer.thickness", "m", "depth of all the water, frozen or not"), "d": SHELL, "g": GRAVITY, "R": RADIUS, "a": DENSITY_ICE, "b": DENSITY_SEA,
      "s": ("fault.swelling", "m", "how far the ground stands above where it would with every drop melted"),
      "z": ("layer.thickness", "m", "thickness of heavy ice on the ocean's floor")},
     src(MAN07.split(":")[0], "10.1029/2007GL029297", where="the ice takes more room than the water it came from"),
     "Water swells when it freezes, which is how a bottle bursts in the freezer. An ocean freezing under a moon's ice pushes the whole crust outward. Deep inside big moons the pressure is so great that the ice there is heavier than water, and freezing shrinks it instead.",
     "The volume gained by turning water to ice Ih from the top, as a rise of the surface, less the volume lost where ice III, V or VI grows on the floor. The floor's ice starts where the sea's melting point, falling down the ice Ih line from the shell's base, meets the rising line of the dense ices. Both lines are straight here. Salt and ammonia, which keep a last part liquid, are left out.",
     swelling, [(100000.0, 20000.0, 0.08, 236000.0, 920.0, 1000.0), (600000.0, 50000.0, 1.4, 2600000.0, 920.0, 1000.0), (600000.0, 150000.0, 1.4, 2600000.0, 920.0, 1000.0)],
     {"P0": (P0, "measured", WAG11, "model.triple_pressure", "Pa", "pressure where light and dense ice meet water"),
      "m": (DP1, "fitted", WAG11, "model.melting_slope", "K Pa-1", "how fast pressure lowers the melting point of light ice"),
      "n": (DP2, "fitted", WAG11, "model.melting_slope", "K Pa-1", "how fast pressure raises the melting point of dense ice"),
      "k": (GAIN, "assumed", WAG11, "model.dense_ice_gain", "1", "share by which dense ice is smaller than its water")},
     positive=[("gravity", "gravity"), ("radius", "radius"), ("sea_density", "the sea's density")])


# 2. The shell grows or melts toward the thickness its heat allows.
def step(d, L, q, Ts, Tm, a, l, t):
    W = KI * math.log(Tm / Ts)
    C = a * l
    n = d + t * (W / d - q) / C / (1 + t * W / (C * d * d))
    D = min(max(n, min(d, W / q)), L)
    return (D, max(q, W / D))


atom("shell_growth",
     [("shell", "d"), ("water_layer", "L"), ("heat_below", "q"), ("surface_temperature", "Ts"), ("melting_temperature", "Tm"), ("ice_density", "a"), ("latent_heat", "l"), ("time", "t")],
     [("shell_after", "D"), ("heat_out", "F")], [NIM04, TS14],
     "ρ L dd/dt = (612/d) ln(T_m/T_s) − q", "How fast an ocean freezes under its ice",
     "W = kI * ln(Tm / Ts)\nC = a * l\nn = d + t * (W / d - q) / C / (1 + t * W / (C * d * d))\nD = min(max(n, min(d, W / q)), L)\nF = max(q, W / D)",
     {"d": ("layer.thickness", "m", "thickness of the ice shell before"), "L": ("layer.thickness", "m", "depth of all the water, frozen or not"),
      "q": ("body.internal_heat_flux", "W m-2", "heat coming up from inside the world"), "Ts": COLD, "Tm": ("layer.base_temperature", "K", "temperature where the ice melts"),
      "a": DENSITY_ICE, "l": ("material.latent_heat", "J kg-1", "heat given up as the water freezes"), "t": ("time.step", "s", "how long this step lasts"),
      "D": ("layer.thickness", "m", "thickness of the ice shell after"), "F": HEAT},
     src(TS14.split(":")[0].split(",")[0] + " and Schubert, G. 2014, Geodynamics", "10.1017/CBO9780511843877", where="section 4.18, the Stefan problem"),
     "An ocean under ice freezes only as fast as its heat can leak out through the ice above. The thicker the ice grows, the slower it goes: the last of a deep ocean can take a hundred million years.",
     "The Stefan problem with conduction through ice of k = 612/T and heat supplied from below, one linearly implicit step, which settles on the steady thickness without overshooting. Once the whole layer is frozen only the heat from below flows out. Ice stirred by its own warmth (convection) would freeze it faster and is left out.",
     step, [(10000.0, 95000.0, 0.005, 60.0, 273.0, 920.0, 300000.0, 3.0e13), (95000.0, 95000.0, 0.07, 60.0, 273.0, 920.0, 300000.0, 3.0e14), (20000.0, 150000.0, 0.024, 100.0, 273.0, 920.0, 300000.0, 3.0e14)],
     constants=KI_ROW,
     positive=[("shell", "the shell's thickness"), ("heat_below", "the heat from below"), ("surface_temperature", "the ground's temperature"), ("melting_temperature", "the melting point")])

# 3. What the crust can stretch, it stretches; the rest breaks it.
T0, CRUSH = 1.0e6, 10.0


def strain(e, s0, s1, R, G, v):
    m = 2 * G * (1 + v) / (1 - v)
    hi = T0 / m
    lo = -CRUSH * T0 / m
    x = e + (s1 - s0) / R
    return (min(max(x, lo), hi), max(x - hi, 0), max(lo - x, 0))


atom("crust_strain",
     [("strain_held", "e"), ("swelling_before", "s"), ("swelling_after", "S"), ("radius", "R"), ("rigidity", "G"), ("poisson_ratio", "v")],
     [("strain_kept", "K"), ("pulled_apart", "x"), ("pushed_together", "y")], [NIM04, HAM16],
     "σ = E/(1 − ν) ε, ε = ΔR/R; what passes the strength breaks", "When a world's crust cracks",
     "m = 2 * G * (1 + v) / (1 - v)\nh = T / m\nl = 0 - c * T / m\nw = e + (S - s) / R\nK = clamp(w, l, h)\nx = max(w - h, 0)\ny = max(l - w, 0)",
     {"e": ("fault.strain", "1", "stretch the crust already holds (below zero: squeezed)"), "s": ("fault.swelling", "m", "how far the ground had swelled before"),
      "S": ("fault.swelling", "m", "how far it has swelled now"), "R": RADIUS, "G": RIGID, "v": POISSON,
      "K": ("fault.strain", "1", "stretch the crust still holds"), "x": ("fault.strain", "1", "stretch taken up by cracks that open"),
      "y": ("fault.strain", "1", "squeeze taken up by ground pushed over ground")},
     src(HAM16.split(":")[0], "10.1002/2016GL069220", where="strain from the change of radius, and ice that breaks at 1 MPa"),
     "Cold ice hardly stretches. Swell a moon by a part in ten thousand and its crust is already as tight as it can bear; anything more has to open cracks. Ice stands being squeezed far better than being pulled.",
     "A thin shell stretched equally both ways: stress E/(1 − ν) times the strain, with E = 2G(1 + ν). Strain past the tensile or the crushing strength is handed to faults and the crust keeps the rest, so the sign and order of a world's history count. The warm base of the shell flows and carries none of it; its slow relief of the cold part is left out.",
     strain, [(0.0, 0.0, 10.0, 236000.0, 3.5e9, 0.33), (7.0e-5, 100.0, 400.0, 236000.0, 3.5e9, 0.33), (7.0e-5, 400.0, 100.0, 236000.0, 3.5e9, 0.33)],
     {"T": (T0, "assumed", HAM16, "model.tensile_strength", "Pa", "pull at which a whole crust of ice breaks", [1.0e4, 1.0e8]),
      "c": (CRUSH, "assumed", KIR87, "model.crush_ratio", "1", "how many times better it bears a squeeze than a pull", [1.0, 50.0])},
     positive=[("radius", "radius"), ("rigidity", "rigidity")])

# 4. How deep the ice is cold enough to snap.
TB = 165.0


def stiff(F, Ts, d):
    return (min(max(KI / F * math.log(TB / Ts), 0), d),)


atom("stiff_depth", [("heat_out", "F"), ("surface_temperature", "Ts"), ("shell", "d")], [("stiff_depth", "H")], [KIR87, BED15],
     "H = (612/F) ln(165 K/T_s)", "How deep the ice is cold enough to snap", "H = clamp(kI / F * ln(Tb / Ts), 0, d)",
     {"F": HEAT, "Ts": COLD, "d": SHELL, "H": STIFF},
     src(KIR87.split(":")[0], "10.1051/jphyscol:1987131", where="colder ice breaks, warmer ice flows"),
     "Ice near its melting point flows like thick honey, as glaciers show. Far colder ice snaps like glass. A fault can only cut down as far as the ice is cold.",
     "The depth of the brittle to ductile change in conducting ice of k = 612/T. It moves with the rate of strain by about ten kelvin for each factor of a hundred; one temperature is taken for all.",
     stiff, [(0.07, 60.0, 13000.0), (0.02, 100.0, 21000.0), (0.005, 60.0, 30000.0)],
     {"Tb": (TB, "assumed", KIR87, "model.brittle_temperature", "K", "temperature above which ice flows rather than snaps", [90.0, 260.0])},
     constants=KI_ROW, positive=[("heat_out", "the heat flowing out"), ("surface_temperature", "the ground's temperature")])

# 5. How tall one fault can grow.
COH = 1.0e6


def tallest(H, g, b, G, v):
    D = G * H ** 3 / (6 * (1 - v))
    w = (4 * D / (b * g)) ** 0.25
    return (min(4 * COH * H / (b * g * w), H), w, COH)


atom("tallest_drop", [("stiff_depth", "H"), ("gravity", "g"), ("sea_density", "b"), ("rigidity", "G"), ("poisson_ratio", "v")],
     [("drop", "T"), ("bend_length", "w"), ("grip", "k")], [SC98, TS14, HAM16],
     "T = 4 c H/(ρ g α), α = (4D/ρg)^¼, D = E H³/12(1 − ν²)", "How tall a fault cliff can grow",
     "D = G * H * H * H / (6 * (1 - v))\nw = (4 * D / (b * g)) ^ (1 / 4)\nT = min(4 * c * H / (b * g * w), H)\nk = c",
     {"H": STIFF, "g": GRAVITY, "b": ("material.liquid_density", "kg m-3", "how dense what the crust floats on is"), "G": RIGID, "v": POISSON,
      "T": ("fault.drop", "m", "tallest drop one fault reaches before the next one breaks"), "w": ("fault.bend_length", "m", "how far from the fault the ground stays bent"),
      "k": ("material.cohesion", "Pa", "grip of unbroken ice, lost where the fault cuts")},
     src(SC98.split(":")[0], "10.1130/0091-7613(1998)026<0967:MOCRA>2.3.CO;2", where="a fault's growth ends where bending costs more than its weakness saves"),
     "A cliff grows while it is easier to slip on the old crack than to make a new one. But each metre of slip lifts one side and sinks the other, and gravity wants both back. Where gravity is a hundredth of ours, that pull is feeble, and a cliff can grow from a few hundred metres to many kilometres.",
     "The grip c the ice lost along the fault, over its depth H, against the end load that holds two halves of a broken, floating elastic plate T/2 up and T/2 down: ρ g α T/4 (Turcotte and Schubert section 3.16). So T goes as c H^¼ g^−¾. The plate is taken as unbroken where it bends; cracks there would let the cliff stand taller, up to the whole stiff depth, so this is the low end. Loss of friction with slip is left out, which counts on heavy worlds.",
     tallest, [(9000.0, 0.08, 1000.0, 3.5e9, 0.33), (15000.0, 0.08, 1000.0, 3.5e9, 0.33), (100000.0, 0.62, 1000.0, 3.5e9, 0.33), (9000.0, 1.3, 1000.0, 3.5e9, 0.33)],
     {"c": (COH, "assumed", HAM16, "model.cohesion", "Pa", "grip of a whole crust of cold ice before it breaks", [1.0e4, 1.0e8])},
     positive=[("stiff_depth", "the stiff depth"), ("gravity", "gravity"), ("sea_density", "the density below"), ("rigidity", "rigidity")])

# 6. How steep the face stands.
DIP, MU, REST = 1.19, 0.55, 0.67


def face(T, g, a, k):
    b = math.atan(DIP)
    f = math.atan(MU)
    h = 4 * k / (a * g) * math.sin(b) * math.cos(f) / (1 - math.cos(b - f)) if b > f else T
    s = min(T, h)
    return (s / DIP + (T - s) / REST, T / DIP, h)


atom("cliff_face", [("drop", "T"), ("gravity", "g"), ("ice_density", "a"), ("grip", "k")], [("face_width", "f"), ("opening", "o"), ("stands_to", "h")], [PAP97, BED15, TS14, SF12],
     "h = 4c/(ρg) · sin β cos φ/(1 − cos(β − φ)); f = h/tan β + (T − h)/tan 34°", "How steep a fault cliff stands",
     "B = atan2(b, 1)\nF = atan2(m, 1)\nh = if b > m then 4 * k / (a * g) * sin(B) * cos(F) / (1 - cos(B - F)) else T\ns = min(T, h)\nf = s / b + (T - s) / r\no = T / b",
     {"T": ("fault.drop", "m", "how far one side has dropped"), "g": GRAVITY, "a": DENSITY_ICE, "k": ("material.cohesion", "Pa", "grip of the ice the face is cut in"),
      "f": ("fault.face_width", "m", "how far out the foot of the face stands from its top"), "o": ("fault.opening", "m", "how far the ground has been pulled apart across the fault"),
      "h": ("fault.standing_height", "m", "tallest face of this slope that holds itself up")},
     src(PAP97.split(":")[0], "10.1029/97JE00802", where="Miranda's faults broke at about 50 degrees"),
     "A fresh fault face slopes at about fifty degrees, steeper than any sand heap. On a heavy world a tall one would slump into a pile of blocks. On a small moon the ice is strong enough, and weighs so little, that it just stands.",
     "Culmann's wedge: a slope of angle β holds until the weight of a wedge behind it beats the grip c and the friction φ on its base. Any part of the drop above that height lies at the angle loose ground rests at. The opening is the drop over tan β.",
     face, [(7000.0, 0.08, 920.0, 1.0e6), (7000.0, 1.3, 920.0, 1.0e6), (7000.0, 9.8, 2700.0, 1.0e6)],
     {"b": (DIP, "measured", PAP97, "model.fault_slope", "1", "slope a fresh fault breaks at, rise over run (1.19 is 50 degrees)", [0.3, 4.0]),
      "m": (MU, "measured", SF12, "model.friction", "1", "friction of cold ice on ice", [0.05, 1.0]),
      "r": (REST, "assumed", TS14, "model.rest_slope", "1", "slope loose blocks rest at, rise over run (0.67 is 34 degrees)", [0.2, 1.0])},
     positive=[("gravity", "gravity"), ("ice_density", "the ice's density")])

# 7. How many, and how long.
REACH, TAPER = 2.0, 3 * math.pi / 16


def many(o, w, R, x):
    L = min(REACH * w, math.pi / 2 * R)
    return (L, 2 * x * 4 * math.pi * R * R / (o * L * TAPER))


atom("how_many", [("opening", "o"), ("bend_length", "w"), ("radius", "R"), ("pulled_apart", "x")], [("length", "L"), ("count", "n")], [SC98, HAM16, BEY17],
     "n = 2 ε · 4πR²/(o L · 3π/16)", "How many fault cliffs a stretch makes",
     "L = min(k * w, pi / 2 * R)\nn = 2 * x * 4 * pi * R * R / (o * L * t)",
     {"o": ("fault.opening", "m", "how far the ground is pulled apart across one fault"), "w": ("fault.bend_length", "m", "how far from the fault the ground stays bent"), "R": RADIUS,
      "x": ("fault.strain", "1", "stretch taken up by cracks that open"), "L": ("fault.length", "m", "how long one cliff runs"), "n": ("fault.count", "1", "how many full-grown cliffs that stretch makes")},
     src(SC98.split(":")[0], "10.1130/0091-7613(1998)026<0967:MOCRA>2.3.CO;2", where="the stretch is shared out over faults of one size"),
     "The crust has to find a certain amount of extra ground. A tall cliff opens a lot at once, so a small moon gets it over with in a dozen huge cliffs where a bigger one needs hundreds of small ones.",
     "Area made by the stretch, 2ε of the sphere, over the area one fault opens: its opening times its length, tapering to nothing at both ends as (1 − u²)^1.5, whose mean is 3π/16. One fault grows to its full drop before the next breaks, because a shell floating on water feels no drag at its base and a break relieves it for a long way round; on Charon the few largest faults do hold most of the stretch. The length is a stand-in: two bend lengths, so the ground at the middle is free to drop.",
     many, [(5900.0, 80000.0, 236000.0, 0.015), (1900.0, 300000.0, 1190000.0, 0.01), (600.0, 35000.0, 1560000.0, 0.0006)],
     {"k": (REACH, "assumed", TS14, "model.length_ratio", "1", "length of a cliff in bend lengths", [0.5, 20.0]),
      "t": (TAPER, "derived", "The mean of (1 − u²)^1.5 from end to end, 3π/16, the taper the cliff is drawn with.", "model.taper_mean", "1", "mean drop along the cliff over its drop at the middle")},
     positive=[("opening", "the opening"), ("bend_length", "the bend length"), ("radius", "radius")])


# 8. How the face softens.
def worn(f, c):
    return (math.sqrt(f * f + 24 * c),)


atom("worn_face", [("face_width", "f"), ("creep_done", "c")], [("face_width_now", "F")], [FAS14],
     "f = √(f₀² + 24 K t)", "How a cliff's face softens with age", "F = sqrt(f * f + 24 * max(c, 0))",
     {"f": ("fault.face_width", "m", "width of the face when it was fresh"), "c": ("surface.creep_done", "m2", "how far loose ground has crept since"),
      "F": ("fault.face_width", "m", "width of the face now")},
     src(FAS14.split(":")[0], "10.1002/2014JE004698", where="slopes soften as heat spreads"),
     "Small impacts shake loose grains downhill, a little at a time. In a hundred million years that rounds off a few dozen metres, which Miranda's cliffs hardly notice.",
     "Topographic diffusion of a ramp: its squared width over 12 grows by 2Kt, exactly as the spread of heat in a bar. Bare cold ice sheds less than loose soil, so this is the most it can soften by creep.",
     worn, [(5900.0, 550.0), (100.0, 20000.0)])


# 9. Neighbours cut the bent ground short.
def room(w, S, R):
    a = 4 * math.pi * R * R / S
    return (a, min(w, a / 2))


atom("cliff_spacing", [("bend_length", "w"), ("length_of_all", "S"), ("radius", "R")], [("spacing", "a"), ("bend_drawn", "b")], [SC98, BEY17],
     "a = 4πR²/ΣL;  b = min(α, a/2)", "How far apart fault cliffs stand", "a = 4 * pi * R * R / S\nb = min(w, a / 2)",
     {"w": ("fault.bend_length", "m", "how far from a lone fault the ground stays bent"), "S": ("fault.length", "m", "length of every cliff the crust has made, end to end"), "R": RADIUS,
      "a": ("fault.spacing", "m", "how far one cliff is from the next"), "b": ("fault.bend_length", "m", "how far the ground stays bent among its neighbours")},
     src(BEY17.split(":")[0], "10.1016/j.icarus.2016.12.018", where="the stretch of a whole world shared among its faults"),
     "One cliff alone tilts the land for a hundred kilometres. Put another cliff nearby and the land between them is a broken block, which tips as one piece and bends no further than halfway.",
     "The world's area over the length of all its cliffs, and the bend cut off half way to the next one. How breaking the plate up lowers the cost of more slip is left out.",
     room, [(300000.0, 6.0e6, 236000.0), (40000.0, 6.0e6, 236000.0)],
     positive=[("length_of_all", "the length of all the cliffs"), ("radius", "radius")])

text = json.dumps({"format": "sse.formulas/1", "family": "fault",
                   "about": "When a world's icy crust cracks and drops into great cliffs, and how tall, steep, long and many they are (track TX). crates/sse-surface/src/faults.rs runs them through a world's life.",
                   "atoms": atoms}, indent=1, ensure_ascii=False) + "\n"
if "--check" in sys.argv:
    with open(OUT, encoding="utf-8") as f:
        if f.read() != text:
            sys.exit("fault.json is stale: run python3 scripts/build-fault-blocks.py")
else:
    with open(OUT, "w", encoding="utf-8") as f:
        f.write(text)
