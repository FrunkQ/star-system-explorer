#!/usr/bin/env python3
"""Ships with faces (`store-packs/ships-with-faces/pack.json`): eyes on the hull, and the flow that moves them (SF1).

A first look at a physics flow: a few readings of a craft go in, one plain rule each says how it feels, and the
strongest feeling picks the face. The expressions are in src/expressions.json; what the numbers in them do is
packages/renderer/src/faces/face-look.ts.

Usage: python3 -I scripts/build-ships-with-faces-pack.py [--check]
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HOME = ROOT / "store-packs" / "ships-with-faces"
OUT = HOME / "pack.json"
FLOW = "fan.ships-with-faces.mood"
FAMILY = "fan.faces"
MAKE_BELIEVE = "Ships with faces (SF1): a rule of make-believe, ours, about how a ship would feel. No ship feels anything."

ONE = [0, 0, 0, 0, 0, 0, 0]
READINGS = {
    "craft.heating": ([0, 1, -3, 0, 0, 0, 0], "heat reaching each square metre of a craft's nose from the air it meets"),
    "craft.height": ([1, 0, 0, 0, 0, 0, 0], "a craft's height over the ground under it"),
    "craft.falling_speed": ([1, 0, -1, 0, 0, 0, 0], "how fast a craft is coming down, below zero when it climbs"),
    "craft.felt_g": (ONE, "weight felt aboard a craft, in Earth gravities"),
    "craft.propellant_left": (ONE, "share of a full load of propellant a craft has left"),
    "craft.arrived": (ONE, "1 when a craft stands on the ground or is docked, else 0"),
    "craft.damage": (ONE, "how badly a craft is damaged: 0 whole, 1 wrecked"),
}
FEELINGS = {
    "feeling.fright": "how frightened a craft looks, 0 to 1",
    "feeling.strain": "how hard a craft looks to be straining, 0 to 1",
    "feeling.weariness": "how worn out a craft looks, 0 to 1",
    "feeling.joy": "how glad a craft looks, 0 to 1",
    "feeling.sleep": "how fast asleep a craft looks, 0 to 1",
    "feeling.hurt": "how hurt a craft looks, 0 to 1",
}
# The numbers a person may turn, each a setting of the block it belongs to.
SETTINGS = {
    "model.fright_heat_from": ([0, 1, -3, 0, 0, 0, 0], "heating at which a craft starts to look frightened"),
    "model.fright_heat_full": ([0, 1, -3, 0, 0, 0, 0], "heating at which a craft looks as frightened as it can"),
    "model.fright_warning": ([0, 0, 1, 0, 0, 0, 0], "how long before it would hit the ground a craft starts to look frightened"),
    "model.fright_gentle_speed": ([1, 0, -1, 0, 0, 0, 0], "falling speed under which the ground is hardly frightening"),
    "model.strain_from": (ONE, "weight felt at which a craft starts to look strained"),
    "model.strain_full": (ONE, "weight felt at which a craft looks as strained as it can"),
    "model.weary_below": (ONE, "share of propellant left at which a craft starts to look tired"),
    "model.sleep_quiet": (ONE, "how little a craft must feel to drop off"),
    "feeling.either": (ONE, "one of two frights, 0 to 1"),
}


def block(name, title, formula, inputs, out, curious, science, examples, params=(), shown=None):
    """`inputs`: letter: (port, kind, unit, words). `params`: (port, letter, kind, unit, words, default, low, high)."""
    letters = {k: {"kind": kind, "unit": unit, "name": words} for k, (_, kind, unit, words) in inputs.items()}
    letters |= {k: {"kind": kind, "unit": unit, "name": words} for _, k, kind, unit, words, *_ in params}
    port, letter, kind, words = out
    return {
        "id": f"{FAMILY}.{name}",
        "version": "1.0.0",
        "cost": "trivial",
        "inputs": [{"port": p, "letter": k} for k, (p, *_) in inputs.items()],
        "outputs": [{"port": port, "letter": letter}],
        "params": [{"param": p, "letter": k, "default": d, "range": [lo, hi], "description": words} for p, k, _, _, words, d, lo, hi in params],
        "references": [MAKE_BELIEVE],
        "shown": shown or formula,
        "equation": {
            "name": title,
            "formula": formula,
            "logic": True,
            "inputs": letters,
            "outputs": {letter: {"kind": kind, "unit": "1", "name": words}},
            "explain": {"curious": curious, "science": science},
            "examples": [{**e, "tolerance": 1e-9} for e in examples],
        },
    }


G = "1"
BLOCKS = [
    block(
        "heat_fright", "Frightened by the heat", "F = clamp((q - a) / (b - a), 0, 1)",
        {"q": ("heating", "craft.heating", "W/m2", "heat reaching its nose")},
        ("fright", "F", "feeling.either", "fright, 0 to 1"),
        "Falling into air at orbital speed heats the nose. A little is nothing much; a lot is terrifying.",
        "Nothing below the first setting, everything above the second, and evenly between them.",
        [{"q": 550000.0, "a": 100000.0, "b": 1000000.0, "F": 0.5}],
        [("starts", "a", "model.fright_heat_from", "W/m2", "heating at which it starts to look frightened, W/m²", 50000.0, 0.0, 1e8),
         ("full", "b", "model.fright_heat_full", "W/m2", "heating at which it is terrified, W/m²", 800000.0, 1.0, 1e9)],
        "fright = (heat − starts) / (full − starts)",
    ),
    block(
        "ground_fright", "Frightened of the ground coming up",
        "d = max(v, 0) * T\nF = if d <= h then 0 else (1 - h / d) * clamp(v / s, 0, 1)",
        {"h": ("height", "craft.height", "m", "height over the ground"),
         "v": ("falling_speed", "craft.falling_speed", "m/s", "speed it is coming down at")},
        ("fright", "F", "feeling.either", "fright, 0 to 1"),
        "It works out how far it would fall in the warning time. When that is further than the ground is away, it starts to worry. Coming down gently hardly bothers it.",
        "The fall in the warning time T at the speed now is v T. Fright is the share of that fall the ground is in the way of, less for a fall slower than a hard bump.",
        [{"h": 1000.0, "v": 100.0, "T": 40.0, "s": 50.0, "F": 0.75}],
        [("warning", "T", "model.fright_warning", "s", "how long before it would hit the ground it starts to worry, seconds", 45.0, 1.0, 3600.0),
         ("gentle", "s", "model.fright_gentle_speed", "m/s", "a fall slower than this is hardly frightening, m/s", 60.0, 1.0, 5000.0)],
        "fright = 1 − height / (falling speed × warning)",
    ),
    block(
        "worst_fright", "The worst fright wins", "F = max(a, b)",
        {"a": ("one", "feeling.either", G, "one fright"), "b": ("other", "feeling.either", G, "the other fright")},
        ("fright", "F", "feeling.fright", "fright, 0 to 1"),
        "Two frights at once are only as bad as the worse of them.", "The greater of the two.",
        [{"a": 0.25, "b": 0.5, "F": 0.5}], shown="fright = the greater of the two",
    ),
    block(
        "strain", "Straining against its own weight", "S = clamp((g - a) / (b - a), 0, 1)",
        {"g": ("felt_g", "craft.felt_g", G, "weight felt aboard, in Earth gravities")},
        ("strain", "S", "feeling.strain", "strain, 0 to 1"),
        "One g is ordinary. At six, everybody aboard is holding on.",
        "Nothing below the first setting, everything above the second, and evenly between them.",
        [{"g": 4.0, "a": 2.0, "b": 6.0, "S": 0.5}],
        [("starts", "a", "model.strain_from", G, "weight felt at which it starts to strain, in Earth gravities", 1.8, 0.0, 100.0),
         ("full", "b", "model.strain_full", G, "weight felt at which it can bear no more, in Earth gravities", 7.0, 0.1, 1000.0)],
        "strain = (g felt − starts) / (full − starts)",
    ),
    block(
        "weariness", "Worn out as the tanks run dry", "W = clamp(1 - p / a, 0, 1)",
        {"p": ("propellant_left", "craft.propellant_left", G, "share of its propellant left")},
        ("weariness", "W", "feeling.weariness", "weariness, 0 to 1"),
        "A ship with full tanks could go all day. With the last of them going, it can hardly keep its eyes open.",
        "Nothing until the share left falls to the setting, then evenly to an empty tank.",
        [{"p": 0.125, "a": 0.25, "W": 0.5}],
        [("below", "a", "model.weary_below", G, "share of propellant left at which it starts to tire", 0.3, 0.01, 1.0)],
        "weariness = 1 − propellant left / below",
    ),
    block(
        "joy", "Glad to have arrived", "J = clamp(k, 0, 1) * (1 - clamp(d, 0, 1))",
        {"k": ("arrived", "craft.arrived", G, "1 when it is down or docked"), "d": ("damage", "craft.damage", G, "how badly it is damaged")},
        ("joy", "J", "feeling.joy", "joy, 0 to 1"),
        "Down in one piece, or safely docked: nothing is better. Less so with bits missing.",
        "Arrived, times the share of it that is whole.",
        [{"k": 1.0, "d": 0.25, "J": 0.75}], shown="joy = arrived × what is whole",
    ),
    block(
        "hurt", "Hurt when it is broken", "H = clamp(d, 0, 1)",
        {"d": ("damage", "craft.damage", G, "how badly it is damaged")},
        ("hurt", "H", "feeling.hurt", "hurt, 0 to 1"),
        "A bent leg hurts. A wreck is past feeling anything.", "The damage itself.",
        [{"d": 0.5, "H": 0.5}], shown="hurt = damage",
    ),
    block(
        "sleep", "Asleep when nothing is happening", "Z = clamp(1 - (F + S + W + J + H) / a, 0, 1)",
        {"F": ("fright", "feeling.fright", G, "fright"), "S": ("strain", "feeling.strain", G, "strain"), "W": ("weariness", "feeling.weariness", G, "weariness"),
         "J": ("joy", "feeling.joy", G, "joy"), "H": ("hurt", "feeling.hurt", G, "hurt")},
        ("sleep", "Z", "feeling.sleep", "sleep, 0 to 1"),
        "Most of space is a very long wait. With nothing to feel, a ship nods off.",
        "What is left when every other feeling is added up, over how little it takes to keep it awake.",
        [{"F": 0.1, "S": 0.0, "W": 0.0, "J": 0.0, "H": 0.0, "a": 0.2, "Z": 0.5}],
        [("quiet", "a", "model.sleep_quiet", G, "how much feeling keeps it awake", 0.1, 0.001, 5.0)],
        "sleep = 1 − everything else it feels / quiet",
    ),
]


def number(v, unit="one"):
    return {"value": v, "unit": unit}


def case(name, heating=0.0, height=4e5, falling=0.0, g=0.0, left=1.0, arrived=0.0, damage=0.0, **expect):
    return {
        "name": name,
        "inputs": {"heating": number(heating, "w_m2"), "height": number(height, "m"), "falling_speed": number(falling, "m_s"), "felt_g": number(g),
                   "propellant_left": number(left), "arrived": number(arrived), "damage": number(damage)},
        "expect": {f"feeling.{k}": {"value": v, "unit": "one", "tol": 0.01} for k, v in expect.items()},
    }


def flow():
    wires = """in.heating heat.heating
