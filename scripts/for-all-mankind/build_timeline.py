#!/usr/bin/env python3
"""The For All Mankind timeline pack (`store-packs/for-all-mankind/`): the show's own launch schedule from 1969 to 2012
as flight logs, a catalogue, crews and a calendar, over the real Solar System and the real rockets of the Spaceflight
history parts pack. The craft themselves are in `store-packs/for-all-mankind-parts/` (build_craft.py).

A mark says where a time or place comes from: `authored` is the show's (as the For All Mankind Wiki dates it), and
`estimated` is ours, because the show gives a month, a season or nothing. `why` says which.

Usage: python3 -I scripts/for-all-mankind/build_timeline.py [--check]
"""
import json
import sys
from datetime import datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
OUT = ROOT / "store-packs" / "for-all-mankind"
CRAFT = "fan.for-all-mankind-parts"
VERSION = "0.1.5"
SHOW, OURS, REAL = "authored", "estimated", "recorded"
SRC = {SHOW: "for-all-mankind", OURS: "estimate", REAL: "gcat"}

SUN = "u:sol/sys:sun"
EARTH, MARS, VENUS = (f"{SUN}/body:{b}" for b in ("earth", "mars", "venus"))
MOON, TITAN = f"{EARTH}/body:moon", f"{SUN}/body:saturn/body:titan"
JUPITER = f"{SUN}/body:jupiter"
RADIUS_KM = {EARTH: 6378.137, MOON: 1737.4, MARS: 3396.2, VENUS: 6051.8, TITAN: 2574.7, JUPITER: 71492.0}
AU_M = 149597870700.0

# Where things leave from and come down.
KSC, RUNWAY, BAIKONUR = (28.608, -80.604), (28.615, -80.694), (45.92, 63.34)
PACIFIC, SPLASH, STEPPE = (-20.0, -130.0), (13.3, -169.2), (47.4, 69.6)
SITES = {KSC: "Kennedy Space Center", BAIKONUR: "Baikonur", PACIFIC: "South Pacific, from the sea"}
JAMESTOWN, ZVEZDA, BRAVO = (-89.7, -155.0), (-89.68, -62.0), (-89.1, 59.1)
HAPPY_VALLEY = (-10.075, -72.3)

DAY, HOUR = 86400, 3600

# Where the chart has the worlds at each end of the two races to Titan (`ships_at` over the real Solar System; the test
# in crates/sse-kernel/src/for_all_mankind_tests.rs fails if the chart moves them).
MARS_LEFT, TITAN_LANDED = (-159146948787, -170293530465, 339625839), (-1201720284928, -834403263320, 62013246208)
EARTH_LEFT, TITAN_MISSED = (60537019088, -139483265382, 4059606), (-1208191813625, -827784233781, 62412199981)
# How each of them moves round the Sun then, metres a second (the same chart).
MARS_LEFT_V, TITAN_LANDED_V = (18615.3, -14472.2, -760.3), (1877.4, -3615.3, -1991.5)
EARTH_LEFT_V, TITAN_MISSED_V = (26841.4, 11748.1, -0.4), (3673.3, -12613.4, 2454.6)


def at(when):
    """Whole seconds from J2000.0 (1 January 2000, 12:00); a day alone is its noon."""
    if isinstance(when, (int, float)):
        return round(when)
    form = "%Y-%m-%d %H:%M" if " " in when else "%Y-%m-%d"
    t = datetime.strptime(when, form) + (timedelta(0) if " " in when else timedelta(hours=12))
    return round((t - datetime(2000, 1, 1, 12)).total_seconds())


def day_of(s):
    t = datetime(2000, 1, 1, 12) + timedelta(seconds=s)
    return f"{t.year} {t:%b} {t.day:2d}"


def orbit(body, low_km, high_km=None, i=0.0, node=0.0, peri=0.0, m0=0.0):
    """An orbit by its heights over the ground."""
    lo, hi = RADIUS_KM[body] + low_km, RADIUS_KM[body] + (high_km or low_km)
    return {"around": body, "a_m": round((lo + hi) * 500.0, 1), "e": round((hi - lo) / (hi + lo), 6), "i_deg": i, "node_deg": node, "peri_deg": peri, "m0_deg": m0}


LEO = orbit(EARTH, 300, i=28.6)
SOVIET_LEO = orbit(EARTH, 300, i=51.6)
LUNAR = orbit(MOON, 110, i=90.0)
LUNAR_FLAT = orbit(MOON, 110, i=1.25)

ALL, LAUNCHES = [], []


class Craft:
    """One craft's flight log. Each step begins at a time and lasts until the next one."""

    def __init__(self, cid, name, drawn, about, state="US", owner="NASA"):
        self.id, self.name, self.drawn, self.about, self.state, self.owner = f"fam-{cid}", name, drawn, about, state, owner
        self.pieces, self.events, self.first = [], [], None
        ALL.append(self)

    def step(self, when, state, mark, why):
        t = at(when)
        if self.pieces:
            assert t > self.pieces[-1]["from_s"], (self.id, when)
            self.pieces[-1]["to_s"] = t
        self.pieces.append({"from_s": t, "state": state, "mark": mark, "src": SRC[mark], "writer": "pack", **({"why": why} if why else {})})
        return self

    def event(self, when, kind, mark, why=None, **k):
        self.events.append({"at_s": at(when), "kind": kind, "mark": mark, "src": SRC[mark], "writer": "pack", **k, **({"why": why} if why else {})})
        return self

    def on(self, when, body, spot, mark=OURS, why=None, wrecked=None):
        """Standing on the ground (there already, so no landing)."""
        return self.step(when, {"kind": "landed", "body": body, "lat_deg": spot[0], "lon_deg": spot[1], **({"wrecked": wrecked} if wrecked else {})}, mark, why)

    def land(self, when, body, spot, mark=OURS, why=None, wrecked=None):
        if body != MOON:
            self.event(at(when) - 1200, "entry", OURS)
        self.on(when, body, spot, mark, why, wrecked)
        return self.event(when, "landing", mark)

    def rise(self, when, into, mark=OURS, why=None, vehicle=None, site=None, minutes=10):
        """Off the ground and into an orbit; `vehicle` puts the launch in the schedule and its rocket on the pad."""
        t = at(when)
        self.first = self.first or day_of(t)
        self.event(t, "launch", mark, why)
        self.step(t, {"kind": "course", "course": {"kind": "planned", "course": "ascent"}}, mark, why or "ascent")
        if vehicle:
            stack, rocket = vehicle
            LAUNCHES.append((t, self, rocket, site, mark))
            if stack:
                pad(self, stack, rocket, t, site)
        return self.fly(t + minutes * 60, into)

    def fly(self, when, into, mark=OURS, why=None):
        o = {k: v for k, v in into.items() if k != "around"}
        return self.step(when, {"kind": "orbit", "around": into["around"], "elements": {**o, "epoch_s": at(when)}}, mark, why)

    def leave_stage(self, when, up, left, stage, mark=OURS):
        """Lifts off and leaves its lower stage standing. The whole lander's log ends here, as History of spaceflight's
        do, and two begin: the part that flies on, which is returned, and the part that stays for good."""
        t, was = at(when), self.pieces[-1]
        assert was["state"]["kind"] == "landed" and t > was["from_s"], (self.id, when)
        was["to_s"] = t
        rest = Craft(f"{self.id[4:]}-ascent", f"{self.name}, lifted off", up, f"{self.name} from its lift-off on: what flew back up.", self.state, self.owner)
        stays = Craft(f"{self.id[4:]}-{stage.replace(' ', '-')}", f"{self.name}, {stage}", left, f"The {stage} of {self.name}, left standing where it landed.", self.state, self.owner)
        rest.first = stays.first = self.first
        self.event(t, "launch", mark).event(t, "split", mark, f"it leaves its {stage} behind", into=[rest.id, stays.id], keeps_identity=False)
        spot = was["state"]
        stays.on(t, spot["body"], (spot["lat_deg"], spot["lon_deg"]), was["mark"], was.get("why"))
        return rest.step(t, {"kind": "course", "course": {"kind": "planned", "course": "ascent"}}, mark, "ascent")

    def go(self, when, to, arrive, mark=OURS, why=None):
        """A coasting course that leaves now and gets there on the day it says. (No burn is logged: the show never
        gives one, and NAV works out what the course needs.)"""
        return self.step(when, {"kind": "course", "course": {"kind": "lambert", "to": to, "arrive_s": at(arrive)}}, mark, why)

    def burn_across(self, when, to, arrive, ends, burn_days, mark=OURS, why=None):
        """A fast crossing under power: it leaves with its world's own speed, pushes, coasts a long way and pushes
        again to meet the other world at that one's speed, for a trip too quick to be a coasting orbit round the Sun.
        `ends` is where each world is then and how it moves, in metres from the Sun and metres a second. The two
        pushes are the block `sse.flight.two_burns`, along each direction in turn."""
        (a, va), (b, vb) = ends
        t, burn = at(arrive) - at(when), burn_days * DAY
        first = [((q - p - v * t) - (w - v) * burn / 2) / (burn * (t - burn)) for p, q, v, w in zip(a, b, va, vb)]
        second = [(w - v) / burn - f for f, v, w in zip(first, va, vb)]
        push = lambda x: [round(i, 9) for i in x]
        return self.step(when, {"kind": "course", "course": {"kind": "two_burns", "from_m": list(a), "v_m_s": list(va), "burn_s": burn, "first_m_s2": push(first), "second_m_s2": push(second), "to": to}}, mark, why)

    def dock(self, when, to, mark=OURS, why=None):
        self.event(when, "join", mark, **{"with": to.id})
        return self.step(when, {"kind": "docked", "to": to.id}, mark, why)

    def gone(self, when, how, mark=OURS, why=None):
        return self.step(when, {"kind": "gone", "how": how}, mark, why)

    def stop(self, when, text, mark=OURS):
        return self.event(when, "stop", mark, type="end_of_mission", text=text)

    def log(self):
        self.events.sort(key=lambda e: e["at_s"])
        return {"construct": self.id, "name": self.name, "about": self.about, "gcat": self.jcat, "pieces": self.pieces, "events": self.events}

    @property
    def jcat(self):
        return "FAM-" + self.id[4:]


