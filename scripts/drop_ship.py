"""How the app's armoured drop ship is drawn: the Kittiwake (base-parts, 37 m) and, at a smaller size, the Dunlin
(starship-parts, 17 m) and the one that bigger ships carry as cargo. One shape, so a change here reaches all of them.

Alex, 1 Jan 2027: "chunkier, more industrial and angry looking", "maybe more brutal", "but able to aerobrake"; "an obvious
docking port on the top and bottom"; "the actual engines are attached rather than swiveling in midair".

Metres at the Kittiwake's size: x from its stern, y to starboard, z up. Every body is a row of flat-sided outlines along x
(packages/renderer/src/solid-pieces.ts), convex and anticlockwise, at most 32 to a part.
"""
import math

R = 6.2
LONG = 37.0


def outline(belly, z_belly, chine, z_chine, shoulder, z_shoulder, roof, z_roof):
    """An armoured hull's outline: flat belly, chine, shoulder, flat roof; half-widths and heights."""
    right = [(belly, z_belly), (chine, z_chine), (shoulder, z_shoulder), (roof, z_roof)]
    return right + [(-y, z) for y, z in reversed(right)]


FULL = outline(4.7, -2.5, 6.2, -1.2, 4.75, 2.1, 2.9, 3.4)
# Its stern is one door (Alex, 2 Jan 2027: "the back would just be a big door"), so it stays nearly as tall and wide as the hull.
TAIL = outline(4.3, -2.2, 5.6, -1.0, 4.4, 2.0, 2.8, 3.1)

# A battering ram of a nose: a deep wedge with a brow over slit windows and a wide blunt prow (Alex chose it of three,
# 1 Jan 2027). (x, outline) from the front of the hold to the prow.
ROWS = [(0, TAIL), (7, FULL), (27, FULL), (29.5, outline(4.7, -2.5, 6.15, -1.2, 4.7, 2.1, 2.9, 3.35)), (31.6, outline(4.35, -2.4, 5.7, -1.15, 4.15, 0.95, 2.6, 1.6)),
        (35.6, outline(4.1, -2.1, 5.25, -1.05, 4.0, 0.72, 2.7, 1.2)), (37, outline(3.5, -1.5, 4.5, -0.85, 3.5, 0.3, 2.4, 0.75))]
# Stern to nose: the hold behind its ramp, the tank in two lengths, the cabin with a docking port above and below it, the nose.
HOLD_TO, TANKS_FROM_TO, CABIN_TO = 5.5, (5.5, 14.0, 26.8), 32.0
# Where its docking ports are, over and under the cabin.
DOCK_AT = 28.5


def mix(a, b, t):
    return [(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t) for p, q in zip(a, b)]


