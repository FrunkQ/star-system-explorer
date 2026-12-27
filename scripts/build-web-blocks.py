"""Write packs/base-physics/formulas/web.json: the blocks the "Dark matter and
gas" lens on the cosmic web is worked out with (V9w6). The kernel
(crates/sse-cosmos/src/strands.rs) runs them: how far each size of structure
has carried matter, how hot the gas between and inside haloes is, and how
strongly hot gas marks the oldest light, which is how surveys see it.
Run: python3 scripts/build-web-blocks.py"""
import json
import math
import os
import sys

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "packs", "base-physics", "formulas", "web.json")

G = 6.67430e-11
KB = 1.380649e-23
MP = 1.67262192595e-27
ME = 9.1093837139e-31
C = 299792458.0
ST = 6.6524587051e-29
MSUN = 1.98840987e30

KIT13 = "Kitaura, F.-S. and Heß, S. 2013, MNRAS 435, L78: cosmological structure formation with augmented Lagrangian perturbation theory; the plain step fails on small scales where paths cross, so the short-range field needs a collapse that stops. doi:10.1093/mnrasl/slt101"
CMS93 = "Coles, P., Melott, A. L. and Shandarin, S. F. 1993, MNRAS 260, 765: testing approximations for non-linear gravitational clustering; the Zel'dovich step works best where the field's spread is about one. doi:10.1093/mnras/260.4.765"
DAV01 = "Davé, R. et al. 2001, ApJ 552, 473: baryons in the warm-hot intergalactic medium; figure 6, gas between 10⁵ and 10⁷ K follows density/mean = T/10^4.7 K, and cooler diffuse gas density ∝ T^1.7. doi:10.1086/320548"
HG97 = "Hui, L. and Gnedin, N. Y. 1997, MNRAS 292, 27: equation of state of the photoionized intergalactic medium; about 10⁴ K at the mean density. doi:10.1093/mnras/292.1.27"
BL01 = "Barkana, R. and Loeb, A. 2001, Physics Reports 349, 125: in the beginning, the first sources of light and the reionization of the universe; T = μ m_p V_c²/(2 k). doi:10.1016/S0370-1573(01)00019-9"
DB06 = "Dekel, A. and Birnboim, Y. 2006, MNRAS 368, 2: galaxy bimodality due to cold flows and shock heating; gas falling into haloes below about 10¹² M☉ stays cool, above it is shocked to the halo's own temperature. doi:10.1111/j.1365-2966.2006.10145.x"
CHR02 = "Carlstrom, J. E., Holder, G. P. and Reese, E. D. 2002, ARA&A 40, 643: cosmology with the Sunyaev-Zel'dovich effect; y = ∫ n_e (k T_e / m_e c²) σ_T dl. doi:10.1146/annurev.astro.40.060401.093803"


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

# 1. How far each size of structure has carried matter.
ex = [dict(D=D, s=s, L=1.0, d=min(D, 1.0 / s)) for D, s in [(1.0, 0.3), (1.0, 2.6), (0.3, 2.6), (0.3, 4.1)]]
atoms.append(atom(
    "sse.web.held_growth",
    [("web.linear_growth", "D"), ("web.octave_spread", "s")],
    [("web.held_growth", "d")],
    [par("collapse_spread", "L", 1.0, [0.5, 2.0], "the spread of density at which structure of a size has collapsed and stops carrying matter on (Coles et al. 1993: about 1)")],
    [CMS93, KIT13],
    "d = min(D, L / σ)",
    "How far structures of one size have carried matter",
    "d = min(D, L / max(s, 1 / 10^12))",
    {"D": port("web.linear_growth", "1", "growth of small ripples since the start: 1 is today"),
     "s": port("web.octave_spread", "1", "spread of density today, down to this size, if ripples only grew evenly"),
     "L": port("model.collapse_spread", "1", "spread at which this size has collapsed")},
    {"d": port("web.held_growth", "1", "growth this size carries matter by")},
    {"text": "Coles, Melott and Shandarin 1993, MNRAS 260, 765; Kitaura and Heß 2013, MNRAS 435, L78", "doi": "10.1093/mnras/260.4.765", "where": "the truncation at a spread of about one; why small scales need a halted collapse"},
    "Small clumps of matter fell together first. Once a clump has fallen together it stops: it does not fly out the other side. So the smallest strands are held at the moment they formed, while the biggest are still growing.",
    "A Zel'dovich step carries matter by D times the starting pull. Past a spread of about one, paths cross and the plain step smears what should stay bound. Each octave is therefore grown only until the spread down to its size reaches the limit. It is a halted step, not a simulation: strands have the right places and sizes, not their true inner profiles.",
    ex))

