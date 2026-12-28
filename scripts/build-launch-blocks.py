"""Write packs/base-physics/formulas/launch.json: the blocks that fly a rocket
from its pad to orbit (track LP, "a real climb"). The kernel
(crates/sse-nav/src/ascent.rs) runs them step by step: how hard an engine
pushes in the air it is in, what the air does to the rocket, how its motion
changes, where it must point to reach its orbit, the orbit it has reached,
and how wide its jet opens as the air thins.
Run: python3 scripts/build-launch-blocks.py (--check says whether it is stale)"""
import json
import math
import os
import sys

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "packs", "base-physics", "formulas", "launch.json")

SB17 = "Sutton, G. P. and Biblarz, O. 2017, Rocket Propulsion Elements, 9th edition, Wiley, chapters 2 to 4: thrust with the outside air's pressure on the nozzle, and the flight of a rocket. https://www.wiley.com/en-us/Rocket+Propulsion+Elements%2C+9th+Edition-p-9781118753651"
FLE12 = "Fleeman, E. L. 2012, Missile Design and System Engineering, AIAA Education Series, chapter 2: first estimates of a body's drag at no angle to the air, as the sum of nose wave, skin friction and base. doi:10.2514/4.869082"
AND16 = "Anderson, J. D. 2016, Introduction to Flight, 8th edition, McGraw-Hill, chapters 4 and 8: dynamic pressure, Mach number, and motion over a round world. https://www.mheducation.com/highered/product/introduction-flight-anderson.html"
CUR14 = "Curtis, H. D. 2014, Orbital Mechanics for Engineering Students, 3rd edition, Butterworth-Heinemann, chapters 2 and 11: the orbit from one place and speed, and the equations of a gravity turn. doi:10.1016/C2011-0-69685-1"
BAT99 = "Battin, R. H. 1999, An Introduction to the Mathematics and Methods of Astrodynamics, revised edition, AIAA Education Series, chapter 11: guidance to a wanted place and speed in the time left. doi:10.2514/4.861543"
TAM95 = "Tam, C. K. W. 1995, Annual Review of Fluid Mechanics 27, 17: supersonic jet noise; the diameter and Mach number of a jet once it has fully widened. doi:10.1146/annurev.fl.27.010195.000313"
AMES53 = "Ames Research Staff 1953, Equations, Tables, and Charts for Compressible Flow, NACA Report 1135: the Prandtl-Meyer turning angle. https://ntrs.nasa.gov/citations/19930091059"


def inp(p, l):
    return {"port": p, "letter": l}


def par(p, l, d, r, desc):
    return {"param": p, "letter": l, "default": d, "range": r, "description": desc}


def port(kind, unit, name):
    return {"kind": kind, "unit": unit, "name": name}


def atom(id_, ins, outs, params, refs, shown, name, formula, inputs, outputs, source, curious, science, examples, constants=None):
    a = {"id": id_, "version": "1.0.0", "cost": "trivial",
         "inputs": [inp(p, l) for p, l in ins],
         "outputs": [inp(p, l) for p, l in outs]}
    if params:
        a["params"] = params
    a.update({"references": refs, "shown": shown,
              "equation": {"name": name, "formula": formula, "inputs": inputs, "outputs": outputs,
                           "source": source, "explain": {"curious": curious, "science": science},
                           "examples": [dict(e, tolerance=1e-6) for e in examples]}})
    if constants:
        a["constants"] = constants
    return a


SB_SRC = {"text": "Sutton and Biblarz 2017, Rocket Propulsion Elements", "url": "https://www.wiley.com/en-us/Rocket+Propulsion+Elements%2C+9th+Edition-p-9781118753651", "where": "section 2.2, thrust"}
FLE_SRC = {"text": "Fleeman 2012, Missile Design and System Engineering", "doi": "10.2514/4.869082", "where": "chapter 2, body drag"}
AND_SRC = {"text": "Anderson 2016, Introduction to Flight", "url": "https://www.mheducation.com/highered/product/introduction-flight-anderson.html", "where": "chapter 4"}
CUR_SRC = {"text": "Curtis 2014, Orbital Mechanics for Engineering Students", "doi": "10.1016/C2011-0-69685-1", "where": "chapters 2 and 11"}
BAT_SRC = {"text": "Battin 1999, Mathematics and Methods of Astrodynamics", "doi": "10.2514/4.861543", "where": "chapter 11"}
TAM_SRC = {"text": "Tam 1995, Annual Review of Fluid Mechanics 27, 17", "doi": "10.1146/annurev.fl.27.010195.000313", "where": "the fully expanded jet"}

