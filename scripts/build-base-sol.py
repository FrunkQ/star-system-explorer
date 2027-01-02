#!/usr/bin/env python3
"""The catalogued Solar System: packs/base-sol/pack.json.

Sol as measured, for the start sheet's "Open the Solar System" door and any
reader that needs real Sol bodies. These are body facts, not the master data
sheet's reference objects: the sheet's Sun is a yardstick for units, this Sun
is a star in a system. A check proves the two agree on the Sun's nominal
values, so neither can drift.

Every value is read from the source beside it. NSSDCA fact sheet numbers are
copied as printed (22 Nov 2026) and turned into SI here. Values worked out
from others say how. Field names are the kernel's (body.*, orbit.*, star.*).
Python standard library only; deterministic.

  scripts/build-base-sol.py          write the pack
  scripts/build-base-sol.py --check  exit 1 if the pack is stale or disagrees
                                     with packs/base-reference
"""
import datetime
import json
import math
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "packs", "base-sol", "pack.json")
SHEET = os.path.join(ROOT, "packs", "base-reference", "pack.json")

NS = "https://nssdc.gsfc.nasa.gov/planetary/factsheet/%sfact.html"
HOUR = 3600.0

SOURCES = [
    {"id": "nssdca-%s" % n, "text": "Williams, D. R., NASA NSSDCA %s Fact Sheet (read 22 Nov 2026)" % t,
     "status": "verified", "url": NS % n}
    for n, t in [("sun", "Sun"), ("mercury", "Mercury"), ("venus", "Venus"), ("earth", "Earth"), ("moon", "Moon"),
                 ("mars", "Mars"), ("jupiter", "Jupiter"), ("saturn", "Saturn"), ("uranus", "Uranus"),
                 ("neptune", "Neptune"), ("pluto", "Pluto"), ("asteroid", "Asteroid")]
] + [
    {"id": "nssdca-%s" % n, "text": "Williams, D. R., NASA NSSDCA %s (read 24 Nov 2026)" % t,
     "status": "verified", "url": "https://nssdc.gsfc.nasa.gov/planetary/factsheet/%s.html" % page}
    for n, t, page in [("jovian-sats", "Jovian Satellite Fact Sheet", "joviansatfact"),
                       ("saturnian-sats", "Saturnian Satellite Fact Sheet", "saturniansatfact"),
                       ("neptunian-sats", "Neptunian Satellite Fact Sheet", "neptuniansatfact"),
                       ("uranian-sats", "Uranian Satellite Fact Sheet", "uraniansatfact")]
] + [
    {"id": "iau2015b3", "text": "Prša, A. et al. 2016, AJ 152, 41: Nominal values for selected solar and planetary quantities, IAU 2015 Resolution B3",
     "status": "verified", "doi": "10.3847/0004-6256/152/2/41"},
    {"id": "hipparcos1997", "text": "ESA 1997, The Hipparcos and Tycho Catalogues, ESA SP-1200, vol. 1, sec. 1.5.3: the ICRS to galactic matrix A_G",
     "status": "verified", "url": "https://www.cosmos.esa.int/documents/532822/552851/vol1_all.pdf"},
    {"id": "hilton2006", "text": "Hilton, J. L. et al. 2006, Celest. Mech. Dyn. Astron. 94, 351: Report of the IAU Division I Working Group on Precession and the Ecliptic (obliquity at J2000, 84381.406 arcsec)",
     "status": "verified", "doi": "10.1007/s10569-006-0001-2"},
    {"id": "charette-smith2010", "text": "Charette, M. A. and Smith, W. H. F. 2010, Oceanography 23(2), 112: The volume of Earth's ocean (1.335e9 km3, the size of one Earth ocean as the kernel counts it; Earth holds 1 by definition)",
     "status": "unverified", "doi": "10.5670/oceanog.2010.51"},
]

# ICRS to galactic (Hipparcos A_G, rows are galactic x, y, z) and the J2000
# obliquity: the Sol fixture's elements are J2000 ecliptic, so its frame in
# the galaxy is the ecliptic pole and the equinox turned into l and b.
A_G = [(-0.0548755604, -0.8734370902, -0.4838350155),
       (+0.4941094279, -0.4448296300, +0.7469822445),
       (-0.8676661490, -0.1980763734, +0.4559837762)]
OBLIQUITY_ARCSEC = 84381.406


def galactic(v):
    g = [sum(r[i] * v[i] for i in range(3)) for r in A_G]
    l = math.degrees(math.atan2(g[1], g[0])) % 360.0
    return round(l, 4), round(math.degrees(math.asin(g[2])), 4)


def sun_frame():
    e = math.radians(OBLIQUITY_ARCSEC / 3600.0)
    pl, pb = galactic((0.0, -math.sin(e), math.cos(e)))
    zl, zb = galactic((1.0, 0.0, 0.0))
    note = "J2000 ecliptic %s in galactic coordinates, from the obliquity (hilton2006) and A_G"
    return {
        "system.frame.pole_l": val(pl, "deg", "hipparcos1997", note=note % "north pole"),
        "system.frame.pole_b": val(pb, "deg", "hipparcos1997", note=note % "north pole"),
        "system.frame.zero_l": val(zl, "deg", "hipparcos1997", note=note % "equinox (longitude zero)"),
        "system.frame.zero_b": val(zb, "deg", "hipparcos1997", note=note % "equinox (longitude zero)"),
    }

# name, id, kind, host, mass (1e24 kg), mean radius (km), a (1e6 km), e,
# sidereal rotation (h, as printed: negative = retrograde), Bond albedo,
# geometric albedo, obliquity to orbit (deg). From the NSSDCA sheet named.
PLANETS = [
    ("Mercury", "mercury", "planet", "sun", 0.33010, 2439.7, 57.909, 0.2056, 1407.6, 0.068, 0.142, 0.034),
    ("Venus", "venus", "planet", "sun", 4.8673, 6051.8, 108.210, 0.0068, -5832.6, 0.77, 0.689, 177.36),
    ("Earth", "earth", "planet", "sun", 5.9722, 6371.000, 149.598, 0.0167, 23.9345, 0.294, 0.434, 23.44),
    ("Moon", "moon", "moon", "earth", 0.07346, 1737.4, 0.3844, 0.0549, 655.720, 0.11, 0.12, 6.68),
    ("Mars", "mars", "planet", "sun", 0.64169, 3389.5, 227.956, 0.0935, 24.6229, 0.250, 0.170, 25.19),
    ("Jupiter", "jupiter", "planet", "sun", 1898.13, 69911, 778.479, 0.0487, 9.9250, 0.343, 0.538, 3.13),
    ("Saturn", "saturn", "planet", "sun", 568.32, 58232, 1432.041, 0.0520, 10.656, 0.342, 0.499, 26.73),
    ("Uranus", "uranus", "planet", "sun", 86.811, 25362, 2867.043, 0.0469, -17.24, 0.300, 0.488, 97.77),
    ("Neptune", "neptune", "planet", "sun", 102.409, 24622, 4514.953, 0.0097, 16.11, 0.290, 0.442, 28.32),
    ("Pluto", "pluto", "dwarf_planet", "sun", 0.01303, 1188, 5869.656, 0.2444, -153.2928, 0.72, 0.52, 119.51),
]
# The large moons and Charon (barycentre always: Pluto and Charon go round a
# point outside Pluto, Alex 24 Nov 2026). name, id, host, mass (kg), radius
# (km), a (km), e, inclination to the host's equator or orbit (deg; Triton's
# is retrograde), geometric albedo, Bond albedo or None, source. All
# synchronous: rotation equals the orbit, so none is kept here. Phobos and
# Deimos are printed with the Mars sheet (mass 1e15 kg, axis radii: the radius
# is the mean of the three), Charon with the Pluto sheet (mean distance).
MOONS = [
    ("Phobos", "phobos", "mars", 10.6e15, (13.0 + 11.4 + 9.1) / 3, 9378, 0.0151, 1.08, 0.07, None, "nssdca-mars"),
    ("Deimos", "deimos", "mars", 2.4e15, (7.8 + 6.0 + 5.1) / 3, 23459, 0.0005, 1.79, 0.08, None, "nssdca-mars"),
    ("Io", "io", "jupiter", 893.2e20, 1821.5, 421.8e3, 0.004, 0.04, 0.62, None, "nssdca-jovian-sats"),
    ("Europa", "europa", "jupiter", 480.0e20, 1560.8, 671.1e3, 0.009, 0.47, 0.68, None, "nssdca-jovian-sats"),
    ("Ganymede", "ganymede", "jupiter", 1481.9e20, 2631.2, 1070.4e3, 0.001, 0.18, 0.44, None, "nssdca-jovian-sats"),
    ("Callisto", "callisto", "jupiter", 1075.9e20, 2410.3, 1882.7e3, 0.007, 0.19, 0.19, None, "nssdca-jovian-sats"),
    # Saturn's other major moons and Uranus's five (read 24 Nov 2026; asked
    # for so Enceladus's plumes and the icy moons show in True). Radii are
    # the mean of the three printed axes where three are printed. Iapetus's
    # albedo is printed two-toned (0.05 / 0.5), so none is kept here.
    ("Mimas", "mimas", "saturn", 0.379e20, (208 + 197 + 191) / 3, 185.52e3, 0.0202, 1.53, 0.6, None, "nssdca-saturnian-sats"),
    ("Enceladus", "enceladus", "saturn", 1.08e20, (257 + 251 + 248) / 3, 238.02e3, 0.0045, 0.00, 1.0, None, "nssdca-saturnian-sats"),
    ("Tethys", "tethys", "saturn", 6.18e20, (538 + 528 + 526) / 3, 294.66e3, 0.0000, 1.86, 0.8, None, "nssdca-saturnian-sats"),
    ("Dione", "dione", "saturn", 11.0e20, (563 + 561 + 560) / 3, 377.40e3, 0.0022, 0.02, 0.7, None, "nssdca-saturnian-sats"),
    ("Rhea", "rhea", "saturn", 23.1e20, (765 + 763 + 762) / 3, 527.04e3, 0.0010, 0.35, 0.7, None, "nssdca-saturnian-sats"),
    ("Iapetus", "iapetus", "saturn", 18.1e20, (746 + 746 + 712) / 3, 3560.85e3, 0.0283, 14.72, None, None, "nssdca-saturnian-sats"),
    ("Miranda", "miranda", "uranus", 0.66e20, (240 + 234.2 + 232.9) / 3, 129.90e3, 0.0013, 4.34, 0.32, None, "nssdca-uranian-sats"),
    ("Ariel", "ariel", "uranus", 12.9e20, (581.1 + 577.9 + 577.7) / 3, 190.90e3, 0.0012, 0.04, 0.39, None, "nssdca-uranian-sats"),
    ("Umbriel", "umbriel", "uranus", 12.2e20, 584.7, 266.00e3, 0.0039, 0.13, 0.21, None, "nssdca-uranian-sats"),
    ("Titania", "titania", "uranus", 34.2e20, 788.9, 436.30e3, 0.0011, 0.08, 0.27, None, "nssdca-uranian-sats"),
    ("Oberon", "oberon", "uranus", 28.8e20, 761.4, 583.50e3, 0.0014, 0.07, 0.23, None, "nssdca-uranian-sats"),
    ("Titan", "titan", "saturn", 1345.5e20, 2575, 1221.87e3, 0.0292, 0.33, 0.22, None, "nssdca-saturnian-sats"),
    # Saturn's small inner moons (read 26 Nov 2026, sheet last updated 22 Jul
    # 2025; asked for by the ring structure work so Pan and Daphnis open the
    # Encke and Keeler gaps and the shepherds and co-orbitals sculpt the
    # rings). Radii are the mean of the three printed axis radii. Daphnis
    # prints no albedo. Epimetheus and Janus are the co-orbital pair.
    # Listed after Titan so the moon slots already in use (Titan is Saturn's
    # slot 6) keep their addresses.
    ("Pan", "pan", "saturn", 0.00005e20, (17 + 16 + 10) / 3, 133.583e3, 0.000, 0.0, 0.5, None, "nssdca-saturnian-sats"),
    ("Daphnis", "daphnis", "saturn", 0.000001e20, (4.3 + 4.1 + 3.2) / 3, 136.500e3, 0.000, 0.0, None, None, "nssdca-saturnian-sats"),
    ("Atlas", "atlas", "saturn", 0.00007e20, (20 + 18 + 9) / 3, 137.670e3, 0.000, 0.3, 0.8, None, "nssdca-saturnian-sats"),
    ("Prometheus", "prometheus", "saturn", 0.0016e20, (68 + 40 + 30) / 3, 139.353e3, 0.00204, 0.0, 0.5, None, "nssdca-saturnian-sats"),
    ("Pandora", "pandora", "saturn", 0.0014e20, (52 + 41 + 32) / 3, 141.700e3, 0.0042, 0.0, 0.7, None, "nssdca-saturnian-sats"),
    ("Epimetheus", "epimetheus", "saturn", 0.0053e20, (65 + 57 + 53) / 3, 151.422e3, 0.009, 0.34, 0.8, None, "nssdca-saturnian-sats"),
    ("Janus", "janus", "saturn", 0.0190e20, (102 + 93 + 76) / 3, 151.472e3, 0.007, 0.14, 0.9, None, "nssdca-saturnian-sats"),
    ("Triton", "triton", "neptune", 214e20, 1353.4, 354.76e3, 0.000016, 157.345, 0.72, None, "nssdca-neptunian-sats"),
    ("Charon", "charon", "pluto", 1.586e21, 606, 19596, 0.0, 0.00005, 0.42, 0.25, "nssdca-pluto"),
    # Round Pluto and Charon (the sheet's distances are barycentric, which
    # the Jacobi hierarchy reads as round the pair: they lie outside Charon).
    # No mass, eccentricity or lean is printed; the radius is half the mean
    # diameter (the mean of three axes where three are printed).
    ("Styx", "styx", "pluto", None, 10.5 / 2, 42413, None, None, 0.65, None, "nssdca-pluto"),
    ("Nix", "nix", "pluto", None, (48.4 + 33.8 + 31.4) / 6, 48690, None, None, 0.56, None, "nssdca-pluto"),
    ("Kerberos", "kerberos", "pluto", None, (19 + 10 + 9) / 6, 57750, None, None, 0.56, None, "nssdca-pluto"),
    ("Hydra", "hydra", "pluto", None, (62.0 + 36.5 + 29.3) / 6, 64721, None, None, 0.83, None, "nssdca-pluto"),
    # Saturn's largest outer moon, on a backward orbit: the dust knocked off
    # it and its neighbours darkens Iapetus (IF1). Last, so no slot moves.
    ("Phoebe", "phoebe", "saturn", 8.3123e18, 106.4, 12929.4e3, 0.164, 151.64, 0.0856, 0.023, "jacobson2022"),
]
MOON_NOTES = {
    "phobos": "radius: the mean of the three axis radii printed; a is the mean distance from the centre of Mars",
    "deimos": "radius: the mean of the three axis radii printed; a is the mean distance from the centre of Mars",
    "pan": "radius: the mean of the three axis radii printed; orbits in the Encke gap",
    "daphnis": "radius: the mean of the three axis radii printed; orbits in the Keeler gap; no albedo printed",
    "atlas": "radius: the mean of the three axis radii printed",
    "prometheus": "radius: the mean of the three axis radii printed; inner shepherd of the F ring",
    "pandora": "radius: the mean of the three axis radii printed; outer shepherd of the F ring",
    "epimetheus": "radius: the mean of the three axis radii printed; co-orbital with Janus, the two swap orbits every four years",
    "janus": "radius: the mean of the three axis radii printed; co-orbital with Epimetheus, the two swap orbits every four years",
    "triton": "retrograde orbit (inclination over 90 degrees)",
    "charon": "a is the mean distance from Pluto; radius is equatorial; the pair goes round a point outside Pluto",
    "styx": "a is barycentric (round Pluto and Charon); no mass printed",
    "nix": "a is barycentric (round Pluto and Charon); no mass printed",
    "kerberos": "a is barycentric (round Pluto and Charon); no mass printed",
    "phoebe": "retrograde orbit (inclination over 90 degrees, to Saturn's equator); the radius is the mean of a shape 219 by 219 by 202 km",
    "hydra": "a is barycentric (round Pluto and Charon); no mass printed",
}