ROCKETS = {
    "Saturn V": "saturn-v-apollo", "Saturn IB": "saturn-ib-apollo", "Saturn V (cargo)": "saturn-v-cargo", "N1": "n1", "Soyuz": "soyuz-rocket", "Proton": "proton",
    "Space Shuttle": "space-shuttle-stack", "Energia": "energia-buran", "Titan IIIE": "titan-iiie", "Sea Dragon": "sea-dragon",
}


def on_a(rocket):
    return (ROCKETS.get(rocket), rocket)


def pad(craft, stack, rocket, t, site):
    """The real rocket itself, standing where the show launches it from three days before until it goes."""
    r = Craft(f"rocket-{craft.id[4:]}-{day_of(t).lower().replace('  ', ' ').replace(' ', '-')}", f"{rocket} for {craft.name}", stack,
              f"The {rocket} that launches {craft.name} on {day_of(t)}. It stands here for three days before, and is spent on the way up.", craft.state, craft.owner)
    r.first = day_of(t)
    r.on(t - 3 * DAY, EARTH, site, OURS, "on its pad; three days is ours")
    r.event(t, "launch", OURS)
    r.gone(t + 600, "reentered", OURS, "its stages fall away on the climb")


# --- flights that share a shape ------------------------------------------------------------------------------------

def apollo(cid, name, launch, spot, stay_days, back, lander="design:apollo-lm", lander_name=None, about="", mark=OURS, land=None, land_mark=OURS, polar=True, rocket="Saturn V"):
    """An Apollo: three days out, a landing, a stay, three days home."""
    up = at(launch)
    home = at(back)
    csm = Craft(cid, name, "design:apollo-csm", about)
    into = LUNAR if polar else LUNAR_FLAT
    csm.rise(up, LEO, mark, vehicle=on_a(rocket), site=KSC)
    csm.go(up + 3 * HOUR, MOON, up + 3.1 * DAY).fly(up + 3.1 * DAY, into)
    csm.go(home - 3 * DAY, EARTH, home - 1200).land(home, EARTH, SPLASH, mark, "splashdown; the place is ours")
    lm = None
    if spot:
        down = at(land) if land else round(up + 4 * DAY)
        lm = Craft(f"{cid}-lander", lander_name or f"{name} lander", lander, f"The lander of {name}.")
        lm.first = day_of(up)
        lm.dock(up + 4 * HOUR, csm, OURS, "on the way out").fly(down - 2 * HOUR, into).land(down, MOON, spot, land_mark)
        leave = min(down + stay_days * DAY, home - 3.5 * DAY)
        if lander == "design:apollo-lm":
            lm = lm.leave_stage(leave, "design:apollo-lm-ascent", "design:apollo-lm-descent", "descent stage")
        else:  # the larger lander flies up again whole
            lm.event(leave, "launch", OURS)
        lm.fly(leave + 600, into).dock(leave + 4 * HOUR, csm).gone(home - 3 * DAY, "impacted", OURS, "left behind in Moon orbit, to fall")
    return csm, lm


def shuttle(cid, name, since, flights, design="design:space-shuttle-orbiter", vehicle="Space Shuttle", about=""):
    """One orbiter over its life: at Kennedy between flights. A flight is (launch, days, what, where, mark)."""
    s = Craft(cid, name, design, about)
    s.first = day_of(at(since))
    s.on(since, EARTH, RUNWAY, OURS, "at Kennedy between flights")
    for launch, days, what, where, mark in flights:
        up = at(launch)
        down = round(up + days * DAY)
        s.rise(up, LEO, mark, what, vehicle=on_a(vehicle), site=KSC)
        if where == "moon":
            s.go(up + 4 * HOUR, MOON, up + 3.2 * DAY, OURS, what).fly(up + 3.2 * DAY, LUNAR, OURS, what)
            s.go(down - 3.2 * DAY, EARTH, down - 1200, OURS, "home")
        elif where:
            s.dock(up + 1 * DAY, where, OURS, what).fly(down - 6 * HOUR, LEO, OURS, "undocked")
        s.land(down, EARTH, RUNWAY, mark if days == 2 else OURS)
    return s


def place(cid, name, drawn, body, spot, since, mark, about, state="US", owner="NASA", why=None):
    b = Craft(cid, name, drawn, about, state, owner)
    b.first = day_of(at(since))
    return b.land(since, body, spot, mark, why)


LK_STAGES = ("design:lk-ascent", "design:lk-landing-frame", "landing frame")


def own(design):
    return f"design:{CRAFT}.{design}"


# --- the schedule --------------------------------------------------------------------------------------------------