atoms = []

# 1. Thrust in the air it is in.
P0 = 101325.0
# A round figure for the worked examples: an example is no place to keep a second copy of a real one.
P_EX = 1.0e5


def thrust(V, S, p):
    return max(0.0, V - (V - S) * p / P0)


atoms.append(atom(
    "sse.launch.thrust_in_air",
    [("vacuum_thrust", "V"), ("ground_thrust", "S"), ("air_pressure", "p")],
    [("thrust", "F")],
    [],
    [SB17],
    "F = F_vac − (F_vac − F_ground) p/p₀",
    "How hard a rocket engine pushes in the air around it",
    "F = max(0, V - (V - S) * p / p0)",
    {"V": port("ship.thrust", "N", "thrust with no air"),
     "S": port("ship.thrust", "N", "thrust on the test stand"),
     "p": port("launch.air_pressure", "Pa", "pressure of the air around the nozzle"),
     "p0": port("constant.atm", "Pa", "one standard atmosphere, the air engines are tested in")},
    {"F": port("ship.thrust", "N", "thrust in this air")},
    SB_SRC,
    "Air presses back on the mouth of a rocket's nozzle. As the rocket climbs that push fades, so the same engine gets stronger. On a world with very thick air it may not push at all.",
    "The momentum of the jet and the pressure at its exit are the engine's own; only −p A_exit depends on the air. The ground thrust is the one quoted at one atmosphere. The two quoted thrusts give A_exit, so the thrust is a straight line in p. A nozzle in air far thicker than it was made for pulls away from its walls and does a little better than this; that is left out, and the thrust stops at zero.",
    [dict(V=V, S=S, p=p, F=thrust(V, S, p)) for V, S, p in ((7.72e6, 6.72e6, P_EX), (7.72e6, 6.72e6, 25000.0), (1.03e6, 4.9e5, 9.2e6), (1.03e6, 1.03e6, 0.0))],
    {"p0": "sheet/atm"}))


# 1b. How fast sound goes, for the Mach number.
R = 8.31446261815324


def sound(T, M, c):
    return math.sqrt(c / (c - R / M) * R * T / M)


atoms.append(atom(
    "sse.launch.sound_speed",
    [("temperature", "T"), ("molar_mass", "M"), ("heat_capacity", "c")],
    [("sound_speed", "a")],
    [],
    [AND16],
    "a = √(γ R T/M), γ = c_p/(c_p − R/M)",
    "How fast sound goes in the air a rocket climbs through",
    "s = R / M\na = if c <= s then 0 else sqrt(c / (c - s) * s * T)",
    {"T": port("atmosphere.temperature", "K", "temperature of the air"),
     "M": port("material.molar_mass", "kg mol-1", "mean molar mass of the air"),
     "c": port("launch.air_heat_capacity", "J kg-1 K-1", "heat to warm a kilogram of the air by one kelvin at steady pressure"),
     "R": port("constant.R_gas", "J mol-1 K-1", "the gas constant")},
    {"a": port("sound.speed", "m s-1", "speed of sound there")},
    AND_SRC,
    "Sound goes faster in warm light air and slower in cold heavy air. A rocket passing that speed makes a bang.",
    "An ideal gas with steady heat capacities, for the Mach number of a climb. What each gas's molecules hold back at each pitch is the sound blocks' work, not needed here.",
    [dict(T=T, M=M, c=c, a=sound(T, M, c)) for T, M, c in ((290.0, 0.029, 1000.0), (210.0, 0.0434, 735.0), (94.0, 0.0278, 1044.0))],
    {"R": "sheet/R_gas"}))


