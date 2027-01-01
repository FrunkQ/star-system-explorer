"""Write packs/base-physics/formulas/comet.json: the blocks that say what an
icy body does near its star (track SB, "Show Halley's comet properly"): how
much sunlight its ice takes, how fast the ice turns to gas, how far the gas
and the dust go, how hard starlight and the star's wind push them, and how
much they shine. For any ice, any body and any star: crates/sse-small
(comet.rs, comet_light.rs) runs them, and no block knows a name.
Run: python3 scripts/build-comet-blocks.py (--check says whether it is stale)"""
import json
import math
import os
import sys

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "packs", "base-physics", "formulas", "comet.json")

CA79 = ("Cowan, J. J. and A'Hearn, M. F. 1979, The Moon and the Planets 21, 155: vaporization of comet nuclei, light curves and life times.", "https://doi.org/10.1007/BF00897085")
WH51 = ("Whipple, F. L. 1951, The Astrophysical Journal 113, 464: a comet model, II. Physical relations for comets and meteors.", "https://doi.org/10.1086/145416")
HA57 = ("Haser, L. 1957, Bulletin de la Société Royale des Sciences de Liège 43, 740: the spread of light in the head of a comet.", "https://ui.adsabs.harvard.edu/abs/1957BSRSL..43..740H")
FP68 = ("Finson, M. L. and Probstein, R. F. 1968, The Astrophysical Journal 154, 327: a theory of dust comets, I. Model and equations.", "https://doi.org/10.1086/149761")
BI67 = ("Biermann, L., Brosowski, B. and Schmidt, H. U. 1967, Solar Physics 1, 254: the interaction of the solar wind with a comet.", "https://doi.org/10.1007/BF00150860")
AH84 = ("A'Hearn, M. F. et al. 1984, The Astronomical Journal 89, 579: comet Bowell 1980b (light scattered by a comet's dust).", "https://doi.org/10.1086/113552")
AH95 = ("A'Hearn, M. F. et al. 1995, Icarus 118, 223: the ensemble properties of comets, results from narrowband photometry of 85 comets, 1976 to 1992.", "https://doi.org/10.1006/icar.1995.1190")

# Where in the source each relation stands, in words.
WHERE = {"sunlight_taken": "the energy balance of an icy surface: sunlight taken up", "ice_to_gas": "the energy balance of an icy surface: gas leaving freely",
         "heat_balance": "the energy balance of an icy surface: heat given out", "wake_distance": "the energy balance of an icy surface, solved for distance",
         "sets_off": "gas leaving a small nucleus for good", "trapped_gas": "the energy balance per ice; the carrier rule is this pack's", "gas_reach": "the scale lengths of the coma",
         "dust_carried": "dust freed as the ice it is bound in goes", "grain_lift": "the largest particle the gas can lift", "grain_speed": "the speed of particles leaving the nucleus",
         "dust_face": "the grain size distribution and its moments", "dust_shine": "the definition of albedo times filling factor", "grain_pull": "the equation of motion, gravity less radiation pressure",
         "still_shining": "the density of a daughter species", "gas_shine": "fluorescence efficiencies, scaled by distance",
         "wind_standoff": "mass loading ahead of the comet and the bow shock", "ion_tail": "momentum of the loaded wind"}

atoms = []
AU, LSUN, R, SB, G = 149597870700.0, 3.828e26, 8.31446261815324, 5.670374419e-8, 6.6743e-11
SHEET = {"au": ("sheet/au", "constant.au", "m", "astronomical unit"), "Ls": ("sheet/L_sun", "constant.L_sun", "W", "the Sun's light"),
         "Rg": ("sheet/R_gas", "constant.R_gas", "J mol-1 K-1", "gas constant"), "sb": ("sheet/sigma_SB", "constant.sigma_SB", "W m-2 K-4", "Stefan-Boltzmann constant"),
         "G": ("sheet/G", "constant.G", "m3 kg-1 s-2", "gravitational constant")}