class Ship:
    """Each method gives a part's bodies as [(x, corners), ...] and a tone."""

    rows, front = ROWS, LONG

    def at(self, x):
        rows = self.rows
        for (a, f), (b, g) in zip(rows, rows[1:]):
            if x <= b:
                return mix(f, g, (x - a) / (b - a))
        return rows[-1][1]

    def between(self, x0, x1):
        return [x for x, _ in self.rows if x0 + 0.02 < x < x1 - 0.02]

    def hull(self, x0, x1, tone=None):
        return body(*[(x, self.at(x)) for x in [x0, *self.between(x0, x1), x1]], tone=tone)

    def slab(self, x0, x1, edge, t0, t1, high, bevel=0.35, tone=None, lift=0.0):
        """A plate bolted to one of the hull's faces on both sides: 0 belly to chine, 1 chine to shoulder, 2 shoulder to roof."""
        rows = []
        for x in [x0, x0 + bevel, *self.between(x0 + bevel, x1 - bevel), x1 - bevel, x1]:
            p, q = self.at(x)[edge], self.at(x)[edge + 1]
            d = (q[0] - p[0], q[1] - p[1])
            l = math.hypot(*d)
            n = (d[1] / l, -d[0] / l)
            h = 0.05 if x in (x0, x1) else high
            g = lambda t, up: (p[0] + d[0] * t + n[0] * up, p[1] + d[1] * t + n[1] * up)
            e = min(0.3, 0.45 * (t1 - t0)) * high / l * 1.2
            rows.append((x, [g(t0, lift - 0.08), g(t0 + e, lift + h), g(t1 - e, lift + h), g(t1, lift - 0.08)]))
        return both(body(*rows, tone=tone))

    def roof(self, x0, x1, half, high, bevel=0.4, tone=None):
        z = lambda x: self.at(x)[3][1]
        k = lambda x: (half * (0.86 if x in (x0, x1) else 1), 0.05 if x in (x0, x1) else high)
        return [body(*[(x, [(k(x)[0], z(x) - 0.1), (k(x)[0] * 0.9, z(x) + k(x)[1]), (-k(x)[0] * 0.9, z(x) + k(x)[1]), (-k(x)[0], z(x) - 0.1)]) for x in [x0, x0 + bevel, *self.between(x0 + bevel, x1 - bevel), x1 - bevel, x1]], tone=tone)]

    # --- its parts ---

    def cabin(self):
        return [self.hull(TANKS_FROM_TO[2], CABIN_TO), *self.glass()]

    def glass(self):
        """Dark panes sunk in the windscreen's slope, a pair to each side of a thick post, lower toward the middle."""
        a, b = self.rows[3][0], self.rows[4][0]
        out = []
        for y0, y1, lo, hi in ((0.28, 1.5, 0.16, 0.72), (1.72, 2.55, 0.3, 0.8)):
            rows = []
            for t in (1 - hi, 1 - lo):
                x = a + (b - a) * t
                z = self.at(x)[3][1]
                rows.append((x, quad(y0, y1, z - 0.2, z + 0.06)))
            out += both(body(*rows, tone="dark"))
        return out

    def nose(self):
        return [self.hull(CABIN_TO, self.front)]

    def armour(self):
        """The plates bolted over the hull, painted with it."""
        out = []
        # Flank slabs between the engines' arms, and a stepped row over the shoulder.
        for x0, x1, t1 in ((0.9, 5.6, 0.62), (11.5, 20.6, 0.95)):
            out += self.slab(x0, x1, 1, 0.1, t1, 0.32)
        for x0, x1 in ((1.9, 8.6), (9.0, 16.6), (17.0, 24.4)):
            out += self.slab(x0, x1, 2, 0.1, 0.9, 0.34)
        x = self.rows[4][0]
        out += self.slab(x + 0.15, self.front - 1.45, 1, 0.08, 0.92, 0.3)
        out += self.roof(x + 0.25, self.front - 1.45, 1.9, 0.26)
        # The brow: two heavy plates that jut over the windows and come down toward the middle.
        a = self.rows[3][0]
        z = self.at(a)[3][1]
        drop = (self.at(x)[3][1] - z) / (x - a)
        for y0, y1, jut in ((0.0, 1.45, 0.75), (1.45, 2.85, 0.35)):
            z1 = z + drop * jut
            out += both(body((a - 0.8, quad(y0, y1, z - 0.1, z + 0.12)), (a - 0.6, quad(y0, y1, z - 0.1, z + 0.42)), (a - 0.1, quad(y0, y1, z - 0.1, z + 0.42)), (a + jut, quad(y0, y1, z1 + 0.02, z1 + 0.5))))
        return out

    def works(self):
        """Bare metal: ducts, pipes, vents, thruster blocks, the docking collars, the stern's frame."""
        out = []
        # Down the back: an armoured duct with a pipe each side of it, clamped.
        out.append(body((1.5, quad(-0.5, 0.5, 2.9, 3.2)), (2.3, quad(-0.5, 0.5, 2.9, 4.0)), (23.9, quad(-0.5, 0.5, 3.2, 4.0)), (24.7, quad(-0.5, 0.5, 3.2, 3.5)), tone="trim"))
        out += both(body((3.2, ring(8, 0.24, 1.15, 3.58)), (23.4, ring(8, 0.24, 1.15, 3.58)), tone="trim"))
        out += [body((x, quad(-1.5, 1.5, 3.2, 4.1)), (x + 0.45, quad(-1.5, 1.5, 3.2, 4.1)), tone="trim") for x in (5.4, 13.4, 21.4)]
        # Heat vents in the flanks, over the tank.
        for x in (21.1, 21.55, 22.0, 22.45):
            out += self.slab(x, x + 0.26, 1, 0.56, 0.94, 0.3, bevel=0.05, tone="trim")
        # Small thrusters at the shoulders, fore and aft: a block with two dark mouths.
        for x in (0.5, 27.9):
            out += self.slab(x, x + 1.3, 2, 0.25, 0.75, 0.62, bevel=0.2, tone="trim")
        # The collar that the upper docking port stands in, and a bumper along the prow.
        z = FULL[3][1]
        out.append(body((DOCK_AT - 1.7, ring(4, 1.9, 0, z + 0.02, 45, 1.4, 0.18)), (DOCK_AT + 1.7, ring(4, 1.9, 0, z + 0.02, 45, 1.4, 0.18)), tone="trim"))
        p = self.at(self.front)
        w, lo, hi = p[1][0], p[1][1], p[2][1]
        out += [body((self.front - 0.5, quad(-w - 0.15, w + 0.15, lo - 0.12, lo + 0.42)), (self.front + 0.22, quad(-w + 0.25, w - 0.25, lo - 0.05, lo + 0.36)), tone="trim")]
        out += both(body((self.front - 0.3, quad(0.45, 1.5, hi - 0.28, hi + 0.12)), (self.front + 0.06, quad(0.45, 1.5, hi - 0.28, hi + 0.05)), tone="trim"))
        # The stern: a heavy frame round the door, and the two rams that let it down.
        (b0, lo), (c, mid), (sh, up), (rf, hi) = TAIL[:4]
        edge = lambda p, q: [p, q, (q[0] + 0.3, q[1]), (p[0] + 0.3, p[1])]
        out += [body((-0.2, quad(-rf, rf, hi - 0.1, hi + 0.26)), (0.5, quad(-rf, rf, hi - 0.1, hi + 0.3)), tone="trim")]
        for p, q in (((c - 0.12, mid), (sh - 0.12, up)), ((sh - 0.12, up), (rf - 0.12, hi))):
            out += both(body((-0.2, [p, (p[0] + 0.34, p[1]), (q[0] + 0.34, q[1]), q]), (0.5, [p, (p[0] + 0.4, p[1]), (q[0] + 0.4, q[1]), q]), tone="trim"))
        return out

    def tiles(self, thick=0.25):
        def skin(c):
            (b, zb), (w, zc) = c[:2]
            return [(b, zb - thick), (w + 0.2, zc - 0.1), (w + 0.2, zc + 0.15), (-w - 0.2, zc + 0.15), (-w - 0.2, zc - 0.1), (-b, zb - thick)]
        rows = [(x, skin(self.at(x))) for x, _ in self.rows]
        out = [body(*rows)]
        # Under each arm.
        for x0 in ARMS:
            out += both(body((x0 + 0.45, quad(5.4, 8.0, -1.15, -0.9)), (x0 + 1.2, quad(5.4, 8.0, -1.3, -0.95)), (x0 + 3.9, quad(5.4, 8.0, -1.3, -0.95)), (x0 + 4.75, quad(5.4, 8.0, -1.15, -0.9))))
        return out


