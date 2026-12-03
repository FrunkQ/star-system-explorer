"""Write packs/base-physics/formulas/tide-orbits.json: the orbit side of tidal heat (track HF, package HF6.1;
handover/design/SSE4-tidal-orbits-design.md sections 3.1 to 3.6, block list in section 7).

The host's tide pushes each moon outward and slows the host's spin; for moons held in step the push pays for their
heat. Each block is a formula with its cited source and a worked example, worked here in Python from the same
equation the block holds; the block loader runs every example again in Rust, so a slip in either fails.

HF6.1 publishes what these give beside the measured orbits (the kernel's tide budget of each moon); HF6.2 reads
sse.tides.rounded_heat to round off lone moons; HF6.3 marches the moons through time.

Run: python3 scripts/build-tide-orbit-blocks.py   (--check to compare only)
"""

import importlib.util
import json
import math
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / "packs/base-physics/formulas/tide-orbits.json"
_spec = importlib.util.spec_from_file_location("melt_blocks", HERE / "build-melt-blocks.py")
_melt = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_melt)
block, ex, ABOUT, G = _melt.block, _melt.ex, _melt.ABOUT, _melt.G

MURRAY = _melt.MURRAY
LAINEY09 = _melt.LAINEY09
FULLER16 = ("Fuller, J., Luan, J. and Quataert, E. 2016, MNRAS 458, 3867: resonance locking as the source of rapid "
            "tidal migration in the Jupiter and Saturn moon systems. doi:10.1093/mnras/stw609")
LAINEY20 = ("Lainey, V. et al. 2020, Nature Astronomy 4, 1053: resonance locking in giant planets indicated by the "
            "rapid orbital expansion of Titan. doi:10.1038/s41550-020-1120-5")
MEYER07 = ("Meyer, J. and Wisdom, J. 2007, Icarus 188, 535: tidal heating in Enceladus (the heat a moon held in "
           "resonance sheds in equilibrium). doi:10.1016/j.icarus.2006.12.007")

blocks = []


# ------------------------------------------------------------ the host's push
def host_torque(kq, m, Rh, M, a, W):
    n = math.sqrt(G * M / a ** 3)
    s = 1.0 if W > n else (-1.0 if W < n else 0.0)
    return 1.5 * kq * G * m * m * Rh ** 5 / a ** 6 * s, n


io_t, io_n = host_torque(1.1e-5, 8.93e22, 7.0e7, 1.9e27, 4.217e8, 1.7585e-4)
ph_t, _ = host_torque(0.003, 1.0659e16, 3.3895e6, 6.4171e23, 9.376e6, 7.088e-5)
assert io_t > 0 and ph_t < 0
blocks.append(block(
    "sse.tides.host_torque", "How hard a host's tide pushes a moon along its orbit",
    "T = (3/2) (k2/Q)_host G m² R_host⁵ / a⁶ · sign(Ω_host − n),  n = √(G M / a³)",
    "n = sqrt(G * M / (a * a * a))\nr5 = Rh * Rh * Rh * Rh * Rh\na6 = a * a * a * a * a * a\n"
    "s = if W > n then 1 else if W < n then -1 else 0\nT = 3/2 * kq * G * m * m * r5 / a6 * s",
    {"kq": ("tides.host_k2_over_q", "1", "how strongly the host flexes and loses energy under the moon's tide (its k2/Q)", "host_k2_over_q"),
     "m": ("body.mass", "kg", "mass of the moon", "mass"),
     "Rh": ("tides.host_radius", "m", "radius of the host", "host_radius"),
     "M": ("orbit.host_mass", "kg", "mass of the host", "host_mass"),
     "a": ("orbit.semi_major_axis", "m", "size of the moon's orbit", "semi_major_axis"),
     "W": ("tides.host_spin_rate", "s-1", "how fast the host turns, against the moon's way round (negative for a moon going backwards)", "host_spin_rate"),
     "G": ("constant.G", "m3 kg-1 s-2", "gravitational constant", "")},
    {"T": ("tides.host_torque", "kg m2 s-2", "the push of the host's tide on the moon's orbit (outward when positive)", "torque"),
     "n": ("tides.frequency", "s-1", "the moon's orbital rate (mean motion)", "mean_motion")},
    {"text": "Murray, C. D. and Dermott, S. F. 1999, Solar System Dynamics, Cambridge University Press", "doi": "10.1017/CBO9781139174817",
     "where": "the tidal torque of a satellite's tide on its planet, section 4.9 (eq. 4.160): outward outside the distance where the orbit matches the host's spin, inward inside it or for a moon going backwards"},
    [MURRAY, LAINEY09],
    "A moon raises a tide on its planet. The planet's spin drags that bulge a little ahead of the moon, and its pull "
    "drags the moon forward, so the moon slowly moves out and the planet's day grows longer. A moon closer in than "
    "the planet's day, or going round backwards, is pulled in instead: Phobos is falling towards Mars.",
    "The secular tidal torque on a satellite from the tide it raises on its host, (3/2) (k2/Q)_h G m² R_h⁵ / a⁶, with "
    "the sign of the host's spin rate less the mean motion. The host's k2/Q is measured for Jupiter and Saturn from "
    "their moons' motion; it is the least known number in the whole sum.",
    [ex({"kq": 1.1e-5, "m": 8.93e22, "Rh": 7.0e7, "M": 1.9e27, "a": 4.217e8, "W": 1.7585e-4}, {"T": io_t, "n": io_n}),
     ex({"kq": 0.003, "m": 1.0659e16, "Rh": 3.3895e6, "M": 6.4171e23, "a": 9.376e6, "W": 7.088e-5}, {"T": ph_t, "n": math.sqrt(G * 6.4171e23 / 9.376e6 ** 3)})],
    constants={"G": "constants/G"},
    positive=["kq", "m", "Rh", "M", "a"]))


