"""What each engine's exhaust is made of, for the light of its engines in space (TV12): read by build-base-parts.py into
the parts pack's `jets`, and by crates/sse-nav/src/jets.rs. Every row is data a pack can answer with its own, looked at
first. The sums are blocks (sse.jet.*); fudge rows: docs/fudges/0780-ship-flight-track-tv/F-TV12-*.md."""

# Soot: 0.17% of the exhaust and 92 nm in radius at the lip (measured class: an Atlas III booster's plume).
SOOT = {"of": "graphite", "share": 0.0017, "radius_m": 9.2e-8, "blocks": 1.2, "albedo": 0.2, "emissivity": 0.5, "heat": 1900.0}
# Alumina from burned aluminium: molten in the chamber, so no colder than it freezes at when it leaves.
ALUMINA = {"of": "alumina", "share": 0.3, "radius_m": 4.5e-6, "blocks": 2.0, "albedo": 0.6, "emissivity": 0.3, "heat": 1800.0,
           "molten": True}
MEMORY = "round figures of the class from memory, unverified"


def _gas(mixes, u, heat_ratio, src, **more):
    return {"mixes": mixes, "u": u, "heat_ratio": heat_ratio, **more, "src": src}


def _lines(gas, at):
    return {"mixes": [gas], "lines": at, "src": f"the strongest lines of the singly charged gas by eye, with round shares: {MEMORY}"}


JETS = {
    "about": "What each mix's exhaust is made of, for the light an engine gives in space (TV12): its mean particle mass (u), heat capacity ratio, burning temperature, how brightly its clear gas glows, and the grains in it. One with no burning temperature is heated, by as much as its speed says. An engine burning a mix no row names shows its hot bell alone.",
    "exhausts": [
        _gas(["kerosene-oxygen"], 23.0, 1.2, f"ESA SP-557 (2004), Atlas III booster plume: soot share and grain size; the rest {MEMORY}", burns_k=3600.0, gas_share=0.01, grains=SOOT),
        _gas(["methane-oxygen"], 21.5, 1.2, f"burns with next to no soot: {MEMORY}", burns_k=3550.0, gas_share=0.005),
        _gas(["ethanol-oxygen"], 24.0, 1.2, f"watered alcohol, clear: {MEMORY}", burns_k=2950.0, gas_share=0.005),
        _gas(["hydrogen-oxygen"], 13.0, 1.22, f"steam and spare hydrogen, clear: {MEMORY}", burns_k=3300.0, gas_share=0.002),
        _gas(["hydrazine-nto", "aerozine-nto", "mmh-nto"], 21.0, 1.23, f"no soot, clear: {MEMORY}", burns_k=3200.0, gas_share=0.002),
        _gas(["solid-htpb", "solid-pban"], 29.0, 1.18, f"NASA SP and TM studies of alumina grains, 8 to 11 micrometres across: {MEMORY}", burns_k=3400.0, gas_share=0.01, grains=ALUMINA),
        _gas(["hydrogen"], 2.016, 1.3, "heated by a reactor or an arc: clear gas, with the hot core seen through it by its own glow (0.8 assumed)", gas_share=0.8),
        _lines("xenon", [[484.4, 0.2], [460.3, 0.1], [418.0, 0.08], [433.1, 0.08], [446.2, 0.08], [467.1, 0.08], [487.6, 0.06], [529.2, 0.13], [541.9, 0.13], [597.7, 0.06]]),
        _lines("krypton", [[435.5, 0.3], [473.9, 0.3], [461.9, 0.25], [557.0, 0.15]]),
        _lines("argon", [[488.0, 0.3], [434.8, 0.25], [476.5, 0.2], [514.5, 0.15], [454.5, 0.1]]),
        _lines("iodine", [[516.1, 0.3], [533.8, 0.25], [546.5, 0.25], [576.0, 0.2]]),
    ],
    # Hotter than this a gas is all charge, held off the walls by fields, and its light is not a hot throat's: none is claimed.
    "gas_to_k": 12000.0,
    "beam_half_deg": 1.0,
}

# Engines that burn their fuel and still let their bells glow: thin metal that sheds its heat to space (from memory, unverified).
# The rest are cooled by their own cold fuel or by a lining that burns away.
UNCOOLED = {"Merlin 1D-Vac", "R-4D-11", "LEROS 1b"}
