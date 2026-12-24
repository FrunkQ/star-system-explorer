"""Write packs/base-physics/formulas/sound.json: the blocks that work out how
sound travels through a world's own air (AS2, "sound in a gas"). The kernel
(crates/sse-weather/src/sound_air.rs) runs them over the air's gases: how fast
sound goes, how much of each pitch the air swallows, what the air does to a
voice, and how far a shout carries.
Run: python3 scripts/build-sound-blocks.py"""
import json
import math
import os
import sys

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "packs", "base-physics", "formulas", "sound.json")

# The sheet's own values, for the worked examples only.
R = 8.31446261815324
ATM = 101325.0

LL59 = "Landau, L. D. and Lifshitz, E. M. 1987, Fluid Mechanics, second edition, Pergamon, sections 79 and 81: absorption of sound by viscosity and heat flow, and sound in a gas whose inner motions lag. https://ci.nii.ac.jp/ncid/BA01280223"
MW63 = "Millikan, R. C. and White, D. R. 1963, The Journal of Chemical Physics 39, 3209: systematics of vibrational relaxation. doi:10.1063/1.1734182"
VIM38 = "Van Itterbeek, A. and Mariëns, P. 1938, Physica 5: absorption of sound in carbon dioxide; 8.3 µs at 16.6 °C and 13.3 µs at -31.3 °C, at one atmosphere. doi:10.1016/S0031-8914(38)80053-7"
BC01 = "Bass, H. E. and Chambers, J. P. 2001, The Journal of the Acoustical Society of America 109, 3069: absorption of sound in the Martian atmosphere. doi:10.1121/1.1365424"
PL07 = "Petculescu, A. and Lueptow, R. M. 2007, Icarus 186, 413: atmospheric acoustics of Titan, Mars, Venus, and Earth. doi:10.1016/j.icarus.2006.09.014"
MAU22 = "Maurice, S. et al. 2022, Nature 605, 653: in situ recording of Mars soundscape; high notes travel about 10 m/s faster than low ones there. doi:10.1038/s41586-022-04679-0"
CRA12 = "Cramer, M. S. 2012, Physics of Fluids 24, 066102: numerical estimates for the bulk viscosity of ideal gases. doi:10.1063/1.4729611"
LP09 = "Leighton, T. G. and Petculescu, A. 2009, Acoustics Today 5(3), 17: the sound of music and voices in space, part 1: theory. https://acousticstoday.org/issues/2009AT/Jul2009/files/basic-html/page18.html"
ISO = "ISO 9613-1:1993, Acoustics, attenuation of sound during propagation outdoors, part 1: absorption by the atmosphere. https://www.iso.org/standard/17426.html"


def inp(p, l):
    return {"port": p, "letter": l}


def par(p, l, d, r, desc):
    return {"param": p, "letter": l, "default": d, "range": r, "description": desc}


def atom(id_, ins, outs, params, refs, shown, name, formula, inputs, outputs, source, curious, science, examples, constants=None):
    a = {"id": id_, "version": "1.0.0", "cost": "trivial",
         "inputs": [inp(p, l) for p, l in ins],
         "outputs": [inp(p, l) for p, l in outs],
         "params": params, "references": refs, "shown": shown,
         "equation": {"name": name, "formula": formula, "inputs": inputs, "outputs": outputs,
                      "source": source, "explain": {"curious": curious, "science": science},
                      "examples": [dict(e, tolerance=1e-6) for e in examples]}}
    if constants:
        a["constants"] = constants
    return a


def port(kind, unit, name):
    return {"kind": kind, "unit": unit, "name": name}


atoms = []
R_PORT = port("constant.R_gas", "J mol-1 K-1", "the gas constant")
HEAT = "J mol-1 K-1"


# 1. Heat a gas keeps in one shaking motion of its molecules.
def einstein(th, g, T):
    x = th / T
    return g * R * x * x * math.exp(-x) / (1 - math.exp(-x)) ** 2


