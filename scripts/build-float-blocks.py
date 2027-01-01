"""Write packs/base-physics/formulas/float.json: the blocks that say how
anything floats (track FL, "Float and launch craft on water"): a ship, a boat,
a dock or a base, in any liquid. The kernel (crates/sse-nav/src/float.rs) cuts
a hull into slices and runs them: how much of a slice is under the surface,
what the liquid holds up, whether it stands or falls over, how it bobs, how a
wave moves it, how hard the liquid hits what falls into it, and how the liquid
drags on and presses against a rocket leaving it.
Run: python3 scripts/build-float-blocks.py (--check says whether it is stale)"""
import json
import math
import os
import sys

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "packs", "base-physics", "formulas", "float.json")

NEW77 = "Newman, J. N. 1977, Marine Hydrodynamics, MIT Press, chapters 4 and 6: added mass, hydrostatics and the motions of a floating body in waves. https://mitpress.mit.edu/9780262534826/marine-hydrodynamics/"
LAMB32 = "Lamb, H. 1932, Hydrodynamics, 6th edition, Cambridge University Press, articles 102 to 114: the mass of liquid that moves with a disc and an ellipsoid. https://archive.org/details/hydrodynamics00lamb"
KAR29 = "von Karman, T. 1929, The impact on seaplane floats during landing, NACA Technical Note 321: the momentum a float hands to the liquid it meets. https://ntrs.nasa.gov/citations/19930081174"
NR81 = "Newman, J. C. and Raju, I. S. 1981, Engineering Fracture Mechanics 15, 185: a close fit to the complete elliptic integral of the second kind, 1 + 1.464 (b/a)^1.65 for its square. doi:10.1016/0013-7944(81)90116-8"
HOE65 = "Hoerner, S. F. 1965, Fluid-Dynamic Drag, published by the author, chapters 2 and 3: skin friction, and the drag of blunt bodies along the flow. https://archive.org/details/FluidDynamicDragHoerner1965"

NEW_SRC = {"text": "Newman 1977, Marine Hydrodynamics", "url": "https://mitpress.mit.edu/9780262534826/marine-hydrodynamics/", "where": "chapter 6"}
KAR_SRC = {"text": "von Karman 1929, NACA Technical Note 321", "url": "https://ntrs.nasa.gov/citations/19930081174", "where": "the momentum of the float and the liquid moving with it"}
LAMB_SRC = {"text": "Lamb 1932, Hydrodynamics", "url": "https://archive.org/details/hydrodynamics00lamb", "where": "articles 102 to 114"}
HOE_SRC = {"text": "Hoerner 1965, Fluid-Dynamic Drag", "url": "https://archive.org/details/FluidDynamicDragHoerner1965", "where": "chapters 2 and 3"}


def inp(p, l):
    return {"port": p, "letter": l}


def port(kind, unit, name):
    return {"kind": "float." + kind, "unit": unit, "name": name}


atoms = []


def atom(id_, ins, outs, refs, shown, name, formula, ports, source, curious, science, f, examples, models=None):
    """`ports`: letter -> (kind, unit, name) for inputs then outputs. `f`: the same sum in Python, for the worked examples."""
    letters = [l for _, l in ins]
    eqs = []
    for e in examples:
        row = dict(zip(letters, e))
        row.update(zip([l for _, l in outs], f(*e)))
        eqs.append(dict(row, tolerance=1e-6))
    a = {"id": "sse.float." + id_, "version": "1.0.0", "cost": "trivial",
         "inputs": [inp(p, l) for p, l in ins], "outputs": [inp(p, l) for p, l in outs]}
    inputs = {l: port(*ports[l]) for l in letters}
    if models:
        a["models"] = {k: {"value": v, "grade": g, "source": s} for k, (v, g, s, _, _) in models.items()}
        for k, (_, _, _, kind, what) in models.items():
            inputs[k] = {"kind": "model." + kind, "unit": "1", "name": what}
    a.update({"references": refs, "shown": shown,
              "equation": {"name": name, "formula": formula, "inputs": inputs,
                           "outputs": {l: port(*ports[l]) for _, l in outs},
                           "source": source, "explain": {"curious": curious, "science": science}, "examples": eqs}})
    atoms.append(a)


