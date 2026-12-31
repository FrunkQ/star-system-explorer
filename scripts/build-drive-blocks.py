"""Write packs/base-physics/formulas/drive.json: the blocks that carry a
wheeled vehicle over any world's ground (track GV): how far its wheels sink,
how hard they grip, the slope they climb and the one that tips it over, how
fast it goes, and what each metre costs. The flow `sse.base.ground-drive`
joins them; the ground's own figures are in the master data sheet (group
`wheels` of a ground's row) and the vehicle's in its design. And formulas/fly.json
with the flow `sse.base.small-flight`: a small craft held up by blades that turn,
wings that beat or jets, in any world's air (GV3).
Run: python3 scripts/build-drive-blocks.py (--check says whether it is stale)"""
import json
import math
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "packs", "base-physics", "formulas", "drive.json")
FLOW = os.path.join(ROOT, "packs", "base-physics", "flows", "ground-drive.json")

BEK69 = "Bekker, M. G. 1969, Introduction to Terrain-Vehicle Systems, University of Michigan Press, part 1: pressure and sinkage of a wheel in soft ground, and the work of pressing its rut. https://hdl.handle.net/2027.42/5450"
JAN61 = "Janosi, Z. and Hanamoto, B. 1961, The analytical determination of drawbar pull as a function of slip for tracked vehicles in deformable soils, Proc. 1st International Conference on the Mechanics of Soil-Vehicle Systems, Turin: how the grip of loose ground builds up as it is sheared."
WON08 = "Wong, J. Y. 2008, Theory of Ground Vehicles, 4th edition, Wiley, chapters 2 to 5: grip, climbing, top speed and turning of wheeled vehicles. https://www.wiley.com/en-us/Theory+of+Ground+Vehicles%2C+4th+Edition"
COS73 = "Costes, N. C., Farmer, J. E. and George, E. B. 1972, Mobility performance of the lunar roving vehicle: terrestrial studies, Apollo 15 results, NASA TR R-401: what the lunar rover did. https://ntrs.nasa.gov/citations/19730008090"
BEK_SRC = {"text": "Bekker 1969, Introduction to Terrain-Vehicle Systems", "url": "https://hdl.handle.net/2027.42/5450", "where": "part 1, wheel sinkage and compaction resistance"}
JAN_SRC = {"text": "Janosi and Hanamoto 1961, 1st International Conference on the Mechanics of Soil-Vehicle Systems", "url": "https://www.istvs.org/", "where": "shear stress against shear displacement"}
WON_SRC = {"text": "Wong 2008, Theory of Ground Vehicles, 4th edition", "url": "https://www.wiley.com/en-us/Theory+of+Ground+Vehicles%2C+4th+Edition-p-9780470170380", "where": "chapters 3 and 5"}


def inp(p, l):
    return {"port": p, "letter": l}


def par(p, l, d, r, desc):
    return {"param": p, "letter": l, "default": d, "range": r, "description": desc}


def port(kind, unit, name):
    return {"kind": kind, "unit": unit, "name": name}


def atom(id_, ins, outs, params, refs, shown, name, formula, inputs, outputs, source, curious, science, examples, models=None):
    a = {"id": id_, "version": "1.0.0", "cost": "trivial",
         "inputs": [inp(p, l) for p, l in ins],
         "outputs": [inp(p, l) for p, l in outs]}
    if params:
        a["params"] = params
    a.update({"references": refs, "shown": shown,
              "equation": {"name": name, "formula": formula, "inputs": inputs, "outputs": outputs,
                           "source": source, "explain": {"curious": curious, "science": science},
                           "examples": [dict(e, tolerance=1e-6) for e in examples]}})
    if models:
        a["models"] = models
    return a


# Worked examples: a light rover in a sixth of our gravity, a heavy carrier, and ground as hard as rock.
ROVER = dict(m=700.0, g=1.62, N=4.0, D=0.8, b=0.23)
HEAVY = dict(m=16000.0, g=9.8, N=8.0, D=1.2, b=0.4)
DUST = dict(c=1400.0, f=8.2e5, n=1.0)
SAND = dict(c=990.0, f=1.5e6, n=1.1)
HARD = dict(c=0.0, f=1.0e9, n=1.0)
atoms = []


