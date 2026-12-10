"""Reactant mixes on the master data sheet (Shipyard package YD17a; parts yard design
section 19): one table of everything that burns, splits, fuses, decays, annihilates or
is only thrown, so an engine, reactor, fuel cell or city power plant names the mix it
runs on and carries an efficiency against the mix's ideal.

A mix names what reacts and what comes out, each a row already on the sheet (substance,
isotope, element or mixture; `anti:<id>` is that row's antimatter twin; `neutron` is the
free neutron). It never repeats what those rows hold: no density, no heat of formation.
Its ideal energy per kilogram is worked out by the kernel's `sse.mix` blocks
(crates/sse-nav/src/mix.rs) from the heats of formation of its reactants and products,
or from the isotope masses, or from all of the mass for annihilation. Only where the
physics on the sheet cannot give it does a mix state its energy, cited and in the fudge
register (docs/fudges/0800-reactant-mixes): a solid grain's ingredients are not sheet
substances yet; metallic hydrogen has never been made; exotic matter is fiction.
Fission reads each fissile isotope's own cited energy per fission.

The rows replace the four `fuel-` mixtures and the reference `reactions` table (whose
four fusion rows are mixes here). Ids follow the pack contract (bare in sse.*), named by
what reacts; the old fuel ids keep their meaning so every ship's `fuels` list names
mixes unchanged.
"""

U = "unverified"

SOURCES = {
    "nist-janaf-mix": ("Chase, M. W. 1998, NIST-JANAF Thermochemical Tables, 4th edition, J. Phys. Chem. Ref. Data Monograph 9: standard enthalpies of formation at 298.15 K of the ideal gases H2O (-241.826 kJ/mol), NH3 (-45.898 kJ/mol) and HF (-273.30 kJ/mol), and of F2 gas (0, the reference state)", None, "https://janaf.nist.gov/", U),
    "nist-webbook-h2o2-dhf": ("NIST Chemistry WebBook, SRD 69: hydrogen peroxide, liquid enthalpy of formation -187.78 kJ/mol (Chase 1998)", None, "https://webbook.nist.gov/cgi/cbook.cgi?ID=C7722841&Units=SI&Mask=2", U),
    "nist-webbook-ethanol-dhf": ("NIST Chemistry WebBook, SRD 69: ethanol, liquid enthalpy of formation about -277.0 kJ/mol (the WebBook lists several determinations between -276 and -278)", None, "https://webbook.nist.gov/cgi/cbook.cgi?ID=C64175&Units=SI&Mask=2", U),
    "silvera-cole2010": ("Silvera, I. F. and Cole, J. W. 2010, Metallic hydrogen: the most powerful rocket fuel yet to exist, Journal of Physics Conference Series 215, 012194: metastable metallic hydrogen would release the energy of recombination, 216 MJ/kg, a theoretical specific impulse of 1700 s", "10.1088/1742-6596/215/1/012194", None, "verified"),
    "sher-beck1981-pu239": ("Sher, R. and Beck, C. 1981, Fission energy release for 16 fissioning nuclides, EPRI NP-1771, Stanford University, Table VI (Pu-239, thermal, least squares): 207.06 +- 0.33 MeV in all per fission, neutrinos 7.14 +- 0.09 MeV", None, "https://www.osti.gov/servlets/purl/6614291", "verified"),
    "wagman1982-nbs": ("Wagman, D. D. et al. 1982, The NBS tables of chemical thermodynamic properties, J. Phys. Chem. Ref. Data 11, Supplement 2: standard enthalpies of formation at 298.15 K, HNO3 liquid -174.10 kJ/mol, C3H8 gas -103.85, B5H9 liquid +42.7, B2O3 crystal -1272.77, ClF3 gas -163.2, Al2O3 corundum -1675.7, N2O gas +82.05, H atom gas +217.965; elements in their reference states 0", None, "https://srd.nist.gov/JPCRD/jpcrdS2Vol11.pdf", U),
    "nist-asd-he-metastable": ("Kramida, A., Ralchenko, Yu., Reader, J. and NIST ASD Team, NIST Atomic Spectra Database: He I 1s2s 3S1, the metastable triplet level, 19.8196 eV above the ground state", None, "https://physics.nist.gov/PhysRefData/ASD/levels_form.html", U),
    "adelberger2011": ("Adelberger, E. G. et al. 2011, Solar fusion cross sections II: the pp chain and CNO cycles, Reviews of Modern Physics 83, 195: four protons to helium-4 releases 26.73 MeV, of which the neutrinos carry about 0.6 MeV in the pp-I chain", "10.1103/RevModPhys.83.195", None, U),
    "crane-westmoreland2009": ("Crane, L. and Westmoreland, S. 2009, Are black hole starships possible?, arXiv:0908.1803: a small black hole made by focused gamma rays radiates the mass fed to it as Hawking radiation, the only way known to turn ordinary matter wholly to energy", None, "https://arxiv.org/abs/0908.1803", U),
    "clark1972-ignition": ("Clark, J. D. 1972, Ignition! An informal history of liquid rocket propellants, Rutgers University Press: the nitric acids (WFNA, RFNA, IRFNA, AK-27), peroxide, the boranes, chlorine trifluoride and fluorine, and what each was burned with", None, "https://archive.org/details/ignitioninformal0000clar", U),
    "chung-atomic-rockets": ("Chung, W. Atomic Rockets, projectrho.com: the Engine List pages (chemical, electric, nuclear thermal, antimatter, fusion and pulse drives), read 9 Dec 2026. The drives the mixes are checked against, and the hydrogen-lithium-6 fusor that names the proton-lithium-6 mix", None, "https://www.projectrho.com/public_html/rocket/enginelist3.php", "verified"),
    "zubrin1991-nsw": ("Zubrin, R. 1991, Nuclear salt water rockets: high thrust at 10,000 sec Isp, Journal of the British Interplanetary Society 44, 371: a uranium-235 salt in water, the water both moderator and reaction mass", None, None, U),
}

