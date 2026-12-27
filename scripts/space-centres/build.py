#!/usr/bin/env python3
"""The space centres pack (`store-packs/space-centres/`): the real launch sites the packs' rockets fly from, laid out with
the base maker's parts. Every building is one flight log that lands on the day it was finished and stays, so a site stands
as it was on the day in view; its model is an assembly, so it grows as the real one did.

A layout to know the place by, not a survey: a position or a size with a source says so, and the rest is marked our guess.

Usage: python3 -I scripts/space-centres/build.py [--check]
"""
import json
import math
import re
import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
OUT = ROOT / "store-packs" / "space-centres"
VERSION = "0.1.0"
EARTH = "u:sol/sys:sun/body:earth"
RADIUS_M = 6_371_008.8
KNOWN, GUESS = "recorded", "estimated"
WHITE, PALE, GREY, CONCRETE, STEEL = "#DCDDD8", "#C4C7C4", "#9A9E9D", "#9B978C", "#7C8288"

PARTS = {p["id"]: p for p in json.loads((ROOT / "packs/base-parts/pack.json").read_text(encoding="utf-8"))["provides"]["other"]["palette"]["parts"]}
SOURCES = {
    "nasa-vab": "NASA, Vehicle Assembly Building fact sheet: https://www.nasa.gov/wp-content/uploads/2018/06/vabfactsheet_mar2019.pdf",
    "nasa-lcc": "NASA Kennedy, Launch Control Center: https://science.ksc.nasa.gov/facilities/lcc.html",
    "nasa-39a": "NASA Kennedy, Launch Complex 39-A: https://science.ksc.nasa.gov/facilities/lc39a.html",
    "nasa-opf": "NASA Kennedy, Orbiter Processing Facility: https://science.ksc.nasa.gov/facilities/opf.html",
    "haer-opf3": "Historic American Engineering Record FL-8-11-O, Orbiter Processing Facility High Bay 3",
    "moonport": "Benson and Faherty, Moonport (NASA SP-4204, 1978), appendix B",
    "wiki-39": "Wikipedia, Kennedy Space Center Launch Complex 39 and the pages of its pads and buildings (coordinates)",
    "wiki-crawler": "Wikipedia, Crawlerway (lengths and width)",
    "nsf-39b": "NASASpaceFlight, 2017: https://www.nasaspaceflight.com/2017/05/pad-39b-foundations-hosting-big-rockets/ (building of pad 39B)",
    "gcat": "J. McDowell, General Catalog of Artificial Space Objects (GCAT), launch points and launch vehicles, CC-BY 4.0: https://planet4589.org/space/gcat",
    "wiki-baikonur": "Wikipedia, Baikonur Cosmodrome (coordinates of its pads): https://en.wikipedia.org/wiki/Baikonur_Cosmodrome",
    "wiki-plesetsk": "Wikipedia, Plesetsk Cosmodrome (coordinates of its pads): https://en.wikipedia.org/wiki/Plesetsk_Cosmodrome",
    "lh2-sphere": "NASA, World's Largest Liquid Hydrogen Tank Nearing Completion (2022): https://ntrs.nasa.gov/citations/20220004276",
}


def noon(day):
    return round((datetime.strptime(day, "%Y-%m-%d") - datetime(2000, 1, 1)).total_seconds())


def metres(a, b):
    """East and north from one place to another, over the few kilometres of a site."""
    k = math.pi / 180 * RADIUS_M
    return (b[1] - a[1]) * k * math.cos(math.radians(a[0])), (b[0] - a[0]) * k


def beside(a, east, north):
    k = math.pi / 180 * RADIUS_M
    return round(a[0] + north / k, 6), round(a[1] + east / k / math.cos(math.radians(a[0])), 6)


ALL = []
SITE = ""


def site(name):
    """The space centre that what is laid out from here on belongs to: one pin on the map, one heading in the list."""
    global SITE
    SITE = name


