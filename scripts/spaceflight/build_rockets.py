#!/usr/bin/env python3
"""HC4: every rocket in Sol today's launch list as a stack of real stages and engines, from GCAT (CC BY 4.0).

Usage: python3 -I scripts/spaceflight/build_rockets.py <dir with GCAT lv.tsv, lvs.tsv, stages.tsv, engines.tsv>

Writes store-packs/sol-today/builds/rockets.json: a builder part for every stage and engine any launched rocket
used (length, diameter, masses, thrust and burn time as GCAT gives them), and a rocket for every launcher variant
in the pack's launch list: its stages in order, strap-ons by count. The builder lays each rocket out from that
(renderer rockets.ts): stages end to end, strap-ons round the core, each stage's engines in a ring under it.
Exhaust speed is Isp times g0 from the master data sheet. What GCAT does not give is left out, never guessed; the
drawing estimates (bell sizes, nose cones, tapers, fairings) are marked as such. HAND lists the launchers whose
shape was checked by hand against photographs, with what was changed.
"""
import json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SHEET = json.load(open(os.path.join(ROOT, "packs/base-reference/pack.json"), encoding="utf-8"))["provides"]["reference"]
G0 = {c["id"]: c["value"]["v"] for c in SHEET["constants"]}["g0"]
PACK = os.path.join(ROOT, "store-packs/sol-today")

# Hand-checked shapes (HC4): GCAT gives a stage's length and widest diameter; these say where the real shape differs.
# taper: the stage narrows from its own diameter at the bottom to this one at the top, over its whole length.
HAND = {
    "N-1 Blok-A": {"taper_to_m": 10.3, "why": "the N1's first stage is a cone from 14 m (some sources 15.8 m at the base skirt) to 10.3 m"},
    "N-1 Blok-B": {"taper_to_m": 6.4, "why": "the second stage carries the cone on up to 6.4 m"},
    "N-1 Blok-V": {"taper_to_m": 4.4, "why": "the third stage narrows towards the Blok G and D"},
}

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

src = sys.argv[1]
lv = rd(os.path.join(src, "lv.tsv"))
lvs = rd(os.path.join(src, "lvs.tsv"))
stages = {r["Stage_Name"]: r for r in rd(os.path.join(src, "stages.tsv"))}
engines = {r["Name"]: r for r in rd(os.path.join(src, "engines.tsv"))}
cat = json.load(open(os.path.join(PACK, "catalogue.json"), encoding="utf-8"))
first = {}
count = {}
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
        stack.append({"no": n_, "stage": "lv-stage-" + slug(st["Stage_Name"]) + ("-strap-on" if n_ == 0 else ""), "count": int(num(s["Multiplicity"]) or 1)})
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
                  "maker": e["Manufacturer"], "fuels": [x for x in (e["Oxidizer"], e["Fuel"]) if x and x != "-"], "credit": "gcat",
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
    shape = {"hint": "lathe", "length_m": L, "radius_m": D / 2}
    h = HAND.get(s["Stage_Name"])
    if h:
        shape["profile"] = [[0, 1], [1, round(h["taper_to_m"] / D, 4)]]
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

parts.append({"id": "lv-fairing", "name": "payload fairing", "kind": "shield", "alone": False, "figures": {}, "points": [{"id": "behind", "place": "behind", "size_m": 4, "lines": [], "at": [0, 0, 0], "facing": [-1, 0, 0]}],
              "shape": {"hint": "lathe", "length_m": 8, "radius_m": 2, "profile": [[0, 1], [0.45, 1], [0.8, 0.7], [1, 0.12]], "shape_src": "estimated: GCAT names a fairing but gives no size; drawn as wide as the top stage and twice as long"},
              "scale": {"law": "volume", "stretch": True, "widen": True, "src": "a drawing size only"}, "credit": "authored"})

out = {"about": "Every launcher variant in Sol today's launch list, as stacks of their real stages and engines (track HC4), from GCAT's launch vehicle, stage and engine tables. Generated by scripts/spaceflight/build_rockets.py; do not edit by hand.",
       "credit": "Launch vehicle, stage and engine data from GCAT, Jonathan C. McDowell, https://planet4589.org/space/gcat/ , CC BY 4.0. Exhaust speed is GCAT's Isp times the master data sheet's g0.",
       "parts": sorted(parts, key=lambda p: p["id"]), "rockets": sorted(rockets, key=lambda r: (r["year"], r["id"]))}
json.dump(out, open(os.path.join(PACK, "builds/rockets.json"), "w", encoding="utf-8"), separators=(",", ":"), ensure_ascii=False)
print(f"{len(rockets)} rockets, {len(used_stages)} stages, {len(used_engines)} engines")
