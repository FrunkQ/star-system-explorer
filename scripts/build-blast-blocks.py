#!/usr/bin/env python3
"""Write packs/base-physics/formulas/blast.json: the blocks that work out what a
ship's jet and feet do to open ground (package LB1). crates/sse-nav/src/blast.rs
runs them moment by moment as a ship comes down or leaves: how wide the jet lands
and how hard, the gas running out along the ground, the soil it wears away with
and without air, the pit it digs where it presses harder than the ground can
bear, the widest loose stone it rolls away, and how far the feet sink.
Run: python3 scripts/build-blast-blocks.py (--check says whether it is stale)"""
import json
import math
import os
import re
import sys

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "packs", "base-physics", "formulas", "blast.json")

ROB63 = "Roberts, L. 1963, The Action of a Hypersonic Jet on a Dust Layer, IAS Paper 63-50: a rocket's gas pressing on the ground in a vacuum and running outward along it."
MET24A = "Metzger, P. T. 2024, Erosion rate of lunar soil under a landing rocket, part 1: identifying the rate-limiting physics. doi:10.48550/arXiv.2403.18583"
MET24B = "Metzger, P. T. 2024, Erosion rate of lunar soil under a landing rocket, part 2: benchmarking and predictions. doi:10.48550/arXiv.2403.18584"
MET09 = "Metzger, P. T., Latta, R. C., Schuler, J. M. and Immer, C. D. 2009, Craters Formed in Granular Beds by Impinging Jets of Gas, AIP Conference Proceedings 1145, 767. doi:10.1063/1.3180041"
BAL26 = "Ballouz, R.-L. et al. 2026, Crater Scaling Relationships for Gas Impingement on Planetary Regolith. doi:10.48550/arXiv.2611.16040"
CAP22 = "Capecelatro, J. 2022, Modeling high-speed gas-particle flows relevant to spacecraft landings, International Journal of Multiphase Flow 150, 104008. doi:10.1016/j.ijmultiphaseflow.2022.104008"
LOU17 = "Loureiro, J. B. R. and Silva Freire, A. P. 2016, Velocity and temperature profiles, wall shear stress and heat transfer coefficient of turbulent impinging jets, International Journal of Heat and Mass Transfer 107, 846. doi:10.1016/j.ijheatmasstransfer.2016.10.105"
POR67 = "Poreh, M., Tsuei, Y. G. and Cermak, J. E. 1967, Investigation of a Turbulent Radial Wall Jet, Journal of Applied Mechanics 34, 457. doi:10.1115/1.3607705"
KOK12 = "Kok, J. F., Parteli, E. J. R., Michaels, T. I. and Bou Karam, D. 2012, The physics of wind-blown sand and dust, Reports on Progress in Physics 75, 106901. doi:10.1088/0034-4885/75/10/106901"
TER43 = "Terzaghi, K. 1943, Theoretical Soil Mechanics, Wiley: the bearing capacity of ground under a footing, and the weaker local failure of loose soil. doi:10.1002/9780470172766"
VES73 = "Vesic, A. S. 1973, Analysis of ultimate loads of shallow foundations, Journal of the Soil Mechanics and Foundations Division 99, 45. doi:10.1061/JSFEAQ.0001846"
CHR68 = "Christensen, E. M. et al. 1968, Lunar surface mechanical properties at the landing site of Surveyor 3, Journal of Geophysical Research 73, 4081: 20 to 60 kPa under a foot 20 to 30 cm wide, 2 to 5 cm down. doi:10.1029/JB073i012p04081"
SCO68 = "Scott, R. F. and Roberson, F. I. 1968, Soil mechanics surface sampler: lunar surface tests, results, and analyses, Journal of Geophysical Research 73, 4045: the ground under Surveyor's feet and scoop gave way in general shear. doi:10.1029/JB073i012p04045"
SCO71 = "Scott, R. F., Carrier, W. D., Costes, N. C. and Mitchell, J. K. 1971, Apollo 12 soil mechanics investigation, Geotechnique 21, 1: the lander's feet sank 2.5 to 5 cm, one of them 10 cm. doi:10.1680/geot.1971.21.1.1"
SAX06 = "Saxton, K. E. and Rawls, W. J. 2006, Soil Water Characteristic Estimates by Texture and Organic Matter for Hydrologic Solutions, Soil Science Society of America Journal 70, 1569: how much water each kind of soil still holds once it has drained, at a suction of 33 kPa. doi:10.2136/sssaj2005.0117"
LU06 = "Lu, N. and Likos, W. J. 2006, Suction Stress Characteristic Curve for Unsaturated Soil, Journal of Geotechnical and Geoenvironmental Engineering 132, 131: the pull of the liquid between a damp soil's grains, as a pressure holding them together. doi:10.1061/(ASCE)1090-0241(2006)132:2(131)"
RUM62 = "Rumpf, H. 1962, The strength of granules and agglomerates, in Agglomeration, ed. W. A. Knepper, Interscience, 379: the strength of packed grains from the pull between two."