# ------------------------------------------------------- resonance locking
def locking_torque(m, M, a, t, B=2.0):
    return m * math.sqrt(G * M * a) / (2.0 * B * t)


age = 4.5e9 * 365.25 * 86400.0
mi_t = locking_torque(6.6e19, 8.681e25, 1.299e8, age)
blocks.append(block(
    "sse.tides.resonance_locking_torque", "The push on a moon of a giant whose tides keep step with its moons",
    "T = L / (2 B t),  L = m √(G M a)",
    "L = m * sqrt(G * M * a)\nT = L / (2 * B * t)",
    {"m": ("body.mass", "kg", "mass of the moon", "mass"),
     "M": ("orbit.host_mass", "kg", "mass of the host", "host_mass"),
     "a": ("orbit.semi_major_axis", "m", "size of the moon's orbit", "semi_major_axis"),
     "t": ("body.age", "s", "age of the system (its moons formed with it)", "age"),
     "B": ("model.locking_time_over_age", "1", "how many system ages a moon takes to drift its own distance", ""),
     "G": ("constant.G", "m3 kg-1 s-2", "gravitational constant", "")},
    {"T": ("tides.host_torque", "kg m2 s-2", "the push of the host's tide on the moon's orbit (outward when positive)", "torque")},
    {"text": "Fuller, J., Luan, J. and Quataert, E. 2016, MNRAS 458, 3867", "doi": "10.1093/mnras/stw609",
     "where": "resonance locking: a moon migrates on a time comparable to the system's age, whatever its distance (section 4); Lainey et al. 2020 find Titan and five other moons of Saturn drifting so"},
    [FULLER16, LAINEY20],
    "Inside a giant planet, waves ring at frequencies that change as the planet ages. A moon whose tide matches one "
    "is held there and drifts outward as fast as the planet changes, on a time about the system's age, whatever its "
    "distance. Titan is drifting that fast.",
    "Resonance locking (Fuller et al. 2016): each moon's tidal migration time a / (da/dt) is about the host's "
    "evolution time, here B times the system's age, so the torque follows from the moon's angular momentum alone, "
    "T = L / (2 B t). One number for every giant with no measured k2/Q; a law in the fudge register until theory settles.",
    [ex({"m": 6.6e19, "M": 8.681e25, "a": 1.299e8, "t": age}, {"T": mi_t})],
    params=[("locking_time_over_age", "B", 2.0, [0.1, 100.0],
             "how many system ages a moon takes to drift its own distance (Jupiter about 0.8 and Saturn 1.7 by hand at their heated moons; Fuller et al. 2016)")],
    constants={"G": "constants/G"},
    positive=["m", "M", "a", "t"]))


# --------------------------------------------- the balance of a set in step
def set_heat(sT, sL, snT, snL):
    return snT - sT * snL / sL, 2.0 * sT / sL


