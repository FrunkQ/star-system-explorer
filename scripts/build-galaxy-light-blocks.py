"""Write packs/base-physics/formulas/galaxy.json: the blocks a galaxy's light
is worked out with (UR2, one render engine design sections 4 to 6). The
kernel (crates/sse-kernel/src/galaxy_light.rs) sums each ring's, bulge's and
torn satellite's star formation history through the simple stellar
population the sky already uses, and runs these blocks for what the stars'
light meets on its way out (dust), and for the light that is not starlight
(X-ray binaries, the hydrogen line); the block the home star's place is
found by (crates/sse-cosmos/src/envelope.rs, GZ12b); the blocks each
galaxy's spiral arms are worked out with (crates/sse-cosmos/src/arms.rs, GA1);
how long its bar is (crates/sse-kernel/src/cosmos.rs, GA2), and the blocks a torn satellite's stars spread by
(crates/sse-cosmos/src/remains.rs, GH4b). Run from the repository root:
python3 scripts/build-galaxy-light-blocks.py"""
import json, math, sys

M_H = 1.6735575e-27  # kg, the hydrogen atom (CODATA 2018)
X_H = 0.7438  # hydrogen's mass share of the Sun's starting mix (Asplund et al. 2009)
NH_AV = 1.9e25  # m^-2 per magnitude of A_V (Bohlin, Savage and Drake 1978: 1.9e21 cm^-2)
LN10 = math.log(10.0)
H = 6.62607015e-34
NU21 = 1420405751.768
A10 = 2.8843e-15
MSUN = 1.98840987e30
YR = 3.15576e7

BSD78 = "Bohlin, R. C., Savage, B. D. and Drake, J. F. 1978, ApJ 224, 132: a survey of interstellar H I from L-alpha absorption measurements; N(H I + H2)/E(B−V) = 5.8e21 cm⁻² mag⁻¹, so N_H/A_V = 1.9e21 cm⁻² mag⁻¹ at R_V = 3.1. doi:10.1086/156357"
AGSS09 = "Asplund, M., Grevesse, N., Sauval, A. J. and Scott, P. 2009, ARA&A 47, 481: the chemical composition of the Sun; X = 0.7438 at the start. doi:10.1146/annurev.astro.46.060407.145222"
DDP89 = "Disney, M., Davies, J. and Phillipps, S. 1989, MNRAS 239, 939: are galaxy discs optically thick?; stars and dust mixed in a uniform slab let out (1 − e^−τ)/τ of the light. doi:10.1093/mnras/239.3.939"
CF00 = "Charlot, S. and Fall, S. M. 2000, ApJ 539, 718: a simple model for the absorption of starlight by dust in galaxies; stars younger than about 10 Myr stay in their birth clouds, with an extra optical depth near 1 in V. doi:10.1086/309250"
MGS12 = "Mineo, S., Gilfanov, M. and Sunyaev, R. 2012, MNRAS 419, 2095: X-ray emission from star-forming galaxies I, high-mass X-ray binaries; L(0.5–8 keV) ≈ 2.6e39 erg/s per M☉/yr. doi:10.1111/j.1365-2966.2011.19862.x"
G04 = "Gilfanov, M. 2004, MNRAS 349, 146: low-mass X-ray binaries as a stellar mass indicator for the host galaxy; L(2–10 keV) ≈ 8.0e28 erg/s per M☉ (about 1e29 over 0.5–8 keV). doi:10.1111/j.1468-4004.2004.45229.x"
FIELD58 = "Field, G. B. 1958, Proceedings of the IRE 46, 240: excitation of the hydrogen 21-cm line; in a cloud whose spin temperature is far above 0.07 K three quarters of the atoms sit in the upper level. doi:10.1109/JRPROC.1958.286741"
MPH15 = "McKee, C. F., Parravano, A. and Hollenbach, D. J. 2015, ApJ 814, 13: stars, gas and dark matter in the solar neighbourhood; 33.4 ± 3 M☉ pc⁻² of stars and remnants round the Sun. doi:10.1088/0004-637X/814/1/13"
GON23 = "Gontcharov, G. A. et al. 2023, Astronomy Letters 49: new interstellar extinction maps based on Gaia and other sky surveys; the median V dimming from the Sun out through the whole dust half-layer at high latitudes is 0.12 ± 0.06 magnitudes. doi:10.1134/S1063773723110026"
WEN66 = "Wiese, W. L., Smith, M. W. and Glennon, B. M. 1966, Atomic Transition Probabilities I, NSRDS-NBS 4: A10 = 2.8843e-15 s⁻¹ for the 21 cm line. https://nvlpubs.nist.gov/nistpubs/Legacy/NSRDS/nbsnsrds4.pdf"

MK14 = "Michikoshi, S. and Kokubo, E. 2014, ApJ 787, 174: pitch angle of galactic spiral arms; the most amplified wave has tan θ = (κ/Ω)/(3.5 Γ) with Γ the shear, the winding seen in N-body discs. doi:10.1088/0004-637X/787/2/174"
MK16 = "Michikoshi, S. and Kokubo, E. 2016, ApJ 821, 35: swing amplification of galactic spiral arms, phase synchronization of stellar epicycle motion; the wavelength most amplified goes as (Ω/κ)² of the critical one. doi:10.3847/0004-637X/821/1/35"
DON15 = "D'Onghia, E. 2015, ApJL 808, L8: disk-stability constraints on the number of arms in spiral galaxies; m = κ²R/(2πGΣX), X = 1.5 to 2. doi:10.1088/2041-8205/808/1/L8"
FUJ11 = "Fujii, M. S., Baba, J., Saitoh, T. R., Makino, J., Kokubo, E. and Wada, K. 2011, ApJ 730, 109: the dynamics of spiral arms in pure stellar disks; arms grow to a height set by Q and heat the disc at a rate that goes as their height squared. doi:10.1088/0004-637X/730/2/109"
RF13 = "Romeo, A. B. and Falstad, N. 2013, MNRAS 433, 1389: a simple and accurate approximation for the Q stability parameter in multicomponent and realistically thick discs. doi:10.1093/mnras/stt809"
BER10 = "Bershady, M. A. et al. 2010, ApJ 716, 234: the DiskMass Survey II; σ_z² = k π G Σ h with k = 1.5 for an exponential disc, and σ_z/σ_R = 0.6. doi:10.1088/0004-637X/716/1/234"
MAR01 = "Martin, C. L. and Kennicutt, R. C. 2001, ApJ 555, 301: star formation thresholds in galactic disks; star formation drops sharply where the gas is too thin to gather. doi:10.1086/321452"
LER08 = "Leroy, A. K. et al. 2008, AJ 136, 2782: the star formation efficiency in nearby galaxies; cold gas moves at about 11 km/s. doi:10.1088/0004-6256/136/6/2782"
MAC99 = "Mac Low, M.-M. 1999, ApJ 524, 169: the energy dissipation rate of supersonic, magnetohydrodynamic turbulence in molecular clouds; turbulence dies in about a crossing time. doi:10.1086/307784"
SC84 = "Sellwood, J. A. and Carlberg, R. G. 1984, ApJ 282, 61: spiral instabilities provoked by accretion and star formation; arms heat a disc and fade unless something cools it. doi:10.1086/162176"
MEI21 = "Meidt, S. E. et al. 2021, ApJ 913, 113: the organization of cloud-scale gas density structure; the gas's arm contrast is the old stars' to a power of 3 to 4. doi:10.3847/1538-4357/abf35b"

J98 = "Johnston, K. V. 1998, ApJ 495, 297: a prescription for building the Milky Way's halo from disrupted satellites; stars leave with energies spread over a few times s v_c², s = (m/M)^(1/3), and the stream lengthens in proportion to time. doi:10.1086/305273"
JSB01 = "Johnston, K. V., Sackett, P. D. and Bullock, J. S. 2001, ApJ 557, 137: interpreting debris from satellite disruption in external galaxies; a streamer's 10th to 90th percentile width is s R when it leaves and widens at a rate of about 0.05 of a turn, 4π × 0.05 t/T_ψ. doi:10.1086/321644"
HW99 = "Helmi, A. and White, S. D. M. 1999, MNRAS 307, 495: building up the stellar halo of the Galaxy; a stream's density falls as (t/P)^-3 as it lengthens, widens and thickens, and its many wraps cross until the halo is smooth. doi:10.1046/j.1365-8711.1999.02616.x"
EK89 = "Evans, C. R. and Kochanek, C. S. 1989, ApJL 346, L13: the tidal disruption of a star by a massive black hole; a body torn apart at one close pass leaves its mass spread evenly in orbital energy. doi:10.1086/185567"
HQ88 = "Hernquist, L. and Quinn, P. J. 1988, ApJ 331, 682: formation of shell galaxies I, spherical potentials; stars let go together wrap in phase, and each wrap turns back at a sharp edge. doi:10.1086/166592"
DON20 = "Donlon, T., Newberg, H. J., Sanderson, R. and Widrow, L. M. 2020, ApJ 902, 119: the Milky Way's shell structure reveals the time of a radial collision; shells are gone about 5 Gyr after the first pass through the centre. doi:10.3847/1538-4357/abb5f6"
MAN19 = "Mancillas, B. et al. 2019, A&A 632, A122: probing the merger history of red early-type galaxies with their faint stellar substructures; streams and shells stay visible for 0.7 to 4 Gyr. doi:10.1051/0004-6361/201936320"
HJ15 = "Hendel, D. and Johnston, K. V. 2015, MNRAS 454, 2472: tidal debris morphology and the orbits of satellite galaxies; the same debris is a stream on a round orbit and a set of shells on a radial one. doi:10.1093/mnras/stv2035"
MD99 = "Murray, C. D. and Dermott, S. F. 1999, Solar System Dynamics, Cambridge University Press: chapter 2, the two-body problem and the orbits of both bodies about their common centre. doi:10.1017/CBO9781139174817"
BUL01 = "Bullock, J. S. et al. 2001, ApJ 555, 240: a universal angular momentum profile for galactic halos; the spin parameter λ′ = J/(√2 M V R), middle value 0.035, spread 0.5 in ln λ′. doi:10.1086/321477"
MMW98 = "Mo, H. J., Mao, S. and White, S. D. M. 1998, MNRAS 295, 319: the formation of galactic discs; an exponential disc in a flat rotation curve holds J = 2 M V R_d. doi:10.1046/j.1365-8711.1998.01227.x"
DG16 = "Díaz-García, S., Salo, H., Laurikainen, E. and Herrera-Endoqui, M. 2016, A&A 587, A160: characterization of galactic bars from 3.6 μm S4G imaging; mean bar length over disc scale length by galaxy type, about 600 bars. doi:10.1051/0004-6361/201526161"

OH15 = "Oh, S. H., Kim, W.-T. and Lee, H. M. 2015, ApJ 807, 73: physical properties of tidal features of interacting disk galaxies, three-dimensional self-consistent models; two-armed spirals of peak strength 0.82 S^1.1, S the push of the pass at seven scale lengths. doi:10.1088/0004-637X/807/1/73"
OH08 = "Oh, S. H., Kim, W.-T., Lee, H. M. and Kim, J. 2008, ApJ 683, 94: physical properties of tidal features in interacting disk galaxies. doi:10.1086/588184"
LT76 = "Lynds, R. and Toomre, A. 1976, ApJ 209, 382: on the interpretation of ring galaxies, the binary ring system II Hz 4; a companion falling straight through a disc pulls its stars in for a moment, and their rebound is a ring that runs outwards. doi:10.1086/154730"
ST10 = "Struck, C. 2010, MNRAS 403, 1516: applying the analytic theory of colliding ring galaxies; the impulse and epicyclic approximations. doi:10.1111/j.1365-2966.2009.16224.x"

STE17 = "Stevens, A. R. H. et al. 2017, MNRAS 467, 2066: how to get cool in the heat, comparing analytic models of hot, cold and cooling gas in haloes and galaxies with EAGLE; gas that cools starts out turning as the hot gas does and loses about 60% of it on the way. doi:10.1093/mnras/stx243"
DEF17 = "DeFelippis, D., Genel, S., Bryan, G. L. and Fall, S. M. 2017, ApJ 841, 16: the impact of galactic winds on the angular momentum of disk galaxies in the Illustris simulation; gas loses about 0.4 dex between the halo and the galaxy and gains about 0.2 dex in the wind fountain. doi:10.3847/1538-4357/aa6dfc"
HOD16 = "Hodges-Kluck, E. J., Miller, M. J. and Bregman, J. N. 2016, ApJ 822, 21: the rotation of the hot gas around the Milky Way; it goes round at 183 ± 41 km/s where the disc goes at 240. doi:10.3847/0004-637X/822/1/21"
PEZ16 = "Pezzulli, G. and Fraternali, F. 2016, MNRAS 455, 2308: accretion, radial flows and abundance gradients in spiral galaxies; gas that lands turning slower than the disc drives gas inwards. doi:10.1093/mnras/stv2397"
ORE26 = "Oren, Y. et al. 2026, ApJ 999, 259: the cosmic baryon cycle in IllustrisTNG, flows of mass, energy, and metals; gas flowing into a galaxy holds 1.5 to 3 times the metals of the halo's gas as a whole. doi:10.3847/1538-4357/ae41bc"
JIA15 = "Jiang, L., Cole, S., Sawala, T. and Frenk, C. S. 2015, MNRAS 448, 1674: orbital parameters of infalling satellite haloes in the hierarchical ΛCDM model; the radial share of the speed goes as exp(B x) − 1 and the speed as a Voigt profile, table 2. doi:10.1093/mnras/stv053"
KEN98 = "Kennicutt, R. C. 1998, ApJ 498, 541: the global Schmidt law in star-forming galaxies; stars form as gas density to the power 1.4 ± 0.15. doi:10.1086/305588"
ELN82 = "Efstathiou, G., Lake, G. and Negroponte, J. 1982, MNRAS 199, 1069: the stability and masses of disc galaxies; a disc grows a bar where V / √(G M / R_d) is under about 1.1. doi:10.1093/mnras/199.4.1069"
FRE70 = "Freeman, K. C. 1970, ApJ 160, 811: on the disks of spiral and S0 galaxies; the speed round an exponential disc of its own pull. doi:10.1086/150474"

PAN21 = "Pandya, V. et al. 2021, MNRAS 508, 2979: characterizing mass, momentum, energy, and metal outflow rates of multiphase galactic winds in the FIRE-2 cosmological simulations. doi:10.1093/mnras/stab2714"
MIT20 = "Mitchell, P. D., Schaye, J. and Bower, R. G. 2020, MNRAS 497, 4495: galactic inflow and wind recycling rates in the EAGLE simulations. doi:10.1093/mnras/staa2252"
BLF20 = "Benitez-Llambay, A. and Frenk, C. 2020, MNRAS 498, 4887: the detailed structure and the onset of galaxy formation in low-mass gaseous dark matter haloes. doi:10.1093/mnras/staa2698"
CRO06 = "Croton, D. J. et al. 2006, MNRAS 365, 11: the many lives of active galactic nuclei; hot gas cools inside the radius where its cooling time is the halo's own crossing time. doi:10.1111/j.1365-2966.2005.09675.x"
SCH09 = "Schure, K. M. et al. 2009, A&A 508, 751: a new radiative cooling curve based on an up-to-date plasma emission code. doi:10.1051/0004-6361/200912495"
HEN20 = "Henriques, B. M. B. et al. 2020, MNRAS 491, 5795: L-GALAXIES 2020, spatially resolved cold gas phases, star formation, and chemical enrichment in galactic discs. doi:10.1093/mnras/stz3233"
CAR20 = "Carraro, R. et al. 2020, A&A 642, A65: coevolution of black hole accretion and star formation in galaxies up to z = 3.5. doi:10.1051/0004-6361/201936649"
KH00 = "Kauffmann, G. and Haehnelt, M. 2000, MNRAS 311, 576: a unified model for the evolution of galaxies and quasars. doi:10.1046/j.1365-8711.2000.03077.x"
BR06 = "Blitz, L. and Rosolowsky, E. 2006, ApJ 650, 933: the role of pressure in GMC formation II, the H2-pressure relation. doi:10.1086/505417"
TAC18 = "Tacconi, L. J. et al. 2018, ApJ 853, 179: PHIBSS, unified scaling relations of gas depletion time and molecular gas fractions. doi:10.3847/1538-4357/aaa4b4"
HOP09 = "Hopkins, P. F. et al. 2009, ApJ 691, 1168: how do disks survive mergers? doi:10.1088/0004-637X/691/2/1168"
SHA21 = "Sharda, P. et al. 2021, MNRAS 502, 5935: the physics of gas phase metallicity gradients in galaxies. doi:10.1093/mnras/stab252"
UBL19 = "Übler, H. et al. 2019, ApJ 880, 48: the evolution and origin of ionized gas velocity dispersion from z about 2.6 to 0.6 with KMOS3D. doi:10.3847/1538-4357/ab27cc"
HOU21 = "Hou, J., Lacey, C. G. and Frenk, C. S. 2021, MNRAS 507, 4241: how well is angular momentum accretion modelled in semi-analytic galaxy formation models? doi:10.1093/mnras/stab2454"
HAF22 = "Hafen, Z. et al. 2022, MNRAS 514, 5056: hot-mode accretion and the physics of thin-disc galaxy formation. doi:10.1093/mnras/stac1603"


def inp(p, l):
    return {"port": p, "letter": l}


def par(p, l, d, r, desc):
    return {"param": p, "letter": l, "default": d, "range": r, "description": desc}


def atom(id_, ins, outs, params, refs, shown, name, formula, inputs, outputs, source, curious, science, examples, constants=None):
    examples = [dict(e, tolerance=1e-9) for e in examples]
    a = {"id": id_, "version": "1.0.0", "cost": "trivial",
            "inputs": [inp(p, l) for p, l in ins],
            "outputs": [inp(p, l) for p, l in outs],
            "params": params,
            "references": refs,
            "shown": shown,
            "equation": {"name": name, "formula": formula, "inputs": inputs, "outputs": outputs,
                         "source": source, "explain": {"curious": curious, "science": science},
                         "examples": examples}}
    if constants:
        a["constants"] = constants
    return a


atoms = []

# 1. The dust a disc's gas holds, face on.
def depth(S, z, x=X_H, mh=M_H, nh=NH_AV):
    return S * x / mh / nh * z * LN10 / 2.5

ex = [dict(S=s, z=z, X=X_H, mH=M_H, NH=NH_AV, tau=depth(s, z)) for (s, z) in [(0.0021, 1.0), (0.0105, 1.5), (0.0002, 0.1)]]
atoms.append(atom(
    "sse.galaxy.dust_depth",
    [("galaxy.gas_surface_density", "S"), ("galaxy.metal_ratio", "z")],
    [("galaxy.dust_depth_v", "tau")],
    [par("hydrogen_share", "X", X_H, [0.7, 0.76], "hydrogen's share of the gas by mass (Asplund et al. 2009)"),
     par("hydrogen_atom", "mH", M_H, [M_H, M_H], "a hydrogen atom's mass, kg"),
     par("columns_per_av", "NH", NH_AV, [1.5e25, 2.5e25], "hydrogen atoms per square metre for one magnitude of dimming in V at the Sun's metals (Bohlin et al. 1978)")],
    [BSD78, AGSS09],
    "τ_V = (Σ X / m_H) / (N_H/A_V) × Z/Z☉ × ln10 / 2.5",
    "How much a galaxy disc's dust dims visible light, looking straight through",
    "tau = S * X / mH / NH * z * ln(10) * 2 / 5",
    {"S": {"kind": "galaxy.gas_surface_density", "unit": "kg m-2", "name": "gas on each square metre of the disc"},
     "z": {"kind": "galaxy.metal_ratio", "unit": "1", "name": "gas's metals over the Sun's"},
     "X": {"kind": "model.hydrogen_share", "unit": "1", "name": "hydrogen's share of the gas by mass"},
     "mH": {"kind": "model.hydrogen_atom", "unit": "kg", "name": "a hydrogen atom's mass"},
     "NH": {"kind": "model.columns_per_av", "unit": "m-2", "name": "hydrogen atoms per square metre for one magnitude in V"}},
    {"tau": {"kind": "galaxy.dust_depth_v", "unit": "1", "name": "optical depth in V straight through the disc"}},
    {"text": "Bohlin, Savage and Drake 1978, ApJ 224, 132", "doi": "10.1086/156357", "where": "N_H/E(B−V) with R_V = 3.1"},
    "Dust is a little of every gas cloud: about one grain per hundred thousand million atoms of hydrogen, more where the gas is rich in metals. Looking through a galaxy's disc, the more gas, the more the starlight behind it is dimmed.",
    "The dust per hydrogen atom is measured along sight lines in our galaxy (Bohlin et al. 1978) and scales with the metals; one magnitude is an optical depth of 2.5/ln 10. A face-on disc's column is its surface density.",
    ex))

# 2. What gets out of a disc where stars and dust are mixed, with the young stars still in their clouds.
def att(t, b):
    return math.exp(-b) * (1.0 if t <= 0 else -math.expm1(-t) / t)