# 2. Gas between the haloes.
def warm(x, T0=1e4, g=1.7, Tw=10 ** 4.7, lo=1e5, hi=1e7):
    w = Tw * x
    return min(w, hi) if w > lo else T0 * x ** (1 / g)

ex = [dict(x=x, T0=1e4, g=1.7, Tw=10 ** 4.7, lo=1e5, hi=1e7, T=warm(x)) for x in [0.1, 1.0, 10.0, 100.0, 1000.0]]
atoms.append(atom(
    "sse.web.gas_temperature",
    [("web.density_ratio", "x")],
    [("web.gas_temperature", "T")],
    [par("mean_temperature", "T0", 1e4, [3e3, 3e4], "gas at the mean density, kept warm by starlight and quasars, K (Hui and Gnedin 1997)"),
     par("diffuse_power", "g", 1.7, [1.4, 2.6], "density goes as temperature to this power in the cool diffuse gas (Davé et al. 2001)"),
     par("shocked_temperature", "Tw", 10 ** 4.7, [2e4, 1.2e5], "warm-hot gas: its temperature over its density, K (Davé et al. 2001)"),
     par("shocked_from", "lo", 1e5, [5e4, 2e5], "the coolest warm-hot gas, K"),
     par("shocked_to", "hi", 1e7, [5e6, 2e7], "the hottest warm-hot gas, K")],
    [DAV01, HG97],
    "T = 10^4.7 K × ρ/ρ̄ in shocked gas, 10⁴ K (ρ/ρ̄)^(1/1.7) in the voids",
    "How hot the gas between galaxies is",
    "w = Tw * x\nT = if w > lo then min(w, hi) else T0 * max(x, 1 / 10^6)^(1 / g)",
    {"x": port("web.density_ratio", "1", "density over the universe's mean"),
     "T0": port("model.mean_temperature", "K", "temperature of gas at the mean density"),
     "g": port("model.diffuse_power", "1", "density goes as temperature to this power in the diffuse gas"),
     "Tw": port("model.shocked_temperature", "K", "temperature over density in the shocked gas"),
     "lo": port("model.shocked_from", "K", "coolest shocked gas"),
     "hi": port("model.shocked_to", "K", "hottest shocked gas")},
    {"T": port("web.gas_temperature", "K", "temperature of the gas")},
    {"text": "Davé et al. 2001, ApJ 552, 473", "doi": "10.1086/320548", "where": "figure 6 and the relations fitted through it"},
    "Gas falling onto a strand of the web crashes into what is already there and heats up, to hundreds of thousands of degrees. Out in the voids nothing crashes, and the gas is only as warm as faint starlight keeps it.",
    "Two branches measured in six hydrodynamic simulations at redshift 0: shocked warm-hot gas on a line of constant temperature over density, and photoheated gas on its equation of state. Real gas at one density has a wide range of temperatures; this is the middle of it, and today's at every time.",
    ex))

# 3. Gas inside a halo.
def vir(M, H, mu=0.59, f=10.0, Ms=1e12 * MSUN, Tc=1e4):
    return Tc if M < Ms else mu * MP * (f * G * H * M) ** (2 / 3) / (2 * KB)