def laplace():
    M, Rh, kq, W = 1.898e27, 7.1492e7, 1.1e-5, 1.7585e-4
    sT = sL = snT = snL = 0.0
    for m, a in ((8.93e22, 4.217e8), (4.80e22, 6.709e8), (1.482e23, 1.0704e9)):
        t, n = host_torque(kq, m, Rh, M, a, W)
        L = m * math.sqrt(G * M * a)
        sT, sL, snT, snL = sT + t, sL + L, snT + n * t, snL + n * L
    return sT, sL, snT, snL


lp = laplace()
lh, ld = set_heat(*lp)
assert 6.0e13 < lh < 7.0e13, lh  # the design's hand check: 6.5e13 W
blocks.append(block(
    "sse.tides.locked_set_heat", "The heat moons held in step must shed, paid for by their host's spin",
    "H = Σ nᵢTᵢ − ΣTᵢ · Σ(nᵢLᵢ) / ΣLᵢ,   (da/dt)/a = 2 ΣTᵢ / ΣLᵢ",
    "H = snT - sT * snL / sL\nd = 2 * sT / sL",
    {"sT": ("tides.torque_sum", "kg m2 s-2", "the host's push on all the moons of the set together", "torque_sum"),
     "sL": ("tides.angular_momentum_sum", "kg m2 s-1", "the moons' orbital angular momentum together", "angular_momentum_sum"),
     "snT": ("tides.power_sum", "W", "each moon's push times its orbital rate, added up: the work the host's spin does", "power_sum"),
     "snL": ("tides.orbit_energy_rate_sum", "kg m2 s-2", "each moon's angular momentum times its orbital rate, added up", "orbit_energy_rate_sum")},
    {"H": ("tides.set_heat", "W", "heat the set must shed to stay in step", "heat"),
     "d": ("tides.drift_rate", "s-1", "how fast the whole set moves out, (da/dt)/a", "drift_rate")},
    {"text": "Meyer, J. and Wisdom, J. 2007, Icarus 188, 535", "doi": "10.1016/j.icarus.2006.12.007",
     "where": "the equilibrium heat of a moon pair held in resonance from the host's torques (section 3), here for any number of moons as in SSE4's tidal orbits design section 3.4: the set keeps its period ratios, so every orbit grows at one rate; angular momentum gives the drift and energy the heat. It needs no rock or ice numbers. The one-moon case is the host's power ceiling less what the orbit takes up, and Meyer and Wisdom 2007 give the same balance for Enceladus and Dione"},
    [MURRAY, MEYER07],
    "Io, Europa and Ganymede go round in step: four Io laps to two of Europa's and one of Ganymede's. Jupiter's tides "
    "push all three outward together, and to stay in step they must lose energy as heat. That is why Io is the most "
    "volcanic place known, and why its heat is set by Jupiter, not by Io's rocks.",
    "For moons locked in a chain of resonances the ratios of their orbits are fixed, so (da/dt)/a is shared. From "
    "ΣL̇ = ΣT and L ∝ √a the set drifts at 2ΣT/ΣL; the host's spin does work ΣnT, the orbits take up ΣT ΣnL/ΣL, and "
    "the rest, H, is heat the set must shed for long. Shared among the members by their own heating at the "
    "eccentricities the resonance forces; the innermost takes nearly all of it.",
    [ex({"sT": lp[0], "sL": lp[1], "snT": lp[2], "snL": lp[3]}, {"H": lh, "d": ld})],
    positive=["sL"]))


# --------------------------------------- a lone moon's orbit rounds off
def rounding(m, a, n, e, P):
    return m * a * a * n * n * e * e / P


