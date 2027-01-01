"""Write packs/base-physics/formulas/plane.json: the blocks that say which
plane a moon's orbit keeps to (track MP, "Put every moon in its right place"):
how lopsided a planet's spin makes its pull, and where, between the planet's
equator and its own orbit, the plane lies that a moon at a given distance
circles. The flow packs/base-physics/flows/moon-plane.json runs the second;
crates/sse-kernel/src/orbits.rs places every moon by it.
Run: python3 scripts/build-plane-blocks.py (--check says whether it is stale)"""
import json
import math
import os
import sys

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "packs", "base-physics", "formulas", "plane.json")

TTN09 = "Tremaine, S., Touma, J. and Namouni, F. 2009, Astronomical Journal 137, 3706: Satellite dynamics on the Laplace surface. doi:10.1088/0004-6256/137/3/3706"
MD99 = "Murray, C. D. and Dermott, S. F. 1999, Solar System Dynamics, Cambridge University Press. doi:10.1017/CBO9781139174817"


def inp(p, l):
    return {"port": p, "letter": l}


def port(kind, unit, name):
    return {"kind": kind, "unit": unit, "name": name}


atoms = []


def atom(id_, ins, outs, refs, shown, name, formula, ports, source, curious, science, f, examples):
    """`ports`: letter -> (kind, unit, name). `f`: the same sum in Python, for the worked examples."""
    eqs = []
    for e in examples:
        row = dict(zip([l for _, l in ins], e))
        row.update(zip([l for _, l in outs], f(*e)))
        eqs.append(dict(row, tolerance=1e-6))
    atoms.append({"id": "sse.plane." + id_, "version": "1.0.0", "cost": "trivial",
                  "inputs": [inp(p, l) for p, l in ins], "outputs": [inp(p, l) for p, l in outs],
                  "references": refs, "shown": shown,
                  "equation": {"name": name, "formula": formula,
                               "inputs": {l: port(*ports[l]) for _, l in ins},
                               "outputs": {l: port(*ports[l]) for _, l in outs},
                               "source": source, "explain": {"curious": curious, "science": science}, "examples": eqs}})


# 1. How lopsided its spin makes a world's pull.
def bulge(f, q):
    return (max(0.0, (2 * f - q) / 3),)


atom("bulge", [("flattening", "f"), ("spin_parameter", "q")], [("bulge", "J")], [MD99],
     "J₂ = (2f − q)/3", "How much a spinning world's bulge bends its pull", "J = max(0, (2 * f - q) / 3)",
     {"f": ("shape.flattening", "1", "flattening: how much shorter the pole-to-pole radius is"),
      "q": ("shape.spin_parameter", "1", "spin's pull outward at the equator over gravity's pull in"),
      "J": ("plane.bulge", "1", "the world's second zonal harmonic, J2")},
     {"text": "Murray, C. D. and Dermott, S. F. 1999, Solar System Dynamics", "doi": "10.1017/CBO9781139174817", "where": "section 4.5"},
     "A world that spins fast is fatter round its middle, and the extra rock or gas there tugs its moons toward the plane of its equator.",
     "First-order relation between the second zonal harmonic J2, the flattening and the spin parameter of a fluid body whose surface is level.",
     bulge, [(0.06487, 0.0892), (0.00335281, 0.00346), (0.0, 0.0)])


# 2. The plane a moon's orbit keeps to.
def moon_tilt(J, R, I, M, S, d, e, a, x):
    L = ((max(J, 0.0) * R * R + I / 2) * d ** 3 * (1 - e * e) ** 1.5 * M / S) ** 0.2
    w = 2 * (L / a) ** 5
    return (0.5 * math.atan2(math.sin(2 * x), math.cos(2 * x) + w), L)