atoms.append(atom(
    "sse.sound.vibration_heat",
    [("sound.vibration_temperature", "th"), ("sound.vibration_ways", "g"), ("atmosphere.temperature", "T")],
    [("sound.vibration_heat", "c")],
    [],
    [LL59, PL07],
    "c = g R (θ/T)² e^(−θ/T) / (1 − e^(−θ/T))²",
    "Heat a gas keeps in the shaking of its molecules",
    "x = th / T\ne = exp(-x)\nc = g * R * x * x * e / ((1 - e) * (1 - e))",
    {"th": port("sound.vibration_temperature", "K", "temperature at which this shaking wakes up"),
     "g": port("sound.vibration_ways", "1", "how many ways the molecule can shake like this"),
     "T": port("atmosphere.temperature", "K", "temperature of the air"),
     "R": R_PORT},
    {"c": port("sound.vibration_heat", HEAT, "heat the shaking holds for each degree")},
    {"text": "Petculescu and Lueptow 2007, Icarus 186, 413", "doi": "10.1016/j.icarus.2006.09.014", "where": "the vibrational specific heat; the Planck-Einstein function"},
    "Molecules can shake like little springs. In cold air the springs stay still. In warmer air they shake, and that takes up heat.",
    "The Planck-Einstein heat capacity of one harmonic mode with its number of equal ways. Carbon dioxide's bending mode wakes at 960 K and already holds a third of R at 200 K, which is why Mars and Venus treat sound differently from Earth, where nitrogen's wakes at 3350 K.",
    [dict(th=th, g=g, T=T, c=einstein(th, g, T)) for th, g, T in ((960.24, 2.0, 210.0), (960.24, 2.0, 737.0), (2238.7, 1.0, 288.0))],
    constants={"R": "sheet/R_gas"}))


# 2. How long the shaking lags, where nobody has measured it.
def mw(th, Mi, Mj, T, a=5.0e-4, b=0.015, t0=1e-8):
    mu = 1000 * Mi * Mj / (Mi + Mj)
    return ATM * t0 * math.exp(math.log(10) * a * math.sqrt(mu) * th ** (4 / 3) * (T ** (-1 / 3) - b * mu ** 0.25))


KG = 1000.0
atoms.append(atom(
    "sse.sound.relaxation_estimate",
    [("sound.vibration_temperature_number", "th"), ("air.molar_mass_g", "Mi"), ("sound.partner_mass_number", "Mj"), ("air.temperature_number", "T")],
    [("sound.pressure_lag", "pt")],
    [par("mass_steepness", "a", 5.0e-4, [4.0e-4, 6.0e-4], "how steeply the wait grows with the molecules' mass and stiffness (Millikan and White 1963)"),
     par("mass_offset", "b", 0.015, [0.01, 0.02], "Millikan and White's shift of the line with mass"),
     par("shortest_lag", "t0", 1e-8, [3e-9, 3e-8], "the wait every line meets at, seconds at one atmosphere")],
    [MW63],
    "log₁₀(p τ / atm s) = 5.0×10⁻⁴ μ^½ θ^(4/3) (T^(−⅓) − 0.015 μ^¼) − 8",
    "How long a molecule takes to start shaking, estimated",
    "mu = Mi * Mj / (Mi + Mj)\ne = a * sqrt(mu) * th ^ (4 / 3) * (T ^ (-1 / 3) - b * mu ^ (1 / 4))\npt = atm * t0 * exp(e * ln(10))",
    {"th": port("sound.vibration_temperature_number", "1", "temperature at which the lowest shaking wakes up, in kelvin"),
     "Mi": port("air.molar_mass_g", "1", "molar mass of the gas that shakes, in grams per mole"),
     "Mj": port("air.molar_mass_g", "1", "molar mass of the gas that bumps it, in grams per mole"),
     "T": port("air.temperature_number", "1", "temperature of the air, in kelvin"),
     "a": port("model.mass_steepness", "1", "Millikan and White's steepness"),
     "b": port("model.mass_offset", "1", "Millikan and White's shift with mass"),
     "t0": port("model.shortest_lag", "s", "the wait every line meets at"),
     "atm": port("constant.atm", "Pa", "one standard atmosphere")},
    {"pt": port("sound.pressure_lag", "Pa s", "pressure times the wait before the shaking follows the heat")},
    {"text": "Millikan and White 1963, The Journal of Chemical Physics 39, 3209", "doi": "10.1063/1.1734182", "where": "equation 1, their line through measured gases"},
    "When a sound squeezes air, the molecules warm up at once but only start shaking after many bumps. This guesses how long that takes for gases nobody has measured.",
    "An empirical line through shock tube measurements, good to about a factor of two for simple gases above room temperature and worse below it. A measured pair is used instead wherever one is held (sse.sound.relaxation_measured).",
    [dict(th=th, Mi=mi * KG, Mj=mj * KG, T=T, a=5.0e-4, b=0.015, t0=1e-8, pt=mw(th, mi, mj, T)) for th, mi, mj, T in ((960.24, 0.044, 0.044, 1000.0), (2238.7, 0.032, 0.032, 2000.0), (3352.3, 0.028, 0.004, 1000.0))],
    constants={"atm": "sheet/atm"}))