io_p = 10.5 * 0.015 * G * 1.898e27 ** 2 * 1.8216e6 ** 5 * io_n * 0.0041 ** 2 / 4.217e8 ** 6
io_tau = rounding(8.93e22, 4.217e8, io_n, 0.0041, io_p)
assert 1.0e12 < io_tau < 1.0e13, io_tau / 3.15576e7  # the design's 1.5e5 years at Im k2 0.015
blocks.append(block(
    "sse.tides.eccentricity_damping", "How fast a moon's own tides round off its orbit",
    "τₑ = m a² n² e² / P,   e(t) = e₀ exp(−t / τₑ)",
    "tau = m * a * a * n * n * e * e / P",
    {"m": ("body.mass", "kg", "mass of the moon", "mass"),
     "a": ("orbit.semi_major_axis", "m", "size of the moon's orbit", "semi_major_axis"),
     "n": ("tides.frequency", "s-1", "the moon's orbital rate (mean motion)", "mean_motion"),
     "e": ("orbit.eccentricity", "1", "how stretched the orbit is", "eccentricity"),
     "P": ("tides.heating_power", "W", "the heat its own tides make", "power")},
    {"tau": ("tides.rounding_time", "s", "time for the stretch of the orbit to fall by a factor e (2.718) if nothing holds it", "rounding_time")},
    {"text": "Murray, C. D. and Dermott, S. F. 1999, Solar System Dynamics, Cambridge University Press", "doi": "10.1017/CBO9781139174817",
     "where": "the heat made in a synchronous moon comes out of its orbit's energy at fixed angular momentum (section 4.10): the orbit's eccentric energy is m a² n² e² / 2 and falls as e², so its e-folding time is m a² n² e² / P"},
    [MURRAY],
    "A moon on a stretched orbit is squeezed every lap, and the heat comes out of the orbit itself, so the orbit "
    "slowly rounds off. Alone, Io would be on a round orbit in a few hundred thousand years; it stays stretched only "
    "because Europa and Ganymede keep tugging it.",
    "For small e at fixed angular momentum, the orbit's energy above a circle is m a² n² e² / 2; heating P drains "
    "it, so e decays exponentially on τₑ = m a² n² e² / P, which is independent of e. The host's own tide adds a "
    "small term that raises e; it matters for the Moon and is not in this block.",
    [ex({"m": 8.93e22, "a": 4.217e8, "n": io_n, "e": 0.0041, "P": io_p}, {"tau": io_tau})],
    positive=["m", "a", "n", "P"]))


# --------------------------------------- HF6.2: a lone moon's heat as its orbit rounds off
def rounded_heat(P0, t, tau):
    return P0 * math.exp(-2.0 * t / tau)


GYR = 1e9 * 365.25 * 86400.0
# The Moon alone from a stretch of 0.055 at its birth: its rounding time is 2.5 Gyr, so 4.5 Gyr on it makes
# exp(-3.6) of its birth heat.
moon_p = rounded_heat(1.0e-6, 4.5 * GYR, 2.5 * GYR)
assert 0.02e-6 < moon_p < 0.03e-6, moon_p
blocks.append(block(
    "sse.tides.rounded_heat", "A lone moon's own tidal heat as its orbit rounds off",
    "P(t) = P₀ exp(−2t / τₑ)",
    "P = P0 * exp(-2 * t / tau)",
    {"P0": ("tides.birth_heating_power", "W", "the heat its own tides made on the orbit it was born on", "birth_power"),
     "t": ("body.age", "s", "time since the moon formed", "age"),
     "tau": ("tides.rounding_time", "s", "its orbit's rounding time", "rounding_time")},
    {"P": ("tides.heating_power", "W", "the heat its own tides make at that age", "power")},
    {"text": "Murray, C. D. and Dermott, S. F. 1999, Solar System Dynamics, Cambridge University Press", "doi": "10.1017/CBO9781139174817",
     "where": "the stretch of a lone synchronous moon's orbit falls as e₀ exp(−t/τₑ) (section 4.10), and its tidal heat goes as e², so the heat falls on half the rounding time"},
    [MURRAY],
    "Nothing keeps a lone moon's orbit stretched, so its tides round it off and their heat dies away with it. A "
    "moon close to its planet is quiet within a few million years; the Moon, far out, still keeps most of its "
    "stretch after 4.5 billion years.",
    "Tidal heat goes as e², and e falls as exp(−t/τₑ) with τₑ fixed for a moon (eccentricity_damping), so the heat "
    "falls as exp(−2t/τₑ). The law is linear in P₀, so it holds alike for the heat per area. The host's own tide, "
    "which raises e a little, is not in it.",
    [ex({"P0": 1.0e-6, "t": 4.5 * GYR, "tau": 2.5 * GYR}, {"P": moon_p})],
    positive=["tau"]))


