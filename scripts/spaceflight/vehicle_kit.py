"""What a vehicle's parts are written with: boxes, wheels and the frame everything on it shares. Used by the Mars rovers
(rovers_mars.py) and by the packs' own working vehicles.

A vehicle is a chassis, wheels on its `port` points, and overlays drawn in the chassis's own frame (metres: x from its tail
to its nose, y to its left, z up), each put on `front` and sunk by the chassis's length so that the frames lie together.
Looks (`form`) change no figure. A wheel's own x runs from its inner side out.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from form_kit import around, form, hull, rods  # noqa: E402,F401

SQUARE = [[-1, 1], [1, 1], [1, -1], [-1, -1]]
FIXED = {"law": "fixed", "stretch": False, "widen": False}


def paint(colour, material="paint-smooth", **kw):
    return {"material": material, "colour": colour, **kw}


def box(x0, x1, y0, y1, z0, z1, *, nose=None, tail=None, **kw):
    """A box; `nose` and `tail` give that end its own (y0, y1, z0, z1)."""
    at = lambda e: ([(e[1] - e[0]) / 2, (e[3] - e[2]) / 2], {"off": [(e[0] + e[1]) / 2, (e[2] + e[3]) / 2]})
    a, b = at(tail or (y0, y1, z0, z1)), at(nose or (y0, y1, z0, z1))
    return hull([(x0, *a), (x1, *b)], outline=SQUARE, **kw)


def loft(*cuts, corner=0.0, **kw):
    """A hull with flat sides through cuts of (x, half width, z0, z1), its corners cut off by `corner` of its size."""
    c = 1 - corner
    ring = [[-c, 1], [c, 1], [1, c], [1, -c], [c, -1], [-c, -1], [-1, -c], [-1, c]] if corner else SQUARE
    return hull([(x, [w, (z1 - z0) / 2], {"off": [0, (z0 + z1) / 2]}) for x, w, z0, z1 in cuts], outline=ring, **kw)


def tilted(at, aim, long, wide, high, **kw):
    """A box standing on a point, `long` the way it is aimed."""
    return hull([(0, [wide / 2, high / 2]), (long, [wide / 2, high / 2])], outline=SQUARE, at=at, aim=aim, **kw)


def tube(at, aim, long, r, r1=None, **kw):
    return hull([(0, r), (long, r if r1 is None else r1)], at=at, aim=aim, **kw)


def plate(outline, z, thick=0.02, **kw):
    """A flat sheet lying level at a height, its outline in the vehicle's x and y."""
    return {"family": "panel", "outline": outline, "thick_m": thick, "at": [0, 0, z], **kw}


def wheel(W, R, *, tyre, hub, cleats=24, cleat=0.012, cleat_wide=None, slant=0.0, bulge=0.0, rim=0.8, spokes=0, disc=0.55, cap="#8f9296", cleat_colour=None, seat=0.12, why=""):
    """A wheel: its tread with bars across it (slanted, both ways, for loose ground), its rim, and a disc or spokes to the hub. `seat` is how far in from the edge the disc meets the rim."""
    edge = R * (1 - bulge)
    b = [hull([(0, edge * 0.94), (0.06 * W, edge), (0.5 * W, R), (0.94 * W, edge), (W, edge * 0.94)], curved=bool(bulge), ends=["open", "open"], **tyre),
         hull([(0, rim * edge), (0.03 * W, edge * 0.94, {"hard": True}), (0.97 * W, edge * 0.94, {"hard": True}), (W, rim * edge)], ends=["open", "open"], **hub)]
    if spokes:
        b.append(rods([[[disc * W, 0, 0.14 * R], [disc * W, 0.12 * R, 0.55 * R]], [[disc * W, 0.12 * R, 0.55 * R], [disc * W, 0, rim * edge]]], 0.03 * R, array=[around(spokes)], **hub))
        b.append(hull([(0, rim * edge * 1.02), (W, rim * edge * 1.02)], ends=["open", "open"], **hub))
    else:
        b.append(hull([(seat * W, rim * edge), (disc * W, 0.86 * rim * edge), (min(0.98, disc + 0.22) * W, 0.4 * R), (min(1.0, disc + 0.3) * W, 0.22 * R)], **hub))
        b.append(tube([disc * W, 0, 0.62 * rim * edge], [1, 0, 0], 0.12 * W, 0.045 * R, sides=6, array=[around(8)], **paint(cap)))
    b.append(hull([(-0.12 * W, 0.2 * R), (min(1.04, disc + 0.36) * W, 0.17 * R)], **paint(cap)))
    wide = cleat_wide or 0.05 * R
    bar = {**tyre, **({"colour": cleat_colour} if cleat_colour else {})}
    if slant:
        for s in (1, -1):
            b.append(tilted([0.5 * W, 0, R], [s, slant, -0.1 * bulge - 0.12 * slant], 0.5 * W * math.hypot(1, slant), wide, 2 * cleat, array=[around(cleats)], **bar))
    elif cleats:
        b.append(tilted([0.02 * W, 0, edge + cleat * 0.3], [1, 0, 0], 0.96 * W, wide, 2 * cleat, array=[around(cleats)], **bar))
    return form(W, R, b, [], why)


