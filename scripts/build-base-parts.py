#!/usr/bin/env python3
"""Build packs/base-parts/pack.json: the parts palette (compound ships, CM13;
design handover/design/SSE4-compound-ships-design.md sections 8A.4, 8A.5,
8B.2, 8B.3 and rulings 14A.3 to 14A.6).

Every part uses the one part format (packages/ui-contract/src/parts.ts):
figures with a source and a mark, connection points (place, size, lines,
facing), a shape, a scaling law, and the year it first flew. What it gathers:

  real stages and engines   from the Sol today pack's parts.json (GCAT,
                            Jonathan C. McDowell, CC BY 4.0; credited), with
                            the year each first flew read from the pack's own
                            launch list (the first orbital launch of the
                            vehicle family that used it)
  real power sources,       from the Sol today pack's craft.json (NSSDCA and
  arrays and dishes         each craft's own source), with the craft's launch
                            year from its COSPAR id
  generic primitives        tanks, habitat cans, docking nodes, trusses,
                            panels for arrays and radiators, bays, cargo pods
                            and booms: no year, figures that are geometry only
                            (volume, area); what the kernel reads from them
                            (berths, watts, heat) is worked out, never typed
  port_sizes                the size standard that lets parts from different
                            packs fit (8B.3)

Names are physics names only (ruling 14A.5): this builder refuses a name that
carries the Atomic Rockets brand or a named screen ship, so the palette never
publishes one. The full Atomic Rockets drive set is not in the base palette;
any pack's drive clips in through the same format.

Run after editing, and in check.sh with --check:

    python3 scripts/build-base-parts.py [--check]
"""
import json
import subprocess
import math
import re
import sys
from pathlib import Path

import drop_ship
from base_parts_jets import JETS, UNCOOLED

sys.path.append(str(Path(__file__).resolve().parent / "spaceflight"))
import boats  # noqa: E402
import flying_vehicles  # noqa: E402
import styled_vehicles  # noqa: E402
import working_vehicles  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
SOL = ROOT / "store-packs/sol-today"
OUT = ROOT / "packs/base-parts/pack.json"

GCAT = "gcat"
NSSDCA = "nssdca"
SOURCES = {
    GCAT: "GCAT: General Catalog of Artificial Space Objects, Jonathan C. McDowell, https://planet4589.org/space/gcat/ , CC BY 4.0 (stage and engine figures, launch dates), via the Sol today pack (store-packs/sol-today/parts.json, catalogue.json).",
    NSSDCA: "NASA Space Science Data Coordinated Archive and each craft's own source as the Sol today pack's craft.json names it (store-packs/sol-today/craft.json).",
    "idss": "International Docking System Standard (IDSS) Interface Definition Document, revision E, 2016: an 800 mm passage. https://www.internationaldockingstandard.com/ (from memory, unverified).",
    "cbm": "Common Berthing Mechanism on the International Space Station: a 50 inch (1.27 m) square passage (from memory, unverified).",
    "authored": "authored for play and pictures; in the fudge register",
    "wiki-engines": "Wikipedia, Comparison of orbital rocket engines, the Mass (kg) column, read 28 Nov 2026 (RS-25 3,526; F-1 8,391; J-2 1,438; Merlin 1D FT 470; AJ10-190 118). https://en.wikipedia.org/wiki/Comparison_of_orbital_rocket_engines (unverified: the page does not say dry or wet; liquid rows carry no 'with fuel' label).",
    "nasa-std-5001b": "NASA-STD-5001B with Change 3 (2022), Structural design and test factors of safety for spaceflight hardware, section 4.2.1 Table 1: metallic structures, ultimate design factor 1.4, yield design factor 1.25 (protoflight). https://standards.nasa.gov/standard/nasa/nasa-std-5001 (unverified).",
    "nasa-tnd6876": "Szabo, S. V. and Groesbeck, W. A. 1972, Centaur space vehicle pressurized propellant feed system tests, NASA TN D-6876, page 20: the flight-weight Centaur tank 'was structurally limited to maximum tank pressures of 19.6 N/cm2 (28.5 psia) in the hydrogen tank and 27.6 N/cm2 (40.0 psia) in the liquid oxygen tank'. https://ntrs.nasa.gov/api/citations/19720025206/downloads/19720025206.pdf (unverified).",
    "nasa-apollo13-ch3": "Report of the Apollo 13 Review Board (1970), chapter 3, description of the Apollo 13 space vehicle: S-IC/S-II interstage weight 10,460 lb, read from a search summary of the copy at http://large.stanford.edu/courses/2012/ph240/johnson1/apollo/docs/ch3.pdf (unverified).",
    "nss-iss-elements": "International Space Station reference guide, Elements chapter (NASA; the copy at nss.org, an edition before Node 3 flew): Destiny length 8.5 m, diameter 4.3 m, mass 14,515 kg; Node 1 length 5.5 m, diameter 4.3 m, mass 11,895 kg. https://nss.org/wp-content/uploads/2017/07/ISS-International-Space-Station-03-Elements.pdf (unverified).",
    "nasa-iss-atcs": "NASA, International Space Station active thermal control system overview: 'Each Radiator ORU measures 76.4 feet (23.3 meters) by 11.2 feet (3.4 meters) and weighs 2,475 pounds (1,122.64 kilograms)'. https://www.nasa.gov/wp-content/uploads/2021/02/473486main_iss_atcs_overview.pdf (unverified).",
    "jpl-dawn-launch": "NASA/JPL 2007, Dawn launch press kit, Quick Facts: 'Two 8.3-meter-by-2.3-meter (27-foot-by-8-foot) solar panels ... Each wing weighs almost 63 kilograms (139 pounds).' https://www.jpl.nasa.gov/news/press_kits/dawn-launch.pdf (unverified).",
    "wiki-mplm": "Wikipedia, Multi-Purpose Logistics Module, specifications: length 6.6 m, width 4.57 m, mass 4,082 kg empty, read 28 Nov 2026 (the body text says about 4,400 kg). https://en.wikipedia.org/wiki/Multi-Purpose_Logistics_Module (unverified).",
    "wiki-et": "Wikipedia, Space Shuttle external tank, read 29 Nov 2026: 'The Super Lightweight Tank (SLWT) was first flown in 1998 on STS-91'; the original tank 'was fabricated from 2219 aluminum alloy'; 'AL 2195 is an Al-Li alloy ... used for the SLW version of the ET'. https://en.wikipedia.org/wiki/Space_Shuttle_external_tank (unverified).",
    "eoportal-srtm": "eoPortal, SRTM (Shuttle Radar Topography Mission): 'The mast is a truss structure that consists of 87 cubical sections (referred to as bays) with a total mass of 360 kg', deployed 'to a length of 60 m'; Farr and Kobrick 2000 (NTRS 20000053500): bays 'each about 70x80 cm', carbon-fibre longerons with titanium wire cross-braces. https://www.eoportal.org/satellite-missions/srtm (unverified).",
    "wiki-timberwind": "Wikipedia, Project Timberwind, the Timberwind 45 table, read 25 Dec 2026: a particle-bed nuclear rocket heating hydrogen, vacuum thrust 441.3 kN, sea-level thrust 392.8 kN, specific impulse 1000 s in vacuum and 890 s at sea level, engine mass 1,500 kg. A design; the programme ended in 1994 before an engine flew. https://en.wikipedia.org/wiki/Project_Timberwind (unverified).",
    "wiki-rl10": "Wikipedia, RL10, the versions table, read 29 Nov 2026: RL10A-3C dry mass '131 kg (289 lb)', RL10A-3S '134 kg (296 lb)'. https://en.wikipedia.org/wiki/RL10 (unverified).",
    "wiki-lr87": "Wikipedia, Aerojet LR87, the engine table, read 29 Nov 2026: Mass row 'LR87-11 758 kg' for the two-chamber engine (Aerojet model AJ23-139). https://en.wikipedia.org/wiki/Aerojet_LR87 (unverified).",
    "purdue-lr91": "Purdue School of Aeronautics and Astronautics propulsion pages, LR91-AJ-11: 'Weight 1314 lb'; 'similar to one chamber of the LR87-AJ-11'. https://engineering.purdue.edu/~propulsi/propulsion/rockets/liquids/lr91aj11.html (unverified).",
    "nasa-tnd6850": "Rogers, W. F. 1972, Apollo experience report: lunar module landing gear subsystem, NASA TN D-6850, Table III, Apollo 11 landing-gear component weight summary: 'Total 486.5' lb for the four legs (the text says about 456 lb); footpad centres 167.57 in from the vehicle axis. https://www.nasa.gov/wp-content/uploads/static/history/alsj/tnD6850LMLandingGearSubsytem.pdf (unverified).",
    "jpl-descanso-voyager": "Ludwig, R. and Taylor, J. 2002, Voyager telecommunications, JPL DESCANSO design and performance summary series, article 4: 'a 3.66-m diameter main reflector'; Table 3-3 'SXA structure, including main reflector 50.9' kg. https://descanso.jpl.nasa.gov/DPSummary/Descanso4--Voyager_new.pdf (unverified).",
    "geometry": "geometry: volume is length times radius squared (a lathe's frustums); outer area its side and ends",
    "base-light": "packs/base-light sensing.default_fits, tech today (each instrument cited there: Rosetta OSIRIS, WISE, an X-ray monitor, a radio receiver).",
    "galex": "Martin, D. C. et al. 2005, The Galaxy Evolution Explorer: a space ultraviolet survey mission, ApJ 619, L1: a 50 cm telescope imaging 135 to 280 nm. doi:10.1086/426387 (unverified).",
    "ralph": "Reuter, D. C. et al. 2008, Ralph: a visible/infrared imager for the New Horizons Pluto/Kuiper Belt mission, Space Sci. Rev. 140, 129: a 75 mm aperture; LEISA images 1.25 to 2.5 um at a resolving power of about 240. doi:10.1007/s11214-008-9375-7 (unverified).",
    "cassini-mag": "Dougherty, M. K. et al. 2004, The Cassini magnetic field investigation, Space Sci. Rev. 114, 331: the magnetometers and their boom. doi:10.1007/s11214-004-1432-2. Its fluxgate's noise, 'better than 5 pT/√Hz at 1 Hz' measured on the ground: Imperial College London, Cassini magnetometer instrument page, https://www.imperial.ac.uk/space-and-atmospheric-physics/research/missions-and-projects/space-missions/cassini/mag_instrument/.",
}

# Engine dry masses (CM14c part 3): a cited published table, keyed by GCAT's engine name. An engine not listed here
# keeps "mass_t" in its to_read and its build says "needs part masses"; never a guessed mass.
ENGINE_KG = {
    "F-1": (8391.0, "the page's F-1 row"),
    "J-2": (1438.0, "the page's J-2 row"),
    "SSME": (3526.0, "the page's RS-25 row (the Space Shuttle Main Engine)"),
    "Merlin 1D-5": (470.0, "the page's Merlin 1D FT row, whose 845 kN sea-level thrust matches GCAT's figure"),
    "AJ10-190": (118.0, "the page's AJ10-190 row"),
    # CM14e: three more, each from the engine's own page (the comparison table has no row for them).
    "RL10A-3": (131.0, "the version table's RL10A-3C row, the nearest listed to the A-3 GCAT names", "wiki-rl10"),
    "LR87AJ11": (379.0, "half the 758 kg of the two-chamber LR87-11 assembly: GCAT counts each chamber as an engine (two on the stage)", "wiki-lr87"),
    "LR91AJ11": (596.0, "1,314 lb, the page's weight, in kilograms", "purdue-lr91"),
}

# Mass by kind (CM14c part 3c): a generic part with no sizing block of its own weighs what one flown example of its
# kind weighs per square metre or per cubic metre of the same measure the part's own figure uses (outer area for a
# panel, length times radius squared for a can). One row per kind, each cited and editable; the kinds with no row
# (shields and bays; legs carry one flown leg's mass, CM14e) still say "needs part masses". The loop: a sizing block per kind (F-CM14c-kind-mass).
PI = 3.141592653589793



# YD17a: an engine names the reactant mix it burns (a base-reference `mixes` row) and any
# reaction mass it carries besides, not the substances its tanks hold. GCAT's propellant
# pairs (as sheet substances in sol-today's parts.json) to mixes; the A-4 burned its alcohol
# watered to 75%, so it carries water.
MIX_OF_FUELS = {
    ("o2", "h2"): ("hydrogen-oxygen", []),
    ("o2", "rp-1"): ("kerosene-oxygen", []),
    ("o2", "ethanol", "h2o"): ("ethanol-oxygen", ["water"]),
    ("n2o4", "n2h4"): ("hydrazine-nto", []),
    ("n2o4", "n2h4", "udmh"): ("aerozine-nto", []),
    ("n2o4", "mmh"): ("mmh-nto", []),
    ("htpb-ap-al",): ("solid-htpb", []),
    ("pban-ap-al",): ("solid-pban", []),
    ("xe",): ("xenon", []),
}


def mix_of(e):
    mix, carries = MIX_OF_FUELS[tuple(e["fuels"])]
    return {"mix": mix, **({"carries": carries} if carries else {})}

def _can(m_kg, length_m, diameter_m):
    return m_kg / (PI * (diameter_m / 2) ** 2 * length_m)


MASS_BY_KIND = [
    {"kind": "solar", "per": "area_m2", "v": round(63.0 / (8.3 * 2.3), 4), "unit": "kg m-2", "src": "jpl-dawn-launch", "check": "unverified",
     "why": "a Dawn solar wing: almost 63 kg over 8.3 m by 2.3 m"},
    {"kind": "radiator", "per": "area_m2", "v": round(1122.64 / (23.3 * 3.4), 4), "unit": "kg m-2", "src": "nasa-iss-atcs", "check": "unverified",
     "why": "an ISS heat rejection radiator: 1,122.64 kg over 23.3 m by 3.4 m deployed"},
    {"kind": "habitat", "per": "volume_m3", "v": round(_can(14515.0, 8.5, 4.3), 4), "unit": "kg m-3", "src": "nss-iss-elements", "check": "unverified",
     "why": "the ISS Destiny laboratory: 14,515 kg in a can 8.5 m long and 4.3 m across, before racks"},
    {"kind": "node", "per": "volume_m3", "v": round(_can(11895.0, 5.5, 4.3), 4), "unit": "kg m-3", "src": "nss-iss-elements", "check": "unverified",
     "why": "ISS Node 1: 11,895 kg in a can 5.5 m long and 4.3 m across"},
    {"kind": "pod", "per": "volume_m3", "v": round(_can(4082.0, 6.6, 4.57), 4), "unit": "kg m-3", "src": "wiki-mplm", "check": "unverified",
     "why": "the Multi-Purpose Logistics Module: 4,082 kg empty in a can 6.6 m long and 4.57 m across"},
    # CM14e: a dish by the disc of its aperture, from the one flown dish whose structure has a published mass.
    {"kind": "dish", "per": "area_m2", "v": round(50.9 / (PI * (3.66 / 2) ** 2), 4), "unit": "kg m-2", "src": "jpl-descanso-voyager", "check": "unverified",
     "why": "Voyager's high-gain antenna: 50.9 kg of structure with its main reflector, 3.66 m across"},
    # Hull sections with nothing inside: one flown skin-and-stringer ring by its side's area.
    {"kind": "shell", "per": "area_m2", "v": round(10460 * 0.45359237 / (PI * 33 * 18 * 0.3048 ** 2), 4), "unit": "kg m-2", "src": "nasa-apollo13-ch3", "check": "unverified",
     "why": "the Saturn V's ring between its first and second stages: 10,460 lb, 33 ft across and about 18 ft long (the length is from memory, still to be read)"},
]


# Trusses (CM14d; Alex 29 Nov 01:37: "It will be a volume of triangles. A percentage of the total volume in the
# strongest alloy available at that time ... high tech will have new alloys but nothing magical"). A truss weighs a
# share of the cylinder it fills, in the strongest structural alloy flown by the build's year (the lowest density
# over yield strength). The share is set for the reference alloy and scales as its strength over the chosen alloy's:
# the same load in a stronger alloy needs thinner members. The share is authored (Alex: "Can be estimated"); the
# flown cross-check is the SRTM mast, a carbon-fibre lattice carrying almost nothing: 360 kg in 60 m of 0.79 m bays,
# 9.6 kg per cubic metre of its box, a third of what the share gives in 2219. Register: F-CM14d-truss-fill.
STRUCTURE = {
    "kinds": ["truss"],
    "fill": {"v": 0.01, "unit": "", "src": "authored", "check": "unverified",
             "why": "one hundredth of the truss's cylinder is metal, in the reference alloy (cross-check: the SRTM mast, 9.6 kg/m3 of its box in carbon fibre)",
             "cross_check": "eoportal-srtm"},
    "ref_alloy": "al-2219-t87",
    "alloys": [
        {"id": "al-2219-t87", "why": "the Saturn and Shuttle tank alloy; the original Shuttle external tank", "src": "wiki-et"},
        {"id": "al-2195-t8", "from": 1998, "why": "first flown on the Shuttle's super lightweight external tank, STS-91, 1998", "src": "wiki-et"},
    ],
}


# The ship broker (CM16 part 1, Alex 29 Nov 02:04 to 02:26: "Build it for me", a broker drawing the ship up from a plain
# sentence). Its own choices, authored and said, read by renderer ship-broker.ts: how hard she pushes at the start of
# the first burn by pace (engines are added until the push is reached), how long a tank grows before another goes
# behind it, and when the sums are called runaway. Cross-check for the push: the third stage of a Moon rocket
# leaving Earth orbit, one J-2 (1.023 MN, GCAT) under about 165 t, starts near 0.6 g. Register: F-CM16-broker-choices.
BROKER = {
    "start_g": {"cheap": 0.1, "fast": 0.3},
    "tank_fineness": 3.0,
    "runaway_ratio": 50.0,
    "src": "authored",
    "why": "the broker's own choices: a tenth of a g at the start for the cheap way and three tenths for the fast way "
           "(a Moon rocket's third stage left Earth orbit near 0.6 g); tanks up to three times as long as they are wide; "
           "past fifty times her own mass in propellant the sums are called runaway",
}

# Crew fittings (fit-out, CM14f; Alex 29 Nov 02:17: "high-g couches ... best done on the ship designer itself"). Each
# holds one person and is fitted by count; the crew limits (ship flight design 8B, TV17) read which are fitted. The g
# a person takes in each comes from TV17's cited tolerance table, not from here; only Alex's liquid-couch figure is
# said, marked as his and unverified (ship flight design question 18, accepted 29 Nov 02:26). No masses typed.
FITTINGS = [
    {"id": "seat", "name": "seat", "does": "sits a person upright for a burn"},
    {"id": "couch", "name": "reclined couch", "does": "lays a person back against the push, so the blood stays in the head"},
    {"id": "liquid-couch", "name": "liquid couch", "does": "floats a person in fluid, so the push spreads over the whole body",
     "g_said": "about 10 g (Alex's figure, 29 Nov 2026, unverified until the crew limits read a source)"},
    {"id": "berth", "name": "sleep berth", "does": "a bunk for the long coast; no help under a hard push"},
]

# The ship a weapon's rings are drawn against on the Fit out tab (CM14g): one the same size and push as the build, under a
# skin of aluminium. The skin's thickness is a starting value, the GM's to change; the kernel works out what it
# takes to burn through from the sheet's heats. Register: F-CM14g-weapon-target.
WEAPON_TARGET = {"material": "aluminium", "thickness_m": 0.003, "src": "authored",
                 "why": "a ship the size of this one, pushing as hard, under 3 mm of aluminium (the sheet gives pure aluminium every heat it takes to burn through; the tank wall alloy has only its strength and density)"}

# Tank walls (CM14c part 3): what the thin-wall block sse.ship.tank_wall_mass reads besides the room. The design
# pressure is a flown upper stage's oxygen tank limit (the higher of its two, so a hydrogen tank errs heavy); the
# wall stress is the alloy's strength over NASA-STD-5001B's factors; the alloy is the master data sheet's row.
PSIA_PA = 0.45359237 * 9.80665 / 0.0254 ** 2
TANK_WALL = "al-2219-t87"


def tank_wall_figures():
    return {
        "design_pressure_pa": fig(round(40.0 * PSIA_PA, 0), "Pa", "nasa-tnd6876", check="unverified", why="40.0 psia, the Centaur oxygen tank's structural limit (its hydrogen tank's is 28.5 psia)"),
        "ultimate_factor": fig(1.4, "", "nasa-std-5001b", check="unverified", why="ultimate design factor for metallic structures"),
        "yield_factor": fig(1.25, "", "nasa-std-5001b", check="unverified", why="yield design factor for metallic structures, protoflight"),
    }


# The base palette's names are physics names (ruling 14A.5) and never a named screen ship (house rule; ruling 14A.3).
REFUSED = [r"atomic\s*rockets?", r"projectrho", r"\bliberator\b", r"millennium falcon", r"\bserenity\b", r"rocinante", r"nostromo", r"discovery one"]


def refuse_names(parts):
    bad = [p["name"] for p in parts if any(re.search(rx, p["name"], re.I) for rx in REFUSED)]
    if bad:
        raise SystemExit(f"build-base-parts: names the base palette may not carry (ruling 14A.5): {bad}")


def fig(v, unit, src, mark="cited", **kw):
    f = {"v": v, "unit": unit, "src": src, "mark": mark}
    f.update(kw)
    return f


def axial(size, lines, length):
    """Front and behind points on the axis, for a stage or module."""
    return [
        {"id": "front", "place": "front", "size_m": size, "lines": lines, "at": [length, 0, 0], "facing": [1, 0, 0]},
        {"id": "behind", "place": "behind", "size_m": size, "lines": lines, "at": [0, 0, 0], "facing": [-1, 0, 0]},
    ]


# How a part folds (YD19, Shipyard design 21 point 7), in the part's own frame: x along it from its stern, y the way it
# reaches out from the hull it is clipped to. Pose 0 is the shape as drawn. A wing (a panel, a radiator) folds about its
# root line until it lies along the hull; a leg swings about its upper end until it lies up the hull. The angles are a
# plain quarter and half turn: how a wing folds is the maker's choice, and any part may state another.
# The splayed leg at its own size: how far down it reaches and how far out, metres.
SPLAY = (4.0, 2.6)


