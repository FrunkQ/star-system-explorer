"""Write packs/base-physics/formulas/dust.json: the TX3 system dust blocks
(shrinking worlds and thin air design, section 7). The same sums are Rust in
crates/sse-atoms/src/dust.rs for the march in sse_small::dust; a test holds
the two together. Run from the repository root: python3 scripts/build-dust-blocks.py"""
import json, math

G = 6.6743e-11
C = 299792458.0
PI = math.pi

BLS79 = "Burns, J. A., Lamy, P. L. and Soter, S. 1979, Icarus 40, 1: radiation forces on small particles in the solar system; starlight's push over gravity on a grain, beta, and Poynting-Robertson drag. doi:10.1016/0019-1035(79)90050-2"
WW50 = "Wyatt, S. P. and Whipple, F. L. 1950, Astrophysical Journal 111, 134: the Poynting-Robertson effect on meteor orbits; a grain's orbit shrinks and rounds off as drag takes it inward. doi:10.1086/145244"
W05 = "Wyatt, M. C. 2005, Astronomy and Astrophysics 433, 1007: the insignificance of P-R drag in detectable extrasolar planetesimal belts; the surface density of dust spiralling in from a belt while it grinds itself down on the way. doi:10.1051/0004-6361:20042073"
W07 = "Wyatt, M. C., Smith, R., Su, K. Y. L. et al. 2007, Astrophysical Journal 663, 365: steady state evolution of debris disks around A stars; the smallest body that breaks another, X_c = (2 Q*/v^2)^(1/3), and a cascade's loss of mass. doi:10.1086/518404"
BA99 = "Benz, W. and Asphaug, E. 1999, Icarus 142, 5: catastrophic disruptions revisited; the energy per kilogram that shatters a body and disperses half of it, fitted for basalt and ice (eq. 6, Table 3). doi:10.1006/icar.1999.6204"
OPIK51 = "Öpik, E. J. 1951, Proceedings of the Royal Irish Academy 54A, 165: collision probabilities with the planets and the distribution of interplanetary matter; the speed at which crossing orbits meet. https://ui.adsabs.harvard.edu/abs/1951PRIA...54..165O"
LD97 = "Levison, H. F. and Duncan, M. J. 1997, Icarus 127, 13: from the Kuiper belt to Jupiter-family comets, the spatial distribution of ecliptic comets; about a third of the bodies a giant hands inward become comets. doi:10.1006/icar.1996.5637"
NES11 = "Nesvorný, D., Janches, D., Vokrouhlický, D. et al. 2011, Astrophysical Journal 743, 129: dynamical model for the zodiacal cloud and sporadic meteors; most of the dust reaching Earth is from Jupiter-family comets. doi:10.1088/0004-637X/743/2/129"
CS16 = "Carrillo-Sánchez, J. D., Nesvorný, D., Pokorný, P., Janches, D. and Plane, J. M. C. 2016, Geophysical Research Letters 43, 11979: sources of cosmic dust in the Earth's atmosphere; 43 ± 14 tonnes a day, 80 ± 17 per cent from Jupiter-family comets. doi:10.1002/2016GL071697"


def inp(p, l):
    return {"port": p, "letter": l}


def par(p, l, d, r, desc):
    return {"param": p, "letter": l, "default": d, "range": r, "description": desc}


def atom(id_, ins, outs, params, refs, shown, name, formula, inputs, outputs, source, curious, science, examples, constants=None):
    a = {"id": id_, "version": "1.0.0", "cost": "trivial",
         "inputs": [inp(p, l) for p, l in ins],
         "outputs": [inp(p, l) for p, l in outs],
         "params": params}
    if constants:
        a["constants"] = constants
    a["references"] = refs
    a["shown"] = shown
    a["equation"] = {"name": name, "formula": formula, "inputs": inputs, "outputs": outputs,
                     "source": source, "explain": {"curious": curious, "science": science},
                     "examples": examples}
    return a


# Sums, the same as crates/sse-atoms/src/dust.rs.
def beta(l, m, s, rho, q=1.0):
    return 3 * l * q / (16 * PI * G * m * C * rho * s)


