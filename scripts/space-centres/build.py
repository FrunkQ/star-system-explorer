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
VERSION = "0.1.3"
# How the pack introduces itself on the front page once it is added (Alex, 28 Dec 2026: every pack has at least an
# intro and a how to use). Checked by tests/ui/store-packs.test.ts.
INTRODUCTION = {
    "what": "The real launch sites, each building standing from the day it was built: 146 pads and the best-known assembly halls.",
    "how": [
        "Set the clock in a Solar System campaign. What stands at each site follows the date.",
        "Right-click Earth and press Land. Under Here on this day, choose a site and you are put down beside it.",
        "Kennedy's pad 39A changes with the years: the Saturn V's tower, the Shuttle's, then Falcon's.",
        "Press a building for its card. Recorded has a source. Estimated is our guess and says what is guessed.",
        "Packs with rockets of their own stand them on these pads before a launch."
    ]
}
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
    "news-37": "Spectrum News 13, Space Launch Complex 37 gets demolished (12 June 2025): https://mynews13.com/fl/orlando/space/2025/06/12/space-launch-complex-37-gets-demolished",
    "wiki-39": "Wikipedia, Kennedy Space Center Launch Complex 39 and the pages of its pads and buildings (coordinates)",
    "wiki-crawler": "Wikipedia, Crawlerway (lengths and width)",
    "nsf-39b": "NASASpaceFlight, 2017: https://www.nasaspaceflight.com/2017/05/pad-39b-foundations-hosting-big-rockets/ (building of pad 39B)",
    "gcat": "J. McDowell, General Catalog of Artificial Space Objects (GCAT), launch points and launch vehicles, CC-BY 4.0: https://planet4589.org/space/gcat",
    "wiki-baikonur": "Wikipedia, Baikonur Cosmodrome (coordinates of its pads): https://en.wikipedia.org/wiki/Baikonur_Cosmodrome",
    "wiki-plesetsk": "Wikipedia, Plesetsk Cosmodrome (coordinates of its pads): https://en.wikipedia.org/wiki/Plesetsk_Cosmodrome",
    "wiki-vib": "Wikipedia, Vertical Integration Building: https://en.wikipedia.org/wiki/Vertical_Integration_Building",
    "wiki-buran-runway": "Wikipedia, Baikonur Cosmodrome (sites 110, 112 and 251): https://en.wikipedia.org/wiki/Baikonur_Cosmodrome",
    "globalsecurity-41": "GlobalSecurity, Complex 41 (the Vertical Integration Facility): https://www.globalsecurity.org/space/facility/ccas-lc-41.htm",
    "nasa-39a-hangar": "NASA, SpaceX Work Continues on 39A Hangar (2015): https://blogs.nasa.gov/commercialcrew/2015/06/10/spacex-work-continues-on-39a-hangar",
    "sfn-39a-hangar": "Spaceflight Now, Falcon Heavy rocket hangar rises at launch pad 39A (2015): https://spaceflightnow.com/2015/02/25/falcon-heavy-rocket-hangar-rises-at-pad-39a/",
    "rsw-254": "A. Zak, RussianSpaceWeb, Site 254 (size of the orbiter hall): https://russianspaceweb.com/baikonur_energia_254.html",
    "rsw-112": "A. Zak, RussianSpaceWeb, Site 112: https://russianspaceweb.com/baikonur_energia_112.html",
    "jaxa-tnsc": "JAXA, Tanegashima Space Center layout (size of the assembly building): https://global.jaxa.jp/about/centers/tnsc/files/layout.pdf",
    "esa-baf": "ESA, Ariane 5 final assembly building and the transfer to the pad: https://www.esa.int/ESA_Multimedia/Images/1998/01/Ariane-5_final_assembly_building",
    "cgtn-jiuquan": "CGTN, China's first satellite launch centre (2022; the 93 m assembly building): https://news.cgtn.com/news/2022-08-28/This-is-China-s-first-satellite-launch-center-1cRzMizUAbm/index.html",
    "cgtn-wenchang": "CGTN, China's tallest vehicle assembly building (2022; 99.4 m): https://news.cgtn.com/news/2022-08-26/This-is-China-s-tallest-vehicle-assembly-building-1cO7vfvIwve/index.html",
    "nmf-wenchang": "National Maritime Foundation, China's Wenchang Satellite Launch Centre (the 2,800 m of rail): https://maritimeindia.org/chinas-wenchang-satellite-launch-centre-and-yuan-wang-rocket-transport-ships/",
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