inp = lambda p, l: {"port": p, "letter": l}


def port(kind, unit, name):
    return {"kind": kind, "unit": unit, "name": name}


def par(p, l, d, r, unit, name):
    """An editable number of the block: its param row and its port."""
    return ({"param": p, "letter": l, "default": d, "range": r, "description": name if unit == "1" else f"{name}, {unit}"},
            port(f"model.{p}", unit, name))


def value(formula, given):
    """Run a formula's text, so each worked example is the formula's own answer."""
    env = {k: getattr(math, k) for k in ("exp", "sqrt", "sin", "tan", "pi")}
    env.update(ln=math.log, min=min, max=max, **given)
    for line in formula.split("\n"):
        k, e = line.split(" = ", 1)
        m = re.fullmatch(r"if (.*?) then (.*?) else (.*)", e)
        env[k] = eval(f"({m[2]}) if ({m[1]}) else ({m[3]})" if m else e, {"__builtins__": {}}, env)
    return env


atoms = []


def atom(id_, ins, outs, params, refs, shown, name, formula, source, curious, science, examples):
    """`ins` and `outs`: (port, letter, kind, unit, name)."""
    a = {"id": id_, "version": "1.0.0", "cost": "trivial",
         "inputs": [inp(i[0], i[1]) for i in ins], "outputs": [inp(o[0], o[1]) for o in outs]}
    ports = {i[1]: port(*i[2:]) for i in ins}
    if params:
        a["params"] = [p for p, _ in params]
        ports.update({p["letter"]: q for p, q in params})
    fixed = {p["letter"]: p["default"] for p, _ in params}
    rows = []
    for e in examples:
        e = dict(zip([i[1] for i in ins], e), **fixed)
        out = value(formula, e)
        rows.append(dict(e, **{o[1]: out[o[1]] for o in outs}, tolerance=1e-6))
    a.update({"references": refs, "shown": shown,
              "equation": {"name": name, "formula": formula, "inputs": ports,
                           "outputs": {o[1]: port(*o[2:]) for o in outs}, "source": source,
                           "explain": {"curious": curious, "science": science}, "examples": rows}})
    atoms.append(a)


THRUST = ("thrust", "F", "ship.thrust", "N", "push of all the engines together")
EXHAUST = ("exhaust_speed", "U", "blast.exhaust_speed", "m s-1", "speed of the exhaust")
SPREAD = ("footprint", "b", "blast.footprint", "m", "radius of the patch the jet presses on")
MIDDLE = ("jet_pressure", "p", "blast.pressure", "Pa", "pressure of the jet at the middle of the patch")
GRAV = ("gravity", "g", "body.surface_gravity", "m s-2", "pull of gravity")
SOIL = ("soil_density", "s", "ground.soil_density", "kg m-3", "density of the loose ground, its gaps included")
GRAIN = ("grain_diameter", "G", "surface.grain_diameter", "m", "middle size of the ground's grains")
WHERE = ("distance", "r", "blast.distance", "m", "distance along the ground from under the engines")
GAS = ("gas_density", "d", "blast.gas_density", "kg m-3", "density of the gas running along the ground")
GOING = ("gas_speed", "v", "blast.gas_speed", "m s-1", "speed of the gas along the ground")
STICK = ("cohesion", "C", "blast.cohesion", "Pa", "how hard the ground's grains hold together")
BLOWN = ("blown_bearing", "q", "blast.bearing", "Pa", "most pressure the ground bears from a jet before it gives way")
BEARS = ("bearing", "q", "blast.bearing", "Pa", "most pressure the ground bears before it gives way")
REPOSE = ("repose", "a", "blast.repose", "1", "steepest slope loose ground stands at, radians")