# 1. How much of one slice of a hull is under.
def slice_under(a, b, s, q):
    x = max(-1.0, min(1.0, s / b))
    r = math.sqrt(1 - x * x)
    A = a * b * (math.atan2(r, -x) + x * r)
    M = -2 / 3 * a * b * b * r * r * r
    W = 2 * a * r
    return (A + q * (2 * a * b * (1 + x) - A), M + q * (-a * b * b * (1 - x * x) - M), W + q * ((2 * a if x * x < 1 else 0) - W))


atom("slice_under", [("half_width", "a"), ("half_depth", "b"), ("surface_above_middle", "s"), ("squareness", "q")],
     [("area_under", "A"), ("area_moment", "M"), ("width_at_surface", "W")], [NEW77],
     "A = ab(arccos(−x) + x√(1−x²)), x = s/b",
     "How much of a slice of a hull is under the liquid",
     "x = clamp(s / b, 0 - 1, 1)\nr = sqrt(1 - x * x)\nC = a * b * (atan2(r, 0 - x) + x * r)\nN = 0 - 2 / 3 * a * b * b * r * r * r\nA = C + q * (2 * a * b * (1 + x) - C)\nM = N + q * (0 - a * b * b * (1 - x * x) - N)\nW = 2 * a * r + q * ((if x * x < 1 then 2 * a else 0) - 2 * a * r)",
     {"a": ("half_width", "m", "half the slice's width along the surface"), "b": ("half_depth", "m", "half the slice's depth, across the surface"),
      "s": ("surface_above", "m", "how far the surface is above the slice's middle"), "q": ("squareness", "1", "0 for a round slice, 1 for a square one"),
      "A": ("area_under", "m2", "area of the slice that is under"), "M": ("area_moment", "m3", "that area times how far its middle is above the slice's own"),
      "W": ("surface_width", "m", "width of the slice at the surface")},
     NEW_SRC,
     "Cut a floating hull like a loaf. Each slice has a wet part below the surface, and the wet parts together are what the liquid holds up.",
     "The area of an ellipse, or of a box, below a straight line, and its first moment about the slice's middle. A hull is the sum of its slices; the slice's own tilt against the surface is taken up by the slices' heights.",
     slice_under, [(5.0, 5.0, 0.0, 0.0), (5.0, 2.0, 1.0, 0.0), (5.0, 2.0, 1.0, 1.0), (5.0, 2.0, -3.0, 1.0), (4.0, 4.0, 9.0, 0.0)])

# 2. Archimedes.
def held_up(p, V, m, g):
    return (p * V * g, (p * V - m) * g)


atom("held_up", [("liquid_density", "p"), ("volume_under", "V"), ("mass", "m"), ("gravity", "g")], [("lift", "F"), ("net_lift", "N")], [NEW77],
     "F = ρ g V", "What the liquid holds up", "F = p * V * g\nN = (p * V - m) * g",
     {"p": ("liquid_density", "kg m-3", "density of the liquid"), "V": ("volume_under", "m3", "volume of the hull under the surface"),
      "m": ("mass", "kg", "mass of all that floats"), "g": ("gravity", "m s-2", "pull of the world's gravity"),
      "F": ("lift", "N", "push of the liquid upward"), "N": ("net_lift", "N", "that push less the weight; below zero it sinks deeper")},
     NEW_SRC,
     "A thing floats when it has pushed aside its own weight of liquid. Gravity pulls on both, so a boat sits just as deep on a small moon as on a heavy world. Only what the liquid weighs matters: in Titan's light methane everything sits deeper.",
     "Archimedes' principle: the pressure of a still liquid over the wetted hull sums to the weight of the liquid displaced. The air's own lift is left out; it is under a thousandth of this in air like ours.",
     held_up, [(1000.0, 5.0, 4000.0, 9.8), (450.0, 5.0, 4000.0, 1.35)])