# 3. The same, from a measurement.
def measured(p0, T0, s, T):
    return p0 * math.exp(s * ((T0 / T) ** (1 / 3) - 1))


atoms.append(atom(
    "sse.sound.relaxation_measured",
    [("sound.measured_lag", "p0"), ("sound.measured_at", "T0"), ("sound.lag_steepness", "s"), ("atmosphere.temperature", "T")],
    [("sound.pressure_lag", "pt")],
    [],
    [VIM38, ISO, LL59],
    "p τ = (p τ)₀ exp(s ((T₀/T)^⅓ − 1))",
    "How long a molecule takes to start shaking, from a measurement",
    "pt = p0 * exp(s * ((T0 / T) ^ (1 / 3) - 1))",
    {"p0": port("sound.measured_lag", "Pa s", "pressure times the wait, as measured"),
     "T0": port("sound.measured_at", "K", "temperature it was measured at"),
     "s": port("sound.lag_steepness", "1", "how fast the wait shortens as the air warms"),
     "T": port("atmosphere.temperature", "K", "temperature of the air")},
    {"pt": port("sound.pressure_lag", "Pa s", "pressure times the wait before the shaking follows the heat")},
    {"text": "Van Itterbeek and Mariëns 1938, Physica 5", "doi": "10.1016/S0031-8914(38)80053-7", "where": "the wait in carbon dioxide at two temperatures"},
    "Scientists have timed how long real gases take to start shaking. This carries their timing to the temperature of the air you are in.",
    "The Landau-Teller form, ln(p τ) straight in T^(−1/3), through the measured value. Two temperatures fix the steepness; a pair measured at only one keeps steepness 0. The pairs are rows of the weather pack (sound.pairs), each with its source.",
    [dict(p0=p0, T0=T0, s=s, T=T, pt=measured(p0, T0, s, T)) for p0, T0, s, T in ((0.841, 289.75, 7.595, 241.85), (0.841, 289.75, 7.595, 737.0), (2.736e-4, 296.15, -5.401, 468.15))]))


# 4. The part of that heat a wave leaves behind.
def lagging(c, r, f):
    z = 2 * math.pi * f / r
    return c * z * z / (1 + z * z), c * z / (1 + z * z)


ex = []
for c, r, f in ((3.56, 600.0, 100.0), (3.56, 600.0, 1000.0), (20.1, 9.0e7, 1000.0)):
    h, q = lagging(c, r, f)
    ex.append(dict(c=c, r=r, f=f, h=h, q=q))