class Thing:
    """One building, pad or tank with what is joined to it, its first part's middle at a place."""

    def __init__(self, tid, name, place, day, about, src, mark=KNOWN, why=None):
        self.id, self.name, self.place, self.day, self.about, self.src, self.mark, self.why = tid, name, place, day, about, src, mark, why
        self.elements, self.ways, self.root, self.site, self.until, self.model, self.reach = [], [], None, SITE, None, None, 0.0
        ALL.append(self)

    def put(self, key, part, high, wide, east=0.0, north=0.0, turn=0, paint=WHITE, day=None, until=None, src=None, mark=None, why=None):
        """A part standing on the ground: how high, how wide across (its span follows), and where from the first part's middle."""
        assert part in PARTS, part
        r = wide / 2
        row = {"from": day or self.day, "length_m": high, "radius_m": round(r, 3), "paint": paint, **({"turn_deg": turn} if turn else {})}
        if self.root is None:
            assert not east and not north
            self.root = (key, high, r)
        else:
            k0, h0, r0 = self.root
            row.update(on=k0, place="hull", along=round(high / 2 / h0, 6), clock_deg=round(math.degrees(math.atan2(east, north)) % 360, 6), out_m=round(math.hypot(east, north) - r0 - r, 6))
        # Far enough off that nobody lands on a roof, and the whole of it can be seen.
        self.reach = max(self.reach, math.hypot(east, north) + r + 1.5 * high)
        self.elements.append({"key": key, "part": part, "placements": [row], **({"until": until} if until else {}), "src": src or self.src, "mark": mark or self.mark, **({"why": why} if why else {})})
        return self

    def lanes(self, points, half, apart, day=None):
        """Two lanes side by side along a line of places."""
        line = [metres(self.place, p) for p in points]
        for side in (-1, 1):
            out = []
            for i, (x, y) in enumerate(line):
                ways = []
                for a, b in ((i - 1, i), (i, i + 1)):
                    if a >= 0 and b < len(line):
                        dx, dy = line[b][0] - line[a][0], line[b][1] - line[a][1]
                        d = math.hypot(dx, dy)
                        ways.append((-dy / d, dx / d))
                nx, ny = sum(w[0] for w in ways), sum(w[1] for w in ways)
                k = side * apart / 2 * 2 / (nx * nx + ny * ny) if len(ways) == 2 else side * apart / 2
                out.append([round(x + nx * k, 1), round(y + ny * k, 1)])
            self.ways.append({"kind": "road", "half_m": half, "points": out, "from": day or self.day})
        return self

    def assembly(self):
        return {"format": "sse.assembly/1", "id": self.id, "name": self.name, "about": self.about, "sources": {k: SOURCES[k] for k in dict.fromkeys(e["src"] for e in self.elements)}, "elements": self.elements, **({"ways": self.ways} if self.ways else {})}

    def log(self):
        t = noon(self.day)
        ends = {"to_s": noon(self.until)} if self.until else {}
        return {"construct": self.id, "name": self.name, "about": self.about, "gcat": self.id,
                "pieces": [{"from_s": t, **ends, "state": {"kind": "landed", "body": EARTH, "lat_deg": self.place[0], "lon_deg": self.place[1]}, "mark": self.mark, "src": self.src, "writer": "pack", **({"why": self.why} if self.why else {})}], "events": []}


# --- Kennedy Space Center, Launch Complex 39 -------------------------------------------------------------------------