def sigma(f, b, m):
    return f * C / (4 * PI * b * G * m)


def boost(v, qs, q=3.5):
    if v <= 0 or qs <= 0 or q <= 3:
        return 1.0
    r = max((v * v / (2 * qs)) ** (1 / 3), 1.0)
    return max(r ** (q - 1) * (q - 3) / (q - 1), 1.0)


def survive(f, dr, r, b, m, s, rho, x):
    kappa = 3 / (4 * rho * s)
    gm = G * m
    return f / (1 + x * kappa * C * C * f * dr / (4 * PI * b * b * gm * math.sqrt(gm * r)))


ROCK = (9.0e7, -0.36, 0.5, 1.36)
ICE = (1.6e7, -0.39, 1.2, 1.26)


def qstar(d, rho, fit=ROCK):
    rc = 50 * d
    return (fit[0] * rc ** fit[1] + fit[2] * rho / 1000 * rc ** fit[3]) * 1e-4


def meet(v, e, i):
    e = min(max(e, 0.0), 1.0)
    return v * math.sqrt(max(2 - 2 * math.sqrt(1 - e * e) * math.cos(i), 0.0))


def flux(rho, u, ve):
    return 0.0 if rho <= 0 or u <= 0 else rho * u / 4 * (1 + ve * ve / (u * u))


def feed(m, share, t, refr):
    return 0.0 if t <= 0 else max(m, 0) * share / t * min(max(refr, 0), 1)


# Worked examples round a Sun-like star's numbers (the blocks read no constants of it).
L_SUN = 4.0e26
M_SUN = 2.0e30
YR = 3.15576e7
AGE = 4.57e9 * YR
atoms = []

ex = [dict(L=L_SUN * l, M=M_SUN * mm, s=s, rho=rho, qpr=1.0, b=beta(L_SUN * l, M_SUN * mm, s, rho))
      for (l, mm, s, rho) in [(1.0, 1.0, 1.0e-4, 2500.0), (1.0, 1.0, 1.0e-6, 2500.0), (25.0, 2.0, 1.0e-4, 1000.0)]]
atoms.append(atom(
    "sse.dust.radiation_beta",
    [("star.luminosity", "L"), ("star.mass", "M"), ("dust.grain_radius", "s"), ("dust.grain_density", "rho"), ("dust.pr_efficiency", "qpr")],
    [("dust.radiation_beta", "b")],
    [],
    [BLS79], "β = 3 L Q_pr / (16 π G M c ρ s)",
    "How hard starlight pushes a dust grain",
    "b = 3 * L * qpr / (16 * pi * G * M * c * rho * s)",
    {"L": {"kind": "star.luminosity", "unit": "W", "name": "star's luminosity"},
     "M": {"kind": "star.mass", "unit": "kg", "name": "star's mass"},
     "s": {"kind": "dust.grain_radius", "unit": "m", "name": "grain's radius"},
     "rho": {"kind": "dust.grain_density", "unit": "kg m-3", "name": "grain's density"},
     "qpr": {"kind": "dust.pr_efficiency", "unit": "1", "name": "how well the grain takes up starlight's momentum (1 for grains much larger than the light's wavelength)"},
     "G": {"kind": "constant.G", "unit": "m3 kg-1 s-2", "name": "gravitational constant"},
     "c": {"kind": "constant.c", "unit": "m s-1", "name": "speed of light"}},
    {"b": {"kind": "dust.radiation_beta", "unit": "1", "name": "starlight's push over the star's pull"}},
    {"text": "Burns, J. A., Lamy, P. L. and Soter, S. 1979, Icarus 40, 1", "doi": "10.1016/0019-1035(79)90050-2", "where": "eq. 19"},
    "Sunlight pushes. On a grain of dust a tenth of a millimetre across the push is tiny next to the Sun's pull; on a grain a hundred times smaller it wins, and the grain is blown out of the system.",
    "Radiation pressure and gravity both fall as the inverse square of distance, so their ratio is a property of the grain: β = 3 L Q_pr / (16 π G M c ρ s). Q_pr is about 1 for grains larger than the light's wavelength.",
    ex, {"G": "sheet/G", "c": "sheet/c"}))

