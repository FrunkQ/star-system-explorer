"""LA7: Dragonfly's way onto Titan, as NASA plans it for 2034: a heat shield, two parachutes, then its own eight rotors.

Its parts say what they are. How fast it falls, and whether its blades hold it up on this world or that, are the app's to
work out. It has not flown, and NASA's papers could not be opened to check, so most of it is marked unverified."""
import math

from mars_landers import MEMORY, fig, guess, piece

EDL = "https://ntrs.nasa.gov/api/citations/20220017807/downloads/2023_Scitech_Dragonfly_v3.pptx.pdf"
EDL26 = "https://ntrs.nasa.gov/api/citations/20250011718/downloads/2026_SciTech_Dragonfly_EDL_Wright%20Paper_v2.pdf"
ROTOR = "https://rotorcraft.arc.nasa.gov/Publications/files/f81_Schmitz_Cornelius.pdf"
SEARCH = "as a search gives the paper: "
R = 0.675  # a rotor's blade, hub to tip


def _hull(stations, colour, material="paint-smooth", **k):
    return {"family": "hull", "stations": stations, "material": material, "colour": colour, **k}


def _slab(lo, hi, across, along, colour, **k):
    return _hull([{"x": lo, "r": [across, along], "square": 0.9}, {"x": hi, "r": [across, along], "square": 0.9}], colour, **k)


# Plain shapes of ours: a long body on two skids, four arms, and a pair of rotors, one over the other, at the end of each.
BODY = {"format": "sse.form/1", "size": {"length_m": 1.3, "radius_m": 1.6}, "bodies": [
    _slab(0.45, 1.15, 0.5, 1.15, "#d9d3c3"), _slab(1.15, 1.3, 0.3, 0.7, "#b9b4a6"),
    _hull([{"x": -1.3, "r": 0.06}, {"x": 1.3, "r": 0.06}], "#77797b", "paint-aluminium", at=[0.06, 0.75, 0], aim=[0, 0, 1], mirror="y"),
    _hull([{"x": 0, "r": 0.05}, {"x": 0.65, "r": 0.05}], "#77797b", "paint-aluminium", at=[0.06, 0.75, 0.7], aim=[1, -0.45, 0], mirror="y", array=[{"n": 2, "step": [0, 0, -1.4]}]),
    _hull([{"x": -1.0, "r": 0.06}, {"x": 1.0, "r": 0.06}], "#8d8f91", "paint-aluminium", at=[1.0, 0, 0.8], aim=[0, 1, 0], array=[{"n": 2, "step": [0, 0, -1.6]}])]}


def _blades(x, turned):
    c, s = math.cos(turned), math.sin(turned)
    return [_hull([{"x": -R, "r": [0.012, 0.045]}, {"x": R, "r": [0.012, 0.045]}], "#2c2e31", "carbon-composite", at=[x, 0, 0], aim=[0, c, s])]


PAIR = {"format": "sse.form/1", "size": {"length_m": 0.5, "radius_m": R}, "bodies": [_hull([{"x": 0, "r": 0.05}, {"x": 0.5, "r": 0.05}], "#a9abad", "truss-metal"), *_blades(0.05, 0.3), *_blades(0.45, -0.5)]}


