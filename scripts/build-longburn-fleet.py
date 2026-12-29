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
VERSION = "0.1.1"
# How the pack introduces itself on the front page once it is added (Alex, 28 Dec 2026: every pack has at least an
# intro and a how to use). Checked by tests/ui/store-packs.test.ts.
INTRODUCTION = {
    "what": "Twelve original torch ships from three builders: Mars slim and swept, Earth wide and heavy, the Belt bare truss and borrowed parts.",
    "how": [
        "In the Shipyard, Example ships has all twelve, from the battleship Weight of Evidence to the rock hopper Second Mortgage.",
        "Open one and change it: every ship is built from the Starship parts pack.",
        "On the Edit desk, right-click a world and Put a ship or station here to give your system a fleet.",
        "The torch drive is fiction and says so. It throws water heated by deuterium, and each ship carries tanks for both."
    ]
}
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
        "shape": {"hint": "lathe", "length_m": 8.0, "radius_m": 3.0,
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
    s.put("reactor", "reactor-shielded", L=4.0, R=2.4, paint=SLATE)
    s.put("petals", "drive-petals", "behind", "reactor", L=4.2, R=3.0, paint=SEA)
    s.vanes("reactor", 3, 3.6, 7.0, start=60, part="radiator-vane")
    s.put("tank", "tank-4m", L=9.0, R=2.7, fuel=WATER, paint=CHALK)
    s.put("tank-d", "tank-4m", L=8.0, R=2.7, fuel=DEUT, paint=CHALK)
    s.around("keel", "armoured-hull", "tank-d", 3, start=0, along=0.3, out_m=1.0, L=20.0, R=1.7, ends=[0.6, 0.88], paint=SEA)
    s.around("strut", "strut-plate", "tank-d", 3, start=0, along=0.3, L=3.2, R=0.07, tip_m=0.6, paint=SLATE)
    s.around("strut-aft", "strut-plate", "tank", 3, start=0, along=0.75, L=3.2, R=0.07, tip_m=0.6, paint=SLATE)
    for i in range(3):
        s.put(f"cell-{i + 1}", "torpedo-cell", "front", f"keel-{i + 1}", paint=CHALK, sym="cell")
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
    # The load is cut blocks in one net. Ice is weak pulled and strong squeezed, so nothing is hooked into it: the net's
    # cables run from a spreader behind the drives, down its sides and close behind it, and it sits in them as in a bag.
    s.put("tail", "machine-shop", L=6.0, R=3.0, paint=BRICK)
    s.put("collar", "hull-section", L=3.0, R=6.0, ends=[0.6, 1], paint=SAFFRON)
    long = 3.0
    for i, (length, wide, turn) in enumerate(((34.0, 16.0, 0.0), (30.0, 15.4, 40.0), (33.0, 16.2, 95.0), (31.0, 15.8, 150.0))):
        s.put(f"ice-{i + 1}", "ice-block", L=length, R=wide, turn_deg=turn, paint=ICE)
        s.put(f"pad-{i + 1}", "truss", L=3.0, R=4.0, paint=STEEL)
        long += length + 3.0
    s.put("ball", "tank-round", L=30.0, R=15.0, fuel=WATER, paint=CHALK)  # what the drives throw
    s.put("neck", "truss", L=34.0, R=2.6, paint=STEEL)
    s.put("net", "cargo-net", "front", "tail", L=long + 30.0 + 34.0, R=17.8, paint=STEEL)
    for i in range(9):
        s.put(f"hoop-{i + 1}", "net-hoop", "hull", "net", clock_deg=0.0, along=0.09 + 0.11 * i, out_m=-35.4, paint=STEEL, sym="hoop")
    s.around("flask", "tank-10m", "neck", 4, start=45, along=0.5, L=30.0, R=6.4, fuel=DEUT, paint=COPPER)
    s.put("spreader", "spreader-frame", paint=SAFFRON)
    s.put("yoke", "side-hub", L=9.0, R=5.0, paint=BRICK)
    for i, c in enumerate((90.0, 270.0)):
        s.put(f"arm-{i + 1}", "truss", "port", "yoke", point=f"port{2 + 2 * i}", L=66.0, R=1.8, paint=STEEL, sym="arm")
        s.put(f"drive-{i + 1}", "torch-drive", "hull", "yoke", clock_deg=c, along=0.3, out_m=62.0, L=9.0, R=2.8, paint=SOOT, sym="drive")
        s.put(f"plant-{i + 1}", "reactor-bare", "front", f"drive-{i + 1}", L=8.0, R=3.6, paint=SLATE, sym="plant")
        s.put(f"cage-{i + 1}", "drive-cage", "behind", f"plant-{i + 1}", L=11.0, R=3.6, paint=SAFFRON, sym="cage")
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
    s.put("reactor", "reactor-shielded", L=20.0, R=9.0, paint=SLATE)
    s.put("drive", "torch-drive", "behind", "reactor", L=16.0, R=5.5, paint=SOOT)
    s.put("slabs", "drive-slabs", "behind", "reactor", L=14.0, R=9.5, paint=BRASS)
    s.vanes("reactor", 2, 18.0, 46.0, start=0, part="radiator-vane")
    s.put("tank-d", "tank-10m", L=42.0, R=12.0, fuel=DEUT, paint=SLATE)
    s.put("tank", "tank-10m", L=38.0, R=12.0, fuel=WATER, paint=COPPER)
    s.put("hangar", "hangar-closed", L=44.0, R=13.0, paint=SLATE)
    s.put("citadel", "crew-deck-eight", L=70.0, R=14.0, paint=CHALK)
    for i, c in enumerate((90.0, 270.0)):
        side = f"side-{i + 1}"
        s.put(side, "armoured-hull", "hull", "hangar", clock_deg=c, along=0.6, out_m=7.0, L=270.0, R=13.0, ends=[1, 0.8], paint=PLUM, sym="side")
        s.put(f"wing-drive-{i + 1}", "torch-drive", "behind", side, L=14.0, R=5.0, paint=SOOT, sym="wing-drive")
        s.put(f"slabs-{i + 1}", "drive-slabs", "behind", side, L=13.0, R=10.5, paint=BRASS, sym="slabs")
        for j, a in enumerate((0.2, 0.42, 0.64)):
            s.put(f"gun-{i + 1}-{j + 1}", "gun-house", "hull", side, clock_deg=0.0, along=a, out_m=-1.2, paint=SLATE)
            s.put(f"keel-gun-{i + 1}-{j + 1}", "gun-house-under", "hull", side, clock_deg=180.0, along=a, out_m=-1.2, paint=SLATE)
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
    s.put("slabs", "drive-slabs", "behind", "thrust-frame", L=22.0, R=40.0, paint=BRASS)
    s.put("reactor", "reactor-shielded", L=50.0, R=30.0, paint=SLATE)
    s.vanes("reactor", 4, 46.0, 130.0, start=45, part="radiator-panel")
    s.put("tank-d", "tank-10m", L=115.0, R=40.0, fuel=DEUT, paint=SLATE)
    s.put("tank", "tank-10m", L=105.0, R=40.0, fuel=WATER, paint=COPPER)
    for i in range(3):
        s.put(f"wall-{i + 1}", "hull-section-flat", L=12.0, R=74.0, paint=BRASS)
        s.put(f"stem-{i + 1}", "crew-deck-eight", L=180.0, R=24.0, paint=SLATE)
        s.around(f"town-{i + 1}", "garden-drum", f"stem-{i + 1}", 6, start=30.0 * (i % 2), along=0.5, L=172.0, R=23.0, paint=CHALK if i % 2 else PLUM)
    s.put("wall-4", "hull-section-flat", L=12.0, R=74.0, paint=BRASS)
    s.put("dock", "hangar-closed", L=50.0, R=34.0, paint=PLUM)
    s.put("collar", "life-support", L=24.0, R=20.0, paint=SLATE)
    s.put("bowl", "umbrella-shield", L=36.0, R=100.0, paint=CHALK)
    return s


def pinnace():
    s = Ship("racing-pinnace", "Bright Idea", "A racing pinnace: a drive, a tank, two radiators and a couch, in that order of importance. Two heavy hydrogen bottles ride out "
             "on the radiators and are meant to be dropped, which the rules of most races forbid.", 2, 0.4, fuels=(WATER,))
    s.put("drive", "torch-drive", L=2.4, R=1.0, paint=SOOT)
    s.put("plant", "hull-section", L=2.0, R=1.0, ends=[0.9, 1], paint=SEA)
    s.put("petals", "drive-petals", "behind", "plant", L=1.8, R=1.2, paint=CHALK)
    s.put("tank", "tank-2m", L=6.5, R=1.1, fuel=WATER, paint=CHALK)
    # The bottles ride out on the radiators: two blades each side, root on the hull and tip on the bottle.
    for i, c in enumerate((100.0, 260.0)):
        s.put(f"drop-{i + 1}", "tank-2m", "hull", "tank", clock_deg=c, along=0.35, out_m=1.5, L=9.0, R=0.85, fuel=DEUT, paint=CHALK, sym="drop")
        for k, a in (("aft", 0.12), ("fore", 0.82)):
            s.put(f"blade-{k}-{i + 1}", "radiator-panel", "hull", "tank", clock_deg=c, along=a, L=1.5, R=0.01, paint=BLACK, sym=f"blade-{k}")
    s.put("couch", "command-module", L=4.2, R=1.1, paint=SEA)
    s.put("nose", "hull-section", L=2.6, R=0.7, ends=[1, 0.15], paint=CHALK)
    s.around("jet", "thruster-block", "couch", 4, start=45, along=0.8, L=0.5, R=0.18, out_m=-0.42, paint=STEEL)
    s.put("canopy", "canopy", "hull", "couch", clock_deg=0, along=0.45, L=2.8, R=0.62, out_m=-0.62, paint=SEA)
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
    s.put("cage", "drive-cage", "behind", "plant", L=3.0, R=1.6, paint=STEEL)
    s.put("head", "side-hub", L=2.0, R=1.5, paint=BRICK)
    s.put("claw", "grab-claw", paint=SAFFRON)
    s.put("lamp", "targeting-sensor", "hull", "spine", clock_deg=30, along=0.9, paint=STEEL)
    return s


def cruiser():
    s = Ship("heavy-cruiser", "Long Division", "A heavy cruiser wrapped round one gun. The bow is split in two so that the barrel can lie open between the halves, and the whole ship is aimed to point it; four torpedo cells sit round its root for anything "
             "that comes too near to aim at. A hundred and ten crew.", 110, 900.0, fuels=(WATER,), shield=30.0)
    s.put("thrust-frame", "hull-section-six", L=8.0, R=7.6, ends=[0.8, 1], paint=SLATE)
    for i in range(3):
        s.put(f"drive-{i + 1}", "torch-drive", "behind", "thrust-frame", L=9.0, R=3.0, ring_m=4.0, clock_deg=120.0 * i, paint=SOOT, sym="drive")
    s.put("petals", "drive-petals", "behind", "thrust-frame", L=8.0, R=8.4, paint=SEA)
    s.put("reactor", "reactor-shielded", L=12.0, R=6.6, paint=SLATE)
    s.vanes("reactor", 2, 10.0, 30.0, start=0, part="radiator-vane")
    s.put("tank-d", "tank-10m", L=26.0, R=6.8, fuel=DEUT, paint=CHALK)
    s.put("tank", "tank-10m", L=24.0, R=6.8, fuel=WATER, paint=CHALK)
    s.put("boat-deck", "hangar-closed", L=16.0, R=6.8, paint=SLATE)
    s.put("decks", "crew-deck-six", L=26.0, R=7.4, paint=CHALK)
    s.put("shoulder", "armoured-hull", L=12.0, R=7.4, ends=[1, 0.75], paint=SEA)
    # The hull splits here: two long prongs carry the armour forward, with the gun lying open between them.
    for i, c in enumerate((90.0, 270.0)):
        s.put(f"prong-{i + 1}", "armoured-hull", "hull", "decks", clock_deg=c, along=1.0, out_m=-0.8, L=118.0, R=3.6, ends=[0.6, 0.75], paint=SEA, sym="prong")
        s.put(f"tip-{i + 1}", "hull-section-six", "front", f"prong-{i + 1}", L=13.0, R=2.7, ends=[1, 0.2], paint=CHALK, sym="tip")
    s.put("collar", "hull-section-six", L=7.0, R=4.6, ends=[1, 0.8], paint=CHALK)
    s.around("cell", "torpedo-cell", "collar", 4, start=45, along=0.5, out_m=-0.6, paint=SLATE)
    s.put("breech", "hull-section-six", L=10.0, R=3.4, ends=[1, 0.7], paint=SLATE)
    s.put("barrel", "hull-section-fluted", L=22.0, R=1.9, paint=SOOT)
    s.put("gun", "railgun", paint=STEEL)
    for i, c in enumerate((90.0, 270.0)):
        s.put(f"brace-{i + 1}", "strut-plate", "hull", "barrel", clock_deg=c, along=0.6, L=3.0, R=0.12, paint=SLATE, sym="brace")
    s.around("defence", "point-defence-laser", "decks", 4, start=45, along=0.5, out_m=-0.9, paint=STEEL)
    s.around("jet", "thruster-block", "shoulder", 2, start=0, along=0.3, out_m=-0.9, L=2.4, R=0.9, paint=STEEL)
    s.put("eye", "deep-space-scanner", "hull", "boat-deck", clock_deg=0, along=0.6, out_m=-0.6, paint=SOOT)
    return s


def carrier():
    s = Ship("troop-carrier", "Short Notice", "A troop carrier: one slim stem with thirty drop pods set round it like seeds on a stalk, all of which can leave inside a minute. The soldiers sleep in the stem and are told "
             "not to think about the shape. Forty crew, two hundred and forty passengers.", 280, 700.0, fuels=(WATER,), shield=20.0)
    s.put("drive", "torch-drive", L=10.0, R=3.8, paint=SOOT)
    s.put("reactor", "reactor-shielded", L=9.0, R=5.0, paint=SLATE)
    s.put("petals", "drive-petals", "behind", "reactor", L=9.0, R=5.8, paint=SEA)
    s.vanes("reactor", 3, 8.0, 17.0, start=0, part="radiator-vane")
    s.put("tank-d", "tank-10m", L=17.0, R=5.4, fuel=DEUT, paint=CHALK)
    s.put("tank", "tank-10m", L=16.0, R=5.4, fuel=WATER, paint=CHALK)
    for i in range(3):
        s.put(f"cheek-{i + 1}", "armoured-hull", "hull", "tank-d", clock_deg=60.0 + 120.0 * i, along=1.0, out_m=-1.0, L=30.0, R=2.2, ends=[0.6, 0.85], paint=SEA, sym="cheek")
    s.put("skirt", "hull-section-six", L=4.0, R=6.2, ends=[0.85, 1], paint=SEA)
    for i in range(5):
        s.put(f"berth-{i + 1}", "crew-deck", L=8.6, R=3.4, paint=CHALK)
        s.around(f"pod-{i + 1}", "drop-pod", f"berth-{i + 1}", 6, start=30.0 * (i % 2), along=0.5, paint=SEA if i % 2 else SLATE)
    s.put("cap", "hull-section-six", L=7.0, R=6.2, ends=[1, 0.6], paint=SEA)
    s.put("bridge", "crew-deck-six", L=9.0, R=3.7, paint=CHALK)
    s.put("nose", "hull-section-six", L=9.0, R=3.7, ends=[1, 0.2], paint=SEA)
    s.around("defence", "point-defence-laser", "bridge", 3, start=60, along=0.4, out_m=-0.5, paint=STEEL)
    s.around("jet", "thruster-block", "cap", 3, start=60, along=0.2, out_m=-0.9, paint=STEEL)
    return s


def destroyer():
    s = Ship("patrol-destroyer", "Letter of the Law", "A patrol destroyer with its whole broadside in the bow: a cross-beam wider than the ship is thick, two gun houses on it, and a hull behind that is mostly there to push it. "
             "It stops people for a living. Seventy crew.", 70, 400.0, fuels=(WATER,), shield=25.0)
    s.put("drive", "torch-drive", L=10.0, R=4.0, paint=SOOT)
    s.put("reactor", "reactor-shielded", L=12.0, R=6.4, paint=SLATE)
    s.put("slabs", "drive-slabs", "behind", "reactor", L=9.0, R=6.8, paint=BRASS)
    s.vanes("reactor", 2, 10.0, 18.0, start=0, part="radiator-panel")
    s.put("tank-d", "tank-10m", L=18.0, R=6.2, fuel=DEUT, paint=SLATE)
    s.put("tank", "tank-10m", L=17.0, R=6.2, fuel=WATER, paint=COPPER)
    for i, c in enumerate((90.0, 270.0)):
        s.put(f"plate-{i + 1}", "armoured-hull", "hull", "tank-d", clock_deg=c, along=0.95, out_m=-1.0, L=44.0, R=4.4, paint=PLUM, sym="plate")
    s.put("decks", "crew-deck-eight", L=20.0, R=6.6, paint=CHALK)
    s.put("root", "armoured-hull", L=18.0, R=8.0, paint=PLUM)
    for i, c in enumerate((90.0, 270.0)):
        s.put(f"beam-{i + 1}", "armoured-hull", "hull", "root", clock_deg=c, along=0.5, out_m=-1.0, L=26.0, R=7.0, ends=[1, 0.85], paint=PLUM, sym="beam")
        s.put(f"cap-{i + 1}", "armoured-hull", "hull", f"beam-{i + 1}", clock_deg=c, along=0.5, out_m=-3.0, L=34.0, R=5.4, ends=[0.9, 0.7], paint=BRASS, sym="cap")
        s.put(f"gun-{i + 1}", "gun-house", "hull", f"beam-{i + 1}", clock_deg=0.0, along=0.4, out_m=-1.0, paint=SLATE)
        s.put(f"keel-gun-{i + 1}", "gun-house-under", "hull", f"beam-{i + 1}", clock_deg=180.0, along=0.4, out_m=-1.8, paint=SLATE)
        for j in range(2):
            s.put(f"tube-{i + 1}-{j + 1}", "torpedo-cell", "front", f"beam-{i + 1}", ring_m=2.6, clock_deg=180.0 * j, paint=SOOT)
    s.put("ram", "armoured-hull", L=10.0, R=6.6, ends=[1, 0.6], paint=BRASS)
    s.put("command", "command-block", "hull", "decks", clock_deg=0, along=0.5, L=12.0, R=4.0, out_m=-1.0, paint=CHALK)
    s.put("scan", "deep-space-scanner", "hull", "command", clock_deg=0, along=0.5, out_m=-0.4, paint=SOOT)
    s.around("defence", "point-defence-laser", "decks", 2, start=45, along=0.8, out_m=-0.8, paint=STEEL)
    return s


def liner():
    s = Ship("passenger-liner", "Duchess of Elsewhere", "A passenger liner in five tiers, each narrower than the one beneath, with the ballroom at the top under glass. Down is always toward the engines, so she is built like the "
             "grand hotel she claims to be. Six hundred crew, two thousand four hundred guests.", 3000, 6000.0, fuels=(WATER,), shield=80.0)
    s.put("thrust-frame", "hull-section-flat", L=14.0, R=26.0, ends=[0.8, 1], paint=PLUM)
    for i in range(4):
        s.put(f"drive-{i + 1}", "torch-drive", "behind", "thrust-frame", L=14.0, R=4.6, ring_m=13.0, clock_deg=45.0 + 90.0 * i, paint=SOOT, sym="drive")
    s.put("slabs", "drive-slabs", "behind", "thrust-frame", L=16.0, R=26.0, paint=BRASS)
    s.put("reactor", "reactor-shielded", L=22.0, R=18.0, paint=SLATE)
    s.vanes("reactor", 4, 20.0, 60.0, start=0, part="radiator-panel")
    s.around("tank-d", "tank-10m", "reactor", 4, start=45, along=1.0, out_m=-14.0, L=48.0, R=11.0, fuel=DEUT, paint=SLATE)
    s.put("tank", "tank-10m", L=52.0, R=17.0, fuel=WATER, paint=COPPER)
    s.put("bowl", "hull-section-flat", L=20.0, R=46.0, ends=[0.38, 1], paint=PLUM)
    for i, (r, long) in enumerate(((44.0, 22.0), (37.0, 22.0), (30.0, 22.0), (23.0, 20.0), (16.0, 16.0))):
        s.put(f"rim-{i + 1}", "hull-section-flat", L=4.0, R=r + 3.0, paint=BRASS)
        s.put(f"tier-{i + 1}", "garden-drum", L=long, R=r, paint=PLUM if i % 2 else CHALK)
    s.put("ballroom", "crew-sphere", L=18.0, R=11.0, paint=SEA)
    s.put("spire", "antenna-mast", L=26.0, R=0.6, paint=BRASS)
    s.around("boat", "escape-pod", "tier-1", 24, start=7.5, along=0.5, paint=SAFFRON)
    s.around("launch", "carried-skiff", "tank", 4, start=0, along=0.75, paint=CHALK)
    return s


def salvage():
    s = Ship("salvage-tug", "Finders Keepers", "A salvage tug: four drives out on the corners of a frame so the plumes miss whatever is being towed, a cabin where there was room, and a claw. It is shown with half of somebody else's "
             "warship. Nine crew, on shares.", 9, 1800.0, fuels=(WATER,))
    s.put("tail", "machine-shop", L=6.0, R=3.2, paint=BRICK)
    s.put("spine", "truss", L=24.0, R=3.0, paint=STEEL)
    for i in range(4):
        c = 45.0 + 90.0 * i
        s.put(f"plant-{i + 1}", "reactor-bare", "hull", "spine", clock_deg=c, along=0.25, out_m=10.0, L=6.0, R=2.4, paint=SLATE, sym="plant")
        s.put(f"drive-{i + 1}", "torch-drive", "behind", f"plant-{i + 1}", L=5.0, R=1.4, paint=SOOT, sym="drive")
        s.put(f"cage-{i + 1}", "drive-cage", "behind", f"plant-{i + 1}", L=8.0, R=2.8, paint=SAFFRON, sym="cage")
        for j, a in enumerate((0.16, 0.34)):
            s.put(f"stay-{i + 1}-{j + 1}", "strut-plate", "hull", "spine", clock_deg=c, along=a, L=1.6, R=0.29, tip_m=0.8, paint=STEEL, sym="stay")
    for i, (c, a, part, paint) in enumerate(((0.0, 0.55, WATER, COPPER), (180.0, 0.55, WATER, STEEL), (90.0, 0.6, DEUT, CHALK), (270.0, 0.6, DEUT, BRICK))):
        s.put(f"tank-{i + 1}", "tank-round", "hull", "spine", clock_deg=c, along=a, out_m=-0.4, L=9.0, R=4.5, fuel=part, paint=paint)
    s.put("hub", "side-hub", L=6.0, R=4.0, paint=BRICK)
    s.put("cabin", "crew-deck-six", "hull", "hub", clock_deg=0, along=0.4, out_m=-0.4, L=11.0, R=3.0, paint=SEA)
    s.put("window", "command-module", "front", "cabin", L=4.0, R=2.4, paint=CHALK)
    s.put("lock", "airlock", "port", "cabin", point="port1", paint=SAFFRON)
    s.put("claw", "grab-claw", L=22.0, R=10.0, paint=SAFFRON)
    # What it found: the bow of a warship, paint and all.
    s.put("post", "truss", "front", "hub", L=11.0, R=0.9, paint=STEEL)
    s.put("wreck", "armoured-hull", "front", "post", L=34.0, R=5.4, ends=[1, 0.6], paint=PLUM)
    s.put("ribs", "frame-six", "front", "wreck", L=9.0, R=3.2, paint=STEEL)
    s.put("wreck-gun", "gun-house-under", "hull", "wreck", clock_deg=180.0, along=0.5, out_m=-2.6, paint=SLATE)
    s.vanes("tail", 2, 5.0, 9.0, start=90, part="radiator-panel")
    s.put("lamp", "targeting-sensor", "hull", "hub", clock_deg=60, along=0.8, paint=STEEL)
    return s


def gunship():
    s = Ship("patched-gunship", "Previous Owner", "A freighter patched up into a gunship. The gun is longer than anything it was meant to carry, so it hangs underneath; the holds are packed with rock for armour, and the old company's "
             "colours still show. Twenty-six crew.", 26, 900.0, fuels=(WATER,))
    s.put("drive", "torch-drive", L=7.0, R=2.8, paint=SOOT)
    s.put("plant", "reactor-bare", L=8.0, R=4.0, paint=BRICK)
    s.put("cage", "drive-cage", "behind", "plant", L=8.0, R=4.0, paint=STEEL)
    s.vanes("plant", 1, 7.0, 13.0, start=0, part="radiator-panel")
    s.put("tank", "tank-4m", L=12.0, R=4.0, fuel=WATER, paint=COPPER)
    s.put("tank-d", "tank-4m", L=12.0, R=4.0, fuel=DEUT, paint=STEEL)
    s.put("hold-1", "cargo-hold", L=15.0, R=5.4, paint=SAFFRON)
    s.put("gap", "truss", L=3.0, R=3.4, paint=STEEL)
    s.put("hold-2", "cargo-hold", L=15.0, R=5.4, paint=BRICK)
    s.put("decks", "crew-deck-six", L=9.0, R=3.6, paint=SEA)
    s.put("bridge", "command-module", L=6.0, R=2.8, paint=CHALK)
    s.put("cradle", "truss", "hull", "gap", clock_deg=180, along=0.5, out_m=2.2, L=58.0, R=2.6, paint=STEEL)
    s.put("barrel", "hull-section-fluted", "hull", "cradle", clock_deg=180, along=0.62, out_m=-2.6, L=64.0, R=1.5, paint=SOOT)
    # Frames round both holds take the kick, and more boxes hang where there was room.
    for i, on in enumerate(("hold-1", "hold-2")):
        s.put(f"frame-{i + 1}", "hull-section-flat", "hull", on, clock_deg=180, along=0.5, out_m=-2.4, L=4.0, R=3.6, paint=(BRICK, SAFFRON)[i])
    s.put("slung-1", "container-stack", "hull", "cradle", clock_deg=90, along=0.2, out_m=-0.6, paint=CHALK)
    s.put("slung-2", "container-stack", "hull", "cradle", clock_deg=270, along=0.66, out_m=-0.6, paint=COPPER)
    s.put("rail", "railgun", "front", "barrel", paint=STEEL)
    s.put("rack", "missile-launcher-heavy", "hull", "hold-1", clock_deg=0, along=0.5, out_m=-0.4, paint=STEEL)
    s.put("rack-2", "missile-launcher-light", "hull", "hold-2", clock_deg=0, along=0.35, out_m=-0.4, paint=CHALK)
    s.put("cannon", "autocannon", "hull", "hold-2", clock_deg=0, along=0.8, out_m=-0.3, paint=STEEL)
    for i, (on, c, a) in enumerate((("hold-1", 90, 0.3), ("hold-1", 90, 0.72), ("hold-2", 90, 0.5), ("hold-2", 270, 0.35))):
        s.put(f"box-{i + 1}", "container-stack", "hull", on, clock_deg=c, along=a, paint=(BRICK, STEEL, SAFFRON, SEA)[i])
    s.put("lock", "airlock", "port", "decks", point="port2", paint=SAFFRON)
    s.put("mast", "antenna-mast", "hull", "decks", clock_deg=30, along=0.6, L=11.0, R=0.2, paint=STEEL)
    return s


# The tow line is the Shipyard's one tether, the let-out mount (ruling of 25 Dec 2026): coasting, the tug lets itself out
# from its load and the two turn about each other for weight. Outward is then forward, the opposite of under way, so the
# rooms are upside down and the crew move the furniture.
TOWED = {"yoke": {"let_out_m": 400}}
STATES = {"ice-hauler": [
    {"id": "whole", "name": "Hauling", "to": [{"state": "let-out", "s": 7200}]},
    {"id": "let-out", "name": "Let out on the tow line", "mounts": TOWED, "to": [{"state": "turning", "s": 3600}, {"state": "whole", "s": 7200}]},
    {"id": "turning", "name": "Turning for weight, upside down", "mounts": TOWED, "spin": {"rpm": 1.2}, "to": [{"state": "let-out", "s": 3600}]},
]}

# Bands (from, to, colour), metres from the stern; then a hull number (digits, along, up, how high, colour).
LIVERY = {
    "torpedo-frigate": ([(24.6, 24.9, AMBER), (25.4, 25.7, AMBER), (36.4, 36.7, AMBER)], ("18", 40.6, -0.2, 1.5, CHALK)),
    "racing-pinnace": ([(4.6, 4.8, AMBER), (11.4, 11.6, AMBER)], ("7", 12.6, 0.2, 0.9, CHALK)),
    "battleship": ([(70.0, 78.0, BRASS), (150.0, 154.0, HAZARD), (214.0, 226.0, BRASS)], ("04", 186.0, 0.0, 11.0, BRASS)),
    "generation-ship": ([], None),
    "ice-hauler": ([(1.0, 2.4, HAZARD)], ("32", 243.0, 1.0, 4.0, SOOT)),
    "rock-hopper": ([(16.6, 17.2, HAZARD)], None),
    "heavy-cruiser": ([(152.0, 153.0, AMBER), (155.0, 156.0, AMBER)], ("6", 142.0, 0.0, 4.0, CHALK)),
    "troop-carrier": ([(46.0, 46.6, AMBER)], ("240", 104.0, 0.0, 2.6, SOOT)),
    "patrol-destroyer": ([(40.0, 44.0, BRASS)], ("71", 31.0, 0.0, 5.0, PLUM)),
    "passenger-liner": ([], None),
    "salvage-tug": ([(1.0, 2.2, HAZARD)], None),
    "patched-gunship": ([(64.0, 65.5, HAZARD)], ("3", 40.0, 0.5, 4.0, SOOT)),
}

FLEET = (frigate, hauler, battleship, generation, pinnace, hopper, cruiser, carrier, destroyer, liner, salvage, gunship)


def build():
    for make in FLEET:
        s = make()
        if s.slug not in ("racing-pinnace", "rock-hopper"):
            s.looks = s.heavy_plate()
        s.livery(*LIVERY[s.slug])
        yield {**s.design(), **({"states": STATES[s.slug]} if s.slug in STATES else {})}


def pack():
    return {
        "format": "sse.pack/2", "id": NS, "version": VERSION, "kind": ["universe"], "kernel_range": "^0.1",
        "licence": "Our own ships and words: CC BY 4.0.",
        "requires": [{"id": "sse.starship-parts", "range": "^0.1"}],
        "provides": {"other": {
            "introduction": INTRODUCTION,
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