ex = [dict(t=t, b=b, a=att(t, b)) for (t, b) in [(0.0, 0.0), (1.0, 0.0), (0.5, 1.0), (3.0, 0.2)]]
atoms.append(atom(
    "sse.galaxy.dust_attenuation",
    [("galaxy.dust_depth", "t"), ("galaxy.birth_cloud_depth", "b")],
    [("galaxy.light_out_share", "a")],
    [],
    [DDP89, CF00],
    "a = e^−τ_BC (1 − e^−τ) / τ",
    "Share of a disc's starlight that gets out past its dust",
    "a = exp(-b) * (if t <= 0 then 1 else -expm1(-t) / t)",
    {"t": {"kind": "galaxy.dust_depth", "unit": "1", "name": "optical depth of the disc's dust at this wavelength, straight through"},
     "b": {"kind": "galaxy.birth_cloud_depth", "unit": "1", "name": "optical depth of the cloud the stars were born in, at this wavelength"}},
    {"a": {"kind": "galaxy.light_out_share", "unit": "1", "name": "share of the light that gets out"}},
    {"text": "Disney, Davies and Phillipps 1989, MNRAS 239, 939; Charlot and Fall 2000, ApJ 539, 718", "doi": "10.1093/mnras/239.3.939", "where": "the uniform slab; the birth clouds"},
    "A galaxy's stars sit among its dust, not behind it, so some light starts near the front and gets out easily and some starts at the back. The youngest stars are still wrapped in the clouds they were born from, so they are dimmed more.",
    "For emitters and absorbers mixed evenly in a slab of optical depth τ, the light out is (1 − e^−τ)/τ of the light made (Disney et al. 1989). Stars younger than about 10 Myr see their birth cloud as a screen in front (Charlot and Fall 2000).",
    ex))

# 3. The birth cloud around a young population.
def bc(age, tb=1.0, tl=1e7 * YR):
    return tb if age < tl else 0.0

ex = [dict(age=a, tb=1.0, tl=1e7 * YR, b=bc(a)) for a in [1e6 * YR, 5e8 * YR]]
atoms.append(atom(
    "sse.galaxy.birth_cloud_depth",
    [("galaxy.population_age", "age")],
    [("galaxy.birth_cloud_depth_v", "b")],
    [par("birth_cloud_depth", "tb", 1.0, [0.5, 2.0], "extra optical depth in V of a young population's birth cloud (Charlot and Fall 2000)"),
     par("birth_cloud_life", "tl", 1e7 * YR, [3e6 * YR, 3e7 * YR], "how long stars stay in their birth cloud, s (about 10 Myr)")],
    [CF00],
    "τ_BC = τ_V,BC if age < t_BC, else 0",
    "How thick a young cluster's birth cloud still is",
    "b = if age < tl then tb else 0",
    {"age": {"kind": "galaxy.population_age", "unit": "s", "name": "age of the stars"},
     "tb": {"kind": "model.birth_cloud_depth", "unit": "1", "name": "birth cloud's optical depth in V"},
     "tl": {"kind": "model.birth_cloud_life", "unit": "s", "name": "how long the cloud lasts"}},
    {"b": {"kind": "galaxy.birth_cloud_depth_v", "unit": "1", "name": "birth cloud's optical depth in V now"}},
    {"text": "Charlot and Fall 2000, ApJ 539, 718", "doi": "10.1086/309250", "where": "section 4, τ̂_V^BC ≈ 1.0 for t ≤ 10⁷ yr"},
    "New stars are born inside dark clouds of gas and dust. For the first few million years the cloud hides them, until their light and winds blow it away.",
    "Charlot and Fall's two-component model: a birth-cloud optical depth that applies only to stars younger than about 10 Myr, on top of the galaxy's own diffuse dust.",
    ex))

# 4. X-ray binaries.
A_HMXB = 2.6e32 / (MSUN / YR)  # W per kg/s
B_LMXB = 1.0e22 / MSUN  # W per kg

def xray(sfr, mstar, a=A_HMXB, b=B_LMXB):
    return a * sfr + b * mstar

ex = [dict(sfr=s * MSUN / YR, M=m_ * MSUN, a=A_HMXB, bb=B_LMXB, L=xray(s * MSUN / YR, m_ * MSUN)) for (s, m_) in [(1.0, 5e10), (0.0, 1e11), (10.0, 1e9)]]
atoms.append(atom(
    "sse.galaxy.xray_binaries",
    [("galaxy.star_formation_rate", "sfr"), ("galaxy.stellar_mass", "M")],
    [("galaxy.xray_power", "L")],
    [par("hmxb_per_sfr", "a", A_HMXB, [A_HMXB * 0.5, A_HMXB * 2], "X-rays of high-mass binaries per unit of star formation, W per kg/s (Mineo et al. 2012: 2.6e39 erg/s per M☉/yr)"),
     par("lmxb_per_mass", "bb", B_LMXB, [B_LMXB * 0.5, B_LMXB * 2], "X-rays of low-mass binaries per kilogram of stars, W/kg (Gilfanov 2004: about 1e29 erg/s per M☉)")],
    [MGS12, G04],
    "L_X = a SFR + b M★",
    "X-rays from a galaxy's binary stars",
    "L = a * sfr + bb * M",
    {"sfr": {"kind": "galaxy.star_formation_rate", "unit": "kg s-1", "name": "stars formed each second"},
     "M": {"kind": "galaxy.stellar_mass", "unit": "kg", "name": "mass in stars"},
     "a": {"kind": "model.hmxb_per_sfr", "unit": "J kg-1", "name": "X-rays of young binaries per unit of star formation"},
     "bb": {"kind": "model.lmxb_per_mass", "unit": "W kg-1", "name": "X-rays of old binaries per kilogram of stars"}},
    {"L": {"kind": "galaxy.xray_power", "unit": "W", "name": "X-ray power, 0.5 to 8 keV"}},
    {"text": "Mineo, Gilfanov and Sunyaev 2012, MNRAS 419, 2095; Gilfanov 2004, MNRAS 349, 146", "doi": "10.1111/j.1365-2966.2011.19862.x", "where": "the L_X–SFR relation; the L_X–M★ relation"},
    "Where a star orbits a black hole or a neutron star, gas pulled off it heats up until it shines in X-rays. Young heavy pairs come and go with star formation; old light pairs build up with the mass in stars.",
    "High-mass X-ray binaries scale with the star formation rate (Mineo et al. 2012), low-mass ones with the stellar mass (Gilfanov 2004); the two add.",
    ex))

# 5. The hydrogen line.
P_ATOM = 0.75 * H * NU21 * A10

def line(mh, x=X_H):
    return 0.75 * H * NU21 * A10 * mh * x / M_H

ex = [dict(Mg=m_ * MSUN, X=X_H, mH=M_H, A=A10, nu=NU21, P=line(m_ * MSUN)) for m_ in [3.0, 5e9]]
atoms.append(atom(
    "sse.galaxy.hydrogen_line_power",
    [("galaxy.gas_mass", "Mg")],
    [("galaxy.hydrogen_line_power", "P")],
    [par("hydrogen_share", "X", X_H, [0.7, 0.76], "hydrogen's share of the gas by mass (Asplund et al. 2009); all of it counted as atoms"),
     par("hydrogen_atom", "mH", M_H, [M_H, M_H], "a hydrogen atom's mass, kg"),
     par("line_rate", "A", A10, [A10, A10], "the 21 cm line's spontaneous rate, s⁻¹"),
     par("line_frequency", "nu", NU21, [NU21, NU21], "the 21 cm line's frequency, Hz")],
    [FIELD58, WEN66, AGSS09],
    "P = ¾ h ν A₁₀ × M X / m_H",
    "Radio glow of a galaxy's hydrogen at 21 cm",
    "P = 3 / 4 * h * nu * A * Mg * X / mH",
    {"Mg": {"kind": "galaxy.gas_mass", "unit": "kg", "name": "gas mass"},
     "X": {"kind": "model.hydrogen_share", "unit": "1", "name": "hydrogen's share of the gas"},
     "mH": {"kind": "model.hydrogen_atom", "unit": "kg", "name": "a hydrogen atom's mass"},
     "A": {"kind": "model.line_rate", "unit": "s-1", "name": "21 cm line's spontaneous rate"},
     "nu": {"kind": "model.line_frequency", "unit": "s-1", "name": "21 cm line's frequency"},
     "h": {"kind": "constant.h", "unit": "J s", "name": "Planck constant"}},
    {"P": {"kind": "galaxy.hydrogen_line_power", "unit": "W", "name": "power in the 21 cm line"}},
    {"text": "Field 1958, Proc. IRE 46, 240", "doi": "10.1109/JRPROC.1958.286741", "where": "three quarters of the atoms in the upper level when T_s ≫ 0.07 K"},
    "Every hydrogen atom can flip the spin of its electron, about once in ten million years, and give off a radio wave 21 cm long. A galaxy has so many atoms that its gas glows steadily in radio, reaching far past its stars.",
    "In the optically thin limit with a spin temperature far above hν/k (0.07 K), three quarters of the atoms are in the upper hyperfine level, each emitting hν A₁₀. Molecular gas is counted as atomic here (a fudge row).",
    ex, constants={"h": "sheet/h"}))

# 6. How far a place in a disc is from the surroundings wished for (GZ12b, the home star's place).
def mismatch(S, Sw, eS, t, Aw, eA):
    return ((S - Sw) / eS) ** 2 + ((t * 1.25 / LN10 - Aw) / eA) ** 2

PER_PC2 = MSUN / 3.0856775814913673e16 ** 2
wish = dict(Sw=33.4 * PER_PC2, eS=3.0 * PER_PC2, Aw=0.12, eA=0.06)
ex = [dict(S=s * PER_PC2, t=t, **wish, q=mismatch(s * PER_PC2, t=t, **wish))
      for (s, t) in [(33.4, 0.12 * LN10 / 1.25), (36.4, 0.4), (150.0, 1.6), (0.0, 0.0)]]
atoms.append(atom(
    "sse.galaxy.place_mismatch",
    [("galaxy.star_surface_density", "S"), ("galaxy.wanted_star_surface_density", "Sw"),
     ("galaxy.wanted_star_surface_density_error", "eS"), ("galaxy.dust_depth_v", "t"),
     ("galaxy.wanted_pole_dimming", "Aw"), ("galaxy.wanted_pole_dimming_error", "eA")],
    [("galaxy.place_mismatch", "q")],
    [],
    [MPH15, GON23],
    "q = ((Σ★ − Σ★,w)/σ_Σ)² + ((A_pole − A_w)/σ_A)², A_pole = ½ τ_V × 2.5/ln 10",
    "How unlike the wished surroundings a place in a galaxy is",
    "q = ((S - Sw) / eS)^2 + ((t / 2 * 5 / 2 / ln(10) - Aw) / eA)^2",
    {"S": {"kind": "galaxy.star_surface_density", "unit": "kg m-2", "name": "stars on each square metre of the disc here"},
     "Sw": {"kind": "galaxy.wanted_star_surface_density", "unit": "kg m-2", "name": "stars on each square metre wished for"},
     "eS": {"kind": "galaxy.wanted_star_surface_density_error", "unit": "kg m-2", "name": "error on the stars wished for"},
     "t": {"kind": "galaxy.dust_depth_v", "unit": "1", "name": "dust's optical depth in V straight through the disc here"},
     "Aw": {"kind": "galaxy.wanted_pole_dimming", "unit": "1", "name": "magnitudes of dimming in V straight up out of the disc wished for"},
     "eA": {"kind": "galaxy.wanted_pole_dimming_error", "unit": "1", "name": "error on the dimming wished for"}},
    {"q": {"kind": "galaxy.place_mismatch", "unit": "1", "name": "squared number of errors the place is off by: 0 is a match"}},
    {"text": "McKee, Parravano and Hollenbach 2015, ApJ 814, 13; Gontcharov et al. 2023, Astronomy Letters 49", "doi": "10.1088/0004-637X/814/1/13", "where": "the stars (33.4 ± 3 solar masses per square parsec) and the dimming (0.12 ± 0.06 magnitudes) round the Sun that the shipped wish asks for; the measure is the usual sum of squared errors"},
    "No two galaxies are alike, so the same distance from the centre can be a crowded, dusty place in one and an empty one in another. This compares a place's stars and dust with the ones wished for, so a home can be put where its night sky would look right.",
    "The usual chi-squared: each difference is counted in its own error, so what is known well counts for more than what is known roughly. From the midplane, half of the disc's dust lies on the way out, and an optical depth of ln 10 / 2.5 is one magnitude.",
    ex))

# 7. to 10. A galaxy's spiral arms (GA1).
G_N = 6.6743e-11  # CODATA 2018, as the sheet
KPC = 3.0856775814913673e19
GYR = 1e9 * YR


def pattern(R, v, sl, S, X0=4.0, Kw=3.5, G=G_N):
    b = 2 * (1 + max(-0.5, min(sl, 0.9)))
    ka = math.sqrt(b) * v / R
    return ka, ka * ka * R * b / (2 * math.pi * G * S * X0), math.sqrt(b) / (Kw * (2 - b / 2))


ex = []
for (r, v, sl, sd) in [(5.72, 220.0, 0.0, 120.0), (9.0, 170.0, 0.1, 40.0), (3.0, 90.0, 0.5, 30.0), (7.0, 250.0, -0.3, 200.0)]:
    a_ = (r * KPC, v * 1e3, sl, sd * PER_PC2)
    k_, m_, w_ = pattern(*a_)
    ex.append(dict(R=a_[0], v=a_[1], sl=sl, S=a_[3], X0=4.0, Kw=3.5, ka=k_, m=m_, w=w_))
atoms.append(atom(
    "sse.galaxy.arm_pattern",
    [("galaxy.radius", "R"), ("galaxy.circular_speed", "v"), ("galaxy.speed_slope", "sl"), ("galaxy.disc_surface_density", "S")],
    [("galaxy.epicycle_rate", "ka"), ("galaxy.arm_number", "m"), ("galaxy.arm_pitch_tangent", "w")],
    [par("swing_wavelength", "X0", 4.0, [3.0, 4.4], "the wave that swings up most, over the disc's critical wavelength, times (κ/Ω)²: 2 for a flat rotation curve (D'Onghia 2015; Fujii et al. 2011)"),
     par("swing_winding", "Kw", 3.5, [3.0, 4.0], "how far shear has wound the wave when it peaks, κt (Michikoshi and Kokubo 2014)")],
    [MK14, MK16, DON15, FUJ11],
    "κ = Ω √(2(1 + s)); m = κ² R / (2πGΣ X), X = 4 (Ω/κ)²; tan θ = (κ/Ω) / (3.5 Γ), Γ = 1 − s",
    "How many spiral arms a galaxy's disc makes and how tightly they wind",
    "b = 2 * (1 + max(-1 / 2, min(sl, 9 / 10)))\nka = sqrt(b) * v / R\nm = ka * ka * R * b / (2 * pi * G * S * X0)\nw = sqrt(b) / (Kw * (2 - b / 2))",
    {"R": {"kind": "galaxy.radius", "unit": "m", "name": "distance from the galaxy's centre"},
     "v": {"kind": "galaxy.circular_speed", "unit": "m s-1", "name": "speed of a circular orbit there"},
     "sl": {"kind": "galaxy.speed_slope", "unit": "1", "name": "how the speed changes with distance: 0 is a flat rotation curve, 1 a disc that turns as one piece"},
     "S": {"kind": "galaxy.disc_surface_density", "unit": "kg m-2", "name": "stars and gas on each square metre of the disc"},
     "X0": {"kind": "model.swing_wavelength", "unit": "1", "name": "most amplified wavelength over the critical one, times (κ/Ω)²"},
     "Kw": {"kind": "model.swing_winding", "unit": "1", "name": "winding of the wave at its peak"},
     "G": {"kind": "constant.G", "unit": "m3 kg-1 s-2", "name": "gravitational constant"}},
    {"ka": {"kind": "galaxy.epicycle_rate", "unit": "s-1", "name": "how fast a star swings in and out about its orbit"},
     "m": {"kind": "galaxy.arm_number", "unit": "1", "name": "number of arms, before rounding"},
     "w": {"kind": "galaxy.arm_pitch_tangent", "unit": "1", "name": "tangent of the arms' pitch angle"}},
    {"text": "Michikoshi and Kokubo 2014, ApJ 787, 174; D'Onghia 2015, ApJL 808, L8", "doi": "10.1088/0004-637X/787/2/174", "where": "the pitch of the most amplified wave; the number of arms"},
    "A disc turns faster near its middle, so any clump is drawn out into a curve. For a moment the curve turns at the same pace as the stars swinging in and out, and the clump's pull gathers them: an arm. A heavy disc gathers stars from far apart and makes two wide arms; a light one makes many thin ones.",
    "Swing amplification. The critical wavelength is 4π²GΣ/κ²; the wave that grows most is about two of them long round a disc with a flat rotation curve, and (Ω/κ)² shorter or longer in others. Shear Γ = 1 − d ln v/d ln R winds the arm, and it is strongest once κt has reached about 3.5. The slope is held between −½ (all the mass inside) and 0.9 (near a solid body, where nothing shears).",
    ex, constants={"G": "sheet/G"}))


def speed(S, h, kz=1.5, al=0.6, G=G_N):
    return math.sqrt(kz * math.pi * G * S * h) / al


ex = [dict(S=s_ * PER_PC2, h=h_ * KPC, kz=1.5, al=0.6, sR=speed(s_ * PER_PC2, h_ * KPC)) for (s_, h_) in [(50.0, 0.3), (120.0, 0.3), (120.0, 0.9)]]
atoms.append(atom(
    "sse.galaxy.disc_random_speed",
    [("galaxy.disc_surface_density", "S"), ("galaxy.disc_height", "h")],
    [("galaxy.star_random_speed", "sR")],
    [par("profile", "kz", 1.5, [1.5, 2.0], "how the stars thin out upwards: 1.5 for an exponential disc (Bershady et al. 2010)"),
     par("flattening", "al", 0.6, [0.5, 0.7], "random speed up and down over in and out (Bershady et al. 2010)")],
    [BER10],
    "σ_R = √(1.5 π G Σ h) / 0.6",
    "How fast a disc's stars wander in and out, from how thick the disc is",
    "sR = sqrt(kz * pi * G * S * h) / al",
    {"S": {"kind": "galaxy.disc_surface_density", "unit": "kg m-2", "name": "stars and gas on each square metre of the disc"},
     "h": {"kind": "galaxy.disc_height", "unit": "m", "name": "scale height of these stars"},
     "kz": {"kind": "model.profile", "unit": "1", "name": "shape of the disc's profile upwards"},
     "al": {"kind": "model.flattening", "unit": "1", "name": "random speed up and down over in and out"},
     "G": {"kind": "constant.G", "unit": "m3 kg-1 s-2", "name": "gravitational constant"}},
    {"sR": {"kind": "galaxy.star_random_speed", "unit": "m s-1", "name": "random speed of these stars, in and out"}},
    {"text": "Bershady et al. 2010, ApJ 716, 234", "doi": "10.1088/0004-637X/716/1/234", "where": "σ_z² = k π G Σ h and σ_z/σ_R"},
    "A disc of stars is as thick as its stars' own wandering makes it: the faster they move up and down, the further they climb before the disc pulls them back. So a disc's thickness tells how restless its stars are.",
    "Vertical balance of an exponential sheet, σ_z² = 1.5 π G Σ h, with the vertical to radial ratio measured in nearby discs, 0.6.",
    ex, constants={"G": "sheet/G"}))


def q_disc(Sa, Sb, Sg, sa, sb, ka, sg=1.1e4, Ts=1.22, Tg=1.5, G=G_N):
    c = [(Sa / (Ts * sa), sa), (Sb / (Ts * sb), sb), (Sg / (Tg * sg), sg)]
    sm = max(c, key=lambda x: x[0])[1]
    return ka / (math.pi * G * sum(2 * sm * s_ / (sm ** 2 + s_ ** 2) * p_ for p_, s_ in c))


ex = []
for (a_, b_, g_, sa, sb, k_) in [(60.0, 10.0, 20.0, 45.0, 78.0, 45.0), (5.0, 60.0, 0.1, 40.0, 70.0, 60.0), (8.0, 1.0, 12.0, 18.0, 31.0, 35.0)]:
    x = dict(Sa=a_ * PER_PC2, Sb=b_ * PER_PC2, Sg=g_ * PER_PC2, sa=sa * 1e3, sb=sb * 1e3, ka=k_ * 1e3 / KPC)
    ex.append(dict(x, sg=1.1e4, Ts=1.22, Tg=1.5, Q=q_disc(**x)))