# Pluto's small moons spin fast and lie nearly on their sides: days to a turn, and degrees from the orbit's pole, from
# New Horizons (Weaver et al. 2016, table 1; the tilt is the angle between its pole and that of Pluto's equator).
PLUTO_SPINS = {"styx": (3.24, 82.8), "nix": (1.829, 131.4), "kerberos": (5.31, 95.6), "hydra": (0.4295, 117.7)}


def moon_row(name, pid, host, mass, r_km, a_km, e, inc, geo, bond, src):
    values = {
        "body.mass": val(mass, "kg", src),
        "body.radius": val(round(r_km, 4) * 1e3, "m", src),
        "orbit.semi_major_axis": val(a_km * 1e3, "m", src),
        "orbit.eccentricity": val(e, "1", src),
        "orbit.inclination": val(inc, "deg", src),
        "body.albedo_geometric": val(geo, "1", src),
    }
    values = {k: v for k, v in values.items() if v["v"] is not None}
    if bond is not None:
        values["body.albedo"] = val(bond, "1", src, note="Bond albedo")
    values.update(MOON_SURFACE.get(pid, {}))
    values.update(tide_facts(pid))
    if pid in PLUTO_SPINS:
        days, tilt = PLUTO_SPINS[pid]
        values["body.rotation_period"] = val(days * 24 * HOUR, "s", "weaver2016", note="sidereal, from its changing brightness")
        values["body.obliquity"] = val(tilt, "deg", "weaver2016", note="to its orbit, from the spin pole printed in the paper's table and the pole of Pluto's equator (RA 132.993, Dec -6.163); good to 10 degrees")
    row = {"id": pid, "name": name, "kind": "moon", "host": host, "values": values}
    if pid in MOON_NOTES:
        row["note"] = MOON_NOTES[pid]
    return row


NOTES = {
    "jupiter": "rotation in System III (1965.0)",
    "saturn": "rotation in Saturnian System III",
    "uranus": "rotation from Voyager 2 radio science (magnetic coordinates)",
    "neptune": "rotation from Voyager 2 radio science (magnetic coordinates)",
    "moon": "semi-major axis about Earth",
}


def val(v, unit, src, **kw):
    out = {"v": v, "unit": unit, "src": src}
    out.update(kw)
    return out


# Moons' measured surfaces, where a probe has stood on one. Titan: Huygens
# landed on 14 Jan 2005 and its HASI read 93.65 +/- 0.25 K and 1467 +/- 1 hPa
# at the surface (Fulchignoni et al. 2005, abstract read 26 Nov 2026). Its
# air is nitrogen with methane (Niemann et al. 2005, abstract read 26 Nov
# 2026); the 5.65% methane near the surface is the data sheet's figure from
# the same paper, not yet re-read against it, so the shares are unverified.
TITAN_CH4 = 0.0565
MOON_SURFACE = {
    "phoebe": {
        "body.radius": val(106400.0, "m", "rambaux2020", note="mean radius, 106.4 +/- 0.5 km"),
        "orbit.inclination": val(151.64, "deg", "cottereau2010", note="to Saturn's equator; over 90 means retrograde"),
        "body.rotation_period": val(round(9.27365 * 3600.0, 1), "s", "gomesjunior2020", note="sidereal, 9.27365 h: it does not keep one face to Saturn"),
        "body.albedo_geometric": val(0.0856, "1", "miller2011"),
        "body.albedo": val(0.023, "1", "buratti2008", note="Bond albedo"),
    },
    "titan": {
        "planet.surface_temperature": val(93.65, "K", "fulchignoni2005", note="at the Huygens landing site"),
        "atmosphere.surface_pressure": val(146700.0, "Pa", "fulchignoni2005", note="at the Huygens landing site"),
        "atmosphere.main": val("n2", "substance", "niemann2005", note="nitrogen with methane, by volume"),
        "atmosphere.composition.n2": val(round(1.0 - TITAN_CH4, 6), "1", "niemann2005", check="unverified",
                                         note="by volume near the surface; argon and trace organics left out"),
        "atmosphere.composition.ch4": val(TITAN_CH4, "1", "niemann2005", check="unverified",
                                          note="by volume near the surface (GCMS)"),
    },
    # Triton (PQ10b): Voyager 2's radio occultation re-read with the 2017
    # stellar occultation gives 14.1 +/- 0.4 microbar at the surface,
    # nitrogen in vapour-pressure equilibrium with its ice (Marques Oliveira
    # et al. 2022, abstract and introduction read 3 Dec 2026); methane about
    # 1e-4 by volume (Tyler et al. 1989, abstract read 3 Dec 2026). Carbon
    # monoxide (a few 1e-4, Lellouch et al. 2010) is left out: not read.
    "triton": {
        "planet.surface_temperature": val(38.0, "K", "tyler1989", note="the ice's temperature for vapour-pressure equilibrium, Voyager 2 (1989)"),
        "atmosphere.surface_pressure": val(1.41, "Pa", "marquesoliveira2022", note="14.1 +/- 0.4 microbar (2017), back at the 1989 Voyager value"),
        "atmosphere.main": val("n2", "substance", "marquesoliveira2022", note="nitrogen with a trace of methane, by volume"),
        "atmosphere.composition.n2": val(0.9999, "1", "tyler1989", note="by volume; carbon monoxide left out (not read)"),
        "atmosphere.composition.ch4": val(1e-4, "1", "tyler1989", note="about 1e-4 by volume, at the vapour-pressure equilibrium with the ice"),
        "surface.ground_age": val(1.0e7 * 31557600.0, "s", "schenkzahnle2007", note="under 50 million years everywhere and probably under 10 million: it has hardly any craters"),
    },
}
MOON_SURFACE_SOURCES = [
    {"id": "schenkzahnle2007", "text": "Schenk, P. M. and Zahnle, K. 2007, Icarus 192, 135: on the negligible surface age of Triton",
     "status": "exists", "doi": "10.1016/j.icarus.2007.07.004"},
    {"id": "jacobson2022", "text": "Jacobson, R. A. 2022, AJ 164, 199: the orbits of the main Saturnian satellites, the Saturnian system gravity field, and the orientation of Saturn's pole (Phoebe's orbit and mass; figures read through Wikipedia's table, 1 Jan 2027)",
     "status": "unverified", "doi": "10.3847/1538-3881/ac90c9"},
    {"id": "rambaux2020", "text": "Rambaux, N. and Castillo-Rogez, J. C. 2020, A&A 643, L10: Phoebe's differentiated interior from refined shape analysis (mean radius; read through Wikipedia's table, 1 Jan 2027)",
     "status": "unverified", "doi": "10.1051/0004-6361/202039189"},
    {"id": "cottereau2010", "text": "Cottereau, L. et al. 2010, A&A 523, A87: a precise modeling of Phoebe's rotation (orbit to Saturn's equator; read through Wikipedia's table, 1 Jan 2027)",
     "status": "unverified", "doi": "10.1051/0004-6361/201015296"},
    {"id": "gomesjunior2020", "text": "Gomes-Junior, A. R. et al. 2020, MNRAS 492, 770: the first observed stellar occultations by the irregular satellite Phoebe and improved rotational period (read through Wikipedia's table, 1 Jan 2027)",
     "status": "unverified", "doi": "10.1093/mnras/stz3463"},
    {"id": "miller2011", "text": "Miller, C. et al. 2011, Icarus 212, 819: comparing Phoebe's 2005 opposition surge in four visible light filters (read through Wikipedia's table, 1 Jan 2027)",
     "status": "unverified", "doi": "10.1016/j.icarus.2010.12.024"},
    {"id": "buratti2008", "text": "Buratti, B. J. et al. 2008, Icarus 193, 309: infrared photometry of Phoebe from the Cassini Visual Infrared Mapping Spectrometer (Bond albedo; read through Wikipedia's table, 1 Jan 2027)",
     "status": "unverified", "doi": "10.1016/j.icarus.2007.09.014"},
    {"id": "ashton2021", "text": "Ashton, E., Gladman, B. and Beaudoin, M. 2021, PSJ 2, 158: evidence for a recent collision in Saturn's irregular moon population (150 +/- 30 moons at least 2.8 km across; abstract read 1 Jan 2027)",
     "status": "verified", "doi": "10.3847/PSJ/ac0979"},
    {"id": "marquesoliveira2022", "text": "Marques Oliveira, J. et al. 2022, A&A 659, A136: Triton's atmosphere from the 5 October 2017 stellar occultation (surface 14.1 +/- 0.4 microbar; Voyager 2 radio occultation re-analysed to agree)",
     "status": "verified", "doi": "10.1051/0004-6361/202141443"},
    {"id": "tyler1989", "text": "Tyler, G. L. et al. 1989, Science 246, 1466: Voyager radio science observations of Neptune and Triton (Triton's air in vapour-pressure equilibrium with its ice near 38 K, methane mixing ratio about 1e-4)",
     "status": "verified", "doi": "10.1126/science.246.4936.1466"},
    {"id": "fulchignoni2005", "text": "Fulchignoni, M. et al. 2005, Nature 438, 785: in situ measurements of the physical characteristics of Titan's environment (surface 93.65 +/- 0.25 K, 1467 +/- 1 hPa)",
     "status": "verified", "doi": "10.1038/nature04314"},
    {"id": "niemann2005", "text": "Niemann, H. B. et al. 2005, Nature 438, 779: the abundances of constituents of Titan's atmosphere from the GCMS instrument on the Huygens probe (nitrogen and methane; methane share unverified)",
     "status": "unverified", "doi": "10.1038/nature04122"},
]