# Pads taken down since, that the catalogue still counts as open: the day, and who says so. The ground was cleared to build on again.
CLEARED = {"Cape Canaveral LC37B": ("2025-06-12", "news-37")}
# The pads, set out by the launch pad's own builder (pad_recipes.mjs).
PAD = json.loads((Path(__file__).resolve().parent / "pad-recipes.json").read_text(encoding="utf-8"))

# One lands beside a thing and first stands up to NEARER metres closer, looking level at it (Surface.svelte `toGround`): its
# top is in view from SEEN of its own heights away.
NEARER, SEEN = 70, 1.75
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
        self.elements, self.ways, self.root, self.site, self.until, self.model, self.reach, self.open = [], [], None, SITE, None, None, 0.0, None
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
        self.reach = max(self.reach, math.hypot(east, north) + r + SEEN * high + NEARER)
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

    def recipe(self, parts, day=None, until=None, mark=None, why=None):
        """Parts of a build set out elsewhere (pad_recipes.mjs), each as it stands there, from one day to another."""
        for p in parts:
            row = {"from": day or self.day, **{k: v for k, v in p.items() if k not in ("key", "part")}}
            assert p["part"] in PARTS, p["part"]
            self.elements.append({"key": p["key"], "part": p["part"], "placements": [row], **({"until": until} if until else {}), "src": self.src, "mark": mark or self.mark, **({"why": why} if why else {})})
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
    hall.lanes([out, fork, south_a, beside(pad_a, 0, -346)], 6.1, 27.4)
    hall.lanes([fork, south_b, beside(pad_b, 0, -346)], 6.1, 27.4, "1967-04-01")

    Thing("ksc-lcc", "Launch Control Center", lcc, "1965-09-01", "Where every launch from the two pads is run from, behind a wall of windows that looks at them.", "nasa-lcc", why="the day is ours").put(
        "house", "works-control", 23.5, 55.1, paint=WHITE)

    opf = Thing("ksc-opf", "Orbiter Processing Facility", (28.585833, -80.655), "1977-06-01", "Two hangars side by side, where the Shuttles were readied between flights.", "nasa-opf", GUESS, "its place and size are published; the day it opened, and which way its doors look, are ours")
    opf.put("bay-1", "works-hangar", 95 * foot, 150 * foot, turn=180, src="nasa-opf", mark=KNOWN)
    opf.put("bay-2", "works-hangar", 95 * foot, 150 * foot, -75, 0, turn=180, src="nasa-opf", mark=KNOWN)
    opf.put("between", "works-hall", 14.0, 24.0, -37.5, 0, paint=PALE, why="offices between the bays; its size is ours")
    Thing("ksc-opf-3", "Orbiter Processing Facility, bay 3", beside((28.587845, -80.653623), 23, 30), "1987-06-01", "The third hangar, across the towway.", "haer-opf3", GUESS, "its corner is surveyed; the day is ours").put(
        "bay-3", "works-hangar", 95 * foot, 150 * foot, turn=180, mark=KNOWN)

    for key, name, at, day, why in (("a", "39A", pad_a, "1965-10-01", "the day is ours"), ("b", "39B", pad_b, "1967-04-01", None)):
        pad = Thing(f"ksc-pad-{key}", f"Launch Pad {name}", at, day, f"Pad {name}: a mound over a flame trench, and on it the mount and tower of whichever rocket flew from here at the time.", "nasa-39a" if key == "a" else "nsf-39b", why=why)
        # The crawler's ramp runs 348 m south, so one lands to the south-west of it.
        pad.reach, pad.open = 166 * SEEN + NEARER, 225
        shape = "after the pad's published shape; the sizes of its smaller parts are ours"
        saturn = {p["key"]: p for p in PAD["kennedy"]["apollo"]}
        lasting = [p for k, p in saturn.items() if k in ("slab", "mound", "ramp", "water") or k.startswith(("light-", "lamp-"))]
        pad.recipe(lasting, mark=GUESS, why=shape)
        mount_gone, red_gone, fixed, fixed_gone = ("2014-04-14", "1976-01-01", "1978-01-01", None) if key == "a" else ("2011-09-01", "1978-01-01", "1983-01-01", "2011-09-01")
        pad.recipe([saturn["mount"]], until=mount_gone, mark=GUESS, why=shape)
        pad.recipe([p for p in saturn.values() if p["key"] in ("tower", "crane", "rod") or p["key"].startswith(("arm-", "clamp-"))], until=red_gone, mark=GUESS, why="the Saturn V's tower; it went when the pad was changed for the Shuttle, and the day is ours")
        # The Shuttle's tower stood on the pad itself, west of the mount: 75 m of it, with a mast on its head.
        pad.recipe([{"key": "fixed-tower", "part": "launch-tower", "on": "mound", "place": "front", "ring_m": 29.0, "clock_deg": 270, "length_m": 75.3, "radius_m": 6.1, "paint": "#7A7F80"},
                    {"key": "fixed-mast", "part": "launch-mast", "on": "fixed-tower", "place": "front", "length_m": 24.4, "radius_m": 0.9, "paint": "#DAD8D0"}], fixed, fixed_gone, GUESS, "the Shuttle's fixed tower, 247 ft with an 80 ft mast; its distance and its days are ours")
        if key == "a":
            pad.recipe(PAD["kennedy"]["falcon"], "2015-09-01", mark=GUESS, why="the low mount Falcon stands on; its size and day are ours")
        else:
            # Three masts with wires between them guard the clean pad.
            pad.recipe([{"key": f"guard-{i + 1}", "part": "launch-mast", "on": "slab", "place": "front", "ring_m": 100.0, "clock_deg": c, "length_m": 181.0, "radius_m": 3.0, "paint": "#DAD8D0"} for i, c in enumerate((60, 180 + 45, 300))], "2009-03-01", mark=GUESS, why="three lightning towers, 594 ft with their masts; how far out they stand and the day are ours")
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


