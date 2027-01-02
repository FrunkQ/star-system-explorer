#!/usr/bin/env python3
"""How a landing is filmed (`packs/base-film/pack.json`): the flow that says, at each moment of a way down, how much each
camera has to show (TV23, "the director").

Two rows of plain rules. The first says what is happening, each 0 to 1: the fire building, the hottest moment, the air's
hardest push, cloud coming up, an engine lighting, legs or arms reaching out. The second says how much each view makes of
that. packages/renderer/src/film-director.ts then cuts the film that shows the most. It is about pictures: nothing that
works out a flight or a world reads it.

Usage: python3 -I scripts/build-base-film.py [--check]
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "packs" / "base-film" / "pack.json"
FLOW = "sse.base-film.landing"
FAMILY = "sse.film"
OURS = "How a landing is filmed (TV23): a rule about pictures, ours, set beside the landing cut by hand (LANDING_FILM). No flight or world is worked out from it."

ONE = [0, 0, 0, 0, 0, 0, 0]
M = [1, 0, 0, 0, 0, 0, 0]
S = [0, 0, 1, 0, 0, 0, 0]
M_S = [1, 0, -1, 0, 0, 0, 0]
# What the picture can tell of a way down at any moment of it (packages/ui-contract/src/shot-rules.ts). A flow of one's own may read any of them.
READINGS = {
    "craft.heating": ([0, 1, -3, 0, 0, 0, 0], "heat reaching each square metre of a craft's nose from the air it meets"),
    "craft.height": (M, "a craft's height over the ground under it"),
    "craft.falling_speed": (M_S, "how fast a craft is coming down, below zero when it climbs"),
    "craft.felt_g": (ONE, "weight felt aboard a craft, in Earth gravities"),
    "craft.of_hottest": (ONE, "heating now as a share of the hottest moment of this way down; 0 all the way where nothing glows"),
    "craft.past_hottest": (ONE, "1 once the hottest moment is over, or where nothing glows; else 0"),
    "craft.of_hardest_push": (ONE, "the air's push now as a share of its hardest on this way down"),
    "craft.over_cloud": (M, "height over the top of the cloud, below zero under it; far below zero with no cloud"),
    "craft.over_cloud_base": (M, "height over the bottom of the cloud, below zero under it; far below zero with no cloud"),
    "craft.of_glow": (ONE, "height as a share of the height of an aurora in the way; 0 with none"),
    "craft.thrust": (ONE, "how hard its engines push, as a share of full"),
    "craft.burning_for": (S, "how long its engines have burned this time; 0 with them off"),
    "craft.to_touchdown": (S, "how long until it is down"),
    "craft.sizes_away": (ONE, "how far it is from its landing place, in its own sizes"),
    "craft.reaching": (ONE, "how far its legs are out, or the arms that take it are closed"),
    "craft.crewed": (ONE, "1 with somebody aboard to look out, else 0"),
}
MOMENTS = {
    "moment.glow_over": ("Over the aurora", "how much an aurora lies just below"),
    "moment.glow_in": ("Through the aurora", "how nearly it is level with an aurora"),
    "moment.glow_under": ("Under the aurora", "how much an aurora hangs overhead, before the fire outshines it"),
    "moment.kindles": ("The first glow", "how much the fire has begun and is not yet fierce"),
    "moment.mounts": ("The heat building", "how close it is to its hottest, on the way up"),
    "moment.hottest": ("The hottest moment", "how near the hottest moment it is"),
    "moment.fades": ("The fire dying down", "how much of the fire is left after its hottest"),
    "moment.long_fall": ("The long fall", "how much it is only falling, with nothing near"),
    "moment.hardest_push": ("The air's hardest push", "how near the air's hardest push it is"),
    "moment.cloud_ahead": ("Into the cloud", "how near the cloud's top is, and until the craft is lost in it"),
    "moment.in_cloud": ("Inside the cloud", "how deep in cloud it is"),
    "moment.blind": ("Blind, with the ground near", "how near the ground is, with only cloud to see"),
    "moment.low_clear": ("Clear air, the ground below", "how near the ground is, in clear air"),
    "moment.engine_lights": ("The engines light", "how lately its engines lit"),
    "moment.nearly_down": ("Nearly down", "how well it can be made out from beside its landing place"),
    "moment.reaching": ("Legs out, arms closing", "how much its legs or the arms that take it are moving"),
    "moment.taken": ("The moment it is down", "how nearly its weight is taken, by the ground or by arms"),
}
VIEWS = {
    "film.outside": "how much there is to see from ahead and beside the craft",
    "film.window": "how much there is to see out of its window",
    "film.screen": "how much there is to see on the ship's own screen",
    "film.chase": "how much there is to see from just behind it",
    "film.above": "how much there is to see from over it",
    "film.below": "how much there is to see from under it",
    "film.ground": "how much there is to see from beside its landing place",
    "film.far": "how much there is to see of a stage that flies home, through a long lens from the ground",
    "film.pad": "how much there is to see of it from across the pad it flew from",
    "film.arms": "how much there is to see of it from beside the arms that take it",
}
# The numbers a person may turn, by the unit they are in.
NUMBERS = {
    "model.film_share": (ONE, "a share a picture rule turns on"),
    "model.film_time": (S, "a length of time a picture rule turns on"),
    "model.film_height": (M, "a height a picture rule turns on"),
    "model.film_sizes": (ONE, "a distance a picture rule turns on, in the craft's own sizes"),
    "model.film_counts": (ONE, "how much a view makes of something happening, 0 to 1"),
}
UNIT = {"craft.height": "m", "craft.falling_speed": "m/s", "craft.over_cloud": "m", "craft.over_cloud_base": "m", "craft.burning_for": "s", "craft.to_touchdown": "s", "craft.heating": "W/m2"}
WIRE_UNIT = {"m/s": "m_s", "W/m2": "w_m2", "1": "one"}
SHARE, TIME, HEIGHT, SIZES, COUNTS = NUMBERS
NUMBER_UNIT = {TIME: "s", HEIGHT: "m"}

BLOCKS, NODES, WIRES, PUBLISHES = [], [], [], []


def block(name, title, formula, inputs, out_kind, out_words, curious, science, params, examples, shown):
    """`inputs`: letter: (port, kind). `params`: (port, letter, kind, words, default, low, high)."""
    said = {**{k: v for k, (_, v) in READINGS.items()}, **{k: v for k, (_, v) in MOMENTS.items()}}
    letters = {k: {"kind": kind, "unit": UNIT.get(kind, "1"), "name": said[kind]} for k, (_, kind) in inputs.items()}
    letters |= {k: {"kind": kind, "unit": NUMBER_UNIT.get(kind, "1"), "name": words} for _, k, kind, words, *_ in params}
    BLOCKS.append({
        "id": f"{FAMILY}.{name}",
        "version": "1.0.0",
        "cost": "trivial",
        "inputs": [{"port": p, "letter": k} for k, (p, _) in inputs.items()],
        "outputs": [{"port": "much", "letter": "Y"}],
        "params": [{"param": p, "letter": k, "default": d, "range": [lo, hi], "description": words} for p, k, _, words, d, lo, hi in params],
        "references": [OURS],
        "shown": shown,
        "equation": {
            "name": title,
            "formula": formula,
            "logic": True,
            "inputs": letters,
            "outputs": {"Y": {"kind": out_kind, "unit": "1", "name": out_words}},
            "explain": {"curious": curious, "science": science},
            "examples": [{**e, "tolerance": 1e-9} for e in examples],
        },
    })
    NODES.append({"id": name, "atom": f"{FAMILY}.{name}", "params": {p: d for p, _, _, _, d, *_ in params}})
    for port, kind in inputs.values():
        WIRES.append({"from": f"in.{port}" if kind.startswith("craft.") else f"{kind.split('.')[1]}.much", "to": f"{name}.{port}"})
    PUBLISHES.append({"kind": out_kind, "from": f"{name}.much"})


def moment(name, formula, reads, curious, science, params, examples, shown):
    title, words = MOMENTS[f"moment.{name}"]
    block(name, title, formula, {k: (r.split(".")[1], r) for k, r in reads.items()}, f"moment.{name}", f"{words}, 0 to 1", curious, science, params, examples, shown)


def share(port, letter, words, default, lo=0.0, hi=2.0):
    return (port, letter, SHARE, words, default, lo, hi)


moment("glow_over", "Y = clamp((g - a) * 10, 0, 1)", {"g": "craft.of_glow"},
       "An aurora is a sheet of light with a top. Before diving into it you can look down on it.",
       "Nothing below the setting, all of it a tenth of the aurora's height above.",
       [share("from_share", "a", "height, in the aurora's own, from which it lies below", 1.05)],
       [{"g": 1.1, "a": 1.05, "Y": 0.5}], "over it = (height / the aurora's height − from) / 0.1")
moment("glow_in", "Y = if g <= 0 then 0 else clamp(3 / 2 - abs(g - a) / w, 0, 1)", {"g": "craft.of_glow"},
       "For a few seconds the light is all round.", "All of it within half a width of the brightest height, then less, gone at one and a half.",
       [share("middle", "a", "height, in the aurora's own, where it is level with it", 1.03), share("wide", "w", "how far either side that holds", 0.08, 0.001, 1.0)],
       [{"g": 1.0, "a": 1.08, "w": 0.08, "Y": 0.5}], "in it = 1.5 − |height / the aurora's height − middle| / wide")
moment("glow_under", "Y = if g <= 0 then 0 else clamp((1 - g) * 20, 0, 1) * clamp((g - b) * 10, 0, 1) * clamp(1 - h / a, 0, 1)", {"g": "craft.of_glow", "h": "craft.of_hottest"},
       "Once through, look back up at it, until the craft's own fire drowns it out.", "From a twentieth below its height, and less as the heating nears the setting.",
       [share("until_heat", "a", "share of the hottest heating at which the fire outshines it", 0.15, 0.001, 1.0), share("until_share", "b", "height, in the aurora's own, at which it is too far overhead", 0.5)],
       [{"g": 0.9, "h": 0.05, "a": 0.1, "b": 0.5, "Y": 0.5}], "under it, less the fire")
moment("kindles", "Y = (1 - clamp(p, 0, 1)) * clamp(h * 10, 0, 1) * clamp((a - h) * 10, 0, 1)", {"h": "craft.of_hottest", "p": "craft.past_hottest"},
       "The air begins to glow. It is a fine sight from outside, and will be a finer one.", "From a tenth of the hottest heating to the setting, on the way up only.",
       [share("until_share", "a", "share of the hottest heating at which it is no longer the beginning", 0.75, 0.01, 1.0)],
       [{"h": 0.5, "p": 0.0, "a": 0.55, "Y": 0.5}], "begun, and not yet fierce")
moment("mounts", "Y = (1 - clamp(p, 0, 1)) * clamp((h - a) * 10, 0, 1) * clamp((b - h) * 32, 0, 1)", {"h": "craft.of_hottest", "p": "craft.past_hottest"},
       "The heat climbs and climbs. Aboard, this is the long minute.", "Between the two settings, on the way up only.",
       [share("from_share", "a", "share of the hottest heating from which it is fierce", 0.68), share("until_share", "b", "share at which the worst has come", 0.99)],
       [{"h": 0.8, "p": 0.0, "a": 0.75, "b": 0.97, "Y": 0.5}], "fierce, and still rising")
moment("hottest", "Y = clamp((h - a) / (1 - a) * 2, 0, 1)", {"h": "craft.of_hottest"},
       "The moment a landing is remembered for.", "Nothing below the setting, all of it half way from there to the peak.",
       [share("from_share", "a", "share of the hottest heating from which it counts", 0.9, 0.0, 0.999)],
       [{"h": 0.9, "a": 0.8, "Y": 1.0}, {"h": 0.85, "a": 0.8, "Y": 0.5}], "near its hottest")
moment("fades", "Y = clamp(p, 0, 1) * clamp((h - a) * 7, 0, 1) * clamp((b - h) * 20, 0, 1)", {"h": "craft.of_hottest", "p": "craft.past_hottest"},
       "The worst is over, and the fire goes out round the window.", "Between the two settings, on the way down only.",
       [share("until_share", "a", "share of the hottest heating at which it is all but out", 0.5), share("from_share", "b", "share at which it begins to be seen to die", 0.94)],
       [{"h": 0.6, "p": 1.0, "a": 0.5285714285714286, "b": 0.9, "Y": 0.5}], "past its hottest, still burning")
moment("long_fall", "d = if c > 0 then c else z\nr = max(v, 0) * T\nahead = if d >= 2 * r then 1 else clamp(d / r - 1, 0, 1)\nY = clamp(p, 0, 1) * clamp(1 - h / a, 0, 1) * ahead",
       {"h": "craft.of_hottest", "p": "craft.past_hottest", "z": "craft.height", "c": "craft.over_cloud", "v": "craft.falling_speed"},
       "No fire, no cloud yet, the ground far away. Somebody checks the instruments.", "How many times the setting it has before the cloud's top, or the ground, comes up at the speed it is falling now: nothing at once, all of it from twice.",
       [("warning", "T", TIME, "time before the next thing at which it is no longer only falling, seconds", 50.0, 1.0, 3600.0), share("until_heat", "a", "share of the hottest heating above which there is still fire to see", 0.6, 0.001, 1.0)],
       [{"h": 0.0, "p": 1.0, "z": 30000.0, "c": -1e6, "v": 200.0, "T": 100.0, "a": 0.5, "Y": 0.5}], "past the fire, with time in hand")
moment("hardest_push", "Y = clamp((q - a) / (1 - a) * 2, 0, 1)", {"q": "craft.of_hardest_push"},
       "The air leans on it with all its weight. Engineers hold their breath here.", "Nothing below the setting, all of it half way from there to the hardest.",
       [share("from_share", "a", "share of the hardest push from which it counts", 0.9, 0.0, 0.999)],
       [{"q": 0.85, "a": 0.8, "Y": 0.5}], "near the air's hardest push")
moment("cloud_ahead", "r = max(v, 0) * T\ndeep = b - c\nnear = if 2 * c >= 3 * r then 0 else clamp(3 / 2 - c / r, 0, 1)\nlost = if deep <= 0 then 0 else clamp((1 + c / (a * deep)) * 3, 0, 1)\nY = if c > 0 then near else lost", {"c": "craft.over_cloud", "b": "craft.over_cloud_base", "v": "craft.falling_speed"},
       "A white floor rushes up, and swallows it.", "From one and a half times the warning away, all of it at half of that, until it is the setting's share of the way down into the cloud.",
       [("warning", "T", TIME, "time before it meets the cloud at which the cloud fills the picture, seconds", 75.0, 1.0, 3600.0), share("deep_share", "a", "share of the way down through the cloud at which it is lost to sight", 0.35, 0.01, 1.0)],
       [{"c": 10000.0, "b": 2000.0, "v": 100.0, "T": 100.0, "a": 0.5, "Y": 0.5}, {"c": -3500.0, "b": 4500.0, "v": 100.0, "T": 100.0, "a": 0.5, "Y": 0.375}], "the cloud's top is near, and it is not yet lost in it")
moment("in_cloud", "deep = b - c\nlost = if b <= 0 then 0 else clamp(-c / (a * deep), 0, 1)\nY = if c >= 0 then 0 else lost", {"c": "craft.over_cloud", "b": "craft.over_cloud_base"},
       "Grey, and nothing else. Only the ship's own screen still sees the ground.", "From nothing at the top to all of it at the setting's share of the way down, and nothing under the cloud.",
       [share("deep_share", "a", "share of the way down through the cloud at which there is nothing but cloud", 0.35, 0.01, 1.0)],
       [{"c": -1000.0, "b": 7000.0, "a": 0.25, "Y": 0.5}], "how deep into the cloud")
moment("blind", "r = max(v, 0) * T\nnear = if z >= 2 * r then 0 else clamp(2 - z / r, 0, 1)\nlost = if c >= 0 then 0 else near\nY = if b <= 0 then 0 else lost", {"z": "craft.height", "c": "craft.over_cloud", "b": "craft.over_cloud_base", "v": "craft.falling_speed"},
       "The ground is coming and nobody can see it. Fly by the screen.", "In the cloud: from twice the setting before it would reach the ground, all of it at the setting.",
       [("warning", "T", TIME, "time before it would reach the ground at which that is all that matters, seconds", 50.0, 1.0, 3600.0)],
       [{"z": 6000.0, "c": -1000.0, "b": 3000.0, "v": 100.0, "T": 40.0, "Y": 0.5}], "only cloud to see, and the ground close")
moment("low_clear", "r = max(v, 0) * T\nnear = if z >= 2 * r then 0 else clamp(2 - z / r, 0, 1)\nY = if b > 0 then 0 else near", {"z": "craft.height", "b": "craft.over_cloud_base", "v": "craft.falling_speed"},
       "Out of the cloud, and there is the ground.", "In clear air under any cloud: from twice the setting before it would reach the ground, all of it at the setting.",
       [("warning", "T", TIME, "time before it would reach the ground at which the ground fills the picture, seconds", 40.0, 1.0, 3600.0)],
       [{"z": 6000.0, "b": -1e6, "v": 100.0, "T": 40.0, "Y": 0.5}], "clear air, and the ground close")
moment("engine_lights", "Y = if t <= 0 then 0 else clamp(2 - t / T, 0, 1)", {"t": "craft.burning_for"},
       "A spark, a flame, and it starts to slow.", "All of it as they light, and until the setting; gone at twice that.",
       [("holds", "T", TIME, "how long the lighting holds the eye, seconds of the flight", 5.0, 0.1, 600.0)],
       [{"t": 6.0, "T": 4.0, "Y": 0.5}], "just lit")
moment("nearly_down", "Y = if b > m then 0 else clamp((a - s) / (a - f), 0, 1)", {"s": "craft.sizes_away", "b": "craft.over_cloud_base"},
       "From beside the landing place a speck turns into a ship.", "Nothing while cloud is between, or farther than the first setting; all of it nearer than the second.",
       [("speck", "a", SIZES, "how far off it is only a speck, in its own sizes", 90.0, 1.0, 10000.0), ("fills", "f", SIZES, "how far off it is the picture, in its own sizes", 25.0, 0.0, 9999.0), ("mist", "m", HEIGHT, "how far up inside the cloud it can first be made out, metres", 250.0, 0.0, 20000.0)],
       [{"s": 50.0, "b": -100.0, "a": 80.0, "f": 20.0, "m": 50.0, "Y": 0.5}], "near enough to make out, with no cloud between")
moment("reaching", "x = clamp(r, 0, 1)\nY = min(1, 4 * x * (1 - x) * a)", {"r": "craft.reaching"},
       "Legs swing out, or great arms close in. Either way it is about to be held.", "Nothing before and after, the most half way through.",
       [share("counts", "a", "how soon in the movement it is all there, 1 half way", 1.5, 0.0, 100.0)],
       [{"r": 0.5, "a": 0.5, "Y": 0.5}], "legs or arms on the move")
moment("taken", "Y = clamp(2 - t / T, 0, 1)", {"t": "craft.to_touchdown"},
       "All that weight, and then it is still.", "From twice the setting before it is down, all of it at the setting and after.",
       [("warning", "T", TIME, "how long before it is down this is all that matters, seconds", 2.0, 0.1, 600.0)],
       [{"t": 3.0, "T": 2.0, "Y": 0.5}], "down in a moment, or just down")


def view(name, title, makes_of, curious, rest=0.0, aboard=False):
    """A view: the most it makes of anything happening. `makes_of`: moment: how much it counts here."""
    letters = "abcdefghijk"
    inputs = {letters[i]: (m, f"moment.{m}") for i, m in enumerate(makes_of)}
    params = [(f"{m}_counts", f"w{i + 1}", COUNTS, f"how much it makes of this: {MOMENTS[f'moment.{m}'][0][0].lower()}{MOMENTS[f'moment.{m}'][0][1:]}", w, 0.0, 1.0) for i, (m, w) in enumerate(makes_of.items())]
    params.append(("otherwise", "w0", COUNTS, "how much there is to see with nothing happening", rest, 0.0, 1.0))
    if aboard:
        inputs["n"] = ("crewed", "craft.crewed")
    # A line for each thing happening: the most so far, or this.
    lines = [f"m{i + 1} = max({f'm{i}' if i else 'w0'}, w{i + 1} * {letters[i]})" for i in range(len(makes_of))]
    last = list(makes_of.values())[-1]
    example = {**{letters[i]: 0.0 for i in range(len(makes_of))}, **{f"w{i + 1}": w for i, w in enumerate(makes_of.values())}, "w0": rest, letters[len(makes_of) - 1]: 1.0, **({"n": 1.0} if aboard else {}), "Y": last}
    block(name, title, "\n".join([*lines, f"Y = {'clamp(n, 0, 1) * ' if aboard else ''}m{len(makes_of)}"]), inputs, f"film.{name}", f"{VIEWS[f'film.{name}']}, 0 to 1", curious,
          "The greatest of what is happening, each by how much it counts here." + (" Nothing with nobody aboard." if aboard else ""), params, [example], "the most it makes of anything happening")


view("outside", "Seen from outside", {"kindles": 1.0, "hottest": 1.0, "glow_in": 1.0, "cloud_ahead": 1.0, "engine_lights": 0.85, "low_clear": 0.55, "reaching": 0.9, "hardest_push": 0.7}, "The craft itself, and what the air is doing to it.", 0.2)
view("window", "Out of the window", {"mounts": 1.0, "fades": 1.0, "in_cloud": 0.9, "glow_over": 0.6, "cloud_ahead": 0.5, "low_clear": 0.4}, "What the people aboard see.", aboard=True)
view("screen", "On the ship's screen", {"mounts": 0.95, "long_fall": 0.95, "blind": 1.0, "in_cloud": 0.7, "low_clear": 0.3}, "Her own instruments: best when there is nothing to see outside, or too much.", aboard=True)
view("chase", "From behind", {"long_fall": 1.0, "glow_over": 1.0, "fades": 0.5, "low_clear": 0.8, "engine_lights": 0.7, "hardest_push": 0.8}, "Falling along with it, the world ahead.", 0.2)
view("above", "From above", {"long_fall": 0.7, "cloud_ahead": 0.8, "low_clear": 0.5, "reaching": 0.5}, "The craft small against what it is falling into.", 0.1)
view("below", "From below", {"glow_under": 1.0, "hardest_push": 0.5, "kindles": 0.5}, "Looking up past it at the sky.")
view("ground", "From the ground", {"nearly_down": 1.0}, "Standing where it will land.")
# The three of a stage that flies back to the arms it left (renderer stage-home.ts): it is filmed from its own places.
view("far", "Through a long lens", {"engine_lights": 1.0, "hardest_push": 0.9, "low_clear": 0.7}, "A spark over the sea, and the land it is coming back to.", 0.1)
view("pad", "From across the pad", {"nearly_down": 0.85}, "The tower stands with its arms open, and something very large comes down to it.")
view("arms", "From beside the arms", {"reaching": 1.0, "taken": 1.0}, "Level with the arms as they close.")


def number(v, kind=""):
    u = UNIT.get(kind, "1")
    return {"value": v, "unit": WIRE_UNIT.get(u, u)}


USED = sorted({w["from"][3:] for w in WIRES if w["from"].startswith("in.")}, key=[k.split(".")[1] for k in READINGS].index)
REST = {"height": 40000.0, "falling_speed": 100.0, "of_hottest": 0.0, "past_hottest": 1.0, "of_hardest_push": 0.0, "over_cloud": -1e6, "over_cloud_base": -1e6, "of_glow": 0.0, "burning_for": 0.0, "to_touchdown": 600.0, "sizes_away": 5000.0, "reaching": 0.0, "crewed": 1.0}


def case(name, expect, **at):
    return {"name": name, "inputs": {k: number({**REST, **at}[k], f"craft.{k}") for k in USED}, "expect": {k.replace("_", ".", 1): {"value": v, "unit": "one", "tol": 0.01} for k, v in expect.items()}}


def flow():
    return {
        "format": "sse.flow/1",
        "id": FLOW,
        "version": "0.1.0",
        "hook": "craft.film",
        "starts": ["craft.filmed"],
        "inputs": [{"name": k, "kind": f"craft.{k}"} for k in USED],
        "nodes": NODES,
        "wires": WIRES,
        "publishes": PUBLISHES,
        "tests": [
            case("the hottest moment: look at it from outside", {"film_outside": 1, "film_window": 0, "film_ground": 0}, height=6e4, falling_speed=60.0, of_hottest=1.0, past_hottest=0.0, sizes_away=3e4),
            case("the heat building: be aboard", {"film_window": 1, "film_screen": 0.95, "film_outside": 0.2}, height=7e4, of_hottest=0.8, past_hottest=0.0, sizes_away=4e4),
            case("the long fall", {"film_chase": 1, "film_screen": 0.95, "film_outside": 0.2}),
            case("deep in cloud: fly by the screen", {"film_window": 0.9, "film_screen": 1, "film_outside": 0.2}, height=3000.0, falling_speed=60.0, over_cloud=-5000.0, over_cloud_base=2000.0, sizes_away=180.0),
            case("out of the cloud and nearly down", {"film_ground": 1, "film_window": 0.4}, height=300.0, falling_speed=20.0, over_cloud=-8000.0, over_cloud_base=-600.0, sizes_away=20.0),
            case("a rocket stage's landing burn, nobody aboard", {"film_outside": 0.85, "film_chase": 0.8, "film_window": 0, "film_screen": 0}, height=3000.0, falling_speed=250.0, burning_for=1.0, sizes_away=70000.0, crewed=0.0),
            case("the tower's arms half closed", {"film_ground": 1, "film_outside": 0.9}, height=100.0, falling_speed=5.0, burning_for=20.0, sizes_away=2.0, reaching=0.5),
        ],
    }


# The cameras the rules are about, and what each bears on the screen: no shorter than `least_s`, tiring from `tires_s`, and never
# longer than `most_s`; `film` "home" is a stage that flies back to the pad it left; `angles` are its places to stand (renderer landing-film.ts `FILM_ANGLES`). Seconds of watching.
CAMERAS = [
    {"shows": "film.outside", "camera": "outside", "angles": [0, 1, 2], "least_s": 4, "tires_s": 9, "most_s": 14},
    {"shows": "film.window", "camera": "window", "least_s": 4, "tires_s": 6, "most_s": 8},
    {"shows": "film.screen", "camera": "window", "screen": True, "least_s": 4, "tires_s": 6, "most_s": 9},
    {"shows": "film.chase", "camera": "chase", "angles": [0, 1, 2], "least_s": 3, "tires_s": 6, "most_s": 12},
    {"shows": "film.above", "camera": "above", "angles": [0, 1], "least_s": 3, "tires_s": 5, "most_s": 9},
    {"shows": "film.below", "camera": "below", "angles": [0, 1], "least_s": 3, "tires_s": 6, "most_s": 9},
    {"shows": "film.ground", "camera": "ground", "least_s": 5, "tires_s": 25, "most_s": 40},
    {"film": "home", "shows": "film.outside", "camera": "home", "least_s": 4, "tires_s": 9, "most_s": 14},
    {"film": "home", "shows": "film.far", "camera": "track", "least_s": 4, "tires_s": 8, "most_s": 12},
    {"film": "home", "shows": "film.pad", "camera": "pad", "least_s": 4, "tires_s": 15, "most_s": 30},
    {"film": "home", "shows": "film.arms", "camera": "tower", "least_s": 4, "tires_s": 9, "most_s": 12},
]


def pack():
    kinds = {**READINGS, **{k: (ONE, f"{w}, 0 to 1") for k, (_, w) in MOMENTS.items()}, **{k: (ONE, f"{w}, 0 to 1") for k, w in VIEWS.items()}, **NUMBERS}
    return {
        "format": "sse.pack/2",
        "id": "sse.base-film",
        "version": "0.1.0",
        "kind": ["presentation", "physics"],
        "kernel_range": "^0.1",
        "licence": "Apache-2.0",
        "provides": {
            "quantity_kinds": [{"id": k, "dim": d, "description": w, "range": None} for k, (d, w) in sorted(kinds.items())],
            "formulas": [{"format": "sse.formulas/1", "family": FAMILY, "about": "How a landing is filmed: what is happening, and how much each camera makes of it. Read by the picture and by nothing else.", "atoms": BLOCKS}],
            "flows": [flow()],
            "other": {"film": {"format": "sse.film/1", "moments": {k: t for k, (t, _) in MOMENTS.items()}, "cameras": CAMERAS}},
        },
    }


if __name__ == "__main__":
    text = json.dumps(pack(), indent=1, ensure_ascii=False) + "\n"
    if "--check" in sys.argv[1:]:
        if not OUT.exists() or OUT.read_text(encoding="utf-8") != text:
            sys.exit(f"{OUT.relative_to(ROOT)} is stale: run python3 -I scripts/build-base-film.py")
    else:
        OUT.write_text(text, encoding="utf-8")