# The second zonal gravity harmonic J2, as printed (x 10^-6; read 26 Nov 2026,
# Saturn sheet last updated 18 Mar 2025; the others read 12 Dec 2026). The
# sheet names no reference radius for it. Saturn's places its rings'
# resonances; every planet's says which plane its moons keep to (MP1).
J2 = {"mercury": 50.3, "venus": 4.458, "earth": 1082.63, "mars": 1960.45, "jupiter": 14736.0, "saturn": 16298.0,
      "uranus": 3343.43, "neptune": 3411.0}
# A planet's swarm of small outer moons: how many are at least how wide, m.
# Their dust is what darkens the next large moon in (IF1).
SWARMS = {"saturn": (150.0, 2800.0, "ashton2021")}
# Which pole a hidden sea jets from, where somebody has seen (VE3).
ERUPTING = {
    "enceladus": {"surface.jets_pole": dict(v=-1.0, unit="1", src="howett2011", note="its warm cracks and their jets are round the south pole")},
}
# Earth's great eruptions since 1257 that reached the high air and whose volcano is known (VE4): when (the day, in the
# calendar of today run back), where (degrees), magma (kg) and sulphur dioxide (kg). Nothing is drawn on Earth before
# RECORDED_UNTIL, so its past holds these alone. Left out: 1458, 1809 and others that only ice remembers, with no known
# volcano; Parker 1640, Novarupta 1912 and others whose size or sulphur was not found; and Laki 1783, months of lava.
GREAT_ERUPTIONS = {
    "samalas-1257": ("1257-08-01", -8.42, 116.47, 1.0e14, 1.19e11, "toohey-sigl2017", "59.4 million tonnes of sulphur in ice cores; 40 cubic km of magma (Vidal et al. 2016); between May and October, the day is not known (Lavigne et al. 2013)", None),
    "huaynaputina-1600": ("1600-02-19", -16.61, -70.85, 2.75e13, 3.8e10, "adams2001", "11 cubic km of magma; the ice says 16 to 55 million tonnes of sulphur (Dietterich and de Silva 2010)", "unverified"),
    "tambora-1815": ("1815-04-10", -8.25, 118.0, 8.0e13, 5.6e10, "self2004", "30 to 33 cubic km of magma, 53 to 58 million tonnes of sulphur dioxide", None),
    "krakatau-1883": ("1883-08-27", -6.10, 105.42, 3.1e13, 1.87e10, "mandeville1996", "12.5 cubic km of magma; sulphur from ice cores (Toohey and Sigl 2017)", "unverified"),
    "agung-1963": ("1963-03-17", -8.34, 115.51, 1.0e12, 8.0e9, "dhomse2020", "7 to 9 million tonnes of sulphur dioxide, over two eruptions", "unverified"),
    "el-chichon-1982": ("1982-04-04", 17.36, -93.23, 1.26e12, 8.0e9, "schindlbeck-belo2024", "magnitude 5.1; 4.0 million tonnes of sulphur seen from space", None),
    "pinatubo-1991": ("1991-06-15", 15.13, 120.35, 1.26e13, 1.8e10, "toohey-sigl2017", "18 +/- 4 million tonnes of sulphur dioxide seen from space (Guo et al. 2004, as quoted there); magnitude 6.1", None),
}
RECORDED_UNTIL = "2027-01-01"
ERUPTION_SOURCES = [
    {"id": "toohey-sigl2017", "text": "Toohey, M. and Sigl, M. 2017, Earth Syst. Sci. Data 9, 809: Volcanic stratospheric sulfur injections and aerosol optical depth from 500 BCE to 1900 CE (eVolv2k)", "status": "verified", "doi": "10.5194/essd-9-809-2017"},
    {"id": "self2004", "text": "Self, S. et al. 2004, Geophys. Res. Lett. 31, L20608: Magma volume, volatile emissions, and stratospheric aerosols from the 1815 eruption of Tambora", "status": "verified", "doi": "10.1029/2004GL020925"},
    {"id": "schindlbeck-belo2024", "text": "Schindlbeck-Belo, J. C. et al. 2024, Earth Syst. Sci. Data 16, 1063: PalVol v1, volcanic stratospheric sulfur injection for the last glacial cycle", "status": "verified", "doi": "10.5194/essd-16-1063-2024"},
    {"id": "mandeville1996", "text": "Mandeville, C. W., Carey, S. and Sigurdsson, H. 1996, J. Volcanol. Geotherm. Res. 74, 243: Magma mixing, fractional crystallization and volatile degassing during the 1883 eruption of Krakatau volcano, Indonesia", "status": "verified", "doi": "10.1016/S0377-0273(96)00060-1"},
    {"id": "adams2001", "text": "Adams, N. K. et al. 2001, Bull. Volcanol. 62, 493: The physical volcanology of the 1600 eruption of Huaynaputina, southern Peru", "status": "verified", "doi": "10.1007/s004450000105"},
    {"id": "dhomse2020", "text": "Dhomse, S. S. et al. 2020, Atmos. Chem. Phys. 20, 13627: Evaluating the simulated radiative forcings, aerosol properties, and stratospheric warmings from the 1963 Mt Agung, 1982 El Chichon, and 1991 Mt Pinatubo volcanic aerosol clouds", "status": "verified", "doi": "10.5194/acp-20-13627-2020"},
]


def since_j2000(day):
    """Seconds from J2000.0, the universe's present, to noon of a day."""
    return (datetime.date.fromisoformat(day) - datetime.date(2000, 1, 1)).days * 86400


def eruption_facts():
    out = {"great_eruptions.recorded_until": val(since_j2000(RECORDED_UNTIL), "s", "toohey-sigl2017", note="Earth's great eruptions are all known up to %s, in seconds after the universe's present (J2000.0): none is drawn before it" % RECORDED_UNTIL)}
    for name, (day, lat, lon, mass, so2, src, note, check) in GREAT_ERUPTIONS.items():
        kw = {"check": check} if check else {}
        for k, v, unit in (("from_present", since_j2000(day), "s"), ("latitude", lat, "deg"), ("longitude", lon, "deg"), ("mass", mass, "kg"), ("so2_mass", so2, "kg")):
            out["great_eruption.%s.%s" % (name, k)] = val(v, unit, src, note=note, **kw)
    return out


J2_NOTE = "second zonal gravity harmonic; the sheet states no reference radius"


# Which way the orbit lies, for a world no motion series places (IC2: the
# seasons' timing reads the orbit's perihelion against the spin axis). The
# NSSDCA sheet's mean orbital elements (J2000 ecliptic, read 6 Dec 2026):
# inclination, longitude of the ascending node, longitude of perihelion.
# The argument of periapsis is the last less the node. A world with JPL
# Horizons elements (HORIZONS, below) takes its whole orbit from them instead.
ORIENT = {}

# Where a catalogued body is on its orbit at a date, for the bodies no motion
# series places: JPL Horizons osculating elements at one epoch, as printed
# (scripts/sol-horizons-elements.json, ecliptic and mean equinox of J2000).
# All six come from the one set, so the phase belongs to the orbit it is on.
# Without them the kernel draws a phase (orbits.rs), which is no place at all.
# The epoch is written as seconds after the universe's present (J2000.0 for
# the real Sol, base-sol's time.j2000_from_present_s = 0): a pack never types a
# universe date. Horizons prints TDB; J2000.0 is TT; the two differ by under
# 2 ms, far below what a place can show.
HORIZONS_FILE = os.path.join(ROOT, "scripts", "sol-horizons-elements.json")
HORIZONS = json.load(open(HORIZONS_FILE, encoding="utf-8"))
J2000_JD = 2451545.0


