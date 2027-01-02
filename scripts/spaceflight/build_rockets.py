#!/usr/bin/env python3
"""HC4: every rocket in Sol today's launch list as a stack of real stages and engines, from GCAT (CC BY 4.0).

Usage: python3 -I scripts/spaceflight/build_rockets.py <dir with GCAT lv.tsv, lvs.tsv, stages.tsv, engines.tsv>

Writes store-packs/spaceflight-parts/builds/rockets.json: a builder part for every stage and engine any launched rocket
used (length, diameter, masses, thrust and burn time as GCAT gives them), and a rocket for every launcher variant
in the pack's launch list: its stages in order, strap-ons by count. The builder lays each rocket out from that
(renderer rockets.ts): stages end to end, strap-ons round the core, each stage's engines in a ring under it.
Exhaust speed is Isp times g0 from the master data sheet. What GCAT does not give is left out, never guessed; the
drawing estimates (bell sizes, nose cones, tapers, fairings) are marked as such. HAND lists the launchers whose
shape was checked by hand against photographs, with what was changed.
"""
import math, json, os, re, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import forms  # noqa: E402  (its folder is not on the path under -I)
from form_kit import ORBITER_WINGS  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SHEET = json.load(open(os.path.join(ROOT, "packs/base-reference/pack.json"), encoding="utf-8"))["provides"]["reference"]
G0 = {c["id"]: c["value"]["v"] for c in SHEET["constants"]}["g0"]
PACK = os.path.join(ROOT, "store-packs/spaceflight-parts")

# Hand-checked shapes (HC4): GCAT gives a stage's length and widest diameter; these say where the real shape differs.
# taper: the stage narrows from its own diameter at the bottom to this one at the top, over its whole length.
NOSED = [[0, 1], [0.7, 1], [0.82, 0.86], [0.93, 0.5], [1, 0.1]]
HAND = {
    "Starship V1.0": {"profile": NOSED, "why": "the ship's nose is part of its one hull, rounding in over its top third"},
    "Starship V2 (R2)": {"profile": NOSED, "why": "the ship's nose is part of its one hull, rounding in over its top third"},
    "N-1 Blok-A": {"taper_to_m": 10.3, "why": "the N1's first stage is a cone from 14 m (some sources 15.8 m at the base skirt) to 10.3 m"},
    "N-1 Blok-B": {"taper_to_m": 6.4, "why": "the second stage carries the cone on up to 6.4 m"},
    "N-1 Blok-V": {"taper_to_m": 4.4, "why": "the third stage narrows towards the Blok G and D"},
    # profile: [share along from the bottom, share of the diameter], as a lathe takes it.
    "ET": {"profile": [[0, 1], [0.78, 1], [0.92, 0.6], [1, 0.08]], "why": "the external tank's ogive nose over its top fifth"},
    "OV": {"profile": [[0, 0.95], [0.08, 1], [0.8, 1], [0.92, 0.78], [1, 0.3]], "why": "the orbiter's fuselage: a blunt tail, a straight body and the nose rounding in over its last fifth"},
}

# Hand-checked stacks (HC4b): where GCAT's stage list cannot say how the stages sit. The Shuttle: GCAT books the three
# main engines on the external tank (they burn its propellant) but they sit on the orbiter, which rides on the tank's
# side, belly to it, with its wings and fin. Keyed by GCAT LV_Name; each entry adds fields to that stage of the stack.
HAND_STACK = {
    "Space Shuttle": {
        "ET": {"engines": []},
        "OV": {"ride": {"clock_deg": 0}, "engines": [{"engine": "lv-engine-ssme", "count": 3}, {"engine": "lv-engine-aj10-190", "count": 2}],
               "extras": [{"key": "wing-r", "part": "lv-orbiter-wing", "along": 0.3, **ORBITER_WINGS[0]},
                          {"key": "wing-l", "part": "lv-orbiter-wing", "along": 0.3, **ORBITER_WINGS[1]},
                          {"key": "fin", "part": "lv-orbiter-fin", "along": 0.12, "clock_deg": 0}]},
    },
}
# GCAT leaves the fairing out of many launchers that flew one, and the picture of one at its pad then gets a fairing worked
# out from its top stage (renderer rockets.ts, withTop). These flew with no fairing, so they get none, by rocket id.
CREWED = "flew with a capsule on top, in the open"
NO_FAIRING = {
    "jupiter-c": "the satellite was the nose of its last stage", "jupiter-c-junoi": "the satellite was the nose of its last stage",
    "titan-ii-glv": CREWED + ": Gemini", "saturn-i-blk2": CREWED + ": Apollo test capsules", "uprated-saturn-i": CREWED + ": Apollo test capsules",
    "saturn-ib": CREWED + ": Apollo", "saturn-v": CREWED + ": Apollo", "falcon-9": CREWED + ": Dragon, on every flight of this version",
    "atlas-v-n22": CREWED + ": Starliner", "energiya-buran": "carried Buran on its side", "starship-v3": "the ship's own nose is its top",
}
# The same rocket already built whole, with what it carried: where that is at hand it stands in for the bare stages.
WHOLE = {"saturn-v": "saturn-v-apollo"}

