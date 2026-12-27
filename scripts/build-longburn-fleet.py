#!/usr/bin/env python3
"""The Longburn fleet (`store-packs/longburn-fleet/pack.json`): an original fleet for a Solar System of torch ships.

Our own names, shapes and colours. No ship here stands for one in a book, show or game: each starts from a job, a size,
a crew and a push, and is laid out from what that asks for (tanks, radiators, a clear thrust line, fields of fire).
Built from the Shipyard's base parts and the starship parts pack, plus one general torch drive.

Usage: python3 -I scripts/build-longburn-fleet.py [--check]
"""
import importlib.util
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "store-packs" / "longburn-fleet" / "pack.json"
VERSION = "0.1.0"
YEAR = 2300

_spec = importlib.util.spec_from_file_location("ship_kit", ROOT / "scripts" / "build-mothership-ships.py")
kit = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(kit)
kit.NS, kit.YEAR = NS, YEAR = "sse.longburn-fleet", YEAR
Ship = kit.Ship

# Three powers, each with a way of building and its own colours (Alex, 27 Dec 2026: "match a style to each", "colours too").
# The powers, their names and their colours are ours.
#   Tharsis Compact (Mars): slim, tapered, swept, nothing left sticking out. Chalk and sea green, thin amber lines.
#   Meridian Authority (Earth): wide, slab-sided, more guns than it needs. Plum and slate, broad brass bands.
#   The Free Rocks (the Belt): bare truss, parts from other ships, nothing hidden. Brick, saffron and whatever was going.
CHALK, SLATE, COPPER, SOOT, STEEL = "#C6C2B4", "#4B565E", "#A8683F", "#2E3033", "#6A7074"
MOSS, PLUM, SAFFRON, SEA, BRICK, ICE = "#5E6B45", "#5A3E5C", "#D79A2B", "#2F6F78", "#9A4030", "#C9DCE2"
AMBER, BRASS = "#C98B2B", "#B08D45"
BLACK, HAZARD = "radiator-black", "!#D2A530"
WATER, DEUT = "water", "deuterium"  # by the drive's own figures the two fill about the same room


def fig(v, unit, why):
    return {"v": v, "unit": unit, "src": "pack choice", "mark": "authored", "why": why}


def torch():
    """One drive for the whole fleet. It is fiction, and says so: nobody knows how to keep it from melting."""
    return {
        "id": "torch-drive", "name": "Torch drive (fiction)", "kind": "engine",
        "figures": {
            "thrust_n": fig(1.2e8, "N", "twelve times the weight of a 1,000 t ship; grows with the drive's volume"),
            "exhaust_km_s": fig(5000.0, "km s-1", "picked so that a tankful flies one hard crossing between neighbouring worlds"),
            "plant_w_per_kg": fig(3e9, "W kg-1", "its jet power, thrust times exhaust speed over two, from a 100 t drive: far past anything real"),
            "fuel_j_per_kg": fig(1.32e13, "J kg-1", "15 per cent deuterium burnt, the rest water thrown: just enough to pay for the exhaust"),
            "mass_t": fig(100.0, "t", "the size its jet power asks for at the figure above; grows with the drive's volume"),
        },
        "points": [{"id": "mount", "place": "front", "size_m": 6.0, "lines": ["propellant", "power"], "at": [8.0, 0, 0], "facing": [1, 0, 0]},
                   {"id": "behind", "place": "behind", "size_m": 2.0, "lines": ["power"], "at": [0, 0, 0], "facing": [-1, 0, 0]}],
        # Ours: a short open cage of coils round a throat, not a bell.
        "shape": {"hint": "lathe", "length_m": 8.0, "radius_m": 3.0, "look": "outline",
                  "profile": [[0, 0.92], [0.1, 1], [0.2, 1], [0.22, 0.7], [0.34, 0.7], [0.36, 0.88], [0.48, 0.88], [0.5, 0.58], [0.62, 0.58], [0.64, 0.76], [0.78, 0.76], [0.8, 0.5], [1, 0.62]],
                  "shape_src": "ours: three coils round a throat"},
        "scale": {"law": "volume", "stretch": True, "widen": True, "with_volume": ["thrust_n", "mass_t"], "src": "a bigger drive pushes in proportion to its size (ours)"},
        "mix": "deuterium", "carries": [WATER], "energy_from": "fuel", "year": YEAR, "year_src": "ours",
        "rules": [{"kind": "couches_past_g", "v": 3, "why": "past about 3 g people need to lie down", "src": "pack choice"},
                  {"kind": "keep_away", "v": 50, "why": "the plume cuts whatever is behind it", "src": "pack choice"}],
        "where": {"light": "a plume bright enough to see across the system", "heat": "nearly all leaves in the exhaust; that it can is the fiction",
                  "momentum": "pushes on its own exhaust", "energy": "deuterium fused, heating water"},
    }