def horizons_facts(pid):
    x = HORIZONS["bodies"].get(pid)
    if x is None:
        return {}
    src = HORIZONS["source"]["id"]
    ep = float(x["epoch_jd"])
    since = round((ep - J2000_JD) * 86400.0)
    note = "JPL Horizons osculating element at JD %s TDB, ecliptic and mean equinox of J2000 (%s)" % (x["epoch_jd"].rstrip("0").rstrip("."), x["target"].split(":", 1)[1].strip())
    return {
        "orbit.semi_major_axis": val(float(x["A"]) * 1e3, "m", src, note=note),
        "orbit.eccentricity": val(float(x["EC"]), "1", src, note=note),
        "orbit.inclination": val(float(x["IN"]), "deg", src, note=note),
        "orbit.ascending_node": val(float(x["OM"]), "deg", src, note=note),
        "orbit.argument_of_periapsis": val(float(x["W"]), "deg", src, note=note),
        "orbit.mean_anomaly_at_epoch": val(float(x["MA"]), "deg", src, note=note),
        "orbit.epoch_from_present": val(since, "s", src, note="the elements' epoch, JD %s TDB, in seconds after J2000.0 (the universe's present for the real Sol)" % x["epoch_jd"].rstrip("0").rstrip(".")),
    }


HORIZONS_SOURCES = [{k: HORIZONS["source"][k] for k in ("id", "text", "status", "url")}]


def orient_facts(pid, src):
    if pid not in ORIENT:
        return {}
    inc, node, varpi = ORIENT[pid]
    note = "J2000 ecliptic, from the sheet's mean orbital elements"
    return {
        "orbit.inclination": val(inc, "deg", src, note=note),
        "orbit.ascending_node": val(node, "deg", src, note=note),
        "orbit.argument_of_periapsis": val(round(varpi - node, 5), "deg", src,
                                           note=note + " (longitude of perihelion less the node)"),
    }


def planet_row(name, pid, kind, host, m24, r_km, a6, e, rot_h, bond, geo, obl):
    src = "nssdca-" + pid
    values = {
        "body.mass": val(m24 * 1e24, "kg", src),
        "body.radius": val(r_km * 1e3, "m", src, note="volumetric mean radius"),
        "orbit.semi_major_axis": val(a6 * 1e9, "m", src),
        "orbit.eccentricity": val(e, "1", src),
        "body.rotation_period": val(abs(rot_h) * HOUR, "s", src, note="sidereal; spin sense is in body.obliquity"),
        "body.obliquity": val(obl, "deg", src, note="obliquity to orbit; above 90 means retrograde spin"),
        "body.albedo": val(bond, "1", src, note="Bond albedo"),
        "body.albedo_geometric": val(geo, "1", src),
    }
    if pid in SWARMS:
        n, wide, from_ = SWARMS[pid]
        values["moons.swarm_count"] = val(n, "1", from_, note="small outer moons at least as wide as moons.swarm_width, seen or not")
        values["moons.swarm_width"] = val(wide, "m", from_, note="the width they are counted down to")
    if pid in J2:
        values["body.j2"] = val(J2[pid] * 1e-6, "1", src, note=J2_NOTE)
    row = {"id": pid, "name": name, "kind": kind, "host": host, "values": values}
    values.update(surface_facts(pid, src))
    values.update(composition_facts(pid, src))
    values.update(TRACE_GASES.get(pid, {}))
    values.update(interior_facts(pid))
    values.update(tide_facts(pid))
    values.update(motion_facts(pid))
    values.update(orient_facts(pid, src))
    values.update(horizons_facts(pid))
    if pid in NOTES:
        row["note"] = NOTES[pid]
    return row


# What a catalogued world's surface is like, as the NSSDCA sheet prints it
# (read 23 Nov 2026), for the surface chain to use before any estimate
# (proven core, test drive). Only a printed average is kept: the Moon and Pluto
# print a range, so they have no temperature here; Mercury's and the Moon's
# surface pressures are printed as upper bounds of an exosphere, so they have
# none either. atmosphere.main is the main gas by volume, as a substance id on
# the master data sheet. Fields: average surface temperature (K), surface
# pressure (bar), main gas.
SURFACE = {
    "mercury": (440.0, None, None),
    "venus": (737.0, 92.0, "co2"),
    "earth": (288.0, 1.014, "n2"),
    "mars": (214.0, 6.36e-3, "co2"),
    "pluto": (None, 13e-6, "n2"),
    # The giants have no surface: NSSDCA's temperature at the 1 bar level.
    "jupiter": (165.0, None, None),
    "saturn": (134.0, None, None),
    "uranus": (76.0, None, None),
    "neptune": (72.0, None, None),
}
SURFACE_NOTES = {
    "mars": "average; NSSDCA prints ~214 K",
    "mars_p": "at mean radius; varies 4.0 to 8.7 mb with the season",
    "pluto_p": "NSSDCA prints ~13 microbar",
    "venus_gas": "96.5% CO2, 3.5% N2 near the surface, by volume",
    "earth_gas": "78.08% N2, 20.95% O2, dry air by volume",
    "mars_gas": "95.1% CO2, 2.59% N2, 1.94% Ar by volume",
    "pluto_gas": "99% N2, 0.5% CH4 by volume",
    "jupiter": "temperature at the 1 bar level (no surface)",
    "saturn": "temperature at the 1 bar level (no surface)",
    "uranus": "temperature at the 1 bar level (no surface)",
    "neptune": "temperature at the 1 bar level (no surface)",
}
BAR = 1e5


def surface_facts(pid, src):
    out = {}
    if pid == "earth":
        out["hydrosphere.water_mass"] = val(1.4e21, "kg", "charette-smith2010",
                                            note="one Earth ocean by definition: 1.335e18 m3 of sea water, the sheet's M_ocean_earth (1.4e21 kg)")
    if pid not in SURFACE:
        return out
    t, p_bar, gas = SURFACE[pid]
    if t is not None:
        out["planet.surface_temperature"] = val(t, "K", src, note=SURFACE_NOTES.get(pid, "average temperature"))
    if p_bar is not None:
        out["atmosphere.surface_pressure"] = val(round(p_bar * BAR, 9), "Pa", src, **(
            {"note": SURFACE_NOTES[pid + "_p"]} if pid + "_p" in SURFACE_NOTES else {}))
    if gas is not None:
        out["atmosphere.main"] = val(gas, "substance", src, note=SURFACE_NOTES[pid + "_gas"])
    return out

# The air's make-up by volume (mole fraction), gas by gas, as the NSSDCA sheets
# print it (read 23 Nov 2026), keyed by substance id on the master data sheet:
# one row per gas, atmosphere.composition.<id>, unit 1. Shares printed in ppm are
# converted here. Gases the sheet has no substance for are left out and named in
# the level note. The giants' make-up is at the 1 bar level (no surface).
PPM = 1e-6
COMPOSITION = {
    "earth": ({"n2": 0.7808, "o2": 0.2095, "ar": 9340 * PPM, "co2": 420 * PPM, "ne": 18.18 * PPM, "he": 5.24 * PPM,
               "ch4": 1.94 * PPM, "kr": 1.14 * PPM, "h2": 0.55 * PPM},
              "dry air; water is highly variable, typically about 1%"),
    "venus": ({"co2": 0.965, "n2": 0.035, "so2": 150 * PPM, "ar": 70 * PPM, "h2o": 20 * PPM, "co": 17 * PPM,
               "he": 12 * PPM, "ne": 7 * PPM}, "near the surface"),
    "mars": ({"co2": 0.951, "n2": 0.0259, "ar": 0.0194, "o2": 0.0016, "co": 0.0006, "h2o": 210 * PPM,
              "ne": 2.5 * PPM, "kr": 0.3 * PPM, "xe": 0.08 * PPM}, "nitric oxide (100 ppm) and HDO (0.85 ppm) left out: not on the sheet"),
    "pluto": ({"n2": 0.99, "ch4": 0.005, "co": 0.0005}, "trace HCN and C2Hx hydrocarbons left out"),
    "jupiter": ({"h2": 0.898, "he": 0.102, "ch4": 3000 * PPM, "nh3": 260 * PPM, "h2o": 4 * PPM},
                "at the 1 bar level; HD (28 ppm) and ethane (5.8 ppm) left out; water varies with pressure"),
    "saturn": ({"h2": 0.963, "he": 0.0325, "ch4": 4500 * PPM, "nh3": 125 * PPM},
               "at the 1 bar level; HD (110 ppm) and ethane (7 ppm) left out"),
    "uranus": ({"h2": 0.825, "he": 0.152, "ch4": 0.023}, "at the 1 bar level; HD (148 ppm) left out"),
    "neptune": ({"h2": 0.80, "he": 0.19, "ch4": 0.015}, "at the 1 bar level; HD (192 ppm) and ethane (1.5 ppm) left out"),
}

# Trace gases the NSSDCA sheets leave out but a colourant is made from (TC1), each read from its paper.
TRACE_GASES = {
    "saturn": {"atmosphere.composition.ph3": val(5e-6, "1", "sromovsky2021-sol",
                                                 note="by volume, the deep abundance under the main cloud; it falls off above the cloud top near 300 mbar, where sunlight breaks it into the upper haze")},
}
TRACE_SOURCES = [
    {"id": "sromovsky2021-sol", "text": "Sromovsky, L. A., Baines, K. H. and Fry, P. M. 2021, Icarus 362, 114409: evolution of Saturn's north polar color and cloud structure between 2012 and 2017 from Cassini VIMS and ISS (deep PH3 about 5e-6, abstract)", "status": "verified", "doi": "10.1016/j.icarus.2021.114409"},
]