def schedule():
    ussr = {"state": "SU", "owner": "Soviet space programme"}
    helios = {"owner": "Helios Aerospace"}

    # 1969 to 1975: the race to the Moon.
    lok = Craft("first-landing", "First Moon landing (orbiter)", "design:soyuz-7k-ok", "The Soviet craft that carried the first people to land on the Moon, in June 1969. The show gives only the landing's date; the launch and return are ours.", **ussr)
    lok.rise("1969-06-22", SOVIET_LEO, vehicle=on_a("N1"), site=BAIKONUR).go("1969-06-22 16:00", MOON, "1969-06-25 14:00").fly("1969-06-25 14:00", LUNAR_FLAT)
    lok.go("1969-06-28", EARTH, "1969-07-01 11:40").land("1969-07-01 12:00", EARTH, STEPPE)
    lk = Craft("first-landing-lk", "First Moon landing (LK)", "design:lk", "The one-person lander that put a Soviet cosmonaut on the Moon first, on 26 June 1969. Where it came down is ours.", **ussr)
    lk.dock("1969-06-22 18:00", lok).fly("1969-06-26 14:00", LUNAR_FLAT).land("1969-06-26 16:00", MOON, (1.7, -20.0), SHOW, "the day is the show's; the place is ours")
    lk = lk.leave_stage("1969-06-27 02:00", *LK_STAGES)
    lk.fly("1969-06-27 02:10", LUNAR_FLAT).dock("1969-06-27 08:00", lok).gone("1969-06-28", "impacted", OURS, "left in Moon orbit, to fall")

    apollo("apollo-11", "Apollo 11", "1969-07-16 13:32", (0.674, 23.473), 0.9, "1969-07-24 16:50", lander_name="Apollo 11 Eagle", mark=SHOW, land="1969-07-20 20:18", land_mark=SHOW, polar=False,
           about="The second landing on the Moon in this history, and the first American one. Its flight is the real one, but for a harder landing.")
    l16 = Craft("luna-16", "Luna 16", "design:soyuz-7k-ok", "The second Soviet landing, in September 1969, at the place Apollo 13 was meant for.", **ussr)
    l16.rise("1969-09-15", SOVIET_LEO, vehicle=on_a("N1"), site=BAIKONUR).go("1969-09-15 16:00", MOON, "1969-09-18 16:00").fly("1969-09-18 16:00", LUNAR_FLAT).go("1969-09-23", EARTH, "1969-09-26 11:40").land("1969-09-26 12:00", EARTH, STEPPE)
    l16k = Craft("luna-16-lk", "Luna 16 (LK)", "design:lk", "The lander of Luna 16.", **ussr)
    l16k.dock("1969-09-15 18:00", l16).fly("1969-09-20 10:00", LUNAR_FLAT).land("1969-09-20 12:00", MOON, (-6.06, -17.0), SHOW, "in Fra Mauro; the exact spot is ours")
    l16k = l16k.leave_stage("1969-09-21 12:00", *LK_STAGES)
    l16k.fly("1969-09-21 12:10", LUNAR_FLAT).dock("1969-09-21 18:00", l16).gone("1969-09-23", "impacted", OURS, "left in Moon orbit, to fall")
    apollo("apollo-12", "Apollo 12", "1969-09-19 16:22", (-3.012, -23.422), 1.3, "1969-09-29 20:58", polar=False, mark=OURS, about="Brought forward to September 1969 by the race. Lands beside Surveyor 3, as the real one did.")

    l17 = Craft("luna-17", "Luna 17", "design:soyuz-7k-ok", "A Soviet Moon flight that failed in August 1970. The show says little more; its end here is ours.", **ussr)
    l17.rise("1970-08-03", SOVIET_LEO, vehicle=on_a("N1"), site=BAIKONUR).go("1970-08-03 16:00", MOON, "1970-08-06 16:00").gone("1970-08-05", "lost_contact")
    v7 = Craft("venera-7", "Venera 7", own("venera-7"), "Three cosmonauts past Venus and home, launched in secret on an N1 in August 1970, with a probe dropped on the way.", **ussr)
    v7.rise("1970-08-15 05:38", SOVIET_LEO, SHOW, vehicle=on_a("N1"), site=BAIKONUR).go("1970-08-15 09:00", VENUS, "1970-12-12", OURS, "out to Venus; the day it gets there is ours")
    v7.event("1970-12-12", "flyby", OURS, body=VENUS, periapsis_m=6551800)
    v7.step("1970-12-12", {"kind": "course", "course": {"kind": "lambert", "to": EARTH, "arrive_s": at("1971-05-15 11:40")}}, OURS, "past Venus and home")
    v7.land("1971-05-15 12:00", EARTH, STEPPE, SHOW)
    v7p = Craft("venera-7-probe", "Venera 7 probe", "design:craft-d00329", "The probe Venera 7 drops at Venus. It lands where the real Venera 7 did.", **ussr)
    v7p.first = day_of(at("1970-08-15"))
    v7p.dock("1970-08-15 09:00", v7).land("1970-12-12 14:00", VENUS, (-5.0, -9.0), OURS, "the real Venera 7's place")
    salyut = Craft("salyut-1", "Salyut 1", "design:dos-station", "The first space station, as in our own history.", **ussr)
    salyut.rise("1971-04-19 01:40", orbit(EARTH, 200, 222, 51.6), REAL, vehicle=on_a("Proton"), site=BAIKONUR).gone("1971-10-11", "reentered", REAL)

    apollo("apollo-15", "Apollo 15", "1971-10-18", (-89.72, -154.0), 2.5, "1971-10-29", lander_name="Apollo 15 Seahawk", mark=SHOW, land="1971-10-22", land_mark=SHOW,
           about="Sent to the south pole of the Moon to look for ice, and found it at the rim of Shackleton. The day is the show's; the time is ours.")
    apollo("apollo-18", "Apollo 18", "1972-11-10", (-89.67, -150.0), 4, "1972-11-24", lander=own("lsam"), lander_name="Apollo 18 LSAM", about="The first use of the larger Lunar Surface Access Module, late in 1972. Day and place are ours.")
    james = Craft("jamestown", "Jamestown", "assembly:jamestown", "The first base on the Moon, on the rim of Shackleton crater: a hut landed by itself in 1973, then grown by every Sea Dragon since. Drawn as it stood on the day you look.")
    james.rise("1973-10-08", LEO, vehicle=on_a("Saturn V (cargo)"), site=KSC).go("1973-10-08 16:00", MOON, "1973-10-11 16:00").fly("1973-10-11 16:00", LUNAR).land("1973-10-12", MOON, JAMESTOWN, SHOW)
    apollo("apollo-21", "Apollo 21", "1974-01-28", (-89.69, -154.0), 170, "1974-07-22", lander=own("lsam"), lander_name="Apollo 21 LSAM", about="The first crew to live at Jamestown. The show dates it only to early 1974.")
    apollo("apollo-22", "Apollo 22", "1974-07-15", (-89.705, -153.5), 142, "1974-12-30", lander=own("lsam"), lander_name="Apollo 22 LSAM Excalibur", mark=SHOW, about="The second Jamestown crew, whose stay ran on for months after the Saturns were grounded. The launch day is the show's.")
    zv = Craft("zvezda", "Zvezda", "assembly:zvezda", "The Soviet base, eight miles from Jamestown, enlarged late in 1980. Drawn as it stood on the day you look.", **ussr)
    zv.rise("1974-08-11", SOVIET_LEO, vehicle=on_a("N1"), site=BAIKONUR).go("1974-08-11 16:00", MOON, "1974-08-14 16:00").fly("1974-08-14 16:00", LUNAR).land("1974-08-15", MOON, ZVEZDA, SHOW, "the show says eight miles from Jamestown; the bearing is ours")
    apollo("apollo-25", "Apollo 25", "1974-12-26", None, 0, "1975-01-08", mark=SHOW, about="Sent to help Apollo 24 while it was out of control. The return day is ours.")
    a24 = Craft("apollo-24", "Apollo 24", "design:apollo-csm", "Launched on 24 December 1974 to relieve Jamestown. Its third stage burned too long and threw it past the Moon.")
    a24.rise("1974-12-24", LEO, SHOW, vehicle=on_a("Saturn V"), site=KSC).go("1974-12-26 20:00", MOON, "1974-12-30 12:00").fly("1974-12-30 12:00", orbit(EARTH, 200000, 600000, 28.6), OURS, "past the Moon and far out; the shape is ours").stop("1975-01-08", "the crew reach the Moon and home by other craft; how it ended is ours")
    osprey = Craft("apollo-24-lander", "Apollo 24 LSAM Osprey", own("lsam"), "The lander of Apollo 24, which carried its commander on to Jamestown alone.")
    osprey.first = day_of(at("1974-12-24"))
    osprey.dock("1974-12-26 21:00", a24).go("1974-12-30 10:00", MOON, "1975-01-01 12:00").fly("1975-01-01 12:00", LUNAR).land("1975-01-02", MOON, (-89.695, -156.5))

    hyp = Craft("hyperion", "Hyperion", own("hyperion-orbiter"), "NASA's Mars orbiter of 1975, this history's Viking.")
    hyp.rise("1975-08-20", LEO, vehicle=on_a("Titan IIIE"), site=KSC).go("1975-08-20 14:00", MARS, "1976-06-19").fly("1976-06-19", orbit(MARS, 1500, 32800, 38.0))
    her = Craft("hermes", "Hermes", own("hermes-lander"), "The lander Hyperion carried. Its place is the real Viking 1's.")
    her.first = day_of(at("1975-08-20"))
    her.dock("1975-08-20 14:00", hyp).land("1976-07-20", MARS, (22.48, -49.97))
    sky = Craft("skylab", "Skylab", "design:skylab", "America's first station, up some time from 1974 to 1980 and still working in 1995. Its first and last days are ours.")
    sky.rise("1975-05-14", orbit(EARTH, 435, i=50.0), vehicle=on_a("Saturn V (cargo)"), site=KSC).gone("1996-09-01", "reentered", OURS, "after the International Space Port took over")

    # 1977 to 1995: Sea Dragons from the sea, and the shuttles.
    for n, when, mark, load in [(1, "1977-06-15", OURS, "the first"), (16, "1983-08-10", OURS, "carrying the Moon marines' stores"), (17, "1983-09-18", OURS, "carrying the parts and weapons the Soviets blockaded; blown up near the Moon"),
                                (38, "1992-08-05", OURS, "with parts for Sojourner 1"), (39, "1992-08-25", OURS, "with parts for Sojourner 1"), (46, "1995-03-10", OURS, "for Jamestown"), (47, "1995-05-20", OURS, "for Jamestown"), (48, "1995-07-15", OURS, "for Jamestown")]:
        d = Craft(f"sea-dragon-{n}", f"Sea Dragon {n}", own("sea-dragon"), f"The huge rocket that floats upright in the sea and lifts from it, {load}. The show gives its month or season; the day is ours, and only its upper stage goes on.")
        t = at(when)
        d.first = day_of(t)
        d.on(t - 3 * DAY, EARTH, PACIFIC, OURS, "afloat; the place is ours")
        d.rise(t, LEO, mark, vehicle=(None, "Sea Dragon"), site=PACIFIC).go(t + 4 * HOUR, MOON, t + 3.2 * DAY)
        if n == 17:
            d.gone(t + 3 * DAY, "lost_contact", OURS, "destroyed")
        else:
            d.fly(t + 3.2 * DAY, LUNAR).land(t + 4 * DAY, MOON, (-89.72, -157.0 - n / 10), OURS).gone(t + 60 * DAY, "landed_lost", OURS, "taken apart for the base")

    hubble = Craft("paine-telescope", "Thomas Paine Space Telescope", own("paine-telescope"), "The telescope that is mended in 1992 and finds Goldilocks in 2003. First in low orbit, then out near the Earth and Sun's second balance point.")
    hubble.rise("1988-04-10", orbit(EARTH, 540, i=28.5), OURS, vehicle=(None, "Space Shuttle"), site=KSC)
    hubble.fly("2000-06-01", {"around": SUN, "a_m": round(AU_M * 1.01), "e": 0.0167, "i_deg": 0.0, "node_deg": 0.0, "peri_deg": 102.94, "m0_deg": 147.0}, OURS, "near the second balance point; when it moved is ours")
    crew_note = "Named in the show's crew rotations: the flight's number is the show's, the day is ours."

    def jt(n):
        return f"Jamestown crew rotation, Jamestown {n}"

    def fleet(cid, name, flights, since="1981-09-01", more=""):
        return shuttle(cid, name, since, flights, about=f"One of the first ten Space Shuttles. {more}{crew_note}".strip())

    fleet("enterprise", "Enterprise", [("1981-08-15", 3, "the first Space Shuttle flight", None, SHOW), ("1992-07-09", 9, "mending the Thomas Paine Space Telescope", None, OURS), ("1992-10-20", 8, jt(200), "moon", OURS), ("1995-08-20", 8, jt(233), "moon", OURS)], "1981-06-01", "The first to fly, on 15 August 1981. ")
    fleet("columbia", "Columbia", [("1982-04-12", 9, jt(36), "moon", OURS), ("1983-05-12", 10, "Jamestown crew home, in Moon orbit on 20 May", "moon", OURS), ("1983-09-02", 8, jt(91), "moon", OURS), ("1992-06-15", 8, jt(196), "moon", OURS), ("1994-12-20", 8, jt(225), "moon", OURS)])
    fleet("atlantis", "Atlantis", [("1982-08-10", 8, "Skylab 12", sky, OURS), ("1983-08-05", 6, "STS-83-Q", None, OURS), ("1995-02-20", 8, jt(227), "moon", OURS)])
    fleet("challenger", "Challenger", [("1983-04-04", 6, "STS-83-I", None, OURS), ("1983-07-25", 8, jt(90), "moon", OURS), ("1995-01-22", 8, jt(226), "moon", OURS)])
    fleet("discovery", "Discovery", [("1983-06-23", 8, jt(89), "moon", OURS), ("1984-01-16", 8, jt(93), "moon", OURS), ("1992-03-20", 8, jt(193), "moon", OURS), ("1995-05-22", 8, jt(230), "moon", OURS)])
    fleet("kon-tiki", "Kon-Tiki", [("1983-05-14", 9, "Skylab 19", sky, OURS), ("1992-07-20", 8, jt(197), "moon", OURS)])
    fleet("beagle", "Beagle", [("1983-07-05", 8, "Skylab", sky, OURS), ("1992-02-20", 8, jt(192), "moon", OURS), ("1995-06-22", 8, jt(231), "moon", OURS)])
    fleet("victoria", "Victoria", [("1983-10-20", 8, jt(92), "moon", OURS), ("1992-05-18", 8, jt(195), "moon", OURS), ("1995-07-22", 8, jt(232), "moon", OURS)])
    fleet("constitution", "Constitution", [("1983-11-22", 6, "STS-83-V", None, OURS), ("1994-11-18", 8, jt(224), "moon", OURS), ("1995-04-20", 8, jt(229), "moon", OURS)])
    fleet("endeavour", "Endeavour", [("1983-12-15", 6, "STS-83-Y", None, OURS), ("1992-04-18", 8, jt(194), "moon", OURS), ("1995-03-22", 8, jt(228), "moon", OURS)])

    def nerva(cid, name, since, flights, about, design="pathfinder-shuttle", retired=None):
        s = shuttle(cid, name, since, flights, own(design), "carrier aircraft", about)
        if retired:
            s.stop(retired, "retired", SHOW)
        return s

    ROCKETS["carrier aircraft"] = None
    nerva("pathfinder", "Pathfinder", "1983-07-01", [("1983-09-19", 9, "first flight, escorting Sea Dragon 17", "moon", OURS), ("1992-05-05", 9, "STS-92-K", "moon", OURS), ("1995-09-20", 9, jt(234), "moon", OURS)],
          "The first shuttle with a nuclear engine, dropped from a carrier aircraft. First flown in September 1983, retired in 2010.", retired="2010-06-01")
    nerva("vanguard", "Vanguard", "1994-01-01", [("1995-04-05", 9, "Skylab 44", sky, OURS)], "Another Pathfinder shuttle, flying by 1995. The day is ours.")
    nerva("third-generation-shuttle", "Third generation shuttle", "1997-01-01", [("1997-03-10", 9, "first flight", None, OURS)], "NASA's third shuttle design, first flown in 1997. The show gives the year.", "third-generation-shuttle")

    mir = Craft("mir", "Mir", own("mir-1983"), "The Soviet station, already flying in September 1983, where Buran stops on its way to the Moon. The show gives neither its first day nor its last.", **ussr)
    mir.rise("1983-02-20", orbit(EARTH, 350, i=51.6), vehicle=on_a("Proton"), site=BAIKONUR)
    buran = Craft("buran", "Buran", "design:buran-orbiter", "The Soviet shuttle. Its first flight, in September 1983, went to Mir for fuel and on to blockade the Moon.", **ussr)
    buran.first = day_of(at("1983-09-17"))
    buran.on("1983-08-01", EARTH, BAIKONUR, OURS, "before its first flight")
    buran.rise("1983-09-17", SOVIET_LEO, SHOW, vehicle=on_a("Energia"), site=BAIKONUR).dock("1983-09-17 18:00", mir).fly("1983-09-18 02:00", SOVIET_LEO).go("1983-09-18 04:00", MOON, "1983-09-21").fly("1983-09-21", LUNAR).go("1983-09-26", EARTH, "1983-09-29 11:40").land("1983-09-29", EARTH, BAIKONUR)
    a75 = Craft("apollo-75", "Apollo 75", "design:apollo-csm", "The handshake in orbit with a Soyuz, in the middle of the Jamestown crisis. The launch day is the show's.")
    a75.rise("1983-09-19", orbit(EARTH, 225, i=51.8), SHOW, vehicle=on_a("Saturn IB"), site=KSC)
    soyuz = Craft("soyuz-apollo", "Soyuz (Apollo-Soyuz)", "design:soyuz-7k-t", "The Soviet half of the handshake in orbit of September 1983. The show dates the American launch; this one's day is ours.", **ussr)
    soyuz.rise("1983-09-19 05:00", orbit(EARTH, 225, i=51.8), vehicle=on_a("Soyuz"), site=BAIKONUR)
    a75.dock("1983-09-21 16:00", soyuz).fly("1983-09-23", orbit(EARTH, 225, i=51.8)).land("1983-09-27", EARTH, SPLASH)
    soyuz.land("1983-09-25", EARTH, STEPPE)

    # The Moon's other places.
    place("mine-357-bravo", "357/Bravo", "assembly:mine-357-bravo", MOON, BRAVO, "1983-05-21", SHOW, "The lithium claim across Shackleton that nearly started a war. Claimed on 21 May 1983, taken by the Soviets, and taken back by the marines.")
    place("chinese-lunar-base", "Chinese lunar base", "assembly:chinese-lunar-base", MOON, (-88.2, 15.0), "1987-07-15", SHOW, "China's base, opened in July 1987. Where it stands is ours: the show never says.", "CN", "China", "the month is the show's, the day and place are ours")
    moonlab = Craft("moonlab", "MoonLab", own("moonlab"), "A station in orbit round the Moon, working before 1989. Its first day is ours.")
    moonlab.first = day_of(at("1985-06-01"))
    moonlab.fly("1985-06-01", orbit(MOON, 200, i=88.0))

    # Polaris, then Phoenix.
    ph = Craft("phoenix", "Phoenix (once Polaris)", "assembly:phoenix", "Built from 1990 as the Polaris hotel, wrecked on its opening night of 17 July 1992, bought by Helios and turned into the ship Phoenix, and since 1995 a station in orbit round Mars. Drawn as it stood on the day you look.", **helios)
    ph.first = day_of(at("1990-06-01"))
    ph.fly("1990-06-01", orbit(EARTH, 400, i=28.6), OURS, "the first pieces go up; the year is the show's")
    ph.go("1994-10-08", MARS, "1995-02-14", OURS, "for Mars; the season is the show's, the day is ours").fly("1995-02-14", orbit(MARS, 500, i=25.0), OURS, "in Mars orbit ever since")
    for n, name, since, flights in [(1, "Polaris spaceplane 1", "1987-01-10", [("1987-02-10", 2), ("1990-06-02", 5), ("1992-07-16", 3)]), (2, "Polaris spaceplane 2", "1990-01-10", [("1991-04-10", 5), ("1992-07-17", 1)])]:
        p = Craft(f"polaris-plane-{n}", name, own("polaris-spaceplane"), "The small spaceplane that takes guests and builders up to Polaris. Its first flight is early 1987 in the show; the days here are ours.", **{"owner": "Polaris Space Tours"})
        p.first = day_of(at(since))
        p.on(since, EARTH, RUNWAY, OURS, "between flights")
        for when, days in flights:
            t = at(when)
            p.rise(t, LEO, vehicle=(None, "carrier aircraft"), site=KSC)
            if t > at("1990-06-01"):
                p.dock(t + 6 * HOUR, ph).fly(t + days * DAY - 5 * HOUR, LEO)
            p.land(t + days * DAY, EARTH, RUNWAY)
    port = Craft("international-space-port", "International Space Port", "assembly:international-space-port", "The harbour in Earth orbit that Mars ships leave from, built between 1996 and 1999. Drawn as it stood on the day you look.", owner="M-7")
    port.first = day_of(at("1996-06-01"))
    port.fly("1996-06-01", orbit(EARTH, 420, i=28.6), OURS, "the first pieces go up; the years are the show's")

    # 1994 and 1995: the race to Mars.
    nk = Craft("north-korean-capsule", "North Korean Mars capsule", own("north-korean-mars-capsule"), "Everyone took it for a robot. It left weeks before the others and landed first, on 8 February 1995, with two aboard. Where it stands, near Happy Valley, is ours.", "KP", "North Korea")
    nk.rise("1994-09-10", orbit(EARTH, 250, i=41.0)).go("1994-09-10 16:00", MARS, "1995-02-08 11:30").land("1995-02-08", MARS, (-10.2, -71.7), SHOW, "the day is the show's, the place is ours")
    s1 = Craft("sojourner-1", "Sojourner 1 (Sojourner-T)", "assembly:sojourner-1", "NASA's Mars ship, built at Jamestown and flown from the Moon. A dust storm broke its engines as it landed, and it stood at Happy Valley for seventeen years, until Helios made it Sojourner-T and flew it to Titan. Drawn as it stood on the day you look.")
    s1.first = day_of(at("1994-10-14"))
    s1.on("1994-07-01", MOON, (-89.71, -153.0), OURS, "finished at Jamestown; the day is ours")
    s1.event("1994-10-14", "launch", OURS)
    s1.step("1994-10-14", {"kind": "course", "course": {"kind": "planned", "course": "ascent"}}, OURS, "from the Moon; the season is the show's")
    s1.fly("1994-10-14 12:10", LUNAR).go("1994-10-14 18:00", MARS, "1995-02-15 11:30", OURS).land("1995-02-15", MARS, HAPPY_VALLEY, SHOW, "lands in a storm, and stays")
    s1.event("2012-07-19", "launch", SHOW, "as Sojourner-T, for Titan")
    s1.step("2012-07-19", {"kind": "course", "course": {"kind": "planned", "course": "ascent"}}, SHOW, "from Happy Valley")
    s1.fly("2012-07-19 12:10", orbit(MARS, 300, i=25.0)).burn_across("2012-07-19 20:00", TITAN, "2013-01-15 11:30", ((MARS_LEFT, MARS_LEFT_V), (TITAN_LANDED, TITAN_LANDED_V)), 30, OURS, "about six months out").land("2013-01-15", TITAN, (5.0, 175.0), OURS, "the show says about six months; the day and place are ours")
    m94 = Craft("mars-94", "Mars-94", own("mars-94"), "The Soviet entry, launched whole from Baikonur. Its engines failed on the way and its crew were taken aboard Sojourner 1.", **ussr)
    m94.first = day_of(at("1994-10-12"))
    m94.on("1994-10-01", EARTH, BAIKONUR, OURS, "on its pad")
    m94.rise("1994-10-12", SOVIET_LEO).go("1994-10-12 16:00", MARS, "1995-02-16").gone("1995-01-05", "lost_contact", OURS, "its engines overheat and it is lost; the day is ours")
    pop = Craft("popeye", "Popeye (MSAM)", own("msam-popeye"), "The lander Phoenix carried, which turned back from the first landing in a dust storm.", **helios)
    pop.first = day_of(at("1994-10-08"))
    pop.dock("1994-10-08 13:00", ph).land("1995-02-20", MARS, (-10.146, -72.504), OURS, "the first landing was given up on 15 February; this one's day is ours").gone("1995-03-31", "landed_lost", OURS, "hurt in the landslide, and used up in the months after")
    place("happy-valley", "Happy Valley", "assembly:happy-valley", MARS, HAPPY_VALLEY, "1995-02-18", SHOW, "The first base on Mars, in Melas Chasma: a few modules beside a broken ship in 1995, a town of about five thousand by 2012. Drawn as it stood on the day you look.", owner="NASA, then the Mars alliance")
    hb = place("helios-mars-base", "Helios Mars base", "assembly:helios-mars-base", MARS, (-10.15, -72.5), "1995-02-20", SHOW, "The Helios camp under Gagarin Ridge, buried by a landslide at the end of March 1995.", **helios)
    hb.on("1995-03-31", MARS, (-10.15, -72.5), SHOW, "after the landslide", "buried by a landslide off Gagarin Ridge")
    for n, leave, there, home, back in [(2, "1996-12-10", "1997-05-20", "1998-07-05", "1999-02-05"), (3, "1998-12-20", "1999-03-20", "1999-03-26", "1999-07-25")]:
        s = Craft(f"sojourner-{n}", f"Sojourner {n}", own("sojourner-class"), ("Brings home the crews stranded in 1995 and new people out." if n == 2 else "Held the record to Mars, at about ninety days, until Unity.") + " The year is the show's, the days are ours.")
        s.first = day_of(at(leave))
        s.on(at(leave) - 90 * DAY, MOON, (-89.71, -152.5 + n / 10), OURS, "made ready at Jamestown")
        s.event(leave, "launch", OURS)
        s.fly(at(leave) + 600, LUNAR).go(at(leave) + 6 * HOUR, MARS, there).fly(there, orbit(MARS, 400, i=25.0)).go(home, EARTH, back)
        s.fly(back, orbit(EARTH, 450, i=28.6)).stop("2000-01-01", "retired")

    # 1999 on: a month to Mars.
    unity = Craft("unity", "Unity", own("unity"), "The Helios liner with plasma engines, which cut the trip to Mars to about a month from 1999. It flies when Earth and Mars are close; the days are ours, and the trips the show dates are 2003's.", **helios)
    unity.first = "1999 Apr  1"
    unity.fly("1999-02-01", orbit(EARTH, 430, i=28.6), OURS, "at the International Space Port")
    home = orbit(EARTH, 430, i=28.6)
    there = orbit(MARS, 520, i=25.0)
    trips = [("1999-04-08", "1999-05-20"), ("2001-05-28", "2001-07-08"), ("2003-05-20", "2003-07-02"), ("2003-08-14", "2003-09-26"), ("2005-10-22", "2005-12-04"), ("2007-12-08", "2008-01-20"), ("2010-01-13", "2010-02-26"), ("2012-02-16", "2012-03-31")]
    for out, back in trips:
        a, b = at(out), at(back)
        unity.go(a, MARS, a + 31 * DAY, SHOW if out.startswith("2003") else OURS, "a month to Mars").fly(a + 31 * DAY, there, OURS, "alongside Phoenix")
        unity.go(b, EARTH, b + 35 * DAY, OURS, "home").fly(b + 35 * DAY, home, OURS, "at the International Space Port")
    for n in (1, 2, 3, 4):
        h = Craft(f"hopper-{n}", f"Hopper-{n}", own("hopper"), "The bus between Phoenix and the pads of Happy Valley." + (" The one that brought the new workers down in 2003." if n == 4 else ""), **helios)
        h.first = "2002 Jun  1"
        spot = (HAPPY_VALLEY[0] - 0.004 * n, HAPPY_VALLEY[1] + 0.006)
        h.on("2002-06-01", MARS, spot, OURS, "on its pad; the day is ours")
        for t in (at("2003-06-20") + n * HOUR, at("2003-09-14") + n * HOUR, at("2012-03-19") + n * HOUR):
            h.event(t, "launch", OURS)
            h.fly(t + 600, there).dock(t + 5 * HOUR, ph).fly(t + 9 * HOUR, there).land(t + 11 * HOUR, MARS, spot)

    # Asteroids.
    mars_like = {"around": SUN, "a_m": round(AU_M * 1.5237), "e": 0.0934, "i_deg": 1.85, "node_deg": 49.56, "peri_deg": 286.5}
    r1 = Craft("ranger-1", "Ranger-1", own("ranger-1"), "Went to catch the asteroid Kronos on 17 March 2003. The rock broke loose, and two of the crew died.", owner="M-7 and Helios")
    r1.first = "2003 Feb 20"
    r1.dock("2002-12-01", ph, OURS, "at Phoenix").fly("2003-02-20", {**mars_like, "m0_deg": 259.7}, OURS, "out to Kronos, which the show puts near Mars' path").step("2003-03-17", {"kind": "orbit", "around": SUN, "elements": {**{k: v for k, v in mars_like.items() if k != "around"}, "m0_deg": 259.7, "epoch_s": at("2003-02-20")}}, SHOW, "the try at moving Kronos fails")
    r1.fly("2003-05-10", there, OURS, "limps back to Phoenix")
    r2 = Craft("ranger-2", "Ranger-2", own("ranger-2"), "Turned Goldilocks into orbit round Mars in October 2003, against its orders. The real push that would take is far beyond any ship this size; the story has it, so the log does.", owner="M-7 and Helios")
    r2.first = "2003 Sep 20"
    r2.dock("2003-07-20", ph, OURS, "being fitted at Phoenix")
    gold = Craft("goldilocks", "Goldilocks (2003LC)", "assembly:goldilocks", "The iridium asteroid, found on 2 July 2003 on its way in from near Jupiter, and turned into orbit round Mars on 7 October 2003 to be its third moon. Its path is ours, laid to meet Mars on the day.", owner="nobody")
    gold.first = "2003 Jul  2"
    path = {"around": SUN, "a_m": round(AU_M * 3.295), "e": 0.578, "i_deg": 1.85, "node_deg": 49.56, "peri_deg": 310.4}
    gold.fly("2003-07-02", {**path, "m0_deg": round(360 - 97 * 0.9856 / 3.295 ** 1.5, 3)}, SHOW, "found on this day; the path is ours")
    round_mars = orbit(MARS, 14000, 15500, 20.0)
    gold.fly("2003-10-07", round_mars, SHOW, "caught; the size of the orbit is ours")
    r2.fly("2003-09-20", {**path, "m0_deg": round(360 - 17 * 0.9856 / 3.295 ** 1.5, 3)}, OURS, "out with the rock, turning it").fly("2003-10-07", round_mars, OURS, "alongside the rock")
    r2.fly("2003-10-20", there)
    kuz = Craft("kuznetsov-station", "Kuznetsov Station", "assembly:goldilocks", "The mining station on Goldilocks, with about eighty people at work by 2012. It was there by 2012; its first day is ours.", owner="Mars alliance")
    kuz.first = "2005 Mar  1"
    kuz.dock("2005-03-01", gold, OURS, "on the rock")

    # Mars fills up.
    place("chollima", "Chollima base", "assembly:chollima", MARS, (-49.84, -43.31), "2002-06-01", OURS, "North Korea's base in Argyre, there before 2004. The day and the exact spot are ours.", "KP", "North Korea")
    place("isn-mars-base", "ISN Mars base", "assembly:isn-mars-base", MARS, (-8.7, -70.2), "2008-09-01", OURS, "The base of the independent spacefaring nations, somewhere near Happy Valley by 2012. The day and spot are ours.", "ISN", "Independent Spacefaring Nations")
    place("mars-space-elevator", "Mars space elevator works", "assembly:mars-space-elevator", MARS, (1.48, -112.96), "2008-10-01", OURS, "The foot of the elevator Kuragin was hired to build in 2008. The show does not say where; Pavonis Mons, on the equator, is ours.", "SU", "Kuragin")
    place("korolev-outpost-one", "Korolev Outpost One", "assembly:korolev-outpost-one", MARS, (71.78, 165.48), "2010-05-01", OURS, "The outpost on the rim of Korolev crater, above its lake of ice, there by 2012. The day is ours.", **helios)
    ti = Craft("titan-probe", "Helios Titan probe", own("outer-moons-probe"), "One of the uncrewed probes sent to the outer moons from 2008. Days and place are ours.", **helios)
    ti.rise("2008-03-01", LEO).go("2008-03-01 20:00", TITAN, "2011-03-01 11:30").land("2011-03-01", TITAN, (4.0, 170.0))
    ju = Craft("jupiter-probe", "Kuragin Jupiter probe", own("outer-moons-probe"), "Kuragin's probe to the moons of Jupiter, from 2008. The days are ours.", "SU", "Kuragin")
    ju.rise("2008-05-01", SOVIET_LEO).go("2008-05-01 20:00", JUPITER, "2010-08-01").fly("2010-08-01", orbit(JUPITER, 1000000, 1900000, 1.0))

    # 2012.
    brad = Craft("uss-bradford", "USS Bradford", own("uss-bradford"), "The peacekeepers' warship, sent to Mars when Happy Valley rose in 2012. The year is the show's; the days are ours.", "M-6", "Off-Planet Expeditionary Force")
    brad.first = "2012 Jan  1"
    brad.fly("2012-01-01", orbit(EARTH, 600, i=28.6)).go("2012-05-28", MARS, "2012-09-05").fly("2012-09-05", orbit(MARS, 600, i=25.0))
    for n in range(1, 9):
        sh = Craft(f"landing-shuttle-{n}", f"Bradford landing shuttle {n}", own("opef-landing-shuttle"), "One of the eight landing shuttles aboard USS Bradford.", "M-6", "Off-Planet Expeditionary Force")
        sh.first = "2012 Jan  1"
        sh.dock("2012-01-01", brad)
        if n <= 4:
            sh.land(at("2012-09-08") + n * 1200, MARS, (HAPPY_VALLEY[0] + 0.02, HAPPY_VALLEY[1] + 0.005 * n), OURS, "the day and the ground are ours")
    k1 = Craft("kosmos-1", "Kosmos-1", own("kosmos-1"), "Kuragin's ship in the race to Titan, launched from Baikonur on 15 July 2012. It came in wrong and skipped off Titan's air, away for good.", "SU", "Kuragin")
    k1.on("2012-07-01", EARTH, BAIKONUR, OURS, "on its pad")
    k1.rise("2012-07-15", SOVIET_LEO, SHOW).burn_across("2012-07-15 18:00", TITAN, "2013-01-05", ((EARTH_LEFT, EARTH_LEFT_V), (TITAN_MISSED, TITAN_MISSED_V)), 30).gone("2013-01-05", "escaped", SHOW, "skips off Titan's air; the day is ours")