H0 = 2.184e-18
ex = [dict(M=m * MSUN, H=H0, u=0.59, f=10.0, Ms=1e12 * MSUN, Tc=1e4, T=vir(m * MSUN, H0)) for m in (1e11, 1e13, 1e14, 1e15)]
atoms.append(atom(
    "sse.web.halo_gas_temperature",
    [("web.halo_mass", "M"), ("web.expansion_rate", "H")],
    [("web.gas_temperature", "T")],
    [par("mean_particle", "u", 0.59, [0.55, 0.65], "mean mass of a particle of fully ionised gas, in protons"),
     par("speed_factor", "f", 10.0, [7.0, 12.0], "v³ = f G H M: 10 for a halo 200 times the critical density"),
     par("shock_mass", "Ms", 1e12 * MSUN, [3e11 * MSUN, 3e12 * MSUN], "smallest halo whose gas is heated by its fall, kg (Dekel and Birnboim 2006: about 10¹² Suns)"),
     par("cool_temperature", "Tc", 1e4, [8e3, 3e4], "gas in smaller haloes, which cools as fast as it falls, K")],
    [BL01, DB06],
    "k T = μ m_p v²/2 with v³ = 10 G H M, above the shock mass",
    "How hot the gas inside a galaxy's or a cluster's halo is",
    "v = (f * G * H * M)^(1 / 3)\nT = if M < Ms then Tc else u * mp * v * v / (2 * k)",
    {"M": port("web.halo_mass", "kg", "mass of the halo"),
     "H": port("web.expansion_rate", "s-1", "how fast the universe expands then"),
     "u": port("model.mean_particle", "1", "mean mass of a gas particle, in protons"),
     "f": port("model.speed_factor", "1", "circular speed cubed over G H M"),
     "Ms": port("model.shock_mass", "kg", "smallest halo whose gas is shocked"),
     "Tc": port("model.cool_temperature", "K", "temperature of gas that stays cool"),
     "G": port("constant.G", "m3 kg-1 s-2", "gravitational constant"),
     "mp": port("constant.m_p", "kg", "proton mass"),
     "k": port("constant.k_B", "J K-1", "Boltzmann constant")},
    {"T": port("web.gas_temperature", "K", "temperature of the gas")},
    {"text": "Barkana and Loeb 2001, Physics Reports 349, 125", "doi": "10.1016/S0370-1573(01)00019-9", "where": "the virial temperature, section 2.3; the shock mass from Dekel and Birnboim 2006, MNRAS 368, 2"},
    "In a small halo gas cools as fast as it falls, and goes to make stars. The heavier a cluster, the faster things fall into it, and the hotter the gas becomes when it stops. In the biggest clusters it passes a hundred million degrees and shines in X-rays.",
    "The virial temperature: thermal energy of the gas matches the depth of the halo's pull, with the halo's edge where it is 200 times the critical density. Below about 10¹² Suns the shock cannot hold and gas streams in cool (Dekel and Birnboim 2006); the change is gradual in truth, sharp here. Cooling at the middle and heating by black holes are left out.",
    ex, constants={"G": "sheet/G", "mp": "sheet/m_p", "k": "sheet/k_B"}))

# 4. What the hot gas does to light passing through it.
def shadow(M, T, X=0.76):
    ne = M * (1 + X) / (2 * MP)
    return ST * ne * KB * T / (ME * C * C)

ex = [dict(M=m, T=t, X=0.76, Y=shadow(m, t)) for m, t in ((1e44, 1e8), (1e42, 3e6), (1e40, 1e5))]
atoms.append(atom(
    "sse.web.gas_pressure_mark",
    [("web.gas_mass", "M"), ("web.gas_temperature", "T")],
    [("web.pressure_mark", "Y")],
    [par("hydrogen_share", "X", 0.76, [0.7, 0.77], "hydrogen's share of the gas by mass, all of it ionised")],
    [CHR02],
    "Y = σ_T N_e k T / (m_e c²)",
    "How strongly hot gas marks the oldest light passing through it",
    "Ne = M * (1 + X) / (2 * mp)\nY = st * Ne * k * T / (me * c * c)",
    {"M": port("web.gas_mass", "kg", "mass of the gas"),
     "T": port("web.gas_temperature", "K", "its temperature"),
     "X": port("model.hydrogen_share", "1", "hydrogen's share of the gas by mass"),
     "st": port("constant.sigma_T", "m2", "Thomson cross-section"),
     "mp": port("constant.m_p", "kg", "proton mass"),
     "me": port("constant.m_e", "kg", "electron mass"),
     "c": port("constant.c", "m s-1", "speed of light"),
     "k": port("constant.k_B", "J K-1", "Boltzmann constant")},
    {"Y": port("web.pressure_mark", "m2", "the mark summed over the sky it covers: spread over an area it is y, the share by which light is lifted")},
    {"text": "Carlstrom, Holder and Reese 2002, ARA&A 40, 643", "doi": "10.1146/annurev.astro.40.060401.093803", "where": "equation for the Compton y and its sum over a cluster"},
    "The gas between galaxies is far too thin to see. But light left over from the Big Bang gains a little energy crossing it, more where the gas is hot and thick. Telescopes measure that change, and it draws a map of the gas.",
    "The thermal Sunyaev-Zel'dovich effect: y = ∫ σ_T n_e k T/(m_e c²) dl along the line of sight. Summed over area, a lump of gas counts its electrons times their temperature. It measures the gas's pressure, not its glow.",
    ex, constants={"st": "sheet/sigma_T", "mp": "sheet/m_p", "me": "sheet/m_e", "c": "sheet/c", "k": "sheet/k_B"}))