# --------------------------------------- HF4c.2: an ice shell over an ocean
BEUTHE15 = ("Beuthe, M. 2015, Icarus 248, 109: tides on Europa, the membrane paradigm (the membrane spring constant, the "
            "Love numbers of a rigid mantle under an ocean, crust heating from Im Lambda). doi:10.1016/j.icarus.2014.10.027")
GOLDSBY01 = ("Goldsby, D. L. and Kohlstedt, D. L. 2001, JGR 106, 11017: superplastic deformation of ice (activation energy "
             "of diffusion creep). doi:10.1029/2000JB900336")
R_GAS = 8.314462618


def ice_shell(mu, eta, Ea, k, Tm, Ts, q, w, rw, rho, g, R, nu):
    d = k * Tm * math.log(Tm / Ts) / q
    l = k * Tm * Tm * R_GAS / (Ea * q)
    x = mu / (w * eta)
    f = math.exp(-d / l)
    I = mu * l * (math.atan(x) - math.atan(x * f))
    J = mu * l * (d / l - 0.5 * math.log(1 + x * x) + 0.5 * math.log(1 + x * x * f * f))
    F = 8 * (1 + nu) / (5 + nu) / (rw * g * R * R)
    z = rw / rho
    h = 5 / (5 - 3 * z)
    u = 1 + F * J * h
    v = F * I * h
    D = u * u + v * v
    return 0.6 * z * h * v / D, 0.6 * z * h * u / D, d, l


