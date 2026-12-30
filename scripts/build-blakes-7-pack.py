#!/usr/bin/env python3
"""The Blake's 7 fan pack (`store-packs/blakes-7/pack.json`): the Liberator, built from the Shipyard's own parts.

Unofficial and free. The programme gives no figures for the ship, so her size, weight, push and fuel are ours and each
says so. Her outline follows the television model as a picture shows it: a big green ball at the stern, behind petals and dark ribs, a
gold band, a ribbed cone and long nose, and three pods held off on struts, each ending in a spike.

Usage: python3 -I scripts/build-blakes-7-pack.py [--check]
"""
import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "store-packs" / "blakes-7" / "pack.json"
NS = "fan.blakes-7"
VERSION = "0.1.2"
# How the pack introduces itself on the front page once it is added (Alex, 28 Dec 2026: every pack has at least an
# intro and a how to use). Checked by tests/ui/store-packs.test.ts.
INTRODUCTION = {
    "what": "The Liberator, built from the Shipyard's own parts. An unofficial fan pack.",
    "how": [
        "In the Shipyard, Example ships has the Liberator. Open her to look inside, turn her and change her.",
        "On the Edit desk, right-click a world and Put a ship or station here: she goes into orbit.",
        "Between stars she flies by her own rule, Standard by. Standard by Twelve, her safe top, is about 30,000 times light.",
        "Her weights, pushes and speeds are ours, not the programme's."
    ]
}
CREDIT = "Blake's 7 (BBC, 1978 to 1981); figures ours"

GREY, PALE, WHITE, DARK, DRIVE_GREEN = "#A9ACAF", "#C6C8C9", "#ECEFF4", "#2A2C30", "drive-green"
BALL_R = 80.0
DRIVE_R = 76.0
POD_OUT = 116.7  # clear space between the hull and a pod
# Her whole length, tail tip to feeler tip, is this ONE number. Every size below was read off a side view drawn 780 units
# long and is brought to this length by m(); the drive's own mass goes with her volume, by vol().
LENGTH_M = 305.0
# Three g with full tanks. Her hull's weight goes with its area and her fuel's with its volume, so this does not follow
# from LENGTH_M by a rule: at 305 m the kernel sums her at 25,500 t full. Change LENGTH_M and the kernel's test
# (crates/sse-kernel/tests/blakes_7_pack.rs) fails until this is three g of her new weight.
THRUST_N = 7.5e8
# What the kernel sums her parts to, for the voyage planner (held to within a hundredth by the same test).
DRY_T, WET_T = 16840.0, 25488.0
DRAWN = 780.0
K = LENGTH_M / DRAWN
SIZES = ("length_m", "radius_m", "out_m", "tip_m")


def m(v):
    """A size from the side view, at her real length."""
    return round(v * K, 3)


def vol(v):
    """A figure that goes with her volume, to three figures."""
    return float(f"{v * K ** 3:.3g}")


def fig(v, unit, why):
    return {"v": v, "unit": unit, "src": "pack choice", "mark": "authored", "why": why}


def ball():
    """A half circle turned about the axis, as shares of length and radius."""
    return [[round((1 - math.cos(i * math.pi / 16)) / 2, 6), round(math.sin(i * math.pi / 16), 6)] for i in range(17)]


# How she goes faster than light. The programme never turns its two scales into light speeds; the reading is Alex's
# (30 Dec 2026): Standard by Twelve, her safe top, is about 30,000 times light (Andromeda, 2.5 million light years, is
# "several generations" away at that speed), and Standard by Ten reads as Time Distort 20 to the Federation, whose own
# ships top out about Time Distort 10. One step on a straight line is ours.
STANDARD_C = 2500.0      # times light for each "Standard by" one
SAFE_STANDARD = 12.0
RULES = [
    {"id": f"{NS}.standard-by", "name": "Standard by (the Liberator's star drive)", "family": "formula", "start": [], "end": [],
     "crew": "awake; the clocks aboard and at home agree", "duration": {"form": "formula", "times_light": STANDARD_C, "power": 1.0},
     "stopping": "drops_out", "exit_speed": "kept", "cost": "nothing taken aboard: her energy banks charge themselves",
     "risks": ["Standard by Twelve is her safe top. Past it the drive is being forced.", "At Standard by Twenty she is out of control."],
     "messages": {"by": "ships"}, "fictional": True},
    {"id": f"{NS}.time-distort", "name": "Time Distort (Federation ships)", "family": "formula", "start": [], "end": [],
     "crew": "awake; the clocks aboard and at home agree", "duration": {"form": "formula", "times_light": STANDARD_C / 2, "power": 1.0},
     "stopping": "drops_out", "exit_speed": "kept", "cost": "fuel by the parsec",
     "risks": ["About Time Distort 10 is the most a Federation ship holds, half what the Liberator cruises past."],
     "messages": {"by": "ships"}, "fictional": True},
]