def splayed_form(L, reach):
    """A braced landing leg in the look of the For All Mankind landers', with its hull side on the part's own edge. It clips to
    any hull, so its struts end just inside that edge; theirs (forms_fam.py `leg`) are told how wide their own hull is drawn."""
    sys.path.insert(0, str(ROOT / "scripts" / "for-all-mankind"))
    from forms_fam import GOLD, OURS, form, hull, r3, rods
    r, foot, knee, low = 0.035 * L, 0.17 * L, [r3(L * 0.45), 0, r3(reach * 0.6)], r3(L * 0.948)
    f = form(L, 0.12, [
        rods([[[r3(L * 0.97), 0, -0.1], knee, r], [knee, [r3(0.05 * L), 0, r3(reach)], r3(r * 0.75)]], r, **GOLD),
        rods([[[low, r3(s * 0.1 * reach), -0.16 * L], knee, r3(r * 0.6)] for s in (1, -1)] + [[[r3(L * 0.95), r3(s * 0.24 * reach), -0.12], knee, r3(r * 0.4)] for s in (1, -1)], r3(r * 0.5), material="truss-metal"),
        hull([(0, r3(foot * 0.72)), (r3(0.012 * L), r3(foot)), (r3(0.03 * L), r3(foot)), (r3(0.05 * L), r3(foot * 0.3)), (r3(0.075 * L), r3(r))], at=[0, 0, r3(reach)], material="paint-aluminium"),
    ], None, OURS)
    down = lambda at: [at[0], at[1], round(at[2] - reach / 2, 3)]
    for b in f["bodies"]:
        if "rods" in b:
            b["rods"] = [[down(r[0]), down(r[1]), *r[2:]] for r in b["rods"]]
        else:
            b["at"] = down(b["at"])
    return {**f, "size": {"length_m": L, "radius_m": reach / 2}}


FOLDS = {"solar": "wing", "radiator": "wing", "legs": "leg"}


def fold_of(p):
    """The part's fold, for the kinds that commonly stow; none for one that already states a motion."""
    how = FOLDS.get(p["kind"])
    if p.get("motion") or how is None:
        return None
    if how == "wing":
        return {"kind": "hinge", "axis": [1, 0, 0], "at": [0, 0, 0], "poses": {"out": 0, "stowed": 90}}
    return {"kind": "hinge", "axis": [0, 0, 1], "at": [p["shape"]["length_m"], 0, 0], "poses": {"down": 0, "stowed": -180}}


def hull_ports(size, lines, length, radius, n=4):
    """n ports round the middle, evenly; clock 0 is up (+z), 90 towards +y."""
    import math
    out = []
    for k in range(n):
        a = 2 * math.pi * k / n
        y, z = math.sin(a), math.cos(a)
        out.append({"id": f"port{k + 1}", "place": "port", "size_m": size, "lines": lines, "at": [length / 2, round(radius * y, 9), round(radius * z, 9)], "facing": [0, round(y, 12), round(z, 12)]})
    return out


def first_flights():
    """The first orbital launch year of each vehicle family in the Sol today launch list."""
    cat = json.loads((SOL / "catalogue.json").read_text())
    col = cat["launch_columns"]
    iv, idate = col.index("vehicle"), col.index("date_utc")
    first = {}
    for row in cat["launches"]:
        v, y = row[iv], int(row[idate][:4])
        if v not in first or y < first[v]:
            first[v] = y
    return first


def vehicle_year(vehicle, first):
    """A parts.json vehicle id to its family's first orbital launch ("Falcon 9 FT5" is listed as "Falcon 9")."""
    if vehicle in first:
        return first[vehicle], "first orbital launch of the vehicle in GCAT's launch list"
    best = None
    for name, y in first.items():
        if vehicle.startswith(name) and (best is None or len(name) > len(best[0])):
            best = (name, y)
    if best:
        return best[1], f"first orbital launch of the {best[0]} family in GCAT's launch list (this variant may be later)"
    return None, None


# Stages that never reached orbit are not in the launch list; their first flight is given here, marked.
SUBORBITAL = {"V-2": (1942, "first successful flight, 3 October 1942 (from memory, unverified)")}