# 2. What the air does: push, Mach number, heating.
atoms.append(atom(
    "sse.launch.air_push",
    [("air_density", "rho"), ("air_speed", "v"), ("sound_speed", "a")],
    [("dynamic_pressure", "q"), ("mach", "M"), ("free_heating", "H")],
    [],
    [AND16],
    "q = ½ ρ v², M = v/a, H = ½ ρ v³",
    "How hard the air pushes on something flying through it",
    "q = rho * v * v / 2\nM = if a <= 0 then 0 else v / a\nH = q * v",
    {"rho": port("air.density", "kg m-3", "density of the air"),
     "v": port("launch.air_speed", "m s-1", "speed through the air"),
     "a": port("sound.speed", "m s-1", "speed of sound there")},
    {"q": port("launch.dynamic_pressure", "Pa", "push of the air on each square metre met head on"),
     "M": port("launch.mach", "1", "speed over the speed of sound"),
     "H": port("launch.free_heating", "W m-2", "energy the air brings to each square metre met head on")},
    AND_SRC,
    "The push of the air grows with speed but fades as the air thins. A climbing rocket feels it most a minute or so after it leaves, and then it is through the worst.",
    "The dynamic pressure, the Mach number, and the flow of kinetic energy on a face. High up, where molecules strike one at a time, all of that energy reaches the skin; it is the usual test for when a nose cone can be dropped (about 1135 W/m²).",
    [dict(rho=r, v=v, a=a, q=r * v * v / 2, M=(v / a if a else 0.0), H=r * v ** 3 / 2) for r, v, a in ((0.24, 540.0, 295.0), (1.2, 100.0, 340.0), (0.0, 1700.0, 0.0))]))


# 3. The drag coefficient of a slender body.
FR, BA, B0, B2, W1, W2, WN, WP, M1, M2 = 0.0906, 0.25, 0.12, 0.13, 1.59, 1.83, 0.5, 1.69, 0.8, 1.2


def shape(a, b, l, d):
    return math.exp(WP * math.log(math.atan2(WN * (b - a), l))) * (b * b - a * a) / (d * d)


atoms.append(atom(
    "sse.launch.nose_shape",
    [("narrow_width", "a"), ("wide_width", "b"), ("taper_length", "l"), ("body_width", "d")],
    [("nose_shape", "N")],
    [par("nose_half", "i", WN, [0.1, 1.0], "half a width"),
     par("nose_power", "j", WP, [1.0, 2.5], "how fast a sharper taper cuts the wave")],
    [FLE12],
    "N = atan(½ (b − a)/l)^1.69 (b² − a²)/d²",
    "How much of a shock wave a rocket's taper makes",
    "N = exp(j * ln(atan2(i * (b - a), l))) * (b * b - a * a) / (d * d)",
    {"a": port("launch.body_width", "m", "width where the taper begins, 0 at a point"),
     "b": port("launch.body_width", "m", "width where the taper ends"),
     "l": port("launch.body_length", "m", "length of the taper"),
     "d": port("launch.body_width", "m", "greatest width of the rocket"),
     "i": port("model.nose_half", "1", "half a width"),
     "j": port("model.nose_power", "1", "how fast a sharper taper cuts the wave")},
    {"N": port("launch.nose_shape", "1", "this taper's share of the nose wave")},
    FLE_SRC,
    "A rocket meets the air with every place it grows wider, not only its tip. A gentle taper slips through. A blunt one shoves.",
    "The nose term of a first drag estimate reads the half-angle of the nose. A rocket made of stages widens in several places, so the term is taken for each taper at its own half-angle and shared by the face it adds. The tapers are taken as strangers to each other: one in the wake of another truly feels a little less.",
    [dict(a=a, b=b, l=l, d=d, i=WN, j=WP, N=shape(a, b, l, d)) for a, b, l, d in ((0.0, 3.9, 3.4, 10.06), (6.6, 10.06, 5.6, 10.06), (0.0, 3.7, 9.0, 3.7))]))


def drag(M, q, l, d, n, f):
    fric = 0.0 if q <= 0 or M <= 0 else FR * l / d * math.exp(math.log(M / (q * l)) / 5)
    base = (BA / M if M > 1 else B0 + B2 * M * M) * (1 - f)
    s = min(1.0, max(0.0, (M - M1) / (M2 - M1)))
    s = s * s * (3 - 2 * s)
    X = max(M, M2)
    wave = s * (W1 + W2 / X ** 2) * n
    return fric + base + wave


