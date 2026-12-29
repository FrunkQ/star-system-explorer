"""Starship's version 3 flights, 12 to 16, for build_logs.py: the first of them to 22 December 2026, when both stages
of Flight 16 were caught by the tower they left from, the first time every stage of an orbital rocket came back.

What is recorded: launch, stage separation, orbit, where and when each stage came down (GCAT; `wikipedia-starship-flights`
where GCAT is silent). What is estimated and says so: times SpaceX published before a launch and nobody has published
since, which way round the orbit lies, and what a stage did after it was caught. No burn's size is given unless one was
published or follows from one that was. Flight 16's booster flies home on a path the app worked out, and its log says so.

An orbit here is placed over the ground, not just sized: it leaves over the pad heading south of east, and the Earth's
bulge turns it (J2, in steps of three hours, as NAV's orbits do not turn by themselves). Flight 16 placed so comes back
to the air west of Hawaii 22 minutes before its catch, where SpaceX's last checkpoint had it.
"""
import datetime
import json
import math
from pathlib import Path as File

MU, RE, J2 = 3.986004418e14, 6378137.0, 1.0826e-3
EPS = math.radians(23.4392911)
PAD_2 = (25.9971, -97.1581)  # GCAT lp.tsv, OLP2, within about 20 m
# Starbase's production site, to about 200 m; each stage that came home has a spot of its own on it.
WORKS = {"ship 40": (25.9869, -97.1882), "ship 42": (25.9876, -97.1872), "ship 43": (25.9883, -97.1862), "booster 23": (25.9890, -97.1852)}
FLOWN, PLAN, OURS = "gcat", "wikipedia-starship-flights", "estimate"
PLANNED = "The time is the one SpaceX published before the launch; the measured one is not public"


def day(s):
    return datetime.datetime.strptime(s, "%Y-%m-%d %H:%M:%S")


def hms(s):
    h, m, sec = s.split(":")
    return int(h) * 3600 + int(m) * 60 + int(sec)


def anomaly(mean, e):
    big = mean
    for _ in range(60):
        big = mean + e * math.sin(big)
    return 2 * math.atan2(math.sqrt(1 + e) * math.sin(big / 2), math.sqrt(1 - e) * math.cos(big / 2))


class Path:
    """Where a flight's orbit lies: `u` is how far round from where it crosses the equator northward."""

    def __init__(self, launched, inc):
        self.i = math.radians(inc)
        lat, lon = map(math.radians, PAD_2)
        self.u0 = math.pi - math.asin(math.sin(lat) / math.sin(self.i))
        days = (launched - datetime.datetime(2000, 1, 1, 12)).total_seconds() / 86400
        sky = math.radians(190.147 + 90 + 360.9856235 * days) + lon  # the turning of packs/base-sol/motion
        self.node = sky - math.atan2(math.cos(self.i) * math.sin(self.u0), math.cos(self.u0))

    def turned(self, a, dt):
        """What the bulge does in `dt` seconds: the node's shift and how much further round the craft is."""
        n = math.sqrt(MU / a ** 3)
        k = 1.5 * J2 * (RE / a) ** 2 * n
        return -k * math.cos(self.i) * dt, (n + k * (4 * math.cos(self.i) ** 2 - 1)) * dt

    def orbit(self, around, epoch, low_m, high_m, u, mean, node_shift=0.0):
        """The orbit as the log keeps it: `u` where the craft is at the epoch, `mean` its mean anomaly there."""
        a, e = RE + (low_m + high_m) / 2, (high_m - low_m) / (2 * RE + low_m + high_m)
        node, peri = self.node + node_shift, u - anomaly(mean, e)

        def out(w):  # a direction in the orbit's plane, turned from the Earth's equator to the ecliptic
            x = math.cos(node) * math.cos(w) - math.sin(node) * math.sin(w) * math.cos(self.i)
            y = math.sin(node) * math.cos(w) + math.cos(node) * math.sin(w) * math.cos(self.i)
            z = math.sin(w) * math.sin(self.i)
            return x, y * math.cos(EPS) + z * math.sin(EPS), -y * math.sin(EPS) + z * math.cos(EPS)
        p, q = out(peri), out(peri + math.pi / 2)
        h = (p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0])
        deg = lambda v: round(math.degrees(v), 6)
        return {"kind": "orbit", "around": around, "elements": {
            "a_m": round(a, 1), "e": e, "i_deg": deg(math.acos(h[2])), "node_deg": deg(math.atan2(h[0], -h[1]) % (2 * math.pi)),
            "peri_deg": deg(math.atan2(p[2], q[2]) % (2 * math.pi)), "m0_deg": deg(mean % (2 * math.pi)), "epoch_s": epoch}}