# Rocky worlds' measured interiors (proven core, 24 Nov 2026): the core's share
# of the mass, and the moment of inertia factor C = I/(M R^2). Recalled from the
# papers named, not yet re-read against them, so every value is marked
# unverified. Venus has no measured core, so it has no core share here.
INTERIOR = {
    "mercury": ((0.69, "hauck2013", "from a core radius of 2020 +/- 30 km"), (0.346, "margot2012")),
    "venus": (None, (0.337, "margot2021")),
    "earth": ((0.325, "mcdonough2003", "the core is 32.5% of Earth's mass"), (0.3307, "yoder1995")),
    "moon": ((0.015, "weber2011", "from a core radius of about 330 km"), (0.3932, "konopliv1998")),
    "mars": ((0.24, "staehler2021", "from a core radius of 1830 +/- 40 km and a core density near 6000 kg/m3"), (0.3644, "konopliv2011")),
}
INTERIOR_SOURCES = [
    {"id": "hauck2013", "text": "Hauck, S. A. et al. 2013, JGR Planets 118, 1204: the curious case of Mercury's internal structure (core radius 2020 +/- 30 km)", "status": "unverified", "doi": "10.1002/jgre.20091"},
    {"id": "margot2012", "text": "Margot, J.-L. et al. 2012, JGR Planets 117, E00L09: Mercury's moment of inertia from spin and gravity data (C/MR^2 = 0.346 +/- 0.014)", "status": "unverified", "doi": "10.1029/2012JE004161"},
    {"id": "margot2021", "text": "Margot, J.-L. et al. 2021, Nature Astronomy 5, 676: spin state and moment of inertia of Venus (C/MR^2 = 0.337 +/- 0.024)", "status": "unverified", "doi": "10.1038/s41550-021-01339-7"},
    {"id": "mcdonough2003", "text": "McDonough, W. F. 2003, Treatise on Geochemistry 2, 547: compositional model for the Earth's core (the core is 32.5% of Earth's mass)", "status": "unverified", "doi": "10.1016/B0-08-043751-6/02015-6"},
    {"id": "yoder1995", "text": "Yoder, C. F. 1995, Astrometric and geodetic properties of Earth and the Solar System, AGU Reference Shelf 1, 1 (Earth C/MR^2 = 0.3307)", "status": "unverified", "doi": "10.1029/RF001p0001"},
    {"id": "weber2011", "text": "Weber, R. C. et al. 2011, Science 331, 309: seismic detection of the lunar core (radius about 330 km)", "status": "unverified", "doi": "10.1126/science.1199375"},
    {"id": "konopliv1998", "text": "Konopliv, A. S. et al. 1998, Science 281, 1476: improved gravity field of the Moon from Lunar Prospector (C/MR^2 = 0.3932 +/- 0.0002)", "status": "unverified", "doi": "10.1126/science.281.5382.1476"},
    {"id": "staehler2021", "text": "Staehler, S. C. et al. 2021, Science 373, 443: seismic detection of the martian core (radius 1830 +/- 40 km)", "status": "unverified", "doi": "10.1126/science.abi7730"},
    {"id": "konopliv2011", "text": "Konopliv, A. S. et al. 2011, Icarus 211, 401: Mars high resolution gravity fields from MRO, Mars seasonal gravity and other dynamical parameters (C/MR^2 = 0.3644 +/- 0.0005)", "status": "unverified", "doi": "10.1016/j.icarus.2010.10.004"},
    {"id": "irving2023", "text": "Irving, J. C. E. et al. 2023, PNAS 120, e2217090120: First observations of core-transiting seismic phases on Mars (core radius 1,780 to 1,810 km, density 6.2 to 6.3 g/cm3, a median 20 to 22 wt% light elements)", "status": "unverified", "doi": "10.1073/pnas.2217090120"},
    {"id": "canup-asphaug2001", "text": "Canup, R. M. and Asphaug, E. 2001, Nature 412, 708: Origin of the Moon in a giant impact near the end of the Earth's formation (an impactor of about 0.11 Earth masses)", "status": "unverified", "doi": "10.1038/35089010"},
    {"id": "marchi2023", "text": "Marchi, S., Rufu, R. and Korenaga, J. 2023, Nature Astronomy: Long-lived volcanic resurfacing of Venus driven by early collisions", "status": "unverified", "doi": "10.1038/s41550-023-02037-2"},
    {"id": "bussmann2025", "text": "Bussmann, M., Reinhardt, C. et al. 2025, Astronomy & Astrophysics: The possibility of a giant impact on Venus", "status": "unverified", "doi": "10.1051/0004-6361/202555802"},
    {"id": "beddingfield2022", "text": "Beddingfield, C. B., Leonard, E. J., Cartwright, R. J., Elder, C. and Nordheim, T. A. 2022, The Planetary Science Journal 3, 174: High heat flux near Miranda's Inverness Corona consistent with a geologically recent heating event", "status": "unverified", "doi": "10.3847/PSJ/ac7be5"},
    {"id": "lainey2009", "text": "Lainey, V., Arlot, J.-E., Karatekin, O. and Van Hoolst, T. 2009, Nature 459, 957: Strong tidal dissipation in Io and Jupiter from astrometric observations (Jupiter's k2/Q = (1.102 +/- 0.203) x 10^-5; Io's heat flow 2.24 +/- 0.45 W/m2 from its dissipation)", "status": "unverified", "doi": "10.1038/nature08108"},
    {"id": "lainey2017", "text": "Lainey, V. et al. 2017, Icarus 281, 286: New constraints on Saturn's interior from Cassini astrometric data (Saturn's k2/Q = (1.59 +/- 0.74) x 10^-4)", "status": "verified", "doi": "10.1016/j.icarus.2016.07.014"},
    {"id": "williams-boggs2016", "text": "Williams, J. G. and Boggs, D. H. 2016, Celestial Mechanics and Dynamical Astronomy 126, 89: Secular tidal changes in lunar orbit and Earth rotation (the Moon recedes 3.82 cm a year)", "status": "unverified", "doi": "10.1007/s10569-016-9702-3"},
    {"id": "choblet2017", "text": "Choblet, G., Tobie, G., Sotin, C. et al. 2017, Nature Astronomy 1, 841: powering prolonged hydrothermal activity inside Enceladus (tidal friction in the unconsolidated core)", "status": "unverified", "doi": "10.1038/s41550-017-0289-8"},
    {"id": "howett2011", "text": "Howett, C. J. A., Spencer, J. R., Pearl, J. and Segura, M. 2011, JGR 116, E03003: High heat flow from Enceladus' south polar region measured using 10-600 cm-1 Cassini/CIRS data (15.8 +/- 3.1 GW from the south polar terrain)", "status": "verified", "doi": "10.1029/2010JE003718"},
]

# The largest share of the world's mass one merger brought (HF7.2): from 0.1 a giant impact melted the whole mantle
# and the core started hotter (block sse.core.start_temperature). Earth's is the Moon-forming impact; Venus's is a
# modelled history after Marchi et al. 2023 and Bussmann et al. 2025 (Alex, 1 Dec 2026), not a measurement.
# Light elements in the core, mass fraction (HF7.2): measured where seismology has seen the core. Without it the
# thermal history takes 0.1, which makes Mars's core 8.5 g/cm3 and 1,630 km across against a measured 6.2 and 1,800.
CORE_LIGHT = {"mars": (0.21, "irving2023", "a median 20 to 22 wt% S, O, C and H from the core's seismic density and speed")}
# A host's tidal response at its moons' tides, k2/Q (HF6.1, block sse.tides.host_torque): measured from its moons'
# motion. Earth's is today's, from the Moon's measured recession; its long-run mean is about a third (ocean basins
# near resonance now), so it holds for today and not for the Moon's past.
TIDAL_K2_OVER_Q = {"jupiter": (1.102e-5, "lainey2009", "from a century of the Galilean moons' positions"),
                   "saturn": (1.59e-4, "lainey2017", "from Cassini and a century of the main moons' positions"),
                   "earth": (0.025, "williams-boggs2016", "today's, at the Moon's tide: what its measured 3.82 cm/yr recession needs; the long-run mean is about a third")}
# Measured heat a moon gives off, W/m2 of its whole surface (Alex, 26 Nov 2026: a measured heat flow sets the heat,
# the model's own figure beside it). Io's is from its dissipation (Lainey et al. 2009), close to the 2.5 W/m2 of its
# infrared emission; Enceladus's is the south polar terrain's 15.8 GW spread over the whole moon, a lower limit,
# since its shell conducts more elsewhere (25 to 40 GW in shell models).
HEAT_FLOW = {"io": (2.24, "lainey2009", "2.24 +/- 0.45 W/m2 from Io's tidal dissipation, close to its infrared emission"),
             "enceladus": (15.8e9 / (4.0 * 3.141592653589793 * 252.1e3 ** 2), "howett2011",
                           "the south polar terrain's 15.8 +/- 3.1 GW over the whole moon: a lower limit")}
# HF4c.2: where a measured heat is made, when it is known. Enceladus's is made in its porous rock core (Choblet et
# al. 2017), which the tidal response does not model; without this the ocean under its ice would put it in the shell.
HEAT_FLOW_ROCK_SHARE = {"enceladus": (1.0, "choblet2017",
                                "tidal friction in the unconsolidated, water-filled rock core makes most of the heat")}
# TX: heat a world once had and has no more, averaged over the sphere: W/m2, then when it began and ended, in
# thousand million years ago. Miranda's crust, bent along the rift by Inverness Corona, tells of 35 to 140 mW/m2
# within the last 100 (-100, +400) million years; its middle in proportion is 70. How long it lasted is not known:
# a hundred million years is taken, and the heat of one place for the whole moon's.
SOLIDS_GYR = 4.5673
PAST_HEAT = {"miranda": (0.07, 0.2, 0.1, "beddingfield2022",
                         "35 to 140 mW/m2 from the crust's bend by Inverness Corona, of pure ice, perhaps while Ariel and Umbriel moved in step 5 to 3; the dates it is given are assumed")}
GIANT_IMPACT = {"earth": (0.11, "canup-asphaug2001", "the Moon-forming impact"),
                "venus": (0.1, "marchi2023", "a mantle-melting giant impact, modelled after Marchi et al. 2023 and Bussmann et al. 2025")}


# Giant planets' own heat (GH1, 1 Dec 2026): the heat welling up from inside, W/m2 averaged over the sphere, from
# the same Voyager energy balances as the Bond albedos these rows carry, so starlight absorbed plus own heat gives
# the measured effective temperature. Read from the papers' abstracts on 1 Dec 2026 (Consensus). Jupiter and Saturn
# state the flux; Uranus and Neptune state T_eff and T_eq, and the flux is sigma (T_eff^4 - T_eq^4). Cassini's later
# budgets are larger (Jupiter 7.485 +/- 0.160 with Bond albedo 0.503, Li et al. 2018; Saturn 2.84 +/- 0.20 with
# 0.41, Wang et al. 2024; Uranus 0.078 +/- 0.018, Wang et al. 2025): moving to them means moving each albedo with
# its heat, a later package.
SIGMA_SB = 5.670374419e-8
GIANT_HEAT = {
    "jupiter": (5.444, "hanel1981", "Voyager IRIS: 5.444 +/- 0.425 W/m2 with Bond albedo 0.343"),
    "saturn": (2.01, "hanel1983", "Voyager IRIS: 2.01 +/- 0.14 W/m2 with Bond albedo 0.342"),
    "uranus": (round(SIGMA_SB * (59.1 ** 4 - 58.2 ** 4), 4), "pearl1990",
               "from Voyager IRIS T_eff 59.1 +/- 0.3 K and T_eq 58.2 +/- 1.0 K (Bond albedo 0.300); barely above zero"),
    "neptune": (round(SIGMA_SB * (59.3 ** 4 - 46.6 ** 4), 4), "pearl-conrath1991",
                "from Voyager IRIS T_eff 59.3 +/- 0.8 K and T_eq 46.6 +/- 1.1 K (Bond albedo 0.290)"),
}
GIANT_HEAT_SOURCES = [
    {"id": "hanel1981", "text": "Hanel, R. et al. 1981, JGR 86, 8705: Albedo, internal heat, and energy balance of Jupiter: preliminary results of the Voyager infrared investigation (internal heat 5.444 +/- 0.425 W/m2, Bond albedo 0.343 +/- 0.032)",
     "status": "verified", "doi": "10.1029/JA086iA10p08705"},
    {"id": "hanel1983", "text": "Hanel, R. et al. 1983, Icarus 53, 262: Albedo, internal heat flux, and energy balance of Saturn (2.01 +/- 0.14 W/m2, Bond albedo 0.342 +/- 0.030)",
     "status": "verified", "doi": "10.1016/0019-1035(83)90147-1"},
    {"id": "pearl1990", "text": "Pearl, J. C. et al. 1990, Icarus 84, 12: The albedo, effective temperature, and energy balance of Uranus, as determined from Voyager IRIS data (T_eff 59.1 +/- 0.3 K, T_eq 58.2 +/- 1.0 K, Bond albedo 0.300 +/- 0.049)",
     "status": "verified", "doi": "10.1016/0019-1035(90)90155-3"},
    {"id": "pearl-conrath1991", "text": "Pearl, J. C. and Conrath, B. J. 1991, JGR 96, 18921: The albedo, effective temperature, and energy balance of Neptune, as determined from Voyager data (T_eff 59.3 +/- 0.8 K, T_eq 46.6 +/- 1.1 K, Bond albedo 0.290 +/- 0.067)",
     "status": "verified", "doi": "10.1029/91JA01087"},
]