atoms.append(atom(
    "sse.launch.rocket_drag",
    [("mach", "M"), ("dynamic_pressure", "q"), ("body_length", "l"), ("body_width", "d"), ("nose_shape", "n"), ("base_filled", "f")],
    [("drag_coefficient", "C")],
    [par("friction", "k", FR, [0.0, 0.5], "skin friction of a rough, fully stirred skin (0.053 with q in lb/ft² and length in ft)"),
     par("friction_scale", "z", 1.0, [1e-3, 1e3], "push times length the friction is quoted at, N/m"),
     par("base_fast", "b", BA, [0.0, 1.0], "base drag above the speed of sound, times the Mach number"),
     par("base_slow", "c", B0, [0.0, 1.0], "base drag at low speed"),
     par("base_rise", "e", B2, [0.0, 1.0], "rise of the base drag towards the speed of sound"),
     par("wave_strong", "g", W1, [0.0, 5.0], "nose wave drag at high Mach number"),
     par("wave_near", "h", W2, [0.0, 5.0], "extra nose wave drag near the speed of sound"),
     par("wave_begins", "r", M1, [0.5, 1.0], "Mach number the nose wave begins at"),
     par("wave_full", "s", M2, [1.0, 2.0], "Mach number the nose wave is whole at")],
    [FLE12],
    "C_D = friction (l/d)(M/(q l))^0.2 + base (1 − f) + (1.59 + 1.83/M²) N",
    "How much the air drags on a rocket's body",
    "F = if q <= 0 or M <= 0 then 0 else k * l / d * exp(ln(M * z / (q * l)) / 5)\nB = (if M > 1 then b / M else c + e * M * M) * (1 - f)\nx = clamp((M - r) / (s - r), 0, 1)\nX = max(M, s)\nW = x * x * (3 - 2 * x) * (g + h / (X * X)) * n\nC = F + B + W",
    {"M": port("launch.mach", "1", "speed over the speed of sound"),
     "q": port("launch.dynamic_pressure", "Pa", "push of the air on each square metre"),
     "l": port("launch.body_length", "m", "length of the rocket"),
     "d": port("launch.body_width", "m", "width of the rocket"),
     "n": port("launch.nose_shape", "1", "its tapers' shares of the nose wave, added"),
     "f": port("launch.base_filled", "1", "share of the base that burning engines fill"),
     "k": port("model.friction", "1", "skin friction"),
     "z": port("model.friction_scale", "N m-1", "push times length the friction is quoted at"),
     "b": port("model.base_fast", "1", "base drag above the speed of sound"),
     "c": port("model.base_slow", "1", "base drag at low speed"),
     "e": port("model.base_rise", "1", "rise of the base drag"),
     "g": port("model.wave_strong", "1", "nose wave at high Mach number"),
     "h": port("model.wave_near", "1", "extra nose wave near the speed of sound"),
     "r": port("model.wave_begins", "1", "Mach number the wave begins at"),
     "s": port("model.wave_full", "1", "Mach number the wave is whole at")},
    {"C": port("launch.drag_coefficient", "1", "drag over the air's push on the body's face")},
    FLE_SRC,
    "A long thin rocket slips through the air. Its skin rubs, its blunt tail pulls, and past the speed of sound its nose pushes a shock wave ahead of it. Burning engines fill the tail and take most of that pull away.",
    "First-estimate sums for a round body with no angle to the air. The friction term is dimensional; its constant here takes SI units. The nose term holds above the speed of sound, so it is brought in smoothly between the two Mach numbers given: that blend is ours. Fins, fairings and pipes on the outside are not counted, so a real rocket drags somewhat more.",
    [dict(M=M, q=q, l=l, d=d, n=n, f=f, k=FR, z=1.0, b=BA, c=B0, e=B2, g=W1, h=W2, r=M1, s=M2, C=drag(M, q, l, d, n, f))
     for M, q, l, d, n, f in ((0.5, 1e4, 110.6, 10.1, 0.13, 0.7), (1.0, 2.5e4, 110.6, 10.1, 0.13, 0.7), (2.0, 3.5e4, 110.6, 10.1, 0.13, 0.7), (0.0, 0.0, 30.0, 3.0, 0.1, 0.0))]))