# 5. How many of a galaxy's habitable planets supernovae leave alone.
REF = 1.65 / 6.08e10 / 31557600.0
DAY15 = "Dayal, P. et al. 2015, ApJL 810, L2: the quest for cradles of life, using the fundamental metallicity relation to hunt for the most habitable type of galaxy; habitable planets go with a galaxy's stars and fall with the supernovae for each of them. doi:10.1088/2041-8205/810/1/L2"
LN15 = "Licquia, T. C. and Newman, J. A. 2015, ApJ 806, 96: the Milky Way holds 6.08 × 10¹⁰ M☉ of stars and forms 1.65 M☉ a year. doi:10.1088/0004-637X/806/1/96"
YR = 31557600.0
ex = [dict(M=M * MSUN, R=R * MSUN / YR, r=REF, p=M / YR * YR * REF / (M * REF + R / YR)) for M, R in [(6.08e10, 1.65), (1e11, 0.1), (1e9, 1.0)]]
atoms.append(atom(
    "sse.web.safe_share",
    [("web.star_mass", "M"), ("web.star_rate", "R")],
    [("web.safe_share", "p")],
    [par("half_safe_rate", "r", REF, [1e-20, 1e-16], "stars formed each second for each unit of stars at which half the habitable planets are safe: the Milky Way's (Licquia and Newman 2015)")],
    [DAY15, LN15],
    "p = 1 / (1 + (R / M) / r)",
    "How many of a galaxy's habitable planets supernovae leave alone",
    "p = M * r / (M * r + R)",
    {"M": port("web.star_mass", "kg", "mass of the galaxy's stars"),
     "R": port("web.star_rate", "kg s-1", "mass of stars it forms each second"),
     "r": port("model.half_safe_rate", "s-1", "star formation for each unit of stars at which half are safe")},
    {"p": port("web.safe_share", "1", "share of its habitable planets left alone")},
    {"text": "Dayal et al. 2015, ApJL 810, L2", "doi": "10.1088/2041-8205/810/1/L2", "where": "habitable planets fall with the supernovae for each star; the half-way rate is ours, set at the Milky Way's"},
    "Big stars die young, in explosions that can strip the air of worlds nearby. A galaxy making lots of new stars has many explosions. A quiet galaxy with a lot of old stars gives life more places to last.",
    "Supernova rate follows star formation, so the danger to each star goes as the specific star formation rate. The share falls as one over one plus that rate over the Milky Way's: half are safe at our own rate. Metallicity is left out (Buchhave et al. 2012: small planets form at every metallicity). It says where life is likelier, never where life is.",
    ex))

# 6 to 8. What feeds a halo (GW1; design SSE4-galaxies-fed-by-the-web 4.1).
BOR17 = "Borzyszkowski et al. 2017, MNRAS 469, 594: how the cosmic web inhibits halo growth; a halo grows only while its linear density beats the lopsided part of the tide, δ > λ1 - λ3 (equations 3 and 4). doi:10.1093/mnras/stx873"
DIE13 = "Diemer et al. 2013, ApJ 766, 25: the pseudo-evolution of halo mass; a halo that nothing falls into still gains quoted mass as the reference density falls. doi:10.1088/0004-637X/766/1/25"
COR15 = "Correa et al. 2015, MNRAS 450, 1514: the accretion history of dark matter haloes; the average growth of main progenitors. doi:10.1093/mnras/stv689"
ex = [dict(t=t, u=u, d=1.686, D=1.686 / max(t - u, 1e-12)) for t, u in [(2.0, -0.5), (1.0, 0.2), (4.0, -3.0)]]
atoms.append(atom(
    "sse.web.feeding_ends",
    [("web.tide_squeeze", "t"), ("web.tide_stretch", "u")],
    [("web.linear_growth", "D")],
    [par("collapse_threshold", "d", 1.686, [1.2, 2.2], "linear density at which a round patch has fallen together")],
    [BOR17],
    "D = δ_c / (λ1 - λ3)",
    "When the cosmic web stops feeding a halo",
    "D = d / max(t - u, 1 / 10^12)",
    {"t": port("web.tide_squeeze", "1", "the tide's strongest squeeze at the halo's own size, grown evenly to today"),
     "u": port("web.tide_stretch", "1", "the tide's weakest squeeze there; below zero it stretches"),
     "d": port("model.collapse_threshold", "1", "linear density at which a round patch has fallen together")},
    {"D": port("web.linear_growth", "1", "growth of small ripples when the feeding ends: above 1 is still to come")},
    {"text": "Borzyszkowski et al. 2017, MNRAS 469, 594", "doi": "10.1093/mnras/stx873", "where": "equation 4, with the density of a halo collapsing at growth D put in as δ_c / D, which is our step"},
    "A galaxy grows by pulling in the matter round it. If it sits inside a thick strand of the cosmic web, that matter is being pulled along the strand faster than the galaxy can catch it, and the galaxy is starved.",
    "A halo forming at growth D stands on a linear density δ_c/D. Simulated haloes go on growing only while that beats λ1 - λ3, the lopsided part of the linear tide smoothed at the halo's own mass. The two are equal at D = δ_c/(λ1 - λ3). A linear tide at the starting place, so later passes and mergers are not in it.",
    ex))