in.height ground.height
in.falling_speed ground.falling_speed
heat.fright fright.one
ground.fright fright.other
in.felt_g strain.felt_g
in.propellant_left tired.propellant_left
in.arrived glad.arrived
in.damage glad.damage
fright.fright sleep.fright
strain.strain sleep.strain
tired.weariness sleep.weariness
glad.joy sleep.joy
in.damage hurt.damage
hurt.hurt sleep.hurt"""
    nodes = {"heat": "heat_fright", "ground": "ground_fright", "fright": "worst_fright", "strain": "strain", "tired": "weariness", "glad": "joy", "hurt": "hurt", "sleep": "sleep"}
    settings = {b["id"].split(".")[-1]: {p["param"]: p["default"] for p in b["params"]} for b in BLOCKS}
    out = {"fright": "fright.fright", "strain": "strain.strain", "weariness": "tired.weariness", "joy": "glad.joy", "sleep": "sleep.sleep", "hurt": "hurt.hurt"}
    return {
        "format": "sse.flow/1",
        "id": FLOW,
        "version": "0.1.0",
        "hook": "craft.mood",
        "starts": ["craft.drawn"],
        "inputs": [{"name": k.split(".")[1], "kind": k} for k in READINGS],
        # Its settings are written on the flow, so each can be turned right where the flow is drawn.
        "nodes": [{"id": k, "atom": f"{FAMILY}.{v}", **({"params": settings[v]} if settings[v] else {})} for k, v in nodes.items()],
        "wires": [dict(zip(("from", "to"), w.split())) for w in wires.splitlines()],
        "publishes": [{"kind": f"feeling.{k}", "from": v} for k, v in out.items()],
        "tests": [
            case("coasting in orbit with full tanks: fast asleep", sleep=1, fright=0, joy=0),
            case("the worst of a fall from orbit, 80 W/cm² and 4 g: terrified", heating=8e5, height=6e4, falling=300.0, g=4.0, fright=1, strain=0.423, sleep=0),
            case("1 km up and falling at 100 m/s: ten seconds to go", height=1000.0, falling=100.0, g=1.0, fright=0.778, strain=0),
            case("the last 20 m on its engines at 2 m/s: hardly worried", height=20.0, falling=2.0, g=1.0, fright=0.026),
            case("down in one piece", height=0.0, g=1.0, arrived=1.0, joy=1, sleep=0),
            case("down in pieces", height=0.0, arrived=1.0, damage=1.0, joy=0, hurt=1, sleep=0),
            case("a tenth of a tank left", left=0.1, weariness=0.667, sleep=0),
        ],
    }


# How far each feeling must go for each face. The strongest feeling wins; of two as strong, the one listed first.
LADDERS = [
    {"feeling": "feeling.hurt", "steps": [[0.3, "dizzy"], [0.9, "dead"]]},
    {"feeling": "feeling.fright", "steps": [[0.08, "uneasy"], [0.25, "startled"], [0.5, "scared"], [0.8, "terrified"]]},
    {"feeling": "feeling.strain", "steps": [[0.08, "effort"], [0.55, "gritted"]]},
    {"feeling": "feeling.joy", "steps": [[0.2, "content"], [0.6, "happy"], [0.9, "overjoyed"]]},
    {"feeling": "feeling.weariness", "steps": [[0.1, "tired"], [0.6, "worn-out"]]},
    {"feeling": "feeling.sleep", "steps": [[0.6, "asleep"]]},
]

ABOUT = """Eyes on your ships, and faces that follow what is happening to them. Falling into air frightens them, hard braking makes them grit their teeth, empty tanks wear them out, and a safe landing makes their day. Between the planets they sleep.