# --- its joints, engines and legs -----------------------------------------------------------------------------

def body(*rows, tone=None):
    return {"rows": [(x, list(c)) for x, c in rows], "tone": tone}


def quad(y0, y1, z0, z1):
    return [(y0, z0), (y1, z0), (y1, z1), (y0, z1)]


def both(b):
    """A body and its like on the other side."""
    return [b, {**b, "rows": [(x, [(-y, z) for y, z in reversed(c)]) for x, c in b["rows"]]}]


def ring(n, r, cy=0.0, cz=0.0, turn=None, wide=1.0, high=1.0):
    a0 = 180 / n if turn is None else turn
    return [(cy + wide * r * math.cos(math.radians(a0 + 360 * i / n)), cz + high * r * math.sin(math.radians(a0 + 360 * i / n))) for i in range(n)]


def drum(x, z, r, y0, y1, tone=None, sides=12):
    """A round boss lying across the ship, drawn as a stack of outlines along it: what a joint turns in."""
    rows = []
    for i in range(sides // 2 + 1):
        a = math.pi * i / (sides // 2)
        h = max(0.02, r * math.sin(a))
        rows.append((x - r * math.cos(a), quad(y0, y1, z - h, z + h)))
    return body(*rows, tone=tone)


# The pod swings about its own middle; the arm's knuckle stands on the same line. In metres from each part's stern.
POD_LONG, POD_R, POD_OUT, PIVOT = 6.2, 1.25, 9.4, 3.72
ARM_LONG, ARM_PIVOT = 5.0, 2.52
# Where each pair of arms and its engines start. Their four pushes balance about the ship's weight as it stands (Alex, 2 Jan
# 2027: "The front jets need to go further forward for better CoB"): half way between the pivots is where the weight is
# between full tanks and dry ones.
ARMS = (6.0, 24.6)
PODS = tuple(round(x + ARM_PIVOT - PIVOT, 6) for x in ARMS)
# How far its engines lean off the ship's line in space, degrees: the forward flame then clears the engine behind it.
SPLAY = 15


def arms():
    """A pair of arms, hull to engine: an armoured beam, the knuckle its pod turns in, and the rams over it."""
    c = lambda lo, hi, tip: [(4.2, lo), (7.95, -tip), (7.95, tip), (4.2, hi)]
    out = both(body((0.5, c(-0.5, 0.5, 0.2)), (1.25, c(-1.0, 1.5, 0.75)), (3.85, c(-1.0, 1.5, 0.75)), (4.7, c(-0.5, 0.5, 0.2))))
    out += both(drum(ARM_PIVOT, 0, 1.12, 7.2, 8.12))
    out += both(drum(ARM_PIVOT, 0, 0.7, 7.9, 8.5, "trim"))
    for x in (1.35, 3.35):
        bar = lambda a, b, h: [(a[0], a[1] - h), (b[0], b[1] - h), (b[0], b[1] + h), (a[0], a[1] + h)]
        out += both(body((x, bar((4.3, 2.35), (6.3, 1.5), 0.24)), (x + 0.4, bar((4.3, 2.35), (6.3, 1.5), 0.24)), tone="trim"))
        out += both(body((x + 0.1, bar((6.1, 1.58), (7.6, 0.95), 0.12)), (x + 0.3, bar((6.1, 1.58), (7.6, 0.95), 0.12)), tone="trim"))
        out += both(body((x - 0.08, quad(7.3, 7.75, 0.5, 1.2)), (x + 0.48, quad(7.3, 7.75, 0.5, 1.2)), tone="trim"))
    return out


def hold():
    """The hold: the hull's own outline; the door at its stern is cut by the app (doors.ts)."""
    return [Ship().hull(0, HOLD_TO)]


# The hold's door, metres: how wide and high it is, and how far under level its ramp drops to reach the ground once the ship kneels.
DOOR_WIDE, DOOR_HIGH = 8.2, 4.5


# The docking port (base-parts) is one size whatever the ship: 1.2 m deep, most of it sunk in the hull.
DOCK_DEEP, DOCK_PROUD = 1.2, 0.5


def docks(scale):
    """The two docking ports, over the crew's way through the cabin: on its roof and under its tiles, in the cabin's own frame."""
    z = [(scale * FULL[3][1] + DOCK_PROUD - DOCK_DEEP, 1), (scale * (FULL[0][1] - 0.25) - DOCK_PROUD + DOCK_DEEP, -1)]
    return [{"id": i, "place": "port", "size_m": 0.8, "lines": ["air", "people", "power"], "at": [round((DOCK_AT - TANKS_FROM_TO[2]) * scale, 6), 0, round(h, 6)], "facing": [0, 0, f]} for i, (h, f) in zip(("top", "belly"), z)]


def pod_plate():
    """The tiles under an engine's pod, stern to front: wide at the stern, to shield the leg's shoes there, and curled up at the front."""
    return [body((0, quad(-2.15, 2.15, -0.12, 0.1)), (0.75, quad(-2.15, 2.15, -0.12, 0.1)), (1.3, quad(-1.35, 1.35, -0.12, 0.12)), (5.1, quad(-1.35, 1.35, -0.12, 0.12)), (6.2, quad(-0.7, 0.7, 0.2, 0.44)))]


def cut(w, h, c):
    return [(w, c - h), (w, h - c), (w - c, h), (c - w, h), (-w, h - c), (-w, c - h), (c - w, -h), (w - c, -h)]


# Each engine carries its own leg (Alex, 1 Jan 2027: "effectively a separate actuator that would come down", "extending out to
# the side", "you don't have to disrupt the tiles"): two rods in tubes on its back slide a yoke with two broad shoes down past
# the bell. The flame goes out between the shoes.
LEG_ROD, LEG_DOWN = (1.05, 1.58), 1.5
# To load, the after legs draw in and the forward ones reach out, and the whole ship tips down to its ramp.
LEG_KNEEL, LEG_TALL = 0.35, 2.0


def leg():
    """One engine's leg, drawn in, in the pod's own frame: its shoes lie either side of the bell, behind the pod's tiles."""
    out = both(body((0.1, ring(8, 0.18, *LEG_ROD)), (2.95, ring(8, 0.18, *LEG_ROD)), tone="trim"))
    out += both(body((-0.06, quad(1.3, 2.0, -0.9, 1.15)), (0.06, quad(1.2, 2.1, -1.02, 1.45)), (0.26, quad(1.2, 2.1, -1.02, 1.45)), (0.44, quad(1.3, 1.8, -0.8, 1.3)), tone="trim"))
    # The yoke that ties the rods and shoes behind the bell, and a gusset from each shoe up to its rod.
    out += [body((0.04, quad(-1.5, 1.5, 1.2, 1.5)), (0.14, quad(-1.5, 1.5, 1.14, 1.86)), (0.42, quad(-1.5, 1.5, 1.14, 1.86)), (0.55, quad(-1.4, 1.4, 1.25, 1.75)), tone="trim")]
    return out + both(body((0.4, [(1.2, 1.1), (1.4, 0.2), (1.56, 0.2), (1.5, 1.7), (1.2, 1.7)]), (1.05, [(1.2, 1.4), (1.25, 1.35), (1.3, 1.35), (1.3, 1.7), (1.2, 1.7)]), tone="trim"))


def pod():
    """The engine: its bell first (what is open at the stern and narrows is the nozzle), its case, and what is bolted to it."""
    L = POD_LONG
    bell = [(0, 1.05), (0.05, 1.01), (0.11, 0.9), (0.18, 0.72), (0.25, 0.5), (0.31, 0.36)]
    out = [body(*[(a * L, ring(16, r)) for a, r in bell], tone="trim")]
    out.append(body((0.29 * L, cut(0.85, 0.85, 0.3)), (0.36 * L, cut(1.25, 1.2, 0.42)), (0.86 * L, cut(1.25, 1.2, 0.42)), (0.95 * L, cut(1.05, 1.0, 0.36)), (L, cut(0.8, 0.75, 0.3))))
    # Collars round it, the pin it turns on, and a cap over the pin on the outside.
    out += [body((a * L, cut(1.36, 1.31, 0.44)), ((a + 0.045) * L, cut(1.36, 1.31, 0.44)), tone="trim") for a in (0.37, 0.8)]
    out += [drum(PIVOT, 0, 0.95, -1.46, 1.46), drum(PIVOT, 0, 0.5, -1.62, 1.62, "trim")]
    # Plates on its back, feed pipes either side of them, and the grille in its face.
    out += [body((0.45 * L, quad(-0.7, 0.7, 1.1, 1.3)), (0.5 * L, quad(-0.7, 0.7, 1.1, 1.52)), (0.72 * L, quad(-0.7, 0.7, 1.1, 1.52)), (0.78 * L, quad(-0.7, 0.7, 1.1, 1.3)))]
    out += both(body((0.3 * L, ring(8, 0.11, 0.98, 1.06)), (0.93 * L, ring(8, 0.11, 0.98, 0.98)), tone="trim"))
    out += [body((0.99 * L, cut(0.6, 0.55, 0.2)), (1.004 * L, cut(0.58, 0.53, 0.2)), tone="dark")]
    # The rams that lean the bell.
    for s in (1, -1):
        out += both(body((0.13 * L, quad(0.72, 0.9, *sorted((s * 0.45, s * 0.63)))), (0.32 * L, quad(0.72, 0.9, *sorted((s * 0.45, s * 0.63)))), tone="trim"))
    # The two tubes its leg slides in, along its back, held to the case by a bracket.
    out += both(body((0.62, ring(8, 0.27, *LEG_ROD)), (3.0, ring(8, 0.27, *LEG_ROD)), tone="trim"))
    return out + both(body((2.1, quad(0.72, 1.42, 0.95, 1.5)), (2.75, quad(0.72, 1.42, 0.95, 1.5))))


def fins():
    """A pair of thick chopped fins."""
    f = lambda y0, y1, t0, t1, z1: [(y0, 1.9), (y1, 1.9), (t1, z1), (t0, z1)]
    return both(body((0, f(3.0, 3.9, 4.75, 5.3, 6.4)), (0.4, f(2.9, 4.0, 4.7, 5.4, 6.4)), (3.1, f(2.9, 4.0, 4.7, 5.4, 6.4)), (6.5, f(3.1, 3.7, 3.35, 3.75, 2.7)))) + \
        both(body((-0.45, f(3.2, 3.7, 4.55, 4.9, 5.4)), (0.02, f(3.1, 3.8, 4.6, 5.1, 5.5)), tone="trim"))


def shape(bodies, x0, length, radius):
    """A part's `solids`: its bodies from where it starts on the ship, in shares of its length and radius."""
    assert 1 <= len(bodies) <= 32, len(bodies)
    out = []
    for b in bodies:
        st = [{"at": round((x - x0) / length, 5), "corners": [[round(y / radius, 4) + 0.0, round(z / radius, 4) + 0.0] for y, z in c]} for x, c in b["rows"]]
        for s in st:
            c, n = s["corners"], len(s["corners"])
            turn = [(c[(k + 1) % n][0] - c[k][0]) * (c[(k + 2) % n][1] - c[(k + 1) % n][1]) - (c[(k + 1) % n][1] - c[k][1]) * (c[(k + 2) % n][0] - c[(k + 1) % n][0]) for k in range(n)]
            assert min(turn) > -1e-6, (s, turn)
        assert all(p["at"] < q["at"] for p, q in zip(st, st[1:])), st
        out.append({**({"tone": b["tone"]} if b["tone"] else {}), **({"smooth": True} if b.get("smooth") else {}), "stations": st})
    return out


def size(b, length, radius):
    """Its volume and outer area, as the kernel works them (crates/sse-nav/src/build.rs)."""
    pts = [(st["at"] * length, [(y * radius, z * radius) for y, z in st["corners"]]) for st in b["stations"]]
    area = lambda c: 0.5 * sum(c[i][0] * c[(i + 1) % len(c)][1] - c[(i + 1) % len(c)][0] * c[i][1] for i in range(len(c)))
    v, a = 0.0, area(pts[0][1]) + area(pts[-1][1])
    for (x0, f), (x1, g) in zip(pts, pts[1:]):
        h = x1 - x0
        v += h / 6 * (area(f) + 4 * area([((p[0] + q[0]) / 2, (p[1] + q[1]) / 2) for p, q in zip(f, g)]) + area(g))
        for i in range(len(f)):
            j = (i + 1) % len(f)
            d = (h, g[j][0] - f[i][0], g[j][1] - f[i][1])
            e = (h, g[i][0] - f[j][0], g[i][1] - f[j][1])
            a += 0.5 * math.sqrt((d[1] * e[2] - d[2] * e[1]) ** 2 + (d[2] * e[0] - d[0] * e[2]) ** 2 + (d[0] * e[1] - d[1] * e[0]) ** 2)
    return v, a


def ramp_falls():
    """How far under level, degrees, the ramp turns to lie on level ground with the ship knelt."""
    fore, aft = ((x + ARM_PIVOT, -(PIVOT + d + 0.06)) for x, d in zip(reversed(ARMS), (LEG_TALL, LEG_KNEEL)))
    ground = lambda x: aft[1] + (fore[1] - aft[1]) * (x - aft[0]) / (fore[0] - aft[0])
    mid = (TAIL[0][1] + TAIL[3][1]) / 2
    sill, long = mid - DOOR_HIGH / 2 - 0.15, DOOR_HIGH
    lo, hi = 0.0, 60.0
    for _ in range(50):
        a = (lo + hi) / 2
        lo, hi = (a, hi) if sill - long * math.sin(math.radians(a)) > ground(-long * math.cos(math.radians(a))) else (lo, a)
    return round(lo, 1)