DAMP = ("damp_grip", "x", "blast.damp_grip", "Pa", "how much harder the liquid in damp ground holds its grains together")
# 1. What the liquid in damp ground adds to its grip.
atom("sse.blast.damp_grip",
     [("surface_tension", "s", "material.surface_tension", "N m-1", "the liquid's surface tension"),
      ("damp", "u", "blast.damp", "1", "how damp the ground is, 0 for dry to 1 for all it holds once drained"),
      ("sorted_share", "w", "blast.sorted_share", "1", "how far the wind has carried the fine dust away, 0 to 1"), REPOSE],
     [DAMP],
     [par("held_pore", "d", 8.7e-6, [2e-6, 3e-5], "m", "width of the widest gaps between the grains that keep their liquid once the ground has drained"),
      par("held_share", "h", 0.6, [0.2, 0.9], "1", "share of the gaps still full once the ground has drained")],
     [LU06, SAX06],
     "C = u h (4σ/d) tan φ (1 − w)",
     "How much damp makes loose ground hold together",
     "x = u * h * 4 * s / d * sin(a) / sqrt(1 - sin(a) * sin(a)) * (1 - w)",
     {"text": "Lu and Likos 2006, suction stress; Saxton and Rawls 2006, a loam's drained water", "doi": "10.1061/(ASCE)1090-0241(2006)132:2(131)", "where": "the suction stress, as the share of the gaps that is full times the suction"},
     "Dry sand runs through your fingers, damp sand makes a castle. The liquid in the small gaps pulls the grains together, and that pull is what carries you when you walk on a field.",
     "Liquid held in a gap d wide is under a suction 4σ/d. Over the share of the gaps that is full it presses the grains together, and friction turns that into grip. Ground that has drained keeps liquid in the gaps narrower than about 9 μm (a suction of 33 kPa in water) which in a loam are about six tenths of them. As the ground dries the full share falls and the suction in what is left rises; only the first is followed here, so half dry ground comes out rather weak. Sand sorted by wind has no gaps so narrow, and its small grip when damp is left out. The gaps are a loam's, on any world and with any liquid, since the fine part of the ground is not known better. Clay soaked right through, which can be softer, and frozen ground, which is far harder, are not told apart.",
     [(0.072, 1.0, 0.0, 0.59), (0.0755, 0.4, 0.3, 0.59), (0.018, 0.8, 0.0, 0.55)])