def atom(id_, ins, outs, refs, shown, name, formula, curious, science, f, examples, consts=(), params=()):
    """ins, outs: (port, letter, kind, unit, name). params: (name, letter, default, range, says)."""
    def side(rows):
        return {l: {"kind": k, "unit": u, "name": n} for _, l, k, u, n in rows}
    a = {"id": "sse.comet." + id_, "version": "1.0.0", "cost": "trivial",
         "inputs": [{"port": p, "letter": l} for p, l, *_ in ins], "outputs": [{"port": p, "letter": l} for p, l, *_ in outs]}
    inputs = side(ins)
    if consts:
        a["constants"] = {c: SHEET[c][0] for c in consts}
        inputs.update({c: dict(zip(("kind", "unit", "name"), SHEET[c][1:])) for c in consts})
    if params:
        a["params"] = [{"param": p, "letter": l, "default": d, "range": r, "description": s} for p, l, d, r, s in params]
        inputs.update({l: {"kind": "model." + p, "unit": "1", "name": s} for p, l, d, r, s in params})
    eq = []
    for e in examples:
        row = dict(zip([i[1] for i in ins], e))
        row.update(zip([o[1] for o in outs], f(*e)))
        eq.append(dict(row, tolerance=1e-4))
    text, url = refs[0]
    a.update({"references": [t + " " + u for t, u in refs], "shown": shown,
              "equation": {"name": name, "formula": formula, "inputs": inputs, "outputs": side(outs),
                           "source": {"text": text, "url": url, "where": WHERE[id_]}, "explain": {"curious": curious, "science": science}, "examples": eq}})
    atoms.append(a)


L = ("luminosity", "L", "star.luminosity", "W", "light the star gives off")
D = ("distance", "d", "orbit.semi_major_axis", "m", "distance from the star")
GAS = ("gas_rate", "Q", "comet.gas_rate", "kg s-1", "gas the body gives off each second")
V = ("gas_speed", "v", "plume.gas_speed", "m s-1", "how fast the gas leaves")
RHO = ("grain_density", "p", "dust.grain_density", "kg m-3", "density of a dust grain")

ALB = ("albedo", "A", "comet.albedo", "1", "share of light the surface sends straight back")
PH = ("phase_integral", "q", "comet.phase_integral", "1", "how that light spreads over all directions")
FACING = ("facing", "s", "comet.facing", "1", "how squarely the ice faces the star: 1 right under it, a quarter averaged over a turning ball")
atom("sunlight_taken", [L, D, ALB, PH, FACING], [("absorbed", "a", "comet.sunlight", "W m-2", "starlight each square metre of ice takes up")], [CA79],
     "a = (1 − A q) s L / 4πd²", "Starlight the ice takes up", "a = (1 - clamp(A * q, 0, 1)) * s * L / (4 * pi * d * d)",
     "A comet is as dark as coal, so it keeps nearly all the sunlight that falls on it. That heat is what wakes it.",
     "The inverse-square law, less what the surface reflects (Bond albedo = geometric albedo times the phase integral).",
     lambda L, d, A, q, s: ((1 - A * q) * s * L / (4 * math.pi * d * d),), [(3.8e26, 1.5e11, .04, .3, 1.0), (3.8e26, 5 * 1.5e11, .04, .3, .25)])

T = ("temperature", "T", "comet.ice_temperature", "K", "how warm the ice is")
atom("ice_to_gas", [("vapour_pressure", "P", "material.vapour_pressure", "Pa", "pressure of its vapour at that temperature"), ("molar_mass", "M", "material.molar_mass", "kg mol-1", "mass of a mole of it"), T],
     [("flux", "z", "comet.gas_flux", "kg m-2 s-1", "ice turning to gas each second from each square metre")], [CA79],
     "z = P √(M / 2πRT)", "How fast ice turns to gas in empty space", "z = P * sqrt(M / (2 * pi * Rg * T))",
     "In space ice never melts. It goes straight to gas, and a few degrees warmer makes it go many times faster.",
     "The Hertz-Knudsen rate into a vacuum, every molecule that leaves staying gone. Gas that falls back from the coma (up to a quarter near the star) is left out.",
     lambda P, M, T: (P * math.sqrt(M / (2 * math.pi * R * T)),), [(0.1, .02, 200.0), (1e-3, .045, 90.0)], ("Rg",))