# 4. How the motion changes.
def rates(a, t, D, y, g, R, h, u, w):
    r = R + h
    return (a * math.cos(t) - D * math.cos(y) - u * w / r,
            a * math.sin(t) - D * math.sin(y) - g * (R / r) ** 2 + u * u / r,
            u * R / r)


atoms.append(atom(
    "sse.launch.climb_rates",
    [("push", "a"), ("pitch", "t"), ("drag_slowing", "D"), ("air_path", "y"), ("gravity", "g"), ("world_radius", "R"), ("height", "h"), ("along_speed", "u"), ("climb_speed", "w")],
    [("along_change", "x"), ("climb_change", "z"), ("ground_speed", "s")],
    [],
    [CUR14, SB17],
    "du/dt = a cos θ − D cos γ − u w/r, dw/dt = a sin θ − D sin γ − g (R/r)² + u²/r",
    "How a climbing rocket's speed changes",
    "r = R + h\nx = a * cos(t) - D * cos(y) - u * w / r\nz = a * sin(t) - D * sin(y) - g * (R / r) * (R / r) + u * u / r\ns = u * R / r",
    {"a": port("launch.push", "m s-2", "thrust over the rocket's mass"),
     "t": port("launch.pitch", "1", "how far the thrust points above level, radians"),
     "D": port("launch.drag_slowing", "m s-2", "drag over the rocket's mass"),
     "y": port("launch.air_path", "1", "how far its way through the air points above level, radians"),
     "g": port("launch.gravity", "m s-2", "pull of gravity at the reference radius"),
     "R": port("launch.world_radius", "m", "the world's radius"),
     "h": port("flight.height", "m", "height above the reference radius"),
     "u": port("launch.along_speed", "m s-1", "level speed, as seen from the stars"),
     "w": port("launch.climb_speed", "m s-1", "speed upward")},
    {"x": port("launch.along_change", "m s-2", "change of the level speed each second"),
     "z": port("launch.climb_change", "m s-2", "change of the climb each second"),
     "s": port("launch.ground_speed", "m s-1", "how fast the point below moves over an unspinning world")},
    CUR_SRC,
    "A rocket has to fight gravity and gather speed at the same time. The faster it goes sideways, the more the world curves away beneath it, until it needs no push at all to stay up. That is an orbit.",
    "Newton's law in the plane of the climb, in axes that turn with the point below, seen from the stars. The world is a ball; its spin enters through the speed at the pad and through the speed of the air.",
    [dict(zip("atDygRhuwxzs", v + rates(*v))) for v in ((12.0, 1.5, 0.1, 1.55, 9.82, 6.4e6, 500.0, 409.0, 60.0), (20.0, 0.3, 0.0, 0.2, 9.82, 6.4e6, 1.1e5, 4000.0, 500.0), (4.0, 1.2, 0.0, 1.0, 1.62, 1.7e6, 100.0, 5.0, 20.0))]))


# 5. Where to point.
def steer(H, w, T, A, g, R, h, u):
    r = R + h
    need = 6 * H / T ** 2 - 4 * w / T
    s = (need + g * (R / r) ** 2 - u * u / r) / A
    return (min(1.0, max(-1.0, s)),)