# 2. How strong the loose ground is.
atom("sse.blast.ground_strength",
     [GRAIN, ("fine_grain", "f", "surface.grain_diameter", "m", "size of the finest dust between the grains"),
      ("sorted_share", "w", "blast.sorted_share", "1", "how far the wind has carried the fine dust away, 0 to 1"),
      ("grain_cohesion", "c", "surface.grain_cohesion", "N m-1", "the grains' cohesion"),
      REPOSE, SOIL, GRAV, ("width", "B", "blast.width", "m", "width of what presses on the ground"), DAMP],
     [STICK, BEARS, ("deeper", "Q", "blast.bearing_gain", "Pa m-1", "how much more it bears for each metre deeper"),
      ("blown_bearing", "j", "blast.bearing", "Pa", "most pressure it bears from a jet of gas, which seeps in and lifts the grains' weight")],
     [par("local_shear", "k", 0.6666666666666666, [0.4, 1.0], "1", "share of its strength the loose top of the ground brings to bear against a jet"),
      par("settled_shear", "K", 1.0, [0.4, 1.0], "1", "share of its strength the settled ground under a foot brings to bear")],
     [TER43, VES73, SCO68, CHR68, RUM62, KOK12, MET09],
     "C = γ (w/D + (1−w)/D_f) + C_damp; q = c N_c s_c + 0.3 ρ g B N_γ; and ρ g N_q s_q more for each metre deeper; against a jet only c, with ⅔ of c and tan φ",
     "How much pressure loose ground bears",
     "C = c * (w / G + (1 - w) / f) + x\nt = k * sin(a) / sqrt(1 - sin(a) * sin(a))\ne = sqrt(1 + t * t)\nN = exp(pi * t) * (e + t) * (e + t)\nj = k * C * ((N - 1) / t + N)\nT = K * sin(a) / sqrt(1 - sin(a) * sin(a))\nE = sqrt(1 + T * T)\nM = exp(pi * T) * (E + T) * (E + T)\nq = K * C * ((M - 1) / T + M) + 3 / 5 * s * g * B * (M + 1) * T\nQ = s * g * M * (1 + T)",
     {"text": "Terzaghi 1943, Theoretical Soil Mechanics; Vesic 1973", "doi": "10.1002/9780470172766", "where": "the bearing capacity equation"},
     "Press on loose ground and at first it holds. Press harder than its grains can grip and it squeezes out sideways, like stepping on a sandcastle. Fine dust clings together and makes it stronger; clean dune sand hardly holds at all.",
     "The bearing capacity of a round footing on the surface, with Prandtl and Reissner's factors, and Vesic's shape factors. A foot presses on ground a foot's width down, which has settled and gives way all at once (general shear, as under Surveyor's feet), so all of its strength counts. A jet works on the loosest few centimetres at the top, for which Terzaghi takes two thirds. For the Moon's soil under a foot 25 cm wide this gives about 32 kPa, where Surveyor 3 found 20 to 60. The cohesion is the pull between two grains spread over the grains' own area (Rumpf), taken at the finest dust present, since that is what fills the gaps; where wind keeps the sand sorted, at the sand's own size. Damp adds its own (sse.blast.damp_grip). A jet of gas also soaks into the ground and carries the weight of the grains on its way out (diffusion-driven flow, Metzger et al. 2009), so against a jet only the grip counts. A crust cemented by salts or ice is stronger than this and is not known from orbit: the blocks that use this then dig too deep.",
     [(1e-4, 1e-6, 0.0, 3e-4, 0.59, 1500.0, 1.6, 0.9, 0.0), (2e-4, 1e-6, 0.4, 3e-4, 0.59, 1400.0, 3.7, 0.4, 0.0), (3e-4, 1e-6, 1.0, 3e-4, 0.59, 1600.0, 9.0, 1.2, 0.0), (2e-4, 1e-6, 0.0, 3e-4, 0.59, 1500.0, 9.8, 1.0, 1.0e4)])

# 3. Where the jet lands.
atom("sse.blast.jet_on_ground",
     [THRUST, ("exit_width", "D", "launch.exit_width", "m", "width of one nozzle's mouth"),
      ("jet_width", "W", "launch.jet_width", "m", "width of one jet once the air has stopped it opening"),
      ("engine_ring", "R", "blast.engine_ring", "m", "how far the engines stand from the middle, 0 for one"),
      ("nozzle_height", "h", "blast.nozzle_height", "m", "height of the nozzles above the ground"),
      ("exit_mach", "M", "launch.exit_mach", "1", "Mach number of the gas at the nozzle's mouth"),
      ("exhaust_gamma", "y", "launch.exhaust_gamma", "1", "ratio of the exhaust's heat capacities")],
     [SPREAD, MIDDLE, ("falloff", "n", "blast.falloff", "1", "how fast the pressure falls outward")],
     [par("jet_spread", "k", 0.1, [0.05, 0.2], "1", "how much wider a jet held by air grows for each metre it goes")],
     [ROB63, BAL26, POR67],
     "b² = min(D²/4 + 2h²/(K+2), max(W, D)²/4 + (kh)²) + R², K = γ(γ−1)M²; p = F/πb²",
     "How wide and how hard a landing ship's jet presses on the ground",
     "K = y * (y - 1) * M * M\nA = D * D / 4 + 2 * h * h / (K + 2)\nJ = max(W, D)\nH = J * J / 4 + k * k * h * h\nb = sqrt(min(A, H) + R * R)\np = F / (pi * b * b)\nn = (K + 4) / 2",
     {"text": "Roberts, as Ballouz et al. 2026 give it", "url": "https://arxiv.org/abs/2611.16040", "where": "equation 12, how the gas thins with height and angle"},
     "With no air a rocket's jet opens like a fan and presses gently on a wide patch. Air squeezes it into a narrow column that drills at one spot. That is why a lander on Mars can dig a hole where one on the Moon only sweeps the dust.",
     "In a vacuum the gas keeps the cosine power K = γ(γ−1)M² of a far jet, which with all its push on the ground gives the patch's radius. In air the jet cannot open past the width at which its pressure meets the air's (sse.launch.jet_width), then grows slowly by mixing. The narrower of the two holds. Several engines are spread over one patch as wide as their ring, so separate small pits under well-spaced engines come out as one shallower dish.",
     [(1.2e4, 1.5, 60.0, 0.0, 8.0, 4.7, 1.3), (3.0e3, 0.6, 1.1, 0.0, 1.5, 3.5, 1.2), (5.0e6, 1.3, 1.5, 2.5, 12.0, 3.5, 1.2)])