def frigate():
    s = Ship("torpedo-frigate", "Kingbird", "A torpedo frigate. Three weapon keels stand off a slim core like the fins of a dart, so every tube has open sky and a hit on one keel leaves two. "
             "Eighteen crew, and nobody has their own cabin.", 18, 60.0, fuels=(WATER,), shield=15.0)
    s.put("drive", "torch-drive", L=5.0, R=2.5, paint=SOOT)
    s.put("cowl", "hull-section-fluted", L=1.8, R=2.7, ends=[0.75, 1], paint=SEA)
    s.put("reactor", "reactor-shielded", L=4.0, R=2.4, paint=SLATE)
    s.vanes("reactor", 3, 3.6, 7.0, start=60, part="radiator-vane")
    s.put("tank", "tank-4m", L=9.0, R=2.7, fuel=WATER, paint=CHALK)
    s.put("tank-d", "tank-4m", L=8.0, R=2.7, fuel=DEUT, paint=CHALK)
    s.around("keel", "armoured-hull", "tank-d", 3, start=0, along=0.3, out_m=1.0, L=20.0, R=1.5, ends=[0.8, 0.45], paint=SEA)
    s.around("strut", "strut-plate", "tank-d", 3, start=0, along=0.3, L=3.2, R=0.07, tip_m=0.6, paint=SLATE)
    s.around("strut-aft", "strut-plate", "tank", 3, start=0, along=0.75, L=3.2, R=0.07, tip_m=0.6, paint=SLATE)
    for i in range(3):
        s.put(f"tube-{i + 1}", "missile-launcher-light", "hull", f"keel-{i + 1}", clock_deg=120.0 * i, along=0.42, out_m=-0.75, paint=STEEL, sym="tube")
    s.put("decks", "crew-deck-six", L=11.0, R=3.0, paint=CHALK)
    s.put("lock", "airlock", "port", "decks", point="port3", paint=AMBER)
    s.around("defence", "point-defence-laser", "decks", 3, start=60, along=0.82, out_m=-0.4, paint=STEEL)
    s.put("bridge", "hull-section-six", L=5.0, R=3.0, ends=[1, 0.42], paint=SEA)
    s.put("nose", "hull-section-six", L=4.5, R=1.26, ends=[1, 0.25], paint=CHALK)
    s.put("eye", "targeting-sensor", "hull", "bridge", clock_deg=0, along=0.45, out_m=-1.15, paint=SOOT)
    s.around("jet", "thruster-block", "decks", 3, start=0, along=0.94, out_m=-0.35, paint=STEEL)
    return s


