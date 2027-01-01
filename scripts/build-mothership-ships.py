#!/usr/bin/env python3
"""The Mothership ships fan pack (`store-packs/mothership-ships/pack.json`): the ships of the Shipbreaker's Toolkit,
built from the Shipyard's own parts and the starship parts pack.

Unofficial and free. Lengths, crews, sleepers and what each ship carries are the book's; outlines follow its side views
as shapes. The book gives no weight, push or tankful, so those are worked out from the parts and are ours.

Usage: python3 -I scripts/build-mothership-ships.py [--check]
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "store-packs" / "mothership-ships" / "pack.json"
NS = "fan.mothership-ships"
VERSION = "0.1.4"
# How the pack introduces itself on the front page once it is added (Alex, 28 Dec 2026: every pack has at least an
# intro and a how to use). Checked by tests/ui/store-packs.test.ts.
INTRODUCTION = {
    "headline": "Mothership: ships, made compatible with physics",
    "what": "Nine ships, six small craft and an armoured carrier after the Shipbreaker's Toolkit, and The Metamorphosis, built from Shipyard parts. An unofficial fan pack.",
    "how": [
        "In the Shipyard, Example ships has every one of them. Open one to see its decks, drive and radiators.",
        "Change one to make your crew's own ship: it is built from the Starship parts pack.",
        "On the Edit desk, right-click a world and Put a ship or station here to place one.",
        "To drive the Comoco Sawtooth: land on a world, press Put something here on the Edit desk, pick it under Ground vehicles, then press Drive Comoco Sawtooth. The arrow keys drive, space brakes and Escape gets out.",
        "The jump drive and the gravity deck are fiction and say so. Everything else is weighed and summed."
    ]
}
YEAR = 2366

WHITE, GREY, DARK, STEEL, BLACK, FOIL, YELLOW, RUST = "#B4B1A6", "#7C807F", "#4A4E53", "#62676B", "radiator-black", "foil-gold", "#C99A2E", "#8C4A32"
DRIVE, TANK, NAVY, GREEN, RED = "#3E3F42", "#A09C90", "#3B4658", "#5B6658", "#A8352A"


class Ship:
    """A build recipe, added to one part at a time: each part names what it is clipped to and where."""

    def __init__(self, slug, name, about, crew, cargo_t=0.0, fuels=("hydrogen",), shield=None):
        self.slug, self.name, self.about, self.crew, self.cargo_t, self.fuels, self.shield = slug, name, about, crew, cargo_t, list(fuels), shield
        self.parts, self.last, self.looks = [], None, None
        self.look = {"plate": "armour-plate", "tiles": "armour-tiles", "bands": [], "number": None}

    def put(self, key, part, place="front", on=None, L=None, R=None, paint=None, **k):
        """`on` missing is the last part of the main line; front and behind of the main line move along it."""
        carrier = on or self.last
        row = {"key": key, "part": part, **({"on": carrier, "place": place} if self.parts else {})}
        if L is not None:
            row["length_m"] = L
        if R is not None:
            row["radius_m"] = R
        self.parts.append({**row, **k, **({"paint": paint} if paint else {})})
        if on is None and place == "front":
            self.last = key
        return key

    def around(self, key, part, on, n, start=0.0, place="hull", **k):
        for i in range(n):
            self.put(f"{key}-{i + 1}", part, place, on, clock_deg=round((start + 360.0 * i / n) % 360, 3), sym=key, **k)

    def spikes(self, on, n, L, out, flare, R=0.16, paint=STEEL):
        """The arms of a magnetic nozzle, spread outwards behind a drive."""
        for i in range(n):
            self.put(f"spike-{i + 1}", "nozzle-spike", "behind", on, L=L, R=R, ring_m=out, clock_deg=round(360.0 * i / n + 45, 3), lean_m=-flare, paint=paint, sym="spike")

    def vanes(self, on, n, chord, span, start=0.0, along=0.5, part="radiator-vane", paint=BLACK, key="vane", **k):
        self.around(key, part, on, n, start=start, along=along, L=chord, R=round(span / 200, 4), paint=paint, **k)

    def stores(self, inside, cores=0, flasks=1):
        """What the drives burn and what the jumps use up, stowed inside a part."""
        for i in range(flasks):
            self.put(f"flask-{i + 1}", "fusion-fuel-flask", "bay", inside, paint=TANK)
        for i in range(cores):
            self.put(f"core-{i + 1}", "jump-core", "bay", inside, paint=FOIL)

    def livery(self, bands=(), number=None, soot_m=None):
        """What is painted over its plate: bands (from, to, colour), a leading "!" on the colour for warning stripes,
        and its number (digits, along, up, how high, colour), metres from the stern and above the middle."""
        self.look["bands"] = [{"x": [a, b], "colour": c.lstrip("!"), **({"stripes": True} if c[0] == "!" else {})} for a, b, c in bands]
        if number:
            digits, x, z, high, colour = number
            self.look["number"] = {"digits": digits, "at": [x, z], "high_m": high, "colour": colour}
        if soot_m:
            self.look["soot_m"] = soot_m

    def heavy_plate(self):
        """Armour in plates two and a half times the size, so that they read on a ship of a hundred metres."""
        self.look["plate"] = "heavy-plate"
        return {"materials": [{"id": "heavy-plate", "name": "Heavy plate", "base": "armour-plate", "why": "the library's armour plate in bigger plates, for a big hull", "plating": {"panel_m": 3.0, "vary": 0.8, "seam_m": 0.05}}]}

    def design(self, slug=None, name=None, about=None):
        slug, name = slug or self.slug, name or self.name
        return {
            "format": "sse.design/1", "id": f"{NS}.{slug}", "name": name, "class": "ship", "about": about or self.about,
            "made": {"build": {"format": "sse.build/1", "name": name, "fuels": self.fuels, "crew": self.crew,
                               **({"cargo_t": self.cargo_t} if self.cargo_t else {}), **({"shield_g_cm2": self.shield} if self.shield else {}), **({"looks": self.looks} if self.looks else {}), "parts": self.parts}},
            "look": self.look, "year": YEAR, "fit_out": {"crew": self.crew, **({"shield_g_cm2": self.shield} if self.shield else {})},
        }


def raider():
    s = Ship("aava-s5", "Aava Industrial S5", "A raider: a crew drum, a long truss and a reactor nobody bothered to shield. The lander on the nose is how the crew arrives, "
             "usually uninvited. Eight berths, eight sleepers and room for whatever they take.", 8, 40.0)
    s.put("drive", "fusion-drive", L=8.0, R=2.6, paint=DRIVE)
    s.spikes("drive", 4, 8.0, 1.6, 2.6)
    s.put("reactor", "reactor-bare", L=4.0, R=2.0, paint=RUST)
    s.put("jump", "jump-drive-1", paint=STEEL)
    s.put("collar", "truss", L=6.0, R=1.3)
    s.vanes("collar", 4, 3.4, 9.5, along=0.6, part="radiator-panel")
    s.put("spine", "truss", L=19.0, R=1.3)
    s.put("tankframe", "truss", L=8.0, R=1.3)
    s.around("tank", "tank-4m", "tankframe", 4, start=45, L=7.0, R=1.9, fuel="hydrogen", paint=TANK)
    s.put("spine-2", "truss", L=4.0, R=1.3)
    s.put("life", "life-support", L=4.6, R=1.7, paint=GREY)
    s.put("lock", "airlock", "port", "life", point="port1", paint=YELLOW)
    s.put("cryo", "cryo-bay", L=2.6, R=2.0, paint=GREY)
    s.put("drum", "crew-deck", L=9.6, R=4.2, paint=WHITE)
    s.put("fin", "strut-plate", "hull", "drum", clock_deg=180, along=0.3, L=2.4, R=0.09, tip_m=-1.6, paint=DARK)
    s.put("fin-2", "strut-plate", "hull", "drum", clock_deg=0, along=0.75, L=1.6, R=0.06, tip_m=1.0, paint=DARK)
    s.put("dish", "dish", "hull", "drum", clock_deg=90, along=0.6, R=1.4, paint=WHITE)
    s.put("brow", "hull-section-fluted", L=2.2, R=3.4, ends=[1, 0.5], paint=GREY)
    s.put("nose-port", "airlock", L=1.8, R=1.0, paint=YELLOW)
    s.put("lander", "carried-dropship", paint=GREEN)
    s.stores("reactor", 2)
    return s


def grail(slug="sato-gs-grail-vi", name="Sato GS Grail VI", about=None, drum=NAVY):
    s = Ship(slug, name, about or "An executive transport: a private suite in the ball, the crew in a box slung under the neck, and a sleeper bay for the long part. "
             "Sixteen berths and sixteen sleepers, padded couches for the push, and no guns to speak of.", 16, 60.0)
    s.put("drive", "fusion-drive", L=7.4, R=2.9, paint=DRIVE)
    s.spikes("drive", 6, 7.4, 1.5, 0.8, R=0.13)
    s.put("shoulder", "hull-section", L=1.6, R=3.0, ends=[1, 0.9], paint=DARK)
    s.put("cone", "hull-section", L=21.0, R=5.0, ends=[0.6, 1], paint=drum)
    s.put("tank", "tank-10m", "bay", "cone", L=20.0, R=3.0, fuel="hydrogen", paint=TANK)
    s.vanes("tank", 4, 7.0, 8.0, start=45, along=0.25)
    s.put("gap", "hull-section", L=1.0, R=2.2, paint=DARK)
    s.put("jacket", "hull-section", L=6.4, R=4.9, paint=DARK)
    s.put("jump", "jump-drive-2", "bay", "jacket", paint=STEEL)
    s.put("reactor", "reactor-shielded", L=5.6, R=2.8, paint=GREY)
    s.put("cryo", "cryo-bay", L=6.6, R=2.3, paint=GREY)
    s.put("ball", "crew-sphere", L=15.4, R=7.6, paint=WHITE)
    s.put("life", "life-support", L=7.2, R=1.8, paint=GREY)
    s.put("quarters", "crew-block", "port", "life", point="port3", turn_deg=45, L=7.2, R=5.0, paint=WHITE)
    s.put("lock", "airlock", "port", "life", point="port1", L=2.4, R=1.3, paint=YELLOW)
    s.put("bridge", "command-module", L=10.4, R=2.3, paint=WHITE)
    s.around("pod", "escape-pod", "ball", 4, start=45, along=0.12, out_m=-3.6, paint=RED)
    s.put("gun", "point-defence-laser", "hull", "gap", clock_deg=0, along=0.5)
    s.stores("reactor", 2)
    return s


def freighter():
    s = Ship("valecore-t9lc-platypus", "Valecore T9LC Platypus", "A bulk hauler: fifty containers in an eight-sided hold, with the crew stacked in a tower at the front and the bridge hung underneath "
             "where it can see the docks. Slow, plain and everywhere.", 12, 1000.0)
    s.put("drive", "fusion-drive", L=15.0, R=3.4, paint=DRIVE)
    s.spikes("drive", 4, 17.0, 2.0, 6.0, R=0.22)
    s.put("radframe", "tank-4m", L=17.6, R=2.6, fuel="hydrogen", paint=TANK)
    s.vanes("radframe", 4, 17.0, 18.0, start=0, part="radiator-panel")
    s.put("casing", "hull-section-flat", L=11.0, R=4.9, paint=YELLOW)
    s.put("tank-main", "tank-10m", "bay", "casing", L=11.0, R=4.5, fuel="hydrogen", paint=TANK)
    s.put("reactor", "reactor-shielded", L=7.5, R=4.4, paint=GREY)
    s.put("cryo", "cryo-bay", L=6.6, R=2.4, paint=GREY)
    s.put("whip", "antenna-mast", "port", "cryo", point="port3", L=14.0, R=0.2, paint=STEEL)
    s.put("hold", "cargo-hold", L=35.0, R=4.9, paint=YELLOW)
    s.put("jump", "jump-drive-1", "bay", "hold")
    s.put("dorsal", "one-way-lander", "hull", "hold", clock_deg=0, along=0.75, paint=WHITE)
    s.around("tank", "tank-4m", "hold", 2, start=45, along=0.45, L=17.0, R=1.5, fuel="hydrogen", paint=TANK)
    s.parts[-1]["clock_deg"] = 315.0
    s.put("joint", "side-hub", L=6.6, R=2.6, paint=GREY)
    s.put("tower-top", "crew-deck-eight", "port", "joint", point="port1", L=3.4, R=3.4, turn_deg=22.5, paint=WHITE)
    s.put("tower", "crew-deck-eight", "port", "joint", point="port3", L=11.0, R=3.4, turn_deg=22.5, paint=WHITE)
    s.put("lock", "airlock", "front", "tower-top", paint=YELLOW)
    s.put("lock-2", "airlock", "port", "tower", point="port1", paint=YELLOW)
    s.put("saddle", "side-hub", "front", "tower", L=1.0, R=2.4, paint=GREY)
    s.put("bridge", "command-module", "hull", "hold", clock_deg=180, along=1.0, out_m=6.6, L=17.0, R=2.7, paint=WHITE)
    s.put("bridge-tail", "life-support", "behind", "bridge", L=9.0, R=2.5, paint=GREY)
    s.stores("reactor", 2)
    return s


def patrol():
    s = Ship("arma-type-19", "Arma Type-19", "A patrol craft: a long armoured needle with autocannon at the tip, and no jump drive, because it is meant to stay and watch. Twelve awake and "
             "twenty-four asleep, with a boarding skiff slung aft.", 12, 160.0, shield=20.0)
    s.put("block", "hull-section-flat", L=8.0, R=7.4, paint=STEEL)
    s.put("drive", "fusion-drive", "bay", "block", L=8.0, R=4.4, paint=DRIVE)
    s.put("mount", "hull-section", L=9.0, R=4.2, ends=[0.7, 1], paint=DARK)
    s.put("reactor", "reactor-shielded", L=7.6, R=4.8, paint=GREY)
    s.put("tank-aft", "tank-10m", L=9.0, R=5.0, fuel="hydrogen", paint=TANK)
    s.put("spine", "truss", L=8.0, R=2.6)
    s.around("tank", "tank-4m", "spine", 4, start=45, L=7.6, R=1.7, fuel="hydrogen", paint=TANK)
    s.put("cowl", "hull-section", L=15.4, R=6.1, ends=[0.8, 1], paint=GREEN)
    s.put("tank-main", "tank-10m", "bay", "cowl", L=15.0, R=5.0, fuel="hydrogen", paint=TANK)
    s.put("finroot", "hull-section-flat", L=6.0, R=5.4, paint=DARK)
    s.vanes("finroot", 2, 6.0, 24.0)
    s.vanes("finroot", 2, 6.0, 17.0, start=90, key="side-vane")
    s.put("cryo", "cryo-bay", L=7.6, R=4.4, paint=GREY)
    s.put("top", "crew-block", "port", "cryo", point="port1", turn_deg=45, L=2.6, R=5.0, paint=GREEN)
    s.put("decks", "crew-deck-eight", L=17.0, R=5.1, paint=GREEN)
    s.around("box", "container-stack", "decks", 2, start=165, along=0.65, paint=RUST)
    s.parts[-1]["clock_deg"] = 195.0
    s.put("mast", "antenna-mast", "port", "decks", point="port1", L=11.0, R=0.2, paint=STEEL)
    s.put("skiff", "carried-skiff", "hull", "decks", clock_deg=90, along=0.4, paint=GREY)
    s.put("bridge", "command-block", L=7.0, R=5.1, paint=GREEN)
    s.put("needle", "armoured-hull", L=29.0, R=5.2, ends=[1, 0.36], paint=GREEN)
    s.put("tip", "hull-section-flat", L=4.0, R=1.8, ends=[1, 0.7], paint=DARK)
    s.around("cannon", "autocannon", "tip", 2, start=90, along=0.9, paint=STEEL)
    s.put("aim", "targeting-sensor", "hull", "needle", clock_deg=0, along=0.86, out_m=-2.95)
    s.around("pod", "escape-pod", "decks", 3, start=60, along=0.12, paint=RED)
    s.stores("reactor")
    return s


def cutter():
    s = Ship("sebaco-ras-62", "Sebaco RAS-62", "A salvage cutter: a hundred metres of truss with tools hung off it. The crew drum rides alongside, two work pods sit in an open hangar, and the laser "
             "is for cutting, officially.", 8, 160.0)
    s.put("drive", "fusion-drive", L=10.0, R=3.2, paint=DRIVE)
    s.spikes("drive", 6, 12.0, 1.8, 2.0)
    s.put("throat", "hull-section", L=8.0, R=3.2, ends=[0.8, 1], paint=DARK)
    s.put("reactor", "reactor-bare", L=5.6, R=2.6, paint=RUST)
    s.vanes("reactor", 4, 6.2, 9.6, start=0, part="radiator-panel")
    s.put("spine", "truss", L=91.4, R=2.4)
    s.put("jump", "jump-drive-1", "bay", "spine")
    s.around("box", "container-stack", "spine", 4, along=0.12, paint=RUST)
    s.around("box-outer", "container-stack", "spine", 4, along=0.12, out_m=5.0, paint=YELLOW)
    s.put("tank", "tank-4m", "hull", "spine", clock_deg=180, along=0.38, L=25.6, R=1.6, fuel="hydrogen", paint=TANK)
    s.around("tank-side", "tank-4m", "spine", 2, start=90, along=0.38, L=22.0, R=1.5, fuel="hydrogen", paint=TANK)
    s.put("whip", "antenna-mast", "hull", "spine", clock_deg=60, along=0.25, L=7.0, R=0.16, paint=STEEL)
    s.put("hangar", "hangar", "hull", "spine", clock_deg=0, along=0.5, L=12.0, R=2.8, paint=GREY)
    s.around("workpod", "carried-work-pod", "hangar", 1, place="bay", paint=YELLOW)
    s.put("workpod-2", "carried-work-pod", "front", "workpod-1", paint=YELLOW)
    s.put("shop", "machine-shop", "hull", "spine", clock_deg=90, along=0.68, L=8.0, R=2.4, paint=GREY)
    s.put("med", "medbay", "hull", "spine", clock_deg=270, along=0.86, L=5.0, R=2.2, paint=WHITE)
    s.put("cryo", "cryo-bay", "hull", "spine", clock_deg=0, along=0.86, L=6.6, R=2.4, paint=WHITE)
    s.put("lock", "airlock", "behind", "cryo", paint=YELLOW)
    s.put("drum", "crew-deck", "hull", "spine", clock_deg=180, along=0.84, L=21.0, R=3.2, paint=WHITE)
    for i in range(3):
        s.put(f"stripe-{i + 1}", "hull-section", "hull", "drum", clock_deg=0, along=0.2 + 0.3 * i, out_m=-6.5, L=1.6, R=3.3, paint=RED)
    s.put("life", "life-support", "front", "drum", L=6.0, R=1.9, paint=GREY)
    s.put("yoke", "side-hub", L=3.0, R=2.2, paint=GREY)
    s.put("bridge", "command-block", L=10.0, R=5.6, paint=YELLOW)
    s.put("laser", "laser-cannon", "hull", "bridge", clock_deg=0, along=0.7, paint=STEEL)
    s.put("pod", "one-way-lander", "hull", "bridge", clock_deg=90, along=0.4, paint=RED)
    s.stores("yoke", 2)
    return s


def corvette():
    s = Ship("gauss-fac-grendel", "Gauss FAC-Grendel", "A corvette: sixty crew behind slab armour, with fighters, a dropship and missiles, and the biggest radiators in the yard to pay for it all.",
             60, 200.0, shield=40.0)
    s.put("block", "hull-section-flat", L=10.0, R=6.6, paint=STEEL)
    s.put("drive", "fusion-drive", "bay", "block", L=10.0, R=5.4, paint=DRIVE)
    s.put("neck", "fusion-drive", L=6.0, R=4.6, paint=DRIVE)
    s.put("radroot", "reactor-shielded", L=10.0, R=5.0, paint=DARK)
    s.vanes("radroot", 2, 9.8, 45.0, part="radiator-panel")
    s.put("jump-case", "hull-section-flat", L=4.0, R=6.4, paint=GREY)
    s.put("jump", "jump-drive-1", "bay", "jump-case")
    s.put("tank-case", "armoured-hull", L=20.0, R=8.2, ends=[0.86, 1], paint=GREY)
    s.put("tank", "tank-10m", "bay", "tank-case", L=20.0, R=6.4, fuel="hydrogen", paint=TANK)
    s.put("hangar", "hangar-closed", L=22.0, R=8.2, paint=GREY)
    s.put("dropship", "carried-dropship", "bay", "hangar", paint=GREEN)
    s.around("fighter", "carried-fighter", "dropship", 2, start=40, out_m=1.05, paint=STEEL)  # over its shoulders, clear of its fins
    s.parts[-1]["clock_deg"] = 320.0
    s.put("armour", "armoured-hull", L=33.0, R=8.2, ends=[1, 0.76], paint=GREY)
    s.put("decks", "crew-deck-eight", "bay", "armour", L=20.0, R=5.8, paint=GREY)
    s.put("cryo", "cryo-bay", "behind", "decks", L=6.0, R=6.6, paint=GREY)
    s.put("med", "medbay", "front", "decks", L=6.0, R=5.0, paint=GREY)
    s.put("bow", "armoured-hull", L=26.5, R=6.1, ends=[1, 0.66], paint=GREY)
    s.put("chin", "hull-section-flat", L=4.0, R=2.6, ends=[1, 0.8], paint=DARK)
    s.put("command", "command-block", "hull", "hangar", clock_deg=180, along=0.8, L=9.0, R=3.2, out_m=-0.6, paint=GREY)
    s.put("keel", "truss", "hull", "bow", clock_deg=180, along=0.1, L=48.0, R=1.2, lean_m=-1.1, lean_nose_m=2.1, paint=STEEL)
    s.around("missile", "missile-launcher-light", "hangar", 1, start=30, along=0.3, paint=STEEL)
    s.put("cannon", "autocannon", "hull", "bow", clock_deg=0, along=0.8, out_m=-1.4, paint=STEEL)
    s.put("fin", "strut-plate", "hull", "chin", clock_deg=0, along=0.4, L=3.0, R=0.12, tip_m=1.5, paint=GREY)
    s.put("mast", "antenna-mast", "port", "hangar", point="port1", L=12.0, R=0.22, paint=STEEL)
    s.around("pod", "escape-pod", "hangar", 14, start=12, along=0.94, paint=RED)
    s.around("pods", "escape-pod", "hangar", 1, start=0, along=0.06, paint=RED)
    s.put("scan", "deep-space-scanner", "hull", "hangar", clock_deg=0, along=0.55, paint=DARK)
    s.stores("radroot", 2)
    return s


def liner():
    s = Ship("bas-lehman-contessa", "BAS-Lehman Contessa", "A jumpliner: first class rides in the ring, everybody else sleeps in the drums at the back, on the far side of a very long corridor. A hundred crew, "
             "five hundred sleepers and fifty escape pods, if you do the sum.", 100, 300.0)
    s.put("drive", "fusion-drive", L=10.0, R=3.6, paint=DRIVE)
    s.spikes("drive", 4, 16.0, 2.4, 5.0, R=0.24)
    s.put("throat", "hull-section", L=4.0, R=3.4, ends=[1, 0.8], paint=DARK)
    s.put("umbrella", "umbrella-shield", L=4.0, R=14.0, paint=WHITE)
    s.put("radroot", "reactor-shielded", L=7.0, R=3.4, paint=GREY)
    s.vanes("radroot", 4, 6.0, 12.0, start=45, part="radiator-panel")
    s.put("jump", "jump-drive-1", paint=STEEL)
    s.put("core", "tank-10m", L=25.0, R=4.0, fuel="hydrogen", paint=TANK)
    s.around("sleepers", "cryo-bay", "core", 6, L=24.0, R=3.4, paint=WHITE)
    s.put("shoulder", "hull-section-fluted", L=3.0, R=5.4, ends=[1, 0.4], paint=GREY)
    s.put("corridor", "tunnel", L=20.0, R=1.6, paint=GREY)
    s.put("porters", "machine-shop", L=8.0, R=2.6, paint=GREY)
    s.put("corridor-2", "tunnel", L=17.0, R=1.6, paint=GREY)
    s.put("hub", "ring-hub", L=4.0, R=3.0, paint=WHITE)
    for i in range(1, 9, 2):
        s.put(f"spoke-{i}", "spoke", "port", "hub", point=f"port{i}", L=12.4, R=0.9, paint=GREY, sym="spoke")
        s.put(f"ring-{i}", "ring-section", "port", f"spoke-{i}", point="tip", across=True, L=20.0, R=1.8, paint=WHITE, sym="ring")
    s.put("neck", "life-support", L=7.5, R=2.8, paint=GREY)
    s.put("decks", "crew-deck", L=22.6, R=5.8, paint=WHITE)
    s.put("lock", "airlock", "port", "decks", point="port3", L=2.4, R=1.6, paint=YELLOW)
    s.put("med", "medbay", L=1.6, R=3.6, paint=GREY)
    s.put("bridge", "command-block", L=8.0, R=5.0, paint=NAVY)
    s.around("defence", "point-defence-laser", "decks", 4, start=45, along=0.1)
    s.around("pod", "escape-pod", "decks", 25, along=0.32, paint=RED)
    s.around("pod-aft", "escape-pod", "decks", 25, along=0.68, paint=RED)
    s.stores("radroot", 2)
    return s


def troopship():
    s = Ship("tannhauser-hosho", "Tannhäuser Hōshō", "A troopship: four hundred marines asleep in the trusswork, a hundred pods to throw them out of, and a hangar on each side for whatever is left to say. "
             "Forty-eight crew do all of the staying awake.", 48, 900.0, shield=30.0)
    s.put("drive", "fusion-drive", L=22.0, R=5.6, paint=DRIVE)
    s.spikes("drive", 6, 14.0, 3.2, 2.0, R=0.3)
    s.put("reactor", "reactor-shielded", L=12.0, R=4.6, paint=GREY)
    s.put("jump", "jump-drive-3", paint=STEEL)
    s.put("spine", "truss", L=58.0, R=4.6)
    s.vanes("spine", 2, 54.0, 13.4, start=90, part="radiator-panel")
    for key, along in (("tank", 0.28), ("tank-fore", 0.76)):
        s.around(key, "tank-10m", "spine", 2, along=along, out_m=-1.2, L=26.0, R=3.6, fuel="hydrogen", paint=TANK)
    s.put("utility", "machine-shop", L=12.0, R=8.6, paint=GREEN)
    s.put("hangar", "hangar", L=20.0, R=8.0, paint=STEEL)
    s.put("dropship", "carried-dropship", "bay", "hangar", paint=GREEN)
    s.put("dropship-belly", "carried-dropship", "hull", "hangar", clock_deg=180, along=0.5, paint=GREEN)
    s.around("dropship-side", "carried-dropship", "hangar", 2, start=90, along=0.5, out_m=2.1, paint=GREEN)
    s.put("cargo", "cargo-hold", L=13.0, R=8.6, paint=YELLOW)
    s.put("wing-bay", "hangar-closed", L=22.0, R=6.4, paint=GREEN)
    s.put("fighter-1", "carried-fighter", "bay", "wing-bay", paint=STEEL)
    s.around("fighter-side", "carried-fighter", "fighter-1", 3, start=0, paint=STEEL)
    # Seven sleeper decks in open trusswork, each with its ring of drop pods.
    for i in range(7):
        s.put(f"sleep-{i + 1}", "cryo-bay", L=6.4, R=4.4, paint=GREY)
        s.around(f"drop-{i + 1}", "drop-pod", f"sleep-{i + 1}", 8, start=22.5, out_m=0.3, paint=STEEL)
        s.put(f"frame-{i + 1}", "frame-six", L=1.2, R=5.2, paint=STEEL)
    s.put("decks", "crew-deck-eight", L=8.0, R=6.4, paint=GREEN)
    s.put("bridge", "command-block", L=15.0, R=7.2, paint=GREEN)
    s.put("prow", "armoured-hull", L=5.0, R=6.4, ends=[1, 0.7], paint=GREEN)
    s.put("missile", "missile-launcher-light", "hull", "bridge", clock_deg=0, along=0.6, paint=STEEL)
    s.around("cannon", "autocannon", "bridge", 2, start=90, along=0.8, paint=STEEL)
    s.put("mast", "antenna-mast", "hull", "wing-bay", clock_deg=150, along=0.7, L=16.0, R=0.26, paint=STEEL)
    s.around("pod", "escape-pod", "bridge", 12, along=0.15, paint=RED)
    s.stores("reactor", 4)
    return s


def paragon():
    s = Ship("northstar-paragon", "Northstar Paragon", "An exploration vessel: a ball the size of a town square, four sails to shed its heat, and enough fuel to come home twice. Forty-eight crew, two "
             "hundred sleepers, and a laboratory for the things they should have left alone.", 48, 1600.0, shield=20.0)
    s.put("drive", "fusion-drive", L=16.0, R=4.6, paint=DRIVE)
    s.spikes("drive", 8, 42.0, 1.6, 16.0, R=0.22)
    s.put("reactor", "reactor-shielded", L=10.0, R=3.6, paint=GREY)
    s.put("jump", "jump-drive-4", paint=STEEL)
    s.put("spine", "truss", L=112.0, R=3.2)
    for i in range(5):
        s.around(f"tank-{i + 1}", "tank-10m", "spine", 4, start=0, along=round(0.12 + 0.19 * i, 3), out_m=-0.9, L=20.0, R=round(2.2 + 0.7 * i, 2), fuel="hydrogen", paint=TANK)
    s.vanes("spine", 4, 108.0, 14.5, start=45, along=0.5, part="radiator-sail", key="sail", tip_m=-20.0)
    s.put("hold", "cargo-hold", L=12.0, R=4.6, paint=YELLOW)
    s.put("labs", "science-lab", L=10.0, R=4.2, paint=WHITE)
    s.put("cryo", "cryo-bay", L=14.0, R=5.0, paint=GREY)
    for i in range(4):
        s.put(f"whisker-{i + 1}", "nozzle-spike", "behind", "cryo", L=60.0, R=0.16, ring_m=5.2, clock_deg=45.0 + 90 * i, lean_m=-22.0, paint=STEEL, sym="whisker")
    s.put("med", "medbay", L=4.0, R=3.4, paint=WHITE)
    s.put("lock", "airlock", "port", "med", point="port3", L=3.0, R=1.8, paint=YELLOW)
    s.put("ball", "crew-sphere", L=33.0, R=16.5, paint=WHITE)
    s.around("dropship", "carried-dropship", "hold", 2, start=90, out_m=2.1, paint=GREY)
    s.put("laser", "laser-cannon", "hull", "ball", clock_deg=0, along=0.5, paint=STEEL)
    s.around("defence", "point-defence-laser", "ball", 4, start=45, along=0.5)
    s.around("scan", "deep-space-scanner", "labs", 2, start=0, along=0.5, paint=DARK)
    s.around("pod", "escape-pod", "ball", 12, start=15, along=0.42, paint=RED)
    s.stores("reactor", 6, 2)
    return s


FUEL = "methane-oxygen"


def small():
    k = Ship("boarding-skiff", "Boarding skiff", "A pipe with a lock at the front and twelve people in it. Good for a week, if nobody argues.", 12, 1.0, fuels=(FUEL,))
    k.put("engine", "lander-engine", paint=DRIVE)
    k.put("tank", "tank-2m", L=4.4, R=1.5, fuel=FUEL, paint=TANK)
    k.put("cabin", "crew-deck-six", L=7.0, R=1.6, paint=GREY)
    k.put("nose", "hull-section-six", L=1.2, R=1.6, ends=[1, 0.7], paint=DARK)
    k.put("ram", "airlock", L=1.3, R=1.0, paint="hazard-stripes")
    k.around("jet", "thruster-block", "cabin", 4, start=45, along=0.9, L=0.8, R=0.3, out_m=-0.35, paint=STEEL)

    f = Ship("fighter", "Fighter", "Two seats, a railgun and a sail on a long line to throw away the heat. The hull is 35 m; with the sail out it is 127.", 2, 0.5, fuels=(FUEL,))
    f.put("engine", "lander-engine", paint=DRIVE)
    f.put("tank", "tank-4m", L=13.0, R=1.7, fuel=FUEL, paint=DARK)
    f.around("engine-side", "lander-engine", "tank", 2, start=90, place="behind", ring_m=1.15, paint=DRIVE)
    f.put("reactor", "reactor-bare", L=2.4, R=1.2, paint=GREY)
    f.put("cabin", "command-module", L=6.0, R=1.5, paint=STEEL)
    f.put("nose", "armoured-hull", L=12.0, R=1.2, ends=[1, 0.25], paint=STEEL)
    f.put("gun", "railgun", "hull", "tank", clock_deg=180, along=1.0, paint=DARK)
    f.around("wing", "strut-plate", "tank", 2, start=90, along=0.3, L=5.0, R=0.12, tip_m=-3.0, paint=STEEL)
    f.put("line", "boom", "behind", "engine", ring_m=1.2, clock_deg=0.0, L=81.0)
    f.put("hitch", "hull-section", "behind", "line", L=1.0, R=0.4, paint=STEEL)
    f.vanes("hitch", 2, 20.0, 10.0, along=0.5, part="radiator-panel", key="sail")

    u = Ship("utility-pod", "Utility pod", "A window with arms. Two people fit in it, once they have agreed who drives; the laser cuts hull plate.", 2, 0.5, fuels=(FUEL,))
    u.put("engine", "small-thruster", paint=DRIVE)
    u.put("tank", "tank-2m", L=1.6, R=0.9, fuel=FUEL, paint=TANK)
    u.put("cabin", "crew-sphere", L=2.6, R=1.3, paint=YELLOW)
    for i, c in enumerate((100.0, 260.0)):
        u.put(f"arm-{i + 1}", "boom", "hull", "cabin", clock_deg=c, along=0.8, L=1.6, out_m=-0.45, sym="arm")
        u.put(f"hand-{i + 1}", "hull-section-six", "front", f"arm-{i + 1}", L=0.4, R=0.2, ends=[1, 0.4], paint=STEEL, sym="hand")
    u.put("cutter", "point-defence-laser", "hull", "cabin", clock_deg=180, along=0.6, out_m=-0.3, paint=STEEL)
    u.put("eye", "targeting-sensor", "hull", "cabin", clock_deg=0, along=0.5, out_m=-0.25)

    e = Ship("escape-pod", "Escape pod", "Two sleepers, a very small rocket, and forty years of patience.", 2, 0.0, fuels=(FUEL,))
    e.put("engine", "small-thruster", paint=DRIVE)
    e.put("tank", "tank-round", L=0.8, R=0.8, fuel=FUEL, paint=TANK)
    e.put("shield", "entry-shield", "behind", "tank", R=1.15, paint=DARK)
    e.put("cabin", "cryo-bay", L=1.4, R=1.1, paint=WHITE)
    e.put("cap", "hull-section", L=0.6, R=1.1, ends=[1, 0.4], paint=RED)

    h = Ship("heavy-drop-pod", "Heavy drop pod", "Twelve marines, standing. The pod knows one direction.", 12, 1.5, fuels=(FUEL,))
    h.put("shield", "entry-shield", R=2.0, paint=DARK)
    h.put("cabin", "crew-deck", L=3.9, R=1.7, paint=STEEL)
    h.put("cone", "hull-section", L=2.0, R=1.7, ends=[1, 0.5], paint=STEEL)
    h.around("tank", "tank-2m", "cabin", 4, start=45, along=0.55, L=2.0, R=0.42, fuel=FUEL, paint=TANK)
    for i in range(4):
        h.put(f"engine-{i + 1}", "small-thruster", "behind", f"tank-{i + 1}", paint=DRIVE, sym="engine")

    c = Ship("coffin-lander", "Coffin lander", "Four people down to a world, once. The name was the crews' idea.", 4, 0.5, fuels=(FUEL,))
    c.put("engine", "small-thruster", paint=DRIVE)
    c.put("tank", "tank-2m", L=1.0, R=1.3, fuel=FUEL, paint=TANK)
    c.put("shield", "entry-shield", "behind", "tank", R=1.5, paint=DARK)
    c.put("cabin", "crew-deck-six", L=2.6, R=1.4, paint=WHITE)
    c.put("cap", "hull-section-six", L=0.9, R=1.4, ends=[1, 0.45], paint=RED)
    c.around("leg", "landing-leg", "tank", 4, start=45, along=0.35, L=2.0, R=0.09, lean_m=-0.8, paint=STEEL)
    return [k, f, u, e, h, c]


def sawtooth():
    k = Ship("comoco-sawtooth", "Comoco Sawtooth", "Twelve people and everything they need for a week, sealed in and rolling at up to 100 km/h, whatever the air outside is doing to the paint. "
             "The command post on top talks to orbit; the machine gun, the mortar and the smoke are for talking to everybody else.", 12, 2.0, fuels=())
    k.put("hull", "carrier-hull", paint="#565b4b")
    k.put("fittings", "carrier-fittings", "front", "hull", sink_m=8.0)
    for i in range(8):
        k.put(f"wheel-{i + 1}", "carrier-wheel", "port", "hull", point=f"w{i + 1}", paint="#26272a", sym="wheel")
    k.put("gun", "roof-gun", "port", "hull", point="roof", turn_deg=90, paint="#3b3f3a")
    k.put("mortar", "roof-mortar", "port", "hull", point="roof-2", turn_deg=90, paint="#3b3f3a")
    for i, c in enumerate((70.0, 290.0)):
        k.put(f"lamp-{i + 1}", "headlamp", "front", "hull", ring_m=0.98, clock_deg=c, sink_m=0.09, paint=STEEL, sym="lamp")
    k.livery([(7.1, 7.3, YELLOW)])
    return {**k.design(), "class": "vehicle", "vehicle": {"moves": "rolls"}}


def metamorphosis():
    return grail("metamorphosis", "The Metamorphosis", "The ship that brought you here: a J2C-I executive transport, a Grail VI by its papers, with a fish painted on the ball by somebody who has since left the company. "
                 "Sixteen berths, sixteen sleepers, and an owner who would like it back.", drum="#5A2F38")


PALE, INK, AMBER, HAZARD, BLOOD, TEAL = "#C9C7BC", "#23262A", "#B98A2E", "!#C9A02C", "#8E3A2C", "#2F7F86"
# Each ship's bands and number. Ours: the book's colours and markings are not copied.
LIVERY = {
    "aava-s5": ([(8.4, 9.2, HAZARD), (69.2, 70.8, BLOOD), (71.4, 71.8, BLOOD)], ("41", 74.4, 2.2, 1.9, INK)),
    "sato-gs-grail-vi": ([(18.0, 18.8, AMBER), (38.8, 39.6, HAZARD), (58.3, 59.3, AMBER), (81.0, 81.5, AMBER)], ("06", 68.2, 3.6, 2.2, INK)),
    "metamorphosis": ([(18.0, 19.4, TEAL), (38.8, 39.6, HAZARD), (58.3, 59.3, TEAL), (81.0, 81.5, TEAL)], ("19", 68.2, 3.6, 2.2, INK)),
    "valecore-t9lc-platypus": ([(50.0, 51.0, HAZARD), (76.0, 78.0, INK), (107.4, 108.8, HAZARD)], ("50", 100.0, 2.9, 1.9, INK)),
    "arma-type-19": ([(42.2, 43.2, HAZARD), (72.0, 74.0, PALE)], ("19", 82.0, 2.4, 2.2, PALE)),
    "sebaco-ras-62": ([(23.0, 24.0, HAZARD), (131.0, 132.0, INK)], ("62", 135.4, 2.6, 2.4, INK)),
    "gauss-fac-grendel": ([(31.0, 32.4, HAZARD), (74.0, 77.0, BLOOD), (78.0, 78.8, BLOOD)], ("33", 64.0, 0.5, 5.0, PALE)),
    "bas-lehman-contessa": ([(48.0, 49.2, AMBER), (131.0, 132.2, AMBER), (133.0, 133.5, AMBER)], None),
    "tannhauser-hosho": ([(113.0, 114.4, HAZARD), (146.0, 147.6, INK), (241.4, 243.0, AMBER)], ("70", 168.0, 0.4, 4.6, PALE)),
    "northstar-paragon": ([(44.0, 45.2, HAZARD), (188.0, 189.0, HAZARD), (211.0, 212.4, TEAL), (229.0, 230.6, INK)], ("26", 235.5, 8.6, 5.4, INK)),
    "boarding-skiff": ([(12.0, 12.6, HAZARD)], None),
    "fighter": ([(94.4, 95.0, HAZARD), (112.6, 113.0, BLOOD)], ("11", 101.0, 0.0, 1.3, PALE)),
    "utility-pod": ([(2.6, 2.85, HAZARD)], ("2", 3.7, 0.65, 0.6, INK)),
    "escape-pod": ([(2.6, 2.8, HAZARD)], None, 1.1),
    "heavy-drop-pod": ([(3.9, 4.3, HAZARD)], None, 2.4),
    "coffin-lander": ([(3.8, 4.1, HAZARD)], None, 1.7),
}


def build():
    big = [raider(), grail(), metamorphosis(), freighter(), patrol(), cutter(), corvette(), liner(), troopship(), paragon()]
    for s in big:
        s.looks = s.heavy_plate()
    for s in [*big, *small()]:
        for p in s.parts:
            for k in [k for k, v in p.items() if v is None]:
                del p[k]
        s.livery(*LIVERY[s.slug])
        yield s.design()


def pack():
    return {
        "format": "sse.pack/2", "id": NS, "version": VERSION, "kind": ["universe"], "kernel_range": "^0.1",
        # A licence the store knows; whose names these are is in the notice.
        "licence": "CC-BY-4.0",
        "requires": [{"id": "sse.starship-parts", "range": "^0.1.2"}],
        "provides": {"other": {
            "introduction": INTRODUCTION,
            "about": {
                "label": "Mothership: ships (unofficial fan pack)", "title": "Mothership: ships (unofficial fan pack)",
                "text": "Nine ships, six small craft and an armoured carrier after the Shipbreaker's Toolkit, and The Metamorphosis, built from Shipyard parts and ready to open and change there. We are not compatible with Mothership. We make Mothership compatible with physics.",
                "fictional": True, "note": "Free fan content. Not built into SSE4, not featured, never sold. Written by scripts/build-mothership-ships.py.",
            },
            "notice": {"text": "Unofficial fan content about Mothership. Not affiliated with or endorsed by Tuesday Knight Games or any other rights holder. The pack's own data is CC BY 4.0; that covers nothing of theirs. No text, art, deck plans or logos are copied, and the names belong to their owners."},
            "credits": [
                "Mothership and the Shipbreaker's Toolkit are published by Tuesday Knight Games.",
                "Ship names, lengths, crews, sleepers and what each carries follow the Shipbreaker's Toolkit; outlines follow its side views as shapes only. No text or art is copied.",
                "Weights, pushes, tankfuls and weapon figures are ours, worked out from the parts: the book gives none.",
            ],
            "designs": [*build(), sawtooth()],
            # A garrison's base parks it by the gate.
            "base_vehicles": [{"id": sawtooth()["id"], "jobs": ["crew", "survey", "guard"], "look": "any", "suits": ["wet", "wet"], "size_m": [8.0, 3.6]}],
        }},
    }


def main():
    text = json.dumps(pack(), indent=1, ensure_ascii=False) + "\n"
    if "--check" in sys.argv:
        if not OUT.exists() or OUT.read_text(encoding="utf-8") != text:
            raise SystemExit("stale: run python3 -I scripts/build-mothership-ships.py")
        return
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(text, encoding="utf-8")


if __name__ == "__main__":
    main()