# Europa under a 0.02 W/m2 shell (brine melting at 270 K): Im k2 near 1e-3, a shell about 30 km thick.
eu = ice_shell(3.5e9, 1.0e14, 5.94e4, 2.4, 270.0, 100.0, 0.02, 2.05e-5, 1000.0, 3013.0, 1.315, 1.5608e6, 0.33)
assert 3e-4 < eu[0] < 3e-3 and 25e3 < eu[2] < 40e3, eu
# Fluid limit (no shell): k2 -> (3/5) z h0, the rigid-mantle ocean's k2 (Beuthe 2015 eq. 44).
fl = ice_shell(1.0e-3, 1.0e14, 5.94e4, 2.4, 270.0, 100.0, 0.02, 2.05e-5, 1000.0, 3013.0, 1.315, 1.5608e6, 0.33)
assert abs(fl[1] - 0.6 * (1000 / 3013) * 5 / (5 - 3 * 1000 / 3013)) < 1e-6, fl
blocks.append(block(
    "sse.tides.ice_shell_response", "How an ice shell floating on an ocean gives and lags under a tide",
    "Λ = 8(1+ν)/(5+ν) ∫μ dz / (ρ_w g R²);  h₂ = h₂°/(1 + Λ h₂°),  h₂° = 5/(5 − 3ρ_w/ρ̄);  k₂ = (3/5)(ρ_w/ρ̄) h₂",
    "d = k * Tm * ln(Tm / Ts) / q\nl = k * Tm * Tm * Rg / (Ea * q)\nx = mu / (w * eta)\nf = exp(-d / l)\ny = x * x\n"
    "I = mu * l * (atan2(x, 1) - atan2(x * f, 1))\nJ = mu * (d + l * ln((1 + y * f * f) / (1 + y)) / 2)\n"
    "z = rw / rho\nh = 5 / (5 - 3 * z)\nF = 8 * (1 + nu) / (5 + nu) / (rw * g * R * R) * h\nu = 1 + F * J\nv = F * I\n"
    "e = 3/5 * z * h / (u * u + v * v)\nki = e * v\nkr = e * u",
    {"mu": ("interior.rigidity", "kg m-1 s-2", "how stiff the ice is (its elastic shear modulus)", "rigidity"),
     "eta": ("interior.viscosity", "kg m-1 s-1", "how slowly the ice creeps near its melting point", "viscosity"),
     "Ea": ("interior.creep_activation_energy", "J mol-1", "how fast the ice stiffens as it cools (activation energy of its creep)", "activation"),
     "k": ("interior.thermal_conductivity", "W m-1 K-1", "how well the ice conducts heat at its melting point", "conductivity"),
     "Tm": ("layer.base_temperature", "K", "temperature at the shell's base, where it melts", "melting_temperature"),
     "Ts": ("layer.top_temperature", "K", "temperature at the surface", "surface_temperature"),
     "q": ("layer.conductive_heat_flow", "W m-2", "heat leaving through the shell", "heat_flow"),
     "w": ("tides.frequency", "s-1", "how fast the tide flexes it (the orbit's mean motion for a locked moon)", "frequency"),
     "rw": ("layer.density", "kg m-3", "density of the ocean under the shell", "ocean_density"),
     "rho": ("body.bulk_density", "kg m-3", "mean density of the world", "density"),
     "g": ("body.surface_gravity", "m s-2", "gravity at the surface", "gravity"),
     "R": ("body.radius", "m", "radius of the world", "radius"),
     "nu": ("interior.poisson_ratio", "1", "how much the ice thins sideways as it is stretched (Poisson's ratio)", "poisson_ratio"),
     "Rg": ("constant.R_gas", "J mol-1 K-1", "gas constant", "")},
    {"ki": ("tides.im_k2", "1", "share of the tide's work the shell turns to heat (Im k2)", "im_k2"),
     "kr": ("tides.re_k2", "1", "how far the world's shape follows the tide (Re k2)", "re_k2"),
     "d": ("layer.thickness", "m", "thickness of the ice shell that conducts the heat", "shell_thickness"),
     "l": ("layer.thickness", "m", "thickness of the warm ice at the shell's base that creeps and makes the heat", "soft_thickness")},
    {"text": "Beuthe, M. 2015, Icarus 248, 109", "doi": "10.1016/j.icarus.2014.10.027",
     "where": "section 4: the membrane spring constant Λ = 8(1+ν̄)/(5+ν̄) μ̄ d/(ρgR²) with μ̄ the shell's mean shear modulus (eq. 10), the k₂-h₂ relation (1+Λ)h₂ = 1+k₂ and the rigid-mantle Love numbers h₂ = h₂°/(1+Λh₂°), h₂° = 5/(5−3ρ/ρ̄); the heat made in the shell goes with Im Λ (section 7.4)"},
    [BEUTHE15, GOLDSBY01],
    "A moon with an ocean under its ice flexes far more than a solid one: the ocean lets the whole surface rise and "
    "fall, and the ice shell, floating on it, is stretched every orbit. Cold ice is stiff and stores the stretch like "
    "a spring; the warm ice at the shell's base creeps and turns it into heat. That is why Europa can keep its ocean "
    "while a solid moon of its size would be cold.",
    "Thin-shell membrane theory with depth-dependent Maxwell ice (Beuthe 2015). The shell conducts heat q with "
    "k = k_m T_m/T, so it is d = k_m T_m ln(T_m/T_s)/q thick. Its viscosity rises as exp(E_a/R_g (1/T − 1/T_m)), "
    "linearised about the base (Frank-Kamenetskii), so the creeping ice is a layer l = k_m T_m² R_g/(E_a q) thick and "
    "the depth integrals of the Maxwell modulus μ/(1 − iδ), δ = μ/(ωη), are closed forms in arctan and ln. The mantle "
    "is taken as rigid under a uniform ocean (a few per cent on h₂ for a stiff rocky mantle, Beuthe's section 4.5); "
    "the shell is massless and ν̄ real. A convecting shell's warm interior and the shell's own mass are not in it.",
    [ex({"mu": 3.5e9, "eta": 1.0e14, "Ea": 5.94e4, "k": 2.4, "Tm": 270.0, "Ts": 100.0, "q": 0.02, "w": 2.05e-5,
         "rw": 1000.0, "rho": 3013.0, "g": 1.315, "R": 1.5608e6, "nu": 0.33},
        {"ki": eu[0], "kr": eu[1], "d": eu[2], "l": eu[3]})],
    constants={"Rg": "sheet/R_gas"},
    positive=["mu", "eta", "Ea", "k", "Tm", "Ts", "q", "w", "rw", "rho", "g", "R"]))


def main():
    doc = {"format": "sse.formulas/1", "family": "sse.tides", "about": ABOUT, "atoms": blocks}
    text = json.dumps(doc, indent=1, ensure_ascii=False) + "\n"
    if "--check" in sys.argv:
        if OUT.read_text(encoding="utf-8") != text:
            print(f"{OUT} is stale: run python3 scripts/build-tide-orbit-blocks.py")
            sys.exit(1)
        print("tide orbit blocks are current")
        return
    OUT.write_text(text, encoding="utf-8")
    print(f"wrote {OUT}: {len(blocks)} blocks")


if __name__ == "__main__":
    main()