def pad_model(kind, recipe=None):
    """The model that pads of a kind and size share. `closed`: the slab and mound nobody carried away."""
    key = {"silo": "pad-silo", "apron": "pad-apron"}.get(kind) or (f"{recipe}-closed" if kind == "closed" else recipe)
    if key not in MODELS:
        t = Thing.__new__(Thing)
        t.id, t.day, t.src, t.mark, t.why = key, "1950-01-01", "gcat", GUESS, "a pad's usual shape, sized from the rockets that flew from it"
        t.about, t.elements, t.ways, t.root, t.reach = "One model for every pad of this kind and size.", [], [], None, 0.0
        if kind == "silo":
            t.name = "Launch silo"
            t.put("collar", "slab", 1.0, 24.0, paint=CONCRETE)
        elif kind == "apron":
            t.name = "Concrete apron, for a rocket launched from its lorry"
            t.put("apron", "slab", 0.6, 40.0, paint=GREY)
        else:
            m = PAD["models"][recipe]
            t.why = m.get("why", t.why)
            t.name = f"Launch pad for a rocket of up to {m['length_m']} m" + (", closed" if kind == "closed" else "")
            t.recipe([p for p in m["parts"] if kind != "closed" or p["key"] in ("slab", "mound")])
            # Its tower may stand taller than its rocket, on a mound or a table of its own.
            high = max([m["length_m"], *(p["length_m"] + 15 for p in m["parts"] if p["part"] in ("launch-tower", "launch-clad"))])
            t.reach = max(m["radius_m"] + 30, 0 if kind == "closed" else SEEN * high) + NEARER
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
        recipe = PAD["held"][f"{p['site']} {p['names'][0]}"]
        n, src = p["launches"], p.get("src", "gcat")
        about = f"{n} launch{'es' if n > 1 else ''} toward orbit from here by late 2026, most of them {p['rockets'][0]}."
        far = f"placed to about {max(10, round(p['error_deg'] * 111_000, -1)):,.0f} m"
        t = Thing(tid, name, (p["lat"], p["lon"]), p["from"], about, src, KNOWN if p["from_known"] else GUESS, far + ("" if p["from_known"] else "; it stands from half a year before its first launch, which is our guess"))
        t.model = pad_model(kind, recipe)
        t.reach = t.model.reach
        cleared = CLEARED.get(f"{p['site']} {p['names'][0]}")
        if cleared:
            t.until, t.why = cleared[0], f"{t.why}; its towers were brought down on {cleared[0]} ({SOURCES[cleared[1]].split(',')[0]})"
        elif p["until"]:
            # Closed: what is left is the bare concrete, which nobody carried away.
            t.until = p["until"]
            old = Thing(f"{tid}-closed", f"{name} (closed)", (p["lat"], p["lon"]), p["until"], about, src, GUESS, f"{far}; that its concrete was left standing is our guess")
            old.model = pad_model("closed" if kind == "stand" else kind, recipe)
            old.reach = old.model.reach