# 4. The gas running out along the ground.
atom("sse.blast.gas_outward",
     [WHERE, SPREAD, MIDDLE, ("falloff", "n", "blast.falloff", "1", "how fast the pressure falls outward"), THRUST, EXHAUST,
      ("exhaust_gamma", "y", "launch.exhaust_gamma", "1", "ratio of the exhaust's heat capacities"),
      ("air_pressure", "P", "launch.air_pressure", "Pa", "pressure of the world's air there"),
      ("air_density", "a", "air.density", "kg m-3", "density of the world's air there")],
     [GAS, GOING],
     [par("wall_jet", "k", 1.3, [0.9, 1.7], "1", "speed of a jet spreading over ground through air, over the square root of its push by the air's density and the distance")],
     [ROB63, POR67, LOU17],
     "p(r) = p (1 + r²/(n−1)b²)^−n; v = U √(1 − x), x = (p(r)/p)^((γ−1)/γ); in air v ≤ k √(F/ρ)/r",
     "How fast the gas runs out along the ground from under a landing ship",
     "q = P + p * exp(-(n * ln(1 + r * r / ((n - 1) * b * b))))\nx = exp((y - 1) / y * ln(q / (P + p)))\nV = U * sqrt(max(0, 1 - x))\nE = q * 2 * y / ((y - 1) * U * U * x)\nT = k * k * F\nS = a * r * r * V * V\nj = if S <= T then 1 else sqrt(T / S)\nv = j * V\nd = j * E + (1 - j) * a",
     {"text": "Roberts 1963; Loureiro and Silva Freire 2016", "doi": "10.1016/j.ijheatmasstransfer.2016.10.105", "where": "the wall jet's speed from the push of the jet"},
     "The jet hits the ground and has nowhere to go but out. With no air it speeds up all the way and is soon faster than a rifle bullet, though thinner than a breath. In air it drags the air along with it and slows down.",
     "The gas spreads from the middle without loss from the pressure under the jet, which falls outward as Roberts gives it. Through air it is held to a turbulent wall jet's speed, which depends only on the jet's push and falls as one over the distance; the density then passes from the exhaust's to the air's as the two mix. The constant k is set so that a layer a few hundredths of r thick carries the jet's whole push outward; it is of the size measured for wall jets.",
     [(3.0, 1.7, 1300.0, 6.7, 1.2e4, 3000.0, 1.3, 0.001, 0.0), (4.0, 0.7, 3200.0, 3.5, 3.0e3, 2900.0, 1.2, 700.0, 0.016), (30.0, 2.7, 2.1e5, 3.5, 5.0e6, 3100.0, 1.2, 1.0e5, 1.2)])