atoms.append(atom(
    "sse.launch.steer_to_orbit",
    [("height_to_go", "H"), ("climb_speed", "w"), ("time_to_go", "T"), ("push", "a"), ("gravity", "g"), ("world_radius", "R"), ("height", "h"), ("along_speed", "u")],
    [("pitch_sine", "s")],
    [],
    [BAT99, CUR14],
    "sin θ = (6 ΔH/T² − 4 w/T + g (R/r)² − u²/r) / a",
    "Where a rocket must point to arrive at its orbit",
    "r = R + h\nA = 6 * H / (T * T) - 4 * w / T\ns = clamp((A + g * (R / r) * (R / r) - u * u / r) / a, -1, 1)",
    {"H": port("launch.height_to_go", "m", "height still to climb"),
     "w": port("launch.climb_speed", "m s-1", "speed upward"),
     "T": port("launch.time_to_go", "s", "time left until the engines stop"),
     "a": port("launch.push", "m s-2", "thrust over the rocket's mass"),
     "g": port("launch.gravity", "m s-2", "pull of gravity at the reference radius"),
     "R": port("launch.world_radius", "m", "the world's radius"),
     "h": port("flight.height", "m", "height above the reference radius"),
     "u": port("launch.along_speed", "m s-1", "level speed, as seen from the stars")},
    {"s": port("launch.pitch_sine", "1", "sine of how far the thrust points above level")},
    BAT_SRC,
    "Once it is above the thick air a rocket steers itself. Again and again it asks: with the time I have left, how much must I push upward to be at the right height, no longer climbing, just as I reach orbital speed?",
    "The upward acceleration is taken as a straight line in time, the simplest one that ends at the wanted height with no climb left. Its value now is 6 ΔH/T² − 4 w/T. Gravity less the curve of the path is added, and the thrust carries the sum. Asked anew at every step, so its errors do not build up.",
    [dict(zip("HwTagRhus", v + steer(*v))) for v in ((1.2e5, 900.0, 400.0, 12.0, 9.82, 6.4e6, 7e4, 2700.0), (1000.0, 20.0, 60.0, 7.0, 9.82, 6.4e6, 1.9e5, 7600.0), (1e6, 0.0, 100.0, 5.0, 1.62, 1.7e6, 100.0, 0.0))]))


# 6. The orbit it has reached.
def orbit(r, u, w, G):
    E = (u * u + w * w) / 2 - G / r
    L = r * u
    e = math.sqrt(max(0.0, 1 + 2 * E * L * L / (G * G)))
    p = L * L / G / (1 + e)
    q = L * L / G / (1 - e) if e < 1 else 0.0
    return p, q, math.sqrt(G / r)


atoms.append(atom(
    "sse.launch.orbit_reached",
    [("centre_distance", "r"), ("along_speed", "u"), ("climb_speed", "w"), ("gravity_strength", "G")],
    [("lowest", "p"), ("highest", "q"), ("circular_speed", "c")],
    [],
    [CUR14],
    "e = √(1 + 2 E L²/μ²), r_low = L²/(μ (1 + e)), r_high = L²/(μ (1 − e))",
    "The orbit a craft is in, from where it is and how fast it goes",
    "E = (u * u + w * w) / 2 - G / r\nL = r * u\nm = L * L / G\ne = sqrt(max(0, 1 + 2 * E * m / G))\np = m / (1 + e)\nq = if e < 1 then m / (1 - e) else 0\nc = sqrt(G / r)",
    {"r": port("launch.centre_distance", "m", "distance from the world's centre"),
     "u": port("launch.along_speed", "m s-1", "level speed, as seen from the stars"),
     "w": port("launch.climb_speed", "m s-1", "speed upward"),
     "G": port("launch.gravity_strength", "m3 s-2", "the world's mass times the constant of gravity")},
    {"p": port("launch.lowest", "m", "nearest it comes to the world's centre"),
     "q": port("launch.highest", "m", "farthest it goes from the world's centre; 0 when it never comes back"),
     "c": port("launch.circular_speed", "m s-1", "speed that keeps a circle at this distance")},
    CUR_SRC,
    "Stop the engines and gravity decides the rest. Too slow and the path runs into the ground. Fast enough and it closes on itself, clear of the air: an orbit.",
    "The two constants of an unpowered path are its energy E and its spin L; they give the shape. A lowest point below the ground or in the air is no orbit.",
    [dict(zip("ruwGpqc", v + orbit(*v))) for v in ((6562000.0, 7793.0, 2.0, 4.0e14), (6438000.0, 2620.0, 905.0, 4.0e14), (1752400.0, 2600.0, 0.0, 4.9e12))]))


# 7. How the jet opens.
def pm(M, y):
    k = (y + 1) / (y - 1)
    x = math.sqrt(max(0.0, M * M - 1))
    return math.sqrt(k) * math.atan2(x, math.sqrt(k)) - math.atan2(x, 1)