ex = [dict(F=f, b=b, M=M_SUN, S=sigma(f, b, M_SUN)) for (f, b) in [(1.0e4, 0.0057), (100.0, 0.0057), (1.0e4, 0.1)]]
atoms.append(atom(
    "sse.dust.drift_surface_density",
    [("dust.mass_inflow", "F"), ("dust.radiation_beta", "b"), ("star.mass", "M")],
    [("dust.surface_density", "S")], [], [WW50, W05],
    "Σ = F c / (4 π β G M)",
    "How much dust lies along its slow fall towards the star",
    "S = if b <= 0 then 0 else max(F, 0) * c / (4 * pi * b * G * M)",
    {"F": {"kind": "dust.mass_inflow", "unit": "kg s-1", "name": "dust drifting inward each second"},
     "b": {"kind": "dust.radiation_beta", "unit": "1", "name": "starlight's push over the star's pull"},
     "M": {"kind": "star.mass", "unit": "kg", "name": "star's mass"},
     "G": {"kind": "constant.G", "unit": "m3 kg-1 s-2", "name": "gravitational constant"},
     "c": {"kind": "constant.c", "unit": "m s-1", "name": "speed of light"}},
    {"S": {"kind": "dust.surface_density", "unit": "kg m-2", "name": "dust mass on each square metre of the disc"}},
    {"text": "Wyatt, M. C. 2005, Astronomy and Astrophysics 433, 1007", "doi": "10.1051/0004-6361:20042073", "where": "eqs. 1 to 3"},
    "Dust grains do not stay where they are made. Starlight drags on them as they orbit, and over tens of thousands of years they spiral in towards the star, so the space between the planets fills with a thin haze of falling dust.",
    "Poynting-Robertson drag shrinks a grain's orbit at da/dt = −2βGM/(c a). A steady inflow F passes every circle at that speed, F = 2π a Σ |da/dt|, so Σ = F c / (4π β G M), the same at every distance.",
    ex, {"G": "sheet/G", "c": "sheet/c"}))

ex = [dict(v=v, Q=qs, q=3.5, X=boost(v, qs)) for (v, qs) in [(5000.0, 400.0), (100.0, 400.0), (20000.0, 1000.0)]]
atoms.append(atom(
    "sse.dust.collision_boost",
    [("dust.encounter_speed", "v"), ("dust.disruption_energy", "Q"), ("dust.size_index", "q")],
    [("dust.collision_boost", "X")],
    [],
    [W07], "X = max(1, X_c^(1−q) (q−3)/(q−1)), X_c = (2Q*/v²)^(1/3)",
    "How many more grains can break a grain than are its own size",
    "r = max(cbrt(v * v / (2 * Q)), 1)\nX = if v <= 0 or Q <= 0 or q <= 3 then 1 else max(r ^ (q - 1) * (q - 3) / (q - 1), 1)",
    {"v": {"kind": "dust.encounter_speed", "unit": "m s-1", "name": "speed grains meet at"},
     "Q": {"kind": "dust.disruption_energy", "unit": "J kg-1", "name": "energy per kilogram that shatters a grain"},
     "q": {"kind": "dust.size_index", "unit": "1", "name": "size index of the cascade, n(D) ∝ D^−q (3.5 in a steady cascade, Dohnanyi 1969)"}},
    {"X": {"kind": "dust.collision_boost", "unit": "1", "name": "breaking collisions over collisions with grains its own size and up"}},
    {"text": "Wyatt, M. C. et al. 2007, Astrophysical Journal 663, 365", "doi": "10.1086/518404", "where": "eq. 7, the smallest destructive impactor"},
    "Grains meeting at many kilometres a second do not need to be the same size to smash each other: a far smaller grain is enough. Small grains vastly outnumber large ones, so a grain is broken far more often than it meets its own kind.",
    "A grain of size D is broken by any grain larger than X_c D, X_c = (2 Q*/v²)^(1/3). In a cascade n(D) ∝ D^−q the number above X_c D is X_c^(1−q) times the number above D; taking the cross-section of the grains its own size and up as the yardstick gives a further (q−3)/(q−1).",
    ex))