RATE = ("wear", "z", "blast.wear", "m s-1", "depth of ground lost each second")
# 5. Soil lost to a thin fast gas.
atom("sse.blast.thin_gas_wear",
     [GAS, GOING, WHERE, GRAIN, GRAV, ("dug", "e", "blast.depth", "m", "how deep it is dug already")],
     [RATE],
     [par("wear_share", "k", 0.0035, [0.001, 0.01], "1", "share of the energy reaching the grains that lifts them"),
      par("wear_threshold", "E", 0.123, [0.03, 0.5], "W m-2", "energy flow that just starts loose ground moving"),
      par("top_density", "o", 1300.0, [800.0, 2000.0], "kg m-3", "density of the ground at its very top"),
      par("deep_density", "i", 1800.0, [1000.0, 2500.0], "kg m-3", "density it packs to below"),
      par("packing_depth", "H", 0.08, [0.02, 0.5], "m", "depth over which it packs"),
      par("top_hold", "A", 0.375, [0.1, 1.0], "Pa", "energy that holds each cubic metre of loose ground together at the top"),
      par("hold_density", "J", 37.4, [10.0, 100.0], "kg m-3", "how much denser ground holds e times harder"),
      par("coarse_grain", "c", 3.0, [1.0, 6.0], "1", "size of the grains the gas flows round, over the middle size"),
      par("smooth_layer", "l", 0.3306, [0.2, 0.5], "1", "share of the gas's energy a smooth layer hands to a grain, times the distance over the grain's size")],
     [MET24A, MET24B],
     "ż = ε (E − E_th)/(ρ g D + α), E = 0.33 ρ v³ D/2r",
     "How fast a rocket's thin gas wears loose ground away where there is no air",
     "D = c * G\nR = i - (i - o) * exp(-(e / H))\nY = R * g * D + A * exp((R - o) / J)\nX = o * g * D + A\nW = l * d * v * v * v * D / (2 * r)\nz = max(0, k * (W - E * Y / X) / Y)",
     {"text": "Metzger 2024, Erosion rate of lunar soil under a landing rocket", "url": "https://arxiv.org/abs/2403.18583", "where": "part 1, equation 1; part 2, the soil's packing"},
     "On a world with no air the exhaust is so thin that it cannot blow a hole. It sandblasts: grain by grain the top is stripped off, until it reaches ground packed too hard to lift.",
     "Metzger's law: the soil lost follows the energy the gas brings to the grains, over the work to lift a grain and to free it from its neighbours. The energy is that of a smooth (laminar) layer. The share, the threshold and the packing with depth are his fits to the Apollo landings, the only ones measured; on another airless world the gravity and the grains are its own but those stay the Moon's. Run for an Apollo landing these blocks sweep 3.5 cm at the deepest and 9 t in all, against his 3 to 12 cm and 11 to 26 t.",
     [(2e-4, 2000.0, 3.0, 7e-5, 1.6, 0.0), (2e-4, 2000.0, 3.0, 7e-5, 1.6, 0.05), (1e-6, 2500.0, 40.0, 7e-5, 1.6, 0.0)])

# 6. Soil lost to the jet's wind.
atom("sse.blast.wind_wear",
     [GAS, GOING, WHERE, ("threshold", "t", "surface.threshold_friction_speed", "m s-1", "friction speed that starts the grains moving"), SOIL, GRAV],
     [RATE],
     [par("wall_drag", "k", 0.055, [0.03, 0.1], "1", "friction speed at the ground over the speed of the gas above it"),
      par("sand_flow", "c", 2.78, [1.5, 5.0], "1", "how much sand a wind over its threshold carries (Kawamura)"),
      par("grain_speed", "j", 0.3, [0.1, 0.8], "1", "speed the lifted grains leave with, over the gas's")],
     [KOK12, LOU17],
     "ż = min(Q/ρ_s r, ρu*²/(ρ_s c v)), Q = 2.78 (ρ/g)(u* − u*_t)(u* + u*_t)², u* = k v",
     "How fast a jet blows loose ground away where there is air",
     "u = k * v\nz = if u <= t then 0 else min(c * d / g * (u - t) * (u + t) * (u + t) / (s * r), d * u * u / (s * j * v))",
     {"text": "Kok et al. 2012, The physics of wind-blown sand and dust", "doi": "10.1088/0034-4885/75/10/106901", "where": "table 1, Kawamura's flux of sand"},
     "Where there is air the jet makes a wind of its own, racing out across the ground. It picks up sand and dust just as a gale would, out to where it has slowed to a breeze.",
     "The sand a wind can carry past a line, over the distance it has had to pick it up in. Close in, where the gas is far faster than any wind, that is more than its drag could set moving, and the drag sets the pace: it can only hand on the push it has. The threshold is the same one the world's own dunes and dust use. For the InSight lander's push in Mars's air it moves dust out to 13 m and takes under 2 mm of ground; the dust round it was seen cleared to between 15 and 21 m, and less than a centimetre gone.",
     [(0.02, 120.0, 4.0, 1.4, 1400.0, 3.7), (1.2, 60.0, 30.0, 0.25, 1600.0, 9.0), (0.02, 10.0, 40.0, 1.4, 1400.0, 3.7)])