atoms.append(atom(
    "sse.sound.lagging_heat",
    [("sound.vibration_heat", "c"), ("sound.waking_rate", "r"), ("sound.pitch", "f")],
    [("sound.heat_left_out", "h"), ("sound.heat_out_of_step", "q")],
    [],
    [LL59, PL07],
    "h = c z²/(1 + z²), q = c z/(1 + z²), z = 2π f / rate",
    "How much of the shaking a sound is too quick for",
    "z = 2 * pi * f / r\nh = c * z * z / (1 + z * z)\nq = c * z / (1 + z * z)",
    {"c": port("sound.vibration_heat", HEAT, "heat the shaking holds for each degree"),
     "r": port("sound.waking_rate", "s-1", "how many times a second the shaking could catch up"),
     "f": port("sound.pitch", "s-1", "pitch of the sound, waves a second")},
    {"h": port("sound.heat_left_out", HEAT, "heat that never joins in, because the wave has passed"),
     "q": port("sound.heat_out_of_step", HEAT, "heat that joins in late and takes energy from the wave")},
    {"text": "Landau and Lifshitz 1987, Fluid Mechanics, section 81", "where": "a gas with one slow inner motion, c/(1 − iωτ)", "url": "https://ci.nii.ac.jp/ncid/BA01280223"},
    "A low note squeezes the air slowly, so the molecules have time to shake along. A high note is over before they start. In between, they shake at the wrong moment and soak the sound up.",
    "The real and imaginary parts of c/(1 + iωτ), written as what is missing from the full heat. The loss peaks where the pitch matches the waking rate: about 240 Hz in the thin air of Mars, and millions of hertz in the thick air of Venus.",
    ex))


# 5. The wave itself: speed and the loss from lagging.
def wave(Cp, h, q, M, T, f):
    cr = Cp - R - h
    D = (cr + R) ** 2 + q * q
    yr = (cr * (cr + R) + q * q) / D
    yi = q * R / D
    re = math.sqrt((math.sqrt(yr * yr + yi * yi) + yr) / 2)
    im = yi / (2 * re)
    s = math.sqrt(M / (R * T))
    return 1 / (s * re), 2 * math.pi * f * s * im


ex = []
for Cp, h, q, M, T, f in ((29.12, 0.0, 0.0, 0.029, 288.15, 1000.0), (34.0, 2.0, 1.2, 0.0435, 210.0, 240.0), (50.6, 0.0, 0.002, 0.0434, 737.0, 1000.0), (24.6, 0.0, 0.0, 0.00226, 165.0, 1000.0)):
    v, k = wave(Cp, h, q, M, T, f)
    ex.append(dict(Cp=Cp, h=h, q=q, M=M, T=T, f=f, v=v, k=k))
atoms.append(atom(
    "sse.sound.wave",
    [("sound.air_heat", "Cp"), ("sound.heat_left_out", "h"), ("sound.heat_out_of_step", "q"), ("material.molar_mass", "M"), ("atmosphere.temperature", "T"), ("sound.pitch", "f")],
    [("sound.speed", "v"), ("sound.lag_loss", "k")],
    [],
    [LL59, PL07, MAU22],
    "(k c₀/ω)² = C_v(ω)/C_p(ω), c₀² = R T/M",
    "How fast sound goes, and what the lag takes from it",
    "Cv = Cp - R - h\nd = (Cv + R) * (Cv + R) + q * q\nyr = (Cv * (Cv + R) + q * q) / d\nyi = q * R / d\nn = sqrt((sqrt(yr * yr + yi * yi) + yr) / 2)\ns = sqrt(M / (R * T))\nv = 1 / (s * n)\nk = 2 * pi * f * s * yi / (2 * n)",
    {"Cp": port("sound.air_heat", HEAT, "heat a mole of the air takes for each degree, at steady pressure"),
     "h": port("sound.heat_left_out", HEAT, "heat too slow to join in at this pitch"),
     "q": port("sound.heat_out_of_step", HEAT, "heat that joins in late at this pitch"),
     "M": port("material.molar_mass", "kg mol-1", "mean molar mass of the air"),
     "T": port("atmosphere.temperature", "K", "temperature of the air"),
     "f": port("sound.pitch", "s-1", "pitch of the sound, waves a second"),
     "R": R_PORT},
    {"v": port("sound.speed", "m s-1", "speed of sound at this pitch"),
     "k": port("sound.lag_loss", "m-1", "share of the wave's height lost each metre to the lag")},
    {"text": "Landau and Lifshitz 1987, Fluid Mechanics, section 81; Petculescu and Lueptow 2007, Icarus 186, 413", "doi": "10.1016/j.icarus.2006.09.014", "where": "the effective wavenumber from the effective heat capacities"},
    "Sound runs fast through hot, light gas and slowly through cold, heavy gas. On Mars high notes even arrive a little before low ones.",
    "Laplace's speed with heat capacities that depend on pitch. The wave number is complex: its real part gives the speed and its imaginary part the loss. An ideal gas throughout; the real carbon dioxide at Venus's surface departs from it by under one percent.",
    ex, constants={"R": "sheet/R_gas"}))