# Measured motion (RW17, real-catalogues design 6A.2): the published series each body follows inside its span, as
# tables in packs/base-sol/motion (scripts/build-sol-motion.py). Earth's table gives the Earth-Moon barycentre, which
# is how the kernel places Earth's group. The Sun carries the anchor the tables read universe time by.
MOTION = {"mercury": "vsop87a.mer", "venus": "vsop87a.ven", "earth": "vsop87a.emb", "mars": "vsop87a.mar",
          "jupiter": "vsop87a.jup", "saturn": "vsop87a.sat", "uranus": "vsop87a.ura", "neptune": "vsop87a.nep",
          "moon": "elpmpp02.moon"}
MOTION_SRC = {"vsop87a": "bretagnon-francou1988", "elpmpp02": "chapront-francou2003"}
# Every other moon here follows an ellipse that turns and sways, fitted to JPL's ephemerides
# (packs/base-sol/motion/moons.json, scripts/build-sol-moons.py; MP2).
SOL_MOONS = json.load(open(os.path.join(ROOT, "packs", "base-sol", "motion", "moons.json"), encoding="utf-8"))
MOON_MODELS = {m["body"]: m["id"] for m in SOL_MOONS["moons"]}
MOTION.update(MOON_MODELS)
# A moon's inclination is to the plane its orbit keeps to (MP1). The sheet prints them to the planet's equator, which is
# that plane for all but Iapetus: so far out that the Sun holds it 16 degrees off Saturn's equator.
IAPETUS_LEAN_DEG = 8.4
# Universe seconds count TT. The universe's present (base-cosmology present_s) is defined as J2000.0 TT for a universe
# whose home is the real Sol (time design ruling 12A.1), so J2000.0 sits 0 s after the present. The Sol today pack
# counts its dates in seconds from this J2000.0 (its 1 January 2000 00:00 is at -43,200 s).
J2000_FROM_PRESENT_S = 0
# Which way a body faces at a date (RW17 part 3): the spin model the kernel reads it by. Earth turns by
# packs/base-sol/motion/earth-orientation.json (the Earth rotation angle, GMST, precession and Delta T); every other
# world the table holds by its published rotation elements (packs/base-sol/motion/iau-wgccre.json, "iau-wgccre:<id>").
SPIN_ELEMENTS = os.path.join(ROOT, "packs", "base-sol", "motion", "iau-wgccre.json")
SPIN = {"earth": "earth-orientation"}
SPIN.update({b["id"]: "iau-wgccre:" + b["id"] for b in json.load(open(SPIN_ELEMENTS, encoding="utf-8"))["bodies"]
             if b["id"] != "earth"})
SPIN_RATE = {b["id"]: b["w_per_day"] for b in json.load(open(SPIN_ELEMENTS, encoding="utf-8"))["bodies"]}
SPIN_SRC = {b["id"]: b["src"] for b in json.load(open(SPIN_ELEMENTS, encoding="utf-8"))["bodies"]}
MOTION_SOURCES = [
    {"id": "weaver2016", "text": "Weaver, H. A. et al. 2016, Science 351, aae0030: The small satellites of Pluto as observed by New Horizons (table 1: rotation periods and poles)",
     "status": "verified", "doi": "10.1126/science.aae0030"},
    {"id": "iers2010", "text": "Petit, G. and Luzum, B. (eds.) 2010, IERS Conventions (2010), IERS Technical Note 36, chapter 5: the Earth rotation angle and Greenwich mean sidereal time",
     "status": "unverified", "url": "https://iers-conventions.obspm.fr/"},
    {"id": "bretagnon-francou1988", "text": "Bretagnon, P. and Francou, G. 1988, A&A 202, 309: Planetary theories in rectangular and spherical variables. VSOP 87 solutions (VizieR VI/81)",
     "status": "verified", "url": "https://ui.adsabs.harvard.edu/abs/1988A&A...202..309B"},
    {"id": "chapront-francou2003", "text": "Chapront, J. and Francou, G. 2003, A&A 404, 735: The lunar theory ELP revisited. Introduction of new planetary perturbations (ELP/MPP02)",
     "status": "verified", "doi": "10.1051/0004-6361:20030529"},
    {"id": "sse-sol-clock", "text": "SSE4's Sol clock: universe seconds on TT, J2000.0 at the universe's present (base-cosmology present_s, time design ruling 12A.1); the Sol today pack counts its dates in seconds from J2000.0 (store-packs/sol-today)",
     "status": "verified", "url": "https://github.com/FrunkQ/star-system-explorer/blob/main/handover/design/SSE4-time-scales-design.md"},
]


def motion_facts(pid):
    if pid not in MOTION:
        return {}
    m = MOTION[pid]
    moon = next((x for x in SOL_MOONS["moons"] if x["id"] == m), None)
    if moon:
        return {"orbit.motion": val(m, "model", moon["src"],
                                    note="where it is comes from an orbit fitted to this ephemeris, within %s degrees of JPL Horizons inside its span; past it the same orbit runs on (packs/base-sol/motion/moons.json)" % moon["off_deg"])}
    return {"orbit.motion": val(m, "model", MOTION_SRC[m.split(".")[0]],
                                note="where it is comes from this published series inside its span (packs/base-sol/motion/%s.json)" % m)}


def moon_turn(pid, values):
    """A moon's measured turn, from the rate of its published spin model: so one the tides alone would not
    have locked yet (Iapetus) is known to keep one face to its planet because it is seen to."""
    if pid not in SPIN_RATE or "body.rotation_period" in values:
        return {}
    return {"body.rotation_period": val(round(360.0 / abs(SPIN_RATE[pid]) * 86400.0, 3), "s", SPIN_SRC[pid],
                                        note="sidereal, from the rate of its published spin model")}


def spin_facts(pid):
    if pid not in SPIN:
        return {}
    mid = SPIN[pid]
    table = mid.split(":")[0]
    return {"spin.model": val(mid, "model", "iers2010" if table == "earth-orientation" else SPIN_SRC[pid],
                              note="which way it faces at a date comes from this model (packs/base-sol/motion/%s.json)" % table)}


def tide_facts(pid):
    out = {}
    if pid in TIDAL_K2_OVER_Q:
        t = TIDAL_K2_OVER_Q[pid]
        out["interior.tidal_k2_over_q"] = val(t[0], "1", t[1], note=t[2], check="unverified")
    if pid in HEAT_FLOW:
        h = HEAT_FLOW[pid]
        out["interior.heat_flow"] = val(h[0], "W/m2", h[1], note=h[2], check="unverified")
    if pid in HEAT_FLOW_ROCK_SHARE:
        w = HEAT_FLOW_ROCK_SHARE[pid]
        out["interior.heat_flow_rock_share"] = val(w[0], "1", w[1], note=w[2], check="unverified")
    if pid in PAST_HEAT:
        q, t0, t1, src, note = PAST_HEAT[pid]
        out["interior.past_heat_flow"] = val(q, "W/m2", src, note=note, check="unverified")
        for k, ago in (("start", t0), ("end", t1)):
            out["interior.past_heat_" + k] = val(round((SOLIDS_GYR - ago) * 1e9) * 31557600.0, "s", src, check="unverified",
                                                 note="%g million years ago, counted from the first solids" % (ago * 1000))
    return out


def interior_facts(pid):
    if pid in GIANT_HEAT:
        q, src, note = GIANT_HEAT[pid]
        return {"interior.heat_flow": val(q, "W/m2", src, note="averaged over the sphere; " + note)}
    if pid not in INTERIOR:
        return {}
    core, moi = INTERIOR[pid]
    out = {}
    if core is not None:
        out["interior.core_mass_fraction"] = val(core[0], "1", core[1], note=core[2], check="unverified")
    out["body.moment_of_inertia_factor"] = val(moi[0], "1", moi[1], note="C = I/(M R^2)", check="unverified")
    if pid in CORE_LIGHT:
        c = CORE_LIGHT[pid]
        out["interior.core_light_fraction"] = val(c[0], "1", c[1], note=c[2], check="unverified")
    if pid in GIANT_IMPACT:
        g = GIANT_IMPACT[pid]
        out["early.giant_impact_share"] = val(g[0], "1", g[1], note=g[2], check="unverified")
    return out