def hauler():
    s = Ship("ice-hauler", "Patient Margaret", "An ice hauler that pulls instead of pushes. The drives ride out on a yoke at the front and the ice trails behind in one great net, so nothing heavy ever has to be "
             "stiff. Thirty-two crew, eleven months a trip, one good coffee machine.", 32, 48000.0, fuels=(WATER,))
    # The load is cut blocks in one net. Ice is weak pulled and strong squeezed, so nothing is hooked into it: twelve
    # cables from a spreader behind the drives run down its sides and close behind it, and it sits in them as in a bag.
    s.put("tail", "machine-shop", L=6.0, R=3.0, paint=BRICK)
    s.put("purse", "frame-six", L=1.2, R=9.4, paint=SAFFRON)
    blocks = ((13.0, 19.0, 0.5, 0.6), (18.0, 14.0, 0.62, 0.42), (15.0, 17.0, 0.45, 0.58), (17.0, 15.0, 0.6, 0.5))
    long = 0.0
    for i, (aft, fore, stern, nose) in enumerate(blocks):
        s.put(f"ice-{i + 1}", "hull-section-six", L=aft, R=16.0, ends=[stern, 1], turn_deg=17.0 * i, paint=ICE)
        s.put(f"hoop-{i + 1}", "frame-six", L=1.2, R=17.6, paint=SAFFRON)
        s.put(f"ice-{i + 1}-fore", "hull-section-six", L=fore, R=16.0, ends=[1, nose], turn_deg=17.0 * i, paint=ICE)
        long += aft + fore + 1.2
    s.put("link", "truss", L=6.0, R=2.2, paint=STEEL)
    s.put("ball", "tank-round", L=30.0, R=15.0, fuel=WATER, paint=CHALK)  # what the drives throw
    s.put("neck", "truss", L=34.0, R=2.6, paint=STEEL)
    for i in range(12):
        c = 30.0 * i + 15.0
        s.put(f"net-aft-{i + 1}", "nozzle-spike", "front", "purse", L=13.0, R=0.3, ring_m=17.4, lean_m=8.4, clock_deg=c, paint=STEEL, sym="net-aft")
        s.put(f"net-{i + 1}", "nozzle-spike", "front", f"net-aft-{i + 1}", L=long - 13.0 + 6.0 + 30.0 + 34.0, R=0.3, paint=STEEL, sym="net")
    s.around("flask", "tank-10m", "neck", 4, start=45, along=0.5, L=30.0, R=6.4, fuel=DEUT, paint=COPPER)
    s.put("spreader", "frame-six", L=2.4, R=17.8, paint=SAFFRON)
    s.put("spreader-hub", "hull-section-six", L=3.0, R=17.8, ends=[1, 0.3], paint=BRICK)
    s.put("yoke", "side-hub", L=9.0, R=5.0, paint=BRICK)
    for i, c in enumerate((90.0, 270.0)):
        s.put(f"arm-{i + 1}", "truss", "port", "yoke", point=f"port{2 + 2 * i}", L=66.0, R=1.8, paint=STEEL, sym="arm")
        s.put(f"drive-{i + 1}", "torch-drive", "hull", "yoke", clock_deg=c, along=0.3, out_m=62.0, L=9.0, R=2.8, paint=SOOT, sym="drive")
        s.put(f"plant-{i + 1}", "reactor-bare", "front", f"drive-{i + 1}", L=8.0, R=3.6, paint=SLATE, sym="plant")
        for j in range(4):
            s.put(f"rod-{i + 1}-{j + 1}", "nozzle-spike", "behind", f"drive-{i + 1}", L=8.0, R=0.22, ring_m=2.6, clock_deg=45.0 + 90 * j, lean_m=-1.6, paint=STEEL, sym="rod")
        s.vanes(f"plant-{i + 1}", 2, 7.0, 12.0, start=0, part="radiator-panel", key=f"vane-{i + 1}")
    s.put("hold", "cargo-hold-round", L=12.0, R=6.0, paint=BRICK)
    s.put("decks", "crew-deck", L=18.0, R=5.4, paint=CHALK)
    s.put("lock", "airlock", "port", "decks", point="port1", paint=SAFFRON)
    s.put("bridge", "command-module", L=9.0, R=3.4, paint=BRICK)
    s.around("workpod", "carried-work-pod", "hold", 4, start=45, along=0.5, paint=SAFFRON)
    s.put("mast", "antenna-mast", "hull", "decks", clock_deg=0, along=0.8, L=16.0, R=0.3, paint=STEEL)
    return s