atoms.append(atom(
    "sse.galaxy.disc_stability",
    [("galaxy.thin_star_surface_density", "Sa"), ("galaxy.thick_star_surface_density", "Sb"), ("galaxy.gas_surface_density", "Sg"),
     ("galaxy.thin_star_random_speed", "sa"), ("galaxy.thick_star_random_speed", "sb"), ("galaxy.epicycle_rate", "ka")],
    [("galaxy.disc_stability", "Q")],
    [par("gas_speed", "sg", 1.1e4, [6.0e3, 1.5e4], "random speed of the cold gas, m/s (Leroy et al. 2008: about 11 km/s)"),
     par("star_thickness", "Ts", 1.22, [1.0, 1.5], "how much a star layer's thickness steadies it: 0.8 + 0.7 σ_z/σ_R at σ_z/σ_R = 0.6 (Romeo and Falstad 2013)"),
     par("gas_thickness", "Tg", 1.5, [1.0, 1.5], "the same for gas, whose random motion is alike in every direction (Romeo and Falstad 2013)")],
    [RF13, LER08],
    "1/Q = Σ_i W_i / (T_i Q_i), Q_i = κσ_i/(πGΣ_i), W_i = 2σ_mσ_i/(σ_m² + σ_i²), m the least stable layer",
    "How steady a galaxy's disc is against its own pull",
    "pa = Sa / (Ts * sa)\npb = Sb / (Ts * sb)\npg = Sg / (Tg * sg)\ns = if pa >= pb and pa >= pg then sa else if pb >= pg then sb else sg\nt = pa * sa / (s * s + sa * sa) + pb * sb / (s * s + sb * sb) + pg * sg / (s * s + sg * sg)\nQ = ka / (2 * pi * G * s * t)",
    {"Sa": {"kind": "galaxy.thin_star_surface_density", "unit": "kg m-2", "name": "thin disc's stars on each square metre"},
     "Sb": {"kind": "galaxy.thick_star_surface_density", "unit": "kg m-2", "name": "thick disc's stars on each square metre"},
     "Sg": {"kind": "galaxy.gas_surface_density", "unit": "kg m-2", "name": "gas on each square metre"},
     "sa": {"kind": "galaxy.thin_star_random_speed", "unit": "m s-1", "name": "random speed of the thin disc's stars"},
     "sb": {"kind": "galaxy.thick_star_random_speed", "unit": "m s-1", "name": "random speed of the thick disc's stars"},
     "ka": {"kind": "galaxy.epicycle_rate", "unit": "s-1", "name": "how fast a star swings in and out about its orbit"},
     "sg": {"kind": "model.gas_speed", "unit": "m s-1", "name": "random speed of the cold gas"},
     "Ts": {"kind": "model.star_thickness", "unit": "1", "name": "steadying by a star layer's thickness"},
     "Tg": {"kind": "model.gas_thickness", "unit": "1", "name": "steadying by the gas layer's thickness"},
     "G": {"kind": "constant.G", "unit": "m3 kg-1 s-2", "name": "gravitational constant"}},
    {"Q": {"kind": "galaxy.disc_stability", "unit": "1", "name": "stability: below 1 the disc falls into clumps, above about 2 its own pull hardly shapes it"}},
    {"text": "Romeo and Falstad 2013, MNRAS 433, 1389", "doi": "10.1093/mnras/stt809", "where": "Q of a disc of several thick layers"},
    "A disc's own gravity tries to gather it into clumps, and the wandering of its stars and gas smooths them out again. A disc with slow stars or plenty of cold gas is easily stirred into arms. One whose stars rush about in every direction is not.",
    "Toomre's Q for each layer, joined by Romeo and Falstad's rule: the least stable layer counts in full and the others by how near their random speeds are to its own; thickness weakens the pull by T.",
    ex, constants={"G": "sheet/G"}))


def arm_height(Q, n, u, f, Sg, S, Om, M, a0=0.35, aq=0.075, kr=0.34, sg=1.1e4, pw=3.5, G=G_N):
    top = max(0.0, a0 - aq * max(Q, 1.0) ** 2)
    keep = kr * u * n * (u * f + 3 * math.pi * G * sg * Sg) / (G * G * M * S * Om)
    s_ = top * math.sqrt(keep / (top * top + keep)) if top * top + keep > 0 else 0.0
    return math.tanh(pw / 2 * math.log((1 + s_) / (1 - s_)))


ex = []
for (Q_, n_, u_, f_, g_, S_, om_, M_) in [(1.6, 2.0, 80.0, 0.12, 15.0, 100.0, 40.0, 5e10), (1.3, 2.0, 70.0, 0.0, 0.0, 90.0, 45.0, 4e10), (3.0, 4.0, 60.0, 0.1, 10.0, 40.0, 30.0, 2e10), (0.8, 3.0, 40.0, 0.3, 40.0, 70.0, 30.0, 1e10)]:
    x = dict(Q=Q_, n=n_, u=(u_ * 1e3) ** 2, f=f_ / GYR, Sg=g_ * PER_PC2, S=S_ * PER_PC2, Om=om_ * 1e3 / KPC, M=M_ * MSUN)
    ex.append(dict(x, a0=0.35, aq=0.075, kr=0.34, sg=1.1e4, pw=3.5, A=arm_height(**x)))
atoms.append(atom(
    "sse.galaxy.arm_contrast",
    [("galaxy.disc_stability", "Q"), ("galaxy.arm_count", "n"), ("galaxy.star_random_energy", "u"), ("galaxy.specific_star_formation", "f"),
     ("galaxy.gas_surface_density", "Sg"), ("galaxy.disc_surface_density", "S"), ("galaxy.orbit_rate", "Om"), ("galaxy.disc_mass", "M")],
    [("galaxy.arm_contrast", "A")],
    [par("height_at_rest", "a0", 0.35, [0.3, 0.4], "arm height Q would allow at Q = 0 (Fujii et al. 2011: a tenth of 3.5, their fit to N-body discs)"),
     par("height_lost_to_q", "aq", 0.075, [0.06, 0.09], "arm height lost per Q² (Fujii et al. 2011: a tenth of 0.75)"),
     par("relaxation", "kr", 0.34, [0.3, 0.4], "the relaxation time's number (Binney and Tremaine 2008, eq. 7.106), with a Coulomb logarithm of 1 as Fujii et al. 2011 find"),
     par("gas_speed", "sg", 1.1e4, [6.0e3, 1.5e4], "random speed of the cold gas, m/s (Leroy et al. 2008: about 11 km/s)"),
     par("gas_response", "pw", 3.5, [3.0, 4.0], "the power by which the gas's arm contrast exceeds the stars' (Meidt et al. 2021: 3 to 4)")],
    [FUJ11, SC84, MAC99, LER08, MEI21],
    "s_Q = 0.35 − 0.075 Q²; s_c² = 0.34 u n (u f + 3πGσ_gΣ_g) / (G² M Σ Ω); s = s_Q s_c / √(s_Q² + s_c²); A = tanh(3.5 artanh s)",
    "How strong a galaxy's spiral arms are",
    "q = max(Q, 1)\ntop = max(0, a0 - aq * q * q)\nkeep = kr * u * n * (u * f + 3 * pi * G * sg * Sg) / (G * G * M * S * Om)\nd = top * top + keep\ns = if d <= 0 then 0 else top * sqrt(keep / d)\nA = tanh(pw / 2 * ln((1 + s) / (1 - s)))",
    {"Q": {"kind": "galaxy.disc_stability", "unit": "1", "name": "how steady the disc is against its own pull"},
     "n": {"kind": "galaxy.arm_count", "unit": "1", "name": "number of arms"},
     "u": {"kind": "galaxy.star_random_energy", "unit": "m2 s-2", "name": "mean square of the stars' random speed, all directions"},
     "f": {"kind": "galaxy.specific_star_formation", "unit": "s-1", "name": "new stars each second, as a share of the disc"},
     "Sg": {"kind": "galaxy.gas_surface_density", "unit": "kg m-2", "name": "gas on each square metre"},
     "S": {"kind": "galaxy.disc_surface_density", "unit": "kg m-2", "name": "stars and gas on each square metre of the disc"},
     "Om": {"kind": "galaxy.orbit_rate", "unit": "s-1", "name": "how fast the disc turns there"},
     "M": {"kind": "galaxy.disc_mass", "unit": "kg", "name": "mass of the whole disc, stars and gas"},
     "a0": {"kind": "model.height_at_rest", "unit": "1", "name": "arm height at Q = 0"},
     "aq": {"kind": "model.height_lost_to_q", "unit": "1", "name": "arm height lost per Q²"},
     "kr": {"kind": "model.relaxation", "unit": "1", "name": "relaxation time's number"},
     "sg": {"kind": "model.gas_speed", "unit": "m s-1", "name": "random speed of the cold gas"},
     "pw": {"kind": "model.gas_response", "unit": "1", "name": "power by which gas answers the stars' arms"},
     "G": {"kind": "constant.G", "unit": "m3 kg-1 s-2", "name": "gravitational constant"}},
    {"A": {"kind": "galaxy.arm_contrast", "unit": "1", "name": "arm contrast in gas and new stars: 0 is a smooth disc, 1 has nothing between the arms"}},
    {"text": "Fujii et al. 2011, ApJ 730, 109; Meidt et al. 2021, ApJ 913, 113", "doi": "10.1088/0004-637X/730/2/109", "where": "section 3.3, the greatest height for a given Q, and section 3.2, heating by arms; the gas's contrast against the stars'"},
    "Arms stir the stars they pass, and stirred stars make weaker arms. So a disc keeps its spiral only while something calms it: cold gas, which loses its motion when clouds collide, and the new stars born from it. When the gas runs out the arms fade, and a galaxy is left smooth.",
    "Two limits joined. The height the disc's Q allows is Fujii et al.'s fit to N-body discs. The height that can last is where the arms' heating, which goes as height squared, equals the cooling by star birth (each new star starts cold) and by the gas's turbulence, which dies in a crossing time (Mac Low 1999). Gas and star formation then answer the stars' arms by a power of 3.5.",
    ex, constants={"G": "sheet/G"}))

ex = [dict(h=h_ * KPC, k=1.0, a=h_ * KPC) for h_ in [2.6, 4.9]]
atoms.append(atom(
    "sse.galaxy.bar_length",
    [("galaxy.disc_scale_length", "h")],
    [("galaxy.bar_half_length", "a")],
    [par("reach", "k", 1.0, [0.72, 1.21], "a bar's half-length over its disc's scale length: 1.00 on average in spirals of middling type, from 0.72 to 1.21 in the others (Díaz-García et al. 2016, table 2)")],
    [DG16],
    "a = 1.0 h",
    "How far a galaxy's bar reaches from its centre",
    "a = k * h",
    {"h": {"kind": "galaxy.disc_scale_length", "unit": "m", "name": "distance over which the disc's stars thin out by e"},
     "k": {"kind": "model.reach", "unit": "1", "name": "bar's half-length over the disc's scale length"}},
    {"a": {"kind": "galaxy.bar_half_length", "unit": "m", "name": "from the galaxy's centre to the bar's end"}},
    {"text": "Díaz-García et al. 2016, A&A 587, A160", "doi": "10.1051/0004-6361/201526161", "where": "table 2, r_ε/h_R (the radius where the bar's outline is longest for its width)"},
    "Most spiral galaxies, ours among them, have a straight bar of stars across the middle. The stars in it move on long, narrow orbits that keep each other lined up. Bigger discs have bigger bars, and the spiral arms often start from the bar's ends.",
    "A measured average, not a law of motion: infrared pictures of about 600 nearby barred galaxies put the bar's end at 1.07 disc scale lengths in lenticulars, 1.21 in early spirals, 1.00 in middling ones, 0.72 in late ones and 0.95 in the latest.",
    ex))

def splash(q, u):
    return math.sqrt(2.0) * q * u


ex = [dict(q=q_, u=u_, A=splash(q_, u_)) for (q_, u_) in [(0.33, 0.5), (0.01, 0.4)]]
atoms.append(atom(
    "sse.galaxy.splash",
    [("galaxy.companion_mass_ratio", "q"), ("galaxy.passing_slowness", "u")],
    [("galaxy.splash_amplitude", "A")],
    [],
    [LT76, ST10],
    "A = √2 (m/M) (v_c/v)",
    "How hard a galaxy falling straight through a disc makes its stars swing",
    "A = sqrt(2) * q * u",
    {"q": {"kind": "galaxy.companion_mass_ratio", "unit": "1", "name": "companion's mass over the galaxy's own, both inside the disc's bright part"},
     "u": {"kind": "galaxy.passing_slowness", "unit": "1", "name": "speed of a circular orbit there over the companion's speed as it passes"}},
    {"A": {"kind": "galaxy.splash_amplitude", "unit": "1", "name": "how far the disc's stars swing in and out, as a share of their distance from the centre"}},
    {"text": "Lynds and Toomre 1976, ApJ 209, 382; Struck 2010, MNRAS 403, 1516", "doi": "10.1086/154730", "where": "the mechanism; the impulse and epicyclic approximations"},
    "When one galaxy falls straight through the middle of another, its pull draws every star inwards for a moment. Then it is gone, the stars swing back out, and where they crowd together a ring runs out through the disc like a ripple from a stone. A small galaxy leaves hardly a mark: it takes one a good part of the disc's own mass.",
    "Worked here from the impulse approximation: a mass m passing along the axis at speed v gives a star at R the inward kick 2Gm/(Rv). An orbit in a flat rotation curve then swings by kick/κ with κ = √2 v_c/R, so ΔR/R = √2 G m/(R v v_c), and v_c² = GM/R.",
    ex))


# GH2b: a stripped halo and a jolted one, whole as they are in the family.
atoms.append({
 "id": "sse.galaxy.stripped_halo",
 "version": "1.0.0",
 "cost": "trivial",
 "inputs": [{"port": "galaxy.halo_radius_scaled", "letter": "x"}, {"port": "galaxy.halo_cut_scaled", "letter": "t"}],
 "outputs": [{"port": "galaxy.halo_density_left", "letter": "H"}],
 "params": [
  {
   "param": "middle_thinning",
   "letter": "k",
   "default": 0.3,
   "range": [0.0, 1.0],
   "description": "how much the middle thins as the cut moves in: the power of 1 + r_s/r_cut"}],
 "references": [
  "Errani, R. and Navarro, J. F. 2021, MNRAS 505, 18: the asymptotic tidal remnants of cold dark matter subhaloes; what a steady pull leaves of a halo depends only on how much it lost, and nears a halo cut off by an exponential. The power 0.3 is recalled, not read at source. doi:10.1093/mnras/stab1215"],
 "shown": "ρ/ρ₀ = e^(−r/r_cut) / (1 + r_s/r_cut)^κ",
 "equation": {
  "name": "How much of a dark halo's density is left once a bigger galaxy has stripped it",
  "formula": "H = exp(-x / t) / (1 + 1 / t)^k",
  "inputs": {
   "x": {
    "kind": "galaxy.halo_radius_scaled",
    "unit": "1",
    "name": "distance from the halo's middle over its scale radius"},
   "t": {"kind": "galaxy.halo_cut_scaled", "unit": "1", "name": "where the halo is cut off, over its scale radius"},
   "k": {"kind": "model.middle_thinning", "unit": "1", "name": "how much the middle thins as the cut moves in"}},
  "outputs": {
   "H": {
    "kind": "galaxy.halo_density_left",
    "unit": "1",
    "name": "density there over what it was before anything was lost"}},
  "source": {
   "text": "Errani and Navarro 2021, MNRAS 505, 18",
   "doi": "10.1093/mnras/stab1215",
   "where": "the density of what is left"},
  "explain": {
   "curious": "A small galaxy that falls into a big one loses the outside of its dark halo first. What is left shrinks faster than it thins, so it grows denser the more it loses, and a tight little middle can hold on for billions of years.",
   "science": "An NFW halo stripped by tides follows one curve whatever its orbit: its density is its old one times e^(−r/r_cut)/(1 + r_s/r_cut)^κ, with r_cut set by the share of mass still bound."},
  "examples": [
   {"x": 1.0, "t": 2.0, "H": 0.5370631828626454, "tolerance": 1e-09},
   {"x": 0.1, "t": 0.05, "H": 0.05429317604420337, "tolerance": 1e-09}]}})
atoms.append({
 "id": "sse.galaxy.jolt_kept",
 "version": "1.0.0",
 "cost": "trivial",
 "inputs": [{"port": "galaxy.jolt_over_binding", "letter": "h"}],
 "outputs": [{"port": "galaxy.jolt_kept_share", "letter": "K"}],
 "params": [
  {
   "param": "jolt_for_half",
   "letter": "a",
   "default": 7.5,
   "range": [1.0, 50.0],
   "description": "heat over binding energy that frees half of the halo, fitted to section 4.1.1 of van den Bosch et al. 2018"},
  {
   "param": "jolt_steepness",
   "letter": "b",
   "default": 0.69,
   "range": [0.2, 3.0],
   "description": "how steeply the share freed over the share kept climbs with the heat, fitted to the same"}],
 "references": [
  "van den Bosch, F. C., Ogiya, G., Hahn, O. and Burkert, A. 2018, MNRAS 474, 3043: disruption of dark matter substructure, fact or fiction; a jolt of 1 and 10 times a halo's binding energy frees 20 and 55 percent of it. doi:10.1093/mnras/stx2956"],
 "shown": "kept = 1 / (1 + (E/E_b ÷ 7.5)^0.69)",
 "equation": {
  "name": "How much of a small galaxy's halo a sudden jolt leaves in place",
  "formula": "K = 1 / (1 + (h / a)^b)",
  "inputs": {
   "h": {
    "kind": "galaxy.jolt_over_binding",
    "unit": "1",
    "name": "energy the jolt gives over the energy that holds the halo together"},
   "a": {"kind": "model.jolt_for_half", "unit": "1", "name": "jolt that frees half"},
   "b": {"kind": "model.jolt_steepness", "unit": "1", "name": "how steeply the freed part climbs"}},
  "outputs": {"K": {"kind": "galaxy.jolt_kept_share", "unit": "1", "name": "share of the halo still bound"}},
  "source": {
   "text": "van den Bosch et al. 2018, MNRAS 474, 3043",
   "doi": "10.1093/mnras/stx2956",
   "where": "section 4.1.1, a two-number fit to its results"},
  "explain": {
   "curious": "Each time a small galaxy dives through a big one's disc, the pull rises and falls so fast that its stars and dark matter are jolted. The loose outside flies off. The middle hardly feels it, so even a jolt far stronger than the grip that holds the galaxy together leaves some of it behind.",
   "science": "Impulsive heating goes as r², so it goes mostly to matter that is barely bound. Simulated haloes given 1 and 10 times their binding energy lose 20 and 55 percent; a curve with two numbers runs through them and never reaches everything."},
  "examples": [
   {"h": 1.0, "K": 0.800637432081548, "tolerance": 1e-09},
   {"h": 10.0, "K": 0.4505371492755897, "tolerance": 1e-09}]}})

# How a passing companion stirs a disc into arms (GE3b).
def pass_impulse(m, M, d, v, h, c, ed=7.0, G=G_N):
    rim = ed * h
    x_ = max(d, rim)
    return ((1 + c) / 2) ** 2 * m / M * (rim / x_) ** 2 * math.sqrt(G * M / rim) / v


ex = []
for (m_, M_, d_, v_, h_, c_) in [(1.39e11, 3.16e11, 25.0, 480.0, 3.4, 1.0), (7.0e10, 3.16e11, 45.0, 338.0, 3.4, 1.0), (4.0e10, 1.0e11, 11.0, 250.0, 3.2, 0.5), (1.5e11, 4.0e11, 30.0, 400.0, 6.8, -0.8)]:
    x = dict(m=m_ * MSUN, M=M_ * MSUN, d=d_ * KPC, v=v_ * 1e3, h=h_ * KPC, c=c_)
    ex.append(dict(x, ed=7.0, S=pass_impulse(**x)))
atoms.append(atom(
    "sse.galaxy.pass_impulse",
    [("galaxy.satellite_held_mass", "m"), ("galaxy.disc_reach_mass", "M"), ("galaxy.nearest_distance", "d"), ("galaxy.passing_speed", "v"),
     ("galaxy.disc_scale_length", "h"), ("galaxy.pass_alignment", "c")],
    [("galaxy.pass_impulse", "S")],
    [par("disc_edge", "ed", 7.0, [5.0, 9.0], "where the disc's edge is taken to be, in scale lengths (Oh et al. 2015)")],
    [OH15, OH08],
    "S = ((1 + cos i)/2)² (m/M) (R/d)³ (ΔT/T), R = 7 h, ΔT = d/v, T = √(R³/GM), d at least R",
    "How hard a passing galaxy pulls a disc's edge along",
    "rim = ed * h\nx = max(d, rim)\nw = (1 + c) / 2\nS = w * w * m / M * (rim / x) ^ 2 * sqrt(G * M / rim) / v",
    {"m": {"kind": "galaxy.satellite_held_mass", "unit": "kg", "name": "companion's mass as it passes"},
     "M": {"kind": "galaxy.disc_reach_mass", "unit": "kg", "name": "galaxy's mass inside its disc's edge, dark matter and all"},
     "d": {"kind": "galaxy.nearest_distance", "unit": "m", "name": "distance between the two at their closest"},
     "v": {"kind": "galaxy.passing_speed", "unit": "m s-1", "name": "companion's speed at its closest"},
     "h": {"kind": "galaxy.disc_scale_length", "unit": "m", "name": "distance over which the disc's stars thin out by e"},
     "c": {"kind": "galaxy.pass_alignment", "unit": "1", "name": "1 when the companion goes round the way the disc turns, 0 over its poles, -1 against it"},
     "ed": {"kind": "model.disc_edge", "unit": "1", "name": "disc's edge in scale lengths"},
     "G": {"kind": "constant.G", "unit": "m3 kg-1 s-2", "name": "gravitational constant"}},
    {"S": {"kind": "galaxy.pass_impulse", "unit": "1", "name": "push the pass gives a star at the disc's edge, over the star's own motion"}},
    {"text": "Oh, Kim and Lee 2015, ApJ 807, 73", "doi": "10.1088/0004-637X/807/1/73", "where": "equation 6, the strength S of a tidal encounter"},
    "A galaxy that goes by pulls hardest on the near edge of a disc. A heavy one, a near one or a slow one pulls more. It matters which way it goes: one that travels the way the disc turns keeps the same stars company and draws them along, while one going the other way rushes past them and hardly leaves a trace.",
    "The tidal pull at the disc's edge over the galaxy's own there, times how long the pass lasts over how long a star takes to go round by one radian. The squared cosine is the share of a quadrupole pull, on an orbit tilted by i, that turns with the disc and has two arms (the Wigner function d²₂₂). A body closer than the edge is counted at the edge.",
    ex, constants={"G": "sheet/G"}))