# P3 (Sol part): the giants' deep air, below the clouds, where the NSSDCA
# sheets' 1 bar shares miss a gas that has condensed out above. The cloud
# decks are found searching up from deep air, so a gas's deep share is the one
# that sets where its deck forms and how much it holds. Each row names its
# own source and replaces the 1 bar share where both exist.
#   Jupiter H2S: (8.9 +/- 2.1)e-5 relative to H2 from the Galileo probe mass
#   spectrometer below 16 bar (Wong et al. 2004), times H2 0.898.
#   Jupiter water: 2.5 (+2.2/-1.6)e3 ppm in the deep equatorial air from Juno's
#   microwave radiometer (Li et al. 2020); the 1 bar share is about 4 ppm.
#   Ammonia: the deep share too, since the NH4SH deck takes ammonia away below
#   the ammonia ice; Jupiter NH3/H2 (6.64 +/- 2.54)e-4 (Wong et al. 2004),
#   Saturn 4 to 6e-4 near 25 bar (Briggs and Sackett 1989).
#   Saturn H2S: about 10 times solar from its microwave spectrum (Briggs and
#   Sackett 1989), with solar H2S/H2 about 3.1e-5 (Niemann et al. 1998 give
#   7.7e-5 as 2.5 solar), times H2 0.963: about 3.0e-4. Uncertain by a factor
#   of two or so; Grossman et al. 1990 give 11 to 14 times solar.
#   Uranus and Neptune (L4): their deep H2S and NH3 from the microwave, so the
#   H2S ice deck Irwin et al. 2022 see near 5 bar forms from the mix. Uranus:
#   Molter et al. 2021 retrieve H2S/H2 8.7 (+3.1/-1.5)e-4 (37 times solar) and
#   NH3/H2 1.7 (+0.7/-0.4)e-4 at 25 N, times H2 0.825. Neptune: Tollefson et
#   al. 2019's nominal deep air, H2S 30 times protosolar (S/H2 2.89e-5,
#   Asplund 2009) and NH3 1 times (N/H2 1.48e-4), times H2 0.80; their
#   latitude fits vary H2S above 43 bar from 5 to 30 times solar.
DEEP_SOURCES = [
    {"id": "wong2004", "text": "Wong, M. H. et al. 2004, Icarus 171, 153: Updated Galileo probe mass spectrometer measurements of carbon, oxygen, nitrogen, and sulfur on Jupiter (H2S/H2 8.9 +/- 2.1 e-5 below 16 bar, NH3/H2 6.64e-4 below 8 bar)",
     "status": "verified", "doi": "10.1016/j.icarus.2004.04.010"},
    {"id": "li2020", "text": "Li, C. et al. 2020, Nature Astronomy 4, 609: The water abundance in Jupiter's equatorial zone (2.5 +2.2/-1.6 e3 ppm)",
     "status": "verified", "doi": "10.1038/s41550-020-1009-3"},
    {"id": "briggs-sackett1989", "text": "Briggs, F. H. and Sackett, P. D. 1989, Icarus 80, 77: Radio observations of Saturn as a probe of its atmosphere and cloud structure (deep NH3 4 to 6e-4 near 25 bar; H2S about 10 times solar)",
     "status": "verified", "doi": "10.1016/0019-1035(89)90162-0"},
    {"id": "li-ingersoll2015", "text": "Li, C. and Ingersoll, A. P. 2015, Nature Geoscience 8, 398: Moist convection in hydrogen atmospheres and the frequency of Saturn's giant storms (abstract: storms come and go as seen with 1.1 percent water vapour)",
     "status": "verified", "doi": "10.1038/ngeo2405"},
    {"id": "niemann1998", "text": "Niemann, H. B. et al. 1998, JGR 103, 22831: The composition of the Jovian atmosphere as determined by the Galileo probe mass spectrometer (H2S 7.7e-5 is 2.5 times solar)",
     "status": "verified", "doi": "10.1029/98JE01050"},
    {"id": "molter2021", "text": "Molter, E. M. et al. 2021, Planet. Sci. J. 2, 3: Tropospheric composition and circulation of Uranus with ALMA and the VLA (abstract: deep H2S/H2 8.7 +3.1/-1.5 e-4, 37 times solar; deep NH3/H2 1.7 +0.7/-0.4 e-4, 1.4 times solar)",
     "status": "verified", "doi": "10.3847/PSJ/abc48a"},
    {"id": "irwin2022", "text": "Irwin, P. G. J. et al. 2022, J. Geophys. Res. Planets 127, e2022JE007189: Hazy blue worlds, a holistic aerosol model for Uranus and Neptune, including dark spots (table 2: deep methane Uranus 3 +/- 1 percent, Neptune 7 +/- 1 percent)",
     "status": "verified", "doi": "10.1029/2022JE007189"},
    {"id": "tollefson2019", "text": "Tollefson, J. et al. 2019, Astron. J. 157, 251: Neptune's latitudinal variations as viewed with ALMA (nominal deep air: H2S 30 times protosolar, NH3 1 times, protosolar S/H2 2.89e-5 and N/H2 1.48e-4)",
     "status": "unverified", "doi": "10.3847/1538-3881/ab1fdf"},
]
DEEP = {
    "jupiter": {"h2s": (8.9e-5 * 0.898, "wong2004", "by volume, the deep air below 16 bar (H2S/H2 8.9e-5 times H2)"),
                "nh3": (6.64e-4 * 0.898, "wong2004", "by volume, the deep air below 8 bar (NH3/H2 6.64e-4 times H2); about 260 ppm at 1 bar"),
                "h2o": (2.5e-3, "li2020", "by volume, the deep air below the water cloud; about 4 ppm at 1 bar")},
    "saturn": {"h2s": (10 * 3.1e-5 * 0.963, "briggs-sackett1989",
                       "by volume, the deep air: about 10 times solar H2S/H2 (solar 3.1e-5 from niemann1998), times H2"),
               "nh3": (5e-4, "briggs-sackett1989", "by volume, the deep air near 25 bar (4 to 6e-4); about 125 ppm at 1 bar"),
               "h2o": (1.1e-2, "li-ingersoll2015", "the deep air below the water cloud: never measured there, worked out from how seldom its giant storms come (at least 1.0 percent)")},
    "uranus": {"h2s": (8.7e-4 * 0.825, "molter2021", "by volume, the deep air below the NH4SH cloud near 35 bar (H2S/H2 8.7e-4 times H2)"),
               "nh3": (1.7e-4 * 0.825, "molter2021", "by volume, the deep air (NH3/H2 1.7e-4 times H2); the NH4SH cloud takes nearly all of it above 35 bar"),
               "ch4": (0.03, "irwin2022", "by volume, the deep air below the methane cloud (3 +/- 1 percent, the value the aerosol fit the weather pack's ice giant hazes come from was made with); about 2.3 percent at 1 bar")},
    "neptune": {"h2s": (30 * 2.89e-5 * 0.80, "tollefson2019", "by volume, the nominal deep air: 30 times protosolar H2S/H2 (2.89e-5) times H2"),
                "nh3": (1.48e-4 * 0.80, "tollefson2019", "by volume, the nominal deep air: protosolar NH3/H2 (1.48e-4) times H2"),
                "ch4": (0.07, "irwin2022", "by volume, the deep air below the methane cloud (7 +/- 1 percent, the value the aerosol fit the weather pack's ice giant hazes come from was made with; they call it not robust); about 1.5 percent at 1 bar")},
}


def composition_facts(pid, src):
    if pid not in COMPOSITION:
        return {}
    mix, where = COMPOSITION[pid]
    out = {"atmosphere.composition." + g: val(float(f"{x:.6g}"), "1", src, note="by volume, " + where)
           for g, x in mix.items()}
    deep = DEEP.get(pid, {})
    for g, (x, s, note) in deep.items():
        out["atmosphere.composition." + g] = val(float(f"{x:.6g}"), "1", s, note=note, check="unverified")
    # A deep share far from the 1 bar one (the ice giants' methane, Saturn's water, both condensed below 1 bar) moves
    # hydrogen and helium with it, in their own ratio, so the shares still sum to one.
    if "ch4" in deep or deep.get("h2o", (0,))[0] > 0.01:
        total = sum(deep.get(g, (x,))[0] for g, x in mix.items()) + sum(x for g, (x, _, _) in deep.items() if g not in mix)
        k = 1.0 + (1.0 - total) / (mix["h2"] + mix["he"])
        for g in ("h2", "he"):
            out["atmosphere.composition." + g] = val(float(f"{mix[g] * k:.6g}"), "1", src,
                                                     note="by volume, the deep air: " + where.split(";")[0].replace("at the 1 bar level", "the 1 bar share") + f" times {k:.4f}, making room for the deep {'methane' if 'ch4' in deep else 'water'}")
    return out


# GU3d: how finely each world is charted, as `surface.charted`: generated
# features this size or larger start known on a catalogued world (the labels'
# `known`); smaller ones wait to be found. About three pixels of the best
# near-global image mosaic, read from each mosaic's catalogue page (6 Dec
# 2026). Earth's sea floor is charted far more coarsely than its land: one
# size per world is the first cut (fudge register GU3d-charted). Worlds with
# no near-global mosaic at hand (Europa, Ganymede, Titan, Pluto...) carry
# none, so nothing on them starts known.
CHARTED = {
    "earth": (30.0, "sentinel2", "three 10 m pixels of the Copernicus Sentinel-2 land imagery"),
    "mars": (15.0, "dickson2024", "three 5 m pixels of the global CTX mosaic (99.5% of Mars)"),
    "moon": (300.0, "lroc-wac-100m", "three 100 m pixels of the LROC WAC global mosaic"),
    "mercury": (500.0, "mdis-166m", "three 166 m pixels of the MESSENGER MDIS global mosaic"),
    "venus": (400.0, "saunders1992", "Magellan radar mapped 98% at about 120 m resolution; about three resolution cells"),
    "io": (3000.0, "usgs-io-1km", "three 1 km pixels of the Voyager and Galileo global mosaic"),
    "callisto": (3000.0, "usgs-callisto-1km", "three 1 km pixels of the Galileo and Voyager global mosaic"),
}
CHARTED_SOURCES = [
    {"id": "sentinel2", "text": "ESA Copernicus Sentinel-2 MultiSpectral Instrument: land surface imaged at 10 m (visible and near-infrared bands)",
     "status": "unverified", "url": "https://sentinels.copernicus.eu/web/sentinel/missions/sentinel-2"},
    {"id": "dickson2024", "text": "Dickson, J. L. et al. 2024, Earth and Space Science 11: The global Context Camera (CTX) mosaic of Mars, about 5 m/pixel over 99.5% of the planet",
     "status": "unverified", "url": "https://murray-lab.caltech.edu/CTX/"},
    {"id": "lroc-wac-100m", "text": "USGS Astrogeology: Moon LRO LROC WAC Global Morphology Mosaic 100m",
     "status": "verified", "url": "https://astrogeology.usgs.gov/search/map/moon_lro_lroc_wac_global_morphology_mosaic_100m"},
    {"id": "mdis-166m", "text": "USGS Astrogeology: Mercury MESSENGER MDIS Global Basemap BDR 166m",
     "status": "verified", "url": "https://astrogeology.usgs.gov/search/map/mercury_messenger_mdis_global_basemap_bdr_166m"},
    {"id": "saunders1992", "text": "Saunders, R. S. et al. 1992, J. Geophys. Res. 97(E8), 13067: Magellan mission summary (radar images of 98% of Venus)",
     "status": "unverified", "doi": "10.1029/92JE01397"},
    {"id": "usgs-io-1km", "text": "USGS Astrogeology: Io Voyager - Galileo SSI Global Mosaic 1km",
     "status": "verified", "url": "https://astrogeology.usgs.gov/search/map/io_voyager_galileo_ssi_global_mosaic_1km"},
    {"id": "usgs-callisto-1km", "text": "USGS Astrogeology: Callisto Galileo/Voyager Global Mosaic 1km",
     "status": "verified", "url": "https://astrogeology.usgs.gov/search/map/callisto_galileo_voyager_global_mosaic_1km"},
]


# L7 real ground: worlds whose measured heights ship as level files (packs/base-sol/ground/ground.json, packed by
# scripts/build-real-ground.py). The fact names the table's entry; the kernel reads the files only when asked.
HEIGHTS = {
    "earth": ("terrain-tiles", "AWS Terrain Tiles (ETOPO1 and GMTED2010 at globe scale), about 5 km"),
    "mars": ("smith2001-mola", "MGS MOLA global elevation, 463 m"),
    "mercury": ("becker2016-messenger-dem", "MESSENGER global elevation, 665 m"),
    "moon": ("smith2010-lola", "LRO LOLA global elevation, 118 m"),
    "pluto": ("schenk2018-pluto", "New Horizons elevation, 300 m, the 45% of Pluto its one pass saw"),
    "venus": ("ford-pettengill1992", "Magellan global topography, 4.6 km"),
}
HEIGHTS_SOURCES = [
    {"id": "smith2001-mola", "text": "Smith, D. E. et al. 2001, J. Geophys. Res. 106(E10), 23689: Mars Orbiter Laser Altimeter, experiment summary after the first year of global mapping of Mars; map: USGS Astrogeology Mars MGS MOLA DEM 463m (public domain)",
     "status": "unverified", "doi": "10.1029/2000JE001364", "url": "https://astrogeology.usgs.gov/search/map/mars_mgs_mola_dem_463m"},
    {"id": "smith2010-lola", "text": "Smith, D. E. et al. 2010, Space Sci. Rev. 150, 209: The Lunar Orbiter Laser Altimeter investigation on the Lunar Reconnaissance Orbiter mission; map: USGS Astrogeology Moon LRO LOLA DEM 118m (public domain)",
     "status": "unverified", "doi": "10.1007/s11214-009-9512-y", "url": "https://astrogeology.usgs.gov/search/map/moon_lro_lola_dem_118m"},
    {"id": "becker2016-messenger-dem", "text": "Becker, K. J. et al. 2016, 47th LPSC, abstract 2959: First global digital elevation model of Mercury; map: USGS Astrogeology Mercury MESSENGER Global DEM 665m v2 (public domain)",
     "status": "unverified", "url": "https://astrogeology.usgs.gov/search/map/mercury_messenger_global_dem_665m"},
    {"id": "ford-pettengill1992", "text": "Ford, P. G. and Pettengill, G. H. 1992, J. Geophys. Res. 97(E8), 13103: Venus topography and kilometer-scale slopes; map: USGS Astrogeology Venus Magellan Global Topography 4641m (public domain)",
     "status": "unverified", "doi": "10.1029/92JE01085", "url": "https://astrogeology.usgs.gov/search/map/venus_magellan_global_topography_4641m"},
    {"id": "schenk2018-pluto", "text": "Schenk, P. M. et al. 2018, Icarus 314, 400: Basins, fractures and volcanoes: global cartography and topography of Pluto from New Horizons; map: USGS Astrogeology Pluto New Horizons Global DEM 300m (public domain)",
     "status": "exists", "doi": "10.1016/j.icarus.2018.06.008", "url": "https://astrogeology.usgs.gov/search/map/pluto_new_horizons_lorri_mvic_global_dem_300m"},
    {"id": "terrain-tiles", "text": "Terrain Tiles on the AWS Registry of Open Data (Tilezen joerd): ETOPO1 (NOAA) and GMTED2010 and SRTM (courtesy of the U.S. Geological Survey), public domain sources at the zooms used",
     "status": "verified", "url": "https://registry.opendata.aws/terrain-tiles/"},
]