# --- the best known halls, by the pads they serve ---------------------------------------------------------------------

def pad_at(name, code):
    p = next(p for p in PADS if p["site"] == name and code in p["names"])
    return p["lat"], p["lon"]


def hall(name, tid, title, pad, off, part, high, wide, day, about, src, why, turn=0, until=None, paint=WHITE, way=5.0, day_known=False):
    """A hall beside a pad: how far off it stands east and north of it, and the way rockets take between the two."""
    site(name)
    at = pad_at(name, pad)
    t = Thing(tid, title, beside(at, *off), day, about, src, KNOWN if day_known else GUESS, why)
    t.put("hall", part, high, wide, turn=turn, paint=paint)
    if until:
        t.until = until
    if way:
        # From its door to the edge of the pad.
        d = math.hypot(*off)
        near = lambda m: beside(at, off[0] / d * m, off[1] / d * m)
        t.ways.append({"kind": "road", "half_m": way, "points": [[round(v, 1) for v in metres(t.place, near(m))] for m in (d - wide / 2, 40)], "from": day})
    return t


def halls():
    foot = 0.3048
    # Cape Canaveral, and the hangar a later owner put across Kennedy's crawlerway.
    hall("Kennedy Space Center", "ksc-pad-a-hangar", "39A hangar", "LC39A", (0, -330), "works-hangar", 22.0, 300 * foot / 1.31, "2015-09-01", "Where rockets are put together lying down, at the foot of the pad, across the way Saturn V once came up.",
         "nasa-39a-hangar", "300 ft long and at the pad's south edge, as published; its width, height and opening day are ours", way=None)
    hall("Cape Canaveral", "cc-vif-41", "Vertical Integration Facility", "SLC41", (0, -1800 * foot), "works-assembly", 292 * foot, 34.0, "2001-04-01", "Where Atlas V and then Vulcan are stacked standing up, before the short ride to the pad.",
         "globalsecurity-41", "292 ft tall and 1,800 ft south of the pad, as published; its width is ours")
    site("Cape Canaveral")
    vib = Thing("cc-vib", "Vertical Integration Building", (28.4916, -80.5794), "1964-06-01", "Where Titan III and Titan IV were stacked, for a rail ride of kilometres to pads 40 and 41.", "wiki-vib", KNOWN, "240 ft tall; the days it opened and came down are known only to the year, and its width is ours")
    vib.put("hall", "works-assembly", 240 * foot, 60.0, paint=PALE)
    vib.until = "2006-07-01"
    # Baikonur: the Moon rocket's halls, south of its pads.
    hall("Baikonur", "baikonur-112", "Assembly hall 112", "LC110R", (-300, -3600), "works-hall", 48.0, 230.0, "1966-06-01", "Where the N1 Moon rocket was built, lying down, and later Energia. Part of its roof fell in 2002.",
         "rsw-112", "its place south of the pads is known; the distance and its size are ours", turn=90, paint=PALE, way=9.0)
    site("Baikonur")
    ok = Thing("baikonur-254", "Buran hall 254", beside(pad_at("Baikonur", "LC110R"), 700, -3300), "1984-06-01", "Where the Buran orbiters were readied: 222 m long.", "rsw-254", GUESS, "its size is published; its place and its day are ours")
    ok.put("hall", "works-hall", 34.0, 222.0 / 1.625, turn=90, paint=WHITE)
    hall("Baikonur", "baikonur-2", "Assembly hall, site 2", "LC1", (-900, -1100), "works-hall", 26.0, 60.0, "1957-01-01", "Where Sputnik's rocket and Gagarin's were put together, a short way by rail from the pad.", "wiki-baikonur", "that it is there is known; its place and size are ours", paint=PALE, way=2.5)
    # Kourou, Tanegashima, Jiuquan, Wenchang: the tall halls rockets leave standing up.
    hall("Kourou", "kourou-baf", "Final Assembly Building", "ELA3", (1980, -1980), "works-assembly", 90.0, 60.0, "1995-06-01", "Where Ariane 5 got its cargo, 90 m tall inside a sea of forest.", "esa-baf", "90 m tall and 2.8 km from the pad, as published; which way it lies is ours", way=6.0)
    hall("Tanegashima", "tanegashima-vab", "Vehicle Assembly Building", "Y2", (-300, 400), "works-assembly", 81.0, 64.0, "1999-06-01", "Two rockets can stand in here at once, behind some of the largest sliding doors in the world.", "jaxa-tnsc", "81 m tall and 64 m wide, as published; its place and day are ours", turn=90, way=6.0)
    hall("Jiuquan", "jiuquan-vab", "Vertical assembly building", "LC921", (0, 1500), "works-assembly", 93.0, 60.0, "1998-06-01", "Every Chinese crew's rocket is stacked in here and rolls 1.5 km to the pad standing up.", "cgtn-jiuquan", "93 m tall and 1.5 km from the pad, as published; which way it lies and its day are ours", turn=90, way=10.0)
    hall("Wenchang", "wenchang-501", "Assembly building 501", "LC101", (-1980, 1980), "works-assembly", 99.4, 62.0, "2014-06-01", "The tallest assembly building in China, for the heaviest Long March.", "cgtn-wenchang", "99.4 m tall and 2.8 km of rail from the pad, as published; which way it lies and its day are ours", way=10.0)


