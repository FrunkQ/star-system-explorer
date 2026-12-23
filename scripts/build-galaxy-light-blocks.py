"""Write packs/base-physics/formulas/galaxy.json: the blocks a galaxy's light
is worked out with (UR2, one render engine design sections 4 to 6). The
kernel (crates/sse-kernel/src/galaxy_light.rs) sums each ring's, bulge's and
torn satellite's star formation history through the simple stellar
population the sky already uses, and runs these blocks for what the stars'
light meets on its way out (dust), and for the light that is not starlight
(X-ray binaries, the hydrogen line); and the block the home star's place is
found by (crates/sse-cosmos/src/envelope.rs, GZ12b). Run from the repository root:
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

p = 'packs/base-physics/formulas/galaxy.json'
d = {"format": "sse.formulas/1", "family": "sse.galaxy",
     "about": "Physics blocks whose maths is a formula: a galaxy's light past its stars' own (UR2), and how a home star's place is judged (GZ12b). The stars' light itself is each population's star formation history through the sky's simple stellar population (crates/sse-kernel/src/galaxies.rs Ssp).",
     "atoms": atoms}
open(p, 'w').write(json.dumps(d, indent=1, ensure_ascii=False) + "\n")
print("ok", len(atoms))