def kennedy():
    site("Kennedy Space Center")
    vab, lcc = (28.586389, -80.651389), (28.585278, -80.649722)
    pad_a, pad_b = (28.608333, -80.604444), (28.627222, -80.620833)
    foot = 0.3048

    # Both pads' crawlerways come up from the south. The fork is where the two published lengths, 5.5 and 6.8 km, put it.
    south_a, south_b = beside(pad_a, 0, -480), beside(pad_b, 0, -480)
    out = beside(vab, 100, 0)
    e, n = metres(vab, south_a)
    fork = beside(vab, 0.735 * e, 0.735 * n)

    hall = Thing("ksc-vab", "Vehicle Assembly Building", vab, "1966-01-01", "Where every Saturn V and every Shuttle was stood up: four high bays round one aisle, with doors 139 m tall. The crawlerway to both pads begins at its door.", "nasa-vab",
                 why="finished in 1966; the day is ours")
    hall.put("high-bays", "works-assembly", 525 * foot, 518 * foot, paint=WHITE, src="nasa-vab")
    hall.put("low-bays", "works-hall", 210 * foot, 274 * foot, 0, -(442 + 274) / 2 * foot, turn=90, paint=PALE, src="nasa-vab")
    hall.lanes([out, fork, south_a, beside(pad_a, 0, -75)], 6.1, 27.4)
    hall.lanes([fork, south_b, beside(pad_b, 0, -75)], 6.1, 27.4, "1967-04-01")

    Thing("ksc-lcc", "Launch Control Center", lcc, "1965-09-01", "Where every launch from the two pads is run from, behind a wall of windows that looks at them.", "nasa-lcc", why="the day is ours").put(
        "house", "works-control", 23.5, 55.1, paint=WHITE)

    opf = Thing("ksc-opf", "Orbiter Processing Facility", (28.585833, -80.655), "1977-06-01", "Two hangars side by side, where the Shuttles were readied between flights.", "nasa-opf", GUESS, "its place and size are published; the day it opened, and which way its doors look, are ours")
    opf.put("bay-1", "works-hangar", 95 * foot, 150 * foot, turn=180, src="nasa-opf", mark=KNOWN)
    opf.put("bay-2", "works-hangar", 95 * foot, 150 * foot, -75, 0, turn=180, src="nasa-opf", mark=KNOWN)
    opf.put("between", "works-hall", 14.0, 24.0, -37.5, 0, paint=PALE, why="offices between the bays; its size is ours")
    Thing("ksc-opf-3", "Orbiter Processing Facility, bay 3", beside((28.587845, -80.653623), 23, 30), "1987-06-01", "The third hangar, across the towway.", "haer-opf3", GUESS, "its corner is surveyed; the day is ours").put(
        "bay-3", "works-hangar", 95 * foot, 150 * foot, turn=180, mark=KNOWN)

    for key, name, at, day, why in (("a", "39A", pad_a, "1965-10-01", "the day is ours"), ("b", "39B", pad_b, "1967-04-01", None)):
        # The launch mount, trench and tower come from the launch pad's own builder (launch-pad.ts) when it is in.
        Thing(f"ksc-pad-{key}", f"Launch Pad {name}", at, day, f"Pad {name}'s raised deck, 12 m above the marsh so a flame trench can run through it.", "nasa-39a" if key == "a" else "nsf-39b", why=why).put(
            "deck", "slab", 39.4 * foot, 120.0, paint=CONCRETE, mark=GUESS, why="stands in for the pad itself; its height is published")
        for k, kind, side, gallons in (("lox", "liquid oxygen", -1, 900_000), ("lh2", "liquid hydrogen", 1, 850_000)):
            # The hydrogen ball is 21.3 m across; the oxygen one's inside gives 18.7 m, and its jacket the rest.
            wide = 21.34 if k == "lh2" else 20.4
            t = Thing(f"ksc-pad-{key}-{k}", f"{name} {kind}", beside(at, side * 310, 310), day, f"The ball that keeps {gallons:,} US gallons of {kind} for pad {name}.", "nasa-39a", GUESS, "the corner of the pad and its load are published; how far out it stands is ours")
            t.put("ball", "room-ball", wide * 1.13, wide, paint=WHITE)
    at = beside(pad_b, 310, 310)
    Thing("ksc-pad-b-lh2-new", "39B liquid hydrogen, second ball", beside(at, 120, -120), "2022-06-01", "The largest hydrogen ball ever made, for the Moon rocket of the 2020s: 1,250,000 US gallons.", "lh2-sphere", GUESS, "170 m to the south-east of the first, as published; the day is ours").put(
        "ball", "room-ball", 25.3 * 1.13, 25.3, paint=WHITE, why="its width is scaled from the first ball's by what it holds")


# --- every other pad, from the table ---------------------------------------------------------------------------------