# 3. Does it stand up again.
def stands(I, V, B):
    return (I / V + B,)


atom("stands_up", [("surface_second_moment", "I"), ("volume_under", "V"), ("lift_above_weight", "B")], [("metacentre", "h")], [NEW77],
     "GM = I/V + (KB − KG)", "Whether a floating thing stands up again when it leans", "h = I / V + B",
     {"I": ("second_moment", "m4", "how widely the hull spreads along the surface: each bit of area times its distance from the middle squared"),
      "V": ("volume_under", "m3", "volume of the hull under the surface"), "B": ("lift_above_weight", "m", "how far the middle of the wet part is above the middle of the mass"),
      "h": ("metacentre", "m", "height of its metacentre above the middle of its mass; below zero it falls over")},
     NEW_SRC,
     "A wide raft always rights itself. A tall rocket does so only if its weight hangs below the middle of its wet part, so a rocket that must float upright needs something heavy at its foot.",
     "The metacentric height for small leans. For large leans the kernel sums the slices at each angle instead.",
     stands, [(490.0, 125.0, -1.5), (13700.0, 17700.0, -28.0)])

# 4. The liquid that has to move with it.
C, PW = 1.464, 1.65


def added(p, A, a):
    b = A / (math.pi * a)
    k = min(1.0, b / a)
    return (2 / 3 * p * A * b / math.sqrt(1 + C * k ** PW),)


atom("moves_with_it", [("liquid_density", "p"), ("surface_area", "A"), ("half_length", "a")], [("added_mass", "M")], [LAMB32, NR81],
     "M = ⅔ ρ A b/E(k), b = A/πa", "How much liquid has to move with a hull",
     "b = A / (pi * a)\nk = min(1, b / a)\nM = 2 / 3 * p * A * b / sqrt(1 + c * k ^ w)",
     {"p": ("liquid_density", "kg m-3", "density of the liquid"), "A": ("surface_area", "m2", "area the hull covers at the surface"),
      "a": ("half_length", "m", "half the longer way across that area"), "M": ("added_mass", "kg", "mass of liquid that moves with the hull")},
     LAMB_SRC,
     "Push a plate down into water and some of the water has to go with it. The hull feels that as extra mass, which is why boats bob slowly and why belly flops hurt.",
     "Half of Lamb's added mass for a flat elliptical disc moving face on, since only its lower side is wet; (4/3) ρ a³ for a round one. The elliptic integral is Newman and Raju's fit, within 0.1%. The surface's own give is left out, which holds for quick motions.",
     added, [(1000.0, math.pi * 4, 2.0), (450.0, 30.0, 6.0)],
     {"c": (C, "fitted", NR81, "ellipse_scale", "scale of the fit to the ellipse's integral"), "w": (PW, "fitted", NR81, "ellipse_power", "power of the fit to the ellipse's integral")})

# 5, 6. How it bobs and rocks, left alone.
def bob(m, M, p, g, A):
    return (2 * math.pi * math.sqrt((m + M) / (p * g * A)),)


