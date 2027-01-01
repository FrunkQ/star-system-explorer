"""LA5: a craft that gets away from a world whose ground it could never leave: a small rocket under a gas bag.

A study of ours, never flown. Its sizes are worked from Venus's air at about 54 km, where the two Vega balloons hung in 1985;
the rocket is about the size of an Electron. The app works out the rest: how high it hangs, on any world with air, and
whether it reaches orbit from there."""
import math

OURS = "a study of ours, never built: "
CLOTH_KG_M2 = 0.3
BAG_R = 16.0
SPHERE = [[0, 0.0], [0.05, 0.44], [0.15, 0.71], [0.3, 0.92], [0.5, 1.0], [0.7, 0.92], [0.85, 0.71], [0.95, 0.44], [1, 0.0]]
FIXED = {"law": "fixed", "stretch": False, "widen": False, "src": "a study's figures"}
G0 = 9.80665e-3


def fig(v, unit, why):
    return {"v": round(v, 4), "unit": unit, "src": "authored", "mark": "estimated", "why": OURS + why}


def piece(id_, name, kind, L, R, figures, points, profile=None, **k):
    return {"id": id_, "name": name, "kind": kind, "alone": kind == "stage", "figures": figures, "points": points,
            "shape": {"hint": k.pop("hint", "lathe"), "length_m": L, "radius_m": R, **({"profile": profile} if profile else {}), "shape_src": OURS + "sized to its load"},
            "scale": FIXED, "credit": "authored", "check": "unverified", "year": 2026, "year_src": "the year it was drawn", **k}


def parts(pt):
    ends = lambda L, R: [pt("front", "front", [L, 0, 0], [1, 0, 0], size=2 * R, lines=["propellant", "power"]), pt("behind", "behind", [0, 0, 0], [-1, 0, 0], size=2 * R, lines=["propellant", "power"])]
    area = 4 * math.pi * BAG_R ** 2

    def engine(id_, name, n, isp, L, R, sea=None):
        return piece(id_, name, "engine", L, R, {
            "thrust_n": fig(n, "N", "about one of an Electron's engines, with no air round it"), "exhaust_km_s": fig(isp * G0, "km s-1", f"{isp} s with no air round it"),
            **({"thrust_sea_n": fig(sea[0], "N", "the same in Earth's air at the ground"), "exhaust_sea_km_s": fig(sea[1] * G0, "km s-1", f"{sea[1]} s there")} if sea else {})},
            [pt("mount", "front", [L, 0, 0], [1, 0, 0], size=R, lines=["propellant", "power"])], [[0, 1], [0.7, 0.45], [1, 0.35]])

    return [
        piece("air-launch-bag", "Gas bag, 32 m across", "shell", 2 * BAG_R, BAG_R, {
            "mass_t": fig(area * CLOTH_KG_M2 / 1000, "t", f"{CLOTH_KG_M2} kg of coated cloth to the square metre"),
            "gas_molar_g": fig(4.0026, "g/mol", "filled with helium"),
            "cloth_most_k": fig(400, "K", "coated cloth keeps its strength to about here; Venus's ground is at 735 K")},
            [pt("base", "behind", [0, 0, 0], [-1, 0, 0], lines=[])], SPHERE),
        piece("air-launch-line", "Line to the bag, 20 m", "truss", 20.0, 0.05, {"mass_t": fig(0.05, "t", "a strong line and what lets it go")},
              [pt("front", "front", [20, 0, 0], [1, 0, 0], lines=[]), pt("behind", "behind", [0, 0, 0], [-1, 0, 0], lines=[])], hint="truss"),
        piece("air-launch-stage-1", "Air launch first stage", "stage", 12.0, 0.6, {"dry_t": fig(0.95, "t", "about an Electron's"), "propellant_t": fig(9.25, "t", "about an Electron's")}, ends(12.0, 0.6)),
        piece("air-launch-stage-2", "Air launch second stage", "stage", 3.0, 0.6, {"dry_t": fig(0.25, "t", "about an Electron's"), "propellant_t": fig(2.05, "t", "about an Electron's")}, ends(3.0, 0.6)),
        piece("air-launch-load", "Sample capsule", "shell", 1.6, 0.6, {"mass_t": fig(0.1, "t", "what it brings up")}, ends(1.6, 0.6), [[0, 1], [0.4, 0.8], [1, 0.1]]),
        engine("air-launch-engine-1", "Air launch engine", 24000, 311, 0.5, 0.15, (21000, 290)),
        engine("air-launch-engine-2", "Air launch engine, long bell", 25800, 343, 1.0, 0.45),
    ]


def designs():
    ring = [{"key": f"e{i + 1}", "part": "air-launch-engine-1", "on": "s1", "place": "behind", "ring_m": 0.42, "clock_deg": 45.0 * i, "sym": "e", "mass_in": "s1"} for i in range(8)]
    rows = [{"key": "s1", "part": "air-launch-stage-1"}, *ring, {"key": "e9", "part": "air-launch-engine-1", "on": "s1", "place": "behind", "mass_in": "s1"},
            {"key": "s2", "part": "air-launch-stage-2", "on": "s1", "place": "front"}, {"key": "v1", "part": "air-launch-engine-2", "on": "s2", "place": "behind", "mass_in": "s2"},
            {"key": "load", "part": "air-launch-load", "on": "s2", "place": "front"}, {"key": "line", "part": "air-launch-line", "on": "load", "place": "front", "lets_go": {"name": "the gas bag"}},
            {"key": "bag", "part": "air-launch-bag", "on": "line", "place": "front"}]
    return [{"format": "sse.design/1", "id": "air-launch-balloon", "name": "Rocket under a gas bag", "class": "ship", "year": 2026,
             "about": "A small two-stage rocket hung under a bag of helium: a study of ours, never built. On Venus it could not leave the ground, where the air presses about 90 times as hard as ours. Let go from about 54 km up, where the air is about as warm as a summer's day, it reaches orbit.",
             "made": {"build": {"format": "sse.build/1", "name": "Rocket under a gas bag", "fuels": ["kerosene-oxygen"], "parts": rows, "crew": 0}}}]