FAK09 = "Fakhouri and Ma 2009, MNRAS 394, 1825: environmental dependence of dark matter halo growth I, halo merger rates; equation 11. doi:10.1111/j.1365-2966.2009.14480.x"
def crowded(o, M):
    return 0.968 * o ** 0.135 * (M / 1e12) ** -0.0252

ex = [dict(o=o, M=M * MSUN, k=0.968, P=1e12 * MSUN, a=0.135, b=-0.0252, F=crowded(o, M)) for o, M in [(1.0, 1e12), (0.2, 1e11), (10.0, 1e13)]]
atoms.append(atom(
    "sse.web.crowded_mergers",
    [("web.surroundings", "o"), ("web.halo_mass", "M")],
    [("web.merger_crowding", "F")],
    [par("average", "k", 0.968, [0.9, 1.1], "how often in average surroundings, for a halo of 10^12 suns"),
     par("pivot_mass", "P", 1e12 * MSUN, [1e41, 1e44], "10^12 suns, the mass the fit is centred on, kg"),
     par("crowd_slope", "a", 0.135, [0, 0.4], "how steeply mergers rise with the density around"),
     par("mass_slope", "b", -0.0252, [-0.1, 0.1], "how that changes with the halo's mass")],
    [FAK09],
    "f = 0.968 (1 + δ₇)^0.135 (M / 10¹² M☉)^-0.0252",
    "How much more often galaxies merge where it is crowded",
    "F = k * max(o, 1 / 10^6)^a * (M / P)^b",
    {"o": port("web.surroundings", "1", "density within 7 Mpc/h of the halo, over the universe's average"),
     "M": port("web.halo_mass", "kg", "the halo's mass today"),
     "k": port("model.average", "1", "how often in average surroundings, for a halo of 10^12 suns"),
     "P": port("model.pivot_mass", "kg", "10^12 suns, the mass the fit is centred on"),
     "a": port("model.crowd_slope", "1", "how steeply mergers rise with the density around"),
     "b": port("model.mass_slope", "1", "how that changes with the halo's mass")},
    {"F": port("web.merger_crowding", "1", "mergers against the average for its mass")},
    {"text": "Fakhouri and Ma 2009, MNRAS 394, 1825", "doi": "10.1111/j.1365-2966.2009.14480.x", "where": "equation 11, the fit for the density with the halo's own mass left in"},
    "Galaxies in busy parts of the universe bump into each other more often. In the emptiest places they mostly live alone.",
    "The mean merger rate of simulated haloes, for each mass and redshift up to 2, is multiplied by a power of the matter density in a ball of 7 Mpc/h round them. The same factor holds for great and small mergers.",
    ex))

def creep(c):
    mu = math.log(1 + c) - c / (1 + c)
    g = c * c / ((1 + c) ** 2 * mu)
    return 2 / (3 - g), 2 * g / (3 - g)

ex = [dict(c=c, S=creep(c)[0], K=creep(c)[1]) for c in (3.0, 5.0, 10.0, 20.0)]
atoms.append(atom(
    "sse.web.settled_creep",
    [("web.concentration", "c")],
    [("web.edge_creep", "S"), ("web.mass_creep", "K")],
    [],
    [DIE13],
    "d ln M = 2g / (3 - g) × -d ln H, with g = d ln M / d ln r at the edge",
    "How a halo that nothing falls into still gains quoted mass",
    "m = ln(1 + c) - c / (1 + c)\ng = c * c / ((1 + c) * (1 + c) * m)\nS = 2 / (3 - g)\nK = g * S",
    {"c": port("web.concentration", "1", "the halo's edge over its scale radius")},
    {"S": port("web.edge_creep", "1", "how fast the edge moves out, for each fall in the expansion rate, both as logs"),
     "K": port("web.mass_creep", "1", "how fast the mass inside it rises, the same way")},
    {"text": "Diemer et al. 2013, ApJ 766, 25", "doi": "10.1088/0004-637X/766/1/25", "where": "a static profile read at a falling reference density; the closed form for an NFW profile is ours"},
    "Astronomers say where a galaxy's halo ends by how dense it is against the rest of the universe. The universe keeps thinning, so the line moves outward and the halo seems to grow, though nothing has fallen in.",
    "The edge holds 200 times the critical density, which goes as H². For a profile that stands still, M(<r)/r³ ∝ H² gives d ln r = 2/(3 - g) × -d ln H and d ln M = g d ln r, with g the slope of the mass inside r for a Navarro, Frenk and White profile.",
    ex))