# Heats of formation the mixes need that the sheet did not hold (substance id, state, J/mol, source).
DHF = [
    ("h2o", "gas", -241826.0, "nist-janaf-mix"),
    ("nh3", "gas", -45898.0, "nist-janaf-mix"),
    ("h2o2", "liquid", -187780.0, "nist-webbook-h2o2-dhf"),
    ("ethanol", "liquid", -277000.0, "nist-webbook-ethanol-dhf"),
    ("c3h8", "gas", -103850.0, "wagman1982-nbs"),
    ("al2o3", "solid", -1675700.0, "wagman1982-nbs"),
]

# New substances: (id, formula, physics, plain, groups).
def substances(val):
    return [
        ("f2", {"f": 2}, "fluorine", "fluorine", {
            "phases": {"density_liquid": val(1505.0, "kg m-3", "fudge-register", U, at_k=85.0, note="about 1.5 g/cm3 at its 85 K boiling point; from memory, not read")},
            "chemical": {"states": {"gas": {"dhf": val(0.0, "J mol-1", "nist-janaf-mix", U, at_k=298.15)}}},
        }),
        ("hf", {"h": 1, "f": 1}, "hydrogen fluoride", "hydrogen fluoride", {
            "chemical": {"states": {"gas": {"dhf": val(-273300.0, "J mol-1", "nist-janaf-mix", U, at_k=298.15)}}},
        }),
        ("i2", {"i": 2}, "iodine", "iodine", {
            "phases": {"density_solid": val(4933.0, "kg m-3", "fudge-register", U, at_k=293.0, note="about 4.93 g/cm3; from memory, not read")},
        }),
        ("hno3", {"h": 1, "n": 1, "o": 3}, "nitric acid", "nitric acid", {
            "phases": {"density_liquid": val(1513.0, "kg m-3", "fudge-register", U, at_k=293.0, note="about 1.51 g/cm3 for the pure acid; from memory, not read")},
            "chemical": {"states": {"liquid": {"dhf": val(-174100.0, "J mol-1", "wagman1982-nbs", U, at_k=298.15)}}},
        }),
        ("b5h9", {"b": 5, "h": 9}, "pentaborane", "pentaborane", {
            "phases": {"density_liquid": val(618.0, "kg m-3", "fudge-register", U, at_k=293.0, note="about 0.62 g/cm3; from memory, not read")},
            "chemical": {"states": {"liquid": {"dhf": val(42700.0, "J mol-1", "wagman1982-nbs", U, at_k=298.15)}}},
        }),
        ("b2o3", {"b": 2, "o": 3}, "boron oxide", "boron oxide", {
            "chemical": {"states": {"solid": {"dhf": val(-1272770.0, "J mol-1", "wagman1982-nbs", U, at_k=298.15)}}},
        }),
        ("clf3", {"cl": 1, "f": 3}, "chlorine trifluoride", "chlorine trifluoride", {
            "phases": {"density_liquid": val(1770.0, "kg m-3", "fudge-register", U, at_k=293.0, note="about 1.77 g/cm3; from memory, not read")},
            "chemical": {"states": {"gas": {"dhf": val(-163200.0, "J mol-1", "wagman1982-nbs", U, at_k=298.15)}}},
        }),
        ("cl2", {"cl": 2}, "chlorine", "chlorine", {
            "chemical": {"states": {"gas": {"dhf": val(0.0, "J mol-1", "wagman1982-nbs", U, at_k=298.15)}}},
        }),
        ("n2o", {"n": 2, "o": 1}, "nitrous oxide", "nitrous oxide", {
            "phases": {"density_liquid": val(1220.0, "kg m-3", "fudge-register", U, at_k=184.7, note="about 1.22 g/cm3 at its boiling point; flown self-pressurised near 0.75 g/cm3 at room temperature; from memory, not read")},
            "chemical": {"states": {"gas": {"dhf": val(82050.0, "J mol-1", "wagman1982-nbs", U, at_k=298.15)}}},
        }),
        ("al", {"al": 1}, "aluminium", "aluminium", {
            "phases": {"density_solid": val(2700.0, "kg m-3", "fudge-register", U, at_k=293.0, note="from memory, not read")},
            "chemical": {"states": {"solid": {"dhf": val(0.0, "J mol-1", "wagman1982-nbs", U, at_k=298.15)}}},
        }),
        ("h", {"h": 1}, "atomic hydrogen", "atomic hydrogen", {
            "chemical": {"states": {"gas": {"dhf": val(217965.0, "J mol-1", "wagman1982-nbs", U, at_k=298.15)}}},
        }),
        ("li", {"li": 1}, "lithium", "lithium", {
            "phases": {"density_liquid": val(512.0, "kg m-3", "fudge-register", U, at_k=454.0, note="about 0.51 g/cm3 just above melting; from memory, not read")},
        }),
    ]