PADS = json.loads((Path(__file__).resolve().parent / "pads.json").read_text(encoding="utf-8"))["pads"]
# A pad is laid out for the tallest rocket it held, to the next of these, metres: pads of one kind and size share a model.
SIZES = (20, 30, 40, 50, 60, 75, 110, 125)
SILO = ("R-36O", "Dnepr", "Strela")
LORRY = ("Kuaizhou", "Gushenxing", "Chang Zheng 11", "Start-1", "Shavit", "Pegasus")
WELL_KNOWN = {"Baikonur LC1": "Gagarin's Start (pad 1)", "Baikonur LC110L": "Pad 110 left", "Baikonur LC110R": "Pad 110 right", "Baikonur LC250": "Pad 250", "Plesetsk LC35/1": "Pad 35",
              "Vostochny PU1S": "Pad 1S", "Vostochny PL1A": "Pad 1A", "Sriharikota FLP": "First Launch Pad", "Sriharikota SLP": "Second Launch Pad", "Sriharikota SLV": "SLV pad",
              "Tanegashima N": "Osaki pad", "Tanegashima Y": "Yoshinobu pad 1", "Tanegashima Y2": "Yoshinobu pad 2", "Uchinoura M": "Mu pad", "Uchinoura L": "Lambda pad",
              "Kourou ELS": "Soyuz pad (ELS)", "Kourou CECLES": "ELA-1", "Kourou Diamant": "Diamant pad", "Kwajalein OM": "Omelek Island pad", "Kapustin Yar Mayak-2": "Mayak-2 pad"}
RUSSIAN = ("Baikonur", "Plesetsk", "Kapustin Yar", "Yasny", "Svobodny")
MODELS = {}


def pad_name(p):
    """What a pad is called: the last of its names, in full."""
    for n in p["names"]:
        if f"{p['site']} {n}" in WELL_KNOWN:
            return WELL_KNOWN[f"{p['site']} {n}"]
    code = next((n for n in reversed(p["names"]) if n.startswith("SLC")), p["names"][0])
    if p["site"] in RUSSIAN:
        return "Pad " + re.sub(r"^(LC|Sh)", "", code)
    for short, full in (("SLC-?", "Space Launch Complex "), ("LC-?", "Launch Complex "), ("LP-?", "Launch Pad "), ("LA-?", "Launch Area "), ("ELA", "ELA-"), ("OLP", "Orbital Launch Pad ")):
        if m := re.match(rf"^{short}(?=[0-9A-Z])", code):
            return full + code[m.end():]
    return code if code.startswith("Pad ") else f"{p['site']} pad {code}"


def pad_model(kind, size):
    """The model that pads of a kind and size share. A plain deck until the launch pad's own builder makes them."""
    key = f"pad-{kind}-{size}"
    if key not in MODELS:
        t = Thing.__new__(Thing)
        t.id, t.name, t.day, t.src, t.mark, t.why = key, f"Launch pad for a {size} m rocket", "1950-01-01", "gcat", GUESS, "a pad's usual shape; its size is ours, from the rockets that flew from it"
        t.about, t.elements, t.ways, t.root, t.reach = "One model for every pad of this kind and size.", [], [], None, 0.0
        if kind == "silo":
            t.put("collar", "slab", 1.0, 24.0, paint=CONCRETE)
        elif kind == "apron":
            t.put("apron", "slab", 0.6, 40.0, paint=GREY)
        else:
            t.put("deck", "slab", max(2.0, round(size * 0.06, 1)), max(36.0, size * 1.1), paint=CONCRETE)
        MODELS[key] = t
    return MODELS[key]