def pass_arms(S, t, Om, ka, ks=4.38, ps=1.1, pw=3.5, np=2.9, nf=3.2, tp=0.315, w=0.75):
    k_ = Om * max(t, 0.0) / (2 * math.pi) / np
    g_ = k_ if k_ < 1 else math.exp((1 - k_) * np / nf)
    return math.tanh(pw * ks * S ** ps * g_), tp * max(k_, 1.0) ** -w, Om - ka / 2


ex = []
for (S_, t_, om_) in [(0.248, 0.45, 39.0), (0.065, 0.45, 39.0), (0.065, 0.2, 39.0), (0.12, 1.5, 39.0), (0.02, 1.0, 25.0)]:
    x = dict(S=S_, t=t_ * GYR, Om=om_ * 1e3 / KPC, ka=1.4 * om_ * 1e3 / KPC)
    A_, tan_, w_ = pass_arms(**x)
    ex.append(dict(x, ks=4.38, ps=1.1, pw=3.5, np=2.9, nf=3.2, tp=0.315, w=0.75, A=A_, p=tan_, W=w_))
atoms.append(atom(
    "sse.galaxy.pass_arms",
    [("galaxy.pass_impulse", "S"), ("galaxy.time_since_pass", "t"), ("galaxy.orbit_rate", "Om"), ("galaxy.epicycle_rate", "ka")],
    [("galaxy.arm_contrast", "A"), ("galaxy.arm_pitch_tangent", "p"), ("galaxy.arm_pattern_rate", "W")],
    [par("answer", "ks", 4.38, [3.5, 5.5], "how strongly the stars bunch for a pass of strength 1: the arms' pull 0.82 S^1.1 (Oh et al. 2015) over 0.187, the disc's own share of the pull 2.2 scale lengths out in their galaxy"),
     par("answer_power", "ps", 1.1, [1.0, 1.2], "power of S the arms' strength goes by (Oh et al. 2015)"),
     par("gas_response", "pw", 3.5, [3.0, 4.0], "the power by which the gas's arm contrast exceeds the stars' (Meidt et al. 2021: 3 to 4), as in sse.galaxy.arm_contrast"),
     par("turns_to_peak", "np", 2.9, [1.9, 3.8], "turns of the disc from the pass to the strongest arms (Oh et al. 2015: 0.3 to 0.6 billion years in a disc that turns in 0.157)"),
     par("turns_to_fade", "nf", 3.2, [2.5, 4.0], "turns over which the arms then fall by e (Oh et al. 2015: 0.5 billion years)"),
     par("pitch_at_peak", "tp", 0.315, [0.27, 0.36], "tangent of the arms' pitch at their strongest (Oh et al. 2015: 15 to 20 degrees)"),
     par("winding", "w", 0.75, [0.6, 1.0], "power of time by which the arms wind up after that (Oh et al. 2015: 0.75; 1 with no pull of their own)")],
    [OH15, MEI21],
    "s = 4.38 S^1.1 × (n/2.9 up to the peak, then e^−(n − 2.9)/3.2), n = Ω t / 2π; A = tanh(3.5 s); tan i = 0.315 (n/2.9)^−0.75 after the peak; they turn at Ω − κ/2",
    "The two arms a passing galaxy raises",
    "k = Om * max(t, 0) / (2 * pi) / np\ng = if k < 1 then k else exp((1 - k) * np / nf)\nA = tanh(pw * ks * S ^ ps * g)\np = tp * max(k, 1) ^ (0 - w)\nW = Om - ka / 2",
    {"S": {"kind": "galaxy.pass_impulse", "unit": "1", "name": "push the pass gave a star at the disc's edge, over the star's own motion"},
     "t": {"kind": "galaxy.time_since_pass", "unit": "s", "name": "time since the closest moment"},
     "Om": {"kind": "galaxy.orbit_rate", "unit": "s-1", "name": "how fast the disc turns where its arms are read"},
     "ka": {"kind": "galaxy.epicycle_rate", "unit": "s-1", "name": "how fast a star swings in and out about its orbit there"},
     "ks": {"kind": "model.answer", "unit": "1", "name": "how strongly the stars bunch"},
     "ps": {"kind": "model.answer_power", "unit": "1", "name": "power of the pass's strength"},
     "pw": {"kind": "model.gas_response", "unit": "1", "name": "power by which gas answers the stars' arms"},
     "np": {"kind": "model.turns_to_peak", "unit": "1", "name": "turns to the strongest arms"},
     "nf": {"kind": "model.turns_to_fade", "unit": "1", "name": "turns to fade by e"},
     "tp": {"kind": "model.pitch_at_peak", "unit": "1", "name": "tangent of the pitch at the peak"},
     "w": {"kind": "model.winding", "unit": "1", "name": "power by which they wind up"}},
    {"A": {"kind": "galaxy.arm_contrast", "unit": "1", "name": "arm contrast in gas and new stars: 0 is a smooth disc, 1 has nothing between the arms"},
     "p": {"kind": "galaxy.arm_pitch_tangent", "unit": "1", "name": "tangent of the arms' pitch angle"},
     "W": {"kind": "galaxy.arm_pattern_rate", "unit": "s-1", "name": "how fast the two arms turn as a shape"}},
    {"text": "Oh, Kim and Lee 2015, ApJ 807, 73; Meidt et al. 2021, ApJ 913, 113", "doi": "10.1088/0004-637X/807/1/73", "where": "section 3.3: peak arm strength against S, its growth and fading, and the pitch angle's; the gas's contrast against the stars'"},
    "Many of the grandest two-armed spirals, the Whirlpool among them, have a companion close by. Its pull drew the disc out on two sides, and the disc's turning wound the two sides into arms. They are strongest after about three turns, wind tighter and tighter, and are mostly gone after ten. The arms are a crowding that the stars pass through, so they go round more slowly than the stars do.",
    "Fits to N-body discs passed by a companion in the disc's own plane. Their arm strength F is the arms' pull over the galaxy's; over the disc's own share of that pull (2πGΣR/V² = 0.187 at 2.2 scale lengths in their galaxy) it is the stars' relative bunching s, which agrees with their own measured 1.22 + 0.70 log P. Gas and new stars answer by a power of 3.5. They turn at Ω − κ/2, the rate of a two-armed kinematic wave (section 3.4). Times are counted in turns of the disc, so that they carry over to other galaxies.",
    ex))


# 13. to 18. How a torn satellite's stars spread (GH4b).
def scale(m_, M_):
    return min(1.0, (m_ / M_) ** (1 / 3))


ex = [dict(m=m_ * MSUN, M=M_ * MSUN, s=scale(m_, M_)) for (m_, M_) in [(1e8, 1e11), (3e10, 3e11), (5e11, 1e11)]]
atoms.append(atom(
    "sse.galaxy.tidal_scale",
    [("galaxy.satellite_held_mass", "m"), ("galaxy.host_inside_mass", "M")],
    [("galaxy.tidal_scale", "s")],
    [],
    [J98, JSB01],
    "s = (m / M)^(1/3), at most 1",
    "How far a satellite's lost stars stray from its own orbit",
    "s = min(1, cbrt(m / M))",
    {"m": {"kind": "galaxy.satellite_held_mass", "unit": "kg", "name": "satellite's mass inside its tidal radius"},
     "M": {"kind": "galaxy.host_inside_mass", "unit": "kg", "name": "host's mass inside the satellite's distance"}},
    {"s": {"kind": "galaxy.tidal_scale", "unit": "1", "name": "tidal radius over distance, about: the stars' offset in energy over the square of the circular speed, and the stream's width over its distance"}},
    {"text": "Johnston 1998, ApJ 495, 297", "doi": "10.1086/305273", "where": "the tidal scale s"},
    "A small galaxy holds on to stars only out to where the big one pulls harder. Stars slip away from that edge, so the heavier the small galaxy, the further from its own path its lost stars begin, and the faster they string out.",
    "The Roche argument: r_t/r is about (m/M)^(1/3). m is what the satellite holds inside its tidal radius, not its whole mass; Johnston's rule is for m well below M, so the ratio is held at 1.",
    ex))


ex = [dict(q=q_, s=s_, lam=math.exp(q_ * s_)) for (q_, s_) in [(1.0, 0.1), (-1.0, 0.1), (2.0, 0.3), (0.0, 0.5)]]
atoms.append(atom(
    "sse.galaxy.debris_orbit_scale",
    [("galaxy.debris_energy", "q"), ("galaxy.tidal_scale", "s")],
    [("galaxy.debris_orbit_scale", "lam")],
    [],
    [J98, HJ15],
    "λ = e^(q s)",
    "How much larger and slower a lost star's orbit is than its satellite's",
    "lam = exp(q * s)",
    {"q": {"kind": "galaxy.debris_energy", "unit": "1", "name": "star's energy offset, in units of s v_c²: positive trails, negative leads"},
     "s": {"kind": "galaxy.tidal_scale", "unit": "1", "name": "tidal scale when it left"}},
    {"lam": {"kind": "galaxy.debris_orbit_scale", "unit": "1", "name": "its orbit's size and its time round, over the satellite's"}},
    {"text": "Johnston 1998, ApJ 495, 297", "doi": "10.1086/305273", "where": "debris energies in units of s v_c², in a logarithmic potential"},
    "A star that slips off the far side of a small galaxy gains a little energy, takes a bigger orbit and falls behind. One that slips off the near side loses a little, takes a smaller orbit and runs ahead. That is all a star stream is, and on an orbit that plunges through the centre the same stars bunch up where they turn back, as shells.",
    "Where the rotation curve is flat the potential is v_c² ln r, and an orbit made λ times larger takes λ times longer and has v_c² ln λ more energy. So an offset of q s v_c² is the satellite's orbit scaled by e^(q s) in both size and time.",
    ex))


def debris_share(q, T):
    if T > 0.5:
        return max(0.0, min(1.0, (q + 1) / 2))
    a_ = min(abs(q), 2.0)
    g_ = a_ * a_ / 2 if a_ < 1 else 1 - (2 - a_) ** 2 / 2
    return 0.5 + math.copysign(g_ / 2, q)


ex = [dict(q=q_, T=t_, F=debris_share(q_, t_)) for (q_, t_) in [(-1.0, 0.0), (0.5, 0.0), (1.5, 0.0), (-0.5, 1.0), (1.0, 1.0)]]
atoms.append(atom(
    "sse.galaxy.debris_energy_share",
    [("galaxy.debris_energy", "q"), ("galaxy.torn_apart", "T")],
    [("galaxy.debris_energy_share", "F")],
    [],
    [J98, EK89],
    "stripped: two tails, each a triangle over 0 < |q| < 2 with its peak at 1; torn apart: even over −1 < q < 1",
    "Share of a satellite's lost stars with less energy than this",
    "a = min(abs(q), 2)\ng = if a < 1 then a * a / 2 else 1 - (2 - a) * (2 - a) / 2\nF = if T > 1 / 2 then max(0, min(1, (q + 1) / 2)) else if q < 0 then (1 - g) / 2 else (1 + g) / 2",
    {"q": {"kind": "galaxy.debris_energy", "unit": "1", "name": "energy offset, in units of s v_c²"},
     "T": {"kind": "galaxy.torn_apart", "unit": "1", "name": "1 if the satellite came apart as they left, 0 if it went on"}},
    {"F": {"kind": "galaxy.debris_energy_share", "unit": "1", "name": "share of the stars with a smaller offset"}},
    {"text": "Johnston 1998, ApJ 495, 297; Evans and Kochanek 1989, ApJL 346, L13", "doi": "10.1086/305273", "where": "debris energies fall to nothing by about twice s v_c² with a dip at the satellite's own; the even spread of a body torn at once"},
    "Stars leave a small galaxy by two gates, one towards the big galaxy and one away from it, so they form two tails with a gap between. If the small galaxy comes apart altogether, there is no gap: its stars fill the whole path between the tails.",
    "Johnston's N-body debris has two humps near ±s v_c² that end near twice that; a triangle on each side is the simplest shape with those three marks (a fudge row). When the last of the body goes at one pass its mass is even in energy across its own width (Evans and Kochanek 1989).",
    ex))


def width(s, r, t, P, f=0.05):
    return s * r * (1 + 4 * math.pi * f * t / (math.sqrt(2) * P))


ex = [dict(s=s_, r=r_ * KPC, t=t_ * GYR, P=P_ * GYR, f=0.05, w=width(s_, r_ * KPC, t_ * GYR, P_ * GYR)) for (s_, r_, t_, P_) in [(0.02, 20.0, 0.0, 0.4), (0.05, 40.0, 3.0, 0.8), (0.3, 60.0, 5.0, 1.2)]]
atoms.append(atom(
    "sse.galaxy.stream_width",
    [("galaxy.tidal_scale", "s"), ("galaxy.radius", "r"), ("galaxy.time_since_leaving", "t"), ("galaxy.radial_period", "P")],
    [("galaxy.stream_width", "w")],
    [par("widening", "f", 0.05, [0.02, 0.1], "how fast turning points drift apart, per turn and per tidal scale (Johnston et al. 2001: about 0.05 in a logarithmic potential)")],
    [JSB01, HW99],
    "w = s r (1 + 4π × 0.05 t / (√2 P))",
    "How wide a stream of torn stars is",
    "w = s * r * (1 + 4 * pi * f * t / (sqrt(2) * P))",
    {"s": {"kind": "galaxy.tidal_scale", "unit": "1", "name": "tidal scale when the stars left"},
     "r": {"kind": "galaxy.radius", "unit": "m", "name": "distance from the host's centre"},
     "t": {"kind": "galaxy.time_since_leaving", "unit": "s", "name": "time since the stars left"},
     "P": {"kind": "galaxy.radial_period", "unit": "s", "name": "time their orbit takes to go in and out once"},
     "f": {"kind": "model.widening", "unit": "1", "name": "drift of the turning points"}},
    {"w": {"kind": "galaxy.stream_width", "unit": "m", "name": "width holding the middle 80 percent of the stars"}},
    {"text": "Johnston, Sackett and Bullock 2001, ApJ 557, 137", "doi": "10.1086/321644", "where": "equations 7 and 8, with the bracket at its typical 0.05"},
    "A stream starts as wide as the gap its stars slipped through. The stars' orbits do not turn back in quite the same places, so lap by lap it widens. A big galaxy leaves a broad, short-lived smear; a globular cluster leaves a thread that lasts for ages.",
    "The width at release is s R; orbits that differ in angular momentum by s turn at slightly different angles, which adds 4π × 0.05 t/T_ψ, with T_ψ = √2 T_R for near-round orbits where the rotation curve is flat. The same growth is used through the orbit's plane, as Johnston et al. find for discs and flattened haloes, which with the lengthening gives Helmi and White's t^-3 fall in density.",
    ex))


def depth_share(a, b, t, P):
    x = max(b / a, 1.1)
    u = 2 * math.log(x) / (x * x - 1)
    return min(1.0, (u / (1 - u) if u < 1 else 1.0) + (P / (2 * math.pi * t) if t > 0 else 1.0))


ex = [dict(a=a_ * KPC, b=b_ * KPC, t=t_ * GYR, P=P_ * GYR, D=depth_share(a_, b_, t_, P_)) for (a_, b_, t_, P_) in [(20.0, 22.0, 3.0, 0.5), (2.0, 40.0, 3.0, 0.5), (11.0, 40.0, 2.0, 0.6), (2.0, 40.0, 0.0, 0.5)]]
atoms.append(atom(
    "sse.galaxy.stream_depth",
    [("galaxy.nearest_distance", "a"), ("galaxy.farthest_distance", "b"), ("galaxy.time_since_leaving", "t"), ("galaxy.radial_period", "P")],
    [("galaxy.stream_depth", "D")],
    [],
    [HQ88, HJ15, JSB01],
    "D = u / (1 − u) + P / (2πt), at most 1; u = 2 ln(b/a) / ((b/a)² − 1)",
    "How sharp the edge is where a stream of stars turns back",
    "x = max(b / a, 1 + 1 / 10)\nu = 2 * ln(x) / (x * x - 1)\ne = if u < 1 then u / (1 - u) else 1\ny = if t > 0 then P / (2 * pi * t) else 1\nD = min(1, e + y)",
    {"a": {"kind": "galaxy.nearest_distance", "unit": "m", "name": "orbit's nearest distance"},
     "b": {"kind": "galaxy.farthest_distance", "unit": "m", "name": "orbit's farthest distance"},
     "t": {"kind": "galaxy.time_since_leaving", "unit": "s", "name": "time since the stars left"},
     "P": {"kind": "galaxy.radial_period", "unit": "s", "name": "time their orbit takes to go in and out once"}},
    {"D": {"kind": "galaxy.stream_depth", "unit": "1", "name": "stream's thickness towards the centre over its width: 1 is a round tube, near 0 a thin sheet"}},
    {"text": "Hernquist and Quinn 1988, ApJ 331, 682", "doi": "10.1086/166592", "where": "sharp-edged wraps on radial orbits; the closed form here is worked out for a flat rotation curve"},
    "Stars on a plunging orbit all climb, slow down and fall back at nearly the same height, like balls thrown up at the same speed. So they gather in a thin sheet with a sharp outer edge: a shell. Stars on a rounder orbit have no such common height, and make a tube.",
    "At a given energy in a flat rotation curve, a spread s in angular momentum moves the turning point by s u/(1 − u) of its distance, u being the square of the speed there over the circular speed. That is small when the orbit plunges. What remains is how far apart the stars set out, s of an orbit's radian, which shears down as P/(2πt).",
    ex))


def crossings(s, k, t, v, w, a, b, e=2.563, n=10.0):
    A = 4 * math.pi * (w / e) ** 2
    r1 = max(0.0, a - w / 2)
    r2 = b + w / 2
    f = min(1.0, w / (a + b))
    N = k * s * t * v * A / (4 * math.pi / 3 * f * (r2 ** 3 - r1 ** 3))
    return N, math.exp(-(N / n) ** 2)


ex = []
for (s_, k_, t_, v_, w_, a_, b_) in [(0.02, 4.0, 3.0, 220.0, 0.6, 15.0, 30.0), (0.31, 4.0, 2.0, 200.0, 26.0, 15.0, 45.0), (0.3, 2.0, 1.0, 200.0, 9.0, 1.2, 50.0)]:
    x = dict(s=s_, k=k_, t=t_ * GYR, v=v_ * 1e3, w=w_ * KPC, a=a_ * KPC, b=b_ * KPC)
    N_, K_ = crossings(**x)
    ex.append(dict(x, e=2.563, n=10.0, N=N_, K=K_))
atoms.append(atom(
    "sse.galaxy.stream_crossings",
    [("galaxy.tidal_scale", "s"), ("galaxy.debris_energy_range", "k"), ("galaxy.time_since_leaving", "t"), ("galaxy.orbit_speed", "v"),
     ("galaxy.stream_width", "w"), ("galaxy.nearest_distance", "a"), ("galaxy.farthest_distance", "b")],
    [("galaxy.stream_crossings", "N"), ("galaxy.stream_share", "K")],
    [par("width_in_spreads", "e", 2.563, [2.563, 2.563], "10th to 90th percentile width of a Gaussian over its standard deviation"),
     par("strands_mixed", "n", 10.0, [3.0, 30.0], "strands through a place at which they count as mixed: ten leave an unevenness of 1/√10, about a third")],
    [HW99, JSB01, DON20, MAN19],
    "N = k s t v × 4πσ² / V, σ = w / 2.563, V = (4π/3) f ((b + w/2)³ − (a − w/2)³), f = w/(a + b) at most 1; share = e^−(N/10)²",
    "How far a stream has mixed into a smooth halo",
    "x = max(0, a - w / 2)\ny = b + w / 2\nf = min(1, w / (a + b))\nN = 3 * k * s * t * v * w * w / (e * e * f * (y * y * y - x * x * x))\nK = exp(-(N / n)^2)",
    {"s": {"kind": "galaxy.tidal_scale", "unit": "1", "name": "tidal scale when the stars left"},
     "k": {"kind": "galaxy.debris_energy_range", "unit": "1", "name": "from the least energy offset to the greatest, in units of s v_c²: 4 for two tails, 2 for a body torn apart"},
     "t": {"kind": "galaxy.time_since_leaving", "unit": "s", "name": "time since the stars left"},
     "v": {"kind": "galaxy.orbit_speed", "unit": "m s-1", "name": "mean speed along the orbit"},
     "w": {"kind": "galaxy.stream_width", "unit": "m", "name": "stream's width at its orbit's middle distance"},
     "a": {"kind": "galaxy.nearest_distance", "unit": "m", "name": "orbit's nearest distance"},
     "b": {"kind": "galaxy.farthest_distance", "unit": "m", "name": "orbit's farthest distance"},
     "e": {"kind": "model.width_in_spreads", "unit": "1", "name": "width over standard deviation"},
     "n": {"kind": "model.strands_mixed", "unit": "1", "name": "strands through a place at which they count as mixed"}},
    {"N": {"kind": "galaxy.stream_crossings", "unit": "1", "name": "strands of the same stream through any place on it"},
     "K": {"kind": "galaxy.stream_share", "unit": "1", "name": "share of the stars still on strands that can be told apart"}},
    {"text": "Helmi and White 1999, MNRAS 307, 495", "doi": "10.1046/j.1365-8711.1999.02616.x", "where": "the number of streams through a place grows as the stream lengthens; the volume is the ring or shell the orbit fills"},
    "A stream winds round its galaxy like wool round a ball. While the turns are few you can follow the thread. Once every place has many turns passing through it, there is only a ball of wool: the smooth halo.",
    "The stream is k s t v long with a cross-section of 4πσ² as its own neighbours see it, wound through the room its orbit fills: a ring as thick as the stream is wide, which becomes the whole shell once the width nears the orbit's size. N strands at random leave an unevenness of 1/√N. The form of the fade and the ten strands are a choice (a fudge row), checked against N-body shells, which last up to about 5 Gyr (Donlon et al. 2020; Mancillas et al. 2019). Johnston et al. tell streamers apart up to s = 0.31 after four radial periods, where N is about 2.",
    ex))