def sink(m, g, N, D, b, c, f, n):
    W = m * g / N
    k = c / b + f
    z = (3 * W / ((3 - n) * b * k * math.sqrt(D))) ** (2 / (2 * n + 1))
    return {"W": W, "z": z, "R": b * k * z ** (n + 1) / (n + 1), "L": math.sqrt(D * z)}


atoms.append(atom(
    "sse.drive.wheel_sinkage",
    [("vehicle_mass", "m"), ("gravity", "g"), ("wheel_count", "N"), ("wheel_width", "D"), ("tread_width", "b"), ("sink_cohesive", "c"), ("sink_frictional", "f"), ("sink_exponent", "n")],
    [("wheel_load", "W"), ("sinkage", "z"), ("rut_resistance", "R"), ("contact_length", "L")],
    [],
    [BEK69, COS73],
    "z = [3W/((3 − n) b (k_c/b + k_φ) √D)]^(2/(2n+1))",
    "How far a wheel sinks into the ground, and what pressing its rut costs",
    "W = m * g / N\nk = c / b + f\nx = (3 * W / ((3 - n) * b * k * sqrt(D * u))) ^ (2 / (2 * n + 1))\nz = u * x\nR = b * k * u * x ^ (n + 1) / (n + 1)\nL = sqrt(D * z)",
    {"m": port("drive.vehicle_mass", "kg", "mass of the vehicle and all it carries"),
     "g": port("drive.gravity", "m s-2", "pull of the world's gravity"),
     "N": port("drive.wheel_count", "1", "wheels on the ground"),
     "D": port("drive.wheel_width", "m", "how tall a wheel is, from tread to tread"),
     "b": port("drive.tread_width", "m", "width of the tread"),
     "c": port("drive.sink_cohesive", "N m-1", "how the ground resists sinking by sticking together, a metre down (Bekker's k_c)"),
     "f": port("drive.sink_frictional", "Pa", "how the ground resists sinking by its grains' friction, a metre down (Bekker's k_phi)"),
     "n": port("drive.sink_exponent", "1", "how quickly the ground stiffens with depth"),
     "u": port("model.sink_reference_depth", "m", "a metre, the depth the two stiffnesses are quoted at")},
    {"W": port("drive.wheel_load", "N", "weight on each wheel"),
     "z": port("drive.sinkage", "m", "depth of the rut"),
     "R": port("drive.rut_resistance", "N", "force each wheel spends pressing its rut"),
     "L": port("drive.contact_length", "m", "length of tread on the ground")},
    BEK_SRC,
    "A wheel on loose ground sinks until the ground pushes back as hard as the wheel presses down. Then it has to go on pressing a rut ahead of it, and that is what slows it. On the Moon the lunar rover sank a centimetre or two.",
    "Bekker's pressure and sinkage law p = (k_c/b + k_φ) zⁿ under a rigid wheel, all wheels loaded alike. The rut's resistance is the work of pressing it, a metre at a time. A springy tyre lies flatter and sinks less, so for one this is the upper end; the law was measured under one Earth gravity, and in weaker gravity loose ground may be softer.",
    [dict(v, **s, **sink(**v, **s)) for v, s in ((ROVER, DUST), (HEAVY, SAND), (HEAVY, HARD))],
    {"u": {"value": 1.0, "grade": "derived", "source": "definition: Bekker's figures are per metre of depth to the power n"}}))


def grip(W, L, b, C, t, K, s=0.5):
    j = s * L / K
    return (b * L * C + W * t) * (1 - (1 - math.exp(-j)) / j)