# 7. The pit.
atom("sse.blast.pit_growth",
     [THRUST, EXHAUST, SPREAD, MIDDLE, STICK, BLOWN, GRAIN, SOIL, GRAV,
      ("nozzle_height", "h", "blast.nozzle_height", "m", "height of the nozzles above the ground"),
      ("exit_width", "D", "launch.exit_width", "m", "width of one nozzle's mouth")],
     [("pit_rate", "V", "blast.pit_rate", "m3 s-1", "ground thrown out of the pit each second"),
      ("pit_shape", "S", "blast.pit_shape", "1", "depth of the pit over its width")],
     [par("pit_share", "k", 0.77, [0.23, 1.31], "1", "how much ground each kilogram of gas throws out"),
      par("pit_power", "m", 0.55, [0.5, 0.6], "1", "between push (1/3) and energy (2/3): what the digging follows"),
      par("pit_hold", "c", 1.0, [0.45, 1.98], "1", "how much the ground's grip holds the pit back"),
      par("pit_steep", "i", 0.28, [0.25, 0.31], "1", "depth over width of a pit dug with the nozzle on the ground"),
      par("pit_flat", "j", 0.15, [0.14, 0.16], "1", "depth over width of a pit dug from ten nozzle widths up"),
      par("pit_flatter", "o", 0.0125, [0.005, 0.02], "1", "how much flatter for each nozzle width higher")],
     [BAL26, MET09, CAP22],
     "ρV̇/ṁ = K₁ [π₂π₄^−⅓ + K₂(π₄^−⅓ π_Y)^((2+μ)/2)]^(−3μ/(2+μ)) where p > q",
     "How fast a jet digs a pit where it presses harder than the ground can bear",
     "e = F / (pi * b * b * U * U)\nL = exp(ln(e / s) / 3)\nY = L * C / (e * U * U)\nZ = if Y <= 0 then 0 else exp((2 + m) / 2 * ln(Y))\nX = max(0, s / e - 1) * g * G / (U * U) * L + c * Z\nV = if p <= q then 0 else k * F / (U * s) * exp(-(3 * m / (2 + m) * ln(X)))\nS = max(j, i - o * h / D)",
     {"text": "Ballouz et al. 2026, crater scaling relationships for gas impingement", "url": "https://arxiv.org/abs/2611.16040", "where": "equation 16, tables 2 and 4"},
     "When the jet presses harder than the ground can bear, the ground gives way all at once and is flung out, leaving a steep pit. It takes thick loose soil and a narrow jet.",
     "Below the ground's bearing strength there is no pit, only wear: that is what parts the Moon's landings from Mars's. Above it, the volume follows the cratering scaling fitted to gas jets on gravel and on a sticky lunar soil stand-in, with the gas's density taken at the ground over the jet's own patch. It does not hold closely where there is air. For Tianwen-1's landing on Mars it gives a pit 0.69 m deep where 0.35 m was measured (Luo et al. 2023), and under InSight, whose twelve small pulsed engines are here spread into one jet, it gives none where pits of 0.1 m were seen. Take a depth in air as right to about a factor of two at best. A slow gas settling to a last depth is not in it.",
     [(3.0e3, 3000.0, 0.35, 7800.0, 300.0, 5000.0, 2e-4, 1400.0, 3.7, 1.0, 0.6), (3.0e3, 3000.0, 1.2, 660.0, 300.0, 5000.0, 2e-4, 1400.0, 3.7, 1.0, 0.6), (4.0e5, 3100.0, 0.9, 1.6e5, 1.5, 9000.0, 3e-4, 1600.0, 9.0, 12.0, 1.0)])