atom("heat_balance", [T, ("flux", "z", "comet.gas_flux", "kg m-2 s-1", "ice turning to gas each second from each square metre"), ("latent_heat", "l", "comet.latent_heat", "J kg-1", "heat it takes to turn a kilogram of the ice to gas"), ("emissivity", "e", "comet.emissivity", "1", "how well the surface glows with heat")],
     [("given_out", "H", "comet.sunlight", "W m-2", "heat leaving each square metre"), ("ice_share", "x", "comet.ice_share", "1", "share of that heat the ice takes as it turns to gas")], [CA79],
     "H = εσT⁴ + z l", "Where the heat goes", "H = e * sb * T ^ 4 + z * l\nx = z * l / H",
     "Far from the star a comet sheds its warmth as a faint glow. Close in, nearly all of it goes into boiling ice away, and the comet wakes.",
     "Radiation and sublimation from a surface in balance with the starlight it takes; heat led down into the nucleus is left out. The ice's temperature is where this equals the light taken up, found by halving.",
     lambda T, z, l, e: (e * SB * T ** 4 + z * l, z * l / (e * SB * T ** 4 + z * l)), [(200.0, 1.3e-4, 2.8e6, .9), (150.0, 1e-8, 2.8e6, .9)], ("sb",))

atom("wake_distance", [("absorbed", "a", "comet.sunlight", "W m-2", "starlight each square metre takes up where it wakes"), L, ALB, PH, FACING],
     [("wakes_at", "w", "orbit.semi_major_axis", "m", "distance inside which the ice is awake")], [CA79],
     "d = √((1 − A q) s L / 4πa)", "How near the star an ice wakes", "w = sqrt((1 - clamp(A * q, 0, 1)) * s * L / (4 * pi * a))",
     "Water ice wakes inside about three times the Earth's distance from the Sun. Frozen carbon monoxide wakes far beyond Neptune. Near a brighter star both wake further out.",
     "The light-taken law turned round.", lambda a, L, A, q, s: (math.sqrt((1 - A * q) * s * L / (4 * math.pi * a)),), [(200.0, 3.8e26, .04, .3, 1.0)])

atom("sets_off", [("wakes_at", "w", "orbit.semi_major_axis", "m", "distance inside which the ice is awake"), D, V, ("escape_speed", "e", "body.escape_velocity", "m s-1", "speed it takes to leave the body for good")],
     [("awake", "k", "comet.over_wake", "1", "how far inside its waking distance the ice is: awake above 1"), ("gets_away", "x", "comet.gas_over_escape", "1", "gas speed over the speed it takes to leave: away above 1")], [WH51],
     "k = d_wake / d,  x = v / v_escape", "Whether a body can grow a tail", "k = w / d\nx = v / e",
     "It takes two things to grow a tail: ice near enough its star to turn to gas, and a body small enough to let the gas go. Icy moons have the first and not the second.",
     "The comet chain starts where both are above 1. Gas slower than the escape speed falls back or stays as air.",
     lambda w, d, v, e: (w / d, v / e), [(4e11, 1.3e11, 840.0, 2.3), (4e11, 1.3e11, 840.0, 2000.0)])

atom("trapped_gas", [("free_rate", "f", "comet.gas_rate", "kg s-1", "gas it would give off lying bare"), ("under_dust", "k", "comet.under_dust", "1", "share of that which gets out through the dust above it"), ("carrier_rate", "w", "comet.gas_rate", "kg s-1", "gas the ice it is trapped in gives off (none while that ice sleeps)"),
      ("share", "x", "comet.ice_mix", "1", "its share of the ice"), ("carrier_share", "y", "comet.ice_mix", "1", "the carrier's share of the ice")],
     [("gas_rate", "Q", "comet.gas_rate", "kg s-1", "gas it gives off")], [CA79],
     "Q = max(k f, w x / y)", "Gas that leaves with the ice it is trapped in", "Q = max(k * f, w * x / y)",
     "Frozen gases hide inside water ice like bubbles. When the water goes, they go with it.",
     "A minor ice leaves at the rate its carrier frees it, or at its own rate through the dust above, whichever is more.",
     lambda f, k, w, x, y: (max(k * f, w * x / y),), [(100.0, .1, 1000.0, .1, .8), (100.0, .1, 0.0, .1, .8)])