def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def real_parts():
    parts_json = json.loads((SOL / "parts.json").read_text())
    craft = {c["id"]: c for c in json.loads((SOL / "craft.json").read_text())["craft"]}
    first = first_flights()
    stage_year = {}
    for v in parts_json["vehicles"]:
        y, why = vehicle_year(v["id"], first)
        for s in v["stack"]:
            if y is not None and (s["stage"] not in stage_year or y < stage_year[s["stage"]][0]):
                stage_year[s["stage"]] = (y, why)
    out = []
    engine_host = {}
    for s in parts_json["stages"]:
        L, D = s["length_m"], s["diameter_m"]
        p = {
            "id": f"stage-{slug(s['id'])}",
            "name": f"{s['id']} stage",
            "kind": "stage",
            "alone": True,
            "figures": {
                "wet_t": fig(s["wet_t"], "t", GCAT),
                "dry_t": fig(s["dry_t"], "t", GCAT),
                "propellant_t": fig(round(s["wet_t"] - s["dry_t"], 6), "t", GCAT, "derived", why="wet less dry"),
                "engine_count": fig(s["engine_count"], "", GCAT),
                "burn_s": fig(s["burn_s"], "s", GCAT),
            },
            "points": axial(D, ["propellant", "power"], L),
            "shape": {"hint": "lathe", "length_m": L, "radius_m": D / 2},
            "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "real hardware comes in the size it flew"},
            "maker": s["maker"],
            "engine": f"engine-{slug(s['engine'])}",
            "credit": GCAT,
        }
        if s["id"] in stage_year:
            p["year"], p["year_src"] = stage_year[s["id"]][0], stage_year[s["id"]][1]
        elif s["id"] in SUBORBITAL:
            p["year"], p["year_src"] = SUBORBITAL[s["id"]]
        out.append(p)
        engine_host.setdefault(s["engine"], (s, p.get("year")))
    craft_engines = {}
    for name, c in parts_json["craft"].items():
        for e in c.get("engines", []):
            craft_engines.setdefault(e, name)
    year_of_craft = {}
    for c in craft.values():
        if c.get("cospar"):
            year_of_craft[c["name"]] = int(c["cospar"][:4])
    for e in parts_json["engines"]:
        figures = {"exhaust_km_s": fig(e["exhaust_km_s"], "km s-1", GCAT, "derived", why="GCAT's specific impulse times the master data sheet's standard gravity"), "isp_s": fig(e["isp_s"], "s", GCAT)}
        if e.get("thrust_n") is not None:
            figures["thrust_n"] = fig(e["thrust_n"], "N", GCAT)
        to_read = list(e.get("to_read", []))
        if e["id"] in ENGINE_KG:
            m, why, *src = ENGINE_KG[e["id"]]
            figures["dry_t"] = fig(m / 1e3, "t", src[0] if src else "wiki-engines", check="unverified", why=why)
            to_read = [x for x in to_read if x != "mass_t"]
        host = engine_host.get(e["id"])
        # The bell's size is not in the catalogue: drawn to fit its stage's cluster (estimated), or small on a craft.
        if host:
            s, y = host
            y = y if y is not None else SUBORBITAL.get(s["id"], (None,))[0]
            r = 0.8 * (s["diameter_m"] / 2) / max(1, s["engine_count"]) ** 0.5
            year, ysrc = y, "first flight of the stage it flew on"
        else:
            flew = craft_engines.get(e["id"], "")
            year = next((y for n, y in sorted(year_of_craft.items()) if flew and n.startswith(flew)), None)
            r, ysrc = 0.25, "launch of the craft it flew on (COSPAR id)"
        p = {
            "id": f"engine-{slug(e['id'])}",
            "name": f"{e['id']} engine",
            "kind": "engine",
            "alone": False,
            "figures": figures,
            "points": [{"id": "mount", "place": "front", "size_m": round(2 * r, 9), "lines": ["propellant", "power"], "at": [2.2 * r, 0, 0], "facing": [1, 0, 0]}],
            "shape": {"hint": "lathe", "length_m": round(2.2 * r, 9), "radius_m": round(r, 9), "profile": [[0, 1], [0.7, 0.45], [1, 0.35]], "shape_src": "estimated: a bell sized to fit its stage's cluster; the real size is to be read"},
            "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "real hardware comes in the size it flew"},
            "maker": e["maker"],
            **mix_of(e),
            **({"cooled": False} if slug(e["id"]) in {slug(x) for x in UNCOOLED} else {}),
            "energy_from": e["energy_from"],
            "to_read": to_read,
            "credit": GCAT,
        }
        if year is not None:
            p["year"], p["year_src"] = year, ysrc
        out.append(p)
    # Power sources, arrays and dishes from the craft that flew them.
    for c in craft.values():
        year = int(c["cospar"][:4]) if c.get("cospar") else None
        for pw in c.get("power", []):
            n = pw.get("count", 1)
            figures = {"electric_w": fig(pw["electric_w"] / n, "W", NSSDCA, why=f"each of {n}; {pw.get('electric_w_is', 'as the source states it')}") if n > 1 else fig(pw["electric_w"], "W", NSSDCA)}
            if pw.get("mass_t") is not None:
                figures["mass_t"] = fig(pw["mass_t"], "t", NSSDCA)
            if pw["kind"] == "solar-array":
                span = pw.get("panel_m", [None, None])[1]
                width = pw.get("panel_m", [None, None])[0]
                if span is None or width is None:
                    continue  # no size given: wait until it is read
                figures = {"electric_w_at_1_au": fig(pw["electric_w"] / n, "W", NSSDCA, why=f"each of {n} wings, at 1 au"), "area_m2": fig(width * span, "m2", NSSDCA, "derived", why="width times span")}
                p = {"id": f"array-{slug(c['id'])}", "name": f"solar array wing (as on {c['name']})", "kind": "solar", "alone": False, "figures": figures,
                     "points": [{"id": "root", "place": "hull", "size_m": 0.8, "lines": ["power"], "at": [width / 2, 0, 0], "facing": [0, -1, 0]}],
                     "shape": {"hint": "panel", "length_m": width, "radius_m": 0.05, "span_m": span},
                     "scale": {"law": "area", "stretch": True, "widen": True, "with_area": ["electric_w_at_1_au", "area_m2"], "src": "geometry: an array's output at a given sunlight follows its area"}}
            else:
                size = pw.get("size_m")
                if not size:
                    p = None
                else:
                    p = {"id": f"power-{slug(pw['id'])}", "name": f"{'radioisotope generator' if pw['kind'] == 'radioisotope' else pw['kind'].replace('-', ' ')} (as on {c['name']})", "kind": "power", "alone": False, "figures": figures,
                         "points": [{"id": "base", "place": "hull", "size_m": 0.8, "lines": ["power"], "at": [size["length"] / 2, 0, -size["diameter"] / 2], "facing": [0, 0, -1]}],
                         "shape": {"hint": "lathe", "length_m": size["length"], "radius_m": size["diameter"] / 2},
                         "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "real hardware comes in the size it flew"}}
                # Its output law (decay, sunlight) stays in the Sol today pack's craft record, where the kernel reads it.
            if p:
                if year:
                    p["year"], p["year_src"] = year, "launch of the craft it flew on (COSPAR id)"
                p["credit"] = NSSDCA
                out.append(p)
        dish = c.get("dimensions", {}).get("high_gain_dish_m")
        if dish:
            p = {"id": f"dish-{slug(c['id'])}", "name": f"high-gain dish, {dish} m (as on {c['name']})", "kind": "dish", "alone": False,
                 "figures": {"aperture_m": fig(dish, "m", NSSDCA), "area_m2": fig(round(PI * (dish / 2) ** 2, 6), "m2", "geometry", "derived", why="the disc of its aperture")},
                 "points": [{"id": "base", "place": "hull", "size_m": 0.8, "lines": ["power"], "at": [0, 0, 0], "facing": [-1, 0, 0]}],
                 "shape": {"hint": "dish", "length_m": round(dish / 4, 9), "radius_m": dish / 2},
                 "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "real hardware comes in the size it flew"},
                 "credit": NSSDCA}
            if year:
                p["year"], p["year_src"] = year, "launch of the craft it flew on (COSPAR id)"
            out.append(p)
    bay = craft.get("sts-1-columbia", {}).get("payload_bay_m")
    if bay:
        p = {"id": "bay-sts-1-columbia", "name": f"payload bay, {bay[0]} by {bay[1]} m (as on Columbia)", "kind": "bay", "alone": False,
             "figures": {"bay_radius_m": fig(bay[0] / 2, "m", NSSDCA, "derived", why="half the stated width"), "bay_length_m": fig(bay[1], "m", NSSDCA)},
             "points": [{"id": "mouth", "place": "bay", "size_m": bay[0], "lines": ["power"], "at": [bay[1] / 2, 0, bay[0] / 2], "facing": [0, 0, 1]}],
             "shape": {"hint": "lathe", "length_m": bay[1], "radius_m": bay[0] / 2},
             "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "real hardware comes in the size it flew"},
             "year": 1981, "year_src": "launch of the craft it flew on (COSPAR id)", "credit": NSSDCA}
        out.append(p)
    return out


PORTS = [
    {"size_m": 0.8, "name": "crew passage (docking standard)", "src": "idss", "check": "unverified"},
    {"size_m": 1.27, "name": "berthing passage", "src": "cbm", "check": "unverified"},
    {"size_m": 2.0, "name": "small module or pod", "src": "authored"},
    {"size_m": 4.0, "name": "module or pod", "src": "authored"},
    {"size_m": 10.0, "name": "large module, pod or hangar", "src": "authored"},
]


def generic_parts():
    """Primitives with no year: geometry only, sizes on the standard, stretch and widen by their law."""
    vol = lambda: {"law": "volume", "stretch": True, "widen": True, "with_volume": ["volume_m3"], "src": "geometry"}
    out = []
    for size in (2.0, 4.0, 10.0):
        r = size / 2
        L = 2 * size
        V = round(3.141592653589793 * r * r * L, 6)
        tag = f"{size:g} m"
        out.append({"id": f"tank-{tag.replace(' ', '')}", "name": f"propellant tank, {tag} across", "kind": "tank", "alone": False,
                    "figures": {"volume_m3": fig(V, "m3", "geometry", "derived", why="length times radius squared"), **tank_wall_figures()},
                    "wall_material": TANK_WALL,
                    "points": axial(size, ["propellant"], L) + hull_ports(0.8, ["propellant"], L, r, 2),
                    "shape": {"hint": "lathe", "length_m": L, "radius_m": r}, "scale": vol(),
                    "to_read": ["insulation, ends, welds and fittings (the thin-wall block weighs the wall alone)"]})
        out.append({"id": f"habitat-{tag.replace(' ', '')}", "name": f"habitat can, {tag} across", "kind": "habitat", "alone": True,
                    "figures": {"volume_m3": fig(V, "m3", "geometry", "derived", why="length times radius squared")},
                    "points": axial(min(size, 1.27) if size < 4 else 1.27, ["air", "people", "power"], L) + hull_ports(0.8, ["air", "people", "power"], L, r, 4),
                    "shape": {"hint": "lathe", "length_m": L, "radius_m": r}, "scale": vol(),
                    "to_read": ["berths from the room per person (base-ships crew rule), worked out by the kernel"]})
        out.append({"id": f"pod-{tag.replace(' ', '')}", "name": f"cargo pod, {tag} across", "kind": "pod", "alone": True,
                    "figures": {"volume_m3": fig(V, "m3", "geometry", "derived", why="length times radius squared")},
                    "points": [{"id": "clamp", "place": "port", "size_m": size, "lines": [], "at": [L / 2, 0, -r], "facing": [0, 0, -1]}],
                    "shape": {"hint": "box", "length_m": L, "radius_m": r, "span_m": size},
                    "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "standard sizes, so a frame freighter's pods fit any frame (ruling 14A.6)"}})
    out.append({"id": "node-4", "name": "docking node, four ports", "kind": "node", "alone": True,
                "figures": {"volume_m3": fig(round(3.141592653589793 * 1.0 * 1.0 * 2.5, 6), "m3", "geometry", "derived", why="length times radius squared")},
                "points": axial(0.8, ["air", "people", "power"], 2.5) + hull_ports(0.8, ["air", "people", "power"], 2.5, 1.0, 4),
                "shape": {"hint": "lathe", "length_m": 2.5, "radius_m": 1.0},
                "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "authored"}})
    # A crew wheel's own pieces (CW1): a drum its spokes stand out from, twelve ports round it so that two, three, four,
    # six or twelve share it evenly, and a spoke with a port at its far end. The rooms at their ends are any habitat.
    crew = ["air", "people", "power"]
    out.append({"id": "wheel-hub", "name": "wheel hub, twelve ports", "kind": "node", "alone": False,
                "figures": {"volume_m3": fig(round(PI * 2.5 * 2.5 * 4.0, 6), "m3", "geometry", "derived", why="length times radius squared")},
                "points": axial(1.27, crew, 4.0) + hull_ports(1.27, crew, 4.0, 2.5, 12),
                "shape": {"hint": "lathe", "length_m": 4.0, "radius_m": 2.5}, "scale": vol()})
    out.append({"id": "wheel-spoke", "name": "wheel spoke, a ladder way", "kind": "node", "alone": False,
                "figures": {"volume_m3": fig(round(PI * 0.9 * 0.9 * 14.0, 6), "m3", "geometry", "derived", why="length times radius squared")},
                "points": [axial(1.27, crew, 14.0)[1], {"id": "tip", "place": "port", "size_m": 1.27, "lines": crew, "at": [14.0, 0, 0], "facing": [1, 0, 0]}],
                "shape": {"hint": "lathe", "length_m": 14.0, "radius_m": 0.9}, "scale": vol()})
    out.append({"id": "truss", "name": "truss or spine", "kind": "truss", "alone": False, "figures": {},
                "points": axial(1.27, ["power", "propellant"], 10.0) + hull_ports(1.27, ["power", "propellant"], 10.0, 0.5, 4),
                "shape": {"hint": "truss", "length_m": 10.0, "radius_m": 0.5},
                "scale": {"law": "volume", "stretch": True, "widen": True, "src": "geometry"},
                "to_read": ["mass from strength for weight (base-tech materials) and the load it carries"]})
    out.append({"id": "boom", "name": "boom (sensors clear of the ship)", "kind": "truss", "alone": False, "figures": {},
                "points": axial(0.8, ["power"], 5.0),
                "shape": {"hint": "truss", "length_m": 5.0, "radius_m": 0.1},
                "scale": {"law": "volume", "stretch": True, "widen": False, "src": "geometry"}})
    for kind, name, line in (("solar", "solar array panel", "power"), ("radiator", "radiator panel", "power")):
        out.append({"id": f"{kind}-panel", "name": name, "kind": kind, "alone": False,
                    "figures": {"area_m2": fig(20.0, "m2", "geometry", "derived", why="length times span, one face")},
                    "points": [{"id": "root", "place": "hull", "size_m": 0.8, "lines": [line], "at": [1.0, 0, 0], "facing": [0, -1, 0]}],
                    "shape": {"hint": "panel", "length_m": 2.0, "radius_m": 0.05, "span_m": 10.0},
                    "scale": {"law": "area", "stretch": True, "widen": True, "with_area": ["area_m2"], "src": "geometry"},
                    "to_read": ["watts (arrays: sunlight at the ship) and heat shed (radiators: their temperature) worked out by the kernel"]})
    out.append({"id": "bay", "name": "bay", "kind": "bay", "alone": False,
                "figures": {"volume_m3": fig(round(3.141592653589793 * 2.0 * 2.0 * 8.0, 6), "m3", "geometry", "derived", why="length times radius squared")},
                "points": [{"id": "mouth", "place": "bay", "size_m": 4.0, "lines": ["power"], "at": [8.0, 0, 0], "facing": [1, 0, 0]}] + axial(4.0, ["power", "propellant"], 8.0),
                "shape": {"hint": "lathe", "length_m": 8.0, "radius_m": 2.0}, "scale": vol()})
    # The same with four flat sides: a garage or a shed standing on its end, a square hold lying along a ship. A vehicle can
    # stand on its floor: in the middle, or half out of the side it is driven in by.
    out.append({"id": "bay-square", "name": "bay, four flat sides", "kind": "bay", "alone": True,
                "figures": {"volume_m3": fig(round(4.0 * 4.0 * 4.0, 6), "m3", "geometry", "derived", why="its floor times its height")},
                "points": [{"id": "mouth", "place": "bay", "size_m": 4.0, "lines": ["power"], "at": [4.0, 0, 0], "facing": [1, 0, 0]}] + axial(4.0, ["power", "propellant"], 4.0)
                          + [{"id": "floor", "place": "port", "size_m": 0.8, "lines": ["power"], "at": [0.1, 0, 0], "facing": [1, 0, 0]}, {"id": "sill", "place": "port", "size_m": 0.8, "lines": ["power"], "at": [0.1, -1.9, 0], "facing": [1, 0, 0]}],
                "shape": {"hint": "lathe", "length_m": 4.0, "radius_m": 2.0, "sides": 4}, "scale": vol()})
    out.append({"id": "dish", "name": "dish antenna", "kind": "dish", "alone": False,
                "figures": {"aperture_m": fig(2.0, "m", "geometry", "derived", why="its diameter"), "area_m2": fig(round(PI * 1.0 ** 2, 6), "m2", "geometry", "derived", why="the disc of its aperture")},
                "points": [{"id": "base", "place": "hull", "size_m": 0.8, "lines": ["power"], "at": [0, 0, 0], "facing": [-1, 0, 0]}],
                "shape": {"hint": "dish", "length_m": 0.5, "radius_m": 1.0},
                "scale": {"law": "area", "stretch": False, "widen": True, "with_area": ["area_m2"], "src": "geometry"},
                "to_read": ["aperture sized from the link it must carry (the link budget block, CM13 part 2)"]})
    # Weapons (fit-out, CM14g; Alex 29 Nov 02:17). What each sends is the kernel's reach block's own terms, so the range
    # rings are worked out (effect_at_range), never typed. The figures are starting values for play, the GM's to change:
    # a megawatt-class laser on a neodymium line and a one-kilogram coilgun slug at 3 km/s. No masses: none is cited.
    out.append({"id": "laser-turret", "name": "laser turret", "kind": "weapon", "alone": False,
                "figures": {"beam_power_w": fig(1e6, "W", "authored", "authored", why="a starting value for play"),
                            "aperture_m": fig(1.0, "m", "authored", "authored", why="its mirror's diameter"),
                            "wavelength_m": fig(1.064e-6, "m", "authored", "authored", why="the neodymium laser line"),
                            "efficiency": fig(0.3, "", "authored", "authored", why="light out over electricity in; the rest is heat")},
                "weapon": {"kind": "beam", "beam_power_w": 1e6, "wavelength_m": 1.064e-6, "aperture_m": 1.0, "efficiency": 0.3},
                "points": [{"id": "mount", "place": "hull", "size_m": 0.8, "lines": ["power"], "at": [1.0, 0, -0.5], "facing": [0, 0, -1]}],
                "shape": {"hint": "lathe", "length_m": 2.0, "radius_m": 0.5},
                "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "authored"},
                "to_read": ["its mass, from its optics, laser and the power it draws"]})
    out.append({"id": "coilgun", "name": "coilgun", "kind": "weapon", "alone": False,
                "figures": {"slug_kg": fig(1.0, "kg", "authored", "authored", why="a starting value for play"),
                            "muzzle_m_s": fig(3000.0, "m s-1", "authored", "authored", why="a starting value for play"),
                            "face_m2": fig(0.01, "m2", "authored", "authored", why="the slug's face, 10 cm square")},
                "weapon": {"kind": "projectile", "mass_kg": 1.0, "muzzle_m_s": 3000.0, "face_m2": 0.01},
                "points": [{"id": "mount", "place": "hull", "size_m": 0.8, "lines": ["power"], "at": [3.0, 0, -0.3], "facing": [0, 0, -1]}],
                "shape": {"hint": "lathe", "length_m": 6.0, "radius_m": 0.3},
                "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "authored"},
                "to_read": ["its mass, from its coils, capacitors and the power it draws"]})
    # Lights (track LT, one light design; Alex 6 Dec 2026: "Ships may have BIGGER lights", "one system for all"). A
    # light part carries the same numbers as a light placed on the ground or a city's (sse-record lights.rs): lumens
    # out, the beam's half-angle, its colour (absent: white) and its light per watt drawn, so the power books can read
    # what it costs. Lumens are starting values for play, the GM's to change; the ship's lamps on the ground (LR6) are
    # floodlights. `carried` lights are a walker's own (a hand lamp), not offered in the ship builder.
    led = fig(130.0, "lm W-1", "authored", "authored", check="unverified",
              why="a white LED's light per watt drawn, about 2020 (from memory, unverified)")
    def light_part(pid, name, lm, beam_deg, why, length_m, radius_m, carried=False, colour_k=None, flash_s=None):
        light = {"flux_lm": lm, "beam_deg": beam_deg, "efficacy_lm_w": led["v"]}
        if colour_k is not None:
            light["colour_k"] = colour_k
        if flash_s is not None:
            light["flash_s"] = flash_s
        part = {"id": pid, "name": name, "kind": "light", "alone": False,
                "figures": {"flux_lm": fig(lm, "lm", "authored", "authored", why=why),
                            "beam_deg": fig(beam_deg, "deg", "authored", "authored", why="the beam's half-angle; 180 shines all round"),
                            "efficacy_lm_w": led},
                "light": light,
                "points": [{"id": "mount", "place": "hull", "size_m": 0.8, "lines": ["power"], "at": [0, 0, -radius_m], "facing": [0, 0, -1]}],
                "shape": {"hint": "lathe", "length_m": length_m, "radius_m": radius_m},
                "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "authored"},
                "to_read": ["its mass, from its lamp, optics and the power it draws"]}
        if carried:
            part["carried"] = True
        return part
    out.append(light_part("floodlight", "floodlight", 20000.0, 30.0,
                          "a large LED floodlight's output (about 150 W drawn), a starting value for play", 0.3, 0.25))
    out.append(light_part("searchlight", "searchlight", 200000.0, 3.0,
                          "a narrow beam of about 2×10^7 candela, a starting value for play", 1.0, 0.75))
    out.append(light_part("beacon", "beacon", 2000.0, 180.0,
                          "an all-round marker lamp seen kilometres off at night, a starting value for play", 0.2, 0.1))
    out.append(light_part("hand-lamp", "hand lamp", 1000.0, 20.0,
                          "a bright hand torch or head lamp, a starting value for play", 0.15, 0.025, carried=True))
    # Hull sections and a swing joint: the plain pieces a hull is made up from between its tanks and rooms (skirts,
    # shoulders, bands, fairings, nose caps). Each end narrows on its own (a build's `ends`). The joint is held at its
    # middle: let out on a cable it swings across it with everything clipped to both its ends.
    shell_area = round(2 * PI * 2.0 * 4.0 + 2 * PI * 2.0 ** 2, 6)
    for sid, name, look in (("hull-section", "hull section", {}), ("hull-section-fluted", "hull section, fluted", {"look": "fluted"}),
                            ("hull-section-flat", "hull section, eight flat sides", {"sides": 8}), ("hull-section-six", "hull section, six flat sides", {"sides": 6})):
        out.append({"id": sid, "name": name, "kind": "shell", "alone": False,
                    "figures": {"area_m2": fig(shell_area, "m2", "geometry", "derived", why="its side and its two ends")},
                    "points": axial(4.0, ["air", "people", "power", "propellant"], 4.0),
                    "shape": {"hint": "lathe", "length_m": 4.0, "radius_m": 2.0, **look},
                    "scale": {"law": "area", "stretch": True, "widen": True, "taper": True, "with_area": ["area_m2"], "src": "geometry"}})
    # A strut plate stands out from a hull to hold a pod off it (a build's `out_m`); a petal shroud closes round what
    # sits inside it, leaving gaps; a round tank; a six-sided frame.
    out.append({"id": "strut-plate", "name": "strut plate", "kind": "shell", "alone": False,
                "figures": {"area_m2": fig(2 * 4.0 * 8.0, "m2", "geometry", "derived", why="its two faces")},
                "points": [{"id": "root", "place": "hull", "size_m": 0.8, "lines": ["power", "propellant"], "at": [2.0, 0, 0], "facing": [0, -1, 0]}],
                "shape": {"hint": "panel", "length_m": 4.0, "radius_m": 0.2, "span_m": 8.0},
                "scale": {"law": "area", "stretch": True, "widen": True, "with_area": ["area_m2"], "src": "geometry"}})
    # Two open panels: a rack of long rods lying along the ship, and a lattice plate. Each is weighed by the metal it has.
    for pid, name, look, length, r, span, share, more in (("rod-rack", "rack of long rods", "rods", 40.0, 0.05, 10.0, 0.3, {"taper": 0.25}),
                                                           ("lattice-plate", "lattice plate", "lattice", 6.0, 0.03, 6.0, 0.2, {})):
        out.append({"id": pid, "name": name, "kind": "shell", "alone": False,
                    "figures": {"area_m2": fig(round(2 * length * span * share, 6), "m2", "geometry", "derived", why="both faces of the share of it that is metal, not gaps")},
                    "points": [{"id": "root", "place": "hull", "size_m": 0.8, "lines": ["power"], "at": [length / 2, 0, 0], "facing": [0, -1, 0]}],
                    "shape": {"hint": "panel", "length_m": length, "radius_m": r, "span_m": span, "look": look, **more},
                    "scale": {"law": "area", "stretch": True, "widen": True, "with_area": ["area_m2"], "src": "geometry"}})
    ball = [[round((1 - math.cos(i * PI / 16)) / 2, 6), round(math.sin(i * PI / 16), 6)] for i in range(17)]
    out.append({"id": "petal-shroud", "name": "petal shroud", "kind": "shell", "alone": False,
                "figures": {"area_m2": fig(round(0.6 * 4 * PI * 2.0 ** 2, 6), "m2", "geometry", "derived", why="three fifths of the ball it closes round; the rest is gaps")},
                "points": [{"id": "mouth", "place": "bay", "size_m": 4.0, "lines": ["power", "propellant"], "at": [4.0, 0, 0], "facing": [1, 0, 0]}] + axial(4.0, ["power", "propellant"], 4.0),
                "shape": {"hint": "lathe", "length_m": 4.0, "radius_m": 2.0, "profile": [[a, r if a < 0.5 else max(r, 0.62)] for a, r in ball], "look": "petals"},
                "scale": {"law": "area", "stretch": True, "widen": True, "with_area": ["area_m2"], "src": "geometry"}})
    # What holds a base up in a world's air (BM4): a ball of coated fabric, sized by the kernel's `sse.base.float`. Its
    # inside is no room and no tank, so it is weighed by its skin.
    skin = [[round((1 - math.cos(i * PI / 40)) / 2, 6), round(math.sin(i * PI / 40), 6)] for i in range(41)]
    out.append({"id": "envelope", "name": "lifting envelope", "kind": "shell", "alone": False,
                "figures": {"area_m2": fig(round(4 * PI * 2.0 ** 2, 6), "m2", "geometry", "derived", why="the skin of the ball")},
                "points": axial(4.0, ["air", "power"], 4.0),
                "shape": {"hint": "lathe", "length_m": 4.0, "radius_m": 2.0, "profile": skin, "look": "outline"},
                "scale": {"law": "area", "stretch": True, "widen": True, "with_area": ["area_m2"], "src": "geometry"}})
    tank = next(x for x in out if x["id"] == "tank-4m")
    out.append({"id": "tank-round", "name": "propellant tank, round", "kind": "tank", "alone": False,
                "figures": tank["figures"] | {"volume_m3": fig(round(lathe_volume(ball, 4.0, 2.0), 6), "m3", "geometry", "derived", why="its outline turned about its axis")},
                "wall_material": tank["wall_material"], "points": axial(4.0, ["propellant"], 4.0),
                "shape": {"hint": "lathe", "length_m": 4.0, "radius_m": 2.0, "profile": ball, "look": "outline"}, "scale": vol(),
                "to_read": tank["to_read"]})
    out.append({"id": "frame-six", "name": "open frame, six spars", "kind": "truss", "alone": False, "figures": {},
                "points": axial(4.0, ["power", "propellant"], 10.0) + [{"id": "inside", "place": "bay", "size_m": 4.0, "lines": ["power", "propellant"], "at": [10.0, 0, 0], "facing": [1, 0, 0]}],
                "shape": {"hint": "truss", "length_m": 10.0, "radius_m": 3.0, "sides": 6}, "scale": {"law": "volume", "stretch": True, "widen": True, "src": "geometry"},
                "to_read": ["mass from strength for weight (base-tech materials) and the load it carries"]})
    out.append({"id": "swing-joint", "name": "swing joint", "kind": "shell", "alone": False,
                "figures": {"area_m2": fig(round(2 * PI * 1.0 * 1.0 + 2 * PI * 1.0 ** 2, 6), "m2", "geometry", "derived", why="its side and its two ends")},
                "points": axial(1.27, ["air", "people", "power"], 1.0),
                "shape": {"hint": "lathe", "length_m": 1.0, "radius_m": 1.0},
                "scale": {"law": "area", "stretch": True, "widen": True, "with_area": ["area_m2"], "src": "geometry"},
                "motion": {"kind": "hinge", "axis": [0, 1, 0], "at": [0.5, 0, 0], "poses": {"in-line": 0, "across": 90}}})
    # Crew capsule, docking port, heat and shadow shields and landing legs (CM14c part 2): the mock-up's example ships
    # are assembled from these. Geometry only; their masses are read like every other part's (none typed here).
    cap = [[0, 1], [0.1, 1], [0.9, 0.36], [1, 0.3]]
    out.append({"id": "crew-capsule", "name": "crew capsule", "kind": "habitat", "alone": True,
                "figures": {"volume_m3": fig(round(lathe_volume(cap, 3.5, 2.0), 6), "m3", "geometry", "derived", why="its profile turned about its axis")},
                "points": axial(0.8, ["air", "people", "power"], 3.5) + hull_ports(0.8, ["air", "people", "power"], 3.5, 1.4, 2),
                "shape": {"hint": "lathe", "length_m": 3.5, "radius_m": 2.0, "profile": cap, "look": "capsule"}, "scale": vol(),
                "to_read": ["berths from the room per person (base-ships crew rule), worked out by the kernel"]})
    out.append({"id": "docking-port", "name": "docking port", "kind": "node", "alone": False,
                "figures": {"volume_m3": fig(round(3.141592653589793 * 0.8 * 0.8 * 1.2, 6), "m3", "geometry", "derived", why="length times radius squared")},
                "points": axial(0.8, ["air", "people", "power"], 1.2),
                "shape": {"hint": "lathe", "length_m": 1.2, "radius_m": 0.8, "look": "port"},
                "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "the docking standard's passage (idss)"}})
    out.append({"id": "heat-shield", "name": "heat shield", "kind": "shield", "alone": False,
                "figures": {"area_m2": fig(round(3.141592653589793 * 2.0 * 2.0, 6), "m2", "geometry", "derived", why="the disc it covers")},
                "points": axial(4.0, ["power"], 0.5),
                "shape": {"hint": "lathe", "length_m": 0.5, "radius_m": 2.0},
                "scale": {"law": "area", "stretch": False, "widen": True, "with_area": ["area_m2"], "src": "geometry"},
                "to_read": ["ablator thickness and mass from the entry heating it must take"]})
    shadow = [[0, 0.4], [1, 1]]
    out.append({"id": "shadow-shield", "name": "radiation shadow shield", "kind": "shield", "alone": False,
                "figures": {"area_m2": fig(round(3.141592653589793 * 3.0 * 3.0, 6), "m2", "geometry", "derived", why="the disc it shades, at its wide end")},
                "points": axial(4.0, ["power", "propellant"], 1.0),
                "shape": {"hint": "lathe", "length_m": 1.0, "radius_m": 3.0, "profile": shadow},
                "scale": {"law": "area", "stretch": True, "widen": True, "with_area": ["area_m2"], "src": "geometry"},
                "to_read": ["thickness and mass from the dose it must cut (the drive's keep-away rule)"]})
    out.append({"id": "landing-leg", "name": "landing leg", "kind": "legs", "alone": False,
                "figures": {"reach_m": fig(4.0, "m", "geometry", "derived", why="its length"),
                            # CM14e: one flown leg's mass until the strut is sized from the landed weight (F-CM14e-leg-mass).
                            "mass_kg": fig(round(486.5 * 0.45359237 / 4, 3), "kg", "nasa-tnd6850", check="unverified",
                                           why="a quarter of the Apollo 11 lunar module's landing gear, 486.5 lb for four legs")},
                "points": [{"id": "root", "place": "hull", "size_m": 0.8, "lines": [], "at": [4.0, 0, 0], "facing": [0, 0, -1]}],
                "shape": {"hint": "lathe", "length_m": 4.0, "radius_m": 0.12},
                "scale": {"law": "area", "stretch": True, "widen": True, "with_area": [], "src": "geometry"},
                "to_read": ["strut size from the landed weight at the world's gravity"]})
    # The braced leg the detailed landers wear, for any ship that stands on its tail: held near its top, its foot out to
    # the side. Its length is how far down it reaches and twice its radius how far out (renderer landing-legs.ts).
    out.append({"id": "splayed-leg", "name": "splayed landing leg", "kind": "legs", "alone": False,
                "figures": {"reach_m": fig(SPLAY[1], "m", "geometry", "derived", why="how far out its foot stands from where it is held, at its own size"),
                            "mass_kg": fig(round(486.5 * 0.45359237 / 4, 3), "kg", "nasa-tnd6850", check="unverified",
                                           why="a quarter of the Apollo 11 lunar module's landing gear, 486.5 lb for four legs")},
                "points": [{"id": "hang", "place": "hull", "size_m": 0.8, "lines": [], "at": [round(0.97 * SPLAY[0], 6), 0, round(-SPLAY[1] / 2, 6)], "facing": [0, 0, -1]}],
                "shape": {"hint": "lathe", "length_m": SPLAY[0], "radius_m": SPLAY[1] / 2},
                "form": splayed_form(*SPLAY),
                "scale": {"law": "area", "stretch": True, "widen": True, "with_area": [], "src": "geometry"},
                "to_read": ["strut size from the landed weight at the world's gravity"]})
    # Things that stand on the ground (GC2, GC3; Alex 19 Dec 2026: a landing pad is "just part of a modular based
    # repeatable flat polygon surface with markings and lights - just like a ship component"). On the ground a design
    # stands on its stern, so a slab is a flat eight-sided body with what stands on it clipped in front of it. A part with
    # `deck_rated_kg` is a deck to land on: the landing verdict reads it in place of the bare ground. Slabs carry their
    # own foundation down to the ground (renderer ground-built.ts).
    slab = lambda r, h: round(8 * math.tan(PI / 8) * r * r * h, 6)
    slab_scale = {"law": "area", "stretch": True, "widen": True, "with_area": ["area_m2"], "src": "geometry"}
    out.append({"id": "pad-tile", "name": "landing pad tile", "kind": "deck", "alone": True,
                "figures": {"area_m2": fig(slab(12.0, 1.0), "m2", "geometry", "derived", why="the octagon it covers"),
                            "deck_rated_kg": fig(250000.0, "kg", "authored", "authored",
                                                 why="the craft it is built to take in one standard gravity, a hard landing included; a starting value for play")},
                "points": axial(4.0, ["power"], 0.6) + hull_ports(2.0, ["power"], 0.6, 12.0, 8),
                "shape": {"hint": "lathe", "length_m": 0.6, "radius_m": 12.0, "sides": 8},
                "scale": {**slab_scale, "stretch": False, "widen": False, "law": "fixed", "with_area": []},
                "to_read": ["its mass, from the load it carries and what it is made of", "the heat and blast it takes from a drive"]})
    out.append({"id": "slab", "name": "foundation slab", "kind": "deck", "alone": True,
                "figures": {"area_m2": fig(slab(12.0, 1.0), "m2", "geometry", "derived", why="the octagon it covers")},
                "points": axial(4.0, ["power"], 0.6) + hull_ports(2.0, ["power"], 0.6, 12.0, 8),
                "shape": {"hint": "lathe", "length_m": 0.6, "radius_m": 12.0, "sides": 8}, "scale": slab_scale,
                "to_read": ["its mass, from the load it carries and what it is made of"]})
    out.append({"id": "pad-marking", "name": "landing marking (ring, target and number)", "kind": "decoration", "alone": False, "figures": {},
                "points": [{"id": "face", "place": "behind", "size_m": 4.0, "lines": [], "at": [0, 0, 0], "facing": [-1, 0, 0]}],
                "shape": {"hint": "lathe", "length_m": 0.01, "radius_m": 10.0, "look": "marking"},
                "scale": {"law": "area", "stretch": False, "widen": True, "src": "geometry"}})
    # Prefabricated rooms (JD3; Alex 25 Dec 2026: a base "looking like its modular self using a few new ship parts"):
    # square cells on legs, joined side by side; the renderer draws them (room-pieces.ts). Across, then along its span.
    def room(id, name, across, along, **shape):
        w, d, h = across * ROOM_CELL, along * ROOM_CELL, shape.pop("height", ROOM_HEIGHT)
        fills = shape.get("fills", 1)
        area = w * d - shape.get("round_ends", 0) * (2 - PI / 2) * (w / 2) ** 2
        out.append({"id": id, "name": name, "kind": "habitat", "alone": True,
                    "figures": {"volume_m3": fig(round(area * h * fills, 6), "m3", "geometry", "derived", why="its floor times its height")},
                    "points": axial(2.0, ["air", "people", "power"], h) + hull_ports(1.27, ["air", "people", "power"], h, w / 2, 4),
                    "shape": {"hint": "box", "length_m": h, "radius_m": w / 2, "span_m": d, "look": "room", "cell_m": ROOM_CELL, **shape},
                    "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "geometry"},
                    "to_read": ["its mass, from its walls and what is in it", "the pressure its walls hold"]})
    room("room-cell", "room module, 1 cell", 1, 1)
    room("room-passage-2", "passage module, 2 cells", 1, 2)
    room("room-passage-3", "passage module, 3 cells", 1, 3)
    room("room-airlock", "airlock passage, 3 cells", 1, 3, opening="door")
    room("room-hall-3x3", "hall module, 3 by 3 cells", 3, 3)
    room("room-hall-3x4", "hall module, 3 by 4 cells", 3, 4)
    room("room-garage", "garage module, 3 by 3 cells", 3, 3, opening="gate")
    room("room-bay-end", "round-ended module, 2 by 2 cells", 2, 2, round_ends=1)
    room("room-rotunda", "round module, 3 cells across", 3, 3, round_ends=2, opening="blind")
    room("room-loft", "raised roof, 2 by 2 cells", 2, 2, opening="blind", height=1.1)
    # The base maker's rooms (BM1; Alex 25 Dec 2026: "command station and living quarters then labs moe quarters,
    # power, comms etc"): the same cells, each told apart by what is on its roof.
    room("room-passage-4", "passage module, 4 cells", 1, 4)
    room("room-command", "command module, 3 by 3 cells", 3, 3, roof="cupola")
    room("room-quarters", "quarters module, 3 by 3 cells", 3, 3)
    room("room-mess", "mess hall, 3 by 4 cells", 3, 4, roof="skylights")
    room("room-lab", "laboratory module, 3 by 3 cells", 3, 3, roof="vents")
    room("room-medbay", "medical bay, 2 by 3 cells", 2, 3, roof="cross")
    room("room-stores", "stores module, 2 by 3 cells", 2, 3, opening="blind")
    room("room-workshop", "workshop module, 3 by 3 cells", 3, 3, roof="crane")
    room("room-greenhouse", "greenhouse module, 3 by 4 cells", 3, 4, roof="glass")
    room("room-plant", "air and water module, 2 by 3 cells", 2, 3, opening="blind", roof="tanks")
    room("room-power", "power module, 2 by 3 cells", 2, 3, opening="blind", roof="fins")
    room("room-reactor", "reactor house, 2 by 2 cells", 2, 2, round_ends=2, opening="blind", roof="stacks")
    room("room-comms", "comms module, 2 by 2 cells", 2, 2, roof="mast")
    room("room-fusion", "fusion plant, 3 cells across", 3, 3, round_ends=2, opening="blind", roof="torus")
    room("room-recycler", "waste recycling module, 2 by 3 cells", 2, 3, opening="blind", roof="vats")
    # A tank stands up as tall and as wide as what it keeps asks for (Alex, 26 Dec 2026: "perhaps large cylinders for
    # fules, air, etc rather than building (in teh style of teh architecfure)").
    room("room-tank", "storage tank, upright", 2, 2, round_ends=2, opening="blind", roof="tank", height=9.0)
    out[-1]["kind"] = "tank"
    out[-1]["scale"] = {"law": "volume", "stretch": True, "widen": True, "with_volume": ["volume_m3"], "src": "geometry"}
    # Industry (BM2; Alex, 26 Dec 2026: "gas lots of high pressure tanks, liquid - lots of tall tanks. solid - stirage
    # and holes", "a load of processing facilities - related to those big tanks"): renderer works-pieces.ts.
    room("room-ball", "pressure sphere on legs", 2, 2, round_ends=2, opening="blind", roof="ball", height=8.1,
         fills=round(4 / 3 * (ROOM_CELL - 0.04) ** 3 / (ROOM_CELL ** 2 * 8.1), 6))
    out[-1]["kind"] = "tank"
    out[-1]["figures"]["volume_m3"]["why"] = "the ball inside its 4 cm steel wall"
    out[-1]["scale"] = {"law": "volume", "stretch": True, "widen": True, "with_volume": ["volume_m3"], "src": "geometry"}
    room("room-silo", "silo on legs", 2, 2, round_ends=2, opening="blind", roof="silo", height=14.0)
    out[-1]["kind"] = "tank"
    out[-1]["figures"]["volume_m3"]["why"] = "the round block of space it fills, its hopper and cap included"
    out[-1]["scale"] = {"law": "volume", "stretch": True, "widen": True, "with_volume": ["volume_m3"], "src": "geometry"}
    for wid, name, across, along, height in (("columns", "distillation columns", 5, 8, 27.0), ("compressors", "gas compressors and coolers", 5, 7, 8.2),
                                             ("flare", "vent stack", 2, 2, 34.0), ("rack", "pipe rack, 4 cells", 1, 4, 6.0),
                                             ("wellhead", "well head and pump", 2, 4, 8.5), ("crusher", "crusher and belt", 4, 12, 21.0),
                                             ("furnace", "furnace hall", 5, 9, 24.0)):
        room(f"works-{wid}", name, across, along, opening="blind", roof=wid, height=height)
        out[-1]["kind"] = "bay"
        out[-1]["figures"]["volume_m3"]["why"] = "the block of space it fills, open works included"
    # A town's homes and the clear roof that can stand over it (Alex, 26 Dec 2026: "could we use this to build cities?
    # Maybe even a clear dome as an option over a crater").
    for wid, name, cells, height in (("tower", "tower of homes", 4, 48.0), ("terrace", "terraced homes", 5, 18.0)):
        room(f"block-{wid}", name, cells, cells, opening="blind", roof=wid, height=height, fills=0.55)
        out[-1]["figures"]["volume_m3"]["why"] = ("about 55 percent of the block of space it stands in: it steps in as it climbs")
        out[-1]["scale"] = {"law": "volume", "stretch": True, "widen": True, "with_volume": ["volume_m3"], "src": "geometry"}
    room("works-dome", "clear dome", 20, 20, round_ends=2, opening="blind", roof="dome", height=16.0,
         fills=round((3 * 36 ** 2 + 16 ** 2) / (6 * 36 ** 2), 6))
    out[-1]["kind"] = "bay"
    out[-1]["figures"]["volume_m3"]["why"] = "the cap of a ball it closes in"
    out[-1]["scale"] = {"law": "volume", "stretch": True, "widen": True, "with_volume": ["volume_m3"], "src": "geometry"}
    # A space centre's own buildings (LS1; Alex, 27 Dec 2026: "actually model the space centres for all the packs"): where a
    # rocket is stood up, where one lies, and where it is launched from. They come in any size; each stands with its doors or
    # its windows to the side (the first two) or along its span (the shed).
    for wid, name, across, along, height, kind, fills in (("assembly", "rocket assembly hall", 22, 19, 80.0, "bay", 1), ("hangar", "hangar", 13, 17, 26.0, "bay", 0.93),
                                                          ("hall", "works hall, flat roof", 8, 13, 24.0, "bay", 0.98), ("control", "launch control centre", 15, 32, 24.0, "habitat", 0.8)):
        room(f"works-{wid}", name, across, along, opening="blind", roof=wid, height=height, fills=fills)
        out[-1]["kind"] = kind
        out[-1]["figures"]["volume_m3"]["why"] = "the block of space it stands in, less what its roof and steps leave out"
        out[-1]["scale"] = {"law": "volume", "stretch": True, "widen": True, "with_volume": ["volume_m3"], "src": "geometry"}
    # A works wrapped round a small asteroid (Alex, 26 Dec 2026: "can you try wrapping a base on a small asteroid?"): the rock
    # itself, and the belts that hold everything on it.
    room("works-rock", "small asteroid", 20, 48, round_ends=2, opening="blind", roof="rock", height=172.8)
    out[-1]["shape"] |= {"span_m": 72.0, "fills": 0.6}
    out[-1]["kind"] = "bay"
    rock = 0.6 * PI * 36 ** 2 * 172.8
    out[-1]["figures"] = {"volume_m3": fig(round(rock, 6), "m3", "geometry", "derived", why="a worn lump fills about 60 percent of the can it fits in"),
                          "mass_t": fig(round(1.9 * rock, 6), "t", "authored", "derived", check="unverified", why="1.9 t a cubic metre, as the asteroid Itokawa is")}
    out[-1]["to_read"] = []
    out[-1]["scale"] = {"law": "volume", "stretch": True, "widen": True, "with_volume": ["volume_m3", "mass_t"], "src": "geometry"}
    room("works-hoop", "belt round a rock", 20, 20, round_ends=2, opening="blind", roof="hoop", height=6.0)
    out[-1]["kind"] = "truss"
    out[-1]["figures"] = {}
    out[-1]["scale"] = {"law": "volume", "stretch": True, "widen": True, "src": "geometry"}
    room("works-lift", "lifts down a pit", 6, 6, round_ends=2, opening="blind", roof="lift", height=30.0)
    out[-1]["kind"] = "truss"
    out[-1]["figures"] = {}
    out[-1]["scale"] = {"law": "volume", "stretch": True, "widen": True, "src": "geometry"}
    # What a base talks and listens with (BM7; Alex, 27 Dec 2026: "antennas, dishes, comms panels. We need them in most
    # bases"): a dish that turns on its pedestal, a mast of whips and drums, a flat array and a ball over a dish.
    room("aerial-dish", "steerable dish on a pedestal", 2, 2, round_ends=2, opening="blind", roof="aerial-dish", height=8.8)
    out[-1]["shape"] |= {"radius_m": 4.0, "span_m": 8.0}
    out[-1]["figures"] = {"aperture_m": fig(8.0, "m", "geometry", "derived", why="its diameter"), "area_m2": fig(round(PI * 16.0, 6), "m2", "geometry", "derived", why="the disc of its aperture")}
    out[-1]["scale"] = {"law": "area", "stretch": True, "widen": True, "with_area": ["area_m2"], "src": "geometry"}
    room("aerial-mast", "aerial mast, whips and drums", 1, 1, opening="blind", roof="aerial-mast", height=26.0)
    room("aerial-panels", "flat array on a frame", 1, 3, opening="blind", roof="aerial-panels", height=7.5)
    room("aerial-radome", "dish under a radome", 3, 3, round_ends=2, opening="blind", roof="aerial-radome", height=11.2)
    out[-1]["scale"] = {"law": "volume", "stretch": True, "widen": True, "with_volume": ["volume_m3"], "src": "geometry"}
    for p in out[-4:]:
        p["kind"] = "bay"
    out[-3]["kind"], out[-3]["figures"] = "truss", {}
    out[-2]["figures"] = {"area_m2": fig(round(7.5 * 3 * ROOM_CELL, 6), "m2", "geometry", "derived", why="the face that looks out")}
    out[-1]["figures"]["volume_m3"]["why"] = "the block of space it fills"
    # What a rocket leaves from (LP2; Alex, 27 Dec 2026: "maybe even add a launch padmso we can see a takeoff vodeo"):
    # renderer launch-pieces.ts draws them, launch-pad.ts sets them out for a rocket. Each stretches to the rocket's size.
    for lid, name, w, d, h, kind in (("mound", "raised pad with a flame trench", 99.0, 119.0, 14.6, "truss"), ("mount", "launch mount over a flame hole", 41.0, 49.0, 14.3, "truss"),
                                     ("clamp", "hold-down clamp", 2.4, 4.0, 3.7, "truss"), ("tower", "launch tower, open frame", 12.2, 12.2, 116.0, "truss"),
                                     ("clad", "launch tower, walled", 12.2, 12.2, 80.0, "truss"), ("crane", "hammerhead crane", 6.0, 24.0, 9.0, "truss"),
                                     ("arm", "launch tower arm", 10.0, 10.0, 2.6, "truss"), ("mast", "lightning mast", 6.0, 6.0, 60.0, "truss"),
                                     ("ramp", "crawler ramp", 40.0, 292.0, 14.6, "truss"), ("ring", "launch ring on legs", 8.0, 8.0, 5.0, "truss"),
                                     ("carriage", "catch tower carriage", 14.0, 14.0, 7.8, "truss"), ("catcher", "catching arm", 2.408, 28.0, 7.0, "truss")):
        room(f"launch-{lid}", name, 1, 1, opening="blind", roof=f"launch-{lid}", height=h)
        out[-1]["kind"] = kind
        out[-1]["shape"] |= {"radius_m": w / 2, "span_m": d}
        out[-1]["figures"] = {}
        out[-1]["points"] = axial(4.0, ["power"], h) + hull_ports(2.0, ["power"], h, w / 2, 4)
        out[-1]["scale"] = {"law": "volume", "stretch": True, "widen": True, "src": "geometry"}
        out[-1]["to_read"] = ["its mass, from the load it carries and what it is made of"]
    # Not rooms anyone built: what a hideout grows round (Alex, 26 Dec 2026: "pirate/scavenger base").
    room("room-hulk", "wrecked ship to live in, 3 by 8 cells", 3, 8, opening="blind", roof="hulk")
    room("room-scrap", "scrap yard, 4 by 4 cells", 4, 4, opening="blind", roof="scrap")
    # A row of panels on the ground (BM1): what a base in the sun lays out by the field.
    out.append({"id": "solar-table", "name": "solar panel row, on the ground", "kind": "solar", "alone": True,
                "figures": {"area_m2": fig(48.0, "m2", "geometry", "derived", why="4 m by 12 m of panels")},
                "points": [{"id": "face", "place": "behind", "size_m": 1.0, "lines": ["power"], "at": [0, 0, 0], "facing": [-1, 0, 0]}],
                "shape": {"hint": "box", "length_m": 2.0, "radius_m": 1.9, "span_m": 12.0, "look": "table"},
                "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "geometry"},
                "to_read": ["its power, from its area, its cells and the sunlight on it"]})
    out.append(light_part("pad-light", "pad edge light", 400.0, 180.0,
                          "a low all-round marker lamp at a pad's edge, flashing once a second, a starting value for play", 0.3, 0.12, colour_k=2200.0, flash_s=1.0))
    out.append(light_part("area-light", "area light", 400000.0, 180.0,
                          "a site lighting tower's whole head, all round (about 3 kW drawn), a starting value for play", 0.8, 0.4))
    return out


# The ways rooms are built (BM1; Alex 25 Dec 2026: "wanna get creative on how they look too - see the ship generator for
# ideas"): an outline up the wall as [share of the height, metres in from the edge, tone of the band above], and its
# windows, corners, legs and colours. Generic: none is any film's or game's. Picture values only.
# Shapes a style's masses are turned from (renderer room-masses.ts): how wide at each share of the height.
BUBBLE = [[round(k, 3), round(math.sqrt(max(0.0, 1 - (1.5 * k - 0.5) ** 2)), 3)] for k in (0, 0.2, 0.42, 0.62, 0.79, 0.92, 1)]
GOURD = [[0, 0.8], [0.12, 1.0], [0.26, 1.04], [0.4, 0.88], [0.52, 0.58], [0.64, 0.34], [0.78, 0.24], [0.88, 0.27], [0.95, 0.18], [1, 0.04]]
SHARD = [[0, 0.85], [0.12, 1.0], [0.8, 0.86], [1, 0.03]]
CAP = [[0, 0.42], [0.1, 0.26], [0.52, 0.2], [0.6, 0.45], [0.63, 0.96, "trim"], [0.68, 1.0], [0.78, 0.9], [0.9, 0.56], [1, 0.1]]
MOUND = [[0, 1.0], [0.1, 0.86], [0.14, 0.92], [0.26, 0.72], [0.31, 0.78], [0.44, 0.58], [0.49, 0.63], [0.62, 0.43], [0.67, 0.47], [0.8, 0.28], [0.85, 0.3], [0.97, 0.14], [1, 0.08]]
TENT = [[0, 1.0], [0.06, 0.8], [0.16, 0.56], [0.3, 0.36], [0.5, 0.2], [0.74, 0.1], [1, 0.03]]
ROOM_STYLES = [
    {"id": "prefab", "name": "Prefab", "about": "Square panels on legs, bolted together from a cargo hold",
     "wall": [[0, 0.28, "trim"], [0.09, 0], [0.86, 0], [1, 0.45]], "legs": True, "posts": True, "plates": True,
     "window": {"half": 0.85, "lo": 0.52, "hi": 0.76}, "paints": ["#C9C5B8", "#C98A35", "#8E9291"], "suits": ["even", "wet", "soft", "any"]},
    {"id": "drum", "name": "Pressure drums", "about": "Round-shouldered hulls that hold their air, belted with frames",
     "wall": [[0, 1.05], [0.12, 0.45], [0.3, 0.08], [0.42, 0.0, "trim"], [0.48, 0.0], [0.66, 0.16], [0.82, 0.55], [0.93, 1.05], [1, 1.6]], "legs": True, "posts": False, "plates": False,
     "corner": {"cut_m": 1.3, "steps": 3}, "window": {"half": 0.38, "lo": 0.5, "hi": 0.65}, "paints": ["#E4E3DD", "#B8632E", "#9AA3A8"], "suits": ["round", "airless", "any"]},
    {"id": "dome", "name": "Domes", "about": "Every room its own low dome, white against the dark",
     "wall": [[0, 0.0], [0.22, 0.05], [0.42, 0.3], [0.6, 0.75], [0.76, 1.4], [0.89, 2.2], [0.97, 3.0], [1, 3.7]], "legs": False, "posts": False, "plates": False,
     "corner": {"cut_m": 3.2, "steps": 5}, "window": {"half": 0.6, "lo": 0.24, "hi": 0.4}, "tones": {"trim": "#7C8288"}, "paints": ["#ECEAE2", "#D9D2BF", "#6F7E8C"], "suits": ["round", "airless", "cold", "settled"]},
    {"id": "printed", "name": "Printed soil", "about": "Built up in layers from the ground it stands on, slits for windows",
     "wall": [[0, -0.12], [0.1, 0.0], [0.1, -0.08], [0.2, 0.04], [0.2, -0.04], [0.3, 0.08], [0.3, 0.0], [0.4, 0.12], [0.4, 0.04], [0.5, 0.18], [0.5, 0.1], [0.6, 0.26], [0.6, 0.18], [0.7, 0.38], [0.7, 0.3], [0.8, 0.56], [0.8, 0.48], [0.9, 0.84], [0.9, 0.76], [1, 1.25]], "legs": False, "posts": False, "plates": False,
     "corner": {"cut_m": 1.8, "steps": 4}, "window": {"half": 0.95, "lo": 0.51, "hi": 0.59}, "paints": ["#8A6F56", "#9C7B5C", "#6E5A48"], "suits": ["airless", "dose", "dry", "settled"]},
    {"id": "bunker", "name": "Bunkers", "about": "Battered walls and firing slits, low in any wind",
     "wall": [[0, -0.35], [0.8, 0.75], [0.8, 0.55, "trim"], [0.9, 0.55], [1, 0.8]], "legs": False, "posts": False, "plates": True,
     "corner": {"cut_m": 0.9, "steps": 1}, "window": {"half": 1.05, "lo": 0.6, "hi": 0.68}, "paints": ["#6D716A", "#55584F", "#7E7A68"], "suits": ["wind", "garrison", "hot", "crush"]},
    {"id": "inflatable", "name": "Inflatables", "about": "Fat fabric cushions, belted down and blown up on the spot",
     "wall": [[0, 0.7], [0.1, 0.22], [0.24, 0.0], [0.3, 0.12, "trim"], [0.34, 0.12], [0.4, -0.02], [0.52, 0.02], [0.6, 0.2, "trim"], [0.64, 0.2], [0.72, 0.22], [0.86, 0.8], [0.95, 1.5], [1, 2.3]], "legs": False, "posts": False, "plates": False,
     "corner": {"cut_m": 1.7, "steps": 4}, "window": {"half": 0.34, "lo": 0.41, "hi": 0.51}, "tones": {"trim": "#3E4650"}, "paints": ["#E8E2D0", "#E08A3C", "#C9D2D6"], "suits": ["round", "airless", "small", "new"]},
    {"id": "frontier", "name": "Frontier", "about": "Pitched roofs and rust, patched with whatever came in on the last ship",
     "wall": [[0, 0.1, "trim"], [0.07, 0.0], [0.62, 0.0], [0.62, -0.3, "trim"], [0.66, -0.3]], "legs": True, "posts": True, "plates": False, "gable": True,
     "window": {"half": 0.6, "lo": 0.3, "hi": 0.54}, "tones": {"trim": "#4B3B30"}, "paints": ["#A2603A", "#7D8468", "#B59A6A", "#6B7F86"], "suits": ["even", "wet", "old", "mining"]},
    {"id": "facet", "name": "Facets", "about": "Cut like crystals, tall panes set between the faces",
     "wall": [[0, 0.75], [0.45, 0.0], [1, 1.35]], "legs": False, "posts": False, "plates": False,
     "corner": {"cut_m": 1.9, "steps": 1}, "window": {"half": 0.42, "lo": 0.5, "hi": 0.9}, "tones": {"dark": "#0E2A33", "trim": "#2F4650"}, "paints": ["#9FB4BA", "#5E8790", "#C7B8D0"], "suits": ["round", "rich", "science", "cold"]},
    {"id": "grown", "name": "Grown", "about": "Seeded, not built: gourds and stalks on spreading roots, lit from inside at the tips",
     "wall": [[0, -0.7], [0.06, -0.1], [0.14, 0.25], [0.3, 0.45], [0.46, 0.9], [0.56, 1.7]], "legs": False, "posts": False, "plates": False,
     "corner": {"cut_m": 2.6, "steps": 5}, "window": {"half": 0.28, "lo": 0.2, "hi": 0.3, "glow": True}, "tones": {"trim": "#4A2E3C", "light": "#C8F07A", "glass": "#2C4A2E"}, "paints": ["#B79A84", "#8C5F62", "#6F7A54"], "suits": ["strange", "wet", "even"],
     "masses": [
         {"at": "spine", "on": "halls", "each": 1.0, "r": [0.6, 0.8], "tall": [1.5, 2.1], "jitter": 0.4, "profile": GOURD, "lean": 0.12},
         {"at": "spine", "on": "passages", "each": 1.3, "r": [0.75, 0.95], "tall": [1.1, 1.4], "profile": BUBBLE},
         {"at": "edge", "each": 0.55, "r": [0.16, 0.34], "tall": [1.8, 3.4], "within": 0.6, "profile": GOURD, "lean": 0.35},
         {"at": "scatter", "on": "halls", "each": 0.9, "metres": False, "r": [0.035, 0.05], "tall": [34, 60], "profile": [[0, 1.6], [0.2, 1], [1, 0.45]], "lean": 0.4, "tip": {"r": 3.2, "tone": "light"}},
         {"at": "spine", "roofs": ["mast"], "each": 9, "r": [0.1, 0.1], "tall": [30, 34], "profile": [[0, 2.4], [0.15, 1.2], [0.7, 0.7], [1, 0.4]], "tip": {"r": 3, "tone": "light"}}]},
    {"id": "foam", "name": "Foam", "about": "Blown, not built: bubbles on bubbles, each one a room",
     "wall": [[0, 0.5], [0.2, 0.9], [0.4, 1.8]], "legs": False, "posts": False, "plates": False,
     "corner": {"cut_m": 2.8, "steps": 5}, "tones": {"trim": "#7E96A6", "light": "#BFE9F2", "glass": "#6FA9BC", "dark": "#24404E"}, "paints": ["#DCE6EA", "#B9CFE0", "#E6D3DC"], "suits": ["strange", "round", "airless", "crush"],
     "masses": [
         {"at": "spine", "on": "halls", "each": 1.05, "r": [0.7, 0.9], "tall": [1.35, 1.5], "jitter": 0.35, "profile": BUBBLE},
         {"at": "spine", "on": "passages", "each": 1.15, "r": [0.85, 1.05], "tall": [1.45, 1.5], "profile": BUBBLE},
         {"at": "edge", "each": 0.5, "r": [0.24, 0.46], "tall": [1.4, 1.5], "within": 0.45, "profile": BUBBLE},
         {"at": "edge", "each": 0.8, "r": [0.09, 0.17], "tall": [1.4, 1.5], "within": -0.5, "profile": BUBBLE, "tone": "glass"},
         {"at": "scatter", "on": "halls", "each": 0.7, "r": [0.16, 0.3], "tall": [1.4, 1.5], "up": [0.7, 0.95], "dome": 0, "profile": BUBBLE, "within": 1.6},
         {"at": "scatter", "roofs": ["glass"], "each": 0.6, "r": [0.3, 0.42], "tall": [1.4, 1.5], "up": [0.5, 0.8], "profile": BUBBLE, "tone": "glass", "within": 1},
         {"at": "spine", "roofs": ["mast"], "each": 9, "r": [0.05, 0.05], "tall": [60, 66], "profile": [[0, 1.4], [1, 0.5]], "tip": {"r": 7, "tone": "light"}}]},
    {"id": "crystal", "name": "Crystal", "about": "Grown from a seed in the rock: six-sided shards that lean out from the heart of every room",
     "wall": [[0, 0.1], [0.34, 1.0], [0.4, 1.9]], "legs": False, "posts": False, "plates": False,
     "corner": {"cut_m": 2.2, "steps": 1}, "tones": {"trim": "#39536B", "light": "#D9FBFF", "glass": "#4D9BB0", "dark": "#123040"}, "paints": ["#7FB6C9", "#8E7FC4", "#4F7F9A"], "suits": ["strange", "cold", "airless", "round"],
     "masses": [
         {"at": "spine", "on": "halls", "each": 0.75, "r": [0.24, 0.36], "tall": [4.2, 6.4], "jitter": 0.7, "sides": 6, "profile": SHARD, "lean": 0.12},
         {"at": "scatter", "on": "halls", "each": 0.42, "r": [0.13, 0.26], "tall": [3.0, 6.2], "dome": 0.55, "within": 1, "sides": 6, "profile": SHARD, "lean": 0.42},
         {"at": "spine", "on": "passages", "each": 0.75, "r": [0.42, 0.62], "tall": [1.9, 2.7], "jitter": 0.5, "sides": 6, "profile": SHARD, "lean": 0.35},
         {"at": "edge", "each": 0.42, "r": [0.09, 0.19], "tall": [2.4, 4.4], "within": 0.6, "sides": 6, "profile": SHARD, "lean": 0.85},
         {"at": "edge", "each": 1.1, "r": [0.05, 0.09], "tall": [4, 6], "within": 0.2, "sides": 6, "profile": SHARD, "lean": 0.9, "tone": "light"},
         {"at": "spine", "roofs": ["mast", "cupola"], "each": 9, "r": [0.16, 0.2], "tall": [14, 17], "sides": 6, "profile": SHARD, "tone": "light"}]},
    {"id": "coral", "name": "Coral", "about": "Stems and broad caps over a crusted reef, each cap shading the one below",
     "wall": [[0, -0.3], [0.1, 0.25], [0.16, 0.1], [0.28, 0.5], [0.34, 0.35], [0.46, 1.2], [0.5, 2.0]], "legs": False, "posts": False, "plates": False,
     "corner": {"cut_m": 2.6, "steps": 5}, "window": {"half": 0.25, "lo": 0.18, "hi": 0.27, "glow": True}, "tones": {"trim": "#6E3B52", "light": "#FFD9A0", "glass": "#3F6F6A", "dark": "#3A1F2C"}, "paints": ["#D9826B", "#C9A06A", "#8E5E86"], "suits": ["strange", "wet", "hot"],
     "masses": [
         {"at": "spine", "on": "halls", "each": 0.85, "r": [0.62, 0.95], "tall": [1.5, 2.2], "jitter": 0.6, "profile": CAP},
         {"at": "scatter", "on": "halls", "each": 0.62, "r": [0.26, 0.5], "tall": [1.7, 2.9], "within": 0.5, "profile": CAP, "lean": 0.14},
         {"at": "edge", "each": 0.6, "r": [0.12, 0.26], "tall": [2.2, 3.6], "within": 0.2, "profile": CAP, "lean": 0.25, "tone": "trim"},
         {"at": "spine", "on": "passages", "each": 1.1, "r": [0.7, 1.0], "tall": [1.5, 1.9], "jitter": 0.4, "profile": CAP},
         {"at": "scatter", "roofs": ["mast", "cupola"], "each": 0.8, "r": [0.05, 0.07], "tall": [32, 48], "profile": [[0, 1.5], [1, 0.6]], "lean": 0.12, "tip": {"r": 2.6, "tone": "light"}}]},
    {"id": "hive", "name": "Hive", "about": "Chewed earth in tall ribbed mounds, full of holes that breathe",
     "wall": [[0, -0.8], [0.14, 0.0], [0.3, 0.5], [0.44, 1.3], [0.5, 1.9]], "legs": False, "posts": False, "plates": False,
     "corner": {"cut_m": 2.4, "steps": 4}, "tones": {"trim": "#4C3524", "light": "#F0B45A", "glass": "#6B5A2A", "dark": "#1C120B"}, "paints": ["#9A6B43", "#B0824E", "#7A5236"], "suits": ["strange", "dry", "hot", "dose", "round"],
     "masses": [
         {"at": "spine", "on": "halls", "each": 0.95, "r": [0.62, 0.82], "tall": [2.0, 3.0], "jitter": 0.4, "sides": 9, "profile": MOUND, "lean": 0.05},
         {"at": "edge", "each": 0.62, "r": [0.24, 0.4], "tall": [1.8, 3.4], "within": 0.5, "sides": 8, "profile": MOUND, "lean": 0.08},
         {"at": "spine", "on": "passages", "each": 1.0, "r": [0.85, 1.1], "tall": [1.0, 1.5], "sides": 9, "profile": MOUND},
         {"at": "edge", "each": 0.45, "r": [0.05, 0.085], "tall": [1.2, 1.4], "within": 5.4, "up": [0.35, 1.0], "profile": BUBBLE, "tone": "dark", "on": "halls"},
         {"at": "edge", "each": 0.9, "r": [0.06, 0.09], "tall": [1.2, 1.4], "within": 0.4, "up": [0.12, 0.3], "profile": BUBBLE, "tone": "light"}]},
    {"id": "shell", "name": "Shell", "about": "Each room wound in on itself, wide at the mouth and small at the top",
     "wall": [[0, 0.1], [0.2, 0.6], [0.32, 1.6]], "legs": False, "posts": False, "plates": False,
     "corner": {"cut_m": 3.0, "steps": 6}, "tones": {"trim": "#A5795A", "light": "#FFE9C8", "glass": "#8FB7AE", "dark": "#4A3226"}, "paints": ["#E9DCC6", "#D8A98C", "#A9B9B4"], "suits": ["strange", "round", "even", "wet"],
     "masses": [
         {"at": "coil", "on": "halls", "each": 2.0, "r": [0.09, 0.52], "tall": [1.5, 1.25], "turns": 2.1, "profile": BUBBLE},
         {"at": "spine", "on": "passages", "each": 0.55, "r": [0.8, 1.0], "tall": [1.3, 1.5], "profile": BUBBLE},
         {"at": "edge", "each": 0.7, "r": [0.05, 0.08], "tall": [5, 9], "within": 0, "profile": [[0, 1.3], [0.4, 0.8], [1, 0.08]], "lean": 0.7, "tone": "trim"}]},
    {"id": "spun", "name": "Spun", "about": "Silk drawn up over tall spines and pegged out, stiff as board once it sets",
     "wall": [[0, 0.1], [0.12, 0.5], [0.24, 1.5]], "legs": False, "posts": False, "plates": False,
     "corner": {"cut_m": 2.0, "steps": 3}, "tones": {"trim": "#3D3A44", "light": "#F3E7FF", "glass": "#A9A0C4", "dark": "#2A2630"}, "paints": ["#E4E0EC", "#CBBBD8", "#B9C4B0"], "suits": ["strange", "even", "wind", "small"],
     "masses": [
         {"at": "spine", "on": "halls", "each": 1.0, "r": [1.0, 1.15], "tall": [1.7, 2.3], "jitter": 0.3, "sides": 9, "profile": TENT, "tip": {"r": 0.05, "tone": "light"}},
         {"at": "edge", "each": 0.8, "r": [0.42, 0.62], "tall": [1.7, 2.4], "within": 0.5, "sides": 7, "profile": TENT, "lean": 0.1},
         {"at": "spine", "on": "passages", "each": 1.2, "r": [1.15, 1.35], "tall": [1.2, 1.6], "sides": 7, "profile": TENT},
         {"at": "edge", "each": 0.9, "r": [0.02, 0.03], "tall": [60, 90], "within": -8, "profile": [[0, 1], [1, 0.6]], "lean": -0.55, "sides": 4, "tone": "trim"}]},
    {"id": "columns", "name": "Stone columns", "about": "Rock coaxed into six-sided pillars, packed tight and never two the same height",
     "wall": [[0, 0.6], [0.3, 0.9]], "legs": False, "posts": False, "plates": False,
     "corner": {"cut_m": 1.6, "steps": 1}, "tones": {"trim": "#2C2F33", "light": "#FF9E58", "glass": "#53646B", "dark": "#15171A"}, "paints": ["#5C6066", "#6E6A62", "#474C54"], "suits": ["strange", "crush", "hot", "wind", "dose"],
     "masses": [
         {"at": "grid", "metres": True, "each": 1.5, "r": [0.84, 0.84], "tall": [2.6, 7.4], "dome": 0.62, "within": 0.35, "sides": 6, "profile": [[0, 1], [0.985, 1], [1, 0.93]]},
         {"at": "scatter", "metres": True, "each": 4.2, "r": [0.5, 0.5], "tall": [9, 13], "within": 2, "on": "halls", "sides": 6, "profile": [[0, 1], [0.93, 1], [0.93, 1.06, "light"], [0.96, 1.06], [0.96, 1], [1, 0.9]]}]},
    {"id": "salvage", "name": "Salvage", "about": "Whatever could be cut off something else, bolted on and never painted to match",
     "wall": [[0, 0.1, "trim"], [0.07, 0.0], [0.5, 0.05], [0.5, -0.08], [0.88, 0.02], [0.88, -0.1, "trim"], [0.93, -0.1], [1, 0.2]], "legs": True, "posts": True, "plates": True,
     "window": {"half": 0.45, "lo": 0.55, "hi": 0.74}, "tones": {"trim": "#4A3A30", "light": "#E8A33C"}, "paints": ["#8B5A3C", "#6F7468", "#A8743A", "#5E6B73"], "suits": ["hideout", "old", "mining"],
     "patches": ["#A44A2A", "#7C858A", "#C2A23C", "#3F5B66", "#8E8A7C", "#5B3A2A", "#D2CDBE"],
     "masses": [
         {"at": "scatter", "metres": True, "on": "halls", "each": 3.6, "r": [0.45, 0.95], "tall": [0.9, 1.6], "within": 1.3, "up": [3.1, 3.2], "sides": 4, "profile": [[0, 1], [1, 1]], "tone": "trim"},
         {"at": "scatter", "metres": True, "on": "halls", "each": 5.2, "r": [0.5, 0.8], "tall": [1.8, 3.0], "within": 1.5, "up": [3.1, 3.2], "profile": [[0, 1], [0.45, 1, "trim"], [0.52, 1], [0.92, 1], [1, 0.5]]},
         {"at": "scatter", "metres": True, "each": 6.5, "r": [0.06, 0.09], "tall": [55, 95], "within": 6, "up": [3, 3.2], "profile": [[0, 1.4], [1, 0.7]], "lean": 0.12, "tone": "trim", "tip": {"r": 2.4, "tone": "light"}, "on": "halls"},
         {"at": "edge", "metres": True, "each": 2.6, "r": [0.35, 0.7], "tall": [1.0, 1.9], "within": -1.3, "sides": 4, "up": [-0.7, -0.6], "profile": [[0, 1], [1, 0.96]], "tone": "dark"},
         {"at": "edge", "metres": True, "each": 5.5, "r": [0.4, 0.6], "tall": [1.8, 2.4], "within": -1.4, "up": [-0.7, -0.6], "profile": [[0, 1], [0.3, 1, "trim"], [0.36, 1], [1, 0.95]]}]},
    {"id": "monolith", "name": "Monoliths", "about": "Dark slabs that lean outward, no window anyone has found",
     "wall": [[0, 1.3], [0.93, 0.0], [0.93, 0.1, "light"], [0.955, 0.1], [0.955, 0.0], [1, 0.0]], "legs": False, "posts": False, "plates": False,
     "tones": {"trim": "#121316", "light": "#7FB8C9", "glass": "#1B2A36"}, "paints": ["#3A3D45", "#4A4E58", "#2E3138"], "suits": ["strange", "crush", "hot"]},
    {"id": "streamline", "name": "Streamline", "about": "White curves, long ribbon windows and a bright band: the future as it was going to be",
     "wall": [[0, 0.35, "trim"], [0.1, 0.35], [0.16, 0.0], [0.42, 0.0], [0.42, 0.06, "dark"], [0.62, 0.06], [0.62, 0.0, "light"], [0.67, 0.0], [0.8, 0.12], [0.92, 0.55], [1, 1.15]], "legs": False, "posts": False, "plates": False,
     "corner": {"cut_m": 2.0, "steps": 5}, "tones": {"light": "#D8542E", "dark": "#142029"}, "paints": ["#F0EEE6", "#E3DCC8", "#8FB7BD"], "suits": ["even", "rich", "port", "settled"]},
]
# Walls of one stuff, with no plates to joint: blown, printed, poured or grown.
for style in ROOM_STYLES:
    if style["id"] in ("printed", "bunker", "inflatable", "monolith") or (style.get("masses") and style["id"] != "salvage"):
        style["seams"] = False


# A prefabricated room's cell and height, m: what goes on a lorry or in a drop ship's hold, authored for play.
ROOM_CELL = 3.6
ROOM_HEIGHT = 4.0


def lathe_volume(prof, L, R):
    import math
    v = 0.0
    for (x0, a), (x1, b) in zip(prof, prof[1:]):
        r0, r1 = a * R, b * R
        v += math.pi / 3 * (x1 - x0) * L * (r0 * r0 + r0 * r1 + r1 * r1)
    return v


# Flat-sided parts (JD4): an armoured hull's sections, its tiles, its engine pods and its folding feet. Each body is a
# row of outlines along the part, here in metres; the format holds them in the part's radius. Shapes are authored for
# the picture; volumes and areas are worked out from them.
def solid(radius, rows, tone=None):
    return {**({"tone": tone} if tone else {}),
            "stations": [{"at": at, "corners": [[round(y / radius, 6), round(z / radius, 6)] for y, z in corners]} for at, corners in rows]}


def _box(y0, y1, z0, z1):
    return [(y0, z0), (y1, z0), (y1, z1), (y0, z1)]


def _ring(r, n=8, squash=1.0):
    return [(r * math.cos((2 * i + 1) * math.pi / n), squash * r * math.sin((2 * i + 1) * math.pi / n)) for i in range(n)]


def armour_parts():
    """The armoured drop ship (JD4, redrawn DS2): every shape of it is drop_ship.py's, at its full size."""
    R, S = drop_ship.R, drop_ship.Ship()
    out = []

    def part(pid, name, kind, x0, length, radius, bodies, figures=None, volume=False, points=None, more_points=(), **more):
        solids = drop_ship.shape(bodies, x0, length, radius)
        v, a = map(sum, zip(*(drop_ship.size(b, length, radius) for b in solids)))
        f = {("volume_m3" if volume else "area_m2"): fig(round(v if volume else a, 6), "m3" if volume else "m2", "geometry", "derived", why="worked out from its outlines")}
        out.append({"id": pid, "name": name, "kind": kind, "alone": False, "figures": {**f, **(figures or {})},
                    "points": [*(points or axial(4.0, ["air", "people", "power", "propellant"], length)), *more_points],
                    "shape": {"hint": "box", "length_m": length, "radius_m": radius, "span_m": 2 * radius, "solids": solids},
                    "scale": {"law": "volume" if volume else "area", "stretch": True, "widen": True, ("with_volume" if volume else "with_area"): ["volume_m3" if volume else "area_m2"], "src": "geometry"}, **more})

    tank = {"figures": tank_wall_figures(), "volume": True, "wall_material": TANK_WALL}
    L = drop_ship.LONG
    part("armour-tail", "armoured hull, tail tank", "tank", 5.5, 8.5, R, [S.hull(5.5, 14)], **tank)
    part("armour-tank", "armoured hull, tank section", "tank", 14, 12.8, R, [S.hull(14, 26.8)], **tank)
    part("armour-hold", "armoured hull, cargo hold", "bay", 0, drop_ship.HOLD_TO, R, drop_ship.hold(), volume=True,
         figures={"mass_t": fig(6.2, "t", "authored", why="ours: the light drop ship's hold (1.3 t at 17 m long) grown by area to 37 m, as a skin and frame grow: the bay, its door, the hull's main frame, and the plates, ducts, engine arms and docking ports fixed to it")})
    part("armour-cabin", "armoured hull, cabin", "habitat", 26.8, 5.2, R, S.cabin(), volume=True, more_points=drop_ship.docks(1))
    part("armour-nose", "armoured hull, nose", "shell", 32, 5.0, R, S.nose())
    part("armour-plates", "armoured hull, its bolted plates", "shell", 0, L, R, S.armour())
    part("armour-works", "armoured hull, its ducts, vents and frames", "shell", 0, L, R, S.works())
    # The tiles run the whole length of the hull they are made for, stern to nose.
    part("belly-tiles", "belly heat shield, carbon-capped tiles", "shield", 0, L, R, S.tiles(), to_read=["thickness and mass from the entry heating it must take"])
    part("pod-tiles", "heat shield plate for an engine pod", "shield", 0, drop_ship.POD_LONG, 0.15, drop_ship.pod_plate(),
         points=[{"id": "root", "place": "hull", "size_m": 0.8, "lines": [], "at": [3.1, 0, 0.15], "facing": [0, 0, 1]}],
         to_read=["thickness and mass from the entry heating it must take"])
    part("engine-arms", "engine arms, a pair", "shell", 0, drop_ship.ARM_LONG, R, drop_ship.arms())
    part("tail-fins", "canted tail fins, a pair", "shell", 0, 6.5, R, drop_ship.fins())
    # The port under the hull draws in behind the tiles for the air.
    dock = json.loads(json.dumps(next(p for p in generic_parts() if p["id"] == "docking-port")))
    out.append({**dock, "id": "docking-port-sinking", "name": "docking port, draws in behind a heat shield", "motion": {"kind": "slide", "axis": [-1, 0, 0], "poses": {"out": 0, "in": 0.8}}})
    # The engine: a particle-bed nuclear rocket in a pod that swings from astern to straight down.
    r, L = drop_ship.POD_R, drop_ship.POD_LONG
    out.append({"id": "engine-particle-bed", "name": "particle-bed nuclear rocket in a swinging pod", "kind": "engine", "alone": False,
                "figures": {"exhaust_km_s": fig(9.8, "km s-1", "wiki-timberwind", "derived", check="unverified", why="its specific impulse in vacuum times standard gravity, to two figures"),
                            "isp_s": fig(1000, "s", "wiki-timberwind", check="unverified"),
                            "thrust_n": fig(441300.0, "N", "wiki-timberwind", check="unverified"),
                            "dry_t": fig(1.5, "t", "wiki-timberwind", check="unverified", why="the engine alone: no shielding, no pod")},
                "points": [{"id": "mount", "place": "front", "size_m": 2 * r, "lines": ["propellant", "power"], "at": [L, 0, 0], "facing": [1, 0, 0]}],
                "shape": {"hint": "box", "length_m": L, "radius_m": r, "span_m": 2 * r, "solids": drop_ship.shape(drop_ship.pod(), 0, L, r), "shape_src": "estimated: a pod drawn round an engine of this thrust; the real size is to be read"},
                "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "one engine, one size"},
                "motion": {"kind": "hinge", "axis": [0, 1, 0], "at": [drop_ship.PIVOT, 0, 0], "poses": {"astern": 0, "down": -90, "up-a-little": drop_ship.SPLAY, "down-a-little": -drop_ship.SPLAY}},
                "mix": "uranium-235", "carries": ["hydrogen"], "energy_from": "fuel", "level": 4, "era": "inner-system", "era_src": "authored: designed about 1990, never flown; the first future era",
                "to_read": ["the shielding its crew needs", "how it stops and starts again between landing and lift-off"]})
    leg_long, leg_r = 3.0, 2.1
    out.append({"id": "engine-leg", "name": "landing leg, slides down an engine's case", "kind": "legs", "alone": False,
                "figures": {"reach_m": fig(drop_ship.LEG_DOWN, "m", "geometry", "derived", why="how far past the nozzle it stands")},
                "points": [{"id": "root", "place": "hull", "size_m": 0.8, "lines": [], "at": [leg_long / 2, 0, 0], "facing": [0, 0, 1]}],
                "shape": {"hint": "box", "length_m": leg_long, "radius_m": leg_r, "span_m": 2 * leg_r, "solids": drop_ship.shape(drop_ship.leg(), 0, leg_long, leg_r)},
                "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "authored"},
                "motion": {"kind": "slide", "axis": [-1, 0, 0], "poses": {"up": 0, "kneel": drop_ship.LEG_KNEEL, "down": drop_ship.LEG_DOWN, "tall": drop_ship.LEG_TALL}},
                "to_read": ["its size and mass from the landed weight at the world's gravity"]})
    return out


# The open lander's parts: a craft for worlds with no air, so nothing on it is streamlined or armoured. Flat-sided bodies
# as above, in metres. Shapes, thrusts and masses are ours (fudge register, DL1-turnstone).
def _slab(x0, x1, y0, y1, z0, z1, L):
    return [(round(x0 / L, 6), _box(y0, y1, z0, z1)), (round(x1 / L, 6), _box(y0, y1, z0, z1))]


def _strut(x0, z0, x1, z1, y, w, L):
    """A square strut that climbs as it goes forward."""
    return [(round(x0 / L, 6), _box(y - w, y + w, z0 - w, z0 + w)), (round(x1 / L, 6), _box(y - w, y + w, z1 - w, z1 + w))]


def _brace(x, y0, z0, y1, z1, w, L):
    """A square strut across the craft, from (y0, z0) to (y1, z1)."""
    n = math.hypot(y1 - y0, z1 - z0)
    dy, dz = -(z1 - z0) / n * w, (y1 - y0) / n * w
    c = [(y0 - dy, z0 - dz), (y1 - dy, z1 - dz), (y1 + dy, z1 + dz), (y0 + dy, z0 + dz)]
    return [(round((x - w) / L, 6), c), (round((x + w) / L, 6), c)]


def open_lander_parts():
    out = []

    def part(pid, name, kind, L, R, solids, figures, points, **more):
        assert 1 <= len(solids) <= 32, f"{pid}: {len(solids)} solids, and the kernel reads 1 to 32 of them"
        out.append({"id": pid, "name": name, "kind": kind, "alone": False, "figures": figures, "points": points,
                    "shape": {"hint": "box", "length_m": L, "radius_m": R, "span_m": 2 * R, "solids": solids, "shape_src": "ours"},
                    "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "comes in one size (ours)"}, **more})

    # The frame: a deck on two beams, an outrigger to each foot, struts up round the tanks, and the ladder at the front.
    L, R = 8.4, 3.2
    s = lambda rows, tone=None: solid(R, rows, tone)
    frame = [s(_slab(0.2, 7.0, -1.5, 1.5, -0.08, 0.08, L)), s(_slab(7.0, 8.2, -0.9, 0.9, -0.06, 0.06, L), "trim")]
    for y in (-1.6, 1.6):
        frame += [s(_slab(0, 7.2, y - 0.1, y + 0.1, -0.3, 0.2, L), "trim"), s(_strut(1.3, 0.2, 2.5, 2.1, y, 0.05, L), "trim"), s(_strut(3.9, 2.1, 5.1, 0.2, y, 0.05, L), "trim")]
    for x in (1.3, 5.6):
        frame += [s(_slab(x - 0.13, x + 0.13, -R, R, -0.14, 0.12, L), "trim"), *[s(_brace(x, side * 3.1, 0.1, side * 1.55, 1.75, 0.06, L) if side > 0 else _brace(x, -1.55, 1.75, -3.1, 0.1, 0.06, L), "trim") for side in (1, -1)]]
    frame += [s(_slab(8.14, 8.22, y - 0.04, y + 0.04, -2.0, 1.0, L), "trim") for y in (-0.32, 0.32)]
    frame += [s(_slab(8.15, 8.21, -0.32, 0.32, z - 0.025, z + 0.025, L), "trim") for z in (-1.8, -1.4, -1.0, -0.6)]
    part("open-frame", "open lander's frame", "truss", L, R, frame, {"mass_t": fig(0.9, "t", "authored", why="ours: a light alloy frame, about a twentieth of the loaded weight")},
         [{"id": "front", "place": "front", "size_m": 2.0, "lines": ["power", "propellant"], "at": [L, 0, 0], "facing": [1, 0, 0]}])
    # The cabin: eight-sided, two forward windows over the hatch, one each side, and a docking ring on its roof.
    L, R = 2.7, 1.5
    s = lambda rows, tone=None: solid(R, rows, tone)
    wall = [(-0.95, -1.3), (0.95, -1.3), (1.45, -0.75), (1.45, 0.65), (0.85, 1.25), (-0.85, 1.25), (-1.45, 0.65), (-1.45, -0.75)]
    face = [(-0.75, -1.2), (0.75, -1.2), (1.05, -0.75), (1.05, 0.25), (0.65, 0.6), (-0.65, 0.6), (-1.05, 0.25), (-1.05, -0.75)]
    cabin = [s([(0, face), (0.14, wall), (0.74, wall), (1, face)])]
    # Glass follows the sloping brow, from the roof's edge to the face.
    pane = lambda a, b: s([(0.765, _box(a, b, 0.93, 1.22)), (0.985, _box(a * 0.88, b * 0.88, 0.36, 0.66))], "dark")
    cabin += [pane(0.08, 0.72), pane(-0.72, -0.08)]
    cabin += [s([(0.38, _box(*sorted((q * 1.4, q * 1.475)), -0.1, 0.5)), (0.62, _box(*sorted((q * 1.4, q * 1.475)), -0.1, 0.5))], "dark") for q in (1, -1)]
    cabin += [s([(0.95, _box(-0.42, 0.42, -1.1, 0.1)), (1.02, _box(-0.42, 0.42, -1.1, 0.1))], "trim")]
    cabin += [s([(round(x / L, 6), [(y, z) for y, z in _box(-w, w, 1.2, 1.48)]) for x, w in ((0.55, 0.25), (0.75, 0.5), (1.35, 0.5), (1.55, 0.25))], "trim")]
    part("open-cabin", "open lander's cabin", "habitat", L, R, cabin, {"volume_m3": fig(round(sum(drop_ship.size(b, L, R)[0] for b in cabin), 6), "m3", "geometry", "derived", why="worked out from its outlines"), "mass_t": fig(1.6, "t", "authored", why="ours: a two-deck van's room for four in suits")},
         axial(2.0, ["air", "people", "power"], L))
    # The engine: a bell on a short thrust chamber, hung nozzle down under the deck by its hinge.
    L, R = 1.5, 0.48
    s = lambda rows, tone=None: solid(R, rows, tone)
    bell = [s([(0, _ring(0.48, 12)), (0.18, _ring(0.43, 12)), (0.36, _ring(0.33, 12)), (0.5, _ring(0.2, 12)), (0.58, _ring(0.12, 12))], "trim"), s([(0.58, _ring(0.2)), (0.86, _ring(0.24)), (1, _ring(0.14))])]
    part("open-engine", "hydrogen and oxygen landing engine", "engine", L, R, bell,
         {"exhaust_km_s": fig(4.41, "km s-1", "authored", why="ours: 450 s, what upper-stage engines burning hydrogen and oxygen reach"), "thrust_n": fig(35000.0, "N", "authored", why="ours: four lift the full lander at a little under one Earth gravity"), "dry_t": fig(0.09, "t", "authored", why="ours: about forty times its own weight in thrust")},
         [{"id": "mount", "place": "front", "size_m": 0.8, "lines": ["propellant", "power"], "at": [L, 0, 0], "facing": [1, 0, 0]}],
         mix="hydrogen-oxygen", energy_from="fuel", motion={"kind": "hinge", "axis": [0, 1, 0], "at": [L, 0, 0], "poses": {"astern": 0, "down": -90}})
    # A foot: a sprung leg under its outrigger, on a round pad.
    L, R = 1.1, 0.55
    s = lambda rows, tone=None: solid(R, rows, tone)
    pad = lambda z0, z1, k: s([(round((0.55 + x * k) / L, 6), _box(-w * k, w * k, z0, z1)) for x, w in ((-0.55, 0.22), (-0.38, 0.4), (-0.22, 0.52), (0.22, 0.52), (0.38, 0.4), (0.55, 0.22))])
    foot = [pad(-2.2, -2.1, 1.0), pad(-2.1, -1.98, 0.6), s(_slab(0.41, 0.69, -0.14, 0.14, -1.1, 0.3, L)), s(_slab(0.47, 0.63, -0.08, 0.08, -2.0, -1.1, L), "trim")]
    part("open-foot", "open lander's foot", "legs", L, R, foot, {"reach_m": fig(2.2, "m", "geometry", "derived", why="how far it stands below where it is fixed"), "mass_t": fig(0.08, "t", "authored", why="ours: four of them, about a twentieth of the empty weight")},
         [{"id": "root", "place": "hull", "size_m": 0.8, "lines": [], "at": [0.55, 0, 0], "facing": [0, 0, 1]}])
    # The lifter (GV6): the same way of building on tall legs, with nothing under its deck but four arms that hold a
    # vehicle by its sides. Its outriggers stand wider than any truck, so what it sets down drives out between its legs.
    L, R = 12.0, 3.95
    s = lambda rows, tone=None: solid(R, rows, tone)
    lifter = [s([(round(x / L, 6), _box(-w, w, -0.08, 0.1)) for x, w in ((0.3, 1.6), (8.6, 1.6), (8.8, 1.1), (11.9, 1.1))])]
    for y in (-1.75, 1.75):
        lifter += [s(_slab(0, 11.4, y - 0.13, y + 0.13, -0.26, 0.24, L), "trim"), s(_strut(1.0, 0.24, 2.9, 2.5, y, 0.06, L), "trim"), s(_strut(5.6, 2.5, 7.6, 0.24, y, 0.06, L), "trim")]
    for x in (2.2, 9.2):
        lifter += [s(_slab(x - 0.17, x + 0.17, -R, R, -0.18, 0.16, L), "trim"), *[s(_brace(x, side * 3.8, 0.1, side * 1.72, 2.0, 0.07, L) if side > 0 else _brace(x, -1.72, 2.0, -3.8, 0.1, 0.07, L), "trim") for side in (1, -1)]]
    # The engines' own arms, and a rail that ties the outriggers on each side.
    for x in (3.7, 7.7):
        lifter += [s(_slab(x - 0.12, x + 0.12, -3.2, 3.2, -0.14, 0.1, L), "trim")]
    lifter += [s(_slab(2.2, 9.2, y - 0.08, y + 0.08, -0.1, 0.06, L), "trim") for y in (-3.15, 3.15)]
    # The arms that hold what it carries, their pads turned in.
    for x in (4.4, 7.0):
        for side in (1, -1):
            lifter += [s(_slab(x - 0.09, x + 0.09, *sorted((side * 1.72, side * 1.88)), -1.5, -0.2, L), "trim"), s(_slab(x - 0.28, x + 0.28, *sorted((side * 1.66, side * 1.76)), -1.62, -1.3, L), "dark")]
    # A ladder down a leg, from the deck.
    lifter += [s(_slab(9.44, 9.5, y - 0.03, y + 0.03, -3.7, 0.1, L), "trim") for y in (3.2, 3.7)] + [s(_slab(9.44, 9.5, 3.2, 3.7, z - 0.025, z + 0.025, L), "trim") for z in (-3.3, -2.6, -1.9, -1.2, -0.5)]
    part("lifter-frame", "lifter's frame and holding arms", "truss", L, R, lifter, {"mass_t": fig(2.2, "t", "authored", why="ours: a light alloy frame, about a fifteenth of the loaded weight")},
         [{"id": "front", "place": "front", "size_m": 2.0, "lines": ["power", "propellant"], "at": [L, 0, 0], "facing": [1, 0, 0]}, {"id": "sling", "place": "hull", "size_m": 2.0, "lines": ["power"], "at": [5.7, 0, -0.26], "facing": [0, 0, -1]}])
    # Its legs: a tall one under each outrigger, on a wide round pad.
    L, R = 1.4, 0.7
    s = lambda rows, tone=None: solid(R, rows, tone)
    pad = lambda z0, z1, k: s([(round((0.7 + x * k) / L, 6), _box(-w * k, w * k, z0, z1)) for x, w in ((-0.7, 0.28), (-0.48, 0.5), (-0.28, 0.66), (0.28, 0.66), (0.48, 0.5), (0.7, 0.28))])
    leg = [pad(-4.1, -3.98, 1.0), pad(-3.98, -3.84, 0.6), s(_slab(0.52, 0.88, -0.18, 0.18, -2.3, 0.4, L)), s(_slab(0.59, 0.81, -0.11, 0.11, -3.86, -2.3, L), "trim")]
    part("lifter-leg", "lifter's tall leg", "legs", L, R, leg, {"reach_m": fig(4.1, "m", "geometry", "derived", why="how far it stands below where it is fixed"), "mass_t": fig(0.2, "t", "authored", why="ours: four of them, about a tenth of the empty weight")},
         [{"id": "root", "place": "hull", "size_m": 0.8, "lines": [], "at": [0.7, 0, 0], "facing": [0, 0, 1]}])
    # Radiators: two white leaves over the tanks, facing the sky.
    L, R = 4.0, 1.7
    s = lambda rows, tone=None: solid(R, rows, tone)
    leaf = lambda q: [(q * 0.12, 0.02), (q * 1.65, 0.34), (q * 1.65, 0.4), (q * 0.12, 0.08)][::1 if q > 0 else -1]
    roof = [s([(0, leaf(q)), (1, leaf(q))]) for q in (1, -1)] + [s(_slab(0.0, L, -0.12, 0.12, -0.08, 0.12, L), "trim")]
    roof += [s(_slab(x - 0.05, x + 0.05, -0.05, 0.05, -0.7, 0.0, L), "trim") for x in (0.3, 2.0, 3.7)]
    part("open-roof", "open lander's cooling roof", "shell", L, R, roof, {"area_m2": fig(12.6, "m2", "geometry", "derived", why="its two leaves' upper sides"), "mass_t": fig(0.15, "t", "authored", why="ours")}, axial(0.8, ["power"], L))
    return out


# Example ships (CM14c part 2), assembled from the palette's parts as the mock-up's are (Alex accepted the mock-up,
# sse4/handover-screens/CM-builder-mockup/): each is only a build recipe, so it can be pulled apart, resized and
# repainted. Shapes and arrangements are authored for pictures; every figure is the parts' own, and a part without a
# mass leaves the build's delta-v unsaid until its sizing block reads it (no structure mass is typed here).
def _sym(n, base, part, on, clock=0, **kw):
    g = f"{base}-g"
    return [dict({"key": f"{base}{i + 1}", "part": part, "on": on, "place": "hull", "clock_deg": (clock + i * 360 / n) % 360}, **({"sym": g} if n > 1 else {}), **kw) for i in range(n)]


def _rooms(root, rows):
    """Rooms laid out on a grid of cells, east then north, each clipped to the first one's side at its own bearing and distance."""
    key0, part0, e0, n0, turn0, across0, more0 = root
    out = [{"key": key0, "part": part0, **({"turn_deg": turn0} if turn0 else {}), **more0}]
    for key, part, e, n, turn, across, more in rows:
        de, dn = (e - e0) * ROOM_CELL, (n - n0) * ROOM_CELL
        out.append({"key": key, "part": part, "on": key0, "place": "hull", "along": 0.5, "clock_deg": round(math.degrees(math.atan2(de, dn)) % 360, 9),
                    "out_m": round(math.hypot(de, dn) - (across0 + across) * ROOM_CELL / 2, 9), **({"turn_deg": turn} if turn else {}), **more})
    return out


ROOM_PALE, ROOM_OCHRE = {"paint": "#C9C5B8"}, {"paint": "#C98A35"}
# Designs that stand on the ground (GC3), offered wherever a construct is put: each is only parts, like any ship.
GROUND_DESIGNS = [
    {"id": "landing-pad", "name": "Landing pad", "about": "A marked eight-sided tile, edge lights, two lit masts",
     "parts": [{"key": "tile", "part": "pad-tile", "paint": "#77756E"},
               {"key": "mark", "part": "pad-marking", "on": "tile", "place": "front", "paint": "#E8E4D8"},
               *_sym(8, "edge", "pad-light", "tile", 22.5, along=1.0),
               *[x for i, c in enumerate((0, 180)) for x in (
                   {"key": f"mast{i + 1}", "part": "truss", "on": "tile", "place": "front", "ring_m": 12.0, "clock_deg": c, "length_m": 9.0, "radius_m": 0.25},
                   {"key": f"lamp{i + 1}", "part": "floodlight", "on": f"mast{i + 1}", "place": "hull", "clock_deg": (c + 180) % 360, "along": 0.97})]]},
    {"id": "hulk", "name": "Old hulk", "about": "A ship that came down and stayed: engines cold, ribs showing, somebody's lamp over the hole in its side",
     "parts": [{"key": "hulk", "part": "room-hulk", "paint": "#7D8084", "style": "salvage"}]},
    {"id": "scrap-yard", "name": "Scrap yard", "about": "A heap, crates and spars behind a fence of old deck plate",
     "parts": [{"key": "yard", "part": "room-scrap", "paint": "#8B5A3C", "style": "salvage"}]},
    {"id": "ground-base", "name": "Ground base", "about": "Upright habitat cans on a slab, joined at a node, with a dish and a lit mast", "crew": 12,
     "parts": [{"key": "slab", "part": "slab", "radius_m": 14.0, "paint": "#55585A"},
               {"key": "hall", "part": "habitat-10m", "on": "slab", "place": "front", "length_m": 6.0, "radius_m": 4.2, "paint": "#C9C5B8"},
               *[{"key": f"hab{i + 1}", "part": "habitat-4m", "on": "slab", "place": "front", "ring_m": 8.4, "clock_deg": c, "length_m": 7.5, "paint": p}
                 for i, (c, p) in enumerate(((30, "#C9C5B8"), (150, "#C9C5B8"), (270, "#B8632E")))],
               {"key": "top", "part": "node-4", "on": "hall", "place": "front"},
               {"key": "dish", "part": "dish", "on": "top", "place": "front"},
               {"key": "mast", "part": "truss", "on": "slab", "place": "front", "ring_m": 12.0, "clock_deg": 90, "length_m": 12.0, "radius_m": 0.3},
               {"key": "lamp", "part": "floodlight", "on": "mast", "place": "hull", "clock_deg": 270, "along": 0.97},
               {"key": "beacon", "part": "beacon", "on": "mast", "place": "front"}]},
    {"id": "modular-base", "name": "Modular base", "about": "Prefabricated rooms on legs, joined into one base: command, quarters, a mess hall, round-ended modules, a garage and an airlock", "crew": 24,
     "parts": [*_rooms(("hub", "room-command", 3, -2, 0, 3, ROOM_OCHRE), [
                   ("airlock", "room-airlock", 3, -5, 0, 1, ROOM_PALE),
                   ("spine-west", "room-passage-3", 1, 0, 90, 1, ROOM_PALE),
                   ("spine-middle", "room-cell", 3, 0, 0, 1, ROOM_PALE),
                   ("spine-east", "room-passage-3", 5, 0, 90, 1, ROOM_PALE),
                   ("garage", "room-garage", 0, 2, 90, 3, ROOM_OCHRE),
                   ("west-end", "room-bay-end", -1.5, -0.5, 270, 2, ROOM_PALE),
                   ("quarters-way", "room-passage-2", 0, -1.5, 0, 1, ROOM_PALE),
                   ("quarters", "room-quarters", -1, -4, 0, 3, ROOM_PALE),
                   ("rotunda-way", "room-cell", 4, 1, 0, 1, ROOM_PALE),
                   ("rotunda", "room-rotunda", 4, 2.85, 0, 3, ROOM_OCHRE),
                   ("east-hall", "room-mess", 8, 0.5, 0, 3, ROOM_PALE),
                   ("south-way", "room-cell", 5, -3, 0, 1, ROOM_PALE),
                   ("south-end", "room-bay-end", 6.5, -3.5, 90, 2, ROOM_OCHRE)]),
               {"key": "quarters-loft", "part": "room-loft", "on": "quarters", "place": "front", "paint": "#8E9291"},
               {"key": "mast", "part": "truss", "on": "hub", "place": "front", "ring_m": 4.2, "clock_deg": 45, "length_m": 7.0, "radius_m": 0.2},
               {"key": "beacon", "part": "beacon", "on": "mast", "place": "front"},
               {"key": "dish", "part": "dish", "on": "quarters-loft", "place": "front"},
               {"key": "door-lamp", "part": "floodlight", "on": "airlock", "place": "hull", "clock_deg": 180, "along": 0.92, "out_m": 3.7},
               {"key": "gate-lamp", "part": "floodlight", "on": "garage", "place": "hull", "clock_deg": 270, "along": 0.92}]},
    {"id": "light-tower", "name": "Light tower", "about": "A tall mast on a small slab with one great lamp that lights the ground all round it",
     "parts": [{"key": "slab", "part": "slab", "radius_m": 1.5, "paint": "#55585A"},
               {"key": "mast", "part": "truss", "on": "slab", "place": "front", "length_m": 14.0, "radius_m": 0.3},
               {"key": "lamp", "part": "area-light", "on": "mast", "place": "front"}]},
    {"id": "air-plant", "name": "Air plant", "about": "A terraforming plant: three great process towers over their tanks, vents and cooling panels",
     "parts": [{"key": "slab", "part": "slab", "radius_m": 34.0, "length_m": 1.5, "paint": "#4A4C4E"},
               *[x for i, c in enumerate((0, 120, 240)) for x in (
                   {"key": f"tank{i + 1}", "part": "tank-10m", "on": "slab", "place": "front", "ring_m": 17.0, "clock_deg": c, "length_m": 26.0, "radius_m": 9.0, "paint": "#8C8F8E"},
                   {"key": f"neck{i + 1}", "part": "tank-10m", "on": f"tank{i + 1}", "place": "front", "length_m": 22.0, "radius_m": 5.5, "paint": "#A6A294"},
                   {"key": f"vent{i + 1}", "part": "tank-10m", "on": f"neck{i + 1}", "place": "front", "length_m": 6.0, "radius_m": 7.0, "paint": "#B8632E"},
                   {"key": f"mark{i + 1}", "part": "beacon", "on": f"vent{i + 1}", "place": "front"})],
               {"key": "core", "part": "tank-10m", "on": "slab", "place": "front", "length_m": 40.0, "radius_m": 6.0, "paint": "#6F7476"},
               *_sym(6, "cool", "radiator-panel", "core", 30, along=0.8, length_m=14.0)]},
]

# A design that can be flown down carries the figures the descent sums ask of a lander (sse-nav `Lander`), so the Land
# screen offers it beside the stock ones and draws its own shape. Its figures are the kind of craft it is, authored for
# play (fudge register, FILM-dropship); how the way down goes is worked out from them, never said here.
LANDER_DESIGNS = [
    {"id": "turnstone", "name": "Turnstone open lander", "about": "A lander for worlds with no air: a cabin for four on an open frame, four round tanks of hydrogen and oxygen, and four engines under the deck. It can come down on the Moon and fly back to orbit",
     "lander": {"name": "Turnstone open lander", "mass_kg": 16000.0, "area_m2": 34.0, "cd": 1.2, "nose_radius_m": 1.5,
                "engine": {"thrust_n": 140000.0, "isp_s": 450.0, "propellant_kg": 10000.0, "vacuum_thrust_n": 140000.0, "vacuum_isp_s": 450.0},
                "heat_limit_w_cm2": 1.0, "touchdown_m_s": 3.0, "belly_down": True},
     "look": {"plate": "blanket-white", "frames": "#6E6F6C"},
     "crew": 4,
     "fuels": ["hydrogen", "oxygen"],
     "parts": [{"key": "frame", "part": "open-frame", "paint": "#8B8C88"},
               {"key": "cabin", "part": "open-cabin", "on": "frame", "place": "hull", "clock_deg": 0, "along": round(6.35 / 8.4, 6), "out_m": round(1.42 - 3.2 - 1.5, 6), "paint": "#D8D6CC"},
               *[{"key": f"tank-{k}-{side}", "part": "tank-round", "on": "frame", "place": "hull", "length_m": 2.4, "radius_m": 1.2, "along": round(x / 8.4, 6), "clock_deg": c, "out_m": round(math.hypot(1.25, 1.34) - 3.2 - 1.2, 6), "paint": "#C08A3A"}
                 for k, x in (("aft", 1.3), ("fore", 3.75)) for side, c in (("right", round(math.degrees(math.atan2(1.25, 1.34)), 6)), ("left", round(360 - math.degrees(math.atan2(1.25, 1.34)), 6)))],
               {"key": "roof", "part": "open-roof", "on": "frame", "place": "hull", "clock_deg": 0, "along": round(2.55 / 8.4, 6), "out_m": round(2.75 - 3.2 - 1.7, 6), "paint": "#E6E5DF"},
               *[{"key": f"engine-{k}-{side}", "part": "open-engine", "on": "frame", "place": "hull", "along": round((x - 0.75) / 8.4, 6), "clock_deg": c, "out_m": round(0.75 - 3.2 - 0.48, 6), "paint": "#77787A"}
                 for k, x in (("aft", 2.3), ("fore", 4.6)) for side, c in (("right", 90), ("left", 270))],
               *[{"key": f"foot-{k}-{side}", "part": "open-foot", "on": "frame", "place": "hull", "along": round(x / 8.4, 6), "clock_deg": c, "turn_deg": 90 - c, "out_m": round(3.05 - 3.2 - 0.55, 6), "paint": "#C9A24A"}
                 for k, x in (("aft", 1.3), ("fore", 5.6)) for side, c in (("right", 90), ("left", 270))],
               {"key": "dish", "part": "dish", "on": "cabin", "place": "hull", "clock_deg": 300, "along": 0.15, "length_m": 0.25, "radius_m": 0.45},
               {"key": "beacon", "part": "beacon", "on": "cabin", "place": "hull", "clock_deg": 0, "along": 0.12, "out_m": -0.2},
               *[{"key": f"lamp-{side}", "part": "floodlight", "on": "frame", "place": "hull", "clock_deg": c, "along": 0.93, "out_m": -2.4, "length_m": 0.2, "radius_m": 0.14} for side, c in (("right", 90), ("left", 270))]],
     "states": [{"id": "landed", "name": "Landing", "poses": {f"engine-{k}-{s}": "down" for k in ("aft", "fore") for s in ("right", "left")}}]},
    # The lifter (GV6; Alex, 31 Dec 2026: "have a dropship drop one"). Figures typed beside the build (fudge register, GV6-fulmar).
    {"id": "fulmar", "name": "Fulmar vehicle lifter", "about": "An open drop ship for worlds with little or no air. It carries a truck or a rover under its deck, comes down over the spot on tall legs, lets go, and leaves the vehicle standing there to be driven away",
     "lander": {"name": "Fulmar vehicle lifter", "mass_kg": 34000.0, "area_m2": 62.0, "cd": 1.2, "nose_radius_m": 1.5,
                "engine": {"thrust_n": 280000.0, "isp_s": 450.0, "propellant_kg": 18000.0, "vacuum_thrust_n": 280000.0, "vacuum_isp_s": 450.0},
                "heat_limit_w_cm2": 1.0, "touchdown_m_s": 2.0, "belly_down": True, "carries_kg": 8000.0},
     "look": {"plate": "blanket-white", "frames": "#6E6F6C"},
     "crew": 2,
     "fuels": ["hydrogen", "oxygen"],
     "parts": [{"key": "frame", "part": "lifter-frame", "paint": "#8B8C88"},
               {"key": "cabin", "part": "open-cabin", "on": "frame", "place": "hull", "clock_deg": 0, "along": round(10.2 / 12, 6), "out_m": round(1.42 - 3.95 - 1.5, 6), "paint": "#D8D6CC"},
               *[{"key": f"tank-{k}-{side}", "part": "tank-round", "on": "frame", "place": "hull", "length_m": 2.9, "radius_m": 1.45, "along": round(x / 12, 6), "clock_deg": c, "out_m": round(math.hypot(1.5, 1.6) - 3.95 - 1.45, 6), "paint": "#C08A3A"}
                 for k, x in (("aft", 2.3), ("fore", 6.3)) for side, c in (("right", round(math.degrees(math.atan2(1.5, 1.6)), 6)), ("left", round(360 - math.degrees(math.atan2(1.5, 1.6)), 6)))],
               {"key": "roof", "part": "open-roof", "on": "frame", "place": "hull", "clock_deg": 0, "along": round(4.3 / 12, 6), "out_m": round(3.2 - 3.95 - 1.7, 6), "paint": "#E6E5DF"},
               *[{"key": f"engine-{k}-{side}", "part": "open-engine", "on": "frame", "place": "hull", "along": round((x - 0.75) / 12, 6), "clock_deg": c, "out_m": round(3.15 - 3.95 - 0.48, 6), "paint": "#77787A"}
                 for k, x in (("aft", 3.2), ("aft-mid", 4.2), ("fore-mid", 7.2), ("fore", 8.2)) for side, c in (("right", 90), ("left", 270))],
               *[{"key": f"leg-{k}-{side}", "part": "lifter-leg", "on": "frame", "place": "hull", "along": round(x / 12, 6), "clock_deg": c, "turn_deg": 90 - c, "out_m": round(3.75 - 3.95 - 0.7, 6), "paint": "#C9A24A"}
                 for k, x in (("aft", 2.2), ("fore", 9.2)) for side, c in (("right", 90), ("left", 270))],
               {"key": "dish", "part": "dish", "on": "cabin", "place": "hull", "clock_deg": 300, "along": 0.15, "length_m": 0.25, "radius_m": 0.45},
               {"key": "beacon", "part": "beacon", "on": "cabin", "place": "hull", "clock_deg": 0, "along": 0.12, "out_m": -0.2},
               *[{"key": f"lamp-{side}", "part": "floodlight", "on": "frame", "place": "hull", "clock_deg": c, "along": 0.95, "out_m": -2.9, "length_m": 0.2, "radius_m": 0.14} for side, c in (("right", 90), ("left", 270))]],
     "states": [{"id": "landed", "name": "Landing", "poses": {f"engine-{k}-{s}": "down" for k in ("aft", "aft-mid", "fore-mid", "fore") for s in ("right", "left")}}]},
    {"id": "kittiwake", "name": "Kittiwake drop ship", "about": "An armoured nuclear drop ship. It comes in on its tiled belly, swings four engines down to land, and carries the hydrogen to fly back to orbit",
     "lander": {"name": "Kittiwake drop ship", "mass_kg": 111000.0, "area_m2": 300.0, "cd": 1.3, "nose_radius_m": 4.0,
                "engine": {"thrust_n": 1571200.0, "isp_s": 890.0, "propellant_kg": 74000.0, "vacuum_thrust_n": 1765200.0, "vacuum_isp_s": 1000.0},
                "heat_limit_w_cm2": 66.0, "touchdown_m_s": 3.0, "lift_to_drag": 0.5, "belly_down": True, "last_blast": True},
     "look": {"plate": "armour-plate", "tiles": "armour-tiles", "frames": "#5A5B58", "soot_m": 2.2, "wear": 1,
              "bands": [{"x": [29.4, 30.0], "colour": "#B98A2E"}, {"z": [5.4, 6.0], "colour": "#B98A2E"}, {"x": [23.5, 24.0], "colour": "#C9A02C", "stripes": True}],
              "number": {"digits": "07", "at": [16.0, 1.0], "high_m": 2.1, "colour": "#C9C7BC"}},
     "crew": 4,
     "fuels": ["hydrogen"],
     "parts": [{"key": "hold", "part": "armour-hold", "paint": "#4C5350", "door": {"side": "stern", "long_m": drop_ship.DOOR_WIDE, "across_m": drop_ship.DOOR_HIGH, "opens": "ramp", "falls_deg": drop_ship.ramp_falls()}},
               {"key": "tail", "part": "armour-tail", "on": "hold", "place": "front", "paint": "#4C5350"},
               {"key": "tank", "part": "armour-tank", "on": "tail", "place": "front", "paint": "#545B57"},
               {"key": "cabin", "part": "armour-cabin", "on": "tank", "place": "front", "paint": "#545B57"},
               {"key": "nose", "part": "armour-nose", "on": "cabin", "place": "front", "paint": "#4C5350"},
               # What is fixed to the hull's frame is in what the hold weighs, so it is not weighed again as a shell of its own.
               *[{"key": k, "part": p, "on": "tank", "place": "hull", "clock_deg": 0, "along": round((18.5 - 14) / 12.8, 9), "out_m": -12.4, "mass_in": "hold", **c} for k, p, c in (("plates", "armour-plates", {"paint": "#545B57"}), ("works", "armour-works", {}))],
               {"key": "dock-top", "part": "docking-port", "on": "cabin", "place": "port", "point": "top", "mass_in": "hold"},
               {"key": "dock-belly", "part": "docking-port-sinking", "on": "cabin", "place": "port", "point": "belly", "mass_in": "hold"},
               {"key": "tiles", "part": "belly-tiles", "on": "tank", "place": "hull", "clock_deg": 180, "along": round((18.5 - 14) / 12.8, 9), "out_m": -12.4, "paint": "#303234"},
               {"key": "fins", "part": "tail-fins", "on": "hold", "place": "front", "sink_m": 3.0, "paint": "#454B49"},
               {"key": "arms-aft", "part": "engine-arms", "on": "tail", "place": "front", "sink_m": 14 - drop_ship.ARMS[0], "mass_in": "hold", "paint": "#454B49"},
               {"key": "arms-fore", "part": "engine-arms", "on": "tank", "place": "front", "sink_m": round(26.8 - drop_ship.ARMS[1], 6), "mass_in": "hold", "paint": "#454B49"},
               *[x for k, on, sink in (("aft", "tail", 14 - drop_ship.PODS[0]), ("fore", "tank", 26.8 - drop_ship.PODS[1])) for side, c in (("right", 90), ("left", 270)) for x in (
                   {"key": f"engine-{k}-{side}", "part": "engine-particle-bed", "on": on, "place": "front", "sink_m": round(sink, 6), "ring_m": 9.4, "clock_deg": c, "paint": "#5D6460"},
                   {"key": f"plate-{k}-{side}", "part": "pod-tiles", "on": f"engine-{k}-{side}", "place": "hull", "clock_deg": 180, "along": 0.5, "paint": "#303234"},
                   {"key": f"leg-{k}-{side}", "part": "engine-leg", "on": f"engine-{k}-{side}", "place": "hull", "clock_deg": 90, "along": 0.241935, "out_m": -3.35})],
               {"key": "beacon", "part": "beacon", "on": "tail", "place": "hull", "clock_deg": 0, "along": 0.5, "out_m": -2.1},
               *[{"key": f"lamp-{side}", "part": "floodlight", "on": "nose", "place": "behind", "ring_m": 4.35, "clock_deg": c} for side, c in (("right", 105), ("left", 255))]],
     # In space the forward engine of one side leans up and the one behind it down, and the other side the other way about: no
     # flame meets an engine, and the four pushes add up to one straight ahead (Alex, 1 Jan 2027).
     "states": [{"id": "space", "name": "In space", "poses": {f"engine-{k}-{s}": "up-a-little" if (k == "fore") == (s == "right") else "down-a-little" for k in ("aft", "fore") for s in ("right", "left")}, "to": [{"state": "entry", "s": 12}]},
                {"id": "entry", "name": "Entry and climb", "poses": {"dock-belly": "in"}, "to": [{"state": "landed", "s": 12}, {"state": "space", "s": 12}]},
                {"id": "landed", "name": "Landing", "poses": {"dock-belly": "in", **{f"{p}-{k}-{s}": "down" for p in ("engine", "leg") for k in ("aft", "fore") for s in ("right", "left")}}, "to": [{"state": "entry", "s": 12}, {"state": "unloading", "s": 10}]},
                {"id": "unloading", "name": "Ramp down", "poses": {"dock-belly": "in", "hold": "open", **{f"engine-{k}-{s}": "down" for k in ("aft", "fore") for s in ("right", "left")}, **{f"leg-{k}-{s}": "kneel" if k == "aft" else "tall" for k in ("aft", "fore") for s in ("right", "left")}}, "to": [{"state": "landed", "s": 10}]}]},
]


# The drop ship again with an air probe let down on a line (HL1; Alex, 31 Dec 2026: "general reuasble systems - even better
# if a few can be used in examples"): what lets the line down is only a state, so any craft's part can be let down the same.
def _sounder():
    k = next(d for d in LANDER_DESIGNS if d["id"] == "kittiwake")
    return {"id": "shearwater", "name": "Shearwater air sounder", "about": "The drop ship with an air probe under its tank. It hangs over a world on its engines and drags the probe through the air below on five kilometres of line",
            "look": {**k["look"], "number": {**k["look"]["number"], "digits": "12"}}, "crew": k["crew"], "fuels": k["fuels"],
            "parts": [*k["parts"], {"key": "probe", "part": "hull-section", "on": "tank", "place": "hull", "clock_deg": 180, "along": 0.5, "length_m": 1.6, "radius_m": 0.45, "ends": [0.4, 0.4], "paint": "#C9A02C"}],
            "states": [{"id": "whole", "name": "Probe stowed", "to": [{"state": "sounding", "s": 1800}]},
                       {"id": "sounding", "name": "Probe let down on its line", "mounts": {"probe": {"let_out_m": 5000}}, "to": [{"state": "whole", "s": 1800}]}]}


# A craft that climbs out of a giant (DV1): Saturn asks about 19 km/s of it from the 1 bar level, so seven parts in eight of it
# are hydrogen, in one plain round tank, with its engines drawn in behind where the air does not catch them.
def _diver():
    hull, dark = "#B9B4A4", "#5D6460"
    ring = lambda name, n, r: [{"key": f"engine-{name}-{i + 1}", "part": "engine-particle-bed", "on": "tank", "place": "behind", "ring_m": r, "clock_deg": round(360 * i / n, 3), "paint": dark} for i in range(n)]
    return {"id": "guillemot", "name": "Guillemot cloud diver", "about": "A nuclear ship that flies down into a giant's air and back. It falls on its tiled belly, then stands on its engines. Nearly all of it is hydrogen, so it fills up at a station before it climbs out",
            "crew": 3, "fuels": ["hydrogen"],
            "parts": [{"key": "tank", "part": "tank-10m", "length_m": 50, "radius_m": 6.2, "paint": hull},
                      {"key": "tank-fore", "part": "tank-10m", "on": "tank", "place": "front", "length_m": 6, "radius_m": 4.2, "paint": hull},
                      {"key": "cabin", "part": "crew-capsule", "on": "tank-fore", "place": "front", "paint": "#D8D6CC"},
                      {"key": "port", "part": "docking-port", "on": "cabin", "place": "front"},
                      {"key": "tiles", "part": "belly-tiles", "on": "tank", "place": "hull", "clock_deg": 180, "along": 0.5, "length_m": 50, "radius_m": 6.2, "out_m": -12.4, "paint": "#303234"},
                      *ring("outer", 12, 4.9), *ring("inner", 4, 2.1),
                      {"key": "beacon", "part": "beacon", "on": "tank", "place": "hull", "clock_deg": 0, "along": 0.9}]}


SHIP_DESIGNS = [_sounder(), _diver()]

# Several designs put down together, each some way from the spot chosen (metres east and north of it): the first stands
# on the spot itself, so a landing aimed there comes down on it.
GROUPS = [
    {"id": "landing-base", "name": "Landing base", "about": "A lit landing pad, the base it serves, light towers round them and an air plant beyond",
     "things": [{"design": "landing-pad", "name": "pad", "east_m": 0, "north_m": 0},
                {"design": "modular-base", "name": "base", "east_m": 95, "north_m": 150},
                {"design": "air-plant", "name": "air plant", "east_m": -60, "north_m": 190},
                {"design": "light-tower", "name": "north light", "east_m": 6, "north_m": 17},
                {"design": "light-tower", "name": "track light", "east_m": 52.6, "north_m": 62.2},
                {"design": "light-tower", "name": "door light", "east_m": 109, "north_m": 124},
                {"design": "light-tower", "name": "garage light", "east_m": 65, "north_m": 152}]},
]


def ground_designs():
    return [{"format": "sse.design/1", "id": d["id"], "name": d["name"], "class": "site", "about": d["about"],
             "made": {"build": {"format": "sse.build/1", "name": d["name"], **({"crew": d["crew"]} if "crew" in d else {}), "parts": d["parts"]}}}
            for d in GROUND_DESIGNS + json.loads((ROOT / "scripts/launch-pads.json").read_text())]


def lander_designs():
    return [{"format": "sse.design/1", "id": d["id"], "name": d["name"], "class": "ship", "about": d["about"], **({"lander": d["lander"]} if "lander" in d else {}),
             "made": {"build": {"format": "sse.build/1", "name": d["name"], "crew": d["crew"], **({"fuels": d["fuels"]} if "fuels" in d else {}), "parts": d["parts"]}},
             **({"look": d["look"]} if "look" in d else {}), **({"states": d["states"]} if "states" in d else {})}
            for d in LANDER_DESIGNS + SHIP_DESIGNS]


# Doors craft go through (packages/renderer/src/doors.ts): a ship's hangar, a cargo bay and a garage, each with its two states.
# The doors' sizes are the hangar's own; how long they take is authored (fudge register, DK1-door-time).
def door_states(*keys):
    return [{"id": "doors-open", "name": "Doors open", "poses": {k: "open" for k in keys}, "to": [{"state": "doors-shut", "s": 60}]},
            {"id": "doors-shut", "name": "Doors shut", "poses": {k: "shut" for k in keys}, "to": [{"state": "doors-open", "s": 60}]}]


SKIFF = [{"key": "cab", "part": "crew-capsule", "length_m": 2.6, "radius_m": 1.4, "paint": "#D9D4C6"},
         {"key": "tank", "part": "tank-2m", "on": "cab", "place": "behind", "length_m": 3.2, "radius_m": 1.3, "paint": "#B98A2E"},
         {"key": "engine", "part": "engine-rl10a-3", "on": "tank", "place": "behind"}]


def aboard(parts, by, **root):
    """A whole craft's parts carried by another build: its own keys behind its name, and its first part held where told."""
    return [{**q, "key": f"{by}-{q['key']}", **({"on": f"{by}-{q['on']}"} if "on" in q else root), **({"sym": f"{by}-{q['sym']}"} if "sym" in q else {})} for q in parts]


def door_examples(vehicle_designs):
    buggy = next(d for d in vehicle_designs if d["id"] == "hare")["made"]["build"]["parts"]
    of = lambda i, name, about, keys, crew, parts, year=None, fuels=None: {
        "id": i, "name": name, **({"year": year} if year else {}), "about": about,
        "build": {"format": "sse.build/1", "name": name, **({"fuels": fuels} if fuels else {}), "crew": crew, "parts": parts}, "states": door_states(*keys)}
    stern = lambda on: [
        {"key": "spine", "part": "truss", "on": on, "place": "behind", "length_m": 12},
        *_sym(2, "rad", "radiator-panel", "spine", 90, along=0.45, length_m=9),
        {"key": "shield", "part": "shadow-shield", "on": "spine", "place": "behind", "radius_m": 3.9},
        {"key": "tank1", "part": "tank-10m", "on": "shield", "place": "behind", "length_m": 18, "radius_m": 4.4, "paint": "#C9CBC8"},
        {"key": "engine", "part": "tech-nuclear-thermal", "on": "tank1", "place": "behind"}]
    out = [
        of("gannet", "Gannet hangar ship", "A long hangar under two doors that open to the sky, with a small skiff inside. Other craft can dock there too, if they fit", ["hangar"], 8, [
            {"key": "hab", "part": "habitat-4m", "length_m": 9, "radius_m": 3.4, "paint": "#C9CBC8"},
            {"key": "port", "part": "docking-port", "on": "hab", "place": "front"},
            {"key": "hangar", "part": "bay", "on": "hab", "place": "behind", "length_m": 26, "radius_m": 5.4, "paint": "#8E979B", "door": {"side": "top", "long_m": 22, "across_m": 8, "opens": "leaves"}},
            *aboard(SKIFF, "skiff", on="hangar", place="bay"), *stern("hangar")], 2080, ["hydrogen"]),
        of("eider", "Eider freighter", "A cargo bay with doors that slide apart along the hull, and three pods in a row inside", ["hold"], 4, [
            {"key": "hab", "part": "habitat-4m", "length_m": 7, "radius_m": 2.8, "paint": "#D8D2C0"},
            {"key": "port", "part": "docking-port", "on": "hab", "place": "front"},
            {"key": "hold", "part": "hull-section-flat", "on": "hab", "place": "behind", "length_m": 32, "radius_m": 4.2, "paint": "#5F7A6B", "door": {"side": "top", "long_m": 15, "across_m": 5.4, "opens": "slide"}},
            {"key": "pod2", "part": "pod-4m", "on": "hold", "place": "bay", "paint": "#C8402A"},
            {"key": "pod1", "part": "pod-4m", "on": "pod2", "place": "front", "paint": "#2B5FA8"},
            {"key": "pod3", "part": "pod-4m", "on": "pod2", "place": "behind", "paint": "#ECEFF4"}, *stern("hold")], 2080, ["hydrogen"]),
        of("garage", "Rover garage", "A garage on a slab, with a ramp for a door and a buggy half inside", ["garage"], 0, [
            {"key": "slab", "part": "slab", "radius_m": 9, "length_m": 0.3},
            {"key": "garage", "part": "bay-square", "on": "slab", "place": "front", "length_m": 4, "radius_m": 3.4, "paint": "#B9B4A6", "door": {"side": "port-side", "long_m": 3.2, "across_m": 4.6, "opens": "ramp", "floor": "stern"}},
            *aboard(buggy, "buggy", on="garage", place="port", point="sill", across=True, sink_m=0.85, flip=True)])]
    # A door cannot shut on what stands in it, so the garage is shut with the buggy out.
    out[2]["states"][1].update(name="Buggy out, doors shut", mounts={"buggy-chassis": "released"})
    return out


def door_designs(vehicle_designs):
    """The same to put on a world or round one, and the skiff by itself to dock."""
    own = [{"format": "sse.design/1", "id": e["id"], "name": e["name"], "class": "site" if e["id"] == "garage" else "ship", "about": e["about"], "made": {"build": e["build"]}, "states": e["states"]} for e in door_examples(vehicle_designs)]
    return own + [{"format": "sse.design/1", "id": "dunnock", "name": "Dunnock skiff", "class": "ship", "about": "A cabin for two on a tank and one engine: small enough to dock inside a Gannet",
                   "made": {"build": {"format": "sse.build/1", "name": "Dunnock skiff", "fuels": ["hydrogen-oxygen"], "crew": 2, "parts": SKIFF}}}]


EXAMPLES = [
    {"id": "kestrel", "name": "Kestrel", "year": 1975, "about": "A 1970s tin can: capsule, service tank, two solar wings",
     "build": {"format": "sse.build/1", "name": "Kestrel", "fuels": ["hydrogen-oxygen"], "crew": 3, "parts": [
         {"key": "capsule", "part": "crew-capsule"},
         {"key": "port", "part": "docking-port", "on": "capsule", "place": "front"},
         {"key": "shield", "part": "heat-shield", "on": "capsule", "place": "behind"},
         {"key": "tank", "part": "tank-4m", "on": "shield", "place": "behind", "length_m": 4.2, "radius_m": 1.9},
         {"key": "engine", "part": "engine-rl10a-3", "on": "tank", "place": "behind"},
         *_sym(2, "wing", "solar-panel", "tank", 90, along=0.55, length_m=2.5),
         {"key": "dish", "part": "dish", "on": "tank", "place": "hull", "clock_deg": 0, "along": 0.3}]}},
    {"id": "harbour", "name": "Harbour station", "year": 2026, "about": "Modules on a node, never released. It cannot move itself",
     "build": {"format": "sse.build/1", "name": "Harbour", "crew": 6, "parts": [
         {"key": "node", "part": "node-4"},
         {"key": "hab1", "part": "habitat-4m", "on": "node", "place": "front", "length_m": 10},
         {"key": "port1", "part": "docking-port", "on": "hab1", "place": "front"},
         {"key": "hab2", "part": "habitat-4m", "on": "node", "place": "behind", "length_m": 9, "paint": "#E0A030"},
         {"key": "truss", "part": "truss", "on": "hab2", "place": "behind", "length_m": 18},
         *_sym(2, "wa", "solar-panel", "truss", 90, along=0.3),
         *_sym(2, "wb", "solar-panel", "truss", 90, along=0.75),
         *_sym(2, "rad", "radiator-panel", "hab1", 0, along=0.5, length_m=6),
         {"key": "port2", "part": "docking-port", "on": "truss", "place": "behind"}]}},
    {"id": "lander", "name": "Highland lander", "year": 2030, "about": "Crew capsule over a squat tank, strap-on tanks, four legs",
     "build": {"format": "sse.build/1", "name": "Highland", "fuels": ["hydrogen-oxygen"], "crew": 2, "parts": [
         {"key": "capsule", "part": "crew-capsule", "length_m": 3.0, "radius_m": 1.8},
         {"key": "tank", "part": "tank-4m", "on": "capsule", "place": "behind", "length_m": 6, "radius_m": 2.9},
         {"key": "engine", "part": "engine-rl10a-3", "on": "tank", "place": "behind"},
         *_sym(2, "strap", "tank-2m", "tank", 90, along=0.55, length_m=6.5, radius_m=1.3),
         *_sym(4, "leg", "landing-leg", "tank", 45, along=0.2, length_m=6.5),
         *_sym(2, "wing", "solar-panel", "capsule", 0, along=0.3, length_m=1.2)]}},
    {"id": "long-hauler", "name": "Long-hauler", "year": 2055, "about": "Predicted 2050s: crew forward, long spine, shadow shield, nuclear rocket",
     "build": {"format": "sse.build/1", "name": "Long-hauler", "fuels": ["hydrogen"], "crew": 4, "parts": [
         {"key": "hab", "part": "habitat-4m", "length_m": 11, "radius_m": 2.6},
         {"key": "port", "part": "docking-port", "on": "hab", "place": "front"},
         *_sym(2, "wing", "solar-panel", "hab", 90, along=0.5),
         {"key": "spine", "part": "truss", "on": "hab", "place": "behind", "length_m": 26},
         *_sym(2, "rad", "radiator-panel", "spine", 0, along=0.4, length_m=12),
         *_sym(2, "pod", "pod-4m", "spine", 90, along=0.62),
         {"key": "shield", "part": "shadow-shield", "on": "spine", "place": "behind"},
         {"key": "tank1", "part": "tank-10m", "on": "shield", "place": "behind", "length_m": 15, "radius_m": 3.6},
         {"key": "tank2", "part": "tank-10m", "on": "tank1", "place": "behind", "length_m": 15, "radius_m": 3.6},
         {"key": "engine", "part": "tech-nuclear-thermal", "on": "tank2", "place": "behind"}]}},
    {"id": "frame", "name": "Bulk frame", "year": 2070, "about": "Predicted 2070s frame freighter: a long spine with sixteen cargo pods",
     "build": {"format": "sse.build/1", "name": "Bulk frame", "fuels": ["hydrogen"], "crew": 3, "parts": [
         {"key": "hab", "part": "habitat-4m", "length_m": 7, "radius_m": 2.4},
         {"key": "node", "part": "node-4", "on": "hab", "place": "front"},
         {"key": "dish", "part": "dish", "on": "hab", "place": "hull", "clock_deg": 180, "along": 0.5, "radius_m": 1.4},
         *_sym(4, "wing", "solar-panel", "hab", 45, along=0.5),
         {"key": "spine", "part": "truss", "on": "hab", "place": "behind", "length_m": 44, "radius_m": 1.6},
         *[q for i, (a, c) in enumerate(((0.14, "#ECEFF4"), (0.38, "#2E7D5B"), (0.62, "#C8402A"), (0.86, "#2B5FA8"))) for q in _sym(4, f"pod{i}", "pod-4m", "spine", 45, along=a, paint=c)],
         *_sym(2, "rad", "radiator-panel", "spine", 0, along=0.85, length_m=10),
         {"key": "shield", "part": "shadow-shield", "on": "spine", "place": "behind"},
         {"key": "tank1", "part": "tank-10m", "on": "shield", "place": "behind", "length_m": 22, "radius_m": 4.4},
         {"key": "tank2", "part": "tank-10m", "on": "tank1", "place": "behind", "length_m": 22, "radius_m": 4.4},
         {"key": "engine", "part": "tech-nuclear-thermal", "on": "tank2", "place": "behind"}]}},
    {"id": "wayfarer", "name": "Wayfarer", "year": 2080, "about": "Predicted 2080s survey carrier with its own lander inside a bay",
     "build": {"format": "sse.build/1", "name": "Wayfarer", "fuels": ["hydrogen"], "crew": 6, "parts": [
         {"key": "hab", "part": "habitat-4m", "length_m": 13, "radius_m": 3.2},
         {"key": "node", "part": "node-4", "on": "hab", "place": "front"},
         {"key": "dish", "part": "dish", "on": "node", "place": "hull", "clock_deg": 0, "along": 0.5},
         {"key": "port", "part": "docking-port", "on": "node", "place": "front"},
         {"key": "bay", "part": "bay", "on": "hab", "place": "behind", "length_m": 15, "radius_m": 3.6},
         {"key": "lander", "part": "crew-capsule", "on": "bay", "place": "bay", "length_m": 2.6, "radius_m": 1.5, "paint": "#E0A030"},
         {"key": "spine", "part": "truss", "on": "bay", "place": "behind", "length_m": 14},
         *_sym(2, "rad", "radiator-panel", "spine", 0, along=0.5, length_m=12),
         {"key": "shield", "part": "shadow-shield", "on": "spine", "place": "behind", "radius_m": 3.9},
         {"key": "tank1", "part": "tank-10m", "on": "shield", "place": "behind", "length_m": 18, "radius_m": 4.4},
         {"key": "tank2", "part": "tank-10m", "on": "tank1", "place": "behind", "length_m": 18, "radius_m": 4.4},
         {"key": "engine", "part": "tech-nuclear-thermal", "on": "tank2", "place": "behind"}]}},
]


def check_examples(parts, examples=None):
    ids = {p["id"] for p in parts}
    for e in examples or EXAMPLES:
        keys = set()
        for b in e["build"]["parts"]:
            if b["part"] not in ids:
                raise SystemExit(f"build-base-parts: example {e['id']} uses {b['part']}, which the palette does not have")
            if "on" in b and b["on"] not in keys:
                raise SystemExit(f"build-base-parts: example {e['id']}: {b['key']} is clipped to {b['on']} before it is built")
            keys.add(b["key"])


# Eras of spaceflight (Alex, 27 Nov 2026 11:52: "lets not do them by age but by eras... it means we can have a few
# 'future eras'", and "they can vary in length"). Named by what changed, of any length; a flown part falls in the era
# its first-flight year does, the picker still reads the exact year. Future eras are where the tech drives that have
# not flown sit; `level` is the base-tech ladder level an era reaches. Pack data: a setting or store pack renames,
# moves or adds eras. Boundaries authored (the events named are well known; the years are from memory, unverified).
ERAS = [
    {"id": "pioneers", "name": "Rocket pioneers", "to": 1956, "level": 2, "about": "the V-2 and the first sounding rockets"},
    {"id": "space-race", "name": "Space race", "from": 1957, "to": 1972, "level": 3, "about": "Sputnik to the last Moon landing"},
    {"id": "stations", "name": "Stations and shuttles", "from": 1973, "to": 1999, "level": 3, "about": "Skylab, Mir, the Shuttle and Voyager"},
    {"id": "reusable", "name": "Reusable and commercial", "from": 2000, "to": 2029, "level": 4, "about": "the ISS, landing boosters and ion-driven probes"},
    {"id": "inner-system", "name": "Inner system", "from": 2030, "to": 2079, "level": 4, "future": True, "about": "nuclear-thermal ships, space reactors, big electric drives and depots"},
    {"id": "fusion", "name": "Fusion", "from": 2080, "to": 2199, "level": 5, "future": True, "about": "fusion torches and large sails"},
    {"id": "interstellar", "name": "Interstellar", "from": 2200, "level": 6, "future": True, "about": "relativistic drives"},
]
ERA_SRC = "authored: the era a tech drive first flew in, from memory and unverified; a drive that has not flown sits in the first future era its ladder level reaches"
# Tech drives that have flown, by the era they first flew in; the rest go to the first future era at their level.
TECH_FLOWN = {"chemical-rocket": "pioneers", "fission-reactor": "space-race", "rtg": "space-race", "hall-thruster": "space-race", "arcjet": "stations", "ion-thruster": "stations", "light-sail": "reusable"}


def tech_era(a):
    if a["id"] in TECH_FLOWN:
        return TECH_FLOWN[a["id"]]
    return next(e["id"] for e in ERAS if e.get("future") and e["level"] >= a["level"])


def tech_parts():
    """Drives and power plants from the future tech pack's advances (ruling 14A.5: each era ships its own drives).
    The figures are not copied: a part names its advance, and the kernel reads that advance's figures at the
    setting's level, so a drive improves along the ladder (CM15 fits the trends between)."""
    tech = json.loads((ROOT / "packs/base-tech/pack.json").read_text())["provides"]["other"]["tech"]
    out = []
    for a in tech["advances"]:
        part = a.get("part", "")
        if part not in ("drive", "electric drive", "reactor", "power plant"):
            continue
        drive = "drive" in part
        out.append({"id": f"tech-{a['id']}", "name": a["name"].lower() if drive else a["name"], "kind": "engine" if drive else "power", "alone": False, "figures": {},
                    "advance": a["id"], "level": a["level"], "era": tech_era(a), "era_src": ERA_SRC,
                    "points": [{"id": "mount", "place": "front" if drive else "hull", "size_m": 2.0, "lines": ["propellant", "power"] if drive else ["power"], "at": [2.0, 0, 0] if drive else [1.0, 0, -1.0], "facing": [1, 0, 0] if drive else [0, 0, -1]}],
                    "shape": {"hint": "lathe", "length_m": 2.0, "radius_m": 1.0, "shape_src": "estimated: a stand-in size until its sizing block draws it from its output"},
                    "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "its size follows its output through the advance's figures, worked out by the kernel"},
                    "to_read": [f"figures from the base-tech advance {a['id']} at the setting's level"]})
    return out


def sensor_kinds():
    """Sensor kinds (SN1; Alex 7 Dec 2026: sensors are the same concept as the views' lenses). Each is one sse-sense
    instrument; what lenses it gives is worked out by the kernel from its wavelength span or method (base-light
    sensing.view_bands), never typed here. The four flown today are base-light's own default-fit instruments, read
    from that pack so the figures live once; the rest are cited here."""
    light = json.loads((ROOT / "packs/base-light/pack.json").read_text())["provides"]["other"]["sensing"]
    today = next(f for f in light["default_fits"] if f["tech"] == "today")
    ids = {"visible camera": "camera", "infrared telescope": "infrared-telescope", "X-ray monitor": "xray-monitor", "radio receiver": "radio-receiver"}
    out = [{"id": ids[i["sensor"]["name"]], "label": i["sensor"]["name"], "instrument": i["sensor"], "source": "base-light"} for i in today["instruments"]]
    out.append({"id": "uv-telescope", "label": "ultraviolet telescope", "source": "galex",
                "instrument": {"name": "ultraviolet telescope", "kind": "photon", "from_m": 1.35e-7, "to_m": 2.8e-7, "aperture_m": 0.5, "efficiency": 0.3, "dark_photons_s": 0.1, "threshold_snr": 5.0, "stare_s": 60.0, "method": "image"}})
    out.append({"id": "imaging-spectrometer", "label": "imaging spectrometer", "source": "ralph",
                "instrument": {"name": "imaging spectrometer", "kind": "photon", "from_m": 1.25e-6, "to_m": 2.5e-6, "aperture_m": 0.075, "efficiency": 0.3, "dark_photons_s": 10.0, "threshold_snr": 5.0, "stare_s": 60.0, "method": "spectrum", "resolving_power": 240.0}})
    out.append({"id": "magnetometer", "label": "fluxgate magnetometer", "source": "cassini-mag",
                "instrument": {"name": "fluxgate magnetometer", "kind": "photon", "from_m": 1.0, "to_m": 1.0, "aperture_m": 0.01, "method": "magnetometer", "noise_density": 5e-12, "threshold_snr": 5.0, "stare_s": 60.0}})
    return out


def sensor_parts(kinds):
    """A sensor part for each kind: geometry only (no mass is cited), the kind named for the kernel to read."""
    out = []
    for k in kinds:
        ap = k["instrument"].get("aperture_m", 0.1)
        out.append({"id": f"sensor-{k['id']}", "name": k["label"], "kind": "sensor", "alone": False, "does": {"sense": k["id"]},
                    "figures": {"aperture_m": fig(ap, "m", k["source"], "cited" if k["source"] != "cassini-mag" else "authored", why="the instrument's aperture")},
                    "points": [{"id": "mount", "place": "hull", "size_m": 0.8, "lines": ["power"], "at": [0, 0, 0], "facing": [0, 0, -1]}],
                    "shape": {"hint": "lathe", "length_m": round(max(0.3, 3 * ap), 6), "radius_m": round(max(0.05, ap / 2), 6)},
                    "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "authored"},
                    "to_read": ["its mass, from its optics and electronics", "what it sees (its lenses) and how far, worked out by the kernel"]})
    return out


# Ready-made crew wheels (CW1): the parts one is made of and what it starts as. The app lays it out
# (packages/renderer/src/crew-wheel.ts) and the kernel works out its rate and mass; every figure here is a starting
# value the person changes.
WHEELS = [{"id": "crew-wheel", "name": "spinning crew wheel", "about": "a hub, spokes and crew rooms, turning for weight",
           "hub": "wheel-hub", "spoke": "wheel-spoke", "pod": "habitat-4m", "link": "docking-port",
           "pods": 4, "floor_m": 25.0, "pod_m": 8.0, "felt_g": 0.379,
           "why": "Mars's weight 25 m out takes 3.7 turns a minute, inside the four that base-tech says people get used to"}]

# Legs for a ship that stands on its tail (OS1; renderer landing-legs.ts): the lunar module's own proportions and load,
# so a ship of any size gets the number, spread and length its weight and height ask for (fudge F-OS1-leg-rule).
LEGS = {"part": "splayed-leg", "counts": [4, 6, 8], "clear_m": 0.5,
        "spread": round(167.57 * 0.0254 * math.cos(math.pi / 4) / 7.04, 4),
        "each_n": round(7327 * 1.625 / 4),
        "why": "spread: the lunar module's footpads 167.57 in from its axis (NASA TN D-6850), so its edge between two pads is 0.43 of its 7.04 m height out; each_n: a quarter of Apollo 11's 7,327 kg at touchdown in the Moon's gravity (both from memory, unverified); clear_m: ours, the room under the engine"}


VEHICLES = ["badger", "marmot", "walrus", "tortoise", *styled_vehicles.BASE, *flying_vehicles.BASE]


def vehicles():
    """Working vehicles for any world, and a base's everyday ones in a few styles (scripts/spaceflight/working_vehicles.py, styled_vehicles.py)."""
    return working_vehicles.of(VEHICLES, lambda v, unit, why: fig(v, unit, "authored", "authored", why=why))


def build():
    kinds = sensor_kinds()
    vehicle_parts, vehicle_designs = vehicles()
    boat_parts, boat_designs = boats.of(lambda v, unit, why: fig(v, unit, "authored", "authored", why=why))
    vehicle_parts, vehicle_designs = vehicle_parts + boat_parts, vehicle_designs + boat_designs
    parts = real_parts() + generic_parts() + armour_parts() + open_lander_parts() + vehicle_parts + tech_parts() + sensor_parts(kinds)
    for p in parts:
        if (fold := fold_of(p)) is not None:
            p["motion"] = fold
    refuse_names(parts)
    doors = door_examples(vehicle_designs)
    check_examples(parts)
    check_examples(parts, doors)
    check_examples(parts, [{"id": d["id"], "build": d["made"]["build"]} for d in ground_designs() + lander_designs() + vehicle_designs])
    known = {d["id"] for d in ground_designs() + lander_designs()}
    for g in GROUPS:
        lost = [t["design"] for t in g["things"] if t["design"] not in known]
        if lost:
            raise SystemExit(f"build-base-parts: the group {g['id']} names designs that are not there: {lost}")
    ids = [p["id"] for p in parts]
    dup = sorted({i for i in ids if ids.count(i) > 1})
    if dup:
        raise SystemExit(f"build-base-parts: duplicate part ids {dup}")
    for p in parts:
        for f in p["figures"].values():
            if f["src"] not in SOURCES:
                raise SystemExit(f"build-base-parts: {p['id']} cites {f['src']}, which the pack does not list")
    return {
        "format": "sse.pack/2",
        "id": "sse.base-parts",
        "version": "0.1.0",
        "kind": ["base-physics"],
        "kernel_range": "^0.1",
        "licence": "Apache-2.0; stage, engine and launch figures from GCAT are CC BY 4.0 (credited)",
        "provides": {
            "other": {
                "about": "The parts palette (compound ships, CM13): every part in the one part format (packages/ui-contract/src/parts.ts). Real stages, engines, power sources, arrays, dishes and a bay with the figures they flew with and the year they first flew; generic primitives with geometry only. Physics names only (ruling 14A.5). Built by scripts/build-base-parts.py; do not edit by hand.",
                "palette": {"eras": ERAS, "port_sizes": PORTS, "parts": parts, "mass_by_kind": MASS_BY_KIND, "structure": STRUCTURE, "broker": BROKER, "fittings": FITTINGS, "room_styles": ROOM_STYLES, "weapon_target": WEAPON_TARGET, "wheels": WHEELS, "legs": LEGS, "jets": JETS, "credits": [SOURCES[GCAT], SOURCES[NSSDCA]]},
                "sensors": {"about": "Sensor kinds (SN1): one sse-sense instrument each; a part names its kind. A setting's pack adds its own (suites of several instruments, a range band) to the same list.", "kinds": kinds},
                "sources": SOURCES,
                "examples": EXAMPLES + doors,
                "designs": ground_designs() + lander_designs() + door_designs(vehicle_designs) + vehicle_designs,
                "base_vehicles": working_vehicles.parked(VEHICLES) + boats.moored(),
                "groups": GROUPS,
            }
        },
    }


def main():
    text = json.dumps(build(), indent=1, ensure_ascii=False) + "\n"
    if "--check" in sys.argv:
        # What each design measures is written after, from its picture (scripts/door-sizes.mjs, which checks it).
        now = json.loads(OUT.read_text()) if OUT.exists() else None
        for d in now["provides"]["other"]["designs"] if now else []:
            d.pop("sizes", None)
        if now is None or json.dumps(now, indent=1, ensure_ascii=False) + "\n" != text:
            raise SystemExit("build-base-parts: packs/base-parts/pack.json is out of date; run scripts/build-base-parts.py")
        print("base-parts up to date")
        return
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(text)
    subprocess.run(["node", str(ROOT / "scripts/door-sizes.mjs")], check=True)
    print(f"wrote {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