p = 'packs/base-physics/formulas/galaxy.json'
# AM1: a galaxy's books of turning.
def pair(m, M, h):
    return m * M / (m + M) * h

ex = [dict(m=m, M=M, h=h, L=pair(m, M, h)) for m, M, h in [(1.0e11 * MSUN, 9.0e11 * MSUN, 5.0e26), (5.0e11 * MSUN, 5.0e11 * MSUN, -5.0e26), (1.0, 3.0, 4.0)]]
atoms.append(atom(
    "sse.galaxy.pair_turning",
    [("web.small_halo_mass", "m"), ("web.halo_mass", "M"), ("galaxy.orbit_sweep", "h")],
    [("galaxy.orbit_turning", "L")],
    [],
    [MD99],
    "L = m M / (m + M) × (r × v)",
    "How much turning two galaxies circling each other hold",
    "L = m * M / (m + M) * h",
    {"m": {"kind": "web.small_halo_mass", "unit": "kg", "name": "mass of the companion"},
     "M": {"kind": "web.halo_mass", "unit": "kg", "name": "mass of the galaxy it circles"},
     "h": {"kind": "galaxy.orbit_sweep", "unit": "m2 s-1", "name": "distance between them times their speed sideways past each other"}},
    {"L": {"kind": "galaxy.orbit_turning", "unit": "kg m2 s-1", "name": "angular momentum of the pair about the middle they share"}},
    {"text": "Murray and Dermott 1999, Solar System Dynamics", "doi": "10.1017/CBO9781139174817", "where": "chapter 2, both bodies' orbits about their common centre"},
    "Two galaxies never circle a fixed point in one of them: they swing round the balance point between them, and the big one swings too. For a small companion that hardly matters. For one as heavy as its host it halves the turning.",
    "The angular momentum about the pair's own centre of mass is the reduced mass times r × v of one about the other.",
    ex))

def spin(L, M, R, v):
    return L / (math.sqrt(2) * M * R * v)

ex = [dict(L=L, M=M, R=R, v=v, s=spin(L, M, R, v)) for L, M, R, v in [(7.0e67, 1.0e12 * MSUN, 6.2e21, 1.45e5), (1.0e68, 2.0e12 * MSUN, 7.8e21, 1.8e5)]]
atoms.append(atom(
    "sse.galaxy.halo_spin",
    [("galaxy.halo_turning", "L"), ("web.halo_mass", "M"), ("galaxy.halo_edge", "R"), ("galaxy.circular_speed", "v")],
    [("galaxy.halo_spin", "s")],
    [],
    [BUL01],
    "λ′ = J / (√2 M V R)",
    "How fast a halo of dark matter turns, for its size",
    "s = L / (sqrt(2) * M * v * R)",
    {"L": {"kind": "galaxy.halo_turning", "unit": "kg m2 s-1", "name": "angular momentum of the halo's matter"},
     "M": {"kind": "web.halo_mass", "unit": "kg", "name": "mass of that matter"},
     "R": {"kind": "galaxy.halo_edge", "unit": "m", "name": "distance from the halo's middle to its edge"},
     "v": {"kind": "galaxy.circular_speed", "unit": "m s-1", "name": "speed of a circular orbit at the edge"}},
    {"s": {"kind": "galaxy.halo_spin", "unit": "1", "name": "the halo's turning over about what it would need to hold itself up by turning"}},
    {"text": "Bullock et al. 2001, ApJ 555, 240", "doi": "10.1086/321477", "where": "equation 5, the spin parameter λ′"},
    "A halo of dark matter hardly turns at all: its particles rush about every way, and only a slight lean one way over the other is left when they are added up. That small lean is what makes galaxies flat, because gas keeps it as it sinks.",
    "J inside radius R over √2 M V R, with V the circular speed at R. Simulated haloes have a middle value near 0.035 and a spread of about 0.5 in its logarithm.",
    ex))

def held(k, M, v):
    return k / (2 * M * v)

ex = [dict(K=k, M=M, v=v, h=held(k, M, v)) for k, M, v in [(2.0e67, 5.0e10 * MSUN, 2.2e5), (1.0e66, 5.0e9 * MSUN, 1.0e5)]]
atoms.append(atom(
    "sse.galaxy.disc_size_from_turning",
    [("galaxy.disc_turning", "K"), ("galaxy.disc_star_mass", "M"), ("galaxy.circular_speed", "v")],
    [("galaxy.disc_scale_length", "h")],
    [],
    [MMW98],
    "R_d = J_d / (2 M_d V)",
    "How wide a disc its turning holds open",
    "h = K / (2 * M * v)",
    {"K": {"kind": "galaxy.disc_turning", "unit": "kg m2 s-1", "name": "angular momentum of the disc's stars, each counted forward"},
     "M": {"kind": "galaxy.disc_star_mass", "unit": "kg", "name": "mass of the disc's stars"},
     "v": {"kind": "galaxy.circular_speed", "unit": "m s-1", "name": "speed of a circular orbit in the disc"}},
    {"h": {"kind": "galaxy.disc_scale_length", "unit": "m", "name": "distance over which the disc's stars thin out by a factor e"}},
    {"text": "Mo, Mao and White 1998, MNRAS 295, 319", "doi": "10.1046/j.1365-8711.1998.01227.x", "where": "section 2.2: a thin exponential disc where every orbit has one speed holds 2 M V R_d"},
    "A disc of stars is held open by its turning, as a spun pizza is. Give the same stars more turning and they must circle further out. Take some away and the whole disc draws in.",
    "An exponential disc of scale length R_d in a flat rotation curve holds J = 2 M V R_d. It leaves out how the curve dips inwards and how the disc's own pull lifts it.",
    ex))

def headlong(x, B):
    return (math.expm1(B * x) / B - x) / (math.expm1(B) / B - 1)

ex = [dict(x=x, B=B, u=headlong(x, B)) for x, B in [(0.5, 0.049), (0.8, 1.044), (0.95, 2.878), (1.0, 2.878)]]
atoms.append(atom(
    "sse.galaxy.infall_headlong_share",
    [("galaxy.infall_headlong", "x"), ("galaxy.infall_headlong_lean", "B")],
    [("galaxy.share_below", "u")],
    [],
    [JIA15],
    "P(x) ∝ exp(B x) − 1; share below x = ((e^(Bx) − 1)/B − x) / ((e^B − 1)/B − 1)",
    "How head-on companions fall in",
    "u = (expm1(B * x) / B - x) / (expm1(B) / B - 1)",
    {"x": {"kind": "galaxy.infall_headlong", "unit": "1", "name": "part of the speed that points straight at the middle, over all of it"},
     "B": {"kind": "galaxy.infall_headlong_lean", "unit": "1", "name": "how strongly the falls lean to head-on: heavier companions more"}},
    {"u": {"kind": "galaxy.share_below", "unit": "1", "name": "share of companions that come in less head-on than this", "valid": [0.0, 1.0]}},
    {"text": "Jiang, Cole, Sawala and Frenk 2015, MNRAS 448, 1674", "doi": "10.1093/mnras/stv053", "where": "equation 12, added up from 0 to x"},
    "Small galaxies fall into big ones along the threads of the cosmic web, so most come in nearly head-on. Few arrive on a round path. The heavier the newcomer, the straighter it falls.",
    "Fitted to a large simulation of dark matter. Turned round, it draws one companion's orbit: pick a share between 0 and 1 and find the x below which that share lies.",
    ex))

def fast(v, mu, F, eta):
    y = v - mu
    return 0.5 + eta * math.atan2(y, F / 2) / math.pi + (1 - eta) * 0.5 * (1 - math.erfc(2 * math.sqrt(math.log(2)) * y / F))

ex = [dict(v=v, mu=mu, F=F, eta=e, u=fast(v, mu, F, e)) for v, mu, F, e in [(1.22, 1.22, 0.318, 0.74), (1.0, 1.181, 0.292, 0.74), (1.6, 1.1, 0.293, 0.55)]]
atoms.append(atom(
    "sse.galaxy.infall_speed_share",
    [("galaxy.infall_speed", "v"), ("galaxy.infall_speed_middle", "mu"), ("galaxy.infall_speed_width", "F"), ("galaxy.infall_speed_wings", "eta")],
    [("galaxy.share_below", "u")],
    [],
    [JIA15],
    "share below v = ½ + η atan(2(v − μ)/F)/π + (1 − η) ½ erf(2√ln2 (v − μ)/F)",
    "How fast companions fall in",
    "y = v - mu\nu = 1/2 + eta * atan2(y, F / 2) / pi + (1 - eta) / 2 * (1 - erfc(2 * sqrt(ln(2)) * y / F))",
    {"v": {"kind": "galaxy.infall_speed", "unit": "1", "name": "speed at the halo's edge over the speed of a circular orbit there"},
     "mu": {"kind": "galaxy.infall_speed_middle", "unit": "1", "name": "the middle speed, in the same measure"},
     "F": {"kind": "galaxy.infall_speed_width", "unit": "1", "name": "full width of the spread of speeds at half its height"},
     "eta": {"kind": "galaxy.infall_speed_wings", "unit": "1", "name": "share of the spread that is long wings rather than a round hump", "valid": [0.0, 1.0]}},
    {"u": {"kind": "galaxy.share_below", "unit": "1", "name": "share of companions that come in slower than this", "valid": [0.0, 1.0]}},
    {"text": "Jiang, Cole, Sawala and Frenk 2015, MNRAS 448, 1674", "doi": "10.1093/mnras/stv053", "where": "the total speed's Voigt profile, table 2, added up to v"},
    "A small galaxy has been falling for billions of years by the time it reaches a big one, so it arrives a little faster than a circular orbit. Most come in within a third of that speed of each other, with a few stragglers and a few sprinters.",
    "A Voigt profile as the usual mix of a Lorentzian and a Gaussian of one width (the block sse.gas.voigt_width finds both numbers), added up from below. Draws outside half to twice the circular speed are left out.",
    ex))

def lands(j, J):
    x = 2 * j / J
    return 1 - (1 + x) * math.exp(-x)

ex = [dict(j=j, J=J, u=lands(j, J)) for j, J in [(1.0e25, 5.0e25), (5.0e25, 5.0e25), (2.0e26, 5.0e25)]]
atoms.append(atom(
    "sse.galaxy.landed_share",
    [("galaxy.turning_per_mass", "j"), ("galaxy.mean_turning_per_mass", "J")],
    [("galaxy.share_below", "u")],
    [],
    [MMW98, FRE70],
    "share turning less than j = 1 − (1 + 2j/J) e^(−2j/J)",
    "Where gas that falls into a disc comes to rest",
    "x = 2 * j / J\nu = 1 - (1 + x) * exp(-x)",
    {"j": {"kind": "galaxy.turning_per_mass", "unit": "m2 s-1", "name": "how much each kilogram turns about the middle: its distance times its speed"},
     "J": {"kind": "galaxy.mean_turning_per_mass", "unit": "m2 s-1", "name": "the same for the gas as a whole"}},
    {"u": {"kind": "galaxy.share_below", "unit": "1", "name": "share of the gas that turns less than this, and so rests further in", "valid": [0.0, 1.0]}},
    {"text": "Mo, Mao and White 1998, MNRAS 295, 319", "doi": "10.1046/j.1365-8711.1998.01227.x", "where": "section 2.2: an exponential disc where every orbit has one speed"},
    "Falling gas keeps its turning, and turning is what holds it up. A parcel that turns a little sinks close to the middle before its circling stops it; one that turns a lot stays far out. That is how one cloud of gas becomes a wide, thin disc.",
    "In a flat rotation curve an exponential disc of scale length R_d has mean turning 2 R_d V per mass, and the share inside R = j/V is 1 − (1 + R/R_d) e^(−R/R_d). The inward dip of the curve is left out.",
    ex))

ex = [dict(J=J, k=1.0, j=J) for J in [9.0e25, 2.0e25]]
atoms.append(atom(
    "sse.galaxy.cooled_turning",
    [("galaxy.mean_turning_per_mass", "J")],
    [("galaxy.turning_per_mass", "j")],
    [par("turning_kept_cooling", "k", 1.0, [0.2, 1.0], "share of its turning that hot gas keeps as it cools onto a disc (Hou et al. 2021 and Hafen et al. 2022: about all; Stevens et al. 2017: 0.4)")],
    [HOU21, HAF22, STE17, DEF17],
    "j = j_hot",
    "How much of its turning hot gas keeps as it cools onto a disc",
    "j = k * J",
    {"J": {"kind": "galaxy.mean_turning_per_mass", "unit": "m2 s-1", "name": "how much each kilogram of the hot gas turns about the middle"},
     "k": {"kind": "model.turning_kept_cooling", "unit": "1", "name": "share of its turning the gas keeps as it cools"}},
    {"j": {"kind": "galaxy.turning_per_mass", "unit": "m2 s-1", "name": "how much each kilogram turns once it is in the disc"}},
    {"text": "Hou, Lacey and Frenk 2021, MNRAS 507, 4241", "doi": "10.1093/mnras/stab2454", "where": "abstract and discussion: gas cooling out of a halo about keeps its turning"},
    "Hot gas round a galaxy is held up by its heat. As it cools it sinks, and like a skater pulling in their arms it goes round faster. It lands where that turning holds it, so how much the gas turns sets how wide the disc is.",
    "The simulations disagree: Hou et al. 2021 and Hafen et al. 2022 follow the gas and find its turning about kept, Stevens et al. 2017 find 60% lost and Illustris 0.37 dex. All kept is taken here; set 0.4 for the other answer. The hot gas keeps whatever is lost.",
    ex))

ex = [dict(j=j, a=0.24, J=j / (1 - 0.24)) for j in [3.6e25, 1.0e25]]
atoms.append(atom(
    "sse.galaxy.lands_among",
    [("galaxy.turning_per_mass", "j")],
    [("galaxy.disc_turning_per_mass", "J")],
    [par("hot_gas_lag", "a", 0.24, [0.0, 0.5], "how far the hot gas falls behind the disc under it, as a share of the disc's speed (Hodges-Kluck et al. 2016: 183 ± 41 km/s against 240, so 0.24 ± 0.17)")],
    [HOD16, PEZ16],
    "J = j / (1 − α), α = 1 − V_hot / V_disc = 0.24",
    "Where in a disc its new gas comes down",
    "J = j / (1 - a)",
    {"j": {"kind": "galaxy.turning_per_mass", "unit": "m2 s-1", "name": "how much each kilogram of the landing gas turns"},
     "a": {"kind": "model.hot_gas_lag", "unit": "1", "name": "how far the hot gas falls behind the disc, as a share of the disc's speed"}},
    {"J": {"kind": "galaxy.disc_turning_per_mass", "unit": "m2 s-1", "name": "how much each kilogram of the disc turns where that gas lands"}},
    {"text": "Hodges-Kluck, Miller and Bregman 2016, ApJ 822, 21", "doi": "10.3847/0004-637X/822/1/21", "where": "section 4: the best-fit speed of the hot halo, with the Sun's circle at 240 km/s"},
    "The hot gas round a galaxy is partly held up by its own heat, so it goes round more slowly than the disc beneath. When some of it cools and drops, it comes down among gas and stars that are overtaking it.",
    "Pezzulli and Fraternali 2016 define α = 1 − V_acc/V_disc for a flat rotation curve. It is measured for the Milky Way alone, with a wide error; the same value is taken for every disc at every date.",
    ex))

def drags(j, J, A, S, R):
    return (1 - j / J) * A * R / S

GYR_ = 1.0e9 * 3.15576e7
ex = [dict(j=0.76 * J, J=J, A=A / PER_PC2 / GYR_, S=S / PER_PC2, R=R * KPC) for J, A, S, R in [(5.0e25, 2.0, 10.0, 8.0), (2.0e25, 5.0, 30.0, 3.0)]]
ex = [dict(e, u=drags(e["j"], e["J"], e["A"], e["S"], e["R"])) for e in ex]
atoms.append(atom(
    "sse.galaxy.inward_flow",
    [("galaxy.turning_per_mass", "j"), ("galaxy.disc_turning_per_mass", "J"), ("galaxy.landing_rate", "A"), ("galaxy.gas_surface_density", "S"), ("galaxy.radius", "R")],
    [("galaxy.inward_speed", "u")],
    [],
    [PEZ16],
    "u = α R Σ̇ / Σ, α = 1 − j / J",
    "How fast slow new gas drags a disc's gas inwards",
    "u = (1 - j / J) * A * R / S",
    {"j": {"kind": "galaxy.turning_per_mass", "unit": "m2 s-1", "name": "how much each kilogram of the landing gas turns"},
     "J": {"kind": "galaxy.disc_turning_per_mass", "unit": "m2 s-1", "name": "how much each kilogram of the disc turns where it lands"},
     "A": {"kind": "galaxy.landing_rate", "unit": "kg m-2 s-1", "name": "gas landing on each square metre each second"},
     "S": {"kind": "galaxy.gas_surface_density", "unit": "kg m-2", "name": "gas already on each square metre"},
     "R": {"kind": "galaxy.radius", "unit": "m", "name": "distance from the galaxy's centre"}},
    {"u": {"kind": "galaxy.inward_speed", "unit": "m s-1", "name": "speed at which the disc's gas moves in"}},
    {"text": "Pezzulli and Fraternali 2016, MNRAS 455, 2308", "doi": "10.1093/mnras/stv2397", "where": "section 3.1, equations 11 and 20 to 22, for a flat rotation curve"},
    "New gas joins a disc turning too slowly for the place it lands. Once it mixes in, the whole lot turns a little too slowly to stay, so it slides towards the middle until it fits again. It takes the metals it has gathered with it.",
    "Angular momentum per mass R V is kept: gas of surface density Σ taking in Σ̇ that turns α less than it does must move in at u = α R Σ̇/Σ. It is about 1 km/s in a disc like the Milky Way's. The potential is taken as steady.",
    ex))

def own_speed(M, h, q=0.387):
    return math.sqrt(q * G_N * M / h)

ex = [dict(M=M * MSUN, h=h * KPC, q=0.387, G=G_N, v=own_speed(M * MSUN, h * KPC)) for M, h in [(4.0e10, 2.6), (5.0e9, 3.0)]]
ex = [{k: v for k, v in e.items() if k != "G"} for e in ex]
atoms.append(atom(
    "sse.galaxy.disc_own_speed",
    [("galaxy.disc_star_mass", "M"), ("galaxy.disc_scale_length", "h")],
    [("galaxy.disc_own_speed", "v")],
    [par("disc_peak", "q", 0.387, [0.38, 0.39], "the square of the top speed over G M / R_d, reached 2.2 scale lengths out (Freeman 1970)")],
    [FRE70],
    "v = √(0.387 G M / R_d), at 2.2 R_d",
    "How fast a disc's own pull would have it turn",
    "v = sqrt(q * G * M / h)",
    {"M": {"kind": "galaxy.disc_star_mass", "unit": "kg", "name": "mass of the disc's stars"},
     "h": {"kind": "galaxy.disc_scale_length", "unit": "m", "name": "distance over which the disc's stars thin out by a factor e"},
     "q": {"kind": "model.disc_peak", "unit": "1", "name": "square of the top speed over G M / R_d"},
     "G": {"kind": "constant.G", "unit": "m3 kg-1 s-2", "name": "gravitational constant"}},
    {"v": {"kind": "galaxy.disc_own_speed", "unit": "m s-1", "name": "top speed of a circular orbit held by the disc's stars alone"}},
    {"text": "Freeman 1970, ApJ 160, 811", "doi": "10.1086/150474", "where": "the circular speed of an exponential disc, at its peak"},
    "A disc of stars pulls on itself. Close in there is little inside to pull, far out it is all a long way off, so the pull holds the fastest orbits a couple of scale lengths from the middle.",
    "A thin exponential disc has V² = 4πGΣ₀R_d y²(I₀K₀ − I₁K₁) with y = R/2R_d, which peaks at R = 2.2 R_d with V² = 0.387 G M / R_d.",
    ex, constants={"G": "sheet/G"}))

def steady(v, M, h):
    return v / math.sqrt(G_N * M / h)