atom("bob_time", [("mass", "m"), ("added_mass", "M"), ("liquid_density", "p"), ("gravity", "g"), ("surface_area", "A")], [("bob_period", "T")], [NEW77],
     "T = 2π √((m + M)/(ρ g A))", "How long one bob takes", "T = 2 * pi * sqrt((m + M) / (p * g * A))",
     {"m": ("mass", "kg", "mass of all that floats"), "M": ("added_mass", "kg", "mass of liquid that moves with it"), "p": ("liquid_density", "kg m-3", "density of the liquid"),
      "g": ("gravity", "m s-2", "pull of the world's gravity"), "A": ("surface_area", "m2", "area the hull covers at the surface"), "T": ("bob_period", "s", "time for one bob up and down")},
     NEW_SRC,
     "Push a float down and let go, and it bobs at its own pace. A flat raft bobs quickly, a tall spar slowly. On a world with weak gravity everything bobs in slow motion.",
     "A mass on the spring that Archimedes makes: pushed down a metre, a hull gains ρ g A of lift.",
     bob, [(5000.0, 10700.0, 1000.0, 9.8, 12.0), (5000.0, 4800.0, 450.0, 1.35, 12.0)])


def rock(k, h, g, j):
    return (2 * math.pi * k * math.sqrt((1 + j) / (g * h)),)


atom("rock_time", [("spread", "k"), ("metacentre", "h"), ("gravity", "g"), ("added_share", "j")], [("rock_period", "T")], [NEW77],
     "T = 2π k √((1 + j)/(g GM))", "How long one rock takes", "T = 2 * pi * k * sqrt((1 + j) / (g * h))",
     {"k": ("spread", "m", "how far its mass is spread from its middle (radius of gyration)"), "h": ("metacentre", "m", "height of its metacentre above the middle of its mass"),
      "g": ("gravity", "m s-2", "pull of the world's gravity"), "j": ("added_share", "1", "liquid that rocks with it, over its own share"), "T": ("rock_period", "s", "time for one rock over and back")},
     NEW_SRC,
     "A stiff, wide boat snaps upright. A tall one with its weight high up leans slowly and comes back slowly.",
     "A pendulum of the hull's own turning mass on the righting moment m g GM sin θ, for small leans.",
     rock, [(1.5, 1.2, 9.8, 0.2), (45.0, 4.0, 9.8, 0.8)])

# 7. What a wave does to it.
def ride(L, D, l, P, H, R, z):
    k = 2 * math.pi / L
    x = max(0.05, k * l / 2)
    e = math.exp(-k * D)
    f = math.sin(x) / x
    n = 3 * (math.sin(x) - x * math.cos(x)) / (x * x * x)
    u, v = H / P, R / P
    A = e * f / math.sqrt((1 - u * u) ** 2 + (2 * z * u) ** 2)
    B = e * n / math.sqrt((1 - v * v) ** 2 + (2 * z * v) ** 2)
    return (A, math.atan2(2 * z * u, 1 - u * u), B, math.atan2(2 * z * v, 1 - v * v))


atom("rides_wave", [("wave_length", "L"), ("depth_under", "D"), ("hull_length", "l"), ("wave_period", "P"), ("bob_period", "H"), ("rock_period", "R"), ("damping", "z")],
     [("rise_share", "A"), ("rise_lag", "Y"), ("lean_share", "B"), ("lean_lag", "Z")], [NEW77],
     "A = e^(−kD) (sin x/x)/√((1−r²)² + (2ζr)²), x = kl/2, r = T_bob/T_wave", "How a wave lifts and tips what floats on it",
     "k = 2 * pi / L\nx = max(1 / 20, k * l / 2)\ns = sin(x)\ne = exp(0 - k * D)\nu = H / P\nv = R / P\nc = 1 - u * u\nd = 1 - v * v\nA = e * s / x / sqrt(c * c + 4 * z * z * u * u)\nY = atan2(2 * z * u, c)\nB = 3 * e * (s - x * cos(x)) / (x * x * x) / sqrt(d * d + 4 * z * z * v * v)\nZ = atan2(2 * z * v, d)",
     {"L": ("wave_length", "m", "from one crest to the next"), "D": ("depth_under", "m", "how deep the hull sits"), "l": ("hull_length", "m", "the hull's length along the way the wave goes"),
      "P": ("wave_period", "s", "time from one crest to the next"), "H": ("bob_period", "s", "time of the hull's own bob"), "R": ("rock_period", "s", "time of the hull's own rock"),
      "z": ("damping", "1", "how quickly the hull's own bobbing dies away, 1 for no swing at all"),
      "A": ("rise_share", "1", "how far it rises, over the wave's own height"), "Y": ("rise_lag", "1", "how late it rises, radians of the wave"),
      "B": ("lean_share", "1", "how far it leans, over the wave's own slope"), "Z": ("lean_lag", "1", "how late it leans, radians of the wave")},
     NEW_SRC,
     "A cork follows every wave. A long ship spans several and hardly notices. A deep, narrow float reaches down to still liquid, so it stays put while the waves run past it, unless they come at its own pace.",
     "One regular wave on a damped oscillator. The push is the undisturbed wave's own pressure at the hull's foot, e^(−kD), averaged along its length (Froude and Krylov); the hull's bending of the wave is left out, so a hull wider than about a fifth of the wavelength is only roughly right. A sea is the sum over its wave trains. A negative share is one that moves against the wave.",
     ride, [(100.0, 1.0, 5.0, 8.0, 3.0, 4.0, 0.2), (30.0, 40.0, 23.0, 4.4, 14.0, 60.0, 0.1), (20.0, 1.0, 90.0, 3.6, 5.0, 6.0, 0.2)])