AU = 1.495978707e11
SUN = 1.98841e30
DEG = math.pi / 180
atom("moon_tilt", [("bulge", "J"), ("planet_radius", "R"), ("inner_moons", "I"), ("planet_mass", "M"), ("outer_mass", "S"), ("outer_orbit", "d"), ("outer_eccentricity", "e"), ("moon_orbit", "a"), ("equator_tilt", "x")],
     [("tilt", "t"), ("laplace_radius", "L")], [TTN09],
     "r_L⁵ = (J₂ R² + ½ Σ mᵢaᵢ²/M) d³ (1 − e²)^(3/2) M/S; tan 2t = sin 2x / (cos 2x + 2 r_L⁵/a⁵)", "Which plane a moon's orbit keeps to",
     "b = max(J, 0) * R * R + I / 2\nL = (b / (d * d) * (1 - e * e)^(3 / 2) * (M / S))^(1 / 5) * d\nw = 2 * (L / a)^5\nt = atan2(sin(2 * x), cos(2 * x) + w) / 2",
     {"J": ("plane.bulge", "1", "the planet's second zonal harmonic, J2"), "R": ("body.radius", "m", "the planet's radius"),
      "I": ("plane.inner_moons", "m2", "moons further in: each one's share of the planet's mass times its orbit's size squared, added up"),
      "M": ("orbit.host_mass", "kg", "the planet's mass"), "S": ("plane.outer_mass", "kg", "mass of what the planet itself goes round"),
      "d": ("plane.outer_orbit", "m", "size of the planet's own orbit"), "e": ("plane.outer_eccentricity", "1", "how stretched the planet's own orbit is"),
      "a": ("orbit.semi_major_axis", "m", "size of the moon's orbit"), "x": ("plane.equator_tilt", "1", "tilt of the planet's equator to its own orbit"),
      "t": ("plane.tilt", "1", "tilt of the moon's plane from the planet's equator, toward the planet's orbit"),
      "L": ("plane.laplace_radius", "m", "distance where the planet's bulge with its inner moons and its star pull equally hard")},
     {"text": "Tremaine, S., Touma, J. and Namouni, F. 2009, AJ 137, 3706", "doi": "10.1088/0004-6256/137/3/3706", "where": "the Laplace surface for circular satellite orbits and the Laplace radius"},
     "Close in, a planet's bulging middle holds its moons over its equator: lie a planet on its side, like Uranus, and its moons go over and under it like the rim of a wheel. Far out the star has the stronger say, and a moon keeps to the plane of the planet's own path instead, as ours does.",
     "The classical Laplace surface: the plane on which the average torque of the planet's J2 and that of the distant star on a circular orbit cancel. A moon's inclination is measured from it, and its node goes round it. A moon further in counts as a ring of its mass, which adds half its mass share times its orbit squared to J2 R squared (Titan trebles what Iapetus feels of Saturn's bulge).",
     moon_tilt,
     [(3343.43e-6, 2.5559e7, 0.0, 8.6811e25, SUN, 19.19 * AU, 0.047, 4.363e8, 97.77 * DEG),
      (16290.71e-6, 6.0268e7, 2.3664e-4 * 1.22187e9 ** 2, 5.6834e26, SUN, 9.5826 * AU, 0.0565, 3.5607e9, 26.73 * DEG),
      (1082.63e-6, 6.3781e6, 0.0, 5.9722e24, SUN, AU, 0.0167, 3.844e8, 23.44 * DEG)])

text = json.dumps({"format": "sse.formulas/1", "family": "sse.plane",
                   "about": "Physics blocks whose maths is a formula: which plane a moon's orbit keeps to, between its planet's equator and its planet's orbit (track MP). crates/sse-kernel/src/orbits.rs places every moon by them.",
                   "atoms": atoms}, indent=1, ensure_ascii=False) + "\n"
if "--check" in sys.argv:
    with open(OUT, encoding="utf-8") as f:
        if f.read() != text:
            sys.exit("plane.json is stale: run python3 scripts/build-plane-blocks.py")
else:
    with open(OUT, "w", encoding="utf-8") as f:
        f.write(text)
    for a in atoms[1]["equation"]["examples"]:
        print(a["a"], a["t"] / DEG, a["L"])