ex = [dict(F=f, dr=dr, r=r, b=0.0057, M=M_SUN, s=1.0e-4, rho=2500.0, X=x, F2=survive(f, dr, r, 0.0057, M_SUN, 1.0e-4, 2500.0, x))
      for (f, dr, r, x) in [(1.0e5, 1.0e10, 1.5e11, 1.0), (1.0e5, 1.0e10, 1.5e11, 100.0), (100.0, 1.0e10, 4.5e12, 30.0)]]
atoms.append(atom(
    "sse.dust.collision_survival",
    [("dust.mass_inflow", "F"), ("dust.step_length", "dr"), ("orbit.star_distance", "r"), ("dust.radiation_beta", "b"),
     ("star.mass", "M"), ("dust.grain_radius", "s"), ("dust.grain_density", "rho"), ("dust.collision_boost", "X")],
    [("dust.mass_inflow_left", "F2")], [], [W05, W07],
    "F' = F / (1 + X κ c² F Δr / (4π β² GM √(GM r)))",
    "How much falling dust survives grinding itself down on the way in",
    "kappa = 3 / (4 * rho * s)\ngm = G * M\nF2 = F / (1 + X * kappa * c * c * F * dr / (4 * pi * b * b * gm * sqrt(gm * r)))",
    {"F": {"kind": "dust.mass_inflow", "unit": "kg s-1", "name": "dust drifting inward each second"},
     "dr": {"kind": "dust.step_length", "unit": "m", "name": "distance crossed inward"},
     "r": {"kind": "orbit.star_distance", "unit": "m", "name": "distance from the star"},
     "b": {"kind": "dust.radiation_beta", "unit": "1", "name": "starlight's push over the star's pull"},
     "M": {"kind": "star.mass", "unit": "kg", "name": "star's mass"},
     "s": {"kind": "dust.grain_radius", "unit": "m", "name": "grain's radius"},
     "rho": {"kind": "dust.grain_density", "unit": "kg m-3", "name": "grain's density"},
     "X": {"kind": "dust.collision_boost", "unit": "1", "name": "breaking collisions over same-size ones"},
     "G": {"kind": "constant.G", "unit": "m3 kg-1 s-2", "name": "gravitational constant"},
     "c": {"kind": "constant.c", "unit": "m s-1", "name": "speed of light"}},
    {"F2": {"kind": "dust.mass_inflow_left", "unit": "kg s-1", "name": "dust still drifting inward after the step"}},
    {"text": "Wyatt, M. C. 2005, Astronomy and Astrophysics 433, 1007", "doi": "10.1051/0004-6361:20042073", "where": "eqs. 4 to 6"},
    "A thick stream of falling dust grinds itself to powder before it gets far, and the powder is blown away by starlight. So however much dust a belt makes, only so much can reach the inner planets.",
    "Grains are broken in t_orbit / (4π τ X) with τ = κ Σ the optical depth (κ = 3/(4ρs)), while drag carries them in at 2βGM/(c r). Over a step inward the inflow falls as dF/dr = k F² r^(−1/2); solved exactly over the step, F' = F / (1 + k F Δr / √r).",
    ex, {"G": "sheet/G", "c": "sheet/c"}))

ex = [dict(D=d, rho=rho, q0=f[0] * 1e-4, a=f[1], B=f[2] * 1e-7, bb=f[3], r0=0.01, Q=qstar(d, rho, f))
      for (d, rho, f) in [(2.0e-4, 2500.0, ROCK), (1000.0, 2500.0, ROCK), (2.0e-4, 1000.0, ICE)]]
for e in ex:
    e["tolerance"] = 1e-9