# 8. The hit.
def meets(m, v, M, d):
    t = m + M
    return (v * m / t, v * v * m * m * d / (t * t * t))


atom("meets_liquid", [("mass", "m"), ("arrival_speed", "v"), ("added_mass", "M"), ("added_mass_growth", "d")], [("speed_left", "w"), ("slowing", "a")], [KAR29],
     "a = v² m² M′/(m + M)³", "How hard the liquid hits what falls into it", "t = m + M\nw = v * m / t\na = v * v * m * m * d / (t * t * t)",
     {"m": ("mass", "kg", "mass of what falls in"), "v": ("arrival_speed", "m s-1", "how fast it meets the surface"), "M": ("added_mass", "kg", "mass of liquid moving with it by now"),
      "d": ("added_mass_growth", "kg m-1", "how much more joins for each metre deeper"), "w": ("speed_left", "m s-1", "how fast it still goes"), "a": ("slowing", "m s-2", "how hard it is slowed")},
     KAR_SRC,
     "Hit a liquid fast and it cannot get out of the way in time. A flat face stops almost at once; a curved or tilted one slips in and is let down gently. Heavy liquids hit harder than light ones.",
     "The craft's momentum is shared with the liquid that moves with it: m v = (m + M) w, so the slowing is w² M′/(m + M). It holds for the first instants, before gravity, lift and drag matter. The rise of the liquid round the hull, which makes the hit quicker, and the air caught under a flat face, which softens it, are left out.",
     meets, [(5000.0, 9.5, 625.0, 14800.0), (5000.0, 9.5, 280.0, 6600.0)])

# 9. Going through it.
def drag(p, v, A, S, c, f):
    return (0.5 * p * v * v * (c * A + f * S),)


atom("drag_in_liquid", [("liquid_density", "p"), ("speed", "v"), ("face_area", "A"), ("side_area", "S"), ("face_drag", "c"), ("skin_drag", "f")], [("drag", "D")], [HOE65],
     "D = ½ ρ v² (c A + f S)", "How the liquid holds back a hull going through it", "D = p * v * v / 2 * (c * A + f * S)",
     {"p": ("liquid_density", "kg m-3", "density of the liquid"), "v": ("arrival_speed", "m s-1", "how fast it goes"), "A": ("face_area", "m2", "area of the hull seen from ahead"),
      "S": ("side_area", "m2", "area of the wet sides"), "c": ("face_drag", "1", "drag of its face and wake"), "f": ("skin_drag", "1", "drag of the liquid rubbing its sides"), "D": ("drag", "N", "force holding it back")},
     HOE_SRC,
     "Water is 800 times as dense as air, so even a slow rocket feels it. Leaving it is like shedding a heavy coat.",
     "Pressure drag on the frontal area with friction on the wetted sides.",
     drag, [(1000.0, 5.0, 400.0, 6000.0, 0.2, 0.002)])