# --- who was aboard ------------------------------------------------------------------------------------------------

PEOPLE = {
    "ed": ("Baldwin, Edward", "US"), "gordo": ("Stevens, Gordo", "US"), "tracy": ("Stevens, Tracy", "US"), "danielle": ("Poole, Danielle", "US"), "molly": ("Cobb, Molly", "US"),
    "ellen": ("Wilson, Ellen", "US"), "liu": ("Liu, Harrison", "US"), "sedgewick": ("Sedgewick, Frank", "US"), "vasiliev": ("Vasiliev, Mikhail", "SU"), "campbell": ("Campbell, Doreen", "IE"),
    "danny": ("Stevens, Danny", "US"), "kelly": ("Baldwin, Kelly", "US"), "tyler": ("Tyler, William", "US"), "baranov": ("Baranov, Rolan", "SU"), "kuznetsov": ("Kuznetsov, Grigory", "SU"), "mayakovsky": ("Mayakovsky, Dimitri", "SU"),
    "lee": ("Lee Jung-Gil", "KP"), "miles": ("Dale, Miles", "US"), "dev": ("Ayesa, Dev", "US"), "peters": ("Peters, George", "US"), "massey": ("Massey, Samantha", "US"), "jiang": ("Jiang Hua", "CN"),
}
LEGS = [  # person, from, to, craft, role, mark
    ("ed", "1971-10-18", "1971-10-29", "apollo-15", "commander", SHOW), ("molly", "1971-10-18", "1971-10-29", "apollo-15", "lunar module pilot", SHOW), ("sedgewick", "1971-10-18", "1971-10-29", "apollo-15", "command module pilot", SHOW),
    ("molly", "1974-02-01", "1974-07-22", "jamestown", "first crew", OURS),
    ("ed", "1974-07-19", "1974-12-30", "jamestown", "commander", OURS), ("gordo", "1974-07-19", "1974-12-07", "jamestown", "crew", OURS), ("danielle", "1974-07-19", "1974-12-07", "jamestown", "crew", OURS),
    ("ellen", "1974-12-24", "1975-01-02", "apollo-24", "crew", OURS), ("liu", "1974-12-24", "1974-12-26", "apollo-24", "crew", OURS), ("molly", "1974-12-26", "1975-01-08", "apollo-25", "crew", OURS), ("ellen", "1975-01-02", "1975-06-01", "jamestown", "commander", OURS),
    ("vasiliev", "1974-08-15", "1975-02-15", "zvezda", "first crew", OURS),
    ("ellen", "1982-04-16", "1983-05-18", "jamestown", "commander", OURS), ("ellen", "1983-05-18", "1983-05-22", "columbia", "passenger", OURS), ("campbell", "1983-05-14", "1983-05-23", "skylab", "solar astronomer", OURS), ("molly", "1983-05-15", "1983-07-01", "jamestown", "crew", OURS),
    ("tracy", "1983-07-29", "1983-09-26", "jamestown", "pilot", OURS), ("gordo", "1983-09-06", "1983-09-26", "jamestown", "crew", OURS), ("danielle", "1983-09-19", "1983-09-27", "apollo-75", "commander", SHOW), ("ed", "1983-09-19", "1983-09-28", "pathfinder", "commander", OURS),
    ("danny", "1992-07-16", "1992-07-19", "phoenix", "wedding party", OURS), ("ed", "1992-07-16", "1992-07-19", "phoenix", "guest", OURS),
    ("lee", "1994-09-10", "1995-02-08", "north-korean-capsule", "commander", OURS), ("lee", "1995-02-08", "1995-10-15", "north-korean-capsule", "stranded", OURS),
    ("ed", "1994-10-08", "1995-02-20", "phoenix", "commander", OURS), ("danny", "1994-10-08", "1995-02-20", "phoenix", "crew", OURS), ("ed", "1995-02-20", "1995-03-31", "helios-mars-base", "commander", OURS), ("danny", "1995-02-20", "1995-03-31", "helios-mars-base", "crew", OURS),
    *[(p, "1994-10-14", "1995-02-18", "sojourner-1", r, OURS) for p, r in [("danielle", "commander"), ("kelly", "science officer"), ("tyler", "pilot"), ("baranov", "cosmonaut")]],
    *[(p, "1994-10-12", "1995-01-05", "mars-94", r, OURS) for p, r in [("kuznetsov", "commander"), ("mayakovsky", "crew")]], *[(p, "1995-01-05", "1995-02-18", "sojourner-1", "taken aboard", OURS) for p in ("kuznetsov", "mayakovsky")],
    *[(p, "1995-02-18", "1997-05-20", "happy-valley", r, OURS) for p, r in [("danielle", "commander"), ("tyler", "crew"), ("baranov", "crew"), ("kuznetsov", "crew"), ("mayakovsky", "crew")]], ("ed", "1995-03-31", "1997-05-20", "happy-valley", "crew", OURS), ("kelly", "1995-02-18", "1995-10-20", "happy-valley", "science officer", OURS), ("lee", "1995-10-15", "1997-05-20", "happy-valley", "crew", OURS),
    ("ed", "2001-06-28", "2003-02-20", "happy-valley", "executive officer", OURS), ("ed", "2003-02-20", "2003-04-10", "ranger-1", "commander", OURS), ("ed", "2003-05-12", None, "happy-valley", "resident", OURS), ("kuznetsov", "2003-02-20", "2003-03-17", "ranger-1", "crew", OURS), ("peters", "2001-06-28", "2003-07-02", "happy-valley", "base commander", OURS),
    *[(p, "2003-05-20", "2003-06-20", "unity", "passenger", OURS) for p in ("danielle", "miles", "massey")], ("danielle", "2003-06-20", "2005-12-04", "happy-valley", "base commander", OURS), ("miles", "2003-06-20", None, "happy-valley", "worker", OURS), ("massey", "2003-06-20", "2005-12-04", "happy-valley", "worker", OURS),
    ("kelly", "2003-08-14", "2003-09-14", "unity", "passenger", SHOW), ("dev", "2003-08-14", "2003-09-14", "unity", "passenger", OURS), ("dev", "2003-09-14", None, "happy-valley", "resident", OURS), ("kelly", "2003-09-14", "2010-05-01", "happy-valley", "scientist", OURS), ("kelly", "2010-05-01", "2012-07-10", "korolev-outpost-one", "lead scientist", OURS),
    ("jiang", "2011-01-01", None, "isn-mars-base", "base commander", OURS), ("kelly", "2012-07-19", None, "sojourner-1", "commander", OURS),
]
OPEN_END = "2013-06-01"

