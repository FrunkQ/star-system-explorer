#!/usr/bin/env python3
"""The For All Mankind parts and craft pack (`store-packs/for-all-mankind-parts/`): the few components the show invents
(a nuclear engine, a plasma engine, a solar sail and so on) and its ships, stations and bases, built from them and from
the real history parts (`sse.spaceflight-parts`), the starship parts (`sse.starship-parts`) and SSE4's own.

Unofficial and free. The names are the show's; every outline is ours, laid out to do the same job, and copies no
design from the show. The show gives almost no weights, pushes or tankfuls, so those come from the parts and are ours.
What grew over the years (a base, a station) is one `sse.assembly/1` file: its pieces, each from the day it joined.

Usage: python3 -I scripts/for-all-mankind/build_craft.py [--check]
"""
import json
import math
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from forms_fam import LOOKS, OWN as OWN_FORMS, form_for, tidy  # noqa: E402
from form_kit import low_wing  # noqa: E402  (forms_fam puts its folder on the path)

sys.path.insert(0, str(HERE.parent / "spaceflight"))
import flying_vehicles  # noqa: E402
import styled_vehicles  # noqa: E402
import working_vehicles  # noqa: E402

ROOT = HERE.parent.parent
OUT = ROOT / "store-packs" / "for-all-mankind-parts"
NS = "fan.for-all-mankind-parts"
VERSION = "0.1.10"
# How the pack introduces itself on the front page once it is added (Alex, 28 Dec 2026: every pack has at least an
# intro and a how to use). Checked by tests/ui/store-packs.test.ts.
INTRODUCTION = {
    "what": "The ships, stations and bases of the show as Shipyard models, from the lunar access module to Sojourner, built mostly from real rockets, and three Soviet working vehicles of ours that bunker-like bases park. An unofficial fan pack.",
    "how": [
        "In the Shipyard, Example ships has all 55. Open one to look inside and change it.",
        "Jamestown, Zvezda and Happy Valley each come as they stood in several years, so you can see them grow.",
        "On the Edit desk, right-click a world and Put a ship or station here to place one.",
        "Add the For All Mankind pack as well to see each one appear on its date.",
        "The names are the show's. The designs, weights and pushes are ours."
    ]
}

WHITE, GREY, DARK, STEEL = "#D3D0C6", "#8A8E8D", "#4A4E53", "#686D72"
BLACK, FOIL, RED, BLUE, OCHRE, SOVIET, HELIOS = "#26282B", "foil-gold", "#A8352A", "#33506E", "#B8792E", "#7E8A72", "#C8602C"
CREW = ["air", "people", "power"]
OWN = {"base-dome", "nuclear-engine-k32", "plasma-engine", "methane-engine", "ion-engine-block", "photon-sail", "wheel-hub", "elevator-anchor", "swept-wing"}
FEED = ["propellant", "power"]
H2 = "hydrogen"


# --- what each craft's parts wear ----------------------------------------------------------------------------------------

BASE = {}
DRESSED = {}


# What its rooms do not say about a base's vehicles, for whoever puts it down (WC1).
DRIVES = {"zvezda": {"look": "soviet"}, "chollima": {"look": "soviet"}, "mine-357-bravo": {"purpose": "mining"}, "korolev-outpost-one": {"purpose": "science"}}


def base_parts():
    """Every part a craft here may use, by its id: SSE4's own, the starship parts and this pack's (the spaceflight history parts have their looks already)."""
    if not BASE:
        for pack in ("packs/base-parts", "store-packs/starship-parts"):
            BASE.update({p["id"]: p for p in json.loads((ROOT / pack / "pack.json").read_text(encoding="utf-8"))["provides"]["other"]["palette"]["parts"]})
        BASE.update({p["id"]: p for p in parts()})
    return BASE


def dress(b):
    """Give a craft's parts their own looks: a part with a form of its own (forms_fam.py) is the same part under a new id, its figures unchanged."""
    for i, (day, row) in enumerate(b.rows):
        base = base_parts().get(row["part"])
        if not base:
            continue
        key, shape = row["key"], base["shape"]
        L, R = row.get("length_m", shape["length_m"]), row.get("radius_m", shape["radius_m"])
        look = next((k for k in (row.get("sym"), key, re.sub(r"-\d+$", "", key), re.sub(r"(-\d+)+$", "", key)) if k and k in LOOKS.get(b.slug, {})), key)
        form = form_for(b.slug, look, base["id"], L, R, shape.get("span_m", 0) * R / shape["radius_m"])
        if not form:
            continue
        same = json.dumps([base["id"], form], sort_keys=True)
        if same not in DRESSED:
            short = base["id"].split(".")[-1]
            pid = f"{NS}.{b.slug}-{re.sub(r'(-[0-9]+)+$', '', look)}" if look in LOOKS.get(b.slug, {}) else f"{NS}.{short}"
            taken, n, one = {p["id"] for p in DRESSED.values()} | set(BASE), 1, pid
            while one in taken:
                n += 1
                one = f"{pid}-{n}"
            name = f"{b.name.split(' (')[0].split(',')[0]}: {look.replace('-', ' ')}" if look in LOOKS.get(b.slug, {}) else f"{base['name']}, {L:g} m"
            DRESSED[same] = {**base, "id": one, "name": name, "form": form}
            if "scale" in base:  # a base part's own design reference stays out of a published pack
                DRESSED[same]["scale"] = {**base["scale"], "src": re.sub(r" \(ruling [^)]*\)", "", base["scale"]["src"])}
        worn = lambda r: {k: v for k, v in {**r, "part": DRESSED[same]["id"]}.items() if k != "paint"}  # noqa: E731
        b.rows[i] = (day, worn(row))
        b.moves[key] = [(d, worn(r)) for d, r in b.moves.get(key, [])]
    return b


# --- the supplementary components -----------------------------------------------------------------------------------

def fig(v, unit, why, mark="authored", src="pack choice", **k):
    return {"v": round(v, 9), "unit": unit, "src": src, "mark": mark, "why": why, **k}


# Three vehicles for the Soviet side of the Moon: a bus, a dump truck and a crane (scripts/spaceflight/styled_vehicles.py).
DEPOT_PARTS, DEPOT = working_vehicles.of([*styled_vehicles.FOR_ALL_MANKIND, *flying_vehicles.FOR_ALL_MANKIND], fig, f"{NS}.")


def room(length, radius, profile):
    return sum(math.pi / 3 * (a1 - a0) * length * radius**2 * (r0 * r0 + r0 * r1 + r1 * r1) for (a0, r0), (a1, r1) in zip(profile, profile[1:]))


def body(pid, name, kind, length, radius, about, year, profile=None, mass=None, more=None, lines=FEED, stretch=False, ports=0, **rest):
    """A body turned about its axis; `stretch` lets a builder make it longer or wider."""
    p = profile or [[0, 1], [1, 1]]
    figures = {"volume_m3": fig(room(length, radius, p), "m3", "its outline turned about its axis", "derived", "geometry")}
    if mass:
        figures["mass_t"] = fig(mass[0], "t", mass[1])
    figures.update(more or {})
    size = 4.0 if radius >= 2 else 2.0
    points = [{"id": "front", "place": "front", "size_m": size, "lines": lines, "at": [length, 0, 0], "facing": [1, 0, 0]},
              {"id": "behind", "place": "behind", "size_m": size, "lines": lines, "at": [0, 0, 0], "facing": [-1, 0, 0]}]
    for i in range(ports):
        s, c = round(math.sin(2 * math.pi * i / ports), 9) + 0.0, round(math.cos(2 * math.pi * i / ports), 9) + 0.0
        points.append({"id": f"port{i + 1}", "place": "port", "size_m": 2.0, "lines": lines, "at": [length / 2, radius * s, radius * c], "facing": [0, s, c]})
    scale = {"law": "volume", "stretch": True, "widen": True, "with_volume": [k for k in ("volume_m3", "mass_t") if k in figures], "src": "grows with its room (ours)"} if stretch else {
        "law": "fixed", "stretch": False, "widen": False, "src": "comes in one size (ours)"}
    return {"id": f"{NS}.{pid}", "name": name, "kind": kind, "figures": figures, "points": points,
            "shape": {"hint": "lathe", "length_m": length, "radius_m": radius, "profile": p, "look": "outline", "shape_src": f"ours: {about}"},
            "scale": scale, **rest, "year": year, "year_src": "the show's timeline"}