atoms.append(atom(
    "sse.dust.disruption_threshold",
    [("dust.body_diameter", "D"), ("dust.grain_density", "rho"), ("dust.strength_coefficient", "q0"), ("dust.strength_power", "a"),
     ("dust.gravity_coefficient", "B"), ("dust.gravity_power", "bb")],
    [("dust.disruption_energy", "Q")],
    [par("fit_radius", "r0", 0.01, [0.01, 0.01], "the centimetre Benz and Asphaug's fit is written in, m")],
    [BA99], "Q*_D = Q0 (R/1 cm)^a + B ρ (R/1 cm)^b",
    "Energy it takes to shatter a body",
    "x = D / 2 / r0\nQ = q0 * x ^ a + B * rho * x ^ bb",
    {"D": {"kind": "dust.body_diameter", "unit": "m", "name": "body's diameter"},
     "rho": {"kind": "dust.grain_density", "unit": "kg m-3", "name": "body's density"},
     "q0": {"kind": "dust.strength_coefficient", "unit": "J kg-1", "name": "strength term's coefficient for a body 1 cm in radius (Table 3)"},
     "a": {"kind": "dust.strength_power", "unit": "1", "name": "strength term's power of the radius (Table 3)"},
     "B": {"kind": "dust.gravity_coefficient", "unit": "J m3 kg-2", "name": "gravity term's coefficient (Table 3)"},
     "bb": {"kind": "dust.gravity_power", "unit": "1", "name": "gravity term's power of the radius (Table 3)"},
     "r0": {"kind": "model.fit_radius", "unit": "m", "name": "radius the fit is written in"}},
    {"Q": {"kind": "dust.disruption_energy", "unit": "J kg-1", "name": "energy per kilogram that shatters it and scatters half"}},
    {"text": "Benz, W. and Asphaug, E. 1999, Icarus 142, 5", "doi": "10.1006/icar.1999.6204", "where": "eq. 6 and Table 3"},
    "Small rocks are held together by the strength of the rock, and bigger rocks are weaker because they have more cracks. Very big bodies are held together by their own gravity instead, so the hardest body to destroy, per kilogram, is the smallest or the largest; the weakest is a few hundred metres across.",
    "Benz and Asphaug's fit from smoothed-particle hydrodynamics: a strength term falling with size and a gravity term rising with it, Q*_D = Q0 R^a + B ρ R^b in cgs units with R in centimetres. Basalt at 5 km/s and ice at 3 km/s are the pack's two materials.",
    ex))

ex = [dict(v=v, e=e, i=i, U=meet(v, e, i)) for (v, e, i) in [(29780.0, 0.5, 0.21), (29780.0, 0.0, 0.0), (18000.0, 0.15, 0.17)]]
atoms.append(atom(
    "sse.dust.encounter_speed",
    [("orbit.velocity", "v"), ("orbit.eccentricity", "e"), ("orbit.inclination", "i")],
    [("dust.encounter_speed", "U")], [], [OPIK51],
    "U = v_k √(2 − 2 √(1 − e²) cos i)",
    "How fast a dust grain meets a world on a round orbit",
    "e1 = clamp(e, 0, 1)\nx = 2 - 2 * sqrt(1 - e1 * e1) * cos(i)\nU = max(v, 0) * sqrt(max(x, 0))",
    {"v": {"kind": "orbit.velocity", "unit": "m s-1", "name": "speed of a round orbit at that distance"},
     "e": {"kind": "orbit.eccentricity", "unit": "1", "name": "grain's eccentricity"},
     "i": {"kind": "orbit.inclination", "unit": "1", "name": "grain's tilt, radians"}},
    {"U": {"kind": "dust.encounter_speed", "unit": "m s-1", "name": "speed the grain meets the world at"}},
    {"text": "Öpik, E. J. 1951, Proceedings of the Royal Irish Academy 54A, 165", "url": "https://ui.adsabs.harvard.edu/abs/1951PRIA...54..165O", "where": "the relative speed of crossing orbits, with the grain's orbit the size of the world's"},
    "A grain on a stretched, tilted orbit crosses a planet's path at an angle, so it hits at the difference between the two motions: a few kilometres a second for a grain from the asteroid belt, much more for one from a comet.",
    "Öpik's relative speed for two orbits of the same size, one round and flat: U² = v_k² (3 − 1 − 2√(1 − e²) cos i). Taking the grain's orbit as the size of the circle it crosses is the usual average for grains spread over all phases.",
    ex))