def battleship():
    s = Ship("battleship", "Weight of Evidence", "A battleship built as three hulls side by side, joined by a citadel. The outer two carry the guns, the drives and most of the armour; the middle one carries the people, "
             "who are grateful. Four hundred and twenty crew.", 420, 6000.0, fuels=(WATER,), shield=60.0)
    s.put("casing", "hull-section-flat", L=13.0, R=9.0, ends=[1, 0.95], paint=BRASS)
    s.put("drive", "torch-drive", "behind", "casing", L=16.0, R=5.5, paint=SOOT)
    s.put("reactor", "reactor-shielded", L=20.0, R=9.0, paint=SLATE)
    s.vanes("reactor", 2, 18.0, 46.0, start=0, part="radiator-vane")
    s.put("tank-d", "tank-10m", L=42.0, R=12.0, fuel=DEUT, paint=SLATE)
    s.put("tank", "tank-10m", L=38.0, R=12.0, fuel=WATER, paint=COPPER)
    s.put("hangar", "hangar-closed", L=44.0, R=13.0, paint=SLATE)
    s.put("citadel", "crew-deck-eight", L=70.0, R=14.0, paint=CHALK)
    for i, c in enumerate((90.0, 270.0)):
        side = f"side-{i + 1}"
        s.put(side, "armoured-hull", "hull", "hangar", clock_deg=c, along=0.6, out_m=7.0, L=270.0, R=13.0, ends=[1, 0.8], paint=PLUM, sym="side")
        s.put(f"wing-drive-{i + 1}", "torch-drive", "behind", side, L=14.0, R=5.0, paint=SOOT, sym="wing-drive")
        for j in range(4):
            s.put(f"guard-{i + 1}-{j + 1}", "armoured-hull", "behind", side, L=13.0, R=3.2, ends=[0.6, 1], ring_m=8.6, clock_deg=45.0 + 90 * j, paint=BRASS, sym="guard")
        for j, a in enumerate((0.2, 0.42, 0.64)):
            for up, k in ((0.0, "top"), (180.0, "keel")):
                house = f"house-{i + 1}-{j + 1}-{k}"
                s.put(house, "armoured-hull", "hull", side, clock_deg=up, along=a, out_m=-4.0, L=20.0, R=5.5, ends=[1, 0.7], paint=SLATE)
                s.put(f"gun-{house}", "railgun", "front", house, paint=STEEL)
            s.put(f"tube-{i + 1}-{j + 1}", "missile-launcher-heavy", "hull", side, clock_deg=c, along=a + 0.08, out_m=-1.6, paint=STEEL)
        s.around(f"defence-{i + 1}", "point-defence-laser", side, 4, start=45, along=0.8, out_m=-1.6, paint=STEEL)
    # Beams as thick as houses tie the three hulls together.
    for at, on in (("aft", "reactor"), ("mid", "hangar"), ("fore", "citadel")):
        for i, port in enumerate(("port2", "port4")):
            s.put(f"beam-{at}-{i + 1}", "hull-section-flat", "port", on, point=port, L=12.0, R=9.0, paint=SLATE, sym=f"beam-{at}")
    s.put("fore", "armoured-hull", L=40.0, R=14.0, ends=[1, 0.85], paint=PLUM)
    s.put("ram", "armoured-hull", L=12.0, R=11.9, ends=[1, 0.6], paint=BRASS)
    s.put("command", "command-block", "hull", "citadel", clock_deg=0, along=0.55, L=22.0, R=7.0, out_m=-1.5, paint=CHALK)
    s.put("scan", "deep-space-scanner", "hull", "command", clock_deg=0, along=0.7, paint=SOOT)
    s.around("pod", "escape-pod", "citadel", 16, start=11.25, along=0.2, paint=SAFFRON)
    return s