atoms.append(atom(
    "sse.drive.wheel_grip",
    [("wheel_load", "W"), ("contact_length", "L"), ("tread_width", "b"), ("ground_cohesion", "C"), ("ground_friction", "t"), ("shear_slide", "K")],
    [("grip", "H")],
    [par("slip", "s", 0.5, [0.02, 1.0], "How much faster the tread may turn than the ground passes before the wheel only digs itself in.")],
    [JAN61, WON08, COS73],
    "H = (b L c + W tan φ) [1 − K/(sL) (1 − e^(−sL/K))]",
    "How hard a wheel can push before it digs itself in",
    "j = s * L / K\nH = (b * L * C + W * t) * (1 - (1 - exp(-j)) / j)",
    {"W": port("drive.wheel_load", "N", "weight on each wheel"),
     "L": port("drive.contact_length", "m", "length of tread on the ground"),
     "b": port("drive.tread_width", "m", "width of the tread"),
     "C": port("drive.ground_cohesion", "Pa", "how strongly the ground sticks together"),
     "t": port("drive.ground_friction", "1", "friction of the ground on itself, or of a tread on rock"),
     "K": port("drive.shear_slide", "m", "how far the ground must slide before it grips fully"),
     "s": port("drive.wheel_slip", "1", "how much faster the tread turns than the ground passes")},
    {"H": port("drive.grip", "N", "most each wheel can push")},
    JAN_SRC,
    "Loose ground only pushes back once it has been dragged a little way. So a wheel must spin slightly to pull at all, and a long flat footprint pulls better than a short round one.",
    "The Mohr-Coulomb strength of the ground under the tread, built up along the contact as it is sheared by the slip s. Beyond about half slip a wheel mostly throws ground backwards and sinks, so the pull is taken there. With tan φ 0.7 and no cohesion this is plain friction where K is far shorter than the footprint.",
    [dict(W=W, L=L, b=b, C=C, t=t, K=K, H=grip(W, L, b, C, t, K)) for W, L, b, C, t, K in ((283.5, 0.12, 0.23, 170.0, 0.7, 0.018), (19600.0, 0.42, 0.4, 1000.0, 0.53, 0.025), (19600.0, 0.045, 0.4, 0.0, 0.75, 1e-5))]))


def limits(W, H, R, o, g, B, h):
    G = max(0.0, (H - R) / W - o)
    T = B / (2 * h)
    return {"G": G, "T": T, "A": g * min(T, H / W), "Q": g * H / W}


atoms.append(atom(
    "sse.drive.slope_and_turn",
    [("wheel_load", "W"), ("grip", "H"), ("rut_resistance", "R"), ("tyre_loss", "o"), ("gravity", "g"), ("track_width", "B"), ("weight_height", "h")],
    [("steepest_climb", "G"), ("tipping_slope", "T"), ("hardest_turn", "A"), ("hardest_stop", "Q")],
    [],
    [WON08],
    "tan θ_climb = (H − R)/W − c_r, tan θ_tip = B/2h, a_turn = g min(B/2h, H/W)",
    "The slope a vehicle climbs, the one that tips it over, and how hard it can turn and stop",
    "G = max(0, (H - R) / W - o)\nT = B / (2 * h)\nA = g * min(T, H / W)\nQ = g * H / W",
    {"W": port("drive.wheel_load", "N", "weight on each wheel"),
     "H": port("drive.grip", "N", "most each wheel can push"),
     "R": port("drive.rut_resistance", "N", "force each wheel spends pressing its rut"),
     "o": port("drive.tyre_loss", "1", "force to roll a wheel on hard ground, over the weight on it"),
     "g": port("drive.gravity", "m s-2", "pull of the world's gravity"),
     "B": port("drive.track_width", "m", "distance between the left and right wheels"),
     "h": port("drive.weight_height", "m", "height of the balance point above the ground")},
    {"G": port("drive.steepest_climb", "1", "rise over run of the steepest slope it climbs"),
     "T": port("drive.tipping_slope", "1", "rise over run of the side slope that tips it over"),
     "A": port("drive.hardest_turn", "m s-2", "hardest it can turn without sliding or tipping"),
     "Q": port("drive.hardest_stop", "m s-2", "hardest it can brake")},
    WON_SRC,
    "Low gravity makes a vehicle clumsy, not nimble. It weighs less, so its wheels grip less, but it is just as hard to turn or stop as at home. The slope it can climb hardly changes.",
    "All wheels driven and loaded alike. Climbing is grip left over after the rut and the tyres, per unit weight; the sinking on the slope is taken as on the level. A turn is held by the lesser of sideways grip and the pull that lifts the inner wheels, and both go with g, so turning circles and stopping distances at a given speed grow as 1/g.",
    [dict(v, **limits(**v)) for v in (dict(W=283.5, H=145.0, R=32.0, o=0.02, g=1.62, B=1.83, h=0.65), dict(W=19600.0, H=9300.0, R=5100.0, o=0.02, g=9.8, B=2.4, h=1.2), dict(W=19600.0, H=1000.0, R=5100.0, o=0.02, g=9.8, B=2.4, h=1.2))]))


