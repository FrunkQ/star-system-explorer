"""Write packs/base-physics/formulas/galaxy.json: the blocks a galaxy's light
is worked out with (UR2, one render engine design sections 4 to 6). The
kernel (crates/sse-kernel/src/galaxy_light.rs) sums each ring's, bulge's and
torn satellite's star formation history through the simple stellar
population the sky already uses, and runs these blocks for what the stars'
light meets on its way out (dust), and for the light that is not starlight
(X-ray binaries, the hydrogen line); the block the home star's place is
found by (crates/sse-cosmos/src/envelope.rs, GZ12b); and the blocks each
galaxy's spiral arms are worked out with (crates/sse-cosmos/src/arms.rs, GA1);
and how long its bar is (crates/sse-kernel/src/cosmos.rs, GA2). Run from the repository root:
python3 scripts/build-galaxy-light-blocks.py"""
import json, math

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
LER08 = "Leroy, A. K. et al. 2008, AJ 136, 2782: the star formation efficiency in nearby galaxies; cold gas moves at about 11 km/s. doi:10.1088/0004-6256/136/6/2782"
MAC99 = "Mac Low, M.-M. 1999, ApJ 524, 169: the energy dissipation rate of supersonic, magnetohydrodynamic turbulence in molecular clouds; turbulence dies in about a crossing time. doi:10.1086/307784"
SC84 = "Sellwood, J. A. and Carlberg, R. G. 1984, ApJ 282, 61: spiral instabilities provoked by accretion and star formation; arms heat a disc and fade unless something cools it. doi:10.1086/162176"
MEI21 = "Meidt, S. E. et al. 2021, ApJ 913, 113: the organization of cloud-scale gas density structure; the gas's arm contrast is the old stars' to a power of 3 to 4. doi:10.3847/1538-4357/abf35b"

DG16 = "Díaz-García, S., Salo, H., Laurikainen, E. and Herrera-Endoqui, M. 2016, A&A 587, A160: characterization of galactic bars from 3.6 μm S4G imaging; mean bar length over disc scale length by galaxy type, about 600 bars. doi:10.1051/0004-6361/201526161"

LT76 = "Lynds, R. and Toomre, A. 1976, ApJ 209, 382: on the interpretation of ring galaxies, the binary ring system II Hz 4; a companion falling straight through a disc pulls its stars in for a moment, and their rebound is a ring that runs outwards. doi:10.1086/154730"
ST10 = "Struck, C. 2010, MNRAS 403, 1516: applying the analytic theory of colliding ring galaxies; the impulse and epicyclic approximations. doi:10.1111/j.1365-2966.2009.16224.x"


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

p = 'packs/base-physics/formulas/galaxy.json'
d = {"format": "sse.formulas/1", "family": "sse.galaxy",
     "about": "Physics blocks whose maths is a formula: a galaxy's light past its stars' own (UR2), how a home star's place is judged (GZ12b), and its spiral arms: how many, how wound, how strong (GA1), how long its bar is (GA2), and how hard a splash hits it (GE3b). The stars' light itself is each population's star formation history through the sky's simple stellar population (crates/sse-kernel/src/galaxies.rs Ssp).",
     "atoms": atoms}
open(p, 'w').write(json.dumps(d, indent=1, ensure_ascii=False) + "\n")
print("ok", len(atoms))