def parts():
    bell = [[0, 1], [0.25, 0.86], [0.5, 0.56], [0.62, 0.3], [0.66, 0.62], [0.95, 0.62], [1, 0.45]]
    plasma_t, plasma_ve, plasma_w_kg = 25.0, 200.0, 40e3
    plasma_n = 2 * plasma_w_kg * plasma_t * 1e3 / (plasma_ve * 1e3)
    ion_n, ion_ve, ion_eff = 25.0, 50.0, 0.7
    sail_m = 60.0
    return [
        body("nuclear-engine-k32", "K-32 nuclear engine", "engine", 7.0, 1.5, "a reactor drum over a long bell", 1983, bell,
             (10.0, "ours: about what NASA's NERVA flight engine was to weigh with its shield (from memory)"),
             {"thrust_n": fig(333.6e3, "N", "the 75,000 pounds NASA's real NERVA flight engine was planned for (from memory); the show gives no figure", check="unverified"),
              "exhaust_km_s": fig(8.09, "km s-1", "825 s, as planned for NASA's real NERVA flight engine (from memory); the show gives no figure", check="unverified")},
             mix="uranium-235", carries=[H2], energy_from="fuel",
             rules=[{"kind": "keep_away", "v": 100, "why": "gamma rays and neutrons from the core while it runs, and after", "src": "pack choice"}],
             where={"light": "a faint blue plume of hydrogen", "heat": "carried off by the hydrogen it heats", "momentum": "pushes on its own exhaust", "energy": "uranium split in the core"}),
        body("plasma-engine", "Plasma fusion engine", "engine", 6.0, 1.7, "a ribbed drum with a magnetic nozzle", 1999, [[0, 0.7], [0.12, 0.5], [0.18, 0.95], [0.3, 0.95], [0.32, 0.8], [0.42, 0.8], [0.44, 1], [0.9, 1], [1, 0.6]],
             (plasma_t, "ours"),
             {"thrust_n": fig(plasma_n, "N", "40 kW from each kilogram of engine, all in the jet: over four times SSE4's own fusion torch, and what the show's month to Mars and half a year to Titan need", "derived"),
              "exhaust_km_s": fig(plasma_ve, "km s-1", "ours: quick enough to spare the hydrogen on the way to Titan, slow enough to push hard"),
              "plant_w_per_kg": fig(plasma_w_kg, "W kg-1", "ours, set by the show's 31 days to Mars")},
             mix="deuterium-helium-3", carries=[H2], energy_from="fuel",
             rules=[{"kind": "keep_away", "v": 50, "why": "neutrons and X-rays from the burn", "src": "pack choice"}],
             where={"light": "a violet-white plume", "heat": "the ship's radiators", "momentum": "pushes on its own exhaust", "energy": "deuterium and helium-3 fused, heating hydrogen"}),
        body("methane-engine", "Methane engine, vacuum", "engine", 3.4, 1.3, "a wide bell for use away from air", 1992, [[0, 1], [0.35, 0.78], [0.68, 0.3], [0.72, 0.5], [1, 0.5]],
             (1.6, "ours: over a hundred times its own weight in push, as good methane engines manage"),
             {"thrust_n": fig(1.8e6, "N", "ours"), "exhaust_km_s": fig(3.63, "km s-1", "ours: near the best methane and oxygen give in vacuum")},
             mix="methane-oxygen", energy_from="fuel"),
        body("ion-engine-block", "Ion engine block", "engine", 3.0, 2.0, "a square nest of grids behind their power supplies", 2003, [[0, 1], [0.3, 1], [0.32, 0.8], [1, 0.7]],
             (4.0, "ours"),
             {"thrust_n": fig(ion_n, "N", "ours: hundreds of thrusters together. Real ones push with a fraction of a newton each"), "exhaust_km_s": fig(ion_ve, "km s-1", "ours: about what good gridded engines reach"),
              "electric_draw_w": fig(ion_n * ion_ve * 1e3 / 2 / ion_eff, "W", "its jet over seven tenths, the share good ion engines turn into push", "derived")},
             mix="xenon", energy_from="electric"),
        {"id": f"{NS}.photon-sail", "name": "Solar sail wing", "kind": "decoration", "figures": {"area_m2": fig(sail_m**2, "m2", "length times span, one face", "derived", "geometry"),
                                                                                           "mass_t": fig(sail_m**2 * 10e-6, "t", "ours: 10 grams a square metre, film and booms")},
         "points": [{"id": "root", "place": "hull", "size_m": 0.8, "lines": ["power"], "at": [sail_m / 2, 0, 0], "facing": [0, -1, 0]}],
         "shape": {"hint": "panel", "length_m": sail_m, "radius_m": 0.02, "span_m": sail_m, "shape_src": "ours: one square of film on booms"},
         "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "comes in one size (ours)"},
         "to_read": ["its push: about 9 micronewtons a square metre in sunlight at Earth's distance, so a few hundredths of a newton a wing; a ship of a hundred tonnes hardly feels it"], "year": 1994, "year_src": "the show's timeline"},
        {"id": f"{NS}.swept-wing", "name": "Swept wing", "kind": "wing", "figures": {"area_m2": fig(2 * 18 * 10 * 0.61, "m2", "its two faces", "derived", "geometry")},
         "points": [{"id": "root", "place": "hull", "size_m": 0.8, "lines": ["power"], "at": [9.0, 0, 0], "facing": [0, -1, 0]}],
         "shape": {"hint": "panel", "length_m": 18.0, "radius_m": 0.5, "span_m": 10.0, "taper": 0.22, "sweep_m": 9.0, "shape_src": "ours: a wing or a fin, swept back; it grows both ways"},
         "scale": {"law": "area", "stretch": True, "widen": True, "with_area": ["area_m2"], "src": "geometry"}, "year": 1983, "year_src": "the show's timeline"},
        body("wheel-hub", "Wheel hub, twelve ports", "node", 8.0, 5.0, "a drum that a wheel's twelve spokes stand out from", 1990, [[0, 0.8], [0.06, 1], [0.94, 1], [1, 0.8]], lines=CREW, ports=12, stretch=True),
        body("base-dome", "Pressure dome", "habitat", 16.0, 16.0, "half a ball, flat side down", 2008,
             [[round(math.sin(math.radians(x)), 6), round(math.cos(math.radians(x)), 6)] for x in range(0, 91, 15)], lines=CREW, ports=4, stretch=True),
        body("elevator-anchor", "Elevator anchor", "decoration", 90.0, 14.0, "a footing with the first length of a tower on it", 2008, [[0, 1], [0.06, 1], [0.1, 0.6], [0.3, 0.4], [0.32, 0.5], [0.4, 0.5], [0.42, 0.3], [1, 0.2]],
             (9000.0, "ours"), lines=["power"]),
    ]


# --- building a craft part by part ----------------------------------------------------------------------------------