def generation():
    s = Ship("generation-ship", "Slow Orchard", "A generation ship: three rounds of six towns bundled round one stem like logs on a cart, with a wide bowl ahead to take the dust. The people who board will not arrive, "
             "and have planted accordingly.", 8000, 400000.0, fuels=(WATER,), shield=200.0)
    s.put("thrust-frame", "hull-section-flat", L=30.0, R=40.0, ends=[0.9, 1], paint=PLUM)
    s.put("drive", "torch-drive", "behind", "thrust-frame", L=24.0, R=7.0, paint=SOOT)
    for i in range(6):
        s.put(f"drive-{i + 1}", "torch-drive", "behind", "thrust-frame", L=20.0, R=6.0, ring_m=24.0, clock_deg=60.0 * i, paint=SOOT, sym="drive-ring")
    s.put("reactor", "reactor-shielded", L=50.0, R=30.0, paint=SLATE)
    s.vanes("reactor", 4, 46.0, 130.0, start=45, part="radiator-panel")
    s.put("tank-d", "tank-10m", L=115.0, R=40.0, fuel=DEUT, paint=SLATE)
    s.put("tank", "tank-10m", L=105.0, R=40.0, fuel=WATER, paint=COPPER)
    for i in range(3):
        s.put(f"wall-{i + 1}", "hull-section-flat", L=12.0, R=74.0, paint=BRASS)
        s.put(f"stem-{i + 1}", "crew-deck-eight", L=180.0, R=24.0, paint=SLATE)
        s.around(f"town-{i + 1}", "crew-deck-eight", f"stem-{i + 1}", 6, start=30.0 * (i % 2), along=0.5, L=172.0, R=23.0, paint=CHALK if i % 2 else PLUM)
    s.put("wall-4", "hull-section-flat", L=12.0, R=74.0, paint=BRASS)
    s.put("dock", "hangar-closed", L=50.0, R=34.0, paint=PLUM)
    s.put("collar", "life-support", L=24.0, R=20.0, paint=SLATE)
    s.put("bowl", "umbrella-shield", L=36.0, R=100.0, paint=CHALK)
    return s


def pinnace():
    s = Ship("racing-pinnace", "Bright Idea", "A racing pinnace: a drive, a tank, two radiators and a couch, in that order of importance. Two heavy hydrogen bottles hang underneath "
             "and are meant to be dropped, which the rules of most races forbid.", 2, 0.4, fuels=(WATER,))
    s.put("drive", "torch-drive", L=2.4, R=1.0, paint=SOOT)
    s.put("plant", "hull-section", L=2.0, R=1.0, ends=[0.7, 1], paint=SEA)
    s.put("tank", "tank-2m", L=6.5, R=1.1, fuel=WATER, paint=CHALK)
    s.around("drop", "tank-2m", "tank", 2, start=110, along=0.45, out_m=0.15, L=7.0, R=1.0, fuel=DEUT, paint=CHALK)
    s.parts[-1]["clock_deg"] = 250.0
    s.vanes("tank", 2, 4.0, 3.6, start=65, along=0.3, tip_m=-2.0)
    s.parts[-1]["clock_deg"] = 295.0
    s.put("couch", "command-module", L=4.2, R=1.1, paint=SEA)
    s.put("nose", "hull-section", L=2.6, R=0.7, ends=[1, 0.15], paint=CHALK)
    s.around("jet", "thruster-block", "couch", 4, start=45, along=0.8, L=0.5, R=0.18, out_m=-0.42, paint=STEEL)
    s.put("canopy", "crew-sphere", "hull", "couch", clock_deg=0, along=0.45, L=2.4, R=0.6, out_m=-0.65, paint=SOOT)
    for i, c in enumerate((110.0, 250.0)):
        s.put(f"pylon-{i + 1}", "strut-plate", "hull", "tank", clock_deg=c, along=0.45, L=2.0, R=0.02, paint=SEA, sym="pylon")
    return s