# 6. The loss every gas has.
def viscous(mu, b, rho, v, f, Cp):
    w = 2 * math.pi * f
    g = Cp / (Cp - R)
    return w * w * mu / (2 * rho * v ** 3) * (4 / 3 + b + (g - 1) * (1 + 1.25 * R / Cp))


atoms.append(atom(
    "sse.sound.viscous_loss",
    [("air.viscosity", "mu"), ("sound.spin_stickiness", "b"), ("air.density", "rho"), ("sound.speed", "v"), ("sound.pitch", "f"), ("sound.air_heat", "Cp")],
    [("sound.viscous_loss", "k")],
    [par("eucken", "e", 1.25, [1.0, 1.5], "how much heat a gas carries beside its stickiness: conductivity = μ (C_p + 1.25 R)/M (Eucken)")],
    [LL59, CRA12, BC01],
    "α = ω² μ/(2 ρ c³) (4/3 + μ_b/μ + (γ − 1)(1 + 1.25 R/C_p))",
    "How much sound every gas swallows",
    "w = 2 * pi * f\nk = w * w * mu / (2 * rho * v * v * v) * (4 / 3 + b + R / (Cp - R) * (1 + e * R / Cp))",
    {"mu": port("air.viscosity", "Pa s", "how sticky the air is"),
     "b": port("sound.spin_stickiness", "1", "extra stickiness from molecules that spin, over the plain kind"),
     "rho": port("air.density", "kg m-3", "density of the air"),
     "v": port("sound.speed", "m s-1", "speed of sound at this pitch"),
     "f": port("sound.pitch", "s-1", "pitch of the sound, waves a second"),
     "Cp": port("sound.air_heat", HEAT, "heat a mole of the air takes for each degree, at steady pressure"),
     "e": port("model.eucken", "1", "heat carried beside stickiness, in gas constants"),
     "R": R_PORT},
    {"k": port("sound.viscous_loss", "m-1", "share of the wave's height lost each metre to stickiness and heat flow")},
    {"text": "Landau and Lifshitz 1987, Fluid Mechanics, section 79", "where": "equation 79.6, with Eucken's heat conductivity", "url": "https://ci.nii.ac.jp/ncid/BA01280223"},
    "Moving air rubs against itself, and squeezed air leaks its warmth. Both eat the sound, and high notes far more than low ones. Thin air is the worst.",
    "The classical Stokes-Kirchhoff loss with the bulk viscosity of rotation (Cramer 2012). It grows with the square of the pitch and falls with density, so the 6 mbar of Mars swallows a hiss within metres.",
    [dict(mu=mu, b=b, rho=rho, v=v, f=f, Cp=Cp, e=1.25, k=viscous(mu, b, rho, v, f, Cp)) for mu, b, rho, v, f, Cp in ((1.8e-5, 0.66, 1.2, 343.0, 1000.0, 29.1), (1.07e-5, 0.41, 0.0149, 237.0, 4000.0, 34.0))],
    constants={"R": "sheet/R_gas"}))

# 7. Density of the air.
atoms.append(atom(
    "sse.air.ideal_gas_density",
    [("atmosphere.surface_pressure", "p"), ("material.molar_mass", "M"), ("atmosphere.temperature", "T")],
    [("air.density", "rho")],
    [],
    [LL59],
    "ρ = p M/(R T)",
    "How dense the air is",
    "rho = p * M / (R * T)",
    {"p": port("atmosphere.surface_pressure", "Pa", "pressure of the air"),
     "M": port("material.molar_mass", "kg mol-1", "mean molar mass of the air"),
     "T": port("atmosphere.temperature", "K", "temperature of the air"),
     "R": R_PORT},
    {"rho": port("air.density", "kg m-3", "density of the air")},
    {"text": "Landau and Lifshitz 1987, Fluid Mechanics, section 64", "where": "the ideal gas", "url": "https://ci.nii.ac.jp/ncid/BA01280223"},
    "Squeeze air and it gets denser; warm it and it thins out.",
    "The ideal gas law.",
    [dict(p=p, M=M, T=T, rho=p * M / (R * T)) for p, M, T in ((95000.0, 0.029, 288.15), (600.0, 0.0434, 210.0), (9.2e6, 0.0434, 737.0))],
    constants={"R": "sheet/R_gas"}))