def speed(N, P, e, R, W, o, V, r, S, d=1.0):
    F = N * (R + o * W)
    k = max(1e-9, 0.5 * r * S * d)
    q = 1.5 * N * P * e / F * math.sqrt(3 * k / F)
    u = 2 * math.sqrt(F / (3 * k)) * math.sinh(math.log(q + math.sqrt(q * q + 1)) / 3)
    v = min(V, u)
    return {"F": F, "v": v, "E": (F + k * v * v) / e}


atoms.append(atom(
    "sse.drive.top_speed",
    [("wheel_count", "N"), ("wheel_power", "P"), ("drive_efficiency", "e"), ("rut_resistance", "R"), ("wheel_load", "W"), ("tyre_loss", "o"), ("geared_speed", "V"), ("air_density", "r"), ("face_area", "S")],
    [("rolling_resistance", "F"), ("top_speed", "v"), ("energy_per_metre", "E")],
    [par("drag_coefficient", "d", 1.0, [0.2, 2.0], "How the vehicle's blunt front meets the air: drag over the air's push on its face.")],
    [WON08],
    "P η = (F + ½ ρ C_d S v²) v, v ≤ v_geared",
    "How fast a vehicle goes on level ground, and what each metre costs it",
    "F = N * (R + o * W)\nk = max(a, r * S * d / 2)\nq = 3 * N * P * e / (2 * F) * sqrt(3 * k / F)\nw = exp(ln(q + sqrt(q * q + 1)) / 3)\nv = min(V, sqrt(F / (3 * k)) * (w - 1 / w))\nE = (F + k * v * v) / e",
    {"N": port("drive.wheel_count", "1", "wheels on the ground"),
     "P": port("drive.wheel_power", "W", "power of each wheel's motor, or its share of the engine"),
     "e": port("drive.efficiency", "1", "share of that power that reaches the ground"),
     "R": port("drive.rut_resistance", "N", "force each wheel spends pressing its rut"),
     "W": port("drive.wheel_load", "N", "weight on each wheel"),
     "o": port("drive.tyre_loss", "1", "force to roll a wheel on hard ground, over the weight on it"),
     "V": port("drive.geared_speed", "m s-1", "fastest its gears let the wheels turn"),
     "r": port("drive.air_density", "kg m-3", "density of the air it drives through"),
     "S": port("drive.face_area", "m2", "size of its front, met head on"),
     "a": port("model.least_air_hold", "kg m-1", "floor that keeps the root finite with no air"),
     "d": port("drive.drag_coefficient", "1", "drag over the air's push on its front")},
    {"F": port("drive.rolling_resistance", "N", "force that holds it back on the level, all wheels together"),
     "v": port("drive.top_speed", "m s-1", "fastest it goes on the level"),
     "E": port("drive.energy_per_metre", "J m-1", "energy each metre takes at that speed")},
    WON_SRC,
    "Soft ground, not the engine's size, decides how fast most off-road machines go. On hard ground with thick air around, the wind takes over.",
    "The one real root of k v³ + F v = P η, with k = ½ρC_dS, written with sinh so that it stays exact as the air thins to nothing. Slip on the level is left out: the lunar rover's was two or three parts in a hundred.",
    [dict(v, **speed(**v)) for v in (dict(N=4.0, P=186.0, e=0.8, R=32.0, W=283.5, o=0.02, V=3.9, r=0.0, S=2.0), dict(N=8.0, P=37500.0, e=0.75, R=5100.0, W=19600.0, o=0.02, V=28.0, r=1.2, S=6.0), dict(N=8.0, P=40000.0, e=0.75, R=300.0, W=19600.0, o=0.015, V=60.0, r=1.2, S=6.0))],
    {"a": {"value": 1e-9, "grade": "assumed", "source": "guard: far below what the thinnest air does"}}))

d = {"format": "sse.formulas/1", "family": "drive",
     "about": "Physics blocks whose maths is a formula: a wheeled vehicle on any world's ground (track GV). The vehicle's figures come from its own design, and the gravity, the air and the ground from the world it stands on; the flow sse.base.ground-drive joins them.",
     "atoms": atoms}