def fed(A, K, F):
    return max(A, (A - (1 - F) * K) / F)

def average(u, a, b):
    return a * u + b * (math.exp(u) - 1), max(0.0, -(a + b * math.exp(u)))

ex = [dict(u=u, a=a, b=b, y=average(u, a, b)[0], A=average(u, a, b)[1]) for u, a, b in [(0.0, 0.2, -0.7), (1.0, 0.24, -0.75), (2.5, 0.3, -0.9)]]
atoms.append(atom(
    "sse.web.average_growth",
    [("web.log_stretch", "u"), ("web.growth_power", "a"), ("web.growth_fall", "b")],
    [("web.log_mass_share", "y"), ("web.average_growth_rate", "A")],
    [],
    [COR15],
    "M(z) = M₀ (1 + z)^α e^(β z)",
    "How a halo grows on average",
    "y = a * u + b * (exp(u) - 1)\nA = max(0, -(a + b * exp(u)))",
    {"u": port("web.log_stretch", "1", "how much space has stretched since, ln(1 + z)"),
     "a": port("web.growth_power", "1", "the fit's α for the mass it ends with"),
     "b": port("web.growth_fall", "1", "the fit's β for the same mass")},
    {"y": port("web.log_mass_share", "1", "its mass then over its mass today, as a log"),
     "A": port("web.average_growth_rate", "1", "how fast it grows then, d ln M / d ln a")},
    {"text": "Correa et al. 2015, MNRAS 450, 1514", "doi": "10.1093/mnras/stv689", "where": "equation 14; the growth rate is its slope"},
    "Halos of dark matter start small and grow. Early on they grow fast, and later, as space stretches, they slow down.",
    "The two numbers follow from the spectrum of ripples for the mass the halo ends with. The rate is the same line's slope in the logarithm of the size of space.",
    ex))

ex = [dict(A=A, K=K, F=F, r=fed(A, K, F)) for A, K, F in [(0.6, 0.35, 0.1), (1.5, 0.6, 0.8), (3.0, 0.8, 1.0)]]
atoms.append(atom(
    "sse.web.fed_rate",
    [("web.average_growth_rate", "A"), ("web.settled_growth_rate", "K"), ("web.fed_share", "F")],
    [("web.fed_growth_rate", "r")],
    [],
    [COR15, BOR17],
    "r = (A - (1 - F) K) / F",
    "How fast a halo grows while the web still feeds it",
    "r = max(A, (A - (1 - F) * K) / F)",
    {"A": port("web.average_growth_rate", "1", "average growth of all haloes that end at this mass, d ln M / d ln a"),
     "K": port("web.settled_growth_rate", "1", "growth of one that nothing falls into, the same way"),
     "F": port("web.fed_share", "1", "share of them still being fed")},
    {"r": port("web.fed_growth_rate", "1", "growth of one still being fed, the same way")},
    {"text": "Correa et al. 2015, MNRAS 450, 1514", "doi": "10.1093/mnras/stv689", "where": "the average growth; that fed and settled haloes must add up to it is bookkeeping, and ours"},
    "Some galaxies have stopped being fed and some have not. We know how fast they all grow on average, so the ones still being fed must be growing faster than the average to make up for the rest.",
    "Closure: the average growth of a population is the fed haloes' and the settled haloes', each by its share. The logs are averaged, not the masses, which leaves the mean mass within a few hundredths of the published line at a Milky Way's mass and about a tenth low in its past growth at 10¹⁰ Suns.",
    ex))

KW59 = "Kahn, F. D. and Woltjer, L. 1959, ApJ 130, 705: intergalactic matter and the Galaxy; two galaxies that set out together and fall back under their own pull. doi:10.1086/146762"
PT14 = "Pavlidou, V. and Tomaras, T. N. 2014, JCAP 09, 020: where the world stands still; the widest a group can be and still turn round against dark energy, (3 G M / Λ c²)^(1/3). doi:10.1088/1475-7516/2014/09/020"
NFW97 = "Navarro, J. F., Frenk, C. S. and White, S. D. M. 1997, ApJ 490, 493: a universal density profile from hierarchical clustering; r200, the edge of a halo. doi:10.1086/304888"
BMQ08 = "Boylan-Kolchin, M., Ma, C.-P. and Quataert, E. 2008, MNRAS 383, 93: dynamical friction and galaxy merging time-scales; the fit to whole-merger particle runs. doi:10.1111/j.1365-2966.2007.12530.x"
GYR = 1e9 * YR
def pair(e, M, t):
    w = e - math.sin(e)
    a = (G * M * t * t / (w * w)) ** (1 / 3)
    return a * (1 - math.cos(e)), 2 * a, 2 * math.pi * t / w