# 8. How hard a small source pushes.
atoms.append(atom(
    "sse.sound.source_pressure",
    [("air.density", "rho")],
    [("sound.shout_pressure", "p")],
    [par("shout_strength", "a", 5.3, [0.5, 20.0], "how hard a shout pushes air in and out, m³/s²: 88 decibels at one metre in 1.2 kg/m³"),
     par("near_distance", "r", 1.0, [0.5, 2.0], "distance the pressure is given at, m")],
    [LL59, LP09],
    "p = ρ Q̈/(4π r)",
    "How loud the same shout starts out",
    "p = rho * a / (4 * pi * r)",
    {"rho": port("air.density", "kg m-3", "density of the air"),
     "a": port("model.shout_strength", "m3 s-2", "how hard the shout pushes air in and out"),
     "r": port("model.near_distance", "m", "distance the pressure is given at")},
    {"p": port("sound.shout_pressure", "Pa", "pressure of the shout at that distance")},
    {"text": "Landau and Lifshitz 1987, Fluid Mechanics, section 74", "where": "sound from a small pulsing source", "url": "https://ci.nii.ac.jp/ncid/BA01280223"},
    "The same shout is louder in thick air, because there is more of it to push.",
    "A source small beside its wavelength, moving the same volume of air in every world. Real lungs and vocal folds would push harder against thick air and move less; that is not in here.",
    [dict(rho=rho, a=5.3, r=1.0, p=rho * 5.3 / (4 * math.pi)) for rho in (1.2, 0.0149, 65.0)]))


# 9. How far it carries.
def reach(p, k, t=6.3e-4, r=1.0):
    x = k * r * p / t
    w = math.log(1 + x)
    for _ in range(4):
        w = w * (1 + math.log(x / w)) / (1 + w)
    return w / k


atoms.append(atom(
    "sse.sound.shout_reach",
    [("sound.shout_pressure", "p"), ("sound.loss", "k")],
    [("sound.shout_reach", "d")],
    [par("faintest", "t", 6.3e-4, [2e-5, 2e-2], "faintest shout made out, Pa: 30 decibels, a quiet place"),
     par("near_distance", "r", 1.0, [0.5, 2.0], "distance the starting pressure is given at, m")],
    [LL59, BC01],
    "p (r/d) e^(−α d) = faintest",
    "How far away a shout can be made out",
    "x = k * r * p / t\na = ln(1 + x)\nb = a * (1 + ln(x / a)) / (1 + a)\nc = b * (1 + ln(x / b)) / (1 + b)\ne = c * (1 + ln(x / c)) / (1 + c)\nw = e * (1 + ln(x / e)) / (1 + e)\nd = w / k",
    {"p": port("sound.shout_pressure", "Pa", "pressure of the shout close by"),
     "k": port("sound.loss", "m-1", "share of the wave's height lost each metre at the shout's pitch"),
     "t": port("model.faintest", "Pa", "faintest shout made out"),
     "r": port("model.near_distance", "m", "distance the starting pressure is given at")},
    {"d": port("sound.shout_reach", "m", "how far the shout can be made out")},
    {"text": "Bass and Chambers 2001, The Journal of the Acoustical Society of America 109, 3069", "doi": "10.1121/1.1365424", "where": "spreading and absorption together"},
    "A shout spreads out and gets soaked up as it goes. On Mars it is gone within metres. On Titan it could carry for kilometres.",
    "Spreading as 1/d and absorption as e^(−α d) meet the threshold at Lambert's W of α r p/t; four Newton steps reach it to better than one part in a million. Still air: wind, the ground and layers of warm air, which bend sound over kilometres, are left out.",
    [dict(p=p, k=k, t=6.3e-4, r=1.0, d=reach(p, k)) for p, k in ((0.5, 1e-3), (0.0063, 0.12), (0.5, 1e-6), (27.0, 6e-4))]))

