"""What forms.py and forms_flown.py write a part's form with: short names for its bodies and details."""
WHITE, BLACK, RED = "#e6e5de", "#17181a", "#a8261d"


def hull(stations, **kw):
    return {"family": "hull", "stations": [dict(zip(("x", "r"), s[:2]), **(s[2] if len(s) > 2 else {})) for s in stations], **kw}


def rods(list_, rod_m, **kw):
    return {"family": "lattice", "rods": [list(r) for r in list_], "rod_m": rod_m, **kw}


def handrail(a, b, y, R, out, r, posts=2, **kw):
    """A rail along a round hull of radius `R`, `out` above it and `y` to one side, on posts that stand in the skin."""
    top, foot = round(R + out, 3), round((R * R - y * y) ** 0.5 - 0.05, 3)
    at = [round(a + (b - a) * i / (posts - 1), 3) for i in range(posts)]
    return rods([[[round(a, 3), y, top], [round(b, 3), y, top]], *[[[x, y, foot], [x, y, top]] for x in at]], r, **kw)


def around(n, step=None, **kw):
    return {"n": n, "step_deg": 360 / n if step is None else step, **kw}


def form(L, R, bodies, details=None, why=""):
    f = {"format": "sse.form/1", "size": {"length_m": L, "radius_m": R}, "bodies": bodies}
    if details:
        f["details"] = details
    if why:
        f["why"] = why
    return f


def band(on, a, b, clock=None, **kw):
    return {"kind": "band", "on": on, "from": a, "to": b, **({"clock": clock} if clock else {}), **kw}


def flag(on, x_at, clock, high, run=270, **kw):
    """The Stars and Stripes, `high` metres tall."""
    w, s = 1.9 * high, high / 13
    blue = 0.4 * w
    rows = []
    for i in range(13):
        x = blue if i >= 6 else 0
        rows.append({"box": [-w / 2 + x, -high / 2 + i * s, w - x, s], "colour": "#dddbd2" if i % 2 else "#9c2a30"})
    return {"kind": "patches", "on": on, "at": [x_at, clock], "run_deg": run, "material": "paint-smooth", "list": rows + [{"box": [-w / 2, high / 2 - 7 * s, blue, 7 * s], "colour": "#26304f"}], **kw}


def bell(L, R, throat, material, *, colour=None, skirt=None, chamber=0.0):
    """An engine bell opening at x = 0, its throat `chamber` short of the mount; `skirt`: (how far up, colour) of a second metal."""
    n, top = 9, L - chamber
    st = []
    for i in range(n + 1):
        t = i / n
        st.append((top * t, throat + (R - throat) * (1 - t) ** 0.72 if t < 1 else throat))
    b = hull(st, curved=True, ends=["open", "open"], material=material, **({"colour": colour} if colour else {}))
    d = [band(0, 0, skirt[0], colour=skirt[1])] if skirt else []
    return b, d