ex = [dict(e=e, M=M * MSUN, t=t * GYR, **dict(zip("rwT", pair(e, M * MSUN, t * GYR)))) for e, M, t in [(4.2, 3e12, 13.8), (3.0, 1e12, 13.8), (6.0, 2e11, 6.0)]]
atoms.append(atom(
    "sse.web.falling_pair",
    [("web.fall_phase", "e"), ("web.halo_mass", "M"), ("group.age", "t")],
    [("web.pair_separation", "r"), ("web.pair_widest", "w"), ("web.pair_meets", "T")],
    [],
    [KW59],
    "r = a (1 - cos η), t = √(a³/GM) (η - sin η)",
    "Two galaxies falling back together",
    "s = e - sin(e)\na = cbrt(G * M * t * t / (s * s))\nr = a * (1 - cos(e))\nw = 2 * a\nT = 2 * pi * t / s",
    {"G": port("constant.G", "m3 kg-1 s-2", "gravitational constant"),
     "e": port("web.fall_phase", "1", "how far round the orbit they are: 0 at the start, π at their widest, 2π when they meet"),
     "M": port("web.halo_mass", "kg", "mass of the two haloes together"),
     "t": port("group.age", "s", "age of the universe at the time")},
    {"r": port("web.pair_separation", "m", "how far apart they are"),
     "w": port("web.pair_widest", "m", "the farthest apart they ever are"),
     "T": port("web.pair_meets", "s", "age of the universe when they meet")},
    {"text": "Kahn and Woltjer 1959, ApJ 130, 705", "doi": "10.1086/146762", "where": "the timing argument, in the usual form of an orbit straight in and out"},
    "Every pair of galaxies set out together, at the start of the universe. If they hold enough matter, their pull stops them flying apart and brings them back. How far apart they are now says when they will meet.",
    "Two point masses on a radial Kepler orbit that left one place at the Big Bang, so mass, separation and age fix the whole orbit. It leaves out dark energy, sideways motion and the pull of others.",
    ex, {"G": "constants/G"}))

ex = [dict(M=M * MSUN, H=1.82e-18, r=(G * M * MSUN / 1.82e-18 ** 2) ** (1 / 3)) for M in (1e11, 3e12, 1e15)]
atoms.append(atom(
    "sse.web.widest_bound",
    [("web.halo_mass", "M"), ("web.dark_expansion_rate", "H")],
    [("web.pair_widest", "r")],
    [],
    [PT14],
    "r = (G M / H_Λ²)^(1/3)",
    "How far apart two galaxies can be and still fall back",
    "r = cbrt(G * M / (H * H))",
    {"G": port("constant.G", "m3 kg-1 s-2", "gravitational constant"),
     "M": port("web.halo_mass", "kg", "mass of the two haloes together"),
     "H": port("web.dark_expansion_rate", "s-1", "how fast the universe would expand with dark energy alone")},
    {"r": port("web.pair_widest", "m", "the farthest apart they can be and still turn back")},
    {"text": "Pavlidou and Tomaras 2014, JCAP 09, 020", "doi": "10.1088/1475-7516/2014/09/020", "where": "the greatest turnaround radius, (3 G M / Λ c²)^(1/3), with Λ c² / 3 written as the square of the expansion rate it would give alone"},
    "Dark energy pushes everything apart, and pushes harder the wider the gap. Past this distance it wins, and the two never come back.",
    "Where the pull G M / r² of a mass equals the push H_Λ² r of a cosmological constant.",
    ex, {"G": "constants/G"}))

def sinks(M, m, H, e=0.5):
    q = M / m
    return 0.1 / H * 0.216 * q ** 1.3 / math.log(1 + q) * math.exp(1.9 * e)