# 10. The resonances of a mouth and throat.
atoms.append(atom(
    "sse.sound.tract_resonance",
    [("sound.speed", "v")],
    [("sound.tract_pitch", "F")],
    [par("tract_length", "L", 0.17, [0.02, 2.0], "length of the speaker's mouth and throat, m: 0.17 is a grown human's; another species has its own")],
    [LP09],
    "F = c/(4 L)",
    "The lowest note a mouth rings at",
    "F = v / (4 * L)",
    {"v": port("sound.speed", "m s-1", "speed of sound in the breath, taken as the air outside"),
     "L": port("model.tract_length", "m", "length of the speaker's mouth and throat")},
    {"F": port("sound.tract_pitch", "s-1", "the lowest note the mouth and throat ring at")},
    {"text": "Leighton and Petculescu 2009, Acoustics Today 5(3), 17", "where": "a voice's resonances follow the speed of sound", "url": "https://acousticstoday.org/issues/2009AT/Jul2009/files/basic-html/page18.html"},
    "Your mouth is a small pipe. Fill it with a light gas and it rings higher, which is why helium makes a squeaky voice.",
    "A tube closed at the vocal folds and open at the lips. All its resonances move together with the speed of sound, so the ratio between two airs is the shift of the whole voice's colour.",
    [dict(v=v, L=0.17, F=v / 0.68) for v in (340.0, 237.0, 936.0)]))


# 11. The pitch of the folds.
def folds(rho, d=0.005, m=1.4):
    return 1 / math.sqrt(1 + rho * d / m)


atoms.append(atom(
    "sse.sound.fold_pitch",
    [("air.density", "rho")],
    [("sound.fold_share", "s")],
    [par("carried_depth", "d", 0.005, [0.0, 0.02], "depth of air that swings with the vocal folds, m: about half their width"),
     par("fold_mass", "m", 1.4, [0.5, 5.0], "mass of the swinging part of the folds over its area, kg/m²")],
    [LP09],
    "s = 1/√(1 + ρ d/m)",
    "How much thick air slows a voice's own note",
    "s = 1 / sqrt(1 + rho * d / m)",
    {"rho": port("air.density", "kg m-3", "density of the air"),
     "d": port("model.carried_depth", "m", "depth of air that swings with the folds"),
     "m": port("model.fold_mass", "kg m-2", "mass of the swinging part of the folds over its area")},
    {"s": port("sound.fold_share", "1", "the voice's note, over its note with no air to push")},
    {"text": "Leighton and Petculescu 2009, Acoustics Today 5(3), 17", "where": "thick air loads the vocal folds and lowers the pitch on Venus", "url": "https://acousticstoday.org/issues/2009AT/Jul2009/files/basic-html/page18.html"},
    "Thick air is heavy. Vocal folds have to swing it too, so on Venus everyone would speak a little deeper.",
    "A swinging mass with some air carried along. The two sizes are estimates, so the shift is only roughly known: about a tenth lower at Venus's surface, and nothing you could hear in thinner air.",
    [dict(rho=rho, d=0.005, m=1.4, s=folds(rho)) for rho in (1.2, 0.0149, 65.0)]))

d = {"format": "sse.formulas/1", "family": "sound",
     "about": "Physics blocks whose maths is a formula: how sound travels through a world's own air, and what that air does to a voice (AS2). The gases' numbers are rows of the weather pack (packs/base-weather, weather.sound); crates/sse-weather/src/sound_air.rs runs the blocks over them.",
     "atoms": atoms}
text = json.dumps(d, indent=1, ensure_ascii=False) + "\n"
if "--check" in sys.argv:
    with open(OUT, encoding="utf-8") as f:
        if f.read() != text:
            sys.exit("sound.json is stale: run python3 scripts/build-sound-blocks.py")
else:
    with open(OUT, "w", encoding="utf-8") as f:
        f.write(text)