# --- Small craft in the air (GV3) ---------------------------------------------------------------------------------------
FLY = os.path.join(ROOT, "packs", "base-physics", "formulas", "fly.json")
FLY_FLOW = os.path.join(ROOT, "packs", "base-physics", "flows", "small-flight.json")
LEI06 = "Leishman, J. G. 2006, Principles of Helicopter Aerodynamics, 2nd edition, Cambridge University Press, chapters 2, 3 and 5: the momentum of the air a rotor drives down, the lift of its blades, and forward flight. https://www.cambridge.org/9780521858601"
ELL84 = "Ellington, C. P. 1984, The aerodynamics of hovering insect flight. V. A vortex theory, Philosophical Transactions of the Royal Society B 305, 115: beating wings hold a body up as a disc that drives air down does. https://doi.org/10.1098/rstb.1984.0053"
KON24 = "Koning, W. J. F. 2024, Mars Helicopter Ingenuity Rotor Geometry, NASA/TM-20240001510: its rotors' size. https://rotorcraft.arc.nasa.gov/Publications/files/NASA-TM-20240001510.pdf"
LEI_SRC = {"text": "Leishman 2006, Principles of Helicopter Aerodynamics, 2nd edition", "url": "https://www.cambridge.org/9780521858601", "where": "chapters 2, 3 and 5"}


def lift(m, g, r, p, S, A, V, k, C, P, F, J, G=1.3, M=0.85):
    W = m * g
    u = min(V, M * math.sqrt(G * p / max(1e-9, r)))
    q = 2 * max(1e-9, r) * max(1e-6, A)
    L = min(r * S * k * u * u * C / 2, q * (P * F / q) ** (2 / 3)) + J
    R = max(0.0, W - J)
    return {"W": W, "u": u, "L": L, "H": R * math.sqrt(R / q) / F}