def pads():
    for p in PADS:
        site(p["site"])
        if p["site"] == "Kennedy Space Center":
            continue
        name = pad_name(p)
        tid = re.sub(r"[^a-z0-9]+", "-", f"{p['site']}-{p['names'][0]}".lower()).strip("-")
        kind = "silo" if all(r.startswith(SILO) for r in p["rockets"]) else "apron" if all(r.startswith(LORRY) for r in p["rockets"]) else "stand"
        size = next(s for s in SIZES if s >= p["height_m"])
        n, src = p["launches"], p.get("src", "gcat")
        about = f"{n} launch{'es' if n > 1 else ''} toward orbit from here by late 2026, most of them {p['rockets'][0]}."
        far = f"placed to about {max(10, round(p['error_deg'] * 111_000, -1)):,.0f} m"
        t = Thing(tid, name, (p["lat"], p["lon"]), p["from"], about, src, KNOWN if p["from_known"] else GUESS, far + ("" if p["from_known"] else "; it stands from half a year before its first launch, which is our guess"))
        t.model = pad_model(kind, size)
        t.reach = 2 * size
        if p["until"]:
            # Closed: what is left is the bare deck, which nobody carried away.
            t.until = p["until"]
            old = Thing(f"{tid}-closed", f"{name} (closed)", (p["lat"], p["lon"]), p["until"], about, src, GUESS, f"{far}; that its deck was left standing is our guess")
            old.model, old.reach = pad_model("deck", size), 2 * size


# --- the pack --------------------------------------------------------------------------------------------------------

def dump(doc):
    return json.dumps(doc, indent=1, ensure_ascii=False) + "\n"


def build():
    kennedy()
    pads()
    assert len({t.id for t in ALL}) == len(ALL)
    files, index = {}, []
    for t in sorted(ALL, key=lambda t: (t.day, t.id)):
        if not t.model:
            files[f"builds/{t.id}.json"] = dump(t.assembly())
        files[f"logs/{t.id}.json"] = dump(t.log())
        index.append({"construct": t.id, "path": f"{t.id}.json", "name": t.name, "gcat": t.id, "from_s": noon(t.day), "to_s": noon(t.until) if t.until else None, "site": t.site, "beside_m": max(220, math.ceil(t.reach / 10) * 10)})
    for m in MODELS.values():
        files[f"builds/{m.id}.json"] = dump(m.assembly())
    files["logs/index.json"] = dump({"about": "One row per building, each from the day it was finished.", "logs": index})
    files["craft-designs.json"] = dump({"about": "Which model each building is drawn as.", "by_jcat": {t.id: f"assembly:{t.model.id if t.model else t.id}" for t in ALL}})
    files["pack.json"] = dump({
        "format": "sse.pack/2", "id": "sse.space-centres", "version": VERSION, "kind": ["universe"], "requires": [{"id": "sse.base-sol", "range": "^0.1"}], "kernel_range": "^0.1", "licence": "CC-BY-4.0",
        "provides": {"other": {
            "about": {"label": "Space centres", "title": "Space centres", "fictional": False,
                      "text": "The real launch sites, standing on the ground from the day each was built: set the clock and land beside them. Packs with rockets of their own lean on this one for somewhere to leave from.",
                      "note": "Written by scripts/space-centres/build.py. Laid out to be known at a glance, not surveyed: each part says whether its size and place are published or our guess."},
            "credits": [*SOURCES.values(), "Models: our own, from the base maker's parts. No logos or insignia are drawn."],
            "dates": {"count_from": "present", "about": "Every date in this pack is whole seconds from J2000.0 (2000 January 1, 12:00), negative before it; the universe's present is J2000.0."},
            "files": {"logs": "logs/", "builds": "builds/", "craft_designs": "craft-designs.json"},
            "builds": {"assemblies": sorted(f for f in files if f.startswith("builds/"))},
        }},
    })
    return files


def main():
    files = build()
    held = {p.relative_to(OUT).as_posix() for p in OUT.rglob("*.json")} if OUT.exists() else set()
    if "--check" in sys.argv:
        if held != set(files) or any((OUT / f).read_text(encoding="utf-8") != t for f, t in files.items()):
            raise SystemExit("stale: run python3 -I scripts/space-centres/build.py")
        return
    for f in held - set(files):
        (OUT / f).unlink()
    for f, t in files.items():
        (OUT / f).parent.mkdir(parents=True, exist_ok=True)
        (OUT / f).write_text(t, encoding="utf-8")


if __name__ == "__main__":
    main()
