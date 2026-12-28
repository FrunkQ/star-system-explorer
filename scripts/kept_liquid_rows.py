"""Rows for a liquid as a tank keeps it (DS1: a ship destroyed), what `sse.ship.flash_freeze` reads when it spills into
a vacuum: how warm it is kept, when it freezes, the heat to boil and to melt it, and the heat to warm it. Heats of
boiling and melting were read on 27 Dec 2026; the heat capacities that no page read gave are textbook figures from
memory, marked unverified (fudge row F-DS1-heat-capacity). A liquid gas is kept boiling at one atmosphere.
"""

LATENT = "wikipedia-latent-heat"
HEATS = "wikipedia-specific-heats"
SOURCES = {
    LATENT: ("Wikipedia, Latent heat, the table of heats of fusion and vaporisation with freezing and boiling points (read 27 Dec 2026)", None, "https://en.wikipedia.org/wiki/Latent_heat", "verified"),
    HEATS: ("Wikipedia, Table of specific heat capacities (read 27 Dec 2026)", None, "https://en.wikipedia.org/wiki/Table_of_specific_heat_capacities", "verified"),
}
# Kept at and freezes at, K; to boil and to melt, J/kg; to warm, J/kg K, and whether that was read.
ROWS = {
    "h2o": (293.15, 273.15, 2264705.0, 334000.0, 4180.0, False),
    "ch4": (111.55, 90.55, 511000.0, 59000.0, 3480.0, False),
    "nh3": (239.81, 195.41, 1369000.0, 332170.0, 4700.0, True),
    "n2": (77.15, 63.15, 200000.0, 25700.0, 2040.0, False),
    "o2": (90.15, 54.15, 213000.0, 13900.0, 1700.0, False),
    "h2": (20.15, 14.15, 455000.0, 58000.0, 9700.0, False),
}
FROM_MEMORY = "the liquid near its boiling point (water at room temperature); textbook figure from memory, not read"


def apply(substances, val):
    """Add the rows, in place."""
    by = {s["id"]: s for s in substances}
    for sid, (kept, freezes, boil, melt, heat, read) in ROWS.items():
        room = sid == "h2o"
        by[sid]["kept_liquid"] = {
            "kept_k": val(kept, "K", "fudge-register", note="room temperature: how a tank keeps it") if room else val(kept, "K", LATENT, note="boiling at one atmosphere: how a tank keeps it"),
            "freezes_k": val(freezes, "K", LATENT),
            "boiling_heat": val(boil, "J kg-1", LATENT),
            "melting_heat": val(melt, "J kg-1", LATENT),
            "heat_capacity": val(heat, "J kg-1 K-1", HEATS, "unverified") if read else val(heat, "J kg-1 K-1", "fudge-register", "unverified", note=FROM_MEMORY),
        }