# How big each thing is, for the catalogue: length, width in metres (ours, from the models; the real ones from theirs).
SIZES = {
    "design:soyuz-7k-ok": (8.1, 9.8), "design:soyuz-7k-t": (8.1, 2.7), "design:lk": (5.0, 2.9), "design:lk-ascent": (3.1, 2.2), "design:lk-landing-frame": (2.1, 2.9), "design:apollo-csm": (13.5, 7.7), "design:apollo-lm": (6.2, 4.3), "design:apollo-lm-ascent": (3.7, 4.3), "design:apollo-lm-descent": (2.6, 4.3), "design:craft-d00329": (2.5, 1.2), "design:dos-station": (13.7, 17.1),
    "design:skylab": (32.0, 34.1), "design:space-shuttle-orbiter": (38.5, 23.9), "design:buran-orbiter": (38.0, 23.9),
}
OWN_SIZES = {
    "lsam": (11.2, 9.8), "sea-dragon": (147, 23), "pathfinder-shuttle": (53.3, 30.4), "third-generation-shuttle": (67.9, 39.5), "polaris-spaceplane": (26, 16.6), "venera-7": (16.3, 16.2), "moonlab": (19.7, 32.2), "paine-telescope": (13.2, 23.6),
    "msam-popeye": (12.9, 9.8), "sojourner-class": (52.3, 18.8), "mars-94": (58, 31.8), "north-korean-mars-capsule": (9.7, 11), "hyperion-orbiter": (3.5, 10.4), "hermes-lander": (1.9, 2.8), "unity": (89.2, 56.8), "hopper": (14.1, 8.4), "ranger-1": (70, 39.2),
    "ranger-2": (67, 39.2), "uss-bradford": (121, 56.3), "opef-landing-shuttle": (17.1, 13), "kosmos-1": (59.5, 27.6), "outer-moons-probe": (7.8, 5.4), "mir-1983": (15.2, 27), "phoenix": (135.4, 163.6), "international-space-port": (89, 107.2),
    "jamestown": (13.3, 189.4), "zvezda": (13.8, 109), "mine-357-bravo": (12, 73.2), "chinese-lunar-base": (9.3, 94.3), "happy-valley": (32, 277.9), "helios-mars-base": (18, 78.8), "chollima": (9.3, 106.1), "isn-mars-base": (24, 157.2),
    "korolev-outpost-one": (24, 86.7), "mars-space-elevator": (92, 120), "goldilocks": (1100, 654), "sojourner-1": (60, 128.4), "saturn-v-apollo": (109.3, 10.1), "saturn-v-cargo": (104.4, 10.1), "saturn-ib-apollo": (64.2, 7.7),
    "n1": (77.9, 14), "soyuz-rocket": (42, 8.3), "proton": (55.9, 7.4), "space-shuttle-stack": (49.5, 35.4), "energia-buran": (61.3, 34.7), "titan-iiie": (52.2, 9.3),
}


