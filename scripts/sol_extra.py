"""The Sun's age, Ceres, and Sol's belts and Oort cloud, for build-base-sol.py.

Each value is read from the source named beside it (22 Nov 2026). Region edges
are conventions or estimates, graded so.
"""
import json
import os

_SHEET = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "packs", "base-reference", "pack.json")
# The astronomical unit, read from the sheet (constant:au, IAU 2012 B2), to turn AU into metres.
AU = next(c["value"]["v"] for c in json.load(open(_SHEET, encoding="utf-8"))["provides"]["reference"]["constants"] if c["id"] == "au")
HOUR = 3600.0
NS = "https://nssdc.gsfc.nasa.gov/planetary/factsheet/%sfact.html"

SOURCES = [
    {"id": "connelly2012", "text": "Connelly, J. N. et al. 2012, Science 338, 651: the absolute chronology and thermal processing of solids in the solar protoplanetary disk (CAIs at 4567.30 ± 0.16 Myr)",
     "status": "verified", "doi": "10.1126/science.1226919"},
    {"id": "russell2016", "text": "Russell, C. T. et al. 2016, Science 353, 1008: Dawn arrives at Ceres, exploration of a small, volatile-rich world (mean radius 469.7 km, mass 9.384e20 kg, obliquity 4°)",
     "status": "verified", "doi": "10.1126/science.aaf4219"},
    {"id": "park2016", "text": "Park, R. S. et al. 2016, Nature 537, 515: a partially differentiated interior for (1) Ceres deduced from its gravity field and shape (mass 938.416e18 kg)",
     "status": "verified", "doi": "10.1038/nature18955"},
    {"id": "ciarniello2017", "text": "Ciarniello, M. et al. 2017, A&A 598, A130: spectrophotometric properties of dwarf planet Ceres from the VIR spectrometer on board the Dawn mission (geometric albedo 0.094 ± 0.007 at 0.55 µm)",
     "status": "verified", "doi": "10.1051/0004-6361/201629490"},
    {"id": "li2016", "text": "Li, J.-Y. et al. 2016, ApJL 817, L22: surface albedo and spectral variability of Ceres (0.034 ± 0.001 for the Ceres average, Dawn FC clear filter)",
     "status": "verified", "doi": "10.3847/2041-8205/817/2/L22"},
    {"id": "trujillo2001", "text": "Trujillo, C. A., Jewitt, D. C. and Luu, J. X. 2001, AJ 122, 457: properties of the trans-Neptunian belt, statistics from the Canada-France-Hawaii Telescope survey (an outer edge to the classical belt at 50 AU)",
     "status": "verified", "doi": "10.1086/321117"},
    {"id": "nssdca-saturn-rings", "text": "Williams, D. R., NASA NSSDCA Saturnian rings fact sheet (last updated 19 April 2022; read 23 Nov 2026)",
     "status": "verified", "url": "https://nssdc.gsfc.nasa.gov/planetary/factsheet/satringfact.html"},
    {"id": "nssdca-jupiter-rings", "text": "Williams, D. R., NASA NSSDCA Jovian rings fact sheet (last updated 14 October 2015; read 23 Nov 2026)",
     "status": "verified", "url": "https://nssdc.gsfc.nasa.gov/planetary/factsheet/jupringfact.html"},
    {"id": "nssdca-uranus-rings", "text": "Williams, D. R., NASA NSSDCA Uranian rings fact sheet (last updated 14 October 2015; read 23 Nov 2026)",
     "status": "verified", "url": "https://nssdc.gsfc.nasa.gov/planetary/factsheet/uranringfact.html"},
    {"id": "nssdca-neptune-rings", "text": "Williams, D. R., NASA NSSDCA Neptunian rings fact sheet (last updated 14 October 2015; read 23 Nov 2026)",
     "status": "verified", "url": "https://nssdc.gsfc.nasa.gov/planetary/factsheet/nepringfact.html"},
    {"id": "kaib-volk2022", "text": "Kaib, N. A. and Volk, K. 2022, Dynamical population of comet reservoirs, arXiv:2206.00010 (the Galactic tide sets the Oort cloud's outer limit near 1 to 2 × 10^5 au)",
     "status": "verified", "url": "https://arxiv.org/abs/2206.00010"},
]


