"""LA6: two ways onto Mars, as they came in: Mars Pathfinder on airbags (1997) and Curiosity under a sky crane (2012).

Each part says only what it is: how wide its parachute, how deep its bags, how hard its rockets push. How fast it comes down,
where the rockets light and how hard it hits are the app's to work out, on any world."""
import math

WIKI_P, WIKI_C, PDS = "wikipedia-mars-pathfinder", "wikipedia-msl", "nasa-pds-mpf-lander"
FIXED = {"law": "fixed", "stretch": False, "widen": False, "src": "a real craft's figures"}
MEMORY = "from memory, not yet checked against NASA's papers: "


# The rover as it hangs, its deck up: a body, a deck and six wheels. Plain shapes of ours, sized from the real one's 2.7 m by 2.8 m.
def _box(lo, hi, across, along, colour):
    return {"family": "hull", "stations": [{"x": lo, "r": [across, along], "square": 0.96}, {"x": hi, "r": [across, along], "square": 0.96}], "material": "paint-smooth", "colour": colour}


ROVER = {"format": "sse.form/1", "size": {"length_m": 1.1, "radius_m": 1.3}, "bodies": [
    _box(0.6, 1.0, 0.55, 0.85, "#e6e5df"), _box(1.0, 1.1, 0.65, 0.95, "#f0efea"),
    {"family": "hull", "stations": [{"x": -0.2, "r": 0.25}, {"x": 0.2, "r": 0.25}], "at": [0.25, 1.1, -1.05], "aim": [0, 1, 0], "mirror": "y", "array": [{"n": 3, "step": [0, 0, 1.05]}], "material": "paint-aluminium", "colour": "#8a8c8e"}]}


def fig(v, unit, src, why, check=None):
    return {"v": round(v, 5), "unit": unit, "src": src, "mark": "estimated" if src == "authored" else "cited", "why": why, **({"check": "unverified"} if check or src == "authored" else {})}


def guess(v, unit, why):
    return fig(v, unit, "authored", MEMORY + why)


def piece(id_, name, kind, L, R, figures, points, profile, year, **k):
    return {"id": id_, "name": name, "kind": kind, "alone": False, "figures": figures, "points": points,
            "shape": {"hint": "lathe", "length_m": L, "radius_m": R, "profile": profile, **k.pop("look", {}), "shape_src": "estimated: rounded from the agencies' pages and pictures"},
            "scale": FIXED, "credit": "authored", "check": "unverified", "year": year, "year_src": "the year it flew", **k}


# What a parachute of a disk, a gap and a band does, the kind every lander on Mars has opened while still faster than sound.
def band(d, src, why, mach):
    return {"main_d_m": fig(d, "m", src, why), "main_cd": guess(0.6, "1", "such a parachute's drag for its cloth laid flat"),
            "main_most_mach": guess(mach, "1", "the fastest it was made to open at"), "main_fill_s": guess(1.0, "s", "it snaps open in about a second"),
            "mains_open_m": guess(12000.0, "m", "it opens as soon as the wind lets it")}