# New isotopes (id, element, a, half-life in years, mass in u, extra).
# Masses for isotope rows already on the sheet (the decay daughter of plutonium-238), u.
MASSES = {"u234": 234.0409521, "u235": 235.0439301, "li6": 6.0151228874, "li7": 7.016003434,
          "pb206": 205.9744653}

ISOTOPES = [
    ("pu238", "pu", 238, 87.7, 238.0495601, "u234"),
    ("pu239", "pu", 239, 24110.0, 239.0521634, "u235"),
    ("po210", "po", 210, 138.376 / 365.25, 209.9828737, "pb206"),
    ("am241", "am", 241, 432.6, 241.0568293, "np237"),
    ("np237", "np", 237, 2.144e6, 237.0481736, None),
]


def r(of, n, **extra):
    d = {"of": of, "n": n}
    d.update(extra)
    return d


def names(physics, plain, story):
    return {"physics": physics, "plain": plain, "story": story}


def mixes(val, isp_of, g0, mass_of, c, ev_j, u_kg):
    """The shipped mixes. `isp_of(mixture id)` reads a sheet mixture's theoretical Isp (s);
    `mass_of(isotope id)` its atomic mass (u); c, the electronvolt and the atomic mass unit from the sheet."""
    out = []

    def mix(id_, nm, kind, reactants, products, stored, available, src="fudge-register", **extra):
        row = {"id": id_, "names": nm, "kind": kind, "reactants": reactants, "products": products,
               "stored": stored, "available": available, "src": src}
        row.update(extra)
        out.append(row)

    gas = {"state": "gas"}
    # Chemical: worked from heats of formation, products as gases (the lower heating value, as a jet leaves).
    mix("hydrogen-oxygen", names("liquid hydrogen with liquid oxygen", "hydrogen and oxygen", "hydrolox"), "chemical",
        [r("h2", 2), r("o2", 1)], [r("h2o", 2, **gas)], "apart", "common",
        usual={"by_mass": {"h2": 1.0, "o2": 6.0}, "src": "fudge-register",
               "note": "oxidiser to fuel 6:1 by mass, near what hydrogen-oxygen engines burn (the stoichiometric ratio is about 7.9); the hydrogen past the ideal is thrown, not burned"},
        note="the old fuel-hydrogen-oxygen row: tanks still sized at 6 to 1")
    mix("methane-oxygen", names("liquid methane with liquid oxygen", "methane and oxygen", "methalox"), "chemical",
        [r("ch4", 1), r("o2", 2)], [r("co2", 1, **gas), r("h2o", 2, **gas)], "apart", "common")
    mix("kerosene-oxygen", names("RP-1 kerosene with liquid oxygen", "kerosene and oxygen", "kerolox"), "chemical",
        [r("rp-1", 1), r("o2", 17.55)], [r("co2", 11.8, **gas), r("h2o", 11.5, **gas)], "apart", "common",
        note="one unit of the RP-1 surrogate C11.8H23.0; kerosene's heat of formation is worked from its net heating value")
    mix("ethanol-oxygen", names("ethanol with liquid oxygen", "alcohol and oxygen", "alcohol"), "chemical",
        [r("ethanol", 1), r("o2", 3)], [r("co2", 2, **gas), r("h2o", 3, **gas)], "apart", "common",
        note="the V-2's propellant; it ran the alcohol watered to 75%, which an engine carries as water")
    mix("hydrogen-fluorine", names("liquid hydrogen with liquid fluorine", "hydrogen and fluorine", "fluorine"), "chemical",
        [r("h2", 1), r("f2", 1)], [r("hf", 2, **gas)], "apart", "manufactured",
        note="tested, never flown: the exhaust is hydrogen fluoride")
    mix("hydrazine-nto", names("hydrazine with nitrogen tetroxide", "hydrazine and tetroxide", "hypergolic"), "chemical",
        [r("n2h4", 2), r("n2o4", 1)], [r("n2", 3, **gas), r("h2o", 4, **gas)], "apart", "common",
        note="ignites on contact")
    mix("mmh-nto", names("monomethylhydrazine with nitrogen tetroxide", "MMH and tetroxide", "hypergolic"), "chemical",
        [r("mmh", 4), r("n2o4", 5)], [r("co2", 4, **gas), r("h2o", 12, **gas), r("n2", 9, **gas)], "apart", "common",
        note="ignites on contact; the usual thruster and service-engine pair")
    mix("udmh-nto", names("UDMH with nitrogen tetroxide", "UDMH and tetroxide", "hypergolic"), "chemical",
        [r("udmh", 1), r("n2o4", 2)], [r("co2", 2, **gas), r("h2o", 4, **gas), r("n2", 3, **gas)], "apart", "common",
        note="ignites on contact")
    mix("hydrazine", names("hydrazine decomposed over a catalyst", "hydrazine", "monopropellant"), "chemical",
        [r("n2h4", 3)], [r("nh3", 4, **gas), r("n2", 1, **gas)], "together", "common",
        note="the most energy hydrazine gives alone, all to ammonia; thrusters let some ammonia split, trading heat for lighter exhaust")
    mix("peroxide", names("hydrogen peroxide decomposed over a catalyst", "peroxide", "peroxide"), "chemical",
        [r("h2o2", 2)], [r("h2o", 2, **gas), r("o2", 1, **gas)], "together", "common",
        note="as if pure; flown as high-test peroxide of 85 to 98%")
    # Historic and odd chemistry (Clark 1972), each worked from its heats of formation.
    mix("aerozine-nto", names("Aerozine 50 (hydrazine and UDMH) with nitrogen tetroxide", "Aerozine and tetroxide", "hypergolic"), "chemical",
        [r("n2h4", 2), r("udmh", 1), r("n2o4", 3)], [r("co2", 2, **gas), r("h2o", 8, **gas), r("n2", 6, **gas)], "apart", "common",
        src="clark1972-ignition", note="Titan and Apollo's service engine: hydrazine and UDMH about half and half by mass, in one tank")
    mix("nitric-udmh", names("nitric acid with UDMH", "nitric acid and UDMH", "hypergolic"), "chemical",
        [r("udmh", 5), r("hno3", 16)], [r("co2", 10, **gas), r("h2o", 28, **gas), r("n2", 13, **gas)], "apart", "common",
        src="clark1972-ignition", note="IRFNA, WFNA, RFNA and AK-27 are nitric acid with some tetroxide, taken here as the pure acid")
    mix("nitric-kerosene", names("nitric acid with kerosene", "nitric acid and kerosene", "acid and kerosene"), "chemical",
        [r("rp-1", 1), r("hno3", 14.04)], [r("co2", 11.8, **gas), r("h2o", 18.52, **gas), r("n2", 7.02, **gas)], "apart", "common",
        src="clark1972-ignition", note="early missiles' storable pair (turpentine was burned the same way)")
    mix("peroxide-kerosene", names("high-test peroxide with kerosene", "peroxide and kerosene", "peroxide and kerosene"), "chemical",
        [r("rp-1", 1), r("h2o2", 35.1)], [r("co2", 11.8, **gas), r("h2o", 46.6, **gas)], "apart", "common",
        src="clark1972-ignition", note="Black Arrow's Gamma engines and today's green launchers")
    mix("udmh-oxygen", names("UDMH with liquid oxygen", "UDMH and oxygen", "UDMH"), "chemical",
        [r("udmh", 1), r("o2", 4)], [r("co2", 2, **gas), r("h2o", 4, **gas), r("n2", 1, **gas)], "apart", "common",
        src="clark1972-ignition", note="also stands for Hydyne, UDMH with diethylenetriamine")
    mix("propane-oxygen", names("liquid propane with liquid oxygen", "propane and oxygen", "propane"), "chemical",
        [r("c3h8", 1), r("o2", 5)], [r("co2", 3, **gas), r("h2o", 4, **gas)], "apart", "common")
    mix("hydrazine-fluorine", names("hydrazine with liquid fluorine", "hydrazine and fluorine", "fluorine"), "chemical",
        [r("n2h4", 1), r("f2", 2)], [r("hf", 4, **gas), r("n2", 1, **gas)], "apart", "manufactured",
        src="clark1972-ignition", note="tested in the 1960s, never flown")
    mix("hydrazine-clf3", names("hydrazine with chlorine trifluoride", "hydrazine and chlorine trifluoride", "CTF"), "chemical",
        [r("n2h4", 3), r("clf3", 4)], [r("hf", 12, **gas), r("cl2", 2, **gas), r("n2", 3, **gas)], "apart", "manufactured",
        src="clark1972-ignition", note="sets fire to sand, asbestos and test engineers")
    mix("pentaborane-oxygen", names("pentaborane with liquid oxygen", "pentaborane and oxygen", "zip fuel"), "chemical",
        [r("b5h9", 2), r("o2", 12)], [r("b2o3", 5, state="solid"), r("h2o", 9, **gas)], "apart", "manufactured",
        src="clark1972-ignition", note="the boranes of the 1950s: high energy, a solid glassy exhaust that fouls the nozzle; boron oxide taken as solid")
    mix("aluminium-oxygen", names("powdered aluminium with liquid oxygen", "aluminium and oxygen", "lunar propellant"), "chemical",
        [r("al", 4), r("o2", 3)], [r("al2o3", 2, state="solid")], "apart", "manufactured",
        note="both can be made from Moon rock; the exhaust is alumina, taken as solid")
    mix("nitrous-oxide", names("nitrous oxide decomposed", "nitrous oxide", "nitrous"), "chemical",
        [r("n2o", 2)], [r("n2", 2, **gas), r("o2", 1, **gas)], "together", "common",
        note="a monopropellant and a hybrid motor's oxidiser")
    mix("atomic-hydrogen", names("atomic hydrogen recombining", "atomic hydrogen", "free radical"), "chemical",
        [r("h", 2)], [r("h2", 1, **gas)], "together", "exotic",
        note="free radicals: two hydrogen atoms meeting give back the bond energy; no way is known to store them")
    mix("metastable-helium", names("metastable triplet helium", "metastable helium", "metastable helium"), "metastable",
        [r("he", 1)], [r("he", 1)], "together", "exotic", src="nist-asd-he-metastable",
        energy=val(round(19.8196 * ev_j / (4.002602 * u_kg), -5), "J kg-1", "nist-asd-he-metastable",
                   note="19.8196 eV per atom, the 2 3S1 level, over helium's atomic mass"),
        note="each atom held in an excited state that cannot fall back by itself; never stored in bulk")
    for id_, grain, nm in [("solid-pban", "pban-ap-al", names("PBAN composite solid propellant", "booster solid", "solid")),
                           ("solid-htpb", "htpb-ap-al", names("HTPB composite solid propellant", "solid propellant", "solid"))]:
        isp = isp_of(grain)
        mix(id_, nm, "chemical", [r(grain, 1)],
            [{"words": "aluminium oxide, hydrogen chloride, water, carbon oxides, nitrogen"}], "together", "manufactured",
            energy=val(round(0.5 * (isp * g0) ** 2, -3), "J kg-1", "fudge-register", "authored",
                       note=f"half the square of the grain's theoretical exhaust speed ({isp} s on the sheet times standard gravity): a floor on its chemical energy, until its ingredients are sheet substances"),
            note="a cast grain: fuel and oxidiser mixed, so one store and no lines")
    # Fission: each fissile reactant's own cited energy per fission (its isotope row).
    frag = {"words": "two fission fragments, two or three neutrons, gamma rays, neutrinos"}
    mix("uranium-235", names("uranium-235 fission", "uranium fission", "fission"), "fission",
        [r("u235", 1)], [frag], "together", "common", note="what a reactor core or a fission rocket's core burns")
    mix("plutonium-239", names("plutonium-239 fission", "plutonium fission", "fission"), "fission",
        [r("pu239", 1)], [frag], "together", "manufactured")
    mix("pulse-units", names("nuclear pulse units (plutonium-239 charges)", "pulse units", "pulse units"), "fission",
        [r("pu239", 1)], [frag], "together", "manufactured",
        note="shaped charges thrown out and fired behind a pusher plate; the propellant mass each charge throws is the engine's to carry")
    mix("nuclear-salt-water", names("uranium-235 salt dissolved in water", "nuclear salt water", "salt water"), "fission",
        [r("u235", 1)], [frag], "together", "manufactured", src="zubrin1991-nsw",
        note="a continuous detonation: the engine carries the water as its reaction mass")
    # Decay.
    mix("plutonium-238", names("plutonium-238 alpha decay", "plutonium-238 decay", "radioisotope"), "decay",
        [r("pu238", 1)], [r("u234", 1), r("he4", 1)], "together", "manufactured",
        note="a radioisotope generator's heat: released over its 87.7-year half-life, not on demand")
    mix("polonium-210", names("polonium-210 alpha decay", "polonium decay", "radioisotope"), "decay",
        [r("po210", 1)], [r("pb206", 1), r("he4", 1)], "together", "manufactured",
        note="hot and short-lived (138 days): early radioisotope heaters and Lunokhod's")
    mix("americium-241", names("americium-241 alpha decay", "americium decay", "radioisotope"), "decay",
        [r("am241", 1)], [r("np237", 1), r("he4", 1)], "together", "manufactured",
        note="Europe's radioisotope generators: cooler than plutonium-238, lasting centuries")
    # Fusion: worked from the AME2020 masses (the old reactions table's four rows, the two D-D branches as one).
    mix("deuterium-tritium", names("deuterium-tritium fusion", "deuterium and tritium", "D-T"), "fusion",
        [r("h2", 1, kept_as="d2"), r("h3", 1)], [r("he4", 1), r("neutron", 1)], "together", "common",
        note="the easiest to light; four fifths of its energy leaves as fast neutrons")
    mix("deuterium", names("deuterium-deuterium fusion (both branches)", "deuterium", "deuterium"), "fusion",
        [r("h2", 4, kept_as="d2")], [r("he3", 1), r("neutron", 1), r("h3", 1), r("h1", 1)], "together", "common",
        note="the helium-3 and tritium branches, about equally likely, taken together")
    mix("deuterium-helium-3", names("deuterium-helium-3 fusion", "deuterium and helium-3", "D-He3"), "fusion",
        [r("h2", 1, kept_as="d2"), r("he3", 1, kept_as="he3")], [r("he4", 1), r("h1", 1)], "apart", "common",
        note="nearly aneutronic: side reactions of D with D give some neutrons")
    mix("helium-3", names("helium-3-helium-3 fusion", "helium-3", "helium-3"), "fusion",
        [r("he3", 2, kept_as="he3")], [r("he4", 1), r("h1", 2)], "together", "common",
        note="aneutronic but hard to light")
    mix("proton-boron", names("proton-boron-11 fusion", "hydrogen and boron", "p-B11"), "fusion",
        [r("h1", 1, kept_as="h2"), r("b11", 1)], [r("he4", 3)], "apart", "manufactured",
        note="aneutronic, the hardest of these to light")
    mix("deuterium-catalysed", names("catalysed deuterium fusion (the tritium and helium-3 burned too)", "catalysed deuterium", "Cat-DD"), "fusion",
        [r("h2", 6, kept_as="d2")], [r("he4", 2), r("h1", 2), r("neutron", 2)], "together", "common",
        note="deuterium alone, with the tritium and helium-3 it makes burned in place")
    mix("deuterium-lithium-6", names("deuterium-lithium-6 fusion", "deuterium and lithium", "D-Li6"), "fusion",
        [r("h2", 1, kept_as="d2"), r("li6", 1)], [r("he4", 2)], "apart", "manufactured",
        note="aneutronic in its main branch")
    mix("proton-lithium-7", names("proton-lithium-7 fusion", "hydrogen and lithium", "p-Li7"), "fusion",
        [r("h1", 1, kept_as="h2"), r("li7", 1)], [r("he4", 2)], "apart", "common",
        note="the first reaction split by an accelerator (Cockcroft and Walton, 1932)")
    mix("proton-lithium-6", names("proton-lithium-6 fusion", "hydrogen and lithium-6", "p-Li6"), "fusion",
        [r("h1", 1, kept_as="h2"), r("li6", 1)], [r("he3", 1), r("he4", 1)], "apart", "manufactured",
        src="chung-atomic-rockets",
        note="aneutronic; the helium-3 it makes can burn with deuterium. The fuel of Atomic Rockets' hydrogen-lithium-6 fusor")
    if True:
        pp = (4 * mass_of("h1") - mass_of("he4")) * c ** 2 / (4 * mass_of("h1"))
        mix("proton-proton", names("proton-proton chain (four protons to helium-4)", "hydrogen fusion", "starfire"), "fusion",
            [r("h1", 4, kept_as="h2")], [{"words": "helium-4, two positrons that meet two electrons, two neutrinos"}], "together", "common",
            src="adelberger2011",
            energy=val(float(f"{pp:.4e}"), "J kg-1", "adelberger2011",
                       note="26.73 MeV per four hydrogen atoms (the sheet's atomic masses; the leptons are not sheet rows, so it is stated)"),
            note="what stars burn and a Bussard ramjet would: so slow that only a star's core can use it")
    mix("black-hole", names("matter fed to a small black hole", "black hole", "black hole"), "annihilation",
        [r("h2", 1)], [{"words": "Hawking radiation: gamma rays, then every particle the hole is hot enough to make"}], "together", "exotic",
        src="crane-westmoreland2009",
        note="the hole is the engine, a part; the mix is the matter fed to it, all of whose mass leaves as radiation")
    # Annihilation: all of the mass.
    mix("antimatter", names("hydrogen with antihydrogen", "antimatter", "antimatter"), "annihilation",
        [r("h2", 1, kept_as="h2"), r("anti:h2", 1)], [{"words": "gamma rays and pions, then muons, electrons and neutrinos"}], "apart", "exotic",
        note="every kilogram of both becomes energy; about a third leaves as neutrinos. Antihydrogen is held in magnetic traps, so no tank density is known")
    # Reaction mass alone: nothing reacts; the energy comes from a power source.
    for id_, sub, nm, avail in [("hydrogen", "h2", names("liquid hydrogen", "hydrogen", "hydrogen"), "common"),
                                ("water", "h2o", names("water", "water", "water"), "common"),
                                ("xenon", "xe", names("xenon", "xenon", "xenon"), "common"),
                                ("argon", "ar", names("argon", "argon", "argon"), "common"),
                                ("krypton", "kr", names("krypton", "krypton", "krypton"), "common"),
                                ("iodine", "i2", names("iodine", "iodine", "iodine"), "manufactured"),
                                ("methane", "ch4", names("methane", "methane", "methane"), "common"),
                                ("ammonia", "nh3", names("ammonia", "ammonia", "ammonia"), "common"),
                                ("carbon-dioxide", "co2", names("carbon dioxide", "carbon dioxide", "carbon dioxide"), "common"),
                                ("carbon-monoxide", "co", names("carbon monoxide", "carbon monoxide", "carbon monoxide"), "common"),
                                ("nitrogen", "n2", names("nitrogen", "nitrogen", "nitrogen"), "common"),
                                ("lithium", "li", names("lithium", "lithium", "lithium"), "manufactured")]:
        mix(id_, nm, "reaction-mass", [r(sub, 1)], [r(sub, 1)], "together", avail,
            note="thrown, not burned: heated by a reactor, a beam or electricity")
    # Not yet built.
    mix("metallic-hydrogen", names("metastable metallic hydrogen", "metallic hydrogen", "metallic hydrogen"), "metastable",
        [r("h2", 1)], [r("h2", 1, **gas)], "together", "manufactured",
        energy=val(216.0e6, "J kg-1", "silvera-cole2010", note="the energy of recombination to molecular hydrogen"),
        note="never yet held at ordinary pressure; if it stays metallic when let down, it releases its recombination energy")
    # Fiction.
    mix("exotic-matter", names("exotic matter (negative energy density)", "exotic matter", "exotic matter"), "fictional",
        [r("exotic matter", 1, fictional=True)], [], "together", "exotic",
        energy=val(0.0, "J kg-1", "fudge-register", "authored", note="not spent for energy: held to shape a warp bubble"),
        note="fictional: no known matter has negative energy density in bulk")
    return out