# Comet Halley (track SB5). What is measured, and nothing that says what it does: when its ice wakes and what follows is
# the comet chain's to work out.
SOURCES += [
    {"id": "lamy2004", "text": "Lamy, P. L., Toth, I., Fernandez, Y. R. and Weaver, H. A. 2004, in Comets II, 223: the sizes, shapes, albedos, and colors of cometary nuclei (1P/Halley: effective radius about 5.5 km, geometric albedo 0.04)",
     "status": "unverified", "url": "https://arxiv.org/abs/astro-ph/0409402"},
    {"id": "rickman1989", "text": "Rickman, H. 1989, Advances in Space Research 9, 59: the nucleus of comet Halley, surface structure, mean density, gas and dust production (mass about 2.2e14 kg, from the push of its own gas)",
     "status": "unverified", "doi": "10.1016/0273-1177(89)90241-X"},
    {"id": "krankowsky1986", "text": "Krankowsky, D. et al. 1986, Nature 321, 326: in situ gas and ion measurements at comet Halley (Giotto: water at least 80 percent of the gas by volume, carbon dioxide about 3.5 percent of the water)",
     "status": "unverified", "doi": "10.1038/321326a0"},
    {"id": "eberhardt1987", "text": "Eberhardt, P. et al. 1987, A&A 187, 481: the CO and N2 abundance in comet P/Halley (carbon monoxide up to about 15 percent of the water, much of it let go by grains in the coma)",
     "status": "unverified", "url": "https://ui.adsabs.harvard.edu/abs/1987A&A...187..481E"},
    {"id": "lis2019", "text": "Lis, D. C. et al. 2019, A&A 625, L5: terrestrial deuterium-to-hydrogen ratio in water in hyperactive comets (the table of active fractions: 1P/Halley 0.33 +/- 0.10)",
     "status": "verified", "doi": "10.1051/0004-6361/201935554"},
    {"id": "jpl-halley", "text": "JPL Small-Body Database and Horizons, 1P/Halley, as quoted by Wikipedia's article on the comet (read 1 Jan 2027): epoch JD 2474040.5, q 0.59278 au, i 161.96, node 59.396, argument of perihelion 112.05 degrees; perihelion on 9 February 1986 and 28 July 2061",
     "status": "unverified", "url": "https://en.wikipedia.org/wiki/Halley%27s_Comet"},
]


def val(v, unit, src, **kw):
    out = {"v": v, "unit": unit, "src": src}
    out.update(kw)
    return out


SUN_AGE = {"system.age_gyr": val(4.56730, "Gyr", "connelly2012", note="age of the first solids (CAIs), 4567.30 ± 0.16 Myr")}

BODIES = [
    {"id": "ceres", "name": "Ceres", "kind": "dwarf_planet", "host": "sun", "values": {
        "body.mass": val(9.384e20, "kg", "russell2016", also="park2016: 9.38416e20"),
        "body.radius": val(469.7e3, "m", "russell2016", note="geometric mean radius"),
        "orbit.semi_major_axis": val(2.768 * AU, "m", "nssdca-asteroid", note="2.768 AU as printed"),
        "orbit.eccentricity": val(0.0758, "1", "nssdca-asteroid"),
        "body.rotation_period": val(9.074 * HOUR, "s", "nssdca-asteroid"),
        "body.obliquity": val(4.0, "deg", "russell2016"),
        "body.albedo_geometric": val(0.094, "1", "ciarniello2017", note="at 0.55 µm"),
        "body.albedo": val(0.034, "1", "li2016", check="unverified",
                           note="the paper's Ceres average in the clear filter; whether it is a Bond albedo was not confirmed from the text"),
    }},
]