ex = [dict(v=v, M=M * MSUN, h=h * KPC, e=steady(v, M * MSUN, h * KPC)) for v, M, h in [(2.3e5, 4.0e10, 2.6), (1.0e5, 5.0e9, 3.0), (2.0e5, 8.0e10, 2.0)]]
atoms.append(atom(
    "sse.galaxy.disc_steadiness",
    [("galaxy.top_speed", "v"), ("galaxy.disc_mass", "M"), ("galaxy.disc_scale_length", "h")],
    [("galaxy.disc_steadiness", "e")],
    [],
    [ELN82],
    "ε = V_max / √(G M_d / R_d); under about 1.1 a bar grows",
    "Whether a disc is steady, or heavy enough to grow a bar",
    "e = v / sqrt(G * M / h)",
    {"v": {"kind": "galaxy.top_speed", "unit": "m s-1", "name": "top speed of a circular orbit in the galaxy, held by all that is in it"},
     "M": {"kind": "galaxy.disc_mass", "unit": "kg", "name": "mass of the disc"},
     "h": {"kind": "galaxy.disc_scale_length", "unit": "m", "name": "distance over which the disc thins out by a factor e"},
     "G": {"kind": "constant.G", "unit": "m3 kg-1 s-2", "name": "gravitational constant"}},
    {"e": {"kind": "galaxy.disc_steadiness", "unit": "1", "name": "how firmly the rest of the galaxy holds the disc: a disc all alone has 0.62"}},
    {"text": "Efstathiou, Lake and Negroponte 1982, MNRAS 199, 1069", "doi": "10.1093/mnras/199.4.1069", "where": "the bar criterion"},
    "A light disc inside a heavy halo is held firmly and stays a plain spiral. A disc that has to hold itself together is restless: its stars fall into step, line up, and make a bar across the middle.",
    "From particle runs of discs in fixed haloes: bars grew below about 1.1. It sorts most galaxies but not all, since it leaves out how warm the disc is and how the halo answers. Where it falls much lower still, the middle of the disc is taken to become bulge.",
    ex, constants={"G": "sheet/G"}))


# Winds, stars and black holes from measured laws (AM5): nothing here is fitted to a galaxy.
def by_date(z, a, b, c, z1=0.25, z2=1.25, z3=3.0):
    """A straight line in ln(1 + z) between the middles of the three spans of date."""
    x, x1, x2, x3 = [math.log(1 + q) for q in (z, z1, z2, z3)]
    cl = lambda q: min(1.0, max(0.0, q))
    return a + (b - a) * cl((x - x1) / (x2 - x1)) + (c - b) * cl((x - x2) / (x3 - x2))

BY_DATE = "u = clamp(ln((1 + z) / (5 / 4)) / ln((9 / 4) / (5 / 4)), 0, 1)\nw = clamp(ln((1 + z) / (9 / 4)) / ln(4 / (9 / 4)), 0, 1)\n"
SPEED = {"kind": "galaxy.halo_speed", "unit": "m s-1", "name": "speed of a circular orbit at the edge of the galaxy's halo"}
SHIFT = {"kind": "web.redshift", "unit": "1", "name": "redshift: how much the universe has stretched light since"}
HALO = {"kind": "galaxy.halo_mass", "unit": "kg", "name": "mass of the galaxy's halo, dark matter and all"}
STARS = {"kind": "galaxy.stellar_mass", "unit": "kg", "name": "mass of the galaxy's stars"}

def loading(V, z, c, k):
    return 10 ** by_date(z, *[c[i] - k[i] * math.log10(V / 1e3) for i in range(3)])

def wind(id_, out, what, C, K, refs, shown, name, where, curious, science, outname):
    names = ["late", "middle", "early"]
    spans = ["redshift 0 to 0.5", "redshift 0.5 to 2", "redshift 2 to 4"]
    L, k = ["c1", "c2", "c3"], ["k1", "k2", "k3"]
    ps = [par(what + "_" + names[i], L[i], C[i], [C[i] - 1.0, C[i] + 1.0], f"power of ten of the loading at 1 km/s, {spans[i]}") for i in range(3)]
    ps += [par(what + "_fall_" + names[i], k[i], K[i], [K[i] - 1.0, K[i] + 1.0], f"how steeply it falls with speed, {spans[i]}") for i in range(3)]
    ex = [dict(V=v, z=z, **dict(zip(L, C)), **dict(zip(k, K)), v0=1e3, e=loading(v, z, C, K)) for v, z in [(4.5e4, 0.0), (1.5e5, 0.7), (2.0e5, 5.0)]]
    ins = {"V": SPEED, "z": SHIFT}
    for i in range(3):
        ins[L[i]] = {"kind": "model." + what + "_" + names[i], "unit": "1", "name": f"power of ten of the loading at 1 km/s, {spans[i]}"}
        ins[k[i]] = {"kind": "model." + what + "_fall_" + names[i], "unit": "1", "name": f"how steeply it falls with speed, {spans[i]}"}
    ins["v0"] = {"kind": "model.one_km_per_s", "unit": "m s-1", "name": "one kilometre a second"}
    atoms.append(atom(id_, [("galaxy.halo_speed", "V"), ("web.redshift", "z")], [(out, "e")],
        ps + [par("one_km_per_s", "v0", 1e3, [1e3, 1e3], "one kilometre a second, the speed the lines are quoted at")],
        refs, shown, name,
        BY_DATE + "l = log10(V / v0)\ny1 = c1 - k1 * l\ny2 = c2 - k2 * l\ny3 = c3 - k3 * l\ne = 10 ^ (y1 + (y2 - y1) * u + (y3 - y2) * w)",
        ins, {"e": {"kind": out, "unit": "1", "name": outname}},
        {"text": "Pandya et al. 2021, MNRAS 508, 2979", "doi": "10.1093/mnras/stab2714", "where": where}, curious, science, ex))

wind("sse.galaxy.wind_lifted", "galaxy.wind_lifted", "lifted", [6.4, 5.5, 4.6], [3.3, 2.6, 2.0], [PAN21],
     "η = 10^6.4 V^−3.3 now, 10^5.5 V^−2.6 at z ≈ 1, 10^4.6 V^−2.0 at z ≈ 3",
     "How much gas a galaxy's winds lift out of its disc", "section 4.2: the lines for the wind leaving the galaxy, at three spans of date",
     "Exploding stars blow gas out of a galaxy. A small galaxy has little pull, so for every star it makes it may lose ten times as much gas. A big one hardly loses any.",
     "Read off simulated galaxies in the FIRE-2 runs, where the winds come from the stars themselves. The three spans of date are joined by straight lines in ln(1 + z), and held at the ends.",
     "gas lifted into the hot halo for each kilogram of stars made")
wind("sse.galaxy.wind_thrown_out", "galaxy.wind_thrown_out", "thrown", [8.26, 6.86, 5.45], [4.28, 3.24, 2.31], [PAN21],
     "η = 10^8.26 V^−4.28 now, 10^6.86 V^−3.24 at z ≈ 1, 10^5.45 V^−2.31 at z ≈ 3",
     "How much gas a galaxy's winds throw out of its halo", "the paper's own tables of each galaxy: loading at the halo's edge against its speed, the galaxies below 10^12.5 solar masses today; the lines are ours",
     "Some of the wind does not stop at the hot gas round the galaxy but leaves altogether, pushing some of that hot gas out with it. In a small halo more is thrown out than was lifted. In one like the Milky Way's, next to nothing is.",
     "Our straight lines through the paper's tables scatter by 0.37, 0.25 and 0.20 powers of ten, from late to early. The same fitting on the wind that leaves the galaxy gives back the paper's own published lines.",
     "gas pushed out past the halo's edge for each kilogram of stars made")

def wind_metals(M, a=-0.005, b=0.04, c=0.44):
    l = math.log10(M / (1e9 * MSUN))
    return min(1.0, 10 ** (a - (c if l > 0 else b) * l))

ex = [dict(M=M * MSUN, a=-0.005, b=0.04, c=0.44, M0=1e9 * MSUN, s=wind_metals(M * MSUN)) for M in [1e8, 1e10, 6e10]]
atoms.append(atom(
    "sse.galaxy.wind_metals", [("galaxy.stellar_mass", "M")], [("galaxy.wind_metals", "s")],
    [par("wind_metals_at", "a", -0.005, [-0.3, 0.0], "power of ten of the share at a billion solar masses of stars"),
     par("wind_metals_small", "b", 0.04, [0.0, 0.2], "how steeply the share falls with mass below that"),
     par("wind_metals_big", "c", 0.44, [0.2, 0.7], "how steeply it falls above"),
     par("wind_metals_mass", "M0", 1e9 * MSUN, [5e8 * MSUN, 2e9 * MSUN], "the mass where the line bends, kg (1e9 solar masses)")],
    [PAN21], "η_Z ≈ 1 up to 10⁹ M☉ of stars, then falls as M^−0.44",
    "What share of fresh metals leaves on the wind",
    "l = log10(M / M0)\ns = min(1, 10 ^ (a - (if l > 0 then c else b) * l))",
    {"M": STARS, "a": {"kind": "model.wind_metals_at", "unit": "1", "name": "power of ten of the share where the line bends"},
     "b": {"kind": "model.wind_metals_small", "unit": "1", "name": "how steeply it falls with mass in small galaxies"},
     "c": {"kind": "model.wind_metals_big", "unit": "1", "name": "how steeply it falls with mass in big ones"},
     "M0": {"kind": "model.wind_metals_mass", "unit": "kg", "name": "mass of stars where the line bends"}},
    {"s": {"kind": "galaxy.wind_metals", "unit": "1", "name": "metals leaving on the wind, over the metals the new stars made", "valid": [0.0, 1.0]}},
    {"text": "Pandya et al. 2021, MNRAS 508, 2979", "doi": "10.1093/mnras/stab2714", "where": "section 4.5"},
    "Winds are blown by the very explosions that make new metals, so the metals go with them. A small galaxy keeps almost none of what its stars forge until some of it falls back.",
    "From the FIRE-2 simulations, all dates together. The metals go into the hot gas round the galaxy, and come back as that gas cools.",
    ex))

def held_out(M, M0=2e11 * MSUN, a=0.22, b=0.1, lo=0.22):
    x = math.log10(M / M0)
    return 10 ** max(-lo, min(a * x, b * x))

ex = [dict(M=M * MSUN, M0=2e11 * MSUN, a=0.22, b=0.1, l=0.22, f=held_out(M * MSUN)) for M in [3e9, 5e10, 3e12]]
atoms.append(atom(
    "sse.galaxy.gas_falling_in", [("galaxy.halo_mass", "M")], [("galaxy.gas_falling_in", "f")],
    [par("held_out_mass", "M0", 2e11 * MSUN, [1e11 * MSUN, 4e11 * MSUN], "halo that takes in just its even share, kg (2e11 solar masses)"),
     par("held_out_small", "a", 0.22, [0.0, 0.4], "how steeply the share falls below that"),
     par("held_out_big", "b", 0.1, [0.0, 0.2], "how steeply it rises above, as gas kept out before comes in"),
     par("held_out_most", "l", 0.22, [0.0, 0.5], "the most that is held out, as a power of ten (the runs resolve nothing smaller)")],
    [MIT20], "0.6 of the even share at 10¹⁰ M☉, all of it at 2 × 10¹¹, 1.5 times at 10¹³",
    "How much gas falls into a halo for the first time",
    "x = log10(M / M0)\nf = 10 ^ max(0 - l, min(a * x, b * x))",
    {"M": HALO, "M0": {"kind": "model.held_out_mass", "unit": "kg", "name": "halo that takes in just its even share"},
     "a": {"kind": "model.held_out_small", "unit": "1", "name": "how steeply the share falls in smaller halos"},
     "b": {"kind": "model.held_out_big", "unit": "1", "name": "how steeply it rises in bigger ones"},
     "l": {"kind": "model.held_out_most", "unit": "1", "name": "the most that is held out, as a power of ten"}},
    {"f": {"kind": "galaxy.gas_falling_in", "unit": "1", "name": "gas falling in, over gas's even share of all that falls in"}},
    {"text": "Mitchell, Schaye and Bower 2020, MNRAS 497, 4495", "doi": "10.1093/mnras/staa2252", "where": "the figure on preventative feedback, upper panel, read off and joined by straight lines (0.03 powers of ten off on average)"},
    "Dark matter falls into a small halo freely, but gas is pushed back by the winds blowing out and by the warmth of the light between the galaxies. It waits outside until the halo is big enough to pull it in.",
    "From the EAGLE simulations; seven spans of date from today to redshift 7 differ by about 0.05, so one line serves. Above the even share the extra is gas kept out earlier: a galaxy's books only let in what is still waiting.",
    ex))

def lightest(z, zr, a=9.75, b=0.371, c=1.228, M1=4.0e7 * MSUN):
    q = math.log10(1 + z)
    return M1 * ((1 + z) / 11) ** -1.5 if z >= zr else 10 ** (a - b * q - c * q * q) * MSUN

ex = [dict(z=z, r=7.7, a=9.75, b=0.371, c=1.228, M1=4.0e7 * MSUN, M=lightest(z, 7.7)) for z in [0.0, 2.0, 10.0]]
atoms.append(atom(
    "sse.galaxy.lightest_halo", [("web.redshift", "z"), ("web.reionisation_redshift", "r")], [("galaxy.lightest_halo", "M")],
    [par("lightest_now", "a", 9.75, [9.3, 10.0], "power of ten of the lightest halo today, solar masses"),
     par("lightest_bend", "b", 0.371, [0.0, 1.0], "how it falls with log(1 + z)"),
     par("lightest_curve", "c", 1.228, [0.5, 2.0], "how it falls with the square of log(1 + z)"),
     par("lightest_before", "M1", 4.0e7 * MSUN, [2.0e7 * MSUN, 8.0e7 * MSUN], "the lightest at redshift 10 before the light came, kg (4e7 solar masses, where hydrogen can cool)")],
    [BLF20], "5.6 × 10⁹ M☉ today, 2 × 10⁹ at z = 2; before reionisation 4 × 10⁷ ((1+z)/11)^−1.5",
    "The lightest halo whose gas can make stars",
    "q = log10(1 + z)\nM = if z >= r then M1 * ((1 + z) / 11) ^ (0 - 3 / 2) else Ms * 10 ^ (a - b * q - c * q ^ 2)",
    {"z": SHIFT, "r": {"kind": "web.reionisation_redshift", "unit": "1", "name": "redshift when starlight had stripped the electrons from the gas between galaxies"},
     "a": {"kind": "model.lightest_now", "unit": "1", "name": "power of ten of the lightest halo today, in solar masses"},
     "b": {"kind": "model.lightest_bend", "unit": "1", "name": "how it falls with log(1 + z)"},
     "c": {"kind": "model.lightest_curve", "unit": "1", "name": "how it falls with the square of log(1 + z)"},
     "M1": {"kind": "model.lightest_before", "unit": "kg", "name": "the lightest at redshift 10, before that light"},
     "Ms": {"kind": "constant.M_sun", "unit": "kg", "name": "mass of the Sun"}},
    {"M": {"kind": "galaxy.lightest_halo", "unit": "kg", "name": "mass of the lightest halo whose gas falls in on itself"}},
    {"text": "Benitez-Llambay and Frenk 2020, MNRAS 498, 4887", "doi": "10.1093/mnras/staa2698", "where": "equation 1 and figure 6, lower panel, the model line read off and fitted to 0.06 powers of ten"},
    "Ultraviolet light from all the galaxies together keeps the thin gas between them warm. A small halo can't squeeze gas that warm hard enough to make it collapse, so the smallest halos stay dark, or stop making stars once the light arrives.",
    "Gas at the temperature where ultraviolet heating balances cooling, held in a halo: above this mass there is no steady answer and the gas falls in. For h = 0.678. The ultraviolet is Haardt and Madau's.",
    ex, constants={"Ms": "sheet/M_sun"}))

MU, K_B, M_P, C_L = 0.59, 1.380649e-23, 1.67262192369e-27, 299792458.0

def cooling(m_, R, V, L, s=0.207):
    kT = MU * M_P * V * V / 2
    t = R / V
    r = math.sqrt(t * m_ * L * s / (6 * math.pi * MU * M_P * kT * R))
    return m_ / t * min(1.0, r / R)

ex = [dict(m=m_ * MSUN, R=R * KPC, V=V, L=L, n=0.59, s=0.207, c=cooling(m_ * MSUN, R * KPC, V, L)) for m_, R, V, L in [(7e10, 220.0, 1.47e5, 1e-36), (2e8, 60.0, 4.5e4, 4e-35), (1e12, 500.0, 3.5e5, 1e-36)]]
atoms.append(atom(
    "sse.galaxy.halo_gas_cools", [("galaxy.hot_gas_mass", "m"), ("galaxy.halo_radius", "R"), ("galaxy.halo_speed", "V"), ("gas.cooling_function", "L")], [("galaxy.gas_cooling_rate", "c")],
    [par("hot_gas_weight", "n", 0.59, [0.58, 0.62], "mean mass of a particle of hot gas over the proton's"),
     par("hot_gas_pairs", "s", 0.207, [0.19, 0.22], "electrons times hydrogen nuclei, over all particles squared: X(1+X)/2 times the particle weight squared, X = 0.7")],
    [CRO06, SCH09], "ṁ = m V/R × min(1, r_cool/R), where t_cool(r_cool) = R/V",
    "How fast the hot gas round a galaxy cools and falls in",
    "t = R / V\nq = n * p * V ^ 2 / 2\nr = sqrt(t * m * L * s / (6 * pi * n * p * q * R))\nc = m / t * min(1, r / R)",
    {"m": {"kind": "galaxy.hot_gas_mass", "unit": "kg", "name": "mass of the hot gas in the halo"},
     "R": {"kind": "galaxy.halo_radius", "unit": "m", "name": "distance from the galaxy to its halo's edge"},
     "V": SPEED,
     "L": {"kind": "gas.cooling_function", "unit": "W m3", "name": "light given off by each electron and hydrogen nucleus in a cubic metre, at the gas's heat and metals"},
     "n": {"kind": "model.hot_gas_weight", "unit": "1", "name": "mean mass of a particle of hot gas over the proton's"},
     "s": {"kind": "model.hot_gas_pairs", "unit": "1", "name": "electron and hydrogen pairs, over all pairs of particles"},
     "p": {"kind": "constant.m_p", "unit": "kg", "name": "mass of a proton"}},
    {"c": {"kind": "galaxy.gas_cooling_rate", "unit": "kg s-1", "name": "hot gas that cools and falls to the galaxy each second"}},
    {"text": "Croton et al. 2006, MNRAS 365, 11", "doi": "10.1111/j.1365-2966.2005.09675.x", "where": "section 3.2, with the cooling curve counted per electron and hydrogen nucleus as Schure et al. 2009 tabulate it"},
    "The gas round a big galaxy is millions of degrees hot, and shines its heat away. Where it is thick it cools within the time it takes to cross the halo, and rains down on the galaxy; further out it stays hot for longer than the universe is old.",
    "Hot gas as an isothermal sphere, at the halo's own temperature μ m_p V²/2k. Models often use the cooling curve as if it were per pair of particles, which cools the gas 4.8 times too fast.",
    ex, constants={"p": "sheet/m_p"}))

ex = [dict(V=V, n=0.59, T=0.59 * M_P * V * V / (2 * K_B)) for V in [4.5e4, 1.47e5, 1.0e6]]
atoms.append(atom(
    "sse.galaxy.hot_gas_heat", [("galaxy.halo_speed", "V")], [("gas.temperature", "T")],
    [par("hot_gas_weight", "n", 0.59, [0.58, 0.62], "mean mass of a particle of hot gas over the proton's")],
    [CRO06], "T = μ m_p V² / 2k: 35.9 K × (V / km s⁻¹)²",
    "How hot the gas round a galaxy is", "T = n * p * V ^ 2 / (2 * k)",
    {"V": SPEED, "n": {"kind": "model.hot_gas_weight", "unit": "1", "name": "mean mass of a particle of hot gas over the proton's"},
     "p": {"kind": "constant.m_p", "unit": "kg", "name": "mass of a proton"},
     "k": {"kind": "constant.k_B", "unit": "J K-1", "name": "Boltzmann constant"}},
    {"T": {"kind": "gas.temperature", "unit": "K", "name": "temperature of the hot gas in the halo"}},
    {"text": "Croton et al. 2006, MNRAS 365, 11", "doi": "10.1111/j.1365-2966.2005.09675.x", "where": "section 3.2, T = 35.9 (V / km/s)² K"},
    "Gas falling into a galaxy's halo crashes into the gas already there, and the crash heats it. The harder the halo pulls, the hotter it gets: round the Milky Way, about a million degrees.",
    "The halo's own temperature, where the gas's pressure holds it up against the pull of an isothermal halo.",
    ex, constants={"p": "sheet/m_p", "k": "sheet/k_B"}))

def hole_heat(m_, B, V, k, e=0.1):
    return 2 * e * C_L ** 2 / V ** 2 * k * (m_ / (1e11 * MSUN)) * (B / (1e8 * MSUN))

