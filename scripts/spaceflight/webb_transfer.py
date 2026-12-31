"""Webb's month from the Earth to L2, between the places Horizons gives it.

An orbit about the Earth alone falls short out here, and one about the Sun alone runs on past, because both pull. So the
way between two of Horizons' places is worked out under both pulls together, and handed back as the orbit about the Earth
it is on every couple of days. Horizons' places: after MCC-1a (about the Earth), 1 January and 1 February 2022 (about the
Sun). Where the Earth is comes from Standish's mean elements for 1800 to 2050, good to some 20,000 km.
"""
import math

GM_E, GM_S = 3.986004418e14 + 4.9048695e12, 1.32712440018e20  # the Moon's pull goes with the Earth's, this far out
AU = 1.495978707e11
DAY = 86400


def state(gm, a, e, i, node, peri, since):
    """Place and speed `since` seconds after the nearest point; angles in degrees."""
    n = math.sqrt(gm / abs(a) ** 3)
    m = math.remainder(n * since, 2 * math.pi)
    big = m if e < 0.8 else math.copysign(math.pi, m)
    for _ in range(60):
        big -= (big - e * math.sin(big) - m) / (1 - e * math.cos(big))
    s, c = math.sin(big), math.cos(big)
    b = math.sqrt(1 - e * e)
    rate = n / (1 - e * c)
    flat = [(a * (c - e), a * b * s), (-a * s * rate, a * b * c * rate)]
    i, node, peri = (math.radians(x) for x in (i, node, peri))
    ci, si, cn, sn, cp, sp = math.cos(i), math.sin(i), math.cos(node), math.sin(node), math.cos(peri), math.sin(peri)
    turn = lambda x, y: [x * (cp * cn - sp * sn * ci) - y * (sp * cn + cp * sn * ci),
                         x * (cp * sn + sp * cn * ci) - y * (sp * sn - cp * cn * ci), x * sp * si + y * cp * si]
    return turn(*flat[0]) + turn(*flat[1])


def earth(t):
    """The Earth about the Sun, `t` seconds from J2000."""
    c = t / (36525 * DAY)
    a, e = 1.00000261 + 0.00000562 * c, 0.01671123 - 0.00004392 * c
    lon, long_peri = 100.46457166 + 35999.37244981 * c, 102.93768193 + 0.32327364 * c
    return state(GM_S, a * AU, e, 0.0, 0.0, long_peri, math.radians(math.remainder(lon - long_peri, 360)) / math.sqrt(GM_S / (a * AU) ** 3))


def fall(s, t0, t1):
    """Carry a place and speed about the Earth from t0 to t1, pulled by the Earth and the Sun."""
    def rate(t, s):
        r3 = math.dist(s[:3], (0, 0, 0)) ** 3
        sun = [-x for x in earth(t)[:3]]
        d = [sun[k] - s[k] for k in range(3)]
        d3, s3 = math.dist(d, (0, 0, 0)) ** 3, math.dist(sun, (0, 0, 0)) ** 3
        return s[3:] + [-GM_E * s[k] / r3 + GM_S * (d[k] / d3 - sun[k] / s3) for k in range(3)]
    n = max(1, round((t1 - t0) / 1800))
    h = (t1 - t0) / n
    to = lambda s, k, f: [x + y * f for x, y in zip(s, k)]
    for j in range(n):
        t = t0 + j * h
        k1 = rate(t, s)
        k2 = rate(t + h / 2, to(s, k1, h / 2))
        k3 = rate(t + h / 2, to(s, k2, h / 2))
        k4 = rate(t + h, to(s, k3, h))
        s = [x + h / 6 * (a + 2 * b + 2 * c + d) for x, a, b, c, d in zip(s, k1, k2, k3, k4)]
    return s


def aim(r0, v, t0, t1, r1):
    """The speed that carries it from r0 to r1 in the time there is, starting from a guess."""
    for _ in range(12):
        end = fall(r0 + v, t0, t1)[:3]
        miss = [r1[k] - end[k] for k in range(3)]
        if math.dist(miss, (0, 0, 0)) < 1000:
            break
        cols = []
        for k in range(3):
            w = list(v)
            w[k] += 0.1
            cols.append([(x - y) / 0.1 for x, y in zip(fall(r0 + w, t0, t1)[:3], end)])
        cross = lambda p, q: [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]]
        dot = lambda p, q: sum(x * y for x, y in zip(p, q))
        whole = dot(cols[0], cross(cols[1], cols[2]))
        v = [v[k] + dot(miss, cross(cols[(k + 1) % 3], cols[(k + 2) % 3])) / whole for k in range(3)]
    return v


def orbit_now(s, t):
    """The orbit about the Earth alone that a place and speed are on, as a log's elements."""
    r, v = s[:3], s[3:]
    dot = lambda p, q: sum(x * y for x, y in zip(p, q))
    h = [r[1] * v[2] - r[2] * v[1], r[2] * v[0] - r[0] * v[2], r[0] * v[1] - r[1] * v[0]]
    rl, hl, rv = math.sqrt(dot(r, r)), math.sqrt(dot(h, h)), dot(r, v)
    gm = 3.986004418e14
    a = 1 / (2 / rl - dot(v, v) / gm)
    ev = [((dot(v, v) - gm / rl) * r[k] - rv * v[k]) / gm for k in range(3)]
    e = math.sqrt(dot(ev, ev))
    node = math.atan2(h[0], -h[1])
    along = [math.cos(node), math.sin(node), 0]
    up = [(h[1] * along[2] - h[2] * along[1]) / hl, (h[2] * along[0] - h[0] * along[2]) / hl, (h[0] * along[1] - h[1] * along[0]) / hl]
    peri = math.atan2(dot(ev, up), dot(ev, along))
    if not 0 < e < 1:
        raise ValueError(f"not a closed orbit about the Earth: e = {e}")
    big = math.atan2(rv / math.sqrt(gm * a), 1 - rl / a)
    m = big - e * math.sin(big)
    deg = lambda x: round(math.degrees(x) % 360, 6)
    return {"a_m": round(a, 1), "e": round(e, 9), "i_deg": deg(math.acos(h[2] / hl)), "node_deg": deg(node), "peri_deg": deg(peri), "m0_deg": deg(m), "epoch_s": round(t)}


def transfer(before, burn_s, places, arrive_s, every=2 * DAY):
    """`before`: its orbit about the Earth up to the burn. `places`: [(second, orbit about the Sun)] it passes through
    after. Returns [(second, elements about the Earth)] from the burn to `arrive_s`, and the size of the push there."""
    s = state(3.986004418e14, before["a_m"], before["e"], before["i_deg"], before["node_deg"], before["peri_deg"], burn_s - before["epoch_s"])
    out, push, t = [], None, burn_s
    for t1, el in places:
        there = state(GM_S, el["a_m"], el["e"], el["i_deg"], el["node_deg"], el["peri_deg"], t1 - el["epoch_s"])
        home = earth(t1)
        v = aim(s[:3], s[3:], t, t1, [there[k] - home[k] for k in range(3)])
        push = push or math.dist(v, s[3:])
        s = s[:3] + v
        while t < t1 and t < arrive_s:
            out.append((round(t), orbit_now(s, t)))
            to = min(t + every, t1)
            s, t = fall(s, t, to), to
    return out, push