ex = [dict(M=M * MSUN, m=x * MSUN, H=H0, k=0.216, b=1.3, c=1.9, e=0.5, T=sinks(M, x, H0)) for M, x in [(2e12, 1e12), (1e12, 1e11), (1e13, 5e10)]]
atoms.append(atom(
    "sse.web.sinking_time",
    [("web.halo_mass", "M"), ("web.small_halo_mass", "m"), ("web.expansion_rate", "H")],
    [("web.sinking_time", "T")],
    [par("scale", "k", 0.216, [0.1, 0.5], "the fit's overall scale"),
     par("mass_slope", "b", 1.3, [1.0, 1.6], "how much slower a lighter one sinks"),
     par("roundness_slope", "c", 1.9, [1.0, 3.0], "how much slower one on a round orbit sinks"),
     par("roundness", "e", 0.5, [0.0, 1.0], "how round its orbit is: 0 straight in, 1 a circle; half is usual")],
    [BMQ08],
    "T = 0.1/H × 0.216 (M/m)^1.3 / ln(1 + M/m) × e^(1.9 η)",
    "How long a galaxy takes to sink into a bigger one",
    "q = M / m\nT = k * q^b * exp(c * e) / (10 * H * ln(1 + q))",
    {"M": port("web.halo_mass", "kg", "mass of the bigger halo"),
     "m": port("web.small_halo_mass", "kg", "mass of the one that falls in"),
     "H": port("web.expansion_rate", "s-1", "how fast the universe expands then"),
     "k": port("model.scale", "1", "the fit's overall scale"),
     "b": port("model.mass_slope", "1", "how much slower a lighter one sinks"),
     "c": port("model.roundness_slope", "1", "how much slower one on a round orbit sinks"),
     "e": port("model.roundness", "1", "how round its orbit is")},
    {"T": port("web.sinking_time", "s", "time from the bigger halo's edge to its middle")},
    {"text": "Boylan-Kolchin, Ma and Quataert 2008, MNRAS 383, 93", "doi": "10.1111/j.1365-2966.2007.12530.x", "where": "equations 5 and 6, on an orbit as wide as the halo; the halo's own time is 0.1/H at 200 times the critical density"},
    "A galaxy that falls into a bigger one drags a wake of matter behind it, and the wake pulls it back. Heavy ones sink in a few turns; light ones can circle for longer than the universe has lasted.",
    "A fit to particle simulations of extended satellites sinking from the virial radius, in units of the host's dynamical time. Good to a factor of about two for any one galaxy.",
    ex))

def edge(M, H):
    return (2 * G * M / (200 * H * H)) ** (1 / 3)

ex = [dict(M=M * MSUN, H=H0, n=200.0, R=edge(M * MSUN, H0)) for M in (1e10, 1e12, 1e15)]
atoms.append(atom(
    "sse.web.halo_edge",
    [("web.halo_mass", "M"), ("web.expansion_rate", "H")],
    [("web.pair_separation", "R")],
    [par("times", "n", 200.0, [100.0, 500.0], "how many times the critical density a halo is, out to its edge")],
    [NFW97],
    "R = (2 G M / (200 H^2))^(1/3)",
    "Where a halo of dark matter ends",
    "R = (2 * G * M / (n * H^2))^(1/3)",
    {"G": port("constant.G", "m3 kg-1 s-2", "gravitational constant"),
     "M": port("web.halo_mass", "kg", "mass of the halo"),
     "H": port("web.expansion_rate", "s-1", "how fast the universe expands then"),
     "n": port("model.times", "1", "how many times the critical density a halo is, out to its edge")},
    {"R": port("web.pair_separation", "m", "distance from its middle to its edge")},
    {"text": "Navarro, Frenk and White 1997, ApJ 490, 493", "doi": "10.1086/304888", "where": "section 2, the radius r200 and its mass"},
    "A cloud of dark matter has no sharp edge, so one is agreed: out to there it is two hundred times denser than a universe just dense enough to stop growing. Inside it, matter has fallen in and settled; outside, it is still arriving.",
    "The radius inside which the mean density is 200 times the critical density 3 H^2 / (8 pi G).",
    ex, {"G": "sheet/G"}))

d = {"format": "sse.formulas/1", "family": "sse.web",
     "about": "Physics blocks whose maths is a formula: the cosmic web's strands and its gas, for the Dark matter and gas lens (V9w6), where life is likelier (V9w7), what feeds a halo (GW1), and which galaxies fall together (GW3). Where matter starts is the seed's own field (crates/sse-cosmos/src/web.rs).",
     "atoms": atoms}
text = json.dumps(d, indent=1, ensure_ascii=False) + "\n"
if "--check" in sys.argv:
    with open(OUT, encoding="utf-8") as f:
        if f.read() != text:
            sys.exit("web.json is stale: run python3 scripts/build-web-blocks.py")
else:
    with open(OUT, "w", encoding="utf-8") as f:
        f.write(text)