def hand_tops(rockets):
    ids = {r["id"] for r in rockets}
    assert set(NO_FAIRING) | set(WHOLE) <= ids, (set(NO_FAIRING) | set(WHOLE)) - ids
    for r in rockets:
        if r["id"] in NO_FAIRING:
            r["no_fairing"] = NO_FAIRING[r["id"]]
        if r["id"] in WHOLE:
            r["whole"] = WHOLE[r["id"]]

# The orbiter's wings and fin: shapes only, their mass inside the orbiter's dry mass. Sizes are estimates read from the
# orbiter's published span (23.79 m tip to tip), length and tail height; unverified until the paper search.
ORBITER_PARTS = [
    {"id": "lv-orbiter-wing", "name": "orbiter wing", "kind": "wing", "alone": False,
     "figures": {"lift_area_m2": {"v": 125.0, "unit": "m2", "src": "https://buran.su.buran.fr/characteristics.php", "mark": "cited", "why": "half of Buran's 250 m2 of wing, the body between them counted; the Shuttle's is the same within a square metre (from memory, unverified)"}}, "points": [],
     "shape": {"hint": "panel", "length_m": 18.0, "radius_m": 0.6, "span_m": 9.2, "taper": 0.2, "sweep_m": 9.0,
               "shape_src": "estimated: about 18 m root chord, 9.2 m out from the fuselage side (23.79 m span), 45 degree sweep, tip about a fifth of the root"},
     "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "real hardware comes in the size it flew"}, "credit": "authored", "check": "unverified"},
    {"id": "lv-orbiter-fin", "name": "orbiter fin", "kind": "wing", "alone": False, "figures": {}, "points": [],
     "shape": {"hint": "panel", "length_m": 9.0, "radius_m": 0.4, "span_m": 8.0, "taper": 0.4, "sweep_m": 6.0,
               "shape_src": "estimated: the vertical tail, about 8 m tall on a 9 m root, swept back"},
     "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "real hardware comes in the size it flew"}, "credit": "authored", "check": "unverified"},
]

def rd(path):
    rows, head = [], None
    for line in open(path, encoding="utf-8", errors="replace"):
        if not line.strip():
            continue
        if head is None:
            head = line.lstrip("#").rstrip("\n").split("\t")
            continue
        if line.startswith("#"):
            continue
        rows.append(dict(zip(head, [x.strip() for x in line.rstrip("\n").split("\t")])))
    return rows

def num(s):
    s = (s or "").strip()
    if s in ("", "-", "?"):
        return None
    try:
        v = float(s)
    except ValueError:
        return None
    return int(v) if v == int(v) else v

def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")

def fig(v, unit, mark="cited", why=None):
    f = {"v": v, "unit": unit, "src": "gcat", "mark": mark}
    if why:
        f["why"] = why
    return f

# YD17a: GCAT's propellant labels (oxidiser, fuel) to the data sheet's reactant mixes. A "?" in GCAT is a guess
# there and is read as the label without it. A label with no mix yet goes in to_read with GCAT's words.
SOLID_MIX = {"PBAN": "solid-pban"}
SOLID_HTPB = ("HTPB", "CTPB", "PBAA", "PB", "PBHL", "NEPE", "Polyurethane", "Solid", "Isolane", "JPL 136")
NITRIC = ("NA", "IRFNA", "RFNA", "WFNA", "WIFNA", "NA AK-27", "NA27S")


def mix_of_gcat(ox, fuel):
    """The mix an engine burning GCAT's (oxidiser, fuel) runs on, or None."""
    ox, fuel = ox.rstrip("?").strip(), fuel.rstrip("?").strip()
    if not ox:
        if fuel in SOLID_MIX:
            return SOLID_MIX[fuel]
        if fuel.startswith(SOLID_HTPB):
            return "solid-htpb"
        return {"Hydrazine": "hydrazine", "N2": "nitrogen"}.get(fuel)
    if ox == "LOX":
        if fuel == "LH2":
            return "hydrogen-oxygen"
        if fuel.startswith("Kero"):
            return "kerosene-oxygen"
        if fuel.startswith("Methane"):
            return "methane-oxygen"
        return {"Propane": "propane-oxygen", "UDMH": "udmh-oxygen", "Hydyne": "udmh-oxygen"}.get(fuel)
    if ox in ("N2O4", "MON-3"):
        if fuel.startswith("UDMH"):
            return "udmh-nto"
        return {"AZ-50": "aerozine-nto", "MMH": "mmh-nto", "Hydrazine": "hydrazine-nto"}.get(fuel)
    if ox in NITRIC:
        if fuel == "UDMH":
            return "nitric-udmh"
        if fuel in ("Kerosene", "Turpentine"):
            return "nitric-kerosene"
    if ox == "H2O2" and fuel in ("Kerosene", "Polyethylene"):
        return "peroxide-kerosene"
    return None


def propellant_of(e):
    """An engine part's mix (or what is still to be read about it), from GCAT's columns."""
    ox, fuel = [x for x in (e["Oxidizer"], e["Fuel"])]
    ox = "" if ox in ("", "-") else ox
    fuel = "" if fuel in ("", "-") else fuel
    if not ox and not fuel:
        return {}
    m = mix_of_gcat(ox, fuel) if fuel else None
    if m:
        return {"mix": m}
    return {"to_read": [f"mix (GCAT: {' and '.join(x for x in (ox, fuel) if x)})"]}


src = sys.argv[1]
lv = rd(os.path.join(src, "lv.tsv"))
lvs = rd(os.path.join(src, "lvs.tsv"))
stages = {r["Stage_Name"]: r for r in rd(os.path.join(src, "stages.tsv"))}
engines = {r["Name"]: r for r in rd(os.path.join(src, "engines.tsv"))}
cat = json.load(open(os.path.join(ROOT, "store-packs/sol-today/catalogue.json"), encoding="utf-8"))
first = {}
count = {}
# GCAT's own launch list, when it is beside the tables, counts every orbital and deep-space launch (the pack's
# catalogue leaves deep-space launches out, so SLS and most Saturn V flights were missing). Else the catalogue.
if os.path.exists(os.path.join(src, "launch.tsv")):
    for l in rd(os.path.join(src, "launch.tsv")):
        code = l.get("Launch_Code", "")
        if not code or code[0] not in "OD":
            continue
        y = l.get("Launch_Date", "")[:4]
        if not y.isdigit():
            continue
        lvn = l["LV_Type"]
        first[lvn] = min(first.get(lvn, y), y)
        count[lvn] = count.get(lvn, 0) + 1
else:
    for l in cat["launches"]:
        first.setdefault(l[2], l[1][:4])
        count[l[2]] = count.get(l[2], 0) + 1

parts, rockets, used_stages, used_engines, seen = [], [], {}, {}, set()
for r in lv:
    name, variant = r["LV_Name"], r["LV_Variant"]
    if name not in first:
        continue
    rows = [s for s in lvs if s["LV_Name"] == name and s["LV_Variant"] == variant]
    stack = []
    for s in rows:
        no = s["Stage_No"]
        st = stages.get(s["Stage_Name"])
        if no == "F":
            stack.append({"fairing": True})
            continue
        if not st or num(st["Length"]) is None or num(st["Diameter"]) is None:
            continue
        used_stages[st["Stage_Name"]] = st
        if st["Engine"] not in ("", "-") and st["Engine"] in engines:
            used_engines[st["Engine"]] = engines[st["Engine"]]
        n_ = int(no) if no.isdigit() else no
        entry = {"no": n_, "stage": "lv-stage-" + slug(st["Stage_Name"]) + ("-strap-on" if n_ == 0 else ""), "count": int(num(s["Multiplicity"]) or 1)}
        hand = HAND_STACK.get(name, {}).get(st["Stage_Name"])
        if hand:
            entry.update(hand)
            for e in hand.get("engines", []):
                ename = next((k for k in engines if "lv-engine-" + slug(k) == e["engine"]), None)
                if ename:
                    used_engines[ename] = engines[ename]
        stack.append(entry)
    if not any("stage" in x for x in stack):
        continue
    rid = slug(name + ("" if variant in ("-", "") else " " + variant))
    while rid in seen:
        rid += "-x"
    seen.add(rid)
    rockets.append({"id": rid, "name": name + ("" if variant in ("-", "") else f" ({variant})"),
                    "family": r["LV_Family"], "year": int(first[name]), "launches": count[name], "stack": stack})

for e in used_engines.values():
    f = {}
    if num(e["Thrust"]) is not None:
        f["thrust_n"] = fig(num(e["Thrust"]) * 1000, "N")
    if num(e["Isp"]) is not None:
        f["isp_s"] = fig(num(e["Isp"]), "s")
        f["exhaust_km_s"] = fig(round(num(e["Isp"]) * G0 / 1000, 4), "km s-1", "derived", "GCAT's specific impulse times the master data sheet's standard gravity")
    if num(e["Mass"]) is not None:
        f["dry_t"] = fig(num(e["Mass"]) / 1000, "t")
    if num(e["Duration"]) is not None:
        f["burn_s"] = fig(num(e["Duration"]), "s")
    parts.append({"id": "lv-engine-" + slug(e["Name"]), "name": f"{e['Name']} engine", "kind": "engine", "alone": False, "figures": f,
                  "points": [{"id": "mount", "place": "front", "size_m": 1.0, "lines": ["propellant", "power"], "at": [2.0, 0, 0], "facing": [1, 0, 0]}],
                  "shape": {"hint": "lathe", "length_m": 2.0, "radius_m": 0.8, "profile": [[0, 1], [0.7, 0.45], [1, 0.35]], "shape_src": "estimated: the bell is sized to fit its stage's cluster; GCAT gives no bell size"},
                  "scale": {"law": "volume", "stretch": True, "widen": True, "src": "a drawing size only: no figure follows it"},
                  "maker": e["Manufacturer"], **propellant_of(e), "credit": "gcat",
                  **({"year": int(e["Date"][:4])} if e["Date"][:4].isdigit() else {})})

# What sits on each stage in the first rocket that flies it (for the taper at its top), and whether it is a strap-on.
above, strap = {}, set()
for rk in rockets:
    core = [x for x in rk["stack"] if x.get("stage") and x.get("no") != 0]
    for a, b in zip(core, core[1:]):
        above.setdefault(a["stage"], b["stage"])
    strap |= {x["stage"] for x in rk["stack"] if x.get("no") == 0}
dia = {"lv-stage-" + slug(n): num(s["Diameter"]) for n, s in used_stages.items()}

def stage_parts(s):
    """The stage as a core stage, and again as a strap-on when some rocket straps it on (the nose cone differs)."""
    yield "lv-stage-" + slug(s["Stage_Name"]), False
    if "lv-stage-" + slug(s["Stage_Name"]) + "-strap-on" in strap:
        yield "lv-stage-" + slug(s["Stage_Name"]) + "-strap-on", True

for s, (sid, is_strap) in [(s, x) for s in used_stages.values() for x in stage_parts(s)]:
    L, D = num(s["Length"]), num(s["Diameter"])
    f = {}
    if num(s["Launch_Mass"]) is not None:
        f["wet_t"] = fig(num(s["Launch_Mass"]), "t")
    if num(s["Dry_Mass"]) is not None:
        f["dry_t"] = fig(num(s["Dry_Mass"]) / 1000, "t")
    if "wet_t" in f and "dry_t" in f:
        f["propellant_t"] = fig(round(f["wet_t"]["v"] - f["dry_t"]["v"], 4), "t", "derived", "wet less dry")
    if num(s["Thrust"]) is not None:
        f["thrust_n"] = fig(num(s["Thrust"]) * 1000, "N")
    if num(s["Duration"]) is not None:
        f["burn_s"] = fig(num(s["Duration"]), "s")
    n = int(num(s["NEng"]) or 0)
    if n:
        f["engine_count"] = fig(n, "")
    if not (L and D):
        L, D, unsized = 1, 1.0, True
    else:
        unsized = False
    shape = {"hint": "lathe", "length_m": L, "radius_m": D / 2}
    h = HAND.get(s["Stage_Name"])
    if unsized:
        # sse.part/1 refuses a shape with no size (YD0); GCAT leaves carriers and interstages unsized.
        shape = {"hint": "lathe", "length_m": 1, "radius_m": 0.5, "profile": [[0, 1], [1, 1]],
                 "shape_src": "estimated: GCAT gives no size (a carrier aircraft or an interstage); a 1 m stand-in so the shape reads"}
    elif h:
        shape["profile"] = h["profile"] if "profile" in h else [[0, 1], [1, round(h["taper_to_m"] / D, 4)]]
        shape["shape_src"] = "checked by hand: " + h["why"]
    elif is_strap:
        # A strap-on ends in a nose cone (R-7 boosters taper over most of their length).
        shape["profile"] = [[0, 1], [0.4, 1], [1, 0.28]] if s["Stage_Family"].startswith("R-7") else [[0, 1], [0.9, 1], [1, 0.3]]
        shape["shape_src"] = "estimated: a strap-on's nose cone" + (", the R-7's long taper" if s["Stage_Family"].startswith("R-7") else "")
    elif sid in above and dia.get(above[sid]) and dia[above[sid]] < D * 0.97:
        # Narrowing to the stage above over the top of the stage (an interstage), as long as the step is wide.
        t = min(0.3, max(0.04, (D - dia[above[sid]]) / L))
        shape["profile"] = [[0, 1], [round(1 - t, 4), 1], [1, round(dia[above[sid]] / D, 4)]]
        shape["shape_src"] = "estimated: the step to the stage above as a cone over the top of this one"
    else:
        shape["profile"] = [[0, 1], [1, 1]]
    part = {"id": sid, "name": f"{s['Stage_Name']} {'strap-on' if is_strap else 'stage'}", "kind": "stage", "alone": True, "figures": f,
            "points": [{"id": "front", "place": "front", "size_m": D, "lines": ["propellant", "power"], "at": [L, 0, 0], "facing": [1, 0, 0]},
                       {"id": "behind", "place": "behind", "size_m": D, "lines": ["propellant", "power"], "at": [0, 0, 0], "facing": [-1, 0, 0]}],
            "shape": shape, "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "real hardware comes in the size it flew"},
            "maker": s["Stage_Manufacturer"], "credit": "gcat"}
    if s["Engine"] in used_engines:
        part["engine"] = "lv-engine-" + slug(s["Engine"])
    parts.append(part)

# The fairing's mass follows its outer area (stretched or widened, the figure follows by the area law), from one
# fairing weighed and measured: Falcon 9's, about 1,900 kg, 13.1 m long and 5.2 m across (SpaceX user's guide;
# unverified until the paper search). Per square metre of this profile's area, applied to the 8 m by 2 m drawing.
FAIRING_PROFILE = [[0, 1], [0.45, 1], [0.8, 0.7], [1, 0.12]]
def lathe_area(L, R, prof):
    a = 0.0
    for (x0, r0), (x1, r1) in zip(prof, prof[1:]):
        h, ra, rb = (x1 - x0) * L, r0 * R, r1 * R
        a += math.pi * (ra + rb) * math.hypot(h, rb - ra)
    return a + math.pi * R * R * (prof[0][1] ** 2 + prof[-1][1] ** 2)
kg_m2 = 1900 / lathe_area(13.1, 2.6, FAIRING_PROFILE)
fairing_t = round(kg_m2 * lathe_area(8, 2, FAIRING_PROFILE) / 1000, 4)
parts.append({"id": "lv-fairing", "name": "payload fairing", "kind": "shield", "alone": False,
              "figures": {"dry_t": {"v": fairing_t, "unit": "t", "src": "spacex-f9-users-guide", "mark": "derived", "check": "unverified",
                                    "why": f"Falcon 9's fairing, about 1,900 kg over its outer area: {round(kg_m2, 2)} kg per square metre, on this drawing's area; it follows the area when stretched or widened"}}, "points": [{"id": "behind", "place": "behind", "size_m": 4, "lines": [], "at": [0, 0, 0], "facing": [-1, 0, 0]}],
              "shape": {"hint": "lathe", "length_m": 8, "radius_m": 2, "profile": [[0, 1], [0.45, 1], [0.8, 0.7], [1, 0.12]], "shape_src": "estimated: GCAT names a fairing but gives no size; drawn as wide as the top stage and twice as long"},
              "scale": {"law": "area", "stretch": True, "widen": True, "with_area": ["dry_t"], "src": "the fairing's mass follows its outer area"}, "credit": "authored"})
parts.extend(ORBITER_PARTS)

out = {"about": "Every launcher variant in Sol today's launch list, as stacks of their real stages and engines, from GCAT's launch vehicle, stage and engine tables. Generated by scripts/spaceflight/build_rockets.py; do not edit by hand.",
       "credit": "Launch vehicle, stage and engine data from GCAT, Jonathan C. McDowell, https://planet4589.org/space/gcat/ , CC BY 4.0. Exhaust speed is GCAT's Isp times the master data sheet's g0.",
       "parts": sorted(parts, key=lambda p: p["id"]), "rockets": sorted(rockets, key=lambda r: (r["year"], r["id"]))}
hand_tops(out["rockets"])
forms.saturn(out)
forms.dress(out["parts"])
json.dump(out, open(os.path.join(PACK, "builds/rockets.json"), "w", encoding="utf-8"), separators=(",", ":"), ensure_ascii=False)
print(f"{len(rockets)} rockets, {len(used_stages)} stages, {len(used_engines)} engines")