def hopper():
    s = Ship("rock-hopper", "Second Mortgage", "A prospector's rock hopper. The cabin hangs off one side, the ore bin off the other, and every panel came from a different ship. It has long legs, two arms "
             "and a lien on it.", 4, 120.0, fuels=(WATER,))
    s.put("drive", "torch-drive", L=2.6, R=1.2, paint=SOOT)
    s.put("plant", "reactor-bare", L=3.0, R=1.5, paint=BRICK)
    s.put("spine", "truss", L=13.0, R=1.2, paint=STEEL)
    s.put("tank", "tank-round", "hull", "spine", clock_deg=180, along=0.3, L=4.6, R=2.3, fuel=WATER, paint=COPPER)
    s.put("bottle", "tank-round", "hull", "spine", clock_deg=180, along=0.72, L=4.8, R=2.4, fuel=DEUT, paint=STEEL)
    s.put("cabin", "crew-deck-six", "hull", "spine", clock_deg=90, along=0.68, L=6.4, R=1.9, paint=SEA)
    s.put("window", "command-module", "front", "cabin", L=2.8, R=1.6, paint=CHALK)
    s.put("bin", "container-stack", "hull", "spine", clock_deg=270, along=0.6, paint=SAFFRON)
    s.vanes("spine", 1, 5.0, 5.0, start=0, along=0.3, out_m=-0.4, part="radiator-panel")
    s.spikes("drive", 4, 3.0, 1.0, 0.7, R=0.1)
    s.put("head", "side-hub", L=2.0, R=1.5, paint=BRICK)
    for i, c in enumerate((60.0, 180.0, 300.0)):
        s.put(f"leg-{i + 1}", "landing-leg", "hull", "head", clock_deg=c, along=0.9, L=5.0, R=0.16, out_m=-0.3, paint=STEEL, sym="leg")
        s.put(f"claw-{i + 1}", "hull-section-six", "front", f"leg-{i + 1}", L=1.2, R=0.55, ends=[1, 0.3], paint=SAFFRON, sym="claw")
    s.put("drill", "nozzle-spike", "front", "head", L=4.0, R=0.4, paint=STEEL)
    s.put("lamp", "targeting-sensor", "hull", "spine", clock_deg=30, along=0.9, paint=STEEL)
    return s


# Bands (from, to, colour), metres from the stern; then a hull number (digits, along, up, how high, colour).
LIVERY = {
    "torpedo-frigate": ([(24.6, 24.9, AMBER), (25.4, 25.7, AMBER), (36.4, 36.7, AMBER)], ("18", 40.6, -0.2, 1.5, CHALK)),
    "racing-pinnace": ([(4.6, 4.8, AMBER), (11.4, 11.6, AMBER)], ("7", 12.6, 0.2, 0.9, CHALK)),
    "battleship": ([(70.0, 78.0, BRASS), (150.0, 154.0, HAZARD), (214.0, 226.0, BRASS)], ("04", 186.0, 0.0, 11.0, BRASS)),
    "generation-ship": ([], None),
    "ice-hauler": ([(1.0, 2.4, HAZARD)], ("32", 246.0, 1.0, 4.0, SOOT)),
    "rock-hopper": ([(16.6, 17.2, HAZARD)], None),
}

FIRST = (frigate, hauler, battleship, generation, pinnace, hopper)


def build():
    for make in FIRST:
        s = make()
        if s.slug not in ("racing-pinnace", "rock-hopper"):
            s.looks = s.heavy_plate()
        s.livery(*LIVERY[s.slug])
        yield s.design()


def pack():
    return {
        "format": "sse.pack/2", "id": NS, "version": VERSION, "kind": ["universe"], "kernel_range": "^0.1",
        "licence": "Our own ships and words: CC BY 4.0.",
        "requires": [{"id": "sse.starship-parts", "range": "^0.1"}],
        "provides": {"other": {
            "about": {"label": "Longburn fleet", "title": "Longburn fleet", "fictional": True,
                      "text": "An original fleet for a Solar System of torch ships, built from Shipyard parts and ready to open and change there.",
                      "note": "Our own names, shapes and colours. Written by scripts/build-longburn-fleet.py."},
            "palette": {"parts": [torch()]},
            "designs": list(build()),
        }},
    }


def main():
    text = json.dumps(pack(), indent=1, ensure_ascii=False) + "\n"
    if "--check" in sys.argv:
        if not OUT.exists() or OUT.read_text(encoding="utf-8") != text:
            raise SystemExit("stale: run python3 -I scripts/build-longburn-fleet.py")
        return
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(text, encoding="utf-8")


if __name__ == "__main__":
    main()