# 8. The widest stone rolled away.
atom("sse.blast.stone_moved",
     [GAS, GOING, ("time", "t", "blast.time", "s", "how long the jet blows on it"), SPREAD,
      ("stone_density", "s", "material.density", "kg m-3", "density of the stones"), GRAV, REPOSE],
     [("stone", "w", "blast.stone", "m", "width of the widest loose stone rolled away")],
     [par("stone_drag", "k", 1.0, [0.5, 2.0], "1", "drag of a stone over the push of the gas on its face"),
      par("stone_shown", "c", 0.5, [0.1, 1.0], "1", "share of a stone's face that stands clear of the ground")],
     [KOK12, CAP22],
     "w = ¾ c C_d ρv²/(ρ_r (g tan φ + 2b/t²))",
     "The widest loose stone a landing ship's jet rolls away",
     "N = g * sin(a) / sqrt(1 - sin(a) * sin(a))\nw = if t <= 0 then 0 else 3 / 4 * c * k * d * v * v / (s * (N + 2 * b / (t * t)))",
     {"text": "Kok et al. 2012, The physics of wind-blown sand and dust", "doi": "10.1088/0034-4885/75/10/106901", "where": "section 2.1, the forces that start a grain moving"},
     "The blast sweeps gravel and small stones aside like leaves. A big stone has more weight for its face, so past a certain width it only gets its dust blown off and stays where it is.",
     "A stone goes when the gas's drag beats the friction under it and has time to carry it clear of the patch under the jet. Half its face is taken as buried. Stones shield each other, and a stone set deep in hard ground holds better than this; both make the real swept patch a little smaller.",
     [(3e-4, 1900.0, 3.0, 1.3, 2900.0, 1.6, 0.59), (0.01, 1500.0, 2.0, 0.6, 2800.0, 3.7, 0.59), (1.2, 60.0, 4.0, 3.0, 2700.0, 9.0, 0.59)])

# 9. The feet.
atom("sse.blast.foot_sinks",
     [("mass_on_foot", "m", "blast.mass", "kg", "mass of the ship on this foot"), GRAV,
      ("touchdown_speed", "v", "blast.touchdown_speed", "m s-1", "speed down as it touches"),
      ("leg_give", "l", "blast.leg_give", "m", "how far the legs give as they take the weight"),
      ("foot_width", "B", "blast.width", "m", "width of the foot"), BEARS,
      ("deeper", "Q", "blast.bearing_gain", "Pa m-1", "how much more it bears for each metre deeper")],
     [("sunk", "z", "blast.depth", "m", "how deep the foot sinks")],
     [par("settling", "k", 0.1, [0.03, 0.2], "1", "how far a footing settles, in its own widths, as the ground is about to give way")],
     [TER43, VES73, SCO71],
     "(q + Q z) l + q z + Q z²/2 = ½ m v²/A + (m g/A)(l + z), and k B min(1, P/q) more",
     "How far a landing ship's foot sinks in",
     "w = 4 * m * g / (pi * B * B)\ne = 2 * m * v * v / (pi * B * B)\nb = Q * l + q - w\nc = max(0, e + (w - q) * l)\nd = (sqrt(b * b + 2 * Q * c) - b) / Q\nz = k * B * min(1, (w + e / l) / q) + d",
     {"text": "Terzaghi 1943, Theoretical Soil Mechanics; Vesic 1973", "doi": "10.1061/JSFEAQ.0001846", "where": "settlement as a footing reaches its bearing capacity"},
     "A ship's feet press dents into soft ground, deeper for a heavy ship, a small foot or a hard landing. The dents stay when it leaves.",
     "The ground first gives in proportion, by about a tenth of the foot's width as it reaches what it can bear, and past that the foot goes down until the ship is stopped. What stops it is work: the legs giving under the most the ground presses back with, and the ground pressing harder on the foot the deeper it goes. Together they take up the ship's speed and its weight's fall. The legs and the ground share it, so a ship with short legs sinks further, but never as if its legs were all it had to stop in. Checked against Apollo 12's four feet, 2.5 to 10 cm deep.",
     [(1800.0, 1.6, 0.8, 0.3, 0.9, 6000.0, 2.3e4), (3000.0, 3.7, 1.5, 0.2, 0.4, 3000.0, 5.0e4), (900.0, 9.0, 0.0, 0.3, 0.8, 2.0e4, 1.4e5)])

d = {"format": "sse.formulas/1", "family": "blast",
     "about": "Physics blocks whose maths is a formula: what a landing or leaving ship does to open ground (LB1). The ship's figures come from its own design, the gravity, air and soil from the world it lands on; crates/sse-nav/src/blast.rs runs the blocks moment by moment.",
     "atoms": atoms}
text = json.dumps(d, indent=1, ensure_ascii=False) + "\n"
if "--check" in sys.argv:
    with open(OUT, encoding="utf-8") as f:
        if f.read() != text:
            sys.exit("blast.json is stale: run python3 scripts/build-blast-blocks.py")
else:
    with open(OUT, "w", encoding="utf-8") as f:
        f.write(text)