atom("gas_reach", [V, ("lifetime", "t", "comet.gas_lifetime", "s", "how long its molecules last in sunlight at the Earth's distance from the Sun"), D, L],
     [("lifetime_here", "u", "comet.gas_lifetime", "s", "how long they last here"), ("reach", "r", "comet.coma_radius", "m", "how far the gas gets before sunlight breaks it")], [HA57],
     "r = v t (d/au)² / (L/L☉)", "How big the cloud of gas grows", "u = t * (d / au) ^ 2 * Ls / L\nr = v * u",
     "The cloud round a comet can be larger than the Sun, all from a lump of ice the size of a city.",
     "Haser's scale length: outflow speed times lifetime against starlight, which goes as the light falling on it. The star's ultraviolet is taken to follow its whole light.",
     lambda v, t, d, L: (t * (d / AU) ** 2 * LSUN / L, v * t * (d / AU) ** 2 * LSUN / L), [(800.0, 83000.0, 1.5e11, 3.8e26), (1000.0, 83000.0, .6 * 1.5e11, 3.8e26)], ("au", "Ls"))

atom("dust_carried", [GAS, ("ice", "i", "comet.ice_in_body", "1", "share of the body that is ice, by mass")],
     [("dust_rate", "N", "comet.dust_rate", "kg s-1", "dust let go each second")], [WH51],
     "N = Q (1 − i) / i", "Dust let go with the gas", "N = Q * (1 - i) / i",
     "A comet is a dusty snowball. As the snow leaves, the dust mixed through it is left with nothing to hold it.",
     "The body wears away evenly, so what leaves has its own make-up. Grains too big for the gas to lift are left out by the next step; falling back is not counted.",
     lambda Q, i: (Q * (1 - i) / i,), [(20000.0, .25), (200.0, .5)])

M = ("mass", "M", "body.mass", "kg", "mass of the body")
RR = ("radius", "r", "body.radius", "m", "radius of the body")
DRAG = ("drag", "c", 2.0, [0.5, 4], "drag of thin gas on a grain")
atom("grain_lift", [GAS, V, M, RHO], [("largest", "b", "comet.largest_grain", "m", "radius of the largest grain the gas carries off")], [WH51],
     "b = 3 c Q v / (16π G M ρ)", "The largest grain the gas can carry off", "b = 3 * c * Q * v / (16 * pi * G * M * p)",
     "On a comet you could throw a boulder into space by hand. The gas lifts stones as big as footballs.",
     "The speed the gas gives a grain from the lit side set equal to the body's escape speed.",
     lambda Q, v, M, p: (3 * 2 * Q * v / (16 * math.pi * G * M * p),), [(20000.0, 840.0, 2.2e14, 800.0)], ("G",), (DRAG,))

SIZE = ("grain_radius", "a", "dust.grain_radius", "m", "radius of the grain")
atom("grain_speed", [GAS, V, M, RR, RHO, SIZE], [("speed", "u", "comet.grain_speed", "m s-1", "how fast the grain leaves the body behind")], [WH51],
     "w² = 3cQv / 8πraρ,  u² = w²v²/(w² + v²) − 2GM/r", "How fast the gas throws a grain", "w = 3 * c * Q * v / (8 * pi * r * a * p)\nu = sqrt(max(w * v * v / (w + v * v) - 2 * G * M / r, 0))",
     "Fine dust nearly keeps up with the gas. Sand drifts off at walking pace to a car's.",
     "Whipple's drag of an outflow that thins as the square of the distance, held below the gas's own speed, less the body's pull. The gas leaves one half of the body, the lit one.",
     lambda Q, v, M, r, p, a: (math.sqrt(max((lambda w: w * v * v / (w + v * v))(3 * 2 * Q * v / (8 * math.pi * r * a * p)) - 2 * G * M / r, 0)),),
     [(20000.0, 840.0, 2.2e14, 5500.0, 800.0, 1e-3), (20000.0, 840.0, 2.2e14, 5500.0, 800.0, 1e-6)], ("G",), (DRAG,))