def flights(kit):
    """Every log, in two lists: Flight 16's, which is a showcase, and the four flights before it."""
    Log, utc, planned, EARTH = kit["Log"], kit["utc"], kit["planned"], kit["EARTH"]
    pad = lambda at=PAD_2: {"kind": "landed", "body": EARTH, "lat_deg": at[0], "lon_deg": at[1]}
    done = {}

    def start(n, launched, stacked, booster, ship, jcat, about, split_at, why_split, why_stacked):
        t0 = utc(launched)
        rocket = Log(f"starship-flight-{n}-rocket", f"Starship V3 for Flight {n}", f"Ship {ship} on Booster {booster}, standing on Pad 2 at Starbase before Flight {n}. From launch each has its own log.", FLOWN)
        rocket.d["gcat"] = f"starship-flight-{n}-rocket"
        rocket.piece(utc(stacked), pad(), "estimated", why_stacked)
        rocket.piece(t0, {"kind": "docked", "to": f"starship-flight-{n}"}, "recorded", "flying: its ship and its booster have their own logs")
        s = Log(f"starship-flight-{n}", f"Starship Flight {n} (Ship {ship})", about, FLOWN)
        s.d["gcat"] = jcat[0]
        s.piece(t0, planned("ascent"), "recorded", "the ascent itself is not drawn")
        s.ev(t0, "launch", why="from Pad 2 at Starbase, Texas. The climb from here is not drawn")
        b = Log(f"super-heavy-{booster}", f"Super Heavy Booster {booster}", f"The first stage of Starship Flight {n}: 33 engines, back in the air over the Gulf within minutes.", FLOWN)
        b.d["gcat"] = jcat[1]
        b.piece(t0, {"kind": "docked", "to": s.d["construct"]}, "recorded", "under its ship until they part")
        s.split(utc(split_at), [b.d["construct"]], "recorded" if why_split is None else "estimated", why_split or "the ship lights its engines and the booster falls away", FLOWN if why_split is None else PLAN)
        b.piece(utc(split_at), planned("return to launch site"), "recorded", "turns round and flies back towards Starbase; the way itself is not drawn, and the size of its burns is not published")
        done[n] = [rocket, s, b]
        return t0, s, b

    def load(n, s, slug, name, about, t, state, why, gone=None, planned_t=False):
        c = Log(slug, name, about, FLOWN)
        c.piece(t, state, "estimated", why)
        if gone:
            c.end(gone, "reentered", "estimated", "burnt up with nothing to bring it down whole, as planned; the time is GCAT's, to the minute")
        first = "the first of them leaves its slot; the rest follow over the next half hour or so"
        s.split(t, [slug], "estimated" if planned_t else "recorded", f"{first}. {PLANNED}" if planned_t else first, PLAN if planned_t else FLOWN)
        done[n].append(c)

    def hop(n, launched, stacked, booster, ship, jcat, split_at, seco, low, high, inc, about, deploy, cargo, burnt, entry, down, sea, lost, tail):
        """A flight that stops just short of orbit and comes down in the Indian Ocean."""
        t0, s, b = start(n, launched, stacked, booster, ship, jcat, about, split_at, None, "stacked a day or so before launch; the hour is not given")
        path = Path(day(launched), inc)
        t1 = utc(seco)
        # It is high over the far side half way between engine cut-off and the air.
        a = RE + (low + high) / 2
        t2 = t0 + hms(entry)
        mean = lambda t: math.pi + math.sqrt(MU / a ** 3) * (t - (t1 + t2) / 2)
        arc = path.orbit(EARTH, t1, low, high, path.u0 + math.radians(13), mean(t1))
        s.piece(t1, arc, "recorded", f"{low / 1000:.0f} by {high / 1000:.0f} km at {inc} degrees (GCAT): just short of an orbit, so that it comes down by itself. Which way round it lies is worked out from the pad and the clock")
        t3 = utc(deploy)
        load(n, s, *cargo, t3, dict(arc, elements=dict(arc["elements"])), "leaves on the ship's own path", utc(burnt))
        s.piece(t2, planned("entry"), "estimated", "belly first; the fall is not drawn. " + PLANNED, PLAN)
        s.ev(t2, "entry", "estimated", "meets the air belly first. The fall from here is not drawn. " + PLANNED, PLAN)
        s.piece(utc(down), pad(sea), "recorded", tail)
        s.ev(utc(down), "landing", why="stood on its engines over the Indian Ocean and came down where it was meant to")
        b.end(utc(lost[0]), "impacted", "recorded", lost[1], FLOWN)

    def orbital(n, launched, stacked, booster, ship, jcat, split_at, why_split, seco, ses2, low, high, dv, about, deploy, cargo, deorbit, entry, down, why_stacked="stacked a day or so before launch; the hour is not given"):
        t0, s, b = start(n, launched, stacked, booster, ship, jcat, about, split_at, why_split, why_stacked)
        path = Path(day(launched), 30.5)
        t1, t2 = t0 + hms(seco), t0 + hms(ses2)
        # First a path that dips below the ground, at its highest when the short second burn rounds it off.
        a1 = RE + (278e3 - 40e3) / 2
        m1 = math.pi - math.sqrt(MU / a1 ** 3) * (t2 - t1)
        e1 = (278e3 + 40e3) / (2 * a1)
        u1 = path.u0 + math.radians(13)
        s.piece(t1, path.orbit(EARTH, t1, -40e3, 278e3, u1, m1), "recorded", "-40 by 278 km at 30.5 degrees (GCAT): it would fall back by itself if nothing more were done. Which way round it lies is worked out from the pad and the clock")
        u2 = u1 + math.pi - anomaly(m1, e1)
        a2 = RE + (low + high) / 2
        first = path.orbit(EARTH, t2, low, high, u2, 0.0)
        s.piece(t2, first, "recorded", f"{low / 1000:.0f} by {high / 1000:.0f} km at 30.5 degrees (GCAT)")
        s.ev(t2, "burn", "recorded" if n == 15 else "estimated", "one engine for about 20 seconds makes it an orbit" + (": 92 m/s, as Jonathan McDowell worked it out" if n == 15 else "; 92 m/s is Flight 15's, on the same path"), PLAN, dv_m_s=92.0, engine="raptor-3")
        t3 = utc(deploy) if "-" in deploy else t0 + hms(deploy)
        shift, on = path.turned(a2, t3 - t2)
        load(n, s, *cargo, t3, path.orbit(EARTH, t3, low, high, u2 + on, on, shift), "where the ship let them go; each then climbs on its own engine, and that is not logged", planned_t="-" not in deploy)
        t4, t5 = t0 + hms(deorbit), t0 + hms(entry)
        for t in range(t2 + 10800, t4 - 3600, 10800):
            shift, on = path.turned(a2, t - t2)
            s.piece(t, path.orbit(EARTH, t, low, high, u2 + on, on, shift), "estimated", "the same orbit, turned a little by the Earth's bulge")
        # A shorter burn on a lighter ship takes it down to where the air has it.
        shift, on = path.turned(a2, t4 - t2)
        s.piece(t4, path.orbit(EARTH, t4, 50e3, (low + high) / 2, u2 + on, math.pi, shift), "estimated", f"on its way down: about {dv:.0f} m/s off leaves its low point near 50 km. {PLANNED}", PLAN)
        s.ev(t4, "burn", "estimated", "one engine for about 10 seconds; its size is ours, from the 92 m/s of the burn before, half as long on a ship 40 t lighter", PLAN, dv_m_s=dv, engine="raptor-3")
        s.piece(t5, planned("entry"), "estimated", "belly first, then upright on its engines for the last seconds; the fall is not drawn. " + PLANNED, PLAN)
        s.ev(t5, "entry", "estimated", "meets the air belly first. The fall from here is not drawn. " + PLANNED, PLAN)
        return t0, s, b, utc(down)

    hop(12, "2026-05-22 22:30:20", "2026-05-20 22:30:00", 19, 39, ("A11856", "R86357"), "2026-05-22 22:32:42", "2026-05-22 22:39:37", -15e3, 194e3, 26.5,
        "The first flight of the third Starship, and the first from Pad 2. One of the ship's engines failed on the way up and the other five made up for it. It let go 20 dummy satellites and two real test ones, and came down on target in the Indian Ocean. Its booster was lost.",
        "2026-05-22 22:50:00", ("starship-flight-12-satellites", "Flight 12's test satellites (22)", "Twenty dummies the size and weight of a Starlink and two working test satellites, which looked over the ship's heat shield."), "2026-05-22 23:18:00",
        "0:47:47", "2026-05-22 23:36:40", (-17.6, 106.7), ("2026-05-22 22:36:39", "most of its engines did not light again; it hit the Gulf of Mexico at speed, near 25.02 N 94.16 W"), "came down upright in the Indian Ocean and was lost there")
    hop(13, "2026-07-24 22:51:00", "2026-07-22 22:51:00", 20, 40, ("A11929", "R86611"), "2026-07-24 22:53:21", "2026-07-24 22:59:05", 8e3, 195e3, 26.5,
        "The second flight of the third Starship, with the first full-size Starlink V3 satellites. The ship came down softly in the Indian Ocean, tipped over and stayed afloat, and was brought home to Starbase after 75 days at sea. Its booster was lost.",
        "2026-07-24 23:08:15", ("starship-flight-13-satellites", "Flight 13's Starlinks (20)", "Twenty Starlink V3 satellites, tried out for half an hour on a path that brought them back into the air."), "2026-07-24 23:38:00",
        "0:47:30", "2026-07-24 23:56:20", (-17.6, 106.7), ("2026-07-24 22:57:42", "too few engines lit for landing; it hit the Gulf of Mexico at speed. Where is not given"), "came down upright in the Indian Ocean, tipped over and floated: the first ship to be recovered from the sea")
    s = done[13][1]
    s.piece(utc("2026-10-07 12:00:00"), pad(WORKS["ship 40"]), "estimated", "back at Starbase after 75 days at sea; the day is counted from that, and the spot is to about 200 m", PLAN)

    _, s, b, t = orbital(14, "2026-09-28 12:48:59", "2026-09-26 12:49:00", 21, 41, ("S100881", "R86825"), "2026-09-28 12:51:21", None, "0:08:11", "0:25:28", 262e3, 276e3, 64.0,
        "Starship's first flight to orbit, and its first with working satellites. One of the ship's engines failed on the way up, so it came home after two orbits, not six, and came down in the Pacific as planned.",
        "2026-09-28 13:24:04", ("starlink-group-31-1", "Starlink Group 31-1 (26 satellites)", "The first Starlink V3 satellites put to work, let go one by one."), "2:12:00", "2:46:20", "2026-09-28 15:57:27")
    s.piece(t, pad((25.5, -155.4)), "recorded", "came down upright in the Pacific north of Hawaii")
    s.ev(t, "landing", why="a soft landing on the sea, 3 hours 8 minutes after launch")
    b.end(utc("2026-09-28 12:55:59"), "impacted", "recorded", "came down under control in the Gulf of Mexico, near 25.88 N 96.77 W, and was not recovered")

    _, s, b, t = orbital(15, "2026-11-13 22:47:36", "2026-11-12 22:47:00", 22, 42, ("S101384", "R86967"), "2026-11-13 22:49:55", None, "0:08:09", "0:26:06", 261e3, 272e3, 64.0,
        "The first Starship to be caught: after 14 orbits the ship flew back to Starbase and the tower it had left took it out of the air in its arms. Its booster had used too much propellant to try, turned away over the Gulf and was destroyed.",
        "2026-11-13 23:23:30", ("starlink-group-31-2", "Starlink Group 31-2 (26 satellites)", "Starlink V3 satellites, three with cameras that looked over the ship's heat shield before it came home."), "21:35:50", "22:10:20", "2026-11-14 21:20:02")
    s.piece(t, pad(), "recorded", "held by the arms of Pad 2's tower")
    s.ev(t, "landing", why="caught by the tower's arms: the first upper stage ever taken out of the air on its way back from orbit")
    s.piece(t + 43200, pad(WORKS["ship 42"]), "estimated", "taken back to the production site and not flown again; when it was moved is our guess")
    b.end(utc("2026-11-13 22:54:14"), "impacted", "recorded", "called off its own catch, hovered over the Gulf near 26.0 N 97.1 W and was destroyed just above the water")

    _, s, b, t = orbital(16, "2026-12-21 21:13:57", "2026-12-19 21:14:00", 23, 43, ("S101777", "R87133"), "2026-12-21 21:16:17", PLANNED, "0:08:08", "0:25:56", 264e3, 275e3, 64.0,
        "The first time every stage of a rocket that reached orbit came back whole. The booster was caught by the tower at Pad 2 about six and a half minutes after launch, and the ship by the same arms 22 hours 31 minutes after launch, with 24 satellites left in orbit. Neither stage had flown before, and by 27 December 2026 neither had flown again.",
        "0:34:47", ("starlink-group-31-3", "Starlink Group 31-3 (24 satellites)", "Starlink V3 satellites, three with cameras that looked over the ship's heat shield before it came home."), "21:35:27", "22:10:01", "2026-12-22 19:45:16",
        why_stacked="the ship was rolled out and put on its booster on 19 December; the hour is our guess")
    s.piece(t, pad(), "recorded", "held by the arms of Pad 2's tower. GCAT's time; others give three seconds later")
    s.ev(t, "landing", why="caught by the tower's arms: with its booster already home, the first full recovery of an orbital rocket")
    s.piece(utc("2026-12-23 06:09:00"), pad(WORKS["ship 43"]), "estimated", "back at the production site by nine minutes past midnight in Texas; the spot is to about 200 m")
    t = utc("2026-12-21 21:20:26")
    b.d["about"] = "The first stage of Starship Flight 16, and the first of its version to be caught. One of its engines did not light for the landing and another took over."
    # Its way home is the app's own working (starship-16-booster-home.json), put at SpaceX's published times.
    home = json.loads((File(__file__).with_name("starship-16-booster-home.json")).read_text(encoding="utf-8"))["leg"]["state"]
    b.d["pieces"][-1].update(state={**home, "body": EARTH}, mark="estimated", src=OURS, why=(
        "turns round and flies back to the tower. This way is our own working, not its measured track: it is let go and caught at the times SpaceX published before the launch, and flown with the published engines. "
        "Ours are the 420 t of propellant it still has when let go, the 13 engines it burns back on, and a climb at 90% of full push. It goes up to 96 km. Its burns come out at 47 and 16 seconds, where the plan had 37 and 25"))
    b.piece(t, pad(), "estimated", "held by the arms of Pad 2's tower, about six and a half minutes after launch. " + PLANNED, PLAN)
    b.ev(t, "landing", "estimated", "caught by the tower's arms, back where it left. " + PLANNED, PLAN)
    b.piece(utc("2026-12-22 09:43:00"), pad(WORKS["booster 23"]), "estimated", "taken off the pad overnight and rolled back to the production site, ten hours before its ship came in; the times are trackers' and the spot is to about 200 m", PLAN)
    return done[16], [log for n in (12, 13, 14, 15) for log in done[n]]