COPTER = dict(m=8000.0, g=9.81, r=1.225, p=1.0e5, S=17.3, A=210.0, V=221.0, k=1 / 3, C=0.85, P=2.8e6, F=0.72, J=0.0)
INGENUITY = dict(m=1.8, g=3.71, r=0.017, p=650.0, S=0.17, A=1.15, V=160.0, k=1 / 3, C=0.7, P=350.0, F=0.45, J=0.0)
PACK = dict(m=210.0, g=1.62, r=0.0, p=0.0, S=0.0, A=0.0, V=0.0, k=1 / 3, C=0.0, P=0.0, F=0.7, J=1200.0)
fly_atoms = [atom(
    "sse.fly.lift_and_hover",
    [("vehicle_mass", "m"), ("gravity", "g"), ("air_density", "r"), ("air_pressure", "p"), ("blade_area", "S"), ("disc_area", "A"), ("tip_speed", "V"), ("sweep_share", "k"), ("lift_coefficient", "C"), ("flight_power", "P"), ("figure_of_merit", "F"), ("jet_thrust", "J")],
    [("weight", "W"), ("tip_speed_here", "u"), ("most_lift", "L"), ("hover_power", "H")],
    [par("heat_ratio", "G", 1.3, [1.05, 1.67], "How stiffly this air springs back when it is squeezed: 1.4 for air like ours, 1.3 for carbon dioxide or methane, 1.67 for helium."),
     par("tip_mach", "M", 0.85, [0.5, 1.0], "How near the speed of sound a blade's tip may go before the air tears off it.")],
    [LEI06, ELL84, KON24],
    "L = min(½ρ S k u² C_L, (P F √(2ρA))^⅔) + J, P_hover = (W − J)^(3/2)/(F √(2ρA))",
    "What a small craft's blades, wings and jets can hold up in this air, and the power it takes to hover",
    "W = m * g\nu = min(V, M * sqrt(G * p / max(a, r)))\nq = 2 * max(a, r) * max(d, A)\ny = (P * F / q) ^ (1 / 3)\nL = min(r * S * k * u * u * C / 2, q * y * y) + J\nR = max(0, W - J)\nH = R * sqrt(R / q) / F",
    {"m": port("fly.vehicle_mass", "kg", "mass of the craft and all it carries"),
     "g": port("fly.gravity", "m s-2", "pull of the world's gravity"),
     "r": port("fly.air_density", "kg m-3", "density of the air it flies in"),
     "p": port("fly.air_pressure", "Pa", "pressure of that air"),
     "S": port("fly.blade_area", "m2", "size of its blades or wings, all together"),
     "A": port("fly.disc_area", "m2", "size of the ring of air they sweep"),
     "V": port("fly.tip_speed", "m s-1", "fastest their tips are driven"),
     "k": port("fly.sweep_share", "1", "mean of the air's speed squared along a blade, over that at its tip: a third for one that turns, a sixth for a wing that beats"),
     "C": port("fly.lift_coefficient", "1", "most lift a blade makes, over the air's push on it"),
     "P": port("fly.flight_power", "W", "power its engines or motors give the blades"),
     "F": port("fly.figure_of_merit", "1", "share of that power that goes into holding it up"),
     "J": port("fly.jet_thrust", "N", "push of its jets, all together"),
     "G": port("fly.heat_ratio", "1", "how stiffly this air springs back when squeezed"),
     "M": port("fly.tip_mach", "1", "most of the speed of sound a tip may reach"),
     "a": port("model.least_air_density", "kg m-3", "floor that keeps the sums finite with no air"),
     "d": port("model.least_disc", "m2", "floor for a craft with no blades")},
    {"W": port("fly.weight", "N", "what must be held up"),
     "u": port("fly.tip_speed_here", "m s-1", "how fast its tips can go in this air"),
     "L": port("fly.most_lift", "N", "most it can hold up"),
     "H": port("fly.hover_power", "W", "power it takes to hang still")},
    LEI_SRC,
    "A helicopter stays up by throwing air down. Thin air needs big fast blades, and no air at all gives them nothing to throw, so on the Moon only a jet will do.",
    "Blade element theory gives the most lift, momentum theory the power: an ideal disc needs W^(3/2)/√(2ρA), and a real one that over its figure of merit. Beating wings are taken as the disc they sweep, with the mean square of a sine for their speed (Ellington 1984). The air's own buoyancy, the ground's cushion and the height's thinner air are left out.",
    [dict(v, **lift(**v)) for v in (COPTER, INGENUITY, PACK)],
    {"a": {"value": 1e-9, "grade": "assumed", "source": "guard: far below what the thinnest air does"},
     "d": {"value": 1e-6, "grade": "assumed", "source": "guard: a craft with no blades sweeps nothing"}})]


def level(W, L, r, D, P, F, H, J, N, e, s=0.45):
    X = math.sqrt(max(0.0, L * L - W * W))
    k = max(1e-9, r * D / 2)
    return {"v": min(N, math.sqrt(X / k), ((s * P + J * N) / k) ** (1 / 3)),
            "A": X / W, "c": min(N / 2, (max(0.0, P - H) * F + J * N / 2) / W), "Q": min(W, J) / max(1.0, e)}


def after(v, D, N, e):
    q = lift(**v)
    x = dict(W=q["W"], L=q["L"], r=v["r"], D=D, P=v["P"], F=v["F"], H=q["H"], J=v["J"], N=N, e=e)
    return dict(x, **level(**x))