It is also a gentle first look at a physics flow. Open "How a ship feels" in the flow editor: a few readings of the ship go in, one plain rule each says how it feels, and the strongest feeling picks the face. Turn a number, or change a rule, and watch it react.

A face never changes where a ship goes or what it weighs. Pick one of three styles for any ship you build in the Shipyard, under Paint and name."""


def walk():
    """The first look at a flow, on the real app: from a landing, through the face, to the rule behind it and one number of it."""

    def step(id, caption, css, turn, done, **more):
        return {"id": id, "caption": caption, "target": {"css": css}, "turn": f"Your turn: {turn}", "done": done, **more}

    worst = next(t["name"] for t in flow()["tests"] if "terrified" in t["name"])
    return {
        "schema": "sse.guide/1",
        "id": "why-this-face",
        "title": "Ask a ship why it is frightened",
        "summary": "Land a ship with a face, open the rules behind the face, and change one",
        "opens": {"door": "sol"},
        "needs": ["sol"],
        "steps": [
            step("menu", "Ships here have feelings. Take one down to Mars and see what it makes of it.", "[data-address$=\"sys:sol/body:mars\"]",
                 "right-click Mars.", {"shows": "[data-action=\"land\"]"}, gesture="menu"),
            step("land", "Land picks a spot to go down to.", "[data-action=\"land\"]", "press Land on Mars.", {"screen": "surface"}),
            step("open-card", "On a phone the landmarks wait behind this name, so the map has the screen.", "[data-panel-tab]",
                 "press Where to land.", {"shows": "[data-info-panel]"}, size="phone"),
            step("site", "Any spot will do.", "[data-landmark-row]", "pick a landmark.", {"shows": "[data-land]"}),
            step("go", "Then go down. Its face follows its real readings: heat, height, speed, weight and propellant.", "[data-land]",
                 "press Land.", {"shows": "[data-face-why]"}),
            step("outside", "The film cuts between views. Outside looks back at the ship, so you can see its eyes.", "[data-film-view=\"outside\"]",
                 "press Outside.", {"pressed": True}),
            step("why", "This is how it feels right now. Behind the face is a flow: readings go in, a rule each says how it feels, and the strongest feeling wins.",
                 "[data-face-why]", "press its face.", {"screen": "physics"}),
            step("moment", "The same rules can be tried on any moment. The worst of a fall from orbit is a good one.", "[data-flow-example]",
                 f"choose \"{worst}\".", {"shows": "[data-flow-face=\"terrified\"]"}),
            step("change", "Every number in a rule is yours to change. The Edit desk is where that is done.", "[data-change-rules]",
                 "press Change its numbers.", {"shows": "input#p-heat-full"}),
            step("brave", "This is the heat at which it is terrified. Make it a braver ship.", "input#p-heat-full",
                 "type 8000000 and press Enter.", {"shows": "[data-face-changed]"}),
        ],
        "end": "One number, and it grits its teeth instead. Say you mean it and adopt the draft, and every ship with a face is that brave; the climate, the stars and the weather are flows just like this one.",
    }


INTRODUCTION = {
    "headline": "Ships with faces: your first physics flow",
    "what": "Eyes on your ships, and faces that follow what is really happening to them. Press a face to open the few plain rules behind it.",
    "how": [
        "Land any ship and watch its face on the way down.",
        "Press its face to see the rule that gave it, with the numbers of that moment.",
        "Change a number, and the face beside the rules changes at once.",
        "In the Shipyard, Paint and name puts a face on a ship of your own.",
    ],
}


def pack():
    expressions = json.loads((HOME / "src" / "expressions.json").read_text(encoding="utf-8"))
    for ladder in LADDERS:
        assert all(e in expressions for _, e in ladder["steps"]) and ladder["feeling"] in FEELINGS, ladder
    kinds = {**READINGS, **{k: (ONE, v) for k, v in FEELINGS.items()}, **SETTINGS}
    return {
        "format": "sse.pack/2",
        "id": "fan.ships-with-faces",
        "version": "0.1.0",
        "kind": ["presentation", "physics"],
        "kernel_range": "^0.1",
        "licence": "CC-BY-4.0",
        "provides": {
            "quantity_kinds": [{"id": k, "dim": d, "description": w, "range": None} for k, (d, w) in sorted(kinds.items())],
            "formulas": [{"format": "sse.formulas/1", "family": FAMILY, "about": "How a ship would feel, one plain rule each. Make-believe: read by the picture and by nothing else.", "atoms": BLOCKS}],
            "flows": [flow()],
            "other": {
                "about": {"label": "Ships with faces", "title": "Ships with faces", "text": ABOUT, "fictional": True, "note": "Written by scripts/build-ships-with-faces-pack.py."},
                "introduction": {**INTRODUCTION, "walk": walk()},
                "credits": [
                    "Inspired by u/tengam15's Big Chart O' Expressions on Reddit. The faces here are our own, drawn from numbers; nothing of the chart is copied.",
                ],
                "faces": {
                    "format": "sse.faces/1",
                    "expressions": expressions,
                    "ladders": LADDERS,
                    # Which craft wear one without being asked: the landers the app suggests, its other invented ships, and the plain
                    # shape it draws for a ship it cannot build.
                    # Real craft are left as they were.
                    "wears": {
                        "stock-lander": {"style": "between", "iris": "#2f6fb5"},
                        # On its cabin, over the hatch.
                        "turnstone": {"style": "between", "where": "front", "iris": "#3a8f5c", "tilt_deg": 0, "above_m": 0.15, "half_m": 1.1},
                        # Each side of the nose, like a face painted on an aircraft: one on its slope is lost from the side.
                        "kittiwake": {"style": "between", "where": "side", "up": "back", "ahead_deg": 40, "iris": "#c8781e", "above_m": 0.3, "half_m": 2.6},
                        "sse.starship-parts.dunlin": {"style": "real", "where": "side", "up": "back", "ahead_deg": 40, "iris": "#2f7fd0", "above_m": 0.2, "half_m": 1.35},
                    },
                },
            },
        },
    }


if __name__ == "__main__":
    text = json.dumps(pack(), indent=1, ensure_ascii=False) + "\n"
    if "--check" in sys.argv[1:]:
        if not OUT.exists() or OUT.read_text(encoding="utf-8") != text:
            sys.exit(f"{OUT.relative_to(ROOT)} is stale: run python3 -I scripts/build-ships-with-faces-pack.py")
    else:
        OUT.write_text(text, encoding="utf-8")