# Halley's orbit is one ellipse that stands at its closest to the Sun on both dates it is known to: 9.46 February 1986
# and 28 July 2061. The planets change it a little each time round, which one ellipse leaves out (fudge SB-one-orbit).
_HALLEY_1986, _HALLEY_2061, _J2000 = 2446470.96, 2474034.0, 2451545.0
_HALLEY_A = ((_HALLEY_2061 - _HALLEY_1986) / 365.25636) ** (2 / 3)
_HALLEY_FIT = "one ellipse through both perihelia, 9 February 1986 and 28 July 2061"
BODIES.append({"id": "halley", "name": "Halley's Comet", "kind": "comet", "host": "sun", "values": {
    "body.mass": val(2.2e14, "kg", "rickman1989", note="2.2e14 kg, give or take 0.9e14"),
    "body.radius": val(5.5e3, "m", "lamy2004", note="the sphere of the same volume; it is 15 km long and 7 to 8 km across"),
    "body.albedo_geometric": val(0.04, "1", "lamy2004"),
    "body.rotation_period": val(52.8 * HOUR, "s", "jpl-halley", check="unverified", note="about 2.2 days; it tumbles, which one period leaves out"),
    "makeup.ice": val(0.25, "1", "lis2019", check="unverified", grade="estimate",
                      note="an estimate: comets carry more dust than ice, two to four times by mass; no one has weighed Halley's"),
    "makeup.ices.h2o": val(0.797, "1", "krankowsky1986", note="of its ice, by mass: 100 water to 3.5 carbon dioxide to 11 carbon monoxide, by molecules"),
    "makeup.ices.co2": val(0.068, "1", "krankowsky1986", note="of its ice, by mass"),
    "makeup.ices.co": val(0.135, "1", "eberhardt1987", note="of its ice, by mass; part of it is let go by grains in the coma"),
    "body.active_fraction": val(0.33, "1", "lis2019", note="0.33 +/- 0.10: the water it gives off over what its whole surface could, grains in the coma included"),
    "orbit.semi_major_axis": val(round(_HALLEY_A, 5) * AU, "m", "jpl-halley", note=_HALLEY_FIT),
    "orbit.eccentricity": val(round(1 - 0.59278 / _HALLEY_A, 6), "1", "jpl-halley", note="from its closest distance, 0.59278 au"),
    "orbit.inclination": val(161.96, "deg", "jpl-halley", note="above 90 degrees: it goes round the other way from the planets"),
    "orbit.ascending_node": val(59.396, "deg", "jpl-halley"),
    "orbit.argument_of_periapsis": val(112.05, "deg", "jpl-halley"),
    "orbit.mean_anomaly_at_epoch": val(0.0, "deg", "jpl-halley", note="at its closest to the Sun at the epoch"),
    "orbit.epoch_from_present": val(round((_HALLEY_1986 - _J2000) * 86400.0), "s", "jpl-halley",
                                    note="its perihelion of 9.46 February 1986, in seconds after J2000.0 (the universe's present for the real Sol)"),
}})


KM = 1e3
# The giants' main rings as regions hosted by their planet, as the NSSDCA ring
# sheets print them (read 23 Nov 2026). Radii from the planet's centre in km.
# optical_depth is the printed optical depth (the sheets do not say "normal");
# where a range is printed, optical_depth is its middle and optical_depth_range
# the range. albedo is the particles' albedo as printed; the sheets do not say
# which kind. No colour is printed: the renderer uses the planet's.
# Rings printed at one radius with a width are given radius +- half the width.
# Saturn's F ring prints a radius (139,826 km) but no width, so it is left out.
def _ring(rid, name, host, inner_km, outer_km, tau, albedo, src, note, grade="measured"):
    r = {"id": rid, "name": name, "host": host, "kind": "ring", "inner_m": inner_km * KM, "outer_m": outer_km * KM,
         "src": src, "grade": grade, "note": note}
    if isinstance(tau, tuple):
        r["optical_depth"], r["optical_depth_range"] = (tau[0] + tau[1]) / 2, list(tau)
    else:
        r["optical_depth"] = tau
    if albedo is not None:
        if isinstance(albedo, tuple):
            r["albedo"], r["albedo_range"] = (albedo[0] + albedo[1]) / 2, list(albedo)
        else:
            r["albedo"] = albedo
    return r