fly_atoms.append(atom(
    "sse.fly.level_flight",
    [("weight", "W"), ("most_lift", "L"), ("air_density", "r"), ("drag_area", "D"), ("flight_power", "P"), ("figure_of_merit", "F"), ("hover_power", "H"), ("jet_thrust", "J"), ("steady_speed", "N"), ("exhaust_speed", "e")],
    [("top_speed", "v"), ("level_push", "A"), ("climb_speed", "c"), ("jet_burn", "Q")],
    [par("power_against_air", "s", 0.45, [0.2, 0.7], "How much of its power is left at top speed to push the air aside, after holding it up and turning its blades.")],
    [LEI06],
    "v = min(v_steady, [√(L² − W²)/½ρD]^½, [(sP + J v_steady)/½ρD]^⅓)",
    "How fast a small craft flies and climbs, how hard it can push level, and what its jets burn",
    "X = sqrt(max(0, L * L - W * W))\nk = max(a, r * D / 2)\nv = min(N, min(sqrt(X / k), ((s * P + J * N) / k) ^ (1 / 3)))\nA = X / W\nc = min(N / 2, (max(0, P - H) * F + J * N / 2) / W)\nQ = min(W, J) / max(b, e)",
    {"W": port("fly.weight", "N", "what must be held up"),
     "L": port("fly.most_lift", "N", "most it can hold up"),
     "r": port("fly.air_density", "kg m-3", "density of the air it flies in"),
     "D": port("fly.drag_area", "m2", "size of a flat plate the air would hold back as hard as it"),
     "P": port("fly.flight_power", "W", "power its engines or motors give the blades"),
     "F": port("fly.figure_of_merit", "1", "share of that power that goes into holding it up"),
     "H": port("fly.hover_power", "W", "power it takes to hang still"),
     "J": port("fly.jet_thrust", "N", "push of its jets, all together"),
     "N": port("fly.steady_speed", "m s-1", "fastest it can be flown and kept steady"),
     "e": port("fly.exhaust_speed", "m s-1", "speed its jets throw what they burn"),
     "s": port("fly.power_against_air", "1", "share of its power left to push the air aside at top speed"),
     "a": port("model.least_air_hold", "kg m-1", "floor that keeps the root finite with no air"),
     "b": port("model.least_exhaust", "m s-1", "floor for a craft with no jets")},
    {"v": port("fly.top_speed", "m s-1", "fastest it goes on the level"),
     "A": port("fly.level_push", "1", "how hard it can push level while it holds itself up, over its weight"),
     "c": port("fly.climb_speed", "m s-1", "fastest it climbs"),
     "Q": port("fly.jet_burn", "kg s-1", "what its jets burn to hold it up")},
    LEI_SRC,
    "To go forward a small craft leans, and spends some of its lift on pushing. What is left after holding itself up is all the hurry it has.",
    "Lift leaned over until its upright part equals the weight leaves √(L² − W²) to push level. At top speed the parasite drag of a helicopter takes a little under half its power, the blades and the lift the rest. With no air only its handling limits it.",
    [after(v, D, N, e) for v, D, N, e in ((COPTER, 3.3, 82.0, 0.0), (INGENUITY, 0.03, 10.0, 0.0), (PACK, 1.0, 20.0, 2900.0))],
    {"a": {"value": 1e-9, "grade": "assumed", "source": "guard: far below what the thinnest air does"},
     "b": {"value": 1.0, "grade": "assumed", "source": "guard: a craft with no jets burns nothing in them"}}))

fly = {"format": "sse.formulas/1", "family": "fly",
       "about": "Physics blocks whose maths is a formula: a small craft held up by turning blades, beating wings or jets (track GV). The craft's figures come from its own design, and the gravity and the air from the world it flies in; the flow sse.base.small-flight joins them.",
       "atoms": fly_atoms}


def joined(id_, hook, nodes, all_atoms, tests):
    """A flow of blocks one after another: every input by the block and port it feeds; what two blocks share is wired to both."""
    of = {a["id"]: a for a in all_atoms}
    made, inputs, wires, publishes = {}, {}, [], []
    for node, block in nodes:
        a = of[block]
        for i in a["inputs"]:
            kind = a["equation"]["inputs"][i["letter"]]["kind"]
            if kind not in made:
                inputs.setdefault(i["port"], kind)
            wires.append({"from": made.get(kind, f"in.{i['port']}"), "to": f"{node}.{i['port']}"})
        for o in a["outputs"]:
            kind = a["equation"]["outputs"][o["letter"]]["kind"]
            made[kind] = f"{node}.{o['port']}"
            publishes.append({"kind": kind, "from": made[kind]})
    return {"format": "sse.flow/1", "id": id_, "version": "0.1.0", "hook": hook, "starts": ["picture.drawn"],
            "inputs": [{"name": n, "kind": k} for n, k in inputs.items()],
            "nodes": [{"id": n, "atom": b} for n, b in nodes], "wires": wires, "publishes": publishes, "tests": tests}