def pt(id_, place, at, facing, size=0.8, lines=("power",)):
    return {"id": id_, "place": place, "size_m": size, "lines": list(lines), "at": at, "facing": facing}


def ends(L, size=0.8, lines=("power",)):
    return [pt("front", "front", [L, 0, 0], [1, 0, 0], size, lines), pt("behind", "behind", [0, 0, 0], [-1, 0, 0], size, lines)]


def hubs(places, size=0.8):
    """Wheel points w1, w2... from (x, y, z) on the left; the right side's follow, in the same order."""
    n = len(places)
    return [pt(f"w{i + 1 + (n if s < 0 else 0)}", "port", [x, s * y, z], [0, s, 0], size) for s in (1, -1) for i, (x, y, z) in enumerate(places)]


def railed(f, z):
    """The form with a thin rail down its whole length at a height, inside the frame: what a set of works bolts to, so it is as long as the vehicle it shares a frame with."""
    L = f["size"]["length_m"]
    rail = [[0, 0, z], [L, 0, z], 0.004]
    for b in sorted((b for b in f["bodies"] if b["family"] == "lattice" and not {"array", "at"} & set(b)), key=lambda b: "mirror" in b):
        if len(b["rods"]) < 32:
            b["rods"].append(rail)
            return f
    # One with no room for it is as long as its vehicle already, or working-vehicles.test.ts says so.
    if len(f["bodies"]) < 8:
        f["bodies"].append(rods([rail], 0.004, **paint("#7f8387")))
    return f


def solids(f, room=False):
    """The plain boxes of a form, for the views that draw a part without its form. Of a part people live in (`room`), only the
    hulls they are inside, round ones too with eight sides, so that what it holds is what its shape holds."""
    L, R, out = f["size"]["length_m"], f["size"]["radius_m"], []
    eight = [[math.cos(math.radians(22.5 - 45 * i)), math.sin(math.radians(22.5 - 45 * i))] for i in range(8)]
    for b in f["bodies"]:
        if b["family"] != "hull" or "aim" in b or "array" in b or (not room and ("at" in b or b.get("outline") is None)):
            continue
        outline, (ax, ay, az) = b.get("outline") or eight, b.get("at", [0, 0, 0])
        for s in (1, -1) if b.get("mirror") == "y" else (1,):
            st = []
            for q in b["stations"]:
                (w, h), (oy, oz) = q["r"] if isinstance(q["r"], list) else [q["r"]] * 2, [a + b for a, b in zip((ay, az), q.get("off", [0, 0]))]
                st.append({"at": round((q["x"] + ax) / L, 5), "corners": [[round((s * oy + s * a * w) / R, 5), round((oz + c * h) / R, 5)] for a, c in (outline if s < 0 else reversed(outline))]})
            out.append({"stations": st})
    if room:
        # Doors, glass and trim are small beside the hulls.
        most = max(held(b, L, R) for b in out)
        return [b for b in out if held(b, L, R) > 0.35 * most]
    # A part of rods and drums alone still has a middle: a bar down its length, never the block a part with no solids is drawn as.
    return out[:24] or [{"stations": [{"at": a, "corners": [[-0.2, 0.0], [0.2, 0.0], [0.2, 0.05], [-0.2, 0.05]]} for a in (0.1, 0.9)]}]


def held(b, L, R):
    """What a plain box holds, m3, as the kernel works it (crates/sse-nav/src/build.rs)."""
    pts = [(q["at"] * L, [(y * R, z * R) for y, z in q["corners"]]) for q in b["stations"]]
    area = lambda c: 0.5 * sum(c[i][0] * c[(i + 1) % len(c)][1] - c[(i + 1) % len(c)][0] * c[i][1] for i in range(len(c)))
    return sum((x1 - x0) / 6 * (area(f) + 4 * area([((p[0] + q[0]) / 2, (p[1] + q[1]) / 2) for p, q in zip(f, g)]) + area(g)) for (x0, f), (x1, g) in zip(pts, pts[1:]))


def lights(part_id, name, *, L, r, src, flux=4000, beam=30):
    """A headlamp."""
    return {"id": part_id, "name": name, "kind": "light", "shape": {"hint": "lathe", "length_m": L, "radius_m": r, "shape_src": src}, "light": {"flux_lm": flux, "beam_deg": beam, "colour_k": 5000, "efficacy_lm_w": 120}}