ex = [dict(rho=r, u=u, ve=ve, f=flux(r, u, ve)) for (r, u, ve) in [(1.0e-19, 18000.0, 11186.0), (1.0e-19, 18000.0, 0.0), (1.0e-20, 3000.0, 59500.0)]]
atoms.append(atom(
    "sse.dust.impact_flux",
    [("dust.space_density", "rho"), ("dust.encounter_speed", "u"), ("body.escape_velocity", "ve")],
    [("dust.impact_flux", "f")], [], [NES11, CS16],
    "f = ρ u / 4 (1 + v_esc²/u²)",
    "How much dust rains on each square metre of a world",
    "f = if rho <= 0 or u <= 0 then 0 else rho * u / 4 * (1 + ve * ve / (u * u))",
    {"rho": {"kind": "dust.space_density", "unit": "kg m-3", "name": "dust mass in each cubic metre of space"},
     "u": {"kind": "dust.encounter_speed", "unit": "m s-1", "name": "speed the dust meets the world at"},
     "ve": {"kind": "body.escape_velocity", "unit": "m s-1", "name": "world's escape speed"}},
    {"f": {"kind": "dust.impact_flux", "unit": "kg m-2 s-1", "name": "dust mass reaching each square metre of ground each second"}},
    {"text": "Carrillo-Sánchez, J. D. et al. 2016, Geophysical Research Letters 43, 11979", "doi": "10.1002/2016GL071697", "where": "the measured infall the result is checked against"},
    "A world sweeps up the dust in its path, and its gravity bends in grains that would have missed. Earth gathers about forty tonnes of cosmic dust a day, mostly grains a fifth of a millimetre across.",
    "A sphere moving at u through dust of density ρ sweeps ρ u π R² a second, spread over its 4π R² of ground: ρ u / 4. Gravitational focusing raises the cross-section by 1 + v_esc²/u².",
    ex))

ex = [dict(m=m_, share=0.3, t=AGE, refr=rf, F=feed(m_, 0.3, AGE, rf)) for (m_, rf) in [(1.0e24, 0.5), (3.0e22, 0.5), (1.0e24, 0.0)]]
atoms.append(atom(
    "sse.dust.comet_feed",
    [("small.reservoir_mass", "m"), ("star.age", "t"), ("small.refractory_share", "refr"), ("small.comet_share", "share")],
    [("dust.mass_inflow", "F")],
    [],
    [LD97, NES11], "F = M f / t × refractory share",
    "How much dust the comets from a far reservoir make",
    "F = if t <= 0 then 0 else max(m, 0) * share / t * clamp(refr, 0, 1)",
    {"m": {"kind": "small.reservoir_mass", "unit": "kg", "name": "mass held in the reservoir's small bodies"},
     "t": {"kind": "star.age", "unit": "s", "name": "system's age"},
     "refr": {"kind": "small.refractory_share", "unit": "1", "name": "share of a comet that is rock and carbon, not ice"},
     "share": {"kind": "small.comet_share", "unit": "1", "name": "share of the bodies a planet hands inward that become comets (about a third, Levison and Duncan 1997)"}},
    {"F": {"kind": "dust.mass_inflow", "unit": "kg s-1", "name": "dust made each second"}},
    {"text": "Levison, H. F. and Duncan, M. J. 1997, Icarus 127, 13", "doi": "10.1006/icar.1996.5637", "where": "the share of scattered bodies that become Jupiter-family comets"},
    "Out past the planets, icy bodies are nudged inward by a giant planet now and then. Near the star their ice wakes and they fall apart, leaving trails of dust. Most of the dust Earth sweeps up came from comets like these.",
    "A population a planet scatters decays roughly as N/t, so about M/t of it is handed on each second; a share becomes comets on paths near the star and their refractory part ends as dust as they break up. The ice leaves as gas.",
    ex))

p = 'packs/base-physics/formulas/dust.json'
d = {"format": "sse.formulas/1", "family": "sse.dust",
     "about": "Physics blocks whose maths is a formula (ND3b): TX3's system dust, the same sums as crates/sse-atoms/src/dust.rs, which the march in sse_small::dust runs.",
     "atoms": atoms}
open(p, 'w').write(json.dumps(d, indent=1, ensure_ascii=False) + "\n")
print("ok", len(atoms))