def heights_facts(pid):
    if pid not in HEIGHTS:
        return {}
    src, note = HEIGHTS[pid]
    return {"surface.heights": val(pid, "heights", src, note=f"measured heights ({note}) come from packs/base-sol/ground/ground.json; finer than the map, generated ground fills in")}


def charted_facts(pid):
    if pid not in CHARTED:
        return {}
    v, src, note = CHARTED[pid]
    return {"surface.charted": val(v, "m", src, note=note)}


# The pigment a world's light-feeders are seen to use, where anyone has seen
# them (VG1): an observation, so it outranks the draw from the light.
PIGMENTS = {"earth": {"mat": "chlorophyll", "flora": "chlorophyll", "second": "chlorophyll"}}
PIGMENT_SOURCES = [
    {"id": "kiang2007", "text": "Kiang, N. Y. et al. 2007, Astrobiology 7, 222 (Spectral signatures of photosynthesis I: review of Earth organisms)",
     "status": "exists", "url": "https://arxiv.org/abs/astro-ph/0701382"},
]


def pigment_facts(pid):
    return {f"life.pigment.{k}": val(v, "pigment", "kiang2007", note="the light-harvesting pigment of this lineage, as seen") for k, v in PIGMENTS.get(pid, {}).items()}


def build():
    sys.path.insert(0, os.path.join(ROOT, "scripts"))
    import sol_extra  # the Sun's age, Ceres and the regions, each with its source
    sun = {"id": "sun", "name": "Sun", "kind": "star", "host": None, "values": {
        "body.mass": val(1988400 * 1e24, "kg", "nssdca-sun"),
        "body.radius": val(695700 * 1e3, "m", "nssdca-sun", note="volumetric mean radius; equals the IAU nominal radius"),
        "star.luminosity": val(382.8 * 1e24, "W", "nssdca-sun", note="equals the IAU nominal luminosity"),
        "star.effective_temperature": val(5772.0, "K", "nssdca-sun", note="equals the IAU nominal temperature"),
    }}
    sun["values"].update(sol_extra.SUN_AGE)
    sun["values"].update(sun_frame())
    sun["values"]["time.j2000_from_present"] = val(J2000_FROM_PRESENT_S, "s", "sse-sol-clock", note="J2000.0 (2000 January 1, 12:00 TT), the date the motion tables count from, in seconds after the universe's present: the present is defined as J2000.0 for the real Sol")
    extra = [dict(b, values={**b["values"], **horizons_facts(b["id"])}) for b in sol_extra.BODIES]
    bodies = [sun] + [planet_row(*p) for p in PLANETS] + [moon_row(*x) for x in MOONS] + extra
    iapetus = next(b for b in bodies if b["id"] == "iapetus")
    iapetus["values"]["orbit.inclination"] = val(IAPETUS_LEAN_DEG, "deg", "jpl-sat425",
                                                 note="to the plane its orbit keeps to, from the orbit fitted to this ephemeris; the NSSDCA sheet's 14.72 degrees is to Saturn's equator")
    for b in bodies:
        b["values"].update(spin_facts(b["id"]))
        if b["kind"] == "moon":
            b["values"].update(moon_turn(b["id"], b["values"]))
        b["values"].update(ERUPTING.get(b["id"], {}))
        if b["id"] == "earth":
            b["values"].update(eruption_facts())
        if b["id"] in MOON_MODELS:
            b["values"].update(motion_facts(b["id"]))
        b["values"].update(charted_facts(b["id"]))
        b["values"].update(heights_facts(b["id"]))
        b["values"].update(pigment_facts(b["id"]))
    spin_sources = [{k: x[k] for k in ("id", "text", "doi")} | {"status": "unverified"}
                    for x in json.load(open(SPIN_ELEMENTS, encoding="utf-8"))["sources"] if x["id"].startswith("archinal")]
    sources = sorted(SOURCES + TRACE_SOURCES + DEEP_SOURCES + INTERIOR_SOURCES + GIANT_HEAT_SOURCES + MOON_SURFACE_SOURCES + CHARTED_SOURCES + HEIGHTS_SOURCES + MOTION_SOURCES + [x for x in SOL_MOONS["sources"] if x["id"] not in {y["id"] for y in HORIZONS_SOURCES}] + HORIZONS_SOURCES + PIGMENT_SOURCES + ERUPTION_SOURCES + spin_sources + sol_extra.SOURCES, key=lambda s: s["id"])
    regions = sol_extra.regions({b["id"]: b for b in bodies})
    return {
        "format": "sse.pack/2", "id": "sse.base-sol", "version": "0.1.0", "kind": ["base-physics"],
        "kernel_range": "^0.1", "licence": "Apache-2.0",
        # Contract sse.pack/2: catalogued systems sit under one `systems` key by id.
        "provides": {"other": {"systems": {"sol": {
            "about": "The catalogued Solar System: the Sun, the planets, the Moon and the large moons, Ceres, Pluto and Charon, and the belts and the Oort cloud, as measured. Built by scripts/build-base-sol.py; every value names its source. Body facts, not the master data sheet's reference objects.",
            "bodies": bodies, "regions": regions, "sources": sources,
        }}}},
    }


def validate(pack):
    sol = pack["provides"]["other"]["systems"]["sol"]
    ids = {s["id"] for s in sol["sources"]}
    assert len(ids) == len(sol["sources"]), "duplicate source id"
    for s in sol["sources"]:
        assert s.get("doi") or s.get("url"), "source %s has no DOI or URL" % s["id"]
    bids = {b["id"] for b in sol["bodies"]}
    sheet = json.load(open(SHEET, encoding="utf-8"))["provides"]["reference"]
    subs = {x["id"] for x in sheet["substances"]}
    for b in sol["bodies"]:
        assert b["host"] is None or b["host"] in bids, "%s: unknown host %s" % (b["id"], b["host"])
        for k, v in b["values"].items():
            assert v["src"] in ids, "%s %s: unknown source %s" % (b["id"], k, v["src"])
            if k.startswith("atmosphere.composition."):
                assert k.rsplit(".", 1)[1] in subs, "%s %s: not a substance on the sheet" % (b["id"], k)
                assert 0.0 < v["v"] <= 1.0, (b["id"], k)
            if v["unit"] == "model":
                if k == "orbit.motion" and b["id"] in MOON_MODELS:
                    assert v["v"] == MOON_MODELS[b["id"]], "%s: no orbit %s in moons.json" % (b["id"], v["v"])
                    continue
                table = v["v"].split(":")[0]
                assert os.path.exists(os.path.join(ROOT, "packs", "base-sol", "motion", table + ".json")), "%s: no motion table %s" % (b["id"], v["v"])
                continue
            if v["unit"] == "heights":
                g = json.load(open(os.path.join(ROOT, "packs", "base-sol", "ground", "ground.json")))
                assert v["v"] in g["worlds"], "%s: no measured heights %s in ground.json" % (b["id"], v["v"])
                for f in g["worlds"][v["v"]]["files"]:
                    assert os.path.exists(os.path.join(ROOT, f)), "%s: missing %s" % (b["id"], f)
                continue
            if v["unit"] == "pigment":
                known = {x["id"] for x in json.load(open(os.path.join(ROOT, "packs", "base-life", "pack.json"), encoding="utf-8"))["provides"]["other"]["life_pigments"]["pigments"]}
                assert v["v"] in known, "%s %s: %s is not a pigment of the life pack" % (b["id"], k, v["v"])
                continue
            if v["unit"] == "substance":
                assert v["v"] in subs, "%s %s: %s is not a substance on the sheet" % (b["id"], k, v["v"])
                continue
            assert isinstance(v["v"], (int, float)) and v["v"] == v["v"], "%s %s: not a number" % (b["id"], k)
    for b in sol["bodies"]:
        mix = [v["v"] for k, v in b["values"].items() if k.startswith("atmosphere.composition.")]
        assert not mix or 0.99 <= sum(mix) <= 1.01, "%s: air shares sum to %.4f" % (b["id"], sum(mix))
    for r in sol["regions"]:
        assert r["host"] in bids and r["src"] in ids and 0 < r["inner_m"] < r["outer_m"], r["id"]
    # The sheet's yardsticks and this Sun must agree.
    ref = json.load(open(SHEET, encoding="utf-8"))["provides"]["reference"]["constants"]
    c = {x["id"]: x["value"]["v"] for x in ref}
    sun = next(b for b in sol["bodies"] if b["id"] == "sun")["values"]
    for field, cid, tol in [("body.radius", "R_sun", 0.0), ("star.luminosity", "L_sun", 0.0),
                            ("star.effective_temperature", "T_sun", 0.0), ("body.mass", "M_sun", 2e-4)]:
        rel = abs(sun[field]["v"] - c[cid]) / c[cid]
        assert rel <= tol + 1e-12, "Sun %s differs from the sheet's %s by %.2e" % (field, cid, rel)
    earth = next(b for b in sol["bodies"] if b["id"] == "earth")["values"]
    for field, cid in [("body.mass", "M_earth"), ("body.radius", "R_earth_mean")]:
        rel = abs(earth[field]["v"] - c[cid]) / c[cid]
        assert rel <= 2e-4, "Earth %s differs from the sheet's %s by %.2e" % (field, cid, rel)


def main():
    pack = build()
    validate(pack)
    text = json.dumps(pack, indent=1, ensure_ascii=False, allow_nan=False) + "\n"
    if "--check" in sys.argv:
        cur = open(OUT, encoding="utf-8").read() if os.path.exists(OUT) else ""
        if cur != text:
            print("packs/base-sol is stale: run scripts/build-base-sol.py")
            return 1
        print("base-sol pack is current")
        return 0
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8", newline="\n") as fh:
        fh.write(text)
    print("wrote packs/base-sol/pack.json (%d bodies, %d regions)" % (len(pack["provides"]["other"]["systems"]["sol"]["bodies"]), len(pack["provides"]["other"]["systems"]["sol"]["regions"])))
    return 0


if __name__ == "__main__":
    sys.exit(main())