atom("dust_face", [("from_radius", "a", "dust.grain_radius", "m", "smallest radius counted"), ("to_radius", "b", "dust.grain_radius", "m", "largest radius counted"), ("smallest", "s", "dust.grain_radius", "m", "smallest grain let go"), ("largest", "g", "dust.grain_radius", "m", "largest grain let go"), RHO],
     [("face", "f", "comet.dust_face", "m2 kg-1", "area those grains show the light, for each kilogram of all the dust")], [FP68],
     "f = 3(√(s/a) − √(s/b)) / 4ρs(√(g/s) − 1)", "How much area dust shows the light", "f = 3 * (sqrt(s / a) - sqrt(s / b)) / (4 * p * s * (sqrt(g / s) - 1))",
     "Nearly all a comet's dust by weight is pebbles, and nearly all its light comes from grains finer than smoke.",
     "Spheres numbered as their radius to the power −3.5, the law Giotto found at Halley (−3.5 ± 0.2; Fulle et al. 1995) and the one a shattering cascade settles to.",
     lambda a, b, s, g, p: (3 * (a ** -.5 - b ** -.5) / (4 * p * (g ** .5 - s ** .5)),), [(3e-7, 1e-6, 3e-7, .1, 800.0), (1e-4, 1e-2, 3e-7, .1, 800.0)])

atom("dust_shine", [("area", "s", "comet.dust_area", "m2", "area the grains show the light"), ("albedo", "A", "comet.albedo", "1", "geometric albedo of a grain")],
     [("shine", "j", "comet.dust_shine", "m2", "light it sends each way, for each unit of starlight on it: candela for a lux")], [AH84],
     "j = A s / π", "Light the dust sends back", "j = A * s / pi",
     "A comet's tail is sunlight on soot, so thinly spread that stars shine through it.",
     "The definition of geometric albedo. The same each way: real dust sends several times more light on past it than back (the phase function is not in yet).",
     lambda s, A: (A * s / math.pi,), [(1e12, .04)])

atom("grain_pull", [M[:2] + ("star.mass", "kg", "mass of the star"), ("light_push", "b", "dust.radiation_beta", "1", "starlight's push over the star's pull")],
     [("pull", "k", "comet.pull", "m3 s-2", "the star's pull left on the grain, times the distance squared")], [FP68],
     "k = G M (1 − β)", "The star's pull on a grain its light pushes", "k = G * M * (1 - b)",
     "The finest dust feels sunlight push harder than gravity pulls, so it is blown away for good. That is why a dust tail fans out and curves.",
     "Both go as one over the distance squared, so a grain falls as if the star weighed less. Where β passes one it is driven off.",
     lambda M, b: (G * M * (1 - b),), [(2e30, .5), (2e30, 2.0)], ("G",))

atom("still_shining", [("made", "q", "comet.molecule_rate", "s-1", "molecules given off each second"), ("age", "t", "comet.age", "s", "how long ago they left"), ("made_after", "a", "comet.gas_lifetime", "s", "how long until they become the kind that shines (0: they start so)"), ("lasts", "b", "comet.gas_lifetime", "s", "how long that kind lasts")],
     [("shining", "n", "comet.molecule_rate", "s-1", "shining molecules left from each second of that time")], [HA57],
     "n = q b/(b − a) (e^(−t/b) − e^(−t/a))", "Molecules still shining after a time", "n = q * b / (b - a) * (exp(0 - t / b) - (if a > 0 then exp(0 - t / a) else 0))",
     "Much of what glows was never in the ice: sunlight breaks the gas and the pieces shine, green ones near the middle and blue ones blown down the tail.",
     "Haser's parent and daughter decay written by age. The two lifetimes must differ.",
     lambda q, t, a, b: (q * b / (b - a) * (math.exp(-t / b) - (math.exp(-t / a) if a > 0 else 0)),), [(1e27, 5e4, 2.2e4, 6.6e4), (1e27, 5e4, 0.0, 6.6e4)])