STAR_DRIVE = {
    "id": f"{NS}.stardrive", "name": "Liberator's star drive (fiction)", "kind": "drive",
    "figures": {
        "mass_t": fig(vol(20000.0), "t", "ours"),
        "top_speed_c": fig(STANDARD_C * SAFE_STANDARD, "", "times light at Standard by Twelve, her safe top; our reading of the programme"),
    },
    "points": [{"id": "mount", "place": "front", "size_m": m(6.0), "lines": ["power"], "at": [m(2 * DRIVE_R), 0, 0], "facing": [1, 0, 0]}],
    "shape": {"hint": "lathe", "length_m": m(2 * DRIVE_R), "radius_m": m(DRIVE_R), "profile": ball(), "look": "outline", "shape_src": "the green ball of the television model"},
    "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "comes in one size (ours)"},
    "year": 2800, "year_src": "the programme says only the third century of the second calendar; this is a guess",
    "where": {"light": "a green glow astern", "heat": "none that we claim", "momentum": "none that we claim: the drive is the fiction",
              "energy": "the programme's self-charging energy banks, which are not modelled"},
    "maker": "unknown (fictional)", "credit": CREDIT,
}

# Her main drives, one in the tail of each pod, for ordinary flight.
ENGINE_R, ENGINE_L = 24.0, 30.0
MAIN_DRIVE = {
    "id": f"{NS}.main-drive", "name": "Liberator's main drive", "kind": "engine",
    "figures": {
        "thrust_n": fig(round(THRUST_N / 3), "N", "ours: three of them give three g with full tanks, about what a crew can stand; the programme never says"),
        "exhaust_km_s": fig(10000.0, "km s-1", "ours: near the most that deuterium fusion can give"),
        "fuel_j_per_kg": fig(8.8e13, "J kg-1", "deuterium fusion, 3.65 MeV for each two deuterons"),
        "plant_w_per_kg": fig(3.0e9, "W kg-1", "ours: what a drive of this mass needs for its push"),
        "mass_t": fig(vol(6000.0), "t", "ours"),
    },
    "points": [{"id": "mount", "place": "front", "size_m": m(6.0), "lines": ["propellant", "power"], "at": [m(ENGINE_L), 0, 0], "facing": [1, 0, 0]}],
    "shape": {"hint": "lathe", "length_m": m(ENGINE_L), "radius_m": m(ENGINE_R), "look": "outline", "shape_src": "ours: a bell in the tail of each pod",
              "profile": [[0, 1], [0.15, 0.92], [0.4, 0.7], [0.7, 0.45], [0.85, 0.6], [1, 0.8]]},
    "scale": {"law": "volume", "stretch": True, "widen": True, "with_volume": ["thrust_n", "mass_t"], "src": "a bigger drive pushes in proportion (ours)"},
    "mix": "deuterium", "energy_from": "fuel", "year": 2800,
    "year_src": "the programme says only the third century of the second calendar; this is a guess",
    "rules": [{"kind": "keep_away", "v": m(50), "why": "the drive's exhaust", "src": "pack choice"}],
    "where": {"light": "a green glow astern", "heat": "most leaves in the exhaust", "momentum": "pushes on its own exhaust", "energy": "deuterium fused in the drive"},
    "maker": "unknown (fictional)", "credit": CREDIT,
}

