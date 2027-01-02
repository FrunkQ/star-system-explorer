"""A barge that rockets land on at sea (FL5), after the ones SpaceX has used since 2015: a flat cargo barge with its deck
built out at both sides, engines at its corners to hold it in place, and nobody aboard.

Its length, beam, depth and what it carries are published; its own weight is not, and is what is left of what it pushes
aside when fully laden. How deep it sits, how it rides the waves and what a rocket on it does to that is worked out, in
whatever liquid it lies on.
"""
from vehicle_kit import SQUARE, box, ends, form, hull, loft, paint, rods, solids

L, BEAM, WIDE = 91.4, 30.5, 52.0
DEEP, KEEL = 6.1, 3.0
TOP = DEEP - KEEL
SOURCES = {
    "drone-ship-customs": {"name": "Customs Today, SpaceX unveils autonomous drone ship for landing reusable rockets", "url": "https://customstoday.media/spacex-unveils-autonomous-drone-ship-for-landing-reusable-rockets/", "licence": "facts only"},
    "drone-ship-maritime": {"name": "The Maritime Executive, SpaceX May Have the Largest Unmanned Merchant Vessel in Operation", "url": "https://maritime-executive.com/article/spacex-may-have-the-largest-unmanned-merchant-vessel-in-operation", "licence": "facts only"},
}
STEEL, DECK, DARK, WHITE, YELLOW = paint("#3a4046", "paint-tank"), paint("#4c5054"), paint("#232629"), paint("#d9d9d4"), paint("#d3a02c")


def shape():
    mid, wing = L / 2, WIDE / 2
    b = BEAM / 2
    return form(L, wing, [
        # The hull: raked under at bow and stern.
        hull([(0.0, [b, 1.5], {"off": [0, TOP - 1.7]}), (6.0, [b, (DEEP - 0.2) / 2], {"off": [0, (TOP - 0.2 - KEEL) / 2]}), (L - 7.0, [b, (DEEP - 0.2) / 2], {"off": [0, (TOP - 0.2 - KEEL) / 2]}), (L, [b, 1.3], {"off": [0, TOP - 1.5]})], outline=SQUARE, **STEEL),
        box(0.0, L, -b, b, TOP - 0.2, TOP, **DECK),
        # The deck built out over the sea at both sides, on struts.
        box(14.0, L - 14.0, b - 0.1, wing, TOP - 0.7, TOP, mirror="y", **DECK),
        rods([[[x, b, -0.6], [x, wing - 1.0, TOP - 0.7], 0.28] for x in (17, 27, 37, 47, 57, 67, 74)], 0.28, mirror="y", **STEEL),
        # The mark to land on.
        hull([(0, 12.0), (0.03, 12.0)], at=[mid, 0, TOP], aim=[0, 0, 1], **WHITE),
        hull([(0, 11.2), (0.05, 11.2)], at=[mid, 0, TOP], aim=[0, 0, 1], **DECK),
        rods([[[mid - 5.5, -5.5, TOP + 0.03], [mid + 5.5, 5.5, TOP + 0.03], 0.35], [[mid - 5.5, 5.5, TOP + 0.03], [mid + 5.5, -5.5, TOP + 0.03], 0.35]], 0.35, **WHITE),
        # Engines at its four corners, and the works behind blast walls at each end.
        *[box(x, x + 3.0, b - 3.6, b - 0.6, TOP, TOP + 3.2, mirror="y", **DARK) for x in (6.0, L - 9.0)],
        rods([[[x, b + 0.7, TOP + 0.5], [x, b + 0.7, -4.6], 0.45] for x in (7.5, L - 7.5)], 0.45, mirror="y", **YELLOW),
        *[box(x, x + 6.1, -8.0, -5.5, TOP, TOP + 2.6, array=[{"n": 3, "step": [0, 5.2, 0]}], **WHITE) for x in (3.0, L - 9.4)],
        *[box(x, x + 0.4, -9.5, 9.5, TOP, TOP + 4.2, **DARK) for x in (10.2, L - 10.6)],
        rods([[[2.0, 0, TOP], [2.0, 0, TOP + 11.0], 0.12], [[2.0, -1.6, TOP + 9.5], [2.0, 1.6, TOP + 9.5], 0.06]], 0.1, **WHITE),
    ], [], "ours: drawn from photographs of the barges at work")


def parts():
    cited = lambda v, u, why, src: {"v": v, "unit": u, "src": src, "mark": "derived", "why": why, "check": "unverified"}
    est = lambda v, u, why: {"v": v, "unit": u, "src": "authored", "mark": "estimated", "why": why}
    s = shape()
    return [{"id": "landing-barge", "name": "Landing barge", "kind": "truss", "alone": True, "points": ends(L), "figures": {
        "mass_t": est(2900.0, "t", "what it pushes aside fully laden, about 12,900 t at 4.9 m deep, less the 10,000 t it is said to carry"),
        "waterplane_m2": cited(round(L * BEAM * 0.96, 1), "m2", "its published length by its beam (300 by 100 feet), less its raked ends", "drone-ship-customs"),
        "hull_deep_m": cited(DEEP, "m", "20 feet, keel to deck", "drone-ship-customs"),
        "hull_keel_m": est(KEEL, "m", "its bottom below the line its shape is drawn from"),
        "load_t": cited(10000.0, "t", "its published deadweight", "drone-ship-maritime"),
        "deck_rated_kg": est(100000.0, "kg", "three or four times the empty boosters that have stood on one"),
    }, "shape": {"hint": "box", "length_m": L, "radius_m": WIDE / 2, "span_m": WIDE, "solids": solids(s), "shape_src": "ours"},
        "scale": {"law": "fixed", "stretch": False, "widen": False, "src": "comes in one size"}, "form": s, "year": 2015, "year_src": "when the first of them went to sea"}]


def designs():
    return [{"format": "sse.design/1", "id": "landing-barge", "name": "Landing barge", "class": "vehicle", "year": 2015, "vehicle": {"moves": "floats"},
             "about": "A flat cargo barge that holds itself in place at sea for a rocket to land on, with nobody aboard. It is towed out and has no main engine. Put it on any sea and land on it: how it floats and rides the waves is worked out there.",
             "made": {"build": {"format": "sse.build/1", "name": "Landing barge", "parts": [{"key": "hull", "part": "landing-barge"}]}}}]