KR = 1.15e-3 * MSUN / YR
ex = [dict(m=m_ * MSUN, B=B * MSUN, V=V, k=KR, e=0.1, m0=1e11 * MSUN, B0=1e8 * MSUN, h=hole_heat(m_ * MSUN, B * MSUN, V, KR)) for m_, B, V in [(7e10, 4.3e6, 1.47e5), (1e12, 3e8, 3.5e5)]]
atoms.append(atom(
    "sse.galaxy.hole_keeps_hot", [("galaxy.hot_gas_mass", "m"), ("galaxy.black_hole_mass", "B"), ("galaxy.halo_speed", "V")], [("galaxy.gas_kept_hot_rate", "h")],
    [par("hole_quiet_meal", "k", KR, [3e-4 * MSUN / YR, 5e-3 * MSUN / YR], "what a hole of 1e8 solar masses in 1e11 of hot gas takes in quietly, kg/s (1.15e-3 solar masses a year)"),
     par("hole_light_share", "e", 0.1, [0.05, 0.4], "share of that meal's rest energy given to the hot gas"),
     par("hole_meal_gas", "m0", 1e11 * MSUN, [1e11 * MSUN, 1e11 * MSUN], "hot gas the meal is quoted for, kg"),
     par("hole_meal_hole", "B0", 1e8 * MSUN, [1e8 * MSUN, 1e8 * MSUN], "hole it is quoted for, kg")],
    [CRO06, HEN20], "ṁ_heat = 2 × 0.1 (c/V)² κ (m_hot / 10¹¹ M☉)(M_BH / 10⁸ M☉)",
    "How much hot gas a galaxy's black hole stops from cooling",
    "h = 2 * e * C ^ 2 / V ^ 2 * k * (m / m0) * (B / B0)",
    {"m": {"kind": "galaxy.hot_gas_mass", "unit": "kg", "name": "mass of the hot gas in the halo"},
     "B": {"kind": "galaxy.black_hole_mass", "unit": "kg", "name": "mass of the black hole in the galaxy's middle"}, "V": SPEED,
     "k": {"kind": "model.hole_quiet_meal", "unit": "kg s-1", "name": "what a hole of 10⁸ solar masses in 10¹¹ of hot gas takes in"},
     "e": {"kind": "model.hole_light_share", "unit": "1", "name": "share of that meal's rest energy that heats the gas"},
     "m0": {"kind": "model.hole_meal_gas", "unit": "kg", "name": "hot gas that meal is quoted for"},
     "B0": {"kind": "model.hole_meal_hole", "unit": "kg", "name": "hole it is quoted for"},
     "C": {"kind": "constant.c", "unit": "m s-1", "name": "speed of light"}},
    {"h": {"kind": "galaxy.gas_kept_hot_rate", "unit": "kg s-1", "name": "hot gas kept from cooling each second"}},
    {"text": "Henriques et al. 2020, MNRAS 491, 5795", "doi": "10.1093/mnras/stz3233", "where": "table 1, κ = 2.5e-3 solar masses a year, times √0.207 for the cooling counted right"},
    "A big black hole sips the hot gas round its galaxy, and jets from those sips warm the rest. The bigger the hole and the more hot gas, the less can cool, until no fresh gas falls in and the galaxy stops making stars.",
    "The published figure was set against cooling 4.8 times too fast; how much gas cools goes as the root of that, so the figure is scaled by √0.207 to keep the published balance. The heating never does more than stop all cooling.",
    ex, constants={"C": "sheet/c"}))

def comes_back(M, z, t, a=0.472, b=1.177, c=0.329, d=0.399):
    x, y = math.log10(M / (1e12 * MSUN)), math.log10(1 + min(z, 6.0))
    return t / 10 ** (a * x + b * y - c * x * y - d)

GYR = 1e9 * YR
ex = [dict(M=M * MSUN, z=z, t=t * GYR, a=0.472, b=1.177, c=0.329, d=0.399, M0=1e12 * MSUN, r=comes_back(M * MSUN, z, t * GYR)) for M, z, t in [(1e12, 0.0, 13.8), (1e11, 2.0, 3.3)]]
atoms.append(atom(
    "sse.galaxy.wind_comes_back", [("galaxy.halo_mass", "M"), ("web.redshift", "z"), ("web.age", "t")], [("galaxy.wind_return_time", "r")],
    [par("back_mass", "a", 0.472, [0.2, 0.8], "how the pace rises with halo mass"),
     par("back_date", "b", 1.177, [0.5, 2.0], "how it rises with 1 + z"),
     par("back_both", "c", 0.329, [0.0, 0.7], "how the two work together"),
     par("back_pace", "d", 0.399, [0.0, 0.8], "power of ten of the pace, times the universe's age, at 1e12 solar masses today"),
     par("back_halo", "M0", 1e12 * MSUN, [1e12 * MSUN, 1e12 * MSUN], "halo it is quoted for, kg (1e12 solar masses)")],
    [MIT20], "t_back = t / 10^(0.472x + 1.177y − 0.329xy − 0.399), x = log M₁₂, y = log(1+z)",
    "How long gas thrown out of a halo takes to come back",
    "x = log10(M / M0)\ny = log10(1 + min(z, 6))\nr = t / 10 ^ (a * x + b * y - c * x * y - d)",
    {"M": HALO, "z": SHIFT, "t": {"kind": "web.age", "unit": "s", "name": "age of the universe then"},
     "a": {"kind": "model.back_mass", "unit": "1", "name": "how the pace rises with halo mass"},
     "b": {"kind": "model.back_date", "unit": "1", "name": "how it rises with 1 + z"},
     "c": {"kind": "model.back_both", "unit": "1", "name": "how the two work together"},
     "d": {"kind": "model.back_pace", "unit": "1", "name": "power of ten of the pace for the quoted halo today"},
     "M0": {"kind": "model.back_halo", "unit": "kg", "name": "halo it is quoted for"}},
    {"r": {"kind": "galaxy.wind_return_time", "unit": "s", "name": "time over which the gas outside falls back in"}},
    {"text": "Mitchell, Schaye and Bower 2020, MNRAS 497, 4495", "doi": "10.1093/mnras/staa2252", "where": "the figure of return efficiencies, upper panel, read off and fitted to 0.07 powers of ten"},
    "Gas blown out of a halo is not all lost. Pulled by the halo, much of it slows, turns and falls back, but that takes longer than the universe has been around for all but the biggest halos.",
    "From the EAGLE simulations. Held beyond redshift 6. Older models had the gas back within a billion years, which is why their galaxies made their stars too late.",
    ex))

MAZ24 = "Mazzi, A. et al. 2024, MNRAS 527, 583: dissecting the Gaia HR diagram II, the vertical structure of the star formation history across the solar cylinder; h = 37.1 pc (1 + t / 0.27 Gyr)^0.714, ± 4.8, 0.1 and 0.061, for stars 4 million to 12.6 billion years old. doi:10.1093/mnras/stad2952"
PARSEC = 3.0856775814913673e16
def star_layer(t):
    return 37.1 * PARSEC * (1 + min(t, 12.6 * GYR) / (0.27 * GYR)) ** 0.714

ex = [dict(t=t * GYR, h0=37.1 * PARSEC, tau=0.27 * GYR, n=0.714, tm=12.6 * GYR, h=star_layer(t * GYR)) for t in (0.0, 1.0, 10.0)]
atoms.append(atom(
    "sse.galaxy.star_layer", [("star.age", "t")], [("galaxy.star_layer_height", "h")],
    [par("layer_born", "h0", 37.1 * PARSEC, [32.3 * PARSEC, 41.9 * PARSEC], "height of the layer stars are born in, m (37.1 pc)"),
     par("layer_time", "tau", 0.27 * GYR, [0.17 * GYR, 0.37 * GYR], "time over which it starts to thicken, s (0.27 billion years)"),
     par("layer_power", "n", 0.714, [0.653, 0.775], "how steeply it thickens after that"),
     par("layer_oldest", "tm", 12.6 * GYR, [12.6 * GYR, 12.6 * GYR], "oldest stars measured, s (12.6 billion years)")],
    [MAZ24], "h = h₀ (1 + t/τ)^n",
    "How thick a layer stars of one age lie in",
    "h = h0 * (1 + min(t, tm) / tau) ^ n",
    {"t": {"kind": "star.age", "unit": "s", "name": "age of the stars"},
     "h0": {"kind": "model.layer_born", "unit": "m", "name": "height of the layer stars are born in"},
     "tau": {"kind": "model.layer_time", "unit": "s", "name": "time over which it starts to thicken"},
     "n": {"kind": "model.layer_power", "unit": "1", "name": "how steeply it thickens after that"},
     "tm": {"kind": "model.layer_oldest", "unit": "s", "name": "oldest stars measured"}},
    {"h": {"kind": "galaxy.star_layer_height", "unit": "m", "name": "scale height of their layer"}},
    {"text": "Mazzi et al. 2024, MNRAS 527, 583", "doi": "10.1093/mnras/stad2952", "where": "section 5.2, equations 12 and 13 (exponential layers)"},
    "Stars are born close to the middle of a disc, where the cold gas is. Passing clouds and spiral arms nudge them, so the longer they live the farther from the middle they wander. The brightest stars die young, so they never get far: that is why the Milky Way's band is so bright.",
    "Measured round the Sun with Gaia. Other discs are taken to be as thick for their width. Held at its oldest measured age beyond that.",
    ex))

CARR = [(0.375, 0.72, -11.6), (0.975, 0.58, -9.9), (1.775, 0.65, -10.6), (2.875, 0.53, -9.3)]
def hole_eats(M, z):
    l = math.log10(M / MSUN)
    y = [a * l + b for _, a, b in CARR]
    x = [math.log(1 + q) for q, _, _ in CARR]
    u = math.log(1 + z)
    cl = lambda q: min(1.0, max(0.0, q))
    return 10 ** (y[0] + sum((y[i + 1] - y[i]) * cl((u - x[i]) / (x[i + 1] - x[i])) for i in range(3)))

ls = ["a1", "a2", "a3", "a4"]; lb = ["b1", "b2", "b3", "b4"]; ld = ["d1", "d2", "d3", "d4"]; zs = ["0.375", "0.975", "1.775", "2.875"]
ex = [dict(M=M * MSUN, z=z, **{ls[i]: CARR[i][1] for i in range(4)}, **{lb[i]: CARR[i][2] for i in range(4)}, **{ld[i]: CARR[i][0] for i in range(4)}, s=hole_eats(M * MSUN, z)) for M, z in [(5e10, 0.0), (1e10, 1.5), (3e9, 4.0)]]
atoms.append(atom(
    "sse.galaxy.hole_grows", [("galaxy.stellar_mass", "M"), ("web.redshift", "z")], [("galaxy.hole_growth_share", "s")],
    [par("hole_share_slope_" + str(i + 1), ls[i], CARR[i][1], [CARR[i][1] - 0.3, CARR[i][1] + 0.3], "how the share rises with the mass of stars, at redshift " + zs[i]) for i in range(4)]
    + [par("hole_share_at_" + str(i + 1), lb[i], CARR[i][2], [CARR[i][2] - 1.5, CARR[i][2] + 1.5], "power of ten of the share at one solar mass of stars, at redshift " + zs[i]) for i in range(4)]
    + [par("hole_share_date_" + str(i + 1), ld[i], CARR[i][0], [CARR[i][0] - 0.2, CARR[i][0] + 0.2], f"middle of the {['first', 'second', 'third', 'fourth'][i]} span of dates measured, as a redshift") for i in range(4)],
    [CAR20], "Ṁ_BH / SFR = 10^(0.72 log M★ − 11.6) at z ≈ 0.4 to 10^(0.53 log M★ − 9.3) at z ≈ 2.9",
    "How much a galaxy's black hole takes in for each star made",
    "l = log10(M / Ms)\ny1 = a1 * l + b1\ny2 = a2 * l + b2\ny3 = a3 * l + b3\ny4 = a4 * l + b4\nu = ln(1 + z)\np1 = clamp((u - ln(1 + d1)) / ln((1 + d2) / (1 + d1)), 0, 1)\np2 = clamp((u - ln(1 + d2)) / ln((1 + d3) / (1 + d2)), 0, 1)\np3 = clamp((u - ln(1 + d3)) / ln((1 + d4) / (1 + d3)), 0, 1)\ns = 10 ^ (y1 + (y2 - y1) * p1 + (y3 - y2) * p2 + (y4 - y3) * p3)",
    dict({"M": STARS, "z": SHIFT, "Ms": {"kind": "constant.M_sun", "unit": "kg", "name": "mass of the Sun"}},
         **{ls[i]: {"kind": "model.hole_share_slope_" + str(i + 1), "unit": "1", "name": "how the share rises with the mass of stars, at redshift " + zs[i]} for i in range(4)},
         **{lb[i]: {"kind": "model.hole_share_at_" + str(i + 1), "unit": "1", "name": "power of ten of the share at one solar mass of stars, at redshift " + zs[i]} for i in range(4)},
         **{ld[i]: {"kind": "model.hole_share_date_" + str(i + 1), "unit": "1", "name": f"middle of the {['first', 'second', 'third', 'fourth'][i]} span of dates measured, as a redshift"} for i in range(4)}),
    {"s": {"kind": "galaxy.hole_growth_share", "unit": "1", "name": "mass the hole gains for each kilogram of stars made"}},
    {"text": "Carraro et al. 2020, A&A 642, A65", "doi": "10.1051/0004-6361/201936649", "where": "table 3, star-forming galaxies"},
    "Galaxies and the black holes in their middles grow together. For every few thousand suns of new stars the hole gains one, and in bigger galaxies it gains more: that is how a hole ends up big enough to shut its galaxy down.",
    "The X-ray light of thousands of galaxies, added up by mass and date, so it is an average. Single galaxies scatter about it by about half a power of ten, which each galaxy draws once.",
    ex, constants={"Ms": "sheet/M_sun"}))

G6, KB6 = 6.67430e-11, K_B
def clouds(S, O, h, z, q=7.3, v=8e3, P0=4.3e10 * K_B, n=0.92, t0=2.2 * GYR, e=0.6):
    P = math.pi * G6 * S * S / 2 + 0.84 * math.sqrt(G6 * O * q / h) * S * v
    r = (P / P0) ** n
    f = r / (1 + r)
    return f, f * S * (1 + z) ** e / t0

ex = []
for S_, O_, h_, z_ in [(10.0, 35.0, 2.6, 0.0), (3.0, 0.0, 0.7, 0.0), (200.0, 400.0, 2.0, 2.0)]:
    f_, s_ = clouds(S_ * PER_PC2, O_ * PER_PC2, h_ * KPC, z_)
    ex.append(dict(S=S_ * PER_PC2, O=O_ * PER_PC2, h=h_ * KPC, z=z_, q=7.3, v=8e3, P0=4.3e10 * K_B, n=0.92, t=2.2 * GYR, e=0.6, f=f_, s=s_))
atoms.append(atom(
    "sse.galaxy.stars_from_clouds",
    [("galaxy.gas_surface_density", "S"), ("galaxy.disc_surface_density", "O"), ("galaxy.disc_scale_length", "h"), ("web.redshift", "z")],
    [("galaxy.star_making", "s"), ("galaxy.molecular_share", "f")],
    [par("disc_flatness", "q", 7.3, [5.0, 10.0], "how many times longer a disc of stars is than it is tall, scale length over scale height (Kregel et al. 2002, as Leroy et al. 2008 use it)"),
     par("cold_gas_stir", "v", 8e3, [5e3, 1.2e4], "speed the gas is stirred at, m/s (Blitz and Rosolowsky 2006: 8 km/s)"),
     par("cloud_pressure", "P0", 4.3e10 * K_B, [3.0e10 * K_B, 6.0e10 * K_B], "pressure at which half the gas is in cold clouds, Pa (43,000 K per cubic centimetre)"),
     par("cloud_power", "n", 0.92, [0.8, 1.0], "how the clouds' share goes with pressure"),
     par("cloud_time", "t", 2.2 * GYR, [1.0 * GYR, 3.0 * GYR], "time cold clouds take to turn into stars today, s (2.2 billion years)"),
     par("cloud_haste", "e", 0.6, [0.3, 1.0], "how much faster that went earlier, as a power of 1 + z")],
    [BR06, TAC18, LER08], "R_mol = (P / 4.3 × 10⁴ K cm⁻³)^0.92; Σ_SFR = Σ_mol / 2.2 Gyr × (1+z)^0.6",
    "How much of a disc's gas is in cold clouds, and the stars they make",
    "P = pi * G * S ^ 2 / 2 + 21 / 25 * sqrt(G * O * q / h) * S * v\nr = (P / P0) ^ n\nf = r / (1 + r)\ns = f * S * (1 + z) ^ e / t",
    {"S": {"kind": "galaxy.gas_surface_density", "unit": "kg m-2", "name": "gas on each square metre of the disc"},
     "O": {"kind": "galaxy.disc_surface_density", "unit": "kg m-2", "name": "stars on each square metre of the disc"},
     "h": {"kind": "galaxy.disc_scale_length", "unit": "m", "name": "distance over which the disc's stars thin out by a factor e"}, "z": SHIFT,
     "q": {"kind": "model.disc_flatness", "unit": "1", "name": "how many times longer the disc is than tall"},
     "v": {"kind": "model.cold_gas_stir", "unit": "m s-1", "name": "speed the gas is stirred at"},
     "P0": {"kind": "model.cloud_pressure", "unit": "Pa", "name": "pressure at which half the gas is in cold clouds"},
     "n": {"kind": "model.cloud_power", "unit": "1", "name": "how the clouds' share goes with pressure"},
     "t": {"kind": "model.cloud_time", "unit": "s", "name": "time cold clouds take to turn into stars today"},
     "e": {"kind": "model.cloud_haste", "unit": "1", "name": "how much faster that went earlier, as a power of 1 + z"},
     "G": {"kind": "constant.G", "unit": "m3 kg-1 s-2", "name": "gravitational constant"}},
    {"f": {"kind": "galaxy.molecular_share", "unit": "1", "name": "share of the gas in cold clouds of hydrogen molecules", "valid": [0.0, 1.0]},
     "s": {"kind": "galaxy.star_making", "unit": "kg m-2 s-1", "name": "gas made into stars on each square metre each second"}},
    {"text": "Blitz and Rosolowsky 2006, ApJ 650, 933", "doi": "10.1086/505417", "where": "equations for the outside pressure and the molecular ratio, all galaxies that are not interacting"},
    "Stars are born in cold, dark clouds of hydrogen molecules. Gas only settles into such clouds where it is squeezed hard, by its own weight and by the pull of the stars around it. So the crowded middle of a disc makes stars, and its thin outskirts keep their gas.",
    "The gas's own weight, π G Σ²/2, is added to the paper's pressure from the stars, which it leaves out. The time is Leroy et al. 2008's 2 billion years with helium counted; Tacconi et al. 2018 find it shorter earlier as (1 + z)^−0.62, measured back to redshift 4.",
    ex, constants={"G": "sheet/G"}))

def merger(m_, f, d, p):
    x = (1 - f) * d * 2 * m_ / (1 + m_) / (1 - 0.6 * p)
    return 1 - (1 + x) * math.exp(-x), (1 - f) * d * m_ / (1 + m_ ** -0.45)

ex = []
for m_, f, d, p_ in [(0.3, 0.2, 0.8, 0.5), (1.0, 0.1, 0.7, -0.5)]:
    b_, t_ = merger(m_, f, d, p_)
    ex.append(dict(m=m_, f=f, d=d, p=p_, a=0.6, k=0.45, b=b_, s=t_))
atoms.append(atom(
    "sse.galaxy.merger_burst",
    [("galaxy.merger_mass_ratio", "m"), ("galaxy.disc_gas_share", "f"), ("galaxy.disc_share", "d"), ("galaxy.merger_lean", "p")],
    [("galaxy.merger_burst_share", "b"), ("galaxy.merger_stirred_share", "s")],
    [par("merger_side", "a", 0.6, [0.3, 0.8], "how much a companion going round with the disc does more, and against it less"),
     par("merger_stirred_power", "k", 0.45, [0.3, 0.6], "how the stars stirred up go with the mass ratio")],
    [HOP09], "f_burst = 1 − (1 + x) e^−x, x = (1 − f_gas) f_disc F(θ) 2μ/(1+μ)",
    "What a merger does to a disc's gas and stars",
    "x = (1 - f) * d * 2 * m / (1 + m) / (1 - a * p)\nb = 1 - (1 + x) * exp(0 - x)\ns = (1 - f) * d * m / (1 + m ^ (0 - k))",
    {"m": {"kind": "galaxy.merger_mass_ratio", "unit": "1", "name": "the smaller galaxy's stars and gas over the bigger's"},
     "f": {"kind": "galaxy.disc_gas_share", "unit": "1", "name": "share of the disc that is still gas"},
     "d": {"kind": "galaxy.disc_share", "unit": "1", "name": "share of the galaxy's stars and gas that is in its disc"},
     "p": {"kind": "galaxy.merger_lean", "unit": "1", "name": "how the companion goes round: 1 with the disc, −1 against it"},
     "a": {"kind": "model.merger_side", "unit": "1", "name": "how much that way round matters"},
     "k": {"kind": "model.merger_stirred_power", "unit": "1", "name": "how the stars stirred up go with the mass ratio"}},
    {"b": {"kind": "galaxy.merger_burst_share", "unit": "1", "name": "share of the disc's gas that falls to the middle and bursts into stars", "valid": [0.0, 1.0]},
     "s": {"kind": "galaxy.merger_stirred_share", "unit": "1", "name": "disc stars thrown into the bulge, over all the galaxy's stars and gas"}},
    {"text": "Hopkins et al. 2009, ApJ 691, 1168", "doi": "10.1088/0004-637X/691/2/1168", "where": "section 7 and equation 7"},
    "When two galaxies merge, the stars pull the gas out of its circles and it pours to the middle, where it bursts into new stars. A disc that is nearly all gas has few stars to do the pulling, so it can come through a crash and still be a disc.",
    "From hundreds of simulated mergers. The gas inside a radius that grows with x loses its turning; for an exponential disc that is 1 − (1 + x) e^−x of it.",
    ex))