def drives():
    """What the bases drive (WC1): worked out by scripts/base-round.mjs, by the rules the app parks a base's vehicles by."""
    bases = {c.id: c for c in ALL}
    for v in json.loads((Path(__file__).with_name("base-round.json")).read_text(encoding="utf-8")):
        base = bases[v["base"]]
        c = Craft(v["id"], v["name"], f"design:{v['design']}", f"{v['kind']} of {base.name}, there from {day_of(at(v['from'])).strip()}. That it has one, and where it is parked, is ours.", base.state, base.owner)
        c.step(v["from"], {"kind": "landed", "body": v["body"], "lat_deg": v["lat_deg"], "lon_deg": v["lon_deg"], "faces_deg": v["faces_deg"]}, OURS, "parked by the base")
        if "wrecked" in v:
            c.step(v["wrecked"]["from"], {**c.pieces[-1]["state"], "wrecked": v["wrecked"]["by"]}, OURS, "lost with the base")
        SIZES[c.drawn] = (v["size_m"][0], v["size_m"][1])


def dump(doc, tight=False):
    return json.dumps(doc, indent=None if tight else 1, ensure_ascii=False) + "\n"


def build():
    schedule()
    drives()
    for c in ALL:
        if ":" not in c.drawn:
            c.drawn = own(c.drawn)
    ids = {c.id for c in ALL}
    assert len(ids) == len(ALL)
    rows, drawn, index, files = [], {}, [], {}
    for c in sorted(ALL, key=lambda c: (c.pieces[0]["from_s"], c.id)):
        length, across = SIZES.get(c.drawn) or OWN_SIZES[c.drawn.split(":")[1].removeprefix(f"{CRAFT}.")]
        rows.append({"jcat": c.jcat, "name": c.name, "launched": c.first or day_of(c.pieces[0]["from_s"]), "owner": c.owner, "state": c.state, "length_m": length, "diameter_m": across, "span_m": across})
        drawn[c.jcat] = c.drawn
        files[f"logs/{c.id}.json"] = dump(c.log())
        index.append({"construct": c.id, "path": f"{c.id}.json", "name": c.name, "gcat": c.jcat, "from_s": c.pieces[0]["from_s"], "to_s": None})
    files["logs/index.json"] = dump({"about": "One row per flight log in this folder.", "logs": index})
    launches = [[f"FAM {day_of(t)[:4]}-{i + 1:03d}", day_of(t), rocket, SITES.get(site, ""), None, None, c.name, None] for i, (t, c, rocket, site, _) in enumerate(sorted(LAUNCHES, key=lambda x: x[0]))]
    credit = "Dates as collected by the For All Mankind Wiki, https://for-all-mankind.fandom.com (facts only); where the show gives none, ours. Sizes are of our own models"
    files["catalogue.json"] = dump({"about": "Every craft, station and base in the timeline, and its launch schedule. Written by scripts/for-all-mankind/build_timeline.py.", "credit": credit, "launch_columns": ["tag", "date_utc", "vehicle", "site", "pad", "gcat_launch_code", "dest", "orbital_payload_t"], "launches": launches, "departed": rows, "landings": []})
    files["craft-designs.json"] = dump({"about": "Which model each craft is drawn as, in the parts packs this one requires.", "by_jcat": drawn})
    by_id = {c.id: c for c in ALL}
    aboard = []
    for person, a, b, craft, role, mark in LEGS:
        c = by_id[f"fam-{craft}"]
        aboard.append({"person": f"FAM-{person}", "from_s": at(a), "to_s": at(b or OPEN_END), "craft": c.name, "on": c.id, "role": role, "src": SRC[mark], "mark": mark, **({} if b else {"why": "still there when the story stops"})})
    aboard.sort(key=lambda x: (x["from_s"], x["person"]))
    files["crews.json"] = dump({"about": "The show's own characters and where they were, by the day. Real people the show also uses are left out. Days are the show's where the mark says authored, and otherwise ours, laid between the days it gives.", "credit": credit, "listed_from_km": 80, "edge_of_space_km": 100,
                                "people": [{"id": f"FAM-{k}", "name": n, "being": "human", "citizen": s} for k, (n, s) in PEOPLE.items()], "aboard": aboard})
    calendar = json.loads((ROOT / "store-packs/sol-today/pack.json").read_text(encoding="utf-8"))["provides"]["other"]["calendar"]
    pack = {
        "format": "sse.pack/2", "id": "fan.for-all-mankind", "version": VERSION, "kind": ["universe"],
        "requires": [{"id": r, "range": "^0.1.3" if r == "sse.spaceflight-parts" else "^0.1"} for r in ("sse.base-sol", "sse.spaceflight-parts", "sse.starship-parts", CRAFT)], "suggests": [{"id": "sse.space-centres", "range": "^0.1"}], "kernel_range": "^0.1", "licence": "CC-BY-4.0",
        "provides": {"other": {
            "about": {"label": "For All Mankind", "title": "For All Mankind", "fictional": True,
                      "text": "An unofficial fan pack: the space race that never stopped, on the real Solar System. Set the clock anywhere from 1969 to 2012 and find the ships, stations and bases of the show where they were on that day, as they stood on that day. "
                              "It flies the real rockets of the Spaceflight history parts pack to its own launch schedule.",
                      "note": "Written by scripts/for-all-mankind/build_timeline.py. A time marked authored is the show's; estimated is ours."},
            "introduction": {
                "what": f"Four decades of the show's space race on this campaign's Solar System: {len(launches)} launches, {len(ALL) - sum(c.id.startswith('fam-rocket-') or '-drives-' in c.id for c in ALL)} ships, stations and bases, what the bases drive, and who was aboard.",
                "how": ["Roll call says who was in space on any day, and aboard what. Press a craft to go to it.",
                        "Postcards has its Journeys: press Sojourner lands on Mars, or any other, to ride that flight along its route.",
                        "Set the clock: Jamestown lands on 12 October 1973, Happy Valley starts on 18 February 1995, and both grow as the years pass.",
                        "Three days before a launch, its rocket is on the pad at Kennedy or Baikonur, or afloat in the South Pacific.",
                        "Every step in a flight log says whether its day is the show's or ours. The show often gives only a month or a year.",
                        "It has its own history, so use a campaign of its own: with History of spaceflight loaded too, you would see both."],
                "opens": {"screen": "rollcall"}},
            "notice": {"text": NOTICE},
            "credits": ["For All Mankind (Apple TV+, Sony Pictures Television; Ronald D. Moore, Matt Wolpert and Ben Nedivi): the names, the people and the story's dates.", credit,
                        "Rockets and real craft: the Spaceflight history parts pack, from GCAT, Jonathan C. McDowell, https://planet4589.org/space/gcat/ , CC BY 4.0."],
            "dates": {"count_from": "present", "about": "Every date in this pack is whole seconds from J2000.0 (2000 January 1, 12:00), negative before it; the universe's present is J2000.0."},
            "postcard_sets": [json.loads((OUT / "postcards.json").read_text(encoding="utf-8"))],
            "crews": "crews.json", "calendar": calendar,
            "files": {"catalogue": "catalogue.json", "logs": "logs/", "crews": "crews.json", "craft_designs": "craft-designs.json"},
        }},
    }
    files["pack.json"] = dump(pack)
    return files


NOTICE = ("Unofficial and free, made by a fan for other fans. Not affiliated with, or endorsed by, Apple, Sony Pictures Television or anyone else who owns For All Mankind. The names belong to their owners. "
          "No pictures, text, logos or designs from the show are used.")


def main():
    files = build()
    held = {p.relative_to(OUT).as_posix() for p in OUT.rglob("*.json")} - {"postcards.json"} if OUT.exists() else set()
    if "--check" in sys.argv:
        if held != set(files) or any((OUT / f).read_text(encoding="utf-8") != t for f, t in files.items()):
            raise SystemExit("stale: run python3 -I scripts/for-all-mankind/build_timeline.py")
        return
    for f in held - set(files):
        (OUT / f).unlink()
    for f, t in files.items():
        (OUT / f).parent.mkdir(parents=True, exist_ok=True)
        (OUT / f).write_text(t, encoding="utf-8")


if __name__ == "__main__":
    main()