def parts(pt):
    end = lambda id_, x, f: pt(id_, id_, [x, 0, 0], [f, 0, 0], lines=[])
    ends = lambda L: [end("front", L, 1), end("behind", 0, -1)]
    shell = [[0, 1], [0.15, 1], [1, 0.3]]
    dish = [[0, 0.1], [0.5, 0.6], [1, 1]]

    def rocket(id_, name, n, isp, why, L, R, year):
        return piece(id_, name, "engine", L, R, {"thrust_n": fig(n, "N", *why), "exhaust_km_s": guess(isp * 9.80665e-3, "km s-1", f"{isp} s")}, [end("mount", L, 1) | {"place": "front"}], [[0, 1], [0.5, 0.5], [1, 0.5]], year)

    return [
        piece("mpf-lander", "Pathfinder's lander, folded in its airbags", "shell", 0.9, 0.8, {
            "mass_t": guess(0.36, "t", "the lander, Sojourner and the bags round them"),
            "cushion_m": guess(1.5, "m", "a ball of bags 5.8 m across (NASA's figure) round a lander about 2 m across, and about a metre and a half of it can squash"),
            "cushion_across_m": fig(5.8, "m", "nasa-jpl-mpf", "the bags were a ball 5.8 m (19 feet) across once filled"),
            "cushion_g": fig(40.0, "1", PDS, "the bags were made to keep a landing under 40 g"),
            "cushion_even": fig(0.5, "1", "authored", "a bag of gas pushes harder the more it is squashed"),
            "lets_go_m": fig(21.5, "m", PDS, "its line was cut 21.5 m up, with the rockets still firing")}, ends(0.9), [[0, 0.5], [0.3, 1], [0.7, 1], [1, 0.5]], 1996),
        piece("mpf-shield", "Pathfinder's heat shield", "shield", 0.5, 1.325, {"mass_t": guess(0.074, "t", "its weight"), "drops_at_burn": fig(1, "1", WIKI_P, "let fall 20 seconds after the parachute opened; the sums let it go as the rockets light")}, ends(0.5), dish, 1996),
        piece("mpf-shell", "Pathfinder's back shell and parachute", "shell", 1.1, 1.325, {"dry_t": guess(0.128, "t", "the shell, the parachute and the empty rockets"), "propellant_t": guess(0.023, "t", "what the three rockets burned"), **band(12.7, PDS, "a 12.7 m parachute of Viking's kind", 2.3)}, ends(1.1), shell, 1996),
        rocket("mpf-rocket", "Pathfinder's braking rocket", 7900, 230, ("authored", MEMORY + "one of three solid rockets"), 0.5, 0.06, 1996),
        piece("msl-crane", "Curiosity's sky crane", "shell", 0.8, 1.3, {
            "dry_t": guess(0.809, "t", "its weight, empty and without its lines"), "propellant_t": fig(0.39, "t", WIKI_C, "390 kg of hydrazine")}, ends(0.8), [[0, 1], [1, 1]], 2011),
        piece("msl-lines", "Curiosity's three lines", "truss", 0.1, 0.5, {"mass_t": fig(0.02, "t", "authored", "strong cord and its reel"), "lowers_m": fig(7.5, "m", "nasa-msl-edl-page", "three lines about 7.5 m (25 feet) long")}, ends(0.1), [[0, 1], [1, 0.3]], 2011, look={"hint": "truss"}),
        rocket("msl-engine", "Curiosity's landing engine", 3100, 215, (WIKI_C, "400 to 3,100 N each"), 0.5, 0.12, 2011),
        piece("msl-folded", "Curiosity, its wheels folded up", "legs", 1.1, 1.1, {"mass_t": fig(0.899, "t", WIKI_C, "the rover's weight")}, ends(1.1), [[0, 1], [1, 1]], 2011, look={"look": "wheel"}, form=ROVER),
        piece("msl-shield", "Curiosity's heat shield", "shield", 0.8, 2.25, {"mass_t": guess(0.385, "t", "its weight"), "drops_at_burn": fig(1, "1", WIKI_C, "let fall soon after the parachute opened; the sums let it go as the engines light"), "max_heat_flux_w_m2": guess(2.5e6, "W m-2", "about what its tiles were tested to")}, ends(0.8), dish, 2011),
        piece("msl-shell", "Curiosity's back shell and parachute", "shell", 2.2, 2.25, {"mass_t": fig(0.797, "t", "authored", "what is left of the 2,401 kg of its landing gear once the crane, its fuel and the heat shield are taken off; the weights it dropped on the way count here"), "drops_at_burn": fig(1, "1", WIKI_C, "the crane and the rover drop out of it at 1.8 km"),
            "home_lift_to_drag": guess(0.24, "1", "it came in leaning, and steered"), **band(21.5, "authored", MEMORY + "21.5 m of cloth laid flat; about 16 m across when open (Wikipedia)", 2.2)}, ends(2.2), shell, 2011),
    ]


def designs():
    ring = lambda key, part, on, n, r: [{"key": f"{key}{i + 1}", "part": part, "on": on, "place": "behind", "ring_m": r, "clock_deg": 360.0 * i / n, "sym": key, "mass_in": on} for i in range(n)]

    def one(id_, name, year, about, rows):
        return {"format": "sse.design/1", "id": id_, "name": name, "class": "ship", "year": year, "about": about, "made": {"build": {"format": "sse.build/1", "name": name, "parts": rows, "crew": 0}}}

    return [
        one("mars-pathfinder-entry", "Mars Pathfinder, as it came in", 1996, "The first rover's way onto Mars, on 4 July 1997. A heat shield and a parachute took off most of its speed, three small rockets the rest, and it was let go about 20 m up to bounce to a stop in a ball of airbags.",
            [{"key": "lander", "part": "mpf-lander"}, {"key": "shield", "part": "mpf-shield", "on": "lander", "place": "behind"}, {"key": "shell", "part": "mpf-shell", "on": "lander", "place": "front", "sink_m": 0.9}, *ring("r", "mpf-rocket", "shell", 3, 1.0)]),
        one("curiosity-entry", "Curiosity, as it came in", 2011, "How the car-sized rover reached Mars on 6 August 2012: a heat shield, a parachute 16 m across, then a platform of eight engines that let it down on three lines, wheels first, and flew away.",
            [{"key": "crane", "part": "msl-crane"}, {"key": "lines", "part": "msl-lines", "on": "crane", "place": "behind"}, {"key": "rover", "part": "msl-folded", "on": "lines", "place": "behind"}, {"key": "shield", "part": "msl-shield", "on": "rover", "place": "behind"}, {"key": "shell", "part": "msl-shell", "on": "crane", "place": "front", "sink_m": 1.5}, *ring("e", "msl-engine", "crane", 8, 1.2)]),
    ]