class Build:
    """A build recipe, added to one part at a time: each part names what it is clipped to and where, and `day` is when it joined."""

    def __init__(self, slug, name, cls, year, about, crew=0, cargo_t=0.0, fuels=(H2,), day=None):
        self.slug, self.name, self.cls, self.year, self.about = slug, name, cls, year, about
        self.crew, self.cargo_t, self.fuels, self.day = crew, cargo_t, list(fuels), day
        self.rows, self.last, self.notes, self.gone, self.moves = [], None, {}, {}, {}

    def on(self, day):
        """What is added from here on joined on this day."""
        self.day = day
        return self

    def put(self, key, part, place="front", on=None, L=None, R=None, paint=None, why=None, **k):
        carrier = on or self.last
        row = {"key": key, "part": f"{NS}.{part}" if part in OWN else part, **({"on": carrier, "place": place} if self.rows else {})}
        if L is not None:
            row["length_m"] = L
        if R is not None:
            row["radius_m"] = R
        self.rows.append((self.day, {**row, **k, **({"paint": paint} if paint else {})}))
        if why:
            self.notes[key] = why
        if on is None and place == "front":
            self.last = key
        return key

    def around(self, key, part, on, n, start=0.0, place="hull", **k):
        for i in range(n):
            self.put(f"{key}-{i + 1}", part, place, on, clock_deg=round((start + 360.0 * i / n) % 360, 3), sym=key, **k)

    def wheel(self, key, hub, radius, tube, n=12, ports=12, paint=WHITE, spoke=GREY):
        """A wheel on a hub's ports: straight sections end to end, their middles `radius` out."""
        hub_r = next(r["radius_m"] for _, r in self.rows if r["key"] == hub)
        for i in range(0, ports, ports // n):
            self.put(f"{key}-spoke-{i + 1}", "spoke", "port", hub, point=f"port{i + 1}", L=round(radius - tube - hub_r, 3), R=max(0.9, round(tube * 0.35, 2)), paint=spoke, sym=f"{key}-spoke",
                     # Rolled so that what is laid across its end runs round the wheel, not along the ship.
                     **({} if abs(math.cos(2 * math.pi * i / ports)) > 0.9 else {"turn_deg": 90}))
            self.put(f"{key}-{i + 1}", "ring-section", "port", f"{key}-spoke-{i + 1}", point="tip", across=True, L=round(2 * radius * math.tan(math.pi / n) + tube * 0.6, 3), R=tube, paint=paint, sym=key)

    def leave(self, day, *keys):
        """These left (or were lost) on a day."""
        for k in keys:
            self.gone[k] = day

    def built(self, day=None):
        """The parts there on a day (all of them when none is given)."""
        def latest(r):
            return [r, *(m for d, m in self.moves.get(r["key"], []) if day is None or d <= day)][-1]

        here = [latest(r) for d, r in self.rows if (day is None or d is None or d <= day) and not (day and self.gone.get(r["key"], "9999") <= day) and not (day is None and r["key"] in self.gone)]
        keys = {r["key"] for r in here}
        assert all(r.get("on") is None or r["on"] in keys for r in here), self.slug
        return here

    def design(self, slug=None, name=None, about=None, day=None, year=None, crew=None, turns=None, states=None):
        """`turns`: the weight at its outermost floor, in Earth's, for one that turns as a whole for it; the app measures the floor and works out the rate. It stands turning: a design's first state is the one it is in."""
        crew = self.crew if crew is None else crew
        name = name or self.name
        return {"format": "sse.design/1", "id": f"{NS}.{slug or self.slug}", "name": name, "class": self.cls, "about": about or self.about,
                "made": {"build": {"format": "sse.build/1", "name": name, **({"fuels": self.fuels} if self.fuels else {}), **({"crew": crew} if crew else {}),
                                   **({"cargo_t": self.cargo_t} if self.cargo_t else {}), "parts": self.built(day), **({"drives": DRIVES[self.slug]} if self.slug in DRIVES else {})}},
                **({"states": [{"id": "turning", "name": "Turning for weight", "spin": {"felt_g": turns}, "to": [{"state": "still", "s": 1800}]},
                               {"id": "still", "name": "Held still", "to": [{"state": "turning", "s": 1800}]}]} if turns else {"states": states} if states else {}),
                "year": year or self.year, **({"fit_out": {"crew": crew}} if crew else {})}

    def assembly(self):
        """The same thing as it grew: one file, each piece from the day it joined."""
        rows = []
        for d, r in self.rows:
            key, part = r["key"], r["part"]
            rows.append({"key": key, "part": part, "placements": [{"from": on, **{k: v for k, v in at.items() if k not in ("key", "part")}} for on, at in [(d, r), *self.moves.get(key, [])]], **({"until": self.gone[key]} if key in self.gone else {}),
                         "src": "show", "mark": "estimated", "why": self.notes.get(key, "our layout; the show's own dates say when the place grew, not which room came when")})
        return {"format": "sse.assembly/1", "id": self.slug, "name": self.name, "about": self.about,
                "sources": {"show": "For All Mankind (Apple TV+), its dates as listed by the For All Mankind Wiki, https://for-all-mankind.fandom.com/wiki/Timeline (read 26 Dec 2026)"}, "elements": rows}


CELL = 3.6
SIZES = {}


def sizes():
    for p in json.loads((ROOT / "packs/base-parts/pack.json").read_text(encoding="utf-8"))["provides"]["other"]["palette"]["parts"]:
        if p["id"].startswith(("room-", "works-")) and "span_m" in p["shape"]:
            SIZES[p["id"]] = (round(2 * p["shape"]["radius_m"] / CELL), round(p["shape"]["span_m"] / CELL), p["shape"]["radius_m"])


class Base(Build):
    """A base of rooms on a grid of 3.6 m cells, each room by its south-west cell. A room's door looks south, west, north or east as it turns by 0, 90, 180 or 270."""

    def __init__(self, *a, style="prefab", cover=0.0, **k):
        super().__init__(*a, fuels=(), **k)
        self.style, self.cover, self.root, self.taken = style, cover, None, {}

    def room(self, key, part, x, y, turn=0, paint=WHITE, style=None, why=None, on=None):
        w, h, r = SIZES[part]
        if (turn // 90) % 2:
            w, h = h, w
        for i in range(w):
            for j in range(h):
                was = self.taken.setdefault((x + i, y + j), key)
                assert was == key, f"{self.slug}: {key} stands on {was}"
        e, n = (x + w / 2) * CELL, (y + h / 2) * CELL
        look = {"turn_deg": turn} if turn else {}
        look.update(style=style or self.style, **({"cover_m": self.cover} if self.cover and part not in ("room-greenhouse", "room-garage", "room-airlock") else {}))
        if self.root is None:
            self.root = (key, e, n, r)
            self.put(key, part, paint=paint, why=why, **look)
            return
        k0, e0, n0, r0 = self.root
        de, dn = e - e0, n - n0
        self.put(key, part, "hull", k0, along=0.5, clock_deg=round(math.degrees(math.atan2(de, dn)) % 360, 9), out_m=round(math.hypot(de, dn) - r0 - r, 9), paint=paint, why=why, **look)

    def stand(self, key, part, x, y, height, L=None, R=None, paint=None, **k):
        """Something that is not a room, standing on the ground with its middle at a point on the grid; `height` is how tall it is."""
        k0, e0, n0, r0 = self.root
        de, dn = x * CELL - e0, y * CELL - n0
        # Its foot is level with the rooms' floor: clipped to the first room's own foot.
        self.put(key, part, "hull", k0, along=round(height / 2 / 4.0, 6), clock_deg=round(math.degrees(math.atan2(de, dn)) % 360, 6), out_m=round(math.hypot(de, dn) - r0 - (R or 0), 6), L=L, R=R, paint=paint, **k)


# --- ships ----------------------------------------------------------------------------------------------------------

def legs(s, on, n, L, start=45.0, along=0.2, **k):
    s.around("leg", "landing-leg", on, n, start=start, along=along, L=L, **k)


def lsam():
    s = Build("lsam", "Lunar Surface Access Module", "ship", 1972, "NASA's working moon lander after Apollo: four seats, four hydrogen engines and room for eleven tonnes of cargo. It is refuelled and flown again, "
              "between lunar orbit and Jamestown.", 4, 10.85, ("hydrogen-oxygen",))
    s.put("tank", "tank-4m", L=3.4, R=2.9, fuel="hydrogen-oxygen", paint=FOIL)
    s.around("engine", "engine-rl10a-3", "tank", 4, start=45, place="behind", ring_m=1.6)
    legs(s, "tank", 4, 5.2, along=0.1)
    s.around("pallet", "pod-2m", "tank", 2, start=0, along=0.45, paint=GREY)
    s.put("deck", "hull-section-six", L=0.7, R=2.9, paint=STEEL)
    s.put("cabin", "crew-capsule", L=3.6, R=2.1, paint=WHITE)
    s.put("lock", "airlock", "hull", "deck", clock_deg=90, along=1.0, L=2.4, R=0.8, paint=GREY)
    s.put("port", "docking-port", paint=STEEL)
    s.put("dish", "dish", "hull", "cabin", clock_deg=270, along=0.4, R=0.7)
    return s


def sea_dragon():
    s = Build("sea-dragon", "Sea Dragon", "ship", 1977, "The real 1962 study for a rocket as wide as a house is long, flown at last: two stages from the spaceflight history pack, floated out and fired from the sea, "
              "with 550 tonnes for Jamestown under the nose.", 0, 550.0, ("kerosene-oxygen", "hydrogen-oxygen"))
    s.put("stage-1", "sd-stage-1", paint=WHITE)
    s.put("engine-1", "sd-engine-1", "behind", "stage-1")
    s.put("stage-2", "sd-stage-2", paint=WHITE)
    return s


def shuttle(slug, name, year, about, L, R, engines, crew, cargo, tank_l):
    """A winged ship with nuclear engines and its hydrogen aboard, about the real orbiter's proportions."""
    k = L / 37.2
    s = Build(slug, name, "ship", year, about, crew, cargo, (H2,))
    s.put("tail", "hull-section", L=round(L * 0.1, 2), R=R, ends=[0.86, 1], paint=DARK)
    s.around("nuclear", "nuclear-engine-k32", "tail", engines, start=90, place="behind", ring_m=0 if engines == 1 else R * 0.52)
    s.put("tank", "tank-10m", L=tank_l, R=R, fuel=H2, paint=WHITE)
    s.put("hold", "cargo-hold-round", L=round(L * 0.27, 2), R=R, paint=WHITE)
    s.put("cabin", "command-module", L=round(L * 0.17, 2), R=round(R * 0.96, 2), paint=WHITE)
    s.put("nose", "heat-shield", R=round(R * 0.62, 2), paint=BLACK)
    # Low, so that its underside and the hull's are one, as the real orbiter's are: the wing's root is 1.1 of its radius deep.
    for i, at in enumerate(low_wing(R, R * 0.94, R - 1.1 * 0.47 * k - 0.04)):
        s.put(f"wing-{i + 1}", "swept-wing", "hull", "tank", **at, along=0.3, L=round(19 * k, 2), R=round(0.47 * k, 3), sym="wing", paint=WHITE)
    s.put("fin", "swept-wing", "hull", "tail", clock_deg=0, along=0.9, L=round(9 * k, 2), R=round(0.4 * k, 3), paint=WHITE)
    return s


def pathfinder():
    return shuttle("pathfinder-shuttle", "Pathfinder class shuttle", 1983, "NASA's second shuttle: carried up under a big aircraft, then to orbit or the Moon on nuclear engines, with its hydrogen inside. Pathfinder flew first, Vanguard after it. "
                   "The lines are ours.", 46.0, 3.6, 2, 8, 30.0, 21.0)


def third_shuttle():
    return shuttle("third-generation-shuttle", "Third generation shuttle", 1997, "The bigger shuttle that took over the Jamestown run by 1997. The show barely shows it, so its size and engines are ours.", 60.0, 4.6, 3, 12, 60.0, 28.0)


def polaris_plane():
    s = Build("polaris-spaceplane", "Polaris spaceplane", "ship", 1987, "The first private spaceplane: a dozen passengers up to orbit and back, and later the ferry to the Polaris hotel.", 14, 1.5, ("methane-oxygen",))
    s.put("tail", "hull-section", L=2.0, R=1.9, ends=[0.8, 1], paint=BLUE)
    s.around("engine", "methane-engine", "tail", 2, start=90, place="behind", ring_m=0.95, L=None)
    s.put("tank", "tank-4m", L=9.0, R=1.9, fuel="methane-oxygen", paint=WHITE)
    s.put("cabin", "habitat-4m", L=8.0, R=1.9, paint=WHITE)
    s.put("bridge", "hull-section", L=3.6, R=1.9, ends=[1, 0.35], paint=WHITE)
    for i, clock in enumerate((90, 270)):
        s.put(f"wing-{i + 1}", "swept-wing", "hull", "tank", **low_wing(1.9, 1.7, 1.9 - 1.1 * 0.32 - 0.04)[i], along=0.35, L=10.0, R=0.32, sym="wing", paint=WHITE)
        s.put(f"fin-{i + 1}", "swept-wing", "hull", "tail", clock_deg=38 if clock == 90 else 322, along=0.6, L=4.4, R=0.2, sym="fin", paint=BLUE)
    return s


def venera_7():
    s = Build("venera-7", "Venera 7", "ship", 1970, "The secret Soviet flight past Venus with three aboard: a Soyuz-like ship at the back, two rooms to live in, four solar wings and a pressure ball to drop into the clouds.", 3, 0.5, ("hydrazine-nto",))
    s.put("service", "soyuz-sm")
    s.put("engine", "sc-engine-ktdu-35", "behind", "service")
    s.put("return", "soyuz-dm")
    s.put("rooms", "habitat-4m", L=5.4, R=1.7, paint=SOVIET)
    s.put("stores", "habitat-4m", L=3.6, R=1.4, paint=GREY)
    s.around("wing", "solar-panel", "rooms", 4, start=45, along=0.35, L=1.9, R=0.032)
    s.put("ball", "tank-round", L=2.2, R=1.1, paint=STEEL)
    s.put("dish", "dish", "hull", "stores", clock_deg=0, along=0.5, R=0.9)
    return s


def moonlab():
    s = Build("moonlab", "MoonLab", "station", 1985, "NASA's laboratory in lunar orbit, taken up by a Pathfinder shuttle: two labs and quarters either side of a node, watching the Sun and the ground below.", 6, fuels=())
    s.put("lab", "habitat-4m", L=9.0, R=2.1, paint=WHITE)
    s.put("node", "node-4", paint=STEEL)
    s.put("quarters", "habitat-4m", L=7.0, R=2.1, paint=WHITE)
    s.put("mount", "habitat-2m", "port", "node", point="port1", L=4.0, R=1.2, paint=FOIL)
    s.put("lock", "airlock", "port", "node", point="port3", L=2.4, R=1.1, paint=GREY)
    s.put("port", "docking-port", paint=STEEL)
    for i, c in enumerate((90, 270)):
        s.put(f"wing-{i + 1}", "solar-panel", "hull", "lab", clock_deg=c, along=0.4, L=3.4, R=0.07, sym="wing")
        s.put(f"cooler-{i + 1}", "radiator-panel", "hull", "quarters", clock_deg=c, along=0.5, L=2.6, R=0.03, sym="cooler", paint=WHITE)
    return s


def telescope():
    s = Build("paine-telescope", "Thomas Paine Space Telescope", "station", 1988, "The great telescope named after NASA's administrator: a long tube, its door open, on a drum of instruments.", fuels=())
    s.put("drum", "hull-section-six", L=3.6, R=2.2, paint=FOIL)
    s.put("tube", "hull-section", L=9.0, R=1.8, paint="#C9CCCF")
    s.put("eye", "sensor-uv-telescope", "bay", "tube")
    s.put("door", "strut-plate", "hull", "tube", clock_deg=0, along=0.9, L=3.0, R=0.12, paint="#C9CCCF")
    for i, c in enumerate((90, 270)):
        s.put(f"wing-{i + 1}", "solar-panel", "hull", "tube", clock_deg=c, along=0.35, L=2.6, R=0.05, sym="wing")
        s.put(f"dish-{i + 1}", "dish", "hull", "drum", clock_deg=c + 45, along=0.4, R=0.6, sym="dish")
    return s


def phoenix():
    """Polaris, the orbital hotel, which Helios made into Phoenix; `on` days are when each piece joined."""
    s = Build("phoenix", "Phoenix (built as the Polaris hotel)", "ship", 1994, "Polaris was the first hotel in orbit: one wheel, 137 m across, turning for its guests' weight. Helios bought the wreck, gave it methane engines, tanks and a lander, and flew it to Mars as Phoenix. "
              "It has stayed in Mars orbit since, a station with a second wheel and room for more and more Hoppers.", 24, 60.0, ("methane-oxygen",), day="1990-06-01")
    s.put("hub", "wheel-hub", L=12.0, R=6.0, paint=WHITE, why="the hotel was built from 1990 to 1992")
    s.put("lounge", "habitat-10m", L=16.0, R=5.0, paint=WHITE)
    s.put("door", "airlock", L=3.0, R=1.6, paint=STEEL)
    s.put("shaft", "tunnel", "behind", "hub", L=8.0, R=2.2, paint=GREY)
    s.on("1991-03-01")
    s.wheel("wheel", "hub", 65.5, 3.0)
    s.on("1991-10-01")
    s.put("boom", "truss", "behind", "shaft", L=11.0, R=1.8)
    s.around("array", "solar-panel", "boom", 2, start=90, along=0.5, L=10.0, R=0.4, why="80 m of solar panels a side, the show's figure")
    s.on("1993-09-01")
    s.put("tanks", "frame-six", "behind", "boom", L=26.0, R=3.2, why="Helios fits it out for Mars, 1993 and 1994")
    s.around("tank", "tank-10m", "tanks", 6, along=0.5, L=24.0, R=4.6, fuel="methane-oxygen", paint=HELIOS)
    s.put("thrust", "hull-section-six", "behind", "tanks", L=3.0, R=6.0, paint=DARK)
    s.around("engine", "methane-engine", "thrust", 4, start=45, place="behind", ring_m=3.6)
    s.around("cooler", "radiator-panel", "boom", 2, start=0, along=0.5, L=8.0, R=0.09, paint=WHITE)
    s.on("1997-06-01")
    s.put("dock-mast", "tunnel", "front", "door", L=20.0, R=2.4, paint=GREY, why="a Mars station from the late 1990s")
    s.put("hub-2", "wheel-hub", "front", "dock-mast", L=12.0, R=6.0, paint=WHITE)
    s.on("1998-06-01")
    s.wheel("wheel-2", "hub-2", 65.5, 3.0)
    s.on("2002-01-01")
    s.put("dock-1", "wheel-hub", "front", "hub-2", L=9.0, R=4.6, paint=HELIOS, why="eight Hopper berths by 2003")
    s.on("2009-01-01")
    s.put("dock-2", "wheel-hub", "front", "dock-1", L=9.0, R=4.6, paint=HELIOS, why="thirteen Hopper berths by 2012")
    s.put("dock-end", "airlock", "front", "dock-2", L=3.0, R=1.6, paint=STEEL)
    return s


def msam():
    s = Build("msam-popeye", "MSAM Popeye", "ship", 1994, "Phoenix's own Mars lander: a squat methane ship with a cabin over its tanks, down to the ground and back up on the same engines.", 8, 4.0, ("methane-oxygen",))
    s.put("shield", "heat-shield", R=4.2, paint=BLACK)
    s.put("tank", "tank-10m", L=4.6, R=3.8, fuel="methane-oxygen", paint=WHITE)
    s.around("engine", "lander-engine", "tank", 4, start=45, along=0.12, paint=DARK)
    legs(s, "tank", 4, 5.6, start=0, along=0.2)
    s.put("cabin", "crew-deck", L=3.6, R=3.2, paint=HELIOS)
    s.put("brow", "hull-section", L=1.6, R=3.2, ends=[1, 0.4], paint=WHITE)
    s.put("port", "docking-port", paint=STEEL)
    return s


def sojourner_later():
    s = Build("sojourner-class", "Sojourner 2 and 3", "ship", 1996, "The later Sojourner ships, without the sails and with a third engine: Sojourner 2 brought the stranded crews home, and Sojourner 3 made Mars in ninety days.", 8, 20.0, (H2,))
    sojourner_body(s)
    s.around("engine", K32, "thrust", 3, start=90, place="behind", ring_m=1.9)
    s.around("side", "tank-10m", "tank", 2, along=0.5, L=20.0, R=2.6, fuel=H2, paint=WHITE)
    return s


K32 = "nuclear-engine-k32"


def sojourner_body(s):
    s.put("thrust", "hull-section-six", L=3.0, R=3.6, paint=DARK)
    s.put("tank", "tank-10m", L=22.0, R=4.2, fuel=H2, paint=WHITE)
    legs(s, "thrust", 4, 8.0, start=45, along=0.4)
    s.put("shadow", "shadow-shield", L=0.8, R=4.0, paint=STEEL)
    s.put("life", "life-support", L=4.0, R=3.6, paint=GREY)
    s.put("decks", "crew-deck", L=10.0, R=3.9, paint=WHITE)
    s.put("lock", "airlock", "port", "decks", point="port3", L=2.4, R=1.2, paint=STEEL)
    s.put("bridge", "command-module", L=5.0, R=3.2, paint=WHITE)
    s.put("shield", "heat-shield", R=3.0, paint=BLACK)
    s.put("dish", "dish", "hull", "life", clock_deg=0, along=0.5, R=1.6)


def sojourner():
    """NASA's Mars ship and what became of it: one ship, refitted by 2012."""
    s = Build("sojourner-1", "Sojourner 1, later Sojourner-T", "ship", 2012, "NASA's first Mars ship, put together at Jamestown and flown from the Moon in 1994: two K-32 nuclear engines, square solar sails and legs to land the whole ship. It came down hard at Happy Valley and stood there for seventeen years, "
              "until it was refitted with plasma engines and drop tanks and sent to Titan as Sojourner-T.", 5, 20.0, (H2,), day="1994-07-01")
    sojourner_body(s)
    s.around("engine", K32, "thrust", 2, start=90, place="behind", ring_m=1.9)
    s.around("side", "tank-10m", "tank", 2, along=0.5, L=20.0, R=2.6, fuel=H2, paint=WHITE)
    s.around("sail", "photon-sail", "tank", 4, start=45, along=0.6)
    s.leave("1995-02-14", *(f"sail-{i}" for i in range(1, 5)))
    s.leave("2012-03-01", "engine-1", "engine-2", "side-1", "side-2")
    s.on("2012-03-01")
    s.around("plasma", "plasma-engine", "thrust", 2, start=90, place="behind", ring_m=1.9)
    s.around("drop", "tank-10m", "tank", 4, start=45, along=0.5, L=20.0, R=2.6, fuel=H2, paint=FOIL)
    return s


def mars_94():
    s = Build("mars-94", "Mars-94", "ship", 1994, "Roscosmos's Mars ship, lifted from Baikonur in one piece on its own nuclear engines, with five aboard. It was lost on the way when they were run too hard.", 5, 10.0, (H2,))
    s.put("skirt", "hull-section-fluted", L=5.0, R=5.4, ends=[1, 0.9], paint=SOVIET)
    s.around("engine", "nuclear-engine-k32", "skirt", 5, place="behind", ring_m=3.2)
    s.put("tank", "tank-10m", L=30.0, R=4.8, fuel=H2, paint=WHITE)
    s.around("strap", "tank-10m", "tank", 4, start=45, along=0.42, L=22.0, R=2.3, fuel=H2, paint=SOVIET)
    s.put("shadow", "shadow-shield", L=1.0, R=4.6, paint=STEEL)
    s.put("decks", "crew-deck-six", L=9.0, R=3.9, paint=WHITE)
    s.put("bridge", "crew-sphere", L=6.0, R=3.0, paint=SOVIET)
    s.around("wing", "solar-panel", "decks", 2, start=90, along=0.5, L=3.0, R=0.06)
    return s


def korean_lander():
    s = Build("north-korean-mars-capsule", "North Korean Mars capsule", "ship", 1994, "The race nobody knew about: two men in a Soyuz-like cabin on a small braking stage, sent one way. They were the first people on Mars.", 2, 0.5, ("aerozine-nto",))
    s.put("stage", "tank-2m", L=3.0, R=1.5, fuel="aerozine-nto", paint=GREY)
    s.around("engine", "engine-aj10-137", "stage", 4, start=45, place="behind", ring_m=0.8)
    legs(s, "stage", 4, 2.8, start=0, along=0.15)
    s.put("shield", "heat-shield", R=1.5, paint=BLACK)
    s.put("cabin", "soyuz-dm")
    s.put("room", "soyuz-om")
    s.around("wing", "solar-panel", "stage", 2, start=45, along=0.8, L=1.0, R=0.02)
    return s


def hyperion():
    s = Build("hyperion-orbiter", "Hyperion orbiter", "probe", 1975, "NASA's Mars orbiter of 1975, which carried the Hermes lander and its small rover: a box, two solar wings and a dish.", fuels=("mmh-nto",))
    s.put("tank", "tank-2m", L=1.8, R=0.7, fuel="mmh-nto", paint=FOIL)
    s.put("engine", "engine-r-4d-11", "behind", "tank")
    s.put("bus", "hull-section-six", L=1.0, R=1.2, paint=FOIL)
    s.around("wing", "solar-panel", "bus", 2, start=90, along=0.5, L=1.4, R=0.02)
    s.put("dish", "dish", "hull", "bus", clock_deg=0, along=0.5, R=0.75)
    s.put("camera", "sensor-camera", "hull", "bus", clock_deg=180, along=0.5)
    return s


def hermes():
    s = Build("hermes-lander", "Hermes lander", "probe", 1975, "The 1975 Mars lander that set down the little Sojourner rover.", fuels=("hydrazine-nto",))
    s.put("tank", "tank-round", L=0.6, R=0.4, fuel="hydrazine-nto", paint=FOIL)
    s.put("deck", "hull-section-six", L=0.5, R=1.3, paint=GREY)
    s.around("engine", "engine-leros-1b", "deck", 3, place="behind", ring_m=0.8)
    s.around("leg", "landing-leg", "deck", 3, start=60, along=0.2, L=1.4, R=0.05)
    s.put("box", "hull-section-flat", L=0.5, R=0.5, paint=FOIL)
    s.put("camera", "sensor-camera", "front", "box")
    s.put("dish", "dish", "hull", "box", clock_deg=90, along=0.8, R=0.4)
    return s


def unity():
    s = Build("unity", "Unity", "ship", 1999, "Helios's liner between the International Space Port and Phoenix: fifty passengers and a hundred tonnes of cargo in about a month, on four plasma fusion engines. About 92 m long, as the show has it.", 62, 100.0, (H2,))
    s.put("block", "hull-section-six", L=4.0, R=4.4, paint=DARK)
    s.around("engine", "plasma-engine", "block", 4, start=45, place="behind", ring_m=2.7)
    s.put("spine", "truss", L=30.0, R=1.8)
    s.around("tank", "tank-10m", "spine", 4, start=45, along=0.5, L=27.0, R=4.2, fuel=H2, paint=WHITE)
    s.around("cooler", "radiator-panel", "block", 2, start=0, along=0.8, L=5.0, R=0.12, paint=BLACK)
    s.put("shadow", "shadow-shield", L=1.0, R=5.0, paint=STEEL)
    s.put("hold", "cargo-hold-round", L=12.0, R=4.6, paint=HELIOS)
    s.put("life", "life-support", L=5.0, R=3.6, paint=GREY)
    s.put("decks", "habitat-10m", L=22.0, R=4.6, paint=WHITE)
    s.put("bridge", "command-module", L=8.0, R=3.4, paint=WHITE)
    s.put("port", "docking-port", L=None, paint=STEEL)
    return s


def hopper():
    s = Build("hopper", "Hopper", "ship", 2002, "The bus between Phoenix and Happy Valley: two crew, ten passengers or more, chemical engines and wide feet.", 14, 6.0, ("methane-oxygen",))
    s.put("shield", "heat-shield", R=3.4, paint=BLACK)
    s.put("tank", "tank-4m", L=4.4, R=3.1, fuel="methane-oxygen", paint=GREY)
    s.around("engine", "lander-engine", "tank", 4, start=45, along=0.12, paint=DARK)
    legs(s, "tank", 4, 4.8, start=0, along=0.2)
    s.put("cabin", "habitat-10m", L=5.2, R=2.8, paint=WHITE)
    s.put("bridge", "hull-section", L=1.8, R=2.8, ends=[1, 0.5], paint=HELIOS)
    s.put("port", "docking-port", paint=STEEL)
    return s


def ranger(slug, name, about, ion):
    s = Build(slug, name, "ship", 2003, about, 12, 40.0, ("xenon",) if ion else (H2,))
    s.put("block", "hull-section-six", L=4.0, R=4.8, paint=DARK)
    s.around("engine", "ion-engine-block" if ion else "plasma-engine", "block", 4, start=45, place="behind", ring_m=3.0)
    s.put("spine", "truss", L=26.0, R=1.6)
    s.around("tank", "tank-round" if ion else "tank-4m", "spine", 4, start=0, along=0.4, L=6.0 if ion else 18.0, R=3.0, fuel="xenon" if ion else H2, paint=OCHRE)
    s.put("plant", "reactor-shielded", L=6.0, R=3.0, paint=GREY)
    s.around("cooler", "radiator-panel", "spine", 2, start=45, along=0.85, L=5.0, R=0.09, paint=BLACK)
    s.put("decks", "crew-deck-eight", L=9.0, R=4.0, paint=WHITE)
    s.put("yoke", "hull-section-six", L=3.0, R=6.5, paint=STEEL)
    for i in range(4):
        s.put(f"arm-{i + 1}", "truss", "front", "yoke", L=16.0, R=0.7, ring_m=5.6, clock_deg=45 + 90 * i, sym="arm", paint=OCHRE)
    s.put("bridge", "command-module", "hull", "decks", clock_deg=0, along=0.6, L=6.0, R=1.7, paint=WHITE)
    return s


def bradford():
    s = Build("uss-bradford", "USS Bradford", "ship", 2012, "The peacekeepers' warship sent to Mars in 2012: two spinning crew wheels of two pods each, four plasma engines, three twin turrets and berths for eight landing shuttles.", 120, 200.0, (H2,))
    s.put("block", "armoured-hull", L=8.0, R=6.0, paint=DARK)
    s.around("engine", "plasma-engine", "block", 4, start=45, place="behind", ring_m=3.6, paint=BLACK)
    s.put("tank", "tank-10m", L=42.0, R=6.6, fuel=H2, paint=GREY)
    s.put("dock", "armoured-hull", L=26.0, R=4.2, paint=STEEL)
    for row, along in enumerate((0.25, 0.75)):
        for i in range(4):
            s.put(f"shuttle-{row * 4 + i + 1}", "carried-skiff", "hull", "dock", clock_deg=45 + 90 * i, along=along, sym="shuttle", paint=GREY)
    for n, pts in ((1, (1, 5)), (2, (3, 7))):
        # The gun deck stands between the wheels: they turn opposite ways, and their pods, 16 m long, must pass clear.
        if n == 2:
            s.put("fore", "armoured-hull", L=18.0, R=4.6, paint=GREY)
        hub = s.put(f"hub-{n}", "ring-hub", L=6.0, R=3.6, paint=GREY)
        for p in pts:
            s.put(f"arm-{n}-{p}", "spoke", "port", hub, point=f"port{p}", L=18.0, R=1.1, paint=STEEL, sym=f"arm-{n}",
                  # Rolled so that the pods of both wheels lie along the ship.
                  **({"turn_deg": 90} if n == 1 else {}))
            s.put(f"pod-{n}-{p}", "ring-section", "port", f"arm-{n}-{p}", point="tip", across=True, L=16.0, R=2.8, paint=GREY, sym=f"pod-{n}")
    s.around("cooler", "radiator-panel", "tank", 2, start=0, along=0.4, L=10.0, R=0.1, paint=BLACK)
    for i, c in enumerate((0, 120, 240)):
        for j, side in enumerate((-1, 1)):
            s.put(f"gun-{i + 1}-{j + 1}", "autocannon", "hull", "fore", clock_deg=(c + side * 11) % 360, along=0.45, sym="gun", paint=DARK)
    s.put("bridge", "command-block", L=9.0, R=3.8, paint=GREY)
    s.put("dish", "dish", "hull", "bridge", clock_deg=0, along=0.4, R=1.4)
    return s


# Its two wheels turn opposite ways, so the hull between them stays still. Mars's weight is ours: the show gives no figure we have found.
BRADFORD_STATES = [
    {"id": "turning", "name": "Crew wheels turning", "sections": [{"parts": [f"arm-{n}-{p}" for p in pts], "spin": {"felt_g": 0.38, "axis": [way, 0, 0]}} for n, pts, way in ((1, (1, 5), 1), (2, (3, 7), -1))],
     "to": [{"state": "still", "s": 1800}]},
    {"id": "still", "name": "Held still", "to": [{"state": "turning", "s": 1800}]}]


def landing_shuttle():
    s = Build("opef-landing-shuttle", "Bradford landing shuttle", "ship", 2012, "One of the Bradford's eight landers: a dozen troops and their kit, down to Mars and back.", 14, 3.0, ("methane-oxygen",))
    s.put("tail", "hull-section-flat", L=1.6, R=1.7, ends=[0.8, 1], paint=DARK)
    s.put("tank", "tank-4m", L=5.0, R=1.7, fuel="methane-oxygen", paint=GREY)
    s.around("engine", "lander-engine", "tail", 2, start=90, place="behind", ring_m=0.8, paint=BLACK)
    s.put("hold", "habitat-4m", L=6.0, R=1.7, paint=GREY)
    s.put("nose", "hull-section-flat", L=2.9, R=1.7, ends=[1, 0.35], paint=DARK)
    s.around("lift", "small-thruster", "hold", 4, start=60, along=0.2, paint=BLACK)
    s.around("fin", "strut-plate", "tail", 2, start=60, along=0.6, L=2.4, R=0.12, paint=DARK)
    return s


def kosmos_1():
    s = Build("kosmos-1", "Kosmos-1", "ship", 2012, "Kuragin's ship for Titan, up from Baikonur to beat Sojourner-Titan there with five aboard. It met Titan's air too fast, skipped off and was lost.", 5, 15.0, (H2,))
    s.put("block", "hull-section-fluted", L=4.0, R=4.6, paint=RED)
    s.around("engine", "plasma-engine", "block", 3, place="behind", ring_m=2.5)
    s.put("tank", "tank-10m", L=36.0, R=5.8, fuel=H2, paint=WHITE)
    s.around("side", "tank-round", "tank", 6, along=0.3, L=6.0, R=2.2, fuel=H2, paint=GREY)
    s.put("shadow", "shadow-shield", L=1.0, R=4.4, paint=STEEL)
    s.put("decks", "crew-deck-eight", L=12.0, R=3.8, paint=WHITE)
    s.around("cooler", "radiator-panel", "decks", 2, start=90, along=0.3, L=5.0, R=0.05, paint=BLACK)
    s.put("shield", "heat-shield", R=5.6, paint=BLACK)
    return s


def outer_probe():
    s = Build("outer-moons-probe", "Outer moons probe", "probe", 2008, "One of the uncrewed probes Helios and Kuragin sent to the moons of Jupiter and Saturn from 2008 to look for life: ion engines, a nuclear battery and a lander.", fuels=("xenon",))
    s.put("engine", "tech-ion-thruster", L=None)
    s.put("tank", "tank-2m", L=2.4, R=0.8, fuel="xenon", paint=FOIL)
    s.put("bus", "hull-section-six", L=1.8, R=1.1, paint=WHITE)
    s.put("boom", "boom", "hull", "bus", clock_deg=180, along=0.3, L=4.0)
    s.put("battery", "power-mhw-rtg", "behind", "boom")
    s.put("dish", "dish", "hull", "bus", clock_deg=0, along=0.5, R=1.6)
    s.put("lander", "tank-round", L=1.6, R=0.9, paint=HELIOS)
    return s


# --- stations and bases that grew -----------------------------------------------------------------------------------

def space_port():
    s = Build("international-space-port", "International Space Port", "station", 1999, "The harbour in Earth orbit that every Mars ship leaves from: a wheel of offices and beds round a long dock.", 80, fuels=(), day="1996-06-01")
    s.put("hub", "wheel-hub", L=10.0, R=5.4, paint=WHITE)
    s.put("shaft", "tunnel", "behind", "hub", L=18.0, R=2.6, paint=GREY)
    s.put("mast", "truss", "behind", "shaft", L=24.0, R=1.6)
    s.around("array", "solar-panel", "mast", 4, along=0.55, L=9.0, R=0.2)
    s.on("1997-06-01")
    s.wheel("wheel", "hub", 45.0, 3.2, n=12)
    s.on("1998-06-01")
    s.put("dock-1", "tunnel", "front", "hub", L=26.0, R=3.0, paint=GREY)
    s.around("hold", "cargo-hold-round", "dock-1", 2, start=0, along=0.3, L=10.0, R=4.0, paint=WHITE)
    s.on("1999-03-01")
    s.put("berth", "wheel-hub", "front", "dock-1", L=8.0, R=4.6, paint=WHITE)
    s.put("berth-end", "airlock", "front", "berth", L=3.0, R=1.6, paint=STEEL)
    s.around("cooler", "radiator-panel", "mast", 4, start=45, along=0.2, L=6.0, R=0.09, paint=WHITE)
    return s


def soviet_mir():
    s = Build("mir-1983", "Mir (the show's)", "station", 1983, "The show's Mir is in orbit by September 1983, three years before the real one, and Buran calls there on its way to the Moon. Drawn as a real DOS core with one module.", 6, fuels=())
    s.put("core", "dos-core")
    s.put("engine-1", "sf-engine", "behind", "core", ring_m=0.6, clock_deg=45, sym="engine")
    s.put("engine-2", "sf-engine", "behind", "core", ring_m=0.6, clock_deg=225, sym="engine")
    s.around("wing", "sf-panel", "core", 2, start=90, along=0.7, L=3.6, R=0.5)
    s.put("module", "tks-module", "port", "core", point="node-up", flip=True, L=12.2)
    return s


def base_jamestown():
    b = Base("jamestown", "Jamestown", "site", 1994, "The first Moon base, landed by itself on the rim of Shackleton crater in October 1973 for a crew of three. It grew with every Sea Dragon: a second reactor, workshops and garages by 1983, a town that builds Mars ships by 1994.", 60, day="1973-10-12", cover=1.0)
    b.room("first", "room-bay-end", 0, 0, 0, why="the single module that landed by itself")
    b.room("first-lock", "room-airlock", 0, -3, 0, paint=GREY)
    b.stand("sun-1", "solar-table", 5, 1, 2.0)
    b.stand("sun-2", "solar-table", 7, 1, 2.0)
    b.on("1978-06-01")
    b.room("command", "room-command", 0, 2, 0, OCHRE, why="the first big expansion, once Sea Dragon flew in 1977")
    b.room("quarters", "room-quarters", -3, 2, 90)
    b.room("way-north", "room-passage-3", 1, 5)
    b.room("reactor-1", "room-reactor", 14, 12, 0, GREY)
    b.room("garage", "room-garage", 3, 2, 270, OCHRE)
    b.on("1981-06-01")
    b.room("mess", "room-mess", -2, 5, 0, why="the second expansion, done by 1983")
    b.room("medbay", "room-medbay", -4, 5)
    b.room("lab", "room-lab", 2, 5, 0)
    b.room("workshop", "room-workshop", 5, 5, 270, OCHRE)
    b.room("plant", "room-plant", 2, 8, 0, GREY)
    b.room("comms", "room-comms", -4, 8, 0, GREY)
    b.on("1983-09-01")
    b.room("reactor-2", "room-reactor", 18, 12, 0, GREY, why="its fuel came on Sea Dragon 16 in August 1983")
    b.on("1986-06-01")
    b.room("spine", "room-passage-4", 1, 8)
    b.room("greenhouse", "room-greenhouse", -2, 9, 0)
    b.room("quarters-2", "room-quarters", 4, 8, 270)
    b.room("quarters-3", "room-quarters", 2, 11, 0)
    b.on("1992-06-01")
    b.room("hall", "room-hall-3x4", -1, 13, 0, OCHRE, why="mines, works and an engine test stand by 1992 to 1994")
    b.room("works", "room-workshop", 5, 11, 270, OCHRE)
    b.room("stores-1", "room-stores", 2, 14)
    b.room("stores-2", "room-stores", 4, 14)
    b.room("garage-2", "room-garage", -4, 13, 90, OCHRE)
    b.room("power", "room-power", 22, 12, 0, GREY)
    b.stand("water-1", "tank-round", 10, 6, 5.0, fuel="water", L=5.0, R=2.5, paint=WHITE)
    b.stand("water-2", "tank-round", 12, 6, 5.0, fuel="water", L=5.0, R=2.5, paint=WHITE)
    b.stand("propellant", "tank-round", 11, 8, 5.0, fuel="hydrogen-oxygen", L=5.0, R=2.5, paint=BLUE)
    for i in range(6):
        b.stand(f"field-{i + 1}", "solar-table", -10 - 2 * (i % 3), 3 + 5 * (i // 3), 2.0)
    return b


def base_zvezda():
    b = Base("zvezda", "Zvezda", "site", 1983, "The Soviet Moon base, eight miles from Jamestown, first manned in 1974 and enlarged in 1980: drums in a row under a bank of soil.", 24, day="1974-08-15", style="drum", cover=1.5)
    b.room("first", "room-bay-end", 0, 0, 0, SOVIET)
    b.room("lock", "room-airlock", 0, -3, 0, GREY)
    b.stand("sun-1", "solar-table", -4, 0, 2.0)
    b.on("1980-10-07")
    b.room("way", "room-passage-4", 0, 2, 0, SOVIET, why="enlarged in October 1980")
    b.room("command", "room-command", 1, 2, 0, RED)
    b.room("quarters-1", "room-quarters", -3, 3, 90, SOVIET)
    b.room("mess", "room-mess", 0, 6, 0, SOVIET)
    b.room("lab", "room-lab", -3, 6, 90, SOVIET)
    b.room("garage", "room-garage", 4, 2, 270, GREY)
    b.room("comms", "room-comms", 3, 6, 0, GREY)
    b.room("reactor", "room-reactor", 10, 10, 0, GREY)
    b.on("1988-06-01")
    b.room("plant", "room-plant", 3, 8, 0, GREY, why="ours: helium-3 mining with Kuragin from 1987")
    b.room("quarters-2", "room-quarters", 0, 10, 0, SOVIET)
    b.stand("tank", "tank-round", 8, 5, 5.0, fuel="water", L=5.0, R=2.5, paint=GREY)
    return b


def mine_bravo():
    b = Base("mine-357-bravo", "357/Bravo mine", "site", 1983, "The mining claim across Shackleton crater that the two sides nearly went to war over in 1983: a hut, a plant and the ore tanks.", 4, day="1983-05-21")
    b.room("hut", "room-bay-end", 0, 0, 0)
    b.room("lock", "room-airlock", 0, -3, 0, GREY)
    b.room("plant", "room-plant", 6, 0, 0, OCHRE)
    b.stand("ore-1", "tank-round", 10.5, 0.5, 4.0, fuel="water", L=4.0, R=2.0, paint=GREY)
    b.stand("ore-2", "tank-round", 10.5, 2.5, 4.0, fuel="water", L=4.0, R=2.0, paint=GREY)
    b.stand("sun-1", "solar-table", -4, 0, 2.0)
    b.stand("sun-2", "solar-table", -6, 0, 2.0)
    b.stand("mast", "truss", 4, 3, 12.0, L=12.0, R=0.3)
    return b


def china_base():
    b = Base("chinese-lunar-base", "Chinese lunar base", "site", 1987, "China's Moon base, opened in July 1987. The show says no more than that, so everything here is ours.", 12, day="1987-07-01", style="dome", cover=1.0)
    b.room("command", "room-command", 0, 0, 0, RED)
    b.room("lock", "room-airlock", 1, -3, 0, GREY)
    b.room("quarters", "room-quarters", -3, 0, 90)
    b.room("lab", "room-lab", 3, 0, 270)
    b.room("mess", "room-mess", 0, 3, 0)
    b.room("plant", "room-plant", 3, 3, 0, GREY)
    b.room("reactor", "room-reactor", 10, 8, 0, GREY)
    b.stand("sun-1", "solar-table", -6, 0, 2.0)
    b.stand("sun-2", "solar-table", -8, 0, 2.0)
    return b


def happy_valley():
    b = Base("happy-valley", "Happy Valley", "site", 2012, "The first base on Mars. It began in February 1995 as three modules round a hub, with a crew stranded beside it; eight nations made it a colony of hundreds by 1997, and five thousand live there by 2012, most of them below ground.", 5000, day="1995-02-18", cover=0.0)
    b.room("hub", "room-rotunda", 0, 0, 0, why="three modules round a hub: the first base, February 1995")
    b.room("module-1", "room-bay-end", -2, 0, 90)
    b.room("module-2", "room-bay-end", 3, 0, 270)
    b.room("module-3", "room-bay-end", 0, 3, 180)
    b.room("lock", "room-airlock", 1, -3, 0, GREY)
    b.stand("sun-1", "solar-table", -8, -3, 2.0)
    b.stand("sun-2", "solar-table", -10, -3, 2.0)
    b.stand("sun-3", "solar-table", -12, -3, 2.0)
    b.room("reactor-1", "room-reactor", 22, -8, 0, GREY)
    b.on("1997-06-01")
    b.room("spine-1", "room-passage-4", 2, 3, why="the seven-nation colony of 1997")
    b.room("command", "room-command", 3, 4, 270, OCHRE)
    b.room("quarters-1", "room-quarters", -1, 5, 90)
    b.room("mess", "room-mess", 0, 8, 0)
    b.room("lab", "room-lab", 3, 7, 270)
    b.room("medbay", "room-medbay", -2, 8)
    b.room("garage", "room-garage", 6, 4, 270, OCHRE)
    b.room("plant", "room-plant", 6, 7, 0, GREY)
    b.room("greenhouse-1", "room-greenhouse", 3, 10, 0)
    b.on("2002-06-01")
    b.room("helios-hall", "room-hall-3x4", -5, 8, 0, HELIOS, why="Helios's workers and the fuel works, by 2003")
    b.room("quarters-2", "room-quarters", -5, 12, 90, HELIOS)
    b.room("quarters-3", "room-quarters", -2, 12, 0, HELIOS)
    b.room("korea", "room-hall-3x3", -9, 9, 90, RED)
    b.room("workshop", "room-workshop", 6, 10, 270, OCHRE)
    b.room("stores-1", "room-stores", 9, 7)
    b.room("comms", "room-comms", 9, 4, 0, GREY)
    b.room("reactor-2", "room-reactor", 26, -8, 0, GREY)
    for i in range(3):
        b.stand(f"fuel-{i + 1}", "tank-round", 16 + 2.4 * i, 4, 6.4, fuel="methane-oxygen", L=6.4, R=3.2, paint=WHITE)
    b.leave("2004-06-01", "korea")
    b.on("2008-01-01")
    for i in range(6):
        # Great domes north of the old base; the show has several, their size and number are ours.
        b.stand(f"dome-{i + 1}", "base-dome", -9 + 10.5 * (i % 3), 23 + 11 * (i // 3), 16.0, L=16.0, R=16.0, paint="#A9C4B8")
    b.room("fusion", "room-fusion", 30, -8, 0, GREY)
    b.room("offices-helios", "room-hall-3x4", 6, 13, 0, HELIOS)
    b.room("offices-kuragin", "room-hall-3x4", 1, 15, 0, SOVIET)
    b.stand("shield-1", "armoured-hull", 13, 10, 9.0, L=9.0, R=6.0, paint=RED)
    b.stand("shield-2", "armoured-hull", 13, 14, 9.0, L=9.0, R=6.0, paint=RED)
    return b


def helios_1995():
    b = Base("helios-mars-base", "Helios Mars base", "site", 1995, "Helios's camp at the foot of Gagarin Ridge: landing pods joined up by the crew of Phoenix in February 1995, and gone under a landslide that spring.", 14, day="1995-02-20", style="inflatable")
    b.room("hub", "room-hall-3x3", 0, 0, 0, HELIOS)
    b.room("lock", "room-airlock", 1, -3, 0, GREY)
    b.room("beds", "room-bay-end", -2, 0, 90, HELIOS)
    b.room("stores", "room-bay-end", 3, 0, 270, HELIOS)
    b.room("lab", "room-lab", 0, 3, 180)
    b.stand("rig", "truss", 9, 6, 18.0, L=18.0, R=0.8, paint=OCHRE)
    b.stand("sun-1", "solar-table", -5, -2, 2.0)
    b.stand("sun-2", "solar-table", -7, -2, 2.0)
    return b


def chollima():
    b = Base("chollima", "Chollima base", "site", 2003, "North Korea's own base in Argyre, there by early 2004. The show gives it a name and a place; the layout is ours.", 20, day="2002-06-01", style="bunker", cover=1.0)
    b.room("command", "room-command", 0, 0, 0, RED)
    b.room("lock", "room-airlock", 1, -3, 0, GREY)
    b.room("quarters", "room-quarters", 3, 0, 270, GREY)
    b.room("mess", "room-mess", 0, 3, 0, GREY)
    b.room("greenhouse", "room-greenhouse", 3, 3, 0)
    b.room("plant", "room-plant", -2, 3, 0, GREY)
    b.room("reactor", "room-reactor", 12, 8, 0, GREY)
    return b


def isn_base():
    b = Base("isn-mars-base", "ISN Mars base", "site", 2008, "The base of the independent space nations, who broke with the M-6 in 2007 and set up near Happy Valley. The layout is ours.", 200, day="2008-06-01", style="printed", cover=0.6)
    b.room("command", "room-command", 0, 0, 0, OCHRE)
    b.room("lock", "room-airlock", 1, -3, 0, GREY)
    b.room("way", "room-passage-4", 1, 3)
    b.room("quarters-1", "room-quarters", -2, 3, 90)
    b.room("quarters-2", "room-quarters", 2, 3, 270)
    b.room("mess", "room-mess", 0, 7, 0)
    b.room("greenhouse-1", "room-greenhouse", -3, 7, 0)
    b.room("greenhouse-2", "room-greenhouse", 3, 7, 0)
    b.room("lab", "room-lab", 3, 0, 270)
    b.room("garage", "room-garage", -3, 0, 90, OCHRE)
    b.room("fusion", "room-fusion", 14, 6, 0, GREY)
    b.stand("dome", "base-dome", 1.5, 20, 12.0, L=12.0, R=12.0, paint="#A9C4B8")
    return b


def korolev():
    b = Base("korolev-outpost-one", "Korolev Outpost One", "site", 2011, "The lonely outpost on the rim of Korolev crater, looking down on its lake of ice, there by 2012 for those who hunt for life. The layout is ours.", 6, day="2010-06-01", style="prefab")
    b.room("hall", "room-hall-3x3", 0, 0, 0)
    b.room("lock", "room-airlock", 1, -3, 0, GREY)
    b.room("lab", "room-lab", 3, 0, 270)
    b.room("beds", "room-bay-end", -2, 0, 90)
    b.room("stores", "room-stores", 0, 3, 0, GREY)
    b.room("reactor", "room-reactor", 10, 6, 0, GREY)
    b.stand("rig", "truss", -6, 6, 24.0, L=24.0, R=0.9, paint=OCHRE)
    return b


def elevator():
    s = Build("mars-space-elevator", "Mars space elevator works", "site", 2008, "The foot of the elevator Kuragin won the contract for in 2008, still being built in 2012: its anchor, the first of the tower and the works round it. Where it stands is our guess.", 300, fuels=(), day="2008-09-01")
    s.put("slab", "slab", L=2.0, R=60.0, paint="#6B5A4C")
    s.around("tank", "tank-round", "slab", 4, start=45, place="front", ring_m=42.0, fuel="water", L=10.0, R=5.0, paint=GREY)
    s.around("hall", "habitat-10m", "slab", 3, start=0, place="front", ring_m=30.0, L=12.0, R=6.0, paint=SOVIET)
    s.on("2010-06-01")
    s.put("anchor", "elevator-anchor", "front", "slab", paint=GREY)
    s.around("crane", "truss", "slab", 2, start=100, place="front", ring_m=20.0, L=70.0, R=1.2, paint=OCHRE)
    return s


def goldilocks():
    """The asteroid and the mine on it, laid out by rock.mjs: one thing that grew, so one file for both of its names."""
    s = Build("goldilocks", "Goldilocks (2003LC)", "station", 2003, "The asteroid the whole of season four is about: 1.1 km of iridium-rich rock, turned aside into orbit round Mars in October 2003. The show gives its length; its shape is one of the app's own generated asteroids.", fuels=())
    for e in json.loads((HERE / "goldilocks.json").read_text(encoding="utf-8"))["elements"]:
        first, *later = [(p["from"], {"key": e["key"], "part": e["part"], **{k: v for k, v in p.items() if k != "from"}}) for p in e["placements"]]
        s.rows.append(first)
        s.moves[e["key"]] = later
        s.notes[e["key"]] = e["why"]
    return s


# --- the pack -------------------------------------------------------------------------------------------------------

def dump(doc):
    """Indented, but each part's form on a line of its own: they are long lists of numbers."""
    forms = []

    def hide(v):
        if isinstance(v, dict):
            if "form" in v and isinstance(v["form"], dict):
                forms.append(json.dumps(v["form"], ensure_ascii=False, separators=(",", ":")))
                v = {**v, "form": f"@form{len(forms) - 1}@"}
            return {k: hide(x) for k, x in v.items()}
        return [hide(x) for x in v] if isinstance(v, list) else v

    text = json.dumps(hide(doc), indent=1, ensure_ascii=False) + "\n"
    return re.sub(r'"@form(\d+)@"', lambda m: forms[int(m[1])], text)


def launchers():
    """The real rockets on their pads, laid out by stacks.mjs from the Spaceflight history parts pack."""
    return [{"id": f"{NS}.{s['id']}", "name": s["name"], "class": "ship", "year": s["year"],
             "about": f"A real {s['name'].split(' with ')[0].split(' on its')[0]}, from the stages and engines in the Spaceflight history parts pack, as it stands on its pad.",
             "made": {"build": {"format": "sse.build/1", "name": s["name"], "running_lights": 0, "parts": s["parts"]}}}
            for s in json.loads((HERE / "rocket-stacks.json").read_text(encoding="utf-8"))]


def groups():
    def thing(design, name, east=0.0, north=0.0, **k):
        return {"design": design if design in ("landing-pad", "light-tower") else f"{NS}.{design}", "name": name, "east_m": east, "north_m": north, **k}

    return [
        {"id": f"{NS}.jamestown-1983-site", "name": "Jamestown, 1983", "about": "The base in its second decade, a pad and a lander beside it, and a light over the track",
         "things": [thing("jamestown-1983", "Jamestown"), thing("landing-pad", "pad", 150.0, -110.0), thing("lsam", "LSAM", 150.0, -110.0), thing("light-tower", "track light", 75.0, -60.0)]},
        {"id": f"{NS}.zvezda-1983-site", "name": "Zvezda, 1983", "about": "The Soviet base with a pad of its own", "things": [thing("zvezda-1983", "Zvezda"), thing("landing-pad", "pad", -120.0, -90.0), thing("light-tower", "pad light", -95.0, -70.0)]},
        {"id": f"{NS}.happy-valley-1995-site", "name": "Happy Valley, 1995", "about": "The first base on Mars, with Sojourner 1 stranded beside it", "things": [thing("happy-valley-1995", "Happy Valley"), thing("sojourner-1994", "Sojourner 1", 160.0, 120.0)]},
        {"id": f"{NS}.happy-valley-2003-site", "name": "Happy Valley, 2003", "about": "The colony, two of its six Hopper pads, and the old ship", "things": [
            thing("happy-valley-2003", "Happy Valley"), thing("landing-pad", "pad 1", -190.0, -120.0), thing("landing-pad", "pad 2", -190.0, -180.0), thing("hopper", "Hopper", -190.0, -120.0), thing("light-tower", "pad light", -160.0, -150.0), thing("sojourner-1994", "Sojourner 1", 160.0, 220.0)]},
    ]


def build():
    sizes()
    ship_1 = ranger("ranger-1", "Ranger-1", "Built by Helios and the M-7 to catch asteroids: four long arms ahead to hold a rock and plasma engines behind to push it. Its first catch, Kronos, went wrong in March 2003 and killed two.", False)
    ship_2 = ranger("ranger-2", "Ranger-2", "The second Ranger, with ion engines, which went out for Goldilocks in October 2003. The show has it turn a rock a kilometre long; ours is an honest ion ship, and could not.", True)
    single = [lsam(), sea_dragon(), pathfinder(), third_shuttle(), polaris_plane(), venera_7(), moonlab(), telescope(), msam(), sojourner_later(), mars_94(), korean_lander(), hyperion(), hermes(), unity(), hopper(), ship_1, ship_2, bradford(), landing_shuttle(), kosmos_1(), outer_probe(), soviet_mir()]
    grew = [phoenix(), space_port(), base_jamestown(), base_zvezda(), mine_bravo(), china_base(), happy_valley(), helios_1995(), chollima(), isn_base(), korolev(), elevator(), goldilocks(), sojourner()]
    for s in single + [g for g in grew if g.cls != "site"]:
        dress(s)
    designs = [s.design(states=BRADFORD_STATES if s.slug == "uss-bradford" else None) for s in single]
    hotel, port, james, zvezda, bravo, china, happy, helios, *others, rock, first_ship = grew
    hotel_as = ("The hotel as it opened in 1992: one wheel, 137 m across, turning about three and a half times a minute for nearly the weight of home, and solar panels 80 m long either side.")
    # The hotel gives 0.92 of home's weight (the show: Earth's); the
    # others give Mars's 0.38, which is ours: the show gives no figure we have found.
    home, mars = 0.92, 0.38
    designs += [
        hotel.design("polaris-hotel", "Polaris hotel", hotel_as, "1992-07-17", 1992, 40, turns=home), hotel.design("phoenix-1994", "Phoenix, 1994", day="1994-10-15", year=1994, turns=mars), hotel.design("phoenix-2012", "Phoenix station, 2012", year=2012, crew=200, turns=mars),
        port.design(turns=mars), james.design("jamestown-1973", "Jamestown, 1973", day="1973-10-12", year=1973, crew=3), james.design("jamestown-1983", "Jamestown, 1983", day="1983-09-01", year=1983, crew=30), james.design("jamestown-1994", "Jamestown, 1994"),
        zvezda.design("zvezda-1974", "Zvezda, 1974", day="1974-08-15", year=1974, crew=3), zvezda.design("zvezda-1983", "Zvezda, 1983", day="1983-09-01"), bravo.design(), china.design(),
        happy.design("happy-valley-1995", "Happy Valley, 1995", day="1995-02-18", year=1995, crew=10), happy.design("happy-valley-2003", "Happy Valley, 2003", day="2003-10-07", year=2003, crew=300), happy.design("happy-valley-2012", "Happy Valley, 2012"),
        helios.design(), *(s.design() for s in others), rock.design(day="2003-10-07"),
        rock.design("kuznetsov-station", "Kuznetsov Station", "The mining station on Goldilocks, named after the first person to set foot on an asteroid, as about eighty miners have it by 2012: a stepped shaft with lifts on trusses down it, homes, silos and crushers round its edge, and a reactor on a mast at the far end. The layout is ours.", year=2005, crew=80),
        first_ship.design("sojourner-1994", "Sojourner 1", "NASA's first Mars ship, put together at Jamestown and flown from the Moon: two K-32 nuclear engines, tanks round its spine, legs to land the whole ship, and square solar sails for a little push.", "1994-10-15", 1994, 8),
        first_ship.design("sojourner-titan", "Sojourner-T", "Sojourner 1 after seventeen years on the ground at Happy Valley, refitted for Titan: two plasma engines in place of the nuclear ones, drop tanks down its sides, and five people."),
    ]
    designs += launchers()
    files = {f"builds/{s.slug}.json": dump(s.assembly()) for s in grew}
    pack = {
        "format": "sse.pack/2", "id": NS, "version": VERSION, "kind": ["universe"], "kernel_range": "^0.1",
        "requires": [{"id": "sse.spaceflight-parts", "range": "^0.1"}, {"id": "sse.starship-parts", "range": "^0.1"}],
        "licence": "CC-BY-4.0",
        "provides": {"other": {
            "introduction": INTRODUCTION,
            "about": {
                "label": "For All Mankind: parts and craft", "title": "For All Mankind: parts and craft",
                "text": "An unofficial fan pack: the ships, stations and bases of the show as Shipyard models, from the lunar access module to Sojourner-T, and the few parts it invents. Most of it is built from the real rockets and craft in the Spaceflight history parts pack. "
                        "The names are the show's; the designs are ours and copy none of the show's own. Load it alone to fly them, or with the For All Mankind timeline pack to see each one appear on its date.",
                "fictional": True, "note": "Written by scripts/for-all-mankind/build_craft.py. Weights, pushes and tankfuls come from the parts and are ours: the show gives almost none.",
            },
            "notice": {"text": NOTICE},
            "credits": ["For All Mankind (Apple TV+, Sony Pictures Television; Ronald D. Moore, Matt Wolpert and Ben Nedivi): the names, and what each craft is for.",
                        "Dates and dimensions as collected by the For All Mankind Wiki, https://for-all-mankind.fandom.com (facts only; no text or pictures are copied).",
                        "Real craft and rocket stages: the Spaceflight history parts pack, from GCAT, Jonathan C. McDowell, CC BY 4.0."],
            "files": {"builds": "builds/"},
            "builds": {"assemblies": sorted(files)},
            "palette": {"parts": [*DEPOT_PARTS, *({**p, **({"form": tidy(OWN_FORMS[p["id"][len(NS) + 1:]]())} if p["id"][len(NS) + 1:] in OWN_FORMS else {})} for p in parts()), *DRESSED.values()]},
            "designs": [*designs, *DEPOT],
            "base_vehicles": working_vehicles.parked([*styled_vehicles.FOR_ALL_MANKIND, *flying_vehicles.FOR_ALL_MANKIND], f"{NS}."),
            "groups": groups(),
        }},
    }
    return {"pack.json": dump(pack), **files}


NOTICE = ("Unofficial and free, made by a fan for other fans. Not affiliated with, or endorsed by, Apple, Sony Pictures Television or anyone else who owns For All Mankind. The names belong to their owners. "
          "No pictures, text, logos or designs from the show are used: every model here is our own.")


def main():
    files = build()
    if "--check" in sys.argv:
        held = {p.relative_to(OUT).as_posix() for p in OUT.rglob("*.json")} if OUT.exists() else set()
        if held != set(files) or any((OUT / f).read_text(encoding="utf-8") != t for f, t in files.items()):
            raise SystemExit("stale: run python3 -I scripts/for-all-mankind/build_craft.py")
        return
    for f, t in files.items():
        (OUT / f).parent.mkdir(parents=True, exist_ok=True)
        (OUT / f).write_text(t, encoding="utf-8")


if __name__ == "__main__":
    main()