def parts(pt):
    end = lambda id_, x, f: pt(id_, id_, [x, 0, 0], [f, 0, 0], lines=[])
    ends = lambda L: [end("front", L, 1), end("behind", 0, -1)]
    arm = lambda id_, y, z: pt(id_, "port", [0.95, y, z], [1, 0, 0], lines=[])
    area = 2 * 2 * R * 0.09
    return [
        piece("dragonfly-body", "Dragonfly's body, arms and skids", "shell", 1.3, 1.6, {
            "mass_t": guess(0.92, "t", "a lander of nearly a tonne (Vertiflite, 2024), less its rotors"),
            "feet": fig(4, "1", "authored", "two long skids, four places to stand on"),
            "lights_at_m": fig(900.0, "m", EDL26, SEARCH + "let out of its shell about 900 m up")},
            [*ends(1.3), *(arm(f"r{i + 1}", y, z) for i, (y, z) in enumerate([(1.0, 0.8), (-1.0, 0.8), (1.0, -0.8), (-1.0, -0.8)]))], [[0, 1], [1, 1]], 2028, form=BODY),
        piece("dragonfly-rotors", "Dragonfly's pair of rotors, one over the other", "truss", 0.5, R, {
            "mass_t": guess(0.01, "t", "two rotors and their motors"),
            "blade_m2": guess(area, "m2", "two rotors of two blades 9 cm wide"),
            "disc_m2": fig(math.pi * R * R, "m2", ROTOR, SEARCH + "rotors 1.35 m across, one over the other"),
            "tip_m_s": guess(65.0, "m s-1", "about 900 turns a minute"),
            "lift_coef": guess(1.0, "1", "what such a blade lifts in thick air"),
            "fly_w": guess(4000.0, "W", "two motors of about 2 kW"),
            "turns_hz": fig(2.2, "Hz", "authored", "as fast as reads well on a screen; at its true speed it would seem to stand still"),
            "merit": guess(0.6, "1", "one rotor in the other's wash wastes some")}, [pt("base", "behind", [0, 0, 0], [-1, 0, 0], lines=[])], [[0, 1], [1, 1]], 2028, form=PAIR),
        piece("dragonfly-shield", "Dragonfly's heat shield", "shield", 0.8, 2.25, {
            "mass_t": guess(0.5, "t", "its share of the 2.26 t that comes in"), "drops_at_burn": fig(1, "1", "authored", "let fall under the main parachute; the sums let it go as the rotors take over"),
            "max_heat_flux_w_m2": guess(2.5e6, "W m-2", "the same tiles as Curiosity's")}, [end("front", 0.8, 1), end("behind", 0, -1)], [[0, 0.1], [0.5, 0.6], [1, 1]], 2028),
        piece("dragonfly-shell", "Dragonfly's back shell and parachutes", "shell", 1.9, 2.25, {
            "mass_t": fig(0.795, "t", EDL, SEARCH + "what is left of 2,255 kg"), "drops_at_burn": fig(1, "1", EDL, "the lander drops out of it"),
            "drogue_d_m": fig(6.0, "m", EDL, SEARCH + "a 6 m disk, gap and band"), "drogue_cd": guess(0.55, "1", "such a parachute's drag for its cloth laid flat"),
            "drogue_most_mach": guess(1.6, "1", "it opens a little above the speed of sound"), "drogues_open_m": guess(150000.0, "m", "it opens as soon as the wind lets it"),
            "main_d_m": fig(16.7, "m", "https://ntrs.nasa.gov/api/citations/20240007788/downloads/Phase%20I%20and%20II%20Drop%20Test%20AIAA%202024%20Paper%20V7.pdf", SEARCH + "16.7 m across"),
            "mains_open_m": guess(4000.0, "m", "about 20 minutes before it is let out")}, ends(1.9), [[0, 1], [0.78, 0.9], [1, 0.4]], 2028),
    ]


def designs():
    rows = [{"key": "body", "part": "dragonfly-body"}, *({"key": f"rotors{i}", "part": "dragonfly-rotors", "on": "body", "place": "port", "point": f"r{i}", "sym": "rotors"} for i in range(1, 5)),
            {"key": "shield", "part": "dragonfly-shield", "on": "body", "place": "behind"}, {"key": "shell", "part": "dragonfly-shell", "on": "body", "place": "front", "sink_m": 1.3}]
    return [{"format": "sse.design/1", "id": "dragonfly-entry", "name": "Dragonfly, as it will come in", "class": "ship", "year": 2028,
             "about": "NASA's plan for landing on Titan in 2034. A heat shield and two parachutes bring it down for two hours through the thick air, then it drops out of its shell and flies the last kilometre on its own eight rotors; it has no main engine.",
             "made": {"build": {"format": "sse.build/1", "name": "Dragonfly, as it will come in", "parts": rows, "crew": 0}}}]