# 10. An engine below the surface.
def press(p, g, d, a):
    return (a + p * g * d,)


atom("pressure_below", [("liquid_density", "p"), ("gravity", "g"), ("depth", "d"), ("air_pressure", "a")], [("pressure", "P")], [NEW77],
     "p = p_air + ρ g d", "How hard the liquid presses at a depth", "P = a + p * g * d",
     {"p": ("liquid_density", "kg m-3", "density of the liquid"), "g": ("gravity", "m s-2", "pull of the world's gravity"), "d": ("depth", "m", "depth below the surface"),
      "a": ("air_pressure", "Pa", "pressure of the air on the surface"), "P": ("pressure", "Pa", "pressure at that depth")},
     NEW_SRC,
     "Every ten metres down in the sea adds about one more atmosphere. A rocket lit down there has to push its flame out against all of it, so it starts weaker than it would on a pad.",
     "A still liquid of one density. The jet's own bubble soon lowers the pressure at the nozzle, so this is the most it can be.",
     press, [(1000.0, 9.8, 40.0, 100000.0), (450.0, 1.35, 40.0, 147000.0)])

# 11. Leaving it under power.
def leaves(F, p, V, m, M, D, g):
    return (g + (F + (p * V - m) * g - D) / (m + M),)


atom("push_in_liquid", [("thrust", "F"), ("liquid_density", "p"), ("volume_under", "V"), ("mass", "m"), ("added_mass", "M"), ("drag", "D"), ("gravity", "g")], [("push", "P")], [NEW77, LAMB32],
     "P = g + (F + ρ g V − m g − D)/(m + M)", "How hard a rocket is pushed while it is still in the liquid", "P = g + (F + (p * V - m) * g - D) / (m + M)",
     {"F": ("thrust", "N", "thrust of its engines"), "p": ("liquid_density", "kg m-3", "density of the liquid"), "V": ("volume_under", "m3", "volume of the hull under the surface"),
      "m": ("mass", "kg", "mass of all that floats"), "M": ("added_mass", "kg", "mass of liquid that moves with the hull"), "D": ("drag", "N", "force holding it back"),
      "g": ("gravity", "m s-2", "pull of the world's gravity"), "P": ("push", "m s-2", "push it feels, as if there were no liquid round it")},
     NEW_SRC,
     "A rocket lit while it floats has no pad to hold it down: the liquid already carries its whole weight, so the first breath of thrust starts it upward. The help fades as it climbs out.",
     "Thrust, lift, weight and drag on the rocket and the liquid that moves with it, written as the push that would give the same motion in the open. The liquid thrown back by the jet, and the jet's lift on the hull through it, are left out.",
     leaves, [(3.5e8, 1000.0, 18000.0, 1.8e7, 2.0e6, 1.0e6, 9.8), (3.5e8, 1000.0, 0.0, 1.8e7, 0.0, 0.0, 9.8)])

text = json.dumps({"format": "sse.formulas/1", "family": "float",
                   "about": "Physics blocks whose maths is a formula: how anything floats, bobs, falls into and leaves a liquid (track FL). The liquid's density is the data sheet's, the gravity the world's and the hull the craft's own; crates/sse-nav/src/float.rs runs the blocks slice by slice.",
                   "atoms": atoms}, indent=1, ensure_ascii=False) + "\n"
if "--check" in sys.argv:
    with open(OUT, encoding="utf-8") as f:
        if f.read() != text:
            sys.exit("float.json is stale: run python3 scripts/build-float-blocks.py")
else:
    with open(OUT, "w", encoding="utf-8") as f:
        f.write(text)