# The same ship for the voyage planner. Weights and push are what her parts add up to; the kernel's test holds them to each other.
NAV_SHIP = {
    "name": "Liberator", "accel_g": 3.0, "sustained": False, "exhaust_km_s": 10000.0, "dry_t": DRY_T, "wet_t": WET_T, "fuels": ["deuterium"],
    "refuel": ["docking"], "crew": 6, "cargo_t": 0.0,
    "ftl": {"rule": RULES[0]["id"], "rating": SAFE_STANDARD, "fuel_t_per_pc": 0.0, "tank_t": 0.0, "fuel": "deuterium",
            "about": f"her star drive (fictional): Standard by Twelve, about {STANDARD_C * SAFE_STANDARD:,.0f} times light, with nothing to take aboard for it"},
}


def liberator():
    parts = []

    def put(key, part, on=None, place=None, **k):
        k = {a: (m(v) if a in SIZES else v) for a, v in k.items()}
        parts.append({"key": key, "part": part, **({"on": on} if on else {}), **({"place": place} if place else {}), **k})

    def pods(name, part, on, place, **k):
        for i in range(3):
            at = {"clock_deg": 120 * i} if place == "hull" else {}
            put(f"{name}-{i + 1}", part, on if place == "hull" else f"{on}-{i + 1}", place, **at, **k, sym=name)

    # Proportions read off a side view; put() brings every size to LENGTH_M. The main hull, stern to nose.
    put("hull", "habitat-10m", length_m=130.0, radius_m=50.0, paint=GREY)
    put("collar", "hull-section", "hull", "behind", length_m=14.0, radius_m=50.0, ends=[1, 0.95], paint=GREY)
    put("petals", "petal-shroud", "collar", "behind", length_m=2 * BALL_R, radius_m=BALL_R, paint=GREY)
    put("star-drive", f"{NS}.stardrive", "petals", "bay", paint=DRIVE_GREEN)
    put("tail-tip", "hull-section", "petals", "behind", length_m=13.0, radius_m=10.0, ends=[0, 1], paint=GREY)
    put("gold", "hull-section", "hull", "front", length_m=61.0, radius_m=53.0, paint="foil-gold")
    put("ring", "habitat-10m", "gold", "front", length_m=51.0, radius_m=58.0, paint=GREY)
    put("ribs", "hull-section-fluted", "ring", "front", length_m=31.0, radius_m=56.0, ends=[1, 0.49], paint=GREY)
    put("neck", "hull-section", "ribs", "front", length_m=132.0, radius_m=27.5, ends=[1, 0.78], paint=GREY)
    put("nose", "hull-section", "neck", "front", length_m=45.0, radius_m=21.4, ends=[1, 0.82], paint=GREY)
    put("beak", "hull-section-flat", "nose", "front", length_m=49.0, radius_m=20.0, ends=[1, 0.12], paint=PALE)
    put("feeler", "hull-section", "beak", "front", length_m=94.0, radius_m=0.7, ends=[1, 0.4], paint=DARK)

    # Three pods, alike, held off the hull on struts that slant forward.
    pods("strut", "strut-plate", "hull", "hull", along=0.3, length_m=60.0, radius_m=round(0.2 * (POD_OUT + 6.0) / 8, 3), tip_m=88.0, paint=GREY)
    pods("tank", "tank-10m", "hull", "hull", along=0.6, out_m=POD_OUT, length_m=65.0, radius_m=38.0, fuel="deuterium", paint="pod-grey")
    # A sleeve round each tank, so the pod's side runs straight over its domed ends.
    pods("sleeve", "hull-section", "hull", "hull", along=0.6, out_m=POD_OUT - 0.4, length_m=65.0, radius_m=38.4, paint=GREY)
    pods("tail", "hull-section", "tank", "behind", length_m=40.0, radius_m=38.0, ends=[0.63, 1], paint=PALE)
    pods("drive", f"{NS}.main-drive", "tail", "behind", paint=DRIVE_GREEN)
    pods("drum", "hull-section", "tank", "front", length_m=66.0, radius_m=42.0, paint=GREY)
    pods("waist", "hull-section", "drum", "front", length_m=14.0, radius_m=35.0, paint=DARK)
    pods("flare", "hull-section", "waist", "front", length_m=56.0, radius_m=55.0, ends=[0.65, 1], paint=GREY)
    pods("block", "hull-section-flat", "flare", "front", length_m=79.0, radius_m=58.0, paint="pod-grey")
    pods("cone", "hull-section", "block", "front", length_m=50.0, radius_m=55.0, ends=[1, 0.32], paint=PALE)
    pods("fins", "hull-section-six", "cone", "front", length_m=43.0, radius_m=22.0, ends=[1, 0.6], paint=GREY)
    pods("rods", "frame-six", "fins", "front", length_m=88.0, radius_m=7.0, paint=PALE)
    pods("spike", "hull-section", "rods", "front", length_m=50.0, radius_m=1.2, ends=[1, 0.4], paint=PALE)
    spine = ["tail-tip", "petals", "collar", "hull", "gold", "ring", "ribs", "neck", "nose", "beak", "feeler"]
    long = sum(p["length_m"] for p in parts if p["key"] in spine)
    assert abs(long - LENGTH_M) < 0.02, f"the Liberator is {long} m long, not {LENGTH_M}"
    looks = {"materials": [
        {"id": "pod-grey", "name": "Pod grey", "base": "paint-white", "colour": [0.36, 0.37, 0.38]},
        {"id": DRIVE_GREEN, "name": "Drive green", "colour": [0.02, 0.38, 0.05], "roughness": 0.5, "glow": 0.5, "glow_colour": [0.05, 0.9, 0.12], "glow_is": "always"},
    ]}
    # No running lights (Alex, 30 Dec 2026): the build says none, as any design may.
    return {
        "format": "sse.design/1", "id": f"{NS}.liberator", "name": "Liberator", "class": "ship",
        "about": "Found adrift with nobody aboard, and quicker than anything the Federation could send after her. Nobody knows who "
                 "built her, the computer is choosy about which questions it answers, and the crew mostly want to be somewhere "
                 "else. Every figure is ours: the programme gives none.",
        "made": {"build": {"format": "sse.build/1", "name": "Liberator", "fuels": ["deuterium"], "crew": 6, "running_lights": 0, "looks": looks, "parts": parts}},
        "year": 2800, "fit_out": {"crew": 6},
    }