def fly_in(v, D, N, e):
    units = {"m": ("vehicle_mass", "kg"), "g": ("gravity", "m_s2"), "r": ("air_density", "kg_m3"), "p": ("air_pressure", "pa"), "S": ("blade_area", "m2"), "A": ("disc_area", "m2"), "V": ("tip_speed", "m_s"), "k": ("sweep_share", "one"), "C": ("lift_coefficient", "one"), "P": ("flight_power", "w"), "F": ("figure_of_merit", "one"), "J": ("jet_thrust", "n")}
    out = {units[x][0]: {"value": y, "unit": units[x][1]} for x, y in v.items()}
    return dict(out, drag_area={"value": D, "unit": "m2"}, steady_speed={"value": N, "unit": "m_s"}, exhaust_speed={"value": e, "unit": "m_s"})

NODES = [("sink", "sse.drive.wheel_sinkage"), ("grip", "sse.drive.wheel_grip"), ("limits", "sse.drive.slope_and_turn"), ("speed", "sse.drive.top_speed")]
flow = joined("sse.base.ground-drive", "vehicle.drive", NODES, atoms,
              [{"name": "Apollo's rover with its crew on the Moon's soil: a rut of a centimetre or two, and slopes of 20 to 23 degrees climbed (NASA TR R-401)",
                   "inputs": {n: {"value": v, "unit": u} for n, v, u in (
                       ("vehicle_mass", 650.0, "kg"), ("gravity", 1.62, "m_s2"), ("wheel_count", 4.0, "one"), ("wheel_width", 0.813, "m"), ("tread_width", 0.229, "m"),
                       ("sink_cohesive", 1400.0, "n_m"), ("sink_frictional", 8.2e5, "pa"), ("sink_exponent", 1.0, "one"), ("ground_cohesion", 170.0, "pa"), ("ground_friction", 0.7, "one"),
                       ("shear_slide", 0.0178, "m"), ("tyre_loss", 0.02, "one"), ("track_width", 1.83, "m"), ("weight_height", 0.6, "m"), ("wheel_power", 186.0, "w"),
                       ("drive_efficiency", 0.8, "one"), ("geared_speed", 3.9, "m_s"), ("air_density", 0.0, "kg_m3"), ("face_area", 2.0, "m2"))},
                   "expect": {"drive.sinkage": {"value": 0.015, "unit": "m", "tol": 0.35}, "drive.steepest_climb": {"value": 0.394, "unit": "one", "tol": 0.08}, "drive.top_speed": {"value": 3.9, "unit": "m_s", "tol": 0.001}}}])
fly_flow = joined("sse.base.small-flight", "vehicle.fly", [("lift", "sse.fly.lift_and_hover"), ("level", "sse.fly.level_flight")], fly_atoms, [
    {"name": "A ten-seat helicopter of 8 tonnes on Earth: it lifts 12 to 14 tonnes, hovers on half its 2.8 MW, and does 70 to 80 m/s",
     "inputs": fly_in(COPTER, 3.3, 82.0, 0.0),
     "expect": {"fly.most_lift": {"value": 1.28e5, "unit": "n", "tol": 4e3}, "fly.hover_power": {"value": 1.36e6, "unit": "w", "tol": 5e4}, "fly.top_speed": {"value": 77.0, "unit": "m_s", "tol": 6.0}}},
    {"name": "Ingenuity on Mars: its 1.8 kg is close to all its blades can hold up",
     "inputs": fly_in(INGENUITY, 0.03, 10.0, 0.0),
     "expect": {"fly.most_lift": {"value": 8.6, "unit": "n", "tol": 0.4}, "fly.hover_power": {"value": 194.0, "unit": "w", "tol": 8.0}}},
    {"name": "The same ten-seat helicopter with no air: nothing holds it up",
     "inputs": fly_in(dict(COPTER, g=1.62, r=0.0, p=0.0), 3.3, 82.0, 0.0),
     "expect": {"fly.most_lift": {"value": 0.0, "unit": "n", "tol": 0.1}}},
])

for path, doc, indent in ((OUT, d, 1), (FLOW, flow, 2), (FLY, fly, 1), (FLY_FLOW, fly_flow, 2)):
    text = json.dumps(doc, indent=indent, ensure_ascii=False) + "\n"
    if "--check" in sys.argv:
        with open(path, encoding="utf-8") as f:
            if f.read() != text:
                sys.exit(f"{os.path.basename(path)} is stale: run python3 scripts/build-drive-blocks.py")
    else:
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)