def jet(F, D, M, y, p):
    A = math.pi * D * D / 4
    P = F / (A * (1 + y * M * M))
    X = 1 + (y - 1) / 2 * M * M
    Y = X * math.exp((y - 1) / y * math.log(max(1e-30, P / p)))
    J = math.sqrt(max(1.0, 2 / (y - 1) * (Y - 1)))
    Y = 1 + (y - 1) / 2 * J * J
    return P, D * math.exp((y + 1) / (4 * (y - 1)) * math.log(Y / X)) * math.sqrt(M / J), pm(J, y) - pm(M, y)


atoms.append(atom(
    "sse.launch.jet_width",
    [("vacuum_thrust", "F"), ("exit_width", "D"), ("exit_mach", "M"), ("exhaust_gamma", "y"), ("air_pressure", "p")],
    [("exit_pressure", "P"), ("jet_width", "W"), ("jet_turn", "T")],
    [],
    [TAM95, AMES53, SB17],
    "D_j/D = [(1 + ½(γ−1) M_j²)/(1 + ½(γ−1) M²)]^((γ+1)/4(γ−1)) √(M/M_j)",
    "How wide a rocket's jet opens in thin air",
    "P = F / (pi * D * D / 4 * (1 + y * M * M))\nX = 1 + (y - 1) / 2 * M * M\nS = X * exp((y - 1) / y * ln(P / p))\nJ = sqrt(max(1, 2 / (y - 1) * (S - 1)))\nY = 1 + (y - 1) / 2 * J * J\nW = D * exp((y + 1) / (4 * (y - 1)) * ln(Y / X)) * sqrt(M / J)\nK = sqrt((y + 1) / (y - 1))\nU = sqrt(J * J - 1)\nV = sqrt(max(0, M * M - 1))\nT = K * atan2(U, K) - atan2(U, 1) - K * atan2(V, K) + atan2(V, 1)",
    {"F": port("ship.thrust", "N", "thrust with no air"),
     "D": port("launch.exit_width", "m", "width of the nozzle's mouth"),
     "M": port("launch.exit_mach", "1", "Mach number of the gas at the nozzle's mouth"),
     "y": port("launch.exhaust_gamma", "1", "ratio of the exhaust's heat capacities"),
     "p": port("launch.air_pressure", "Pa", "pressure of the air around the nozzle")},
    {"P": port("launch.exit_pressure", "Pa", "pressure of the gas at the nozzle's mouth"),
     "W": port("launch.jet_width", "m", "width of the jet once it has opened out"),
     "T": port("launch.jet_turn", "1", "angle the jet's edge turns outward by at the mouth, radians; below zero it is squeezed in")},
    TAM_SRC,
    "Near the ground the air holds a rocket's flame in a tight column. High up nothing holds it, and the flame opens into a huge pale fan, wider than the rocket is long.",
    "The gas at the mouth has a pressure set by the thrust. It widens until it meets the air's, without loss, which gives the fully expanded Mach number and width; the edge first turns by the Prandtl-Meyer angle between the two. The gas is taken as ideal with one γ, and its chemistry as frozen. With no air at all there is no end width; the reader keeps p above zero.",
    [dict(zip("FDMypPWT", v + jet(*v))) for v in ((7.72e6, 3.53, 3.5, 1.2, P_EX), (7.72e6, 3.53, 3.5, 1.2, 5000.0), (7.72e6, 3.53, 3.5, 1.2, 10.0), (1.03e6, 2.0, 4.2, 1.22, 1.0))]))

d = {"format": "sse.formulas/1", "family": "launch",
     "about": "Physics blocks whose maths is a formula: a rocket's climb from its pad to orbit (track LP). The rocket's figures come from its own design and the air and gravity from the world it stands on; crates/sse-nav/src/ascent.rs runs the blocks step by step.",
     "atoms": atoms}
text = json.dumps(d, indent=1, ensure_ascii=False) + "\n"
if "--check" in sys.argv:
    with open(OUT, encoding="utf-8") as f:
        if f.read() != text:
            sys.exit("launch.json is stale: run python3 scripts/build-launch-blocks.py")
else:
    with open(OUT, "w", encoding="utf-8") as f:
        f.write(text)