def build():
    return {
        "format": "sse.pack/2", "id": "fan.blakes-7", "version": VERSION, "kind": ["universe"], "kernel_range": "^0.1",
        "licence": "Unofficial fan pack about the television programme Blake's 7, in our own words, for free use at the table. No "
                   "text, music, stills or logos are copied. Not affiliated with or endorsed by any rights holder. Our own data: CC BY 4.0.",
        "provides": {"other": {
            "introduction": INTRODUCTION,
            "about": {
                "label": "Blake's 7: the Liberator (unofficial fan pack)",
                "title": "Blake's 7: the Liberator (unofficial fan pack)",
                "text": "The Liberator, built from the Shipyard's own parts and ready to open there, with her star drive and the Standard by scale.",
                "fictional": True,
                "note": "Free fan content. Not built into SSE4, not featured, never sold. Built by scripts/build-blakes-7-pack.py.",
            },
            "notice": {"text": "Unofficial fan content about Blake's 7. Not affiliated with or endorsed by the BBC or any other rights holder."},
            "credits": [
                "Blake's 7, created by Terry Nation (BBC, 1978 to 1981).",
                "The Liberator was designed by Roger Murray-Leach; the filming model was built by Space Models and finished by Martin "
                "Bower. The arrangement here follows that model's outline; it is built from the Shipyard's own parts.",
                "Proportions were read off a side view of Gerard Duffy's model of the ship. No part of the model is copied.",
                "Standard by and Time Distort are the programme's own scales of speed. What they come to in light speeds is our reading.",
            ],
            "ftl_rules": RULES,
            "nav_ships": {"about": "The Liberator for voyages. Her star drive runs on the Standard by rule, which is this setting's, not physics.", "ships": {f"{NS}.liberator": NAV_SHIP}},
            "palette": {"parts": [STAR_DRIVE, MAIN_DRIVE]},
            "designs": [liberator()],
        }},
    }


def main():
    text = json.dumps(build(), indent=1, ensure_ascii=False) + "\n"
    if "--check" in sys.argv:
        if not OUT.exists() or OUT.read_text(encoding="utf-8") != text:
            raise SystemExit("stale: run python3 -I scripts/build-blakes-7-pack.py")
        return
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(text, encoding="utf-8")


if __name__ == "__main__":
    main()