# --- the pack --------------------------------------------------------------------------------------------------------

def dump(doc):
    return json.dumps(doc, indent=1, ensure_ascii=False) + "\n"


def build():
    kennedy()
    pads()
    halls()
    assert len({t.id for t in ALL}) == len(ALL)
    files, index = {}, []
    for t in sorted(ALL, key=lambda t: (t.day, t.id)):
        if not t.model:
            files[f"builds/{t.id}.json"] = dump(t.assembly())
        files[f"logs/{t.id}.json"] = dump(t.log())
        index.append({"construct": t.id, "path": f"{t.id}.json", "name": t.name, "gcat": t.id, "from_s": noon(t.day), "to_s": noon(t.until) if t.until else None, "site": t.site, "beside_m": max(220, math.ceil(t.reach / 10) * 10), **({"beside_deg": t.open} if t.open is not None else {})})
    for m in MODELS.values():
        files[f"builds/{m.id}.json"] = dump(m.assembly())
    files["logs/index.json"] = dump({"about": "One row per building, each from the day it was finished.", "logs": index})
    files["craft-designs.json"] = dump({"about": "Which model each building is drawn as.", "by_jcat": {t.id: f"assembly:{t.model.id if t.model else t.id}" for t in ALL}})
    files["pack.json"] = dump({
        "format": "sse.pack/2", "id": "sse.space-centres", "version": VERSION, "kind": ["universe"], "requires": [{"id": "sse.base-sol", "range": "^0.1"}], "kernel_range": "^0.1", "licence": "CC-BY-4.0",
        "provides": {"other": {
            "introduction": INTRODUCTION,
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