ex = [dict(m=m_, g=g_ * MSUN, V=V_, k=0.066, W=7e5, d=0.066 * m_ * g_ * MSUN / (1 + (7e5 / V_) ** 2)) for m_, g_, V_ in [(0.3, 1e10, 1.5e5), (1.0, 1e11, 4e5), (0.1, 1e9, 6e4)]]
atoms.append(atom(
    "sse.galaxy.hole_gorges",
    [("galaxy.merger_mass_ratio", "m"), ("galaxy.cold_gas_mass", "g"), ("galaxy.halo_speed", "V")],
    [("galaxy.hole_merger_meal", "d")],
    [par("hole_gorge_share", "k", 0.066, [0.015, 0.1], "most of the gas the hole can take in a merger of equals"),
     par("hole_gorge_speed", "W", 7e5, [2.8e5, 9e5], "halo speed at which it takes half as much as that, m/s")],
    [HEN20, KH00], "ΔM_BH = 0.066 (M_sat / M_cen) M_cold / (1 + (700 km/s / V)²)",
    "What a merger pours into a galaxy's black hole",
    "d = k * m * g / (1 + (W / V) ^ 2)",
    {"m": {"kind": "galaxy.merger_mass_ratio", "unit": "1", "name": "the smaller galaxy's stars and gas over the bigger's"},
     "g": {"kind": "galaxy.cold_gas_mass", "unit": "kg", "name": "cold gas of the two galaxies together"},
     "V": {"kind": "galaxy.halo_speed", "unit": "m s-1", "name": "speed of a circular orbit at the edge of the galaxy's halo"},
     "k": {"kind": "model.hole_gorge_share", "unit": "1", "name": "most of the gas the hole can take"},
     "W": {"kind": "model.hole_gorge_speed", "unit": "m s-1", "name": "halo speed at which it takes half as much"}},
    {"d": {"kind": "galaxy.hole_merger_meal", "unit": "kg", "name": "mass the hole gains in the merger"}},
    {"text": "Henriques et al. 2020, MNRAS 491, 5795", "doi": "10.1093/mnras/stz3233", "where": "table 1, for the rule of Kauffmann and Haehnelt 2000"},
    "When two galaxies crash together, some of their gas falls all the way in and feeds the black hole. For a while it can outshine every star around it: a quasar. In a small galaxy most of that gas is blown away first, so its hole stays small.",
    "The figures were set against how many galaxies of each mass there are and how many have stopped making stars, not against holes. What a hole takes in quietly, with the stars it grows beside, is a law of its own (Carraro et al. 2020 measured it in galaxies that are not merging).",
    ex))

def stirring(S, O, r, z, s0=1.09e4, s1=1.1e4, w=2e4):
    v = s0 + s1 * min(z, 3.0)
    return min(v * v / (math.pi * G6 * (S + O * v / (v + w))), r / 2) * v / 3

ex = [dict(S=S_ * PER_PC2, O=O_ * PER_PC2, r=r_ * KPC, z=z_, a=1.09e4, b=1.1e4, w=2e4, k=stirring(S_ * PER_PC2, O_ * PER_PC2, r_ * KPC, z_)) for S_, O_, r_, z_ in [(10.0, 35.0, 8.0, 0.0), (100.0, 100.0, 3.0, 2.0), (0.5, 0.0, 4.0, 0.0)]]
atoms.append(atom(
    "sse.galaxy.metal_stirring",
    [("galaxy.gas_surface_density", "S"), ("galaxy.disc_surface_density", "O"), ("galaxy.radius", "r"), ("web.redshift", "z")],
    [("galaxy.metal_stirring", "k")],
    [par("gas_stir_now", "a", 1.09e4, [8e3, 1.3e4], "speed a disc's gas is stirred at today, m/s"),
     par("gas_stir_rise", "b", 1.1e4, [7e3, 1.5e4], "how much faster for each step of redshift, m/s, up to redshift 3"),
     par("old_star_speed", "w", 2e4, [1.5e4, 4e4], "how much faster than the gas the stars go up and down, m/s: their weight counts for less on the thin gas")],
    [SHA21, UBL19], "κ = h σ / 3, h = σ² / (π G Σ), σ = 10.9 + 11.0 z km/s",
    "How fast a disc's churning gas spreads metals",
    "v = a + b * min(z, 3)\nh = min(v ^ 2 / (pi * G * (S + O * v / (v + w))), r / 2)\nk = h * v / 3",
    {"S": {"kind": "galaxy.gas_surface_density", "unit": "kg m-2", "name": "gas on each square metre of the disc"},
     "O": {"kind": "galaxy.disc_surface_density", "unit": "kg m-2", "name": "stars on each square metre of the disc"},
     "r": {"kind": "galaxy.radius", "unit": "m", "name": "distance from the galaxy's centre"}, "z": SHIFT,
     "a": {"kind": "model.gas_stir_now", "unit": "m s-1", "name": "speed a disc's gas is stirred at today"},
     "b": {"kind": "model.gas_stir_rise", "unit": "m s-1", "name": "how much faster for each step of redshift"},
     "w": {"kind": "model.old_star_speed", "unit": "m s-1", "name": "how much faster than the gas the stars go up and down"},
     "G": {"kind": "constant.G", "unit": "m3 kg-1 s-2", "name": "gravitational constant"}},
    {"k": {"kind": "galaxy.metal_stirring", "unit": "m2 s-1", "name": "spread of metals: area stirred through each second"}},
    {"text": "Sharda et al. 2021, MNRAS 502, 5935", "doi": "10.1093/mnras/stab252", "where": "section 2: κ ≈ h σ / 3 and their equation for h; speeds from Übler et al. 2019"},
    "Exploding stars and swirling arms keep a disc's gas churning like stirred tea. The stir carries metals from where they are made towards where there are few, so neighbouring parts of a galaxy never differ by much.",
    "Mixing length one third of the height times the stir's speed; where the gas is thin its height is held at half its distance from the middle. The stirring speed is the measured one for cold gas, atomic and molecular, by date.",
    ex, constants={"G": "sheet/G"}))

GG72 = "Gunn, J. E. and Gott, J. R. 1972, ApJ 176, 1: on the infall of matter into clusters of galaxies and some effects on their evolution; section V, a galaxy's gas is pushed off where the wind it meets beats its disc's pull. doi:10.1086/151605"
RB06 = "Roediger, E. and Brüggen, M. 2006, MNRAS 369, 567: ram pressure stripping of disc galaxies, the role of the inclination angle; a tilt matters little until within about 30 degrees of edge on. doi:10.1111/j.1365-2966.2006.10335.x"
RB07 = "Roediger, E. and Brüggen, M. 2007, MNRAS 380, 1399: ram pressure stripping of disc galaxies orbiting in clusters I; the rule of Gunn and Gott follows the edge of the gas along a whole orbit well, though the gas leaves more slowly. doi:10.1111/j.1365-2966.2007.12241.x"
KUL23 = "Kulier, A. et al. 2023, ApJ 954, 177: ram pressure stripping in the EAGLE simulation; the disc rule loses cold gas somewhat slower than whole simulated galaxies do. doi:10.3847/1538-4357/aceda3"

ex = [dict(S=S_ * PER_PC2, O=O_ * PER_PC2, p=2 * math.pi * G6 * S_ * O_ * PER_PC2 ** 2) for S_, O_ in [(10.0, 60.0), (1.0, 3.0), (100.0, 1000.0)]]
atoms.append(atom(
    "sse.galaxy.gas_held",
    [("galaxy.gas_surface_density", "S"), ("galaxy.disc_surface_density", "O")],
    [("galaxy.gas_hold", "p")],
    [],
    [GG72, RB06, RB07, KUL23], "ρ v² > 2π G Σ_disc Σ_gas",
    "The push it takes to blow the gas off a galaxy's disc",
    "p = 2 * pi * G * O * S",
    {"S": {"kind": "galaxy.gas_surface_density", "unit": "kg m-2", "name": "gas on each square metre of the disc"},
     "O": {"kind": "galaxy.disc_surface_density", "unit": "kg m-2", "name": "stars and gas on each square metre of the disc"},
     "G": {"kind": "constant.G", "unit": "m3 kg-1 s-2", "name": "gravitational constant"}},
    {"p": {"kind": "galaxy.gas_hold", "unit": "Pa", "name": "push of a wind that the disc's pull on its gas can just withstand"}},
    {"text": "Gunn and Gott 1972, ApJ 176, 1", "doi": "10.1086/151605", "where": "section V"},
    "A small galaxy falling into a big one flies through the thin hot gas round it, and feels a wind. The wind peels its cold gas away from the outside in, for there the disc's pull is weakest. Each time it swings close the wind is stronger, and a little more goes.",
    "The wind's push is its density times its speed squared. The rule is for a disc that meets the wind face on; one tilted to it fares much the same until it flies within about 30 degrees of edge on. The pull of the galaxy's dark halo and bulge is left out, and so is the gas its own exploding stars loosen, which work against each other.",
    ex, constants={"G": "sheet/G"}))

MCC08 = "McCarthy, I. G. et al. 2008, MNRAS 383, 593: ram pressure stripping the hot gaseous haloes of galaxies in groups and clusters; the rule of Gunn and Gott for a ball of hot gas, and how long the stripping takes. doi:10.1111/j.1365-2966.2007.12577.x"

def hot_edge(m_, R, V, P, a=2.0, b=2 / 3):
    return V * math.sqrt(a * m_ / (4 * math.pi * R * P)), b * R / (V * math.sqrt(5 / 6))

ex = []
for m_, R_, V_, P_ in [(5e9, 100.0, 7e4, 1e-14), (1e9, 60.0, 4e4, 1e-15), (1e8, 30.0, 2.5e4, 1e-13)]:
    E_, T_ = hot_edge(m_ * MSUN, R_ * KPC, V_, P_)
    ex.append(dict(m=m_ * MSUN, R=R_ * KPC, V=V_, P=P_, a=2.0, b=2 / 3, r=E_, t=T_))
atoms.append(atom(
    "sse.galaxy.hot_gas_edge",
    [("galaxy.hot_gas_mass", "m"), ("galaxy.halo_radius", "R"), ("galaxy.halo_speed", "V"), ("galaxy.wind_push", "P")],
    [("galaxy.hot_gas_edge", "r"), ("galaxy.hot_gas_strip_time", "t")],
    [par("hot_gas_grip", "a", 2.0, [1.5, 3.0], "how firmly a halo holds its hot gas, over G M ρ / R (a ball whose mass goes as its radius: π/2)"),
     par("hot_gas_haste", "b", 2 / 3, [0.5, 0.7], "how long the stripping takes, over the time sound takes to cross the gas")],
    [MCC08], "ρ v² > 2 G M(R) ρ_gas(R) / R, over 2/3 of a sound crossing",
    "How far out a galaxy keeps its hot gas in a wind",
    "r = V * sqrt(a * m / (4 * pi * R * P))\nt = b * R / (V * sqrt(5 / 6))",
    {"m": {"kind": "galaxy.hot_gas_mass", "unit": "kg", "name": "mass of the galaxy's own hot gas"},
     "R": {"kind": "galaxy.halo_radius", "unit": "m", "name": "how far out that gas goes now"},
     "V": SPEED,
     "P": {"kind": "galaxy.wind_push", "unit": "Pa", "name": "push of the wind it meets: the thin gas's density times the speed squared"},
     "a": {"kind": "model.hot_gas_grip", "unit": "1", "name": "how firmly the halo holds its gas"},
     "b": {"kind": "model.hot_gas_haste", "unit": "1", "name": "how long the stripping takes, over a sound crossing"}},
    {"r": {"kind": "galaxy.hot_gas_edge", "unit": "m", "name": "how far out the gas can stay"},
     "t": {"kind": "galaxy.hot_gas_strip_time", "unit": "s", "name": "time in which all that lies further out is swept off"}},
    {"text": "McCarthy et al. 2008, MNRAS 383, 593", "doi": "10.1111/j.1365-2966.2007.12577.x", "where": "sections 3.1 and 3.2"},
    "Every big galaxy sits in a cloud of thin hot gas, from which its new stars will be made. When it falls into a bigger one, a wind strips that cloud from the outside. What is left keeps feeding it for billions of years, so a large companion can go on shining blue long after it was caught.",
    "Hot gas as an isothermal sphere in a halo whose mass goes as its radius, so G M / R is the halo's speed squared, and sound goes at √(5/6) of that speed. The two figures were set once against computer runs of one galaxy and then matched the others to a tenth, for companions under about a tenth of the bigger one's mass.",
    ex))

HUA97 = "Huang, S. and Carlberg, R. G. 1997, ApJ 480, 503: sinking satellites and tilting disk galaxies; a disc leans as one, and by how much. doi:10.1086/303977"
WAN26 = "Wang, Y. et al. 2026, ApJ 1006, 160: a universal dance of galactic disks; how a distant mass twists a ring of matter, 3/2 G m M r² sin β cos β / R³ (appendix F). doi:10.3847/1538-4357/ae80a2"

def twist(m_, M, R, r, c, s=2.2):
    return 9 * G6 * m_ * M * R * R * c * math.sqrt(1 - c * c) / (r * r + (s * R) ** 2) ** 1.5

ex = []
for m_, M_, R_, r_, c_ in [(1e10, 5e10, 3.0, 30.0, 0.7), (3e9, 4e10, 2.5, 12.0, -0.4), (2e11, 6e10, 3.5, 60.0, 0.1)]:
    v = dict(m=m_ * MSUN, M=M_ * MSUN, R=R_ * KPC, r=r_ * KPC, c=c_)
    ex.append(dict(v, s=2.2, T=twist(v["m"], v["M"], v["R"], v["r"], v["c"])))
atoms.append(atom(
    "sse.galaxy.companion_twist",
    [("galaxy.satellite_held_mass", "m"), ("galaxy.disc_mass", "M"), ("galaxy.disc_scale_length", "R"), ("galaxy.companion_distance", "r"), ("galaxy.companion_overhead", "c")],
    [("galaxy.companion_twist", "T")],
    [par("twist_softens", "s", 2.2, [1.0, 4.0], "how far out the twist stops growing as the companion comes closer, in disc scale lengths")],
    [WAN26, HUA97], "9 G m M R_d² (n·z)(n × z) / r³",
    "How hard a companion twists a disc over",
    "T = 9 * G * m * M * R * R * c * sqrt(1 - c * c) / ((r * r + s * R * s * R) * sqrt(r * r + s * R * s * R))",
    {"m": {"kind": "galaxy.satellite_held_mass", "unit": "kg", "name": "what the companion still holds"},
     "M": {"kind": "galaxy.disc_mass", "unit": "kg", "name": "mass of the disc"},
     "R": {"kind": "galaxy.disc_scale_length", "unit": "m", "name": "the disc's scale length"},
     "r": {"kind": "galaxy.companion_distance", "unit": "m", "name": "distance of the companion from the disc's middle"},
     "c": {"kind": "galaxy.companion_overhead", "unit": "1", "name": "where it stands over the disc: 1 over a pole, 0 level with it, -1 over the other pole"},
     "G": {"kind": "constant.G", "unit": "m3 kg-1 s-2", "name": "gravitational constant"},
     "s": {"kind": "model.twist_softens", "unit": "1", "name": "where the twist stops growing"}},
    {"T": {"kind": "galaxy.companion_twist", "unit": "kg m2 s-2", "name": "the twist: how fast it changes the disc's turning"}},
    {"text": "Wang et al. 2026, ApJ", "doi": "10.3847/1538-4357/ae80a2", "where": "appendix F, summed over an exponential disc"},
    "A companion pulls harder on the near side of a disc than on the far side. If it stands above or below the disc, that tips the disc over, a little on each pass, and the whole sheet of stars swings round like a spinning top. Over the poles, or level with the disc, it does not tip it at all.",
    "A thin exponential disc, whose stars lie 6 R_d² from the middle on average (squared), and a companion far outside it. Closer than a couple of scale lengths the far-off rule would run away, so there it is held back; that figure is a choice, not a measurement. The disc leans as one sheet, as computer runs find for all but its outermost edge.",
    ex, constants={"G": "sheet/G"}))

# SX1: what steps a pushed star's path (crates/sse-cosmos/src/pushed.rs).
def pull(R, z, v, D, s, n, h=0.3 * KPC):
    S = R * R + z * z
    p = v * v * (S / (D * D)) ** s / S
    q = p + max(n * n - v * v / (D * D), 0) / math.sqrt(1 + (z / h) ** 2)
    return dict(R=R, z=z, v=v, D=D, s=s, n=n, p=p, q=q)

BT08_323 = "Binney, J. and Tremaine, S. 2008, Galactic Dynamics, 2nd edition, Princeton University Press: section 3.2.3, orbits near a circular one. doi:10.1515/9781400828722"
atoms.append(atom(
    "sse.galaxy.pull",
    [("radius", "R"), ("height", "z"), ("circular_speed", "v"), ("home_radius", "D"), ("speed_slope", "s"), ("height_rate", "n")],
    [("inward", "p"), ("down", "q")],
    [{"param": "disc_height", "letter": "h", "default": 9.257032744474102e+18, "range": [1000000000000000.0, 1e+20], "description": "height over which the disc's pull stops growing"}],
    [BT08_323],
    "p = v² (S/D²)ˢ / S;  q = p + (ν² - v²/D²) / √(1 + (z/h)²)",
    "A galaxy's pull on a star, at any place",
    "S = R * R + z * z\np = v * v * (S / (D * D)) ^ s / S\nq = p + max(n * n - v * v / (D * D), 0) / sqrt(1 + (z / h) ^ 2)",
    {"R": {"kind": "galaxy.radius", "unit": "m", "name": "distance from the galaxy's axis"}, "z": {"kind": "galaxy.height", "unit": "m", "name": "height above the middle of the disc"}, "v": {"kind": "galaxy.circular_speed", "unit": "m/s", "name": "speed of a circular orbit at the star's home distance"}, "D": {"kind": "galaxy.home_radius", "unit": "m", "name": "the star's home distance: the middle of its swing in and out"}, "s": {"kind": "galaxy.speed_slope", "unit": "1", "name": "how the circular speed changes with distance"}, "n": {"kind": "galaxy.height_rate", "unit": "s-1", "name": "how fast stars bob through the disc there"}, "h": {"kind": "galaxy.disc_height", "unit": "m", "name": "height over which the disc's pull stops growing"}},
    {"p": {"kind": "galaxy.pull_rate_inward", "unit": "s-2", "name": "pull toward the axis for each metre from it"}, "q": {"kind": "galaxy.pull_rate_down", "unit": "s-2", "name": "pull toward the disc for each metre above it"}},
    {"text": "Binney, J. and Tremaine, S. 2008, Galactic Dynamics, 2nd edition, Princeton University Press", "doi": "10.1515/9781400828722", "where": "section 3.2.3, orbits near a circular one"},
    "Push a star and the galaxy pushes back: it swings round on a new path instead of flying off in a straight line.",
    "A round pull that gives the circular speed v at the home distance D, rising or falling as distance to the power s, with the disc's own pull laid over it so that a star near the middle bobs at the rate the disc sets. The disc's part stops growing about one thickness up. It is good near the home distance; the pull never runs out, so no star is ever thrown clear of the galaxy by it.",
    [pull(8 * KPC, 0.02 * KPC, 2.3e5, 8.178 * KPC, -0.05, 2.4e-15), pull(9 * KPC, 0.5 * KPC, 2.3e5, 8.178 * KPC, -0.05, 2.4e-15)]))

d = {"format": "sse.formulas/1", "family": "sse.galaxy",
     "about": "Physics blocks whose maths is a formula: a galaxy's light past its stars' own (UR2), how a home star's place is judged (GZ12b), and its spiral arms: how many, how wound, how strong (GA1), how long its bar is (GA2), how hard a splash hits it and what arms a passing galaxy raises (GE3b), and how a torn satellite's stars string out, widen and mix (GH4b), what its turning is and does (AM1), and how its gas cools, lands, makes stars and blows away, how companions fall in, and when a disc is steady (AM2); how winds lift, throw out and bring back gas, how hot gas cools and a black hole keeps it hot, what falls in at all, how holes grow, what mergers do, and how metals spread (AM5); and what push blows a companion's cold and hot gas away (AM6), and how a companion tips a disc over (AM3). The stars' light itself is each population's star formation history through the sky's simple stellar population (crates/sse-kernel/src/galaxies.rs Ssp).",
     "atoms": atoms}
text = json.dumps(d, indent=1, ensure_ascii=False) + "\n"
if "--check" in sys.argv:
    with open(p, encoding="utf-8") as f:
        if f.read() != text:
            sys.exit("galaxy.json is stale: run python3 scripts/build-galaxy-light-blocks.py")
else:
    open(p, "w", encoding="utf-8").write(text)
print("ok", len(atoms))