atom("gas_shine", [("molecules", "n", "comet.molecules", "1", "how many molecules"), ("each", "g", "comet.glow_each", "W", "light each gives at the Earth's distance from the Sun"), D, L],
     [("power", "P", "comet.glow_power", "W", "light they give")], [AH95],
     "P = n g (au/d)² L/L☉", "How brightly the gas glows", "P = n * g * (au / d) ^ 2 * L / Ls",
     "The gas takes in sunlight and gives it back as its own colours: green from pairs of carbon atoms, blue from broken carbon monoxide.",
     "Resonance fluorescence, which goes as the starlight falling on each molecule.",
     lambda n, g, d, L: (n * g * (AU / d) ** 2 * L / LSUN,), [(1e32, 4.5e-20, 1.5e11, 3.8e26)], ("au", "Ls"))

WD = ("wind_density", "w", "wind.density", "kg m-3", "density of the star's wind there")
WS = ("wind_speed", "u", "wind.speed", "m s-1", "speed of the star's wind")
atom("wind_standoff", [GAS, ("ionised", "k", "comet.ionised_rate", "s-1", "share of its molecules losing an electron each second"), V, WD, WS],
     [("standoff", "r", "comet.standoff", "m", "how far out the wind is held off")], [BI67],
     "r = 3 Q k / (4π v ρ u)", "How far off the gas holds the star's wind", "r = 3 * Q * k / (4 * pi * v * w * u)",
     "The wind from the star runs into the comet's gas as a river runs into a bridge, and piles up in a wave bigger than the Sun.",
     "The wind slows sharply once it has picked up about a third of its own mass in new ions. At Halley this gives about half a million kilometres; Giotto crossed the wave at 1.1 million on its flank.",
     lambda Q, k, v, w, u: (3 * Q * k / (4 * math.pi * v * w * u),), [(20000.0, 4e-7, 840.0, 1.2e-20, 4.4e5)])

atom("ion_tail", [("ion_rate", "i", "comet.ion_rate", "kg s-1", "ions made each second"), ("standoff", "r", "comet.standoff", "m", "how far out the wind is held off"), WD, WS],
     [("half_width", "h", "comet.tail_half_width", "m", "half the width of the tail of gas"), ("speed", "s", "comet.tail_speed", "m s-1", "how fast it is swept along")], [BI67],
     "s = ρu²A / (ρuA + i),  A = π(k r)²", "How fast the star's wind sweeps the ions away", "h = k * r\nA = pi * h * h\ns = w * u * u * A / (w * u * A + i)",
     "Once a molecule has lost an electron the star's wind catches it and drags it straight back, hundreds of kilometres each second. That makes the thin blue tail.",
     "The wind through the tail's width shares its momentum with the ions it picks up. The tail's width is a set share of where the wind is held off.",
     lambda i, r, w, u: ((lambda A: (.5 * r, w * u * u * A / (w * u * A + i)))(math.pi * (.5 * r) ** 2)), [(600.0, 5e8, 1.2e-20, 4.4e5)], (), (("tail_share", "k", .5, [.01, 1], "half the tail's width, over how far the wind is held off"),))

text = json.dumps({"format": "sse.formulas/1", "family": "comet",
                   "about": "Physics blocks whose maths is a formula: what an icy body does near its star (track SB): its ice wakes, gas carries dust off, starlight and the star's wind sweep both into tails, and they shine. Run by crates/sse-small comet.rs and comet_light.rs.",
                   "atoms": atoms}, indent=1, ensure_ascii=False) + "\n"
if "--check" in sys.argv:
    with open(OUT, encoding="utf-8") as f:
        if f.read() != text:
            sys.exit("comet.json is stale: run python3 scripts/build-comet-blocks.py")
else:
    with open(OUT, "w", encoding="utf-8") as f:
        f.write(text)