RINGS = [
    _ring("saturn-d", "Saturn's D ring", "saturn", 66900, 74510, 1e-5, None, "nssdca-saturn-rings", "optical depth printed as 10-5; no albedo printed"),
    _ring("saturn-c", "Saturn's C ring", "saturn", 74658, 91975, (0.05, 0.35), (0.12, 0.30), "nssdca-saturn-rings", "albedo 0.12 to 0.30 at the inner edge, 0.2 at the outer; thickness 5 m"),
    _ring("saturn-b", "Saturn's B ring", "saturn", 91975, 117507, (0.4, 2.5), (0.4, 0.6), "nssdca-saturn-rings", "thickness 5 to 10 m"),
    _ring("saturn-cassini", "Cassini Division", "saturn", 117507, 122340, (0.0, 0.1), (0.2, 0.4), "nssdca-saturn-rings",
          "edges taken as the B ring's outer and the A ring's inner edge (the sheet prints no radius on this row); thickness 20 m"),
    _ring("saturn-a", "Saturn's A ring", "saturn", 122340, 136780, (0.4, 1.0), (0.4, 0.6), "nssdca-saturn-rings", "thickness 10 to 30 m"),
    _ring("jupiter-main", "Jupiter's main ring", "jupiter", 123000, 128940, 5e-6, 0.015, "nssdca-jupiter-rings", "albedo printed as ~0.015; thickness under about 100 km"),
    _ring("uranus-epsilon", "Uranus's epsilon ring", "uranus", 51149 - 29, 51149 + 29, (0.5, 2.3), 0.018, "nssdca-uranus-rings",
          "radius 51,149 km, width 20 to 96 km (eccentric, e = 0.0079): drawn at the middle width, 58 km; albedo printed as ~18 x 10-3"),
    _ring("neptune-le-verrier", "Neptune's Le Verrier ring", "neptune", 53200 - 50, 53200 + 50, 0.01, 0.015, "nssdca-neptune-rings",
          "radius ~53,200 km, width printed as under 100 km: drawn at 100 km, an upper bound; albedo ~15 x 10-3"),
    _ring("neptune-adams", "Neptune's Adams ring", "neptune", 62933 - 7.5, 62933 + 7.5, (0.01, 0.1), 0.015, "nssdca-neptune-rings",
          "radius 62,933 km, width ~15 km; its arcs (Courage, Liberte, Egalite, Fraternite) reach optical depth 0.12; albedo ~15 x 10-3"),
]


def regions(bodies):
    aj = bodies["jupiter"]["values"]["orbit.semi_major_axis"]["v"]
    an = bodies["neptune"]["values"]["orbit.semi_major_axis"]["v"]
    return [
        {"id": "main-belt", "name": "Main asteroid belt", "host": "sun",
         "inner_m": aj * (1 / 4) ** (2 / 3), "outer_m": aj * (1 / 2) ** (2 / 3),
         "src": "nssdca-jupiter", "grade": "convention",
         "note": "edges at the 4:1 and 2:1 mean-motion resonances with Jupiter (the outer Kirkwood gaps), worked out from Jupiter's semi-major axis by Kepler's third law, a = a_J (p/q)^(2/3)"},
        {"id": "kuiper-belt", "name": "Kuiper belt", "host": "sun",
         "inner_m": an, "outer_m": 50 * AU, "src": "trujillo2001", "grade": "measured",
         "note": "inner edge at Neptune's orbit (convention, from nssdca-neptune); outer edge of the classical belt at 50 AU"},
        {"id": "oort-cloud", "name": "Oort cloud", "host": "sun",
         "inner_m": 5000 * AU, "outer_m": 1e5 * AU, "src": "kaib-volk2022", "grade": "estimate", "check": "unverified",
         "note": "outer limit set by the Galactic tide at 1 to 2 × 10^5 au (quoted); the inner edge near 5,000 au for bodies scattered by Uranus and Neptune was read in paraphrase, not quoted. A sphere (ruling)."},
    ] + RINGS
