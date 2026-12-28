#!/usr/bin/env python3
"""The Starship to Mars timeline pack (`store-packs/starship-to-mars/`): SpaceX's published plan for Mars as dated flight
logs, from the third Starship's real first flights in 2026 to a crew home from Mars and a colony that has begun.

Unofficial. A mark says where a time or a number comes from: `recorded` was flown, `planned` was announced by SpaceX or
NASA, and `estimated` is our own guess. Every burn is worked out here from the craft pack's own weights and exhaust
speeds, every crossing is a coasting course NAV solves, and crates/sse-kernel/src/starship_to_mars_tests.rs flies the
landings and holds these numbers to what the app itself says.

Cargo, propellant and turn-rounds are ordinary `stop` events (sse-nav `Stop`), so any later sum over journeys can read
them: tonnes moved, kilograms of propellant taken on and from whom, and how long it took.

Usage: python3 -I scripts/starship-to-mars/build_timeline.py [--check]
"""
import json
import math
import sys
from datetime import datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
OUT = ROOT / "store-packs" / "starship-to-mars"
CRAFT = "fan.starship-to-mars-craft"
VERSION = "0.1.0"
FLOWN, SAID, OURS = "recorded", "planned", "estimated"
SRC = {FLOWN: "launch-log", SAID: "spacex-plan", OURS: "estimate"}

SUN = "u:sol/sys:sun"
EARTH, MARS = f"{SUN}/body:earth", f"{SUN}/body:mars"
RADIUS_KM = {EARTH: 6378.137, MARS: 3396.2}
MU = {EARTH: 398600.4418, MARS: 42828.37}
DAY, HOUR, MINUTE = 86400, 3600, 60
G0 = 9.80665e-3

# --- what the ships are, from the craft pack ------------------------------------------------------------------------

# The published ship with legs (5.6 t of them), and the Mars-only ship with the same legs.
SHIP_DRY, MARS_DRY, TANKFUL, CARGO, CREW_CARGO = 125.6, 112.0, 1600.0, 100.0, 60.0
SEA_N, SEA_S, VAC_N, VAC_S = 250e3 * 9.80665 * 350 / 327, 350.0, 2.5e6, 380.0
SHIP_S = (3 * SEA_N + 3 * VAC_N) / (3 * SEA_N / SEA_S + 3 * VAC_N / VAC_S)
# The fourth Starship, announced: its load, tankful and push are SpaceX's, its weight with legs is ours (build_craft.py).
V4_DRY, V4_TANKFUL, V4_CARGO, V4_BOOSTER = 153.9, 2300.0, 200.0, 4050.0
V4_SEA_N, V4_VAC_N = 10000 / 33 * 9806.65 * 350 / 327, (2700 - 3 * 10000 / 33) / 6 * 9806.65
V4_S = (3 * V4_SEA_N + 6 * V4_VAC_N) / (3 * V4_SEA_N / SEA_S + 6 * V4_VAC_N / VAC_S)
# What a landing on Mars takes, tonnes, as the app flies it (the test holds these), and what is kept over for course
# fixes and a poor day.
LAND = {"ship": 55.0, "crew": 38.0, "mars-ship": 50.0, "v4": 94.0}
FIX_KM_S, SPARE = 0.05, 1.10
# Off Mars and straight on for Earth, and what the ship keeps for the trip and its landing on Earth.
HOME_KM_S, HOME_KEEP, HOME_CARGO = 6.1, 25.0, 20.0
TANKER_LOAD, V4_TANKER_LOAD = 100.0, 200.0
# What boils away in a depot wrapped in insulation, the share of what it holds in a day. NASA and ULA give under 0.1% for
# a simple oxygen depot in orbit and under 0.05% for a better one (Honour and others, NTRS 20110013691); ours is the first.
BOIL = 0.001
# How many days before it leaves a ship is filled: the usual, and the first of three at one depot.
WAIT = (3, 10)

METHANE, WATER = 0.217, 0.488  # of a tonne of propellant: its methane, and the ice melted to make it

# --- places ---------------------------------------------------------------------------------------------------------

OLP2, OLP1 = (25.9971, -97.1581), (25.9961, -97.1544)  # as the space centres pack has them
LC39A, SLC37A, SLC37B = (28.6084, -80.6012), (28.5342, -80.5670), (28.5314, -80.5650)
LOUISIANA = [(round(29.6467 + 0.012 * (i // 2 - 2.5), 4), round(-92.4531 + 0.006 * (i % 2 - 0.5), 4)) for i in range(12)]
INDIAN = (-22.0, 98.0)
PADS_2028 = [("starbase-1", "Starbase, Texas, pad 1", OLP1), ("starbase-2", "Starbase, Texas, pad 2", OLP2), ("lc-39a", "Kennedy Space Center, pad 39A", LC39A),
             ("slc-37a", "Cape Canaveral, pad 37A", SLC37A), ("slc-37b", "Cape Canaveral, pad 37B", SLC37B)]
PADS_2031 = [(f"louisiana-{i + 1}", f"Starbase Louisiana, pad {i + 1}", p) for i, p in enumerate(LOUISIANA)]
SITES = {p: n for _, n, p in PADS_2028 + PADS_2031}
BASE = (39.20, -162.50)


def field(n):
    """Landing places in rows 700 m apart, the nearest a kilometre from the base, so that engines do not stone it."""
    return round(BASE[0] + 0.018 + 0.012 * (n // 7), 4), round(BASE[1] - 0.048 + 0.016 * (n % 7), 4)


# --- time and sums --------------------------------------------------------------------------------------------------

def at(when):
    """Whole seconds from J2000.0 (1 January 2000, 12:00); a day alone is its noon."""
    if isinstance(when, (int, float)):
        return round(when)
    form = "%Y-%m-%d %H:%M:%S" if when.count(":") == 2 else "%Y-%m-%d %H:%M" if " " in when else "%Y-%m-%d"
    t = datetime.strptime(when, form) + (timedelta(0) if " " in when else timedelta(hours=12))
    return round((t - datetime(2000, 1, 1, 12)).total_seconds())


def day_of(s):
    t = datetime(2000, 1, 1, 12) + timedelta(seconds=s)
    return f"{t.year} {t:%b} {t.day:2d}"


def burned(after_t, dv_km_s, isp_s):
    """Propellant for a push, from the weight left after it."""
    return after_t * (math.exp(dv_km_s / (isp_s * G0)) - 1)


def built(kind):
    """A ship's weight with nothing aboard, its cargo out, and how fast its exhaust goes with every engine lit, seconds."""
    return {"ship": (SHIP_DRY, CARGO, SHIP_S), "crew": (SHIP_DRY, CREW_CARGO, SHIP_S), "mars-ship": (MARS_DRY, CARGO, VAC_S), "v4": (V4_DRY, V4_CARGO, V4_S)}[kind]


def outbound(kind, tmi_km_s):
    """What a ship needs in orbit before it leaves for Mars, and where it goes: (to take on, away, course, landing)."""
    dry, load, isp = built(kind)
    land = LAND[kind] * SPARE
    fix = burned(dry + load + land, FIX_KM_S, isp)
    away = burned(dry + load + land + fix, tmi_km_s, isp)
    return tuple(round(x, 1) for x in (away + fix + land, away, fix, LAND[kind]))


def home(kind):
    """What a ship must be filled with on Mars to come straight home."""
    dry, _, isp = built(kind)
    keep = HOME_KEEP
    return round(burned(dry + HOME_CARGO + keep, HOME_KM_S, isp) + keep, 1)


def bare_loss():
    """What a depot of plain steel would boil away in a day, tonnes: the heat its skin takes in with nothing round it.

    Steel as it comes takes in 0.35 of sunlight and 0.19 of warmth (Abdullahi and others 2026). The wall is as cold as
    what is behind it, so it gives next to nothing back, and all the heat goes into boiling."""
    sun, takes, warm, latent = 1361.0, 0.35, 0.19, (3.6 * 213e3 + 511e3) / 4.6  # W/m2; shares; J/kg, oxygen and methane as mixed
    wall = 2 * math.pi * 4.5 * 31 + 2 * math.pi * 4.5**2  # m2 round 1,600 t of propellant in a hull 9 m wide
    seen = 0.35  # how much of the sky the Earth fills from 300 km, over the whole hull
    direct = takes * sun * wall / 4 * 0.6  # in sunlight for three fifths of each time round
    bounced, glow = takes * 0.3 * sun * seen * wall * 0.5, warm * 240.0 * seen * wall
    return (direct + bounced + glow) * DAY / latent / 1000


def orbit(body, low_km, i=0.0, node=0.0, m0=0.0):
    return {"around": body, "a_m": round((RADIUS_KM[body] + low_km) * 1000, 1), "e": 0.0005, "i_deg": i, "node_deg": node, "peri_deg": 0.0, "m0_deg": m0}


ALL, LAUNCHES = [], []
# Each step's plan as figures the app can work out again (`fleet_plan`), written from the same numbers the logs are.
PLANS = {}
# The step of the plan being written: every launch and stop made while it is set belongs to it (`journey_id` on a stop).
STEP = {"now": None}


def launched(t, vehicle, site, craft, purpose, mark):
    """One row of the launch schedule, with what the flight was for, its step of the plan and the craft it sent up."""
    LAUNCHES.append((t, vehicle, site, craft, purpose, STEP["now"], mark))


class Craft:
    """One craft's flight log. Each step begins at a time and lasts until the next one."""

    def __init__(self, cid, name, drawn, about, first=None):
        self.id, self.name, self.drawn, self.about, self.first = f"stm-{cid}", name, drawn, about, first
        self.pieces, self.events = [], []
        ALL.append(self)

    def step(self, when, state, mark=OURS, why=None):
        t = at(when)
        if self.pieces:
            assert t > self.pieces[-1]["from_s"], (self.id, day_of(t), state)
            self.pieces[-1]["to_s"] = t
        self.pieces.append({"from_s": t, "state": state, "mark": mark, "src": SRC[mark], "writer": "pack", **({"why": why} if why else {})})
        return self

    def event(self, when, kind, mark=OURS, why=None, **k):
        self.events.append({"at_s": at(when), "kind": kind, "mark": mark, "src": SRC[mark], "writer": "pack", **k, **({"why": why} if why else {})})
        return self

    def on(self, when, body, spot, mark=OURS, why=None):
        return self.step(when, {"kind": "landed", "body": body, "lat_deg": spot[0], "lon_deg": spot[1]}, mark, why)

    def land(self, when, body, spot, mark=OURS, why=None, entry_s=None):
        if entry_s:
            self.event(at(when) - entry_s, "entry", mark)
        return self.on(when, body, spot, mark, why).event(when, "landing", mark)

    def climb(self, when, mark=OURS, why=None):
        self.event(when, "launch", mark, why)
        return self.step(when, {"kind": "course", "course": {"kind": "planned", "course": "ascent"}}, mark)

    def fly(self, when, into, mark=OURS, why=None):
        o = {k: v for k, v in into.items() if k != "around"}
        return self.step(when, {"kind": "orbit", "around": into["around"], "elements": {**o, "epoch_s": at(when)}}, mark, why)

    def go(self, when, to, arrive, mark=OURS, why=None):
        """A coasting course that leaves now and gets there then; NAV works it out."""
        return self.step(when, {"kind": "course", "course": {"kind": "lambert", "to": to, "arrive_s": at(arrive)}}, mark, why)

    def burn(self, when, dv_km_s, tonnes, engine, why, mark=OURS):
        return self.event(when, "burn", mark, why, dv_m_s=round(dv_km_s * 1000), propellant_t=round(tonnes, 1), engine=engine)

    def dock(self, when, to, mark=OURS, why=None):
        return self.event(when, "join", mark, **{"with": to.id}).step(when, {"kind": "docked", "to": to.id}, mark, why)

    def gone(self, when, how, mark=OURS, why=None):
        return self.step(when, {"kind": "gone", "how": how}, mark, why)

    def stop(self, when, kind, text=None, mark=OURS, **k):
        step = {"journey_id": STEP["now"]} if STEP["now"] else {}
        return self.event(when, "stop", mark, type=kind, **step, **({"text": text} if text else {}), **k)

    def log(self):
        self.events.sort(key=lambda e: e["at_s"])
        return {"construct": self.id, "name": self.name, "about": self.about, "gcat": self.jcat, "pieces": self.pieces, "events": self.events}

    @property
    def jcat(self):
        return "STM-" + self.id[4:]


# --- a pad, its booster and the rocket that stands on it --------------------------------------------------------------

class Pad:
    """One launch pad, the booster that flies from it again and again, and the whole rocket as it stands before a launch.
    The booster and the ship are that rocket's own while it stands, so only one of them is ever drawn."""

    def __init__(self, cid, name, spot, since, v=3):
        self.name, self.spot, self.v = name, spot, v
        end, tall, full = ("-v4", 142, 6350) if v == 4 else ("", 124, 5250)
        self.free = at(since)
        self.booster = Craft(f"booster-{cid}", f"Super Heavy at {name}", f"booster{end}", f"The booster that flies from {name}. It throws a ship toward orbit and is back in its tower's arms seven minutes later. That one booster keeps to one pad is our guess.", day_of(self.free))
        self.booster.on(since, EARTH, spot, OURS, "on its pad")
        self.rocket = Craft(f"rocket-{cid}", f"Starship on {name}", f"stack{end}", f"The whole rocket, as it stands on {name} before each launch: {tall} m tall, {full:,} t of propellant.", day_of(self.free))
        self.rocket.dock(at(since) + 1, self.booster, OURS, "not stacked yet")
        self.flights = 0

    def launch(self, t, ship, spot_free_s=2 * DAY):
        """Stack it, fly it, bring the booster back. The ship's own log is on from the moment it leaves."""
        up = max(self.free + HOUR, t - spot_free_s)
        assert up < t - HOUR, (self.name, day_of(t))
        self.rocket.on(up, EARTH, self.spot, OURS, "stacked and waiting")
        self.booster.dock(up, self.rocket)
        if ship.pieces:
            ship.dock(up, self.rocket)
        self.rocket.dock(t, self.booster, OURS, "flown: its ship and booster have their own logs")
        self.booster.climb(t).land(t + 7 * MINUTE, EARTH, self.spot, OURS)
        self.booster.stop(t + 7 * MINUTE, "refuel", fuel_kg=(V4_BOOSTER if self.v == 4 else 3650.0) * 1000)
        self.free = t + 7 * MINUTE
        self.flights += 1
        purpose = next(p for k, p in (("tanker", "tanker"), ("depot", "store"), ("mars-crew", "crew"), ("mars-", "cargo")) if ship.drawn.startswith(k))
        launched(t, f"Starship V{self.v}", self.name, ship, purpose, OURS)


# --- filling the depots ----------------------------------------------------------------------------------------------

class Campaign:
    """Tankers looping up to the depots and home, and the ships that drain them, for one window."""

    def __init__(self, pads, tankers, depots, start, end, into, tag, load=TANKER_LOAD, tank=TANKFUL):
        self.load, self.tank = load, tank
        self.pads, self.tankers, self.depots = pads, tankers, depots
        self.start, self.end, self.into, self.tag = at(start), at(end), into, tag
        self.yard = {k.id: (k.pieces[0]["state"]["lat_deg"], k.pieces[0]["state"]["lon_deg"]) for k in tankers}
        self.ships = []  # (leaves, flies it from a pad and a depot, tonnes)

    def run(self):
        """How many tanker flights each depot needs, spread evenly over the days; each depot's own book is checked never
        to run dry or over."""
        k = len(self.depots)
        # A depot that must fill three ships fills its first early, or it would run over before the last tankers come.
        wait = [WAIT[len(self.ships[i % k :: k]) > 2 and i < k] for i in range(len(self.ships))]
        drains = [[(self.ships[j][0] - wait[j] * DAY, self.ships[j][2]) for j in range(i, len(self.ships), k)] for i in range(k)]
        loads = [math.ceil(sum(x for _, x in d) / self.load) for d in drains]
        while True:
            turns = sorted((j / n, i) for i, n in enumerate(loads) for j in range(n))
            every = (self.end - self.start) / len(turns)
            times = [(self.start + round(j * every), i) for j, (_, i) in enumerate(turns)]
            books = [self.book(i, [t + 7 * HOUR for t, d in times if d == i], drains[i]) for i in range(k)]
            if all(low >= 0 for low, _, _ in books):
                break
            loads = [n + (low < 0) for n, (low, _, _) in zip(loads, books)]
        self.lost = sum(lost for _, lost, _ in books)
        for i, (_, _, vents) in enumerate(books):
            for t, tonnes in vents:
                self.depots[i].stop(t - MINUTE, "vent", "boiled away since the tank was last drawn on", tonnes=round(tonnes, 1), resource_key="methane-oxygen")
        ups = [(t, lambda pad, t=t, j=j, i=i: self.loop(t, self.tankers[j % len(self.tankers)], pad, self.depots[i])) for j, (t, i) in enumerate(times)]
        ups += [(leave - (wait[i] + 1) * DAY, lambda pad, i=i, fly=fly: fly(pad, self.depots[i % k], wait[i])) for i, (leave, fly, _) in enumerate(self.ships)]
        for j, (_, up) in enumerate(sorted(ups, key=lambda x: x[0])):
            up(self.pads[j % len(self.pads)])
        return len(times)

    def book(self, i, fills, drains):
        """The least a depot ever holds, what boils away, and that loss as it stands each time the tank is drawn on."""
        held = low = lost = told = 0.0
        vents = []
        last = self.start
        for t, tonnes in sorted([(t, self.load) for t in fills] + [(t, -x) for t, x in drains]):
            gone = max(held, 0) * (1 - (1 - BOIL) ** ((t - last) / DAY))
            held, lost, last = held - gone + tonnes, lost + gone, t
            if tonnes < 0:
                vents.append((t, lost - told))
                told = lost
            low = min(low, held)
            assert held <= self.tank, (self.depots[i].name, held)
        return low, lost, vents

    def loop(self, t, tanker, pad, depot):
        """Up, across to the depot, home belly first, caught by its tower and stood in the yard."""
        pad.launch(t, tanker)
        tanker.climb(t).fly(t + 9 * MINUTE, self.into)
        tanker.dock(t + 6 * HOUR, depot).stop(t + 7 * HOUR, "unload", tonnes=self.load, resource_key="methane-oxygen", place_id=depot.id, duration_s=6 * HOUR)
        depot.stop(t + 7 * HOUR, "load", tonnes=self.load, resource_key="methane-oxygen", from_construct_id=tanker.id)
        tanker.fly(t + 14 * HOUR, self.into)
        tanker.burn(t + 23 * HOUR, 0.1, 5.0, "raptor-3-sea", "out of orbit")
        tanker.land(t + 24 * HOUR, EARTH, self.yard[tanker.id], OURS, None, 25 * MINUTE)


def leave_orbit(ship, pad, depot, wait, into, leave, arrive, spot, kind, tmi, entry_km_s, people=0):
    """One ship: up with its load, filled at the depot `wait` days before it goes, away to Mars and down on its engines."""
    need, away, fix, land = outbound(kind, tmi)
    engine = "raptor-3-vacuum" if kind == "mars-ship" else "raptor-sea-v4 and raptor-vacuum-v4" if kind == "v4" else "raptor-3-sea and raptor-3-vacuum"
    up = leave - (wait + 1) * DAY
    load = built(kind)[1]
    pad.launch(up, ship, DAY)
    ship.first = day_of(up)
    ship.stop(up - HOUR, "load", "aboard on the pad", tonnes=load, resource_key="cargo")
    ship.climb(up).fly(up + 9 * MINUTE, into)
    ship.dock(up + 20 * HOUR, depot)
    ship.stop(leave - wait * DAY, "refuel", f"{need:.0f} t from the depot: what this trip needs, not a whole tankful", fuel_kg=round(need * 1000), from_construct_id=depot.id, duration_s=18 * HOUR)
    depot.stop(leave - wait * DAY, "unload", tonnes=need, resource_key="methane-oxygen", place_id=ship.id)
    ship.fly(leave - (wait - 1) * DAY, into)
    ship.stop(leave, "depart", f"for Mars, {round((at(arrive) - leave) / DAY)} days away")
    ship.burn(leave, tmi, away, engine, "out of Earth orbit and on to Mars")
    ship.go(leave, MARS, at(arrive) - 40 * MINUTE)
    ship.burn(leave + 10 * DAY, FIX_KM_S, fix, "raptor-vacuum-v4" if kind == "v4" else "raptor-3-vacuum", "course fixes on the way, as one push")
    ship.land(arrive, MARS, spot, OURS, None, 10 * MINUTE)
    ship.events[-1]["why"] = f"meets the air at about {entry_km_s:.1f} km/s and loses nearly all of it there; the engines do the rest"
    dry = built(kind)[0]
    isp, bells = (VAC_S, "raptor-3-vacuum") if kind == "mars-ship" else ((V4_SEA_N + V4_VAC_N) / (V4_SEA_N / SEA_S + V4_VAC_N / VAC_S), "three raptor-sea-v4 and three raptor-vacuum-v4") if kind == "v4" else (SEA_S, "raptor-3-sea")
    ship.burn(at(arrive) - 40, isp * G0 * math.log((dry + load + land * SPARE) / (dry + load + land * SPARE - land)), land, bells, "upright, and down the last kilometres on the engines")
    ship.stop(at(arrive), "arrive", f"{people} people and {load:.0f} t" if people else f"{load:.0f} t", duration_s=at(arrive) - leave)
    ship.stop(at(arrive) + 3 * DAY, "unload", tonnes=load, resource_key="cargo", place_id="stm-arcadia-base")


# --- the schedule ----------------------------------------------------------------------------------------------------

LOW = orbit(EARTH, 300, 28.6)
WIDE = orbit(EARTH, 300, 37.0)
LOW_2033 = orbit(EARTH, 300, 29.7)
STEEP = orbit(EARTH, 300, 55.0)
FACTS = {}


def flown():
    """The third Starship's real flights so far."""
    for n, when, what in ((12, "2026-05-22 22:30", "The first flight of the third Starship, and the first from Starbase's second pad."), (13, "2026-07-24 22:51", "The second flight of the third Starship.")):
        s = Craft(f"flight-{n}", f"Starship flight {n}", "ship", f"{what} It was sent just short of an orbit, to come down in the Indian Ocean. The launch is as flown; the place it came down is roughly where the plan said.")
        s.first = day_of(at(when))
        s.climb(when, FLOWN).fly(at(when) + 9 * MINUTE, orbit(EARTH, 150, 26.5), OURS, "just short of an orbit; drawn as one")
        s.gone(at(when) + 66 * MINUTE, "reentered", OURS, "down in the Indian Ocean")
        launched(at(when), "Starship V3", SITES[OLP2], s, "test", FLOWN)
    s = Craft("flight-14", "Starship flight 14", "ship", "The first Starship to reach orbit with a working load: 26 Starlink satellites. How and when it came down is ours.", day_of(at("2026-09-28 12:48")))
    s.climb("2026-09-28 12:48", FLOWN).fly("2026-09-28 12:57", orbit(EARTH, 200, 26.5), OURS, "the height is ours").gone("2026-09-29 12:48", "reentered", OURS)
    s = Craft("flight-15", "Starship flight 15", "ship", "26 Starlink satellites to orbit, and the first ship caught by its tower; its booster was lost. The hour it came home is ours.", day_of(at("2026-11-13 22:47")))
    s.climb("2026-11-13 22:47", FLOWN).fly("2026-11-13 22:56", orbit(EARTH, 200, 26.5), OURS, "the height is ours").land("2026-11-14 22:40", EARTH, OLP2, FLOWN, "caught; the hour is ours", 25 * MINUTE).gone("2026-12-10", "landed_lost", OURS, "taken indoors")
    s = Craft("flight-16", "Starship flight 16", "ship", "24 Starlink satellites, and the first flight with both the booster and the ship caught. The hour the ship came home is ours.", day_of(at("2026-12-21 21:13")))
    s.climb("2026-12-21 21:13", FLOWN).fly("2026-12-21 21:22", orbit(EARTH, 200, 26.5), OURS, "the height is ours").land("2026-12-22 21:10", EARTH, OLP2, FLOWN, "caught; the hour is ours", 25 * MINUTE).gone("2027-01-12", "landed_lost", OURS, "taken indoors")
    for n, when in ((14, "2026-09-28 12:48"), (15, "2026-11-13 22:47"), (16, "2026-12-21 21:13")):
        launched(at(when), "Starship V3", SITES[OLP2], next(c for c in ALL if c.id == f"stm-flight-{n}"), "test", FLOWN)

    # Announced for early 2027: one ship fills another in orbit.
    into = orbit(EARTH, 300, 28.6)
    t = at("2027-03-20 15:00")
    a = Craft("transfer-target", "Propellant transfer demo: the ship that is filled", "ship", "The first try at pouring propellant from one Starship to another in orbit, announced for early 2027. The day and the amount are ours.", day_of(t))
    a.climb(t, SAID).fly(t + 9 * MINUTE, into)
    b = Craft("transfer-tanker", "Propellant transfer demo: the ship that fills it", "tanker", "The other half of the first propellant transfer. The day and the amount are ours.", day_of(t + 2 * DAY))
    b.climb(t + 2 * DAY, SAID).fly(t + 2 * DAY + 9 * MINUTE, into).dock(t + 3 * DAY, a, SAID)
    b.stop(t + 3 * DAY + HOUR, "unload", tonnes=50.0, resource_key="methane-oxygen", place_id=a.id)
    a.stop(t + 3 * DAY + HOUR, "refuel", "the first ship filled in orbit", fuel_kg=50000, from_construct_id=b.id)
    b.fly(t + 4 * DAY, into).land(t + 5 * DAY, EARTH, OLP2, OURS, None, 25 * MINUTE).gone(t + 20 * DAY, "landed_lost", OURS, "taken indoors")
    a.land(t + 6 * DAY, EARTH, OLP1, OURS, None, 25 * MINUTE).gone(t + 20 * DAY, "landed_lost", OURS, "taken indoors")
    launched(t, "Starship V3", SITES[OLP1], a, "test", SAID)
    launched(t + 2 * DAY, "Starship V3", SITES[OLP2], b, "test", SAID)


def depots(names, pads, when, into, about, drawn="depot"):
    out = []
    for i, name in enumerate(names):
        t = at(when) + i * 2 * DAY
        d = Craft(name.lower().replace(" ", "-"), name, drawn, about, day_of(t))
        pads[i % len(pads)].launch(t, d)
        d.climb(t).fly(t + 9 * MINUTE, into)
        out.append(d)
    return out


def tankers(first, n, pads, since, drawn="tanker"):
    out = []
    for i in range(first, first + n):
        k = Craft(f"tanker-{i}", f"Tanker {i}", drawn, "A ship that carries nothing but propellant. Up, across to a depot, and home belly first to be stood on a booster again.", day_of(at(since)))
        spot = pads[(i - first) % len(pads)].spot
        k.on(since, EARTH, (round(spot[0] + 0.004, 4), round(spot[1] - 0.004 - 0.001 * ((i - first) // len(pads)), 4)), OURS, "in the yard by its pad")
        out.append(k)
    return out


def window(tag, camp, fleet, names):
    """A window's ships, then the tanker flights they need. `fleet`: (kind, leaves, arrives, push, meets the air at, people)."""
    needs = [outbound(k, dv)[0] for k, _, _, dv, _, _ in fleet]
    made = []
    for (kind, lv, arr, dv, ent, people), (name, about, spot), need in zip(fleet, names, needs):
        s = Craft(f"{tag}-ship-{len(made) + 1}", name, DRAWN[kind], about)
        fly = lambda pad, depot, wait, s=s, lv=at(lv), arr=at(arr), spot=field(spot), a=(kind, dv, ent, people): leave_orbit(s, pad, depot, wait, camp.into, lv, arr, spot, *a)  # noqa: E731
        camp.ships.append((at(lv), fly, need))
        made.append(s)
    n = camp.run()
    PLANS[STEP["now"]] = step_plan(camp, fleet, names[0][2])
    FACTS[tag] = {"ships": len(fleet), "tanker_flights": n, "boiled_t": round(camp.lost), "propellant_t": round(sum(needs)), "days": round((camp.end - camp.start) / DAY), "tanker_load_t": camp.load, "depots": len(camp.depots), "tankers": len(camp.tankers), "pads": len(camp.pads)}
    return made


KINDS = {"ship": "Cargo ships", "crew": "Crew ships", "mars-ship": "Mars-only ships (our design)", "v4": "Bigger cargo ships (fourth Starship)"}


DRAWN = {"ship": "mars-cargo", "crew": "mars-crew", "mars-ship": "mars-ship", "v4": "mars-cargo-v4"}


def design(slug):
    return f"design:{CRAFT}.{slug}"


def pad_rows(pads):
    return [{"name": name, "lat_deg": lat, "lon_deg": lon} for name, (lat, lon) in pads]


def low_orbit(o):
    """An orbit's shape and tilt, for the app to put a planned ship on."""
    return {k: v for k, v in o.items() if k != "around"}


def flying(orbit_, pads, lands, first, tanker="tanker", store="depot", vehicle="Starship V3", **more):
    """Where a step's ships go, so that a changed plan can be flown on the map: the pads, the orbit they are filled in, and
    where they land, in rows of seven from the `first` place."""
    return {"vehicle": vehicle, "orbit": low_orbit(orbit_), "pads": pad_rows(pads), "tanker": design(tanker), "store": design(store), "lands": {"lat_deg": lands[0], "lon_deg": lands[1], "row_deg": 0.012, "along_deg": 0.016, "first": first}, **more}


def step_plan(camp, fleet, first):
    """A window as figures: its ships by kind, its depots and its tankers, in days from its first depot's launch."""
    starts = min(d.pieces[0]["from_s"] for d in camp.depots)
    day = lambda t: round((at(t) - starts) / DAY, 4)  # noqa: E731
    fleets = []
    for kind in dict.fromkeys(f[0] for f in fleet):
        mine = [f for f in fleet if f[0] == kind]
        dry, load, isp = built(kind)
        gap = lambda k: round((at(mine[1][k]) - at(mine[0][k])) / DAY, 4) if len(mine) > 1 else 1  # noqa: E731
        fleets.append({"name": KINDS[kind], "craft": design(DRAWN[kind]), "people": mine[0][5], "lands_day": day(mine[0][2]), "lands_every_days": gap(2),
                       "ship": {"count": len(mine), "dry_t": dry, "load_t": load, "exhaust_km_s": round(isp * G0, 6), "push_km_s": mine[0][3], "fix_km_s": FIX_KM_S, "tank_t": V4_TANKFUL if kind == "v4" else TANKFUL,
                                "landing": {"fuel_t": LAND[kind], "load_t": load, "spare": round(SPARE - 1, 6)}, "leaves_day": day(mine[0][1]), "every_days": gap(1)}})
    v4 = camp.pads[0].v == 4
    goes = flying(camp.into, [(p.name, p.spot) for p in camp.pads], field(0), first, *(("tanker-v4", "depot-v4", "Starship V4") if v4 else ()))
    return {"starts_s": starts, "up_days_before": WAIT[0] + 1, "fleets": fleets, "flying": goes,
            "stores": {"count": len(camp.depots), "holds_t": camp.tank, "tanker_load_t": camp.load, "boils_pct_day": BOIL * 100, "from_day": day(camp.start), "to_day": day(camp.end),
                       "after_launch_days": round(7 * HOUR / DAY, 6), "fill_days_before": WAIT[0], "first_fill_days_before": WAIT[1]}}


def home_plan(kind, name, people, go, back, came):
    """A trip home as figures: one ship filled at the base, with nothing in orbit to fill it. `came`: the step and the
    fleet it went out with."""
    dry, _, isp = built(kind)
    stops = {"ends_up": True, "circles": low_orbit(orbit(EARTH, 300, 28.6))} if kind == "mars-ship" else {}
    return {"starts_s": at(go), "up_days_before": 0, "flying": {"came": came, "orbit": low_orbit(orbit(MARS, 200, 40.0)), "pads": pad_rows([("Arcadia base", BASE)]), "lands": {"lat_deg": LOUISIANA[0][0], "lon_deg": LOUISIANA[0][1], "row_deg": 0.012, "along_deg": 0.016, "first": 0}, **stops}, "fleets": [{"name": name, "craft": design(DRAWN[kind]), "people": people, "lands_day": round((at(back) - at(go)) / DAY, 4), "lands_every_days": 1,
            "ship": {"count": 1, "dry_t": dry, "load_t": HOME_CARGO, "exhaust_km_s": round(isp * G0, 6), "push_km_s": HOME_KM_S, "kept_t": HOME_KEEP, "tank_t": TANKFUL}}]}


def schedule():
    flown()
    base = Craft("arcadia-base", "Arcadia base", "assembly:arcadia-base", "Our own guess at the first base: a fuel works on buried ice, with nobody there at first, then rooms for the people who come. Drawn as it stood on the day you look.", day_of(at("2029-08-15")))
    base.on("2029-08-15", MARS, BASE, OURS, "set up from the first five ships' loads; the place is ours, in the region SpaceX has looked at most")

    # The window of December 2028: five ships with nobody aboard.
    STEP["now"] = "machines-2028"
    pads = [Pad(c, n, p, "2028-07-01") for c, n, p in PADS_2028]
    deps = depots(["Depot 1", "Depot 2", "Depot 3"], pads, "2028-08-10 15:00", LOW, "A tank in orbit, filled by tankers and emptied by the ships of December 2028. SpaceX and NASA have said there will be one; three, and the days, are ours.")
    camp = Campaign(pads, tankers(1, 6, pads, "2028-07-01"), deps, "2028-08-20 06:00", "2028-12-04 00:00", LOW, "2028")
    about = "One of the first five ships to Mars: 100 t of machines and nobody aboard. SpaceX has spoken of five in the first window; the days are ours, from the course."
    window("2028", camp, [("ship", f"2028-12-{8 + 1 * i:02d} 18:00", f"2029-07-{16 + 1 * i:02d} 14:00", 3.61, 7.0, 0) for i in range(5)], [(f"Mars ship {i + 1}", about, i) for i in range(5)])

    # January 2031: twenty ships from Louisiana, one with people.
    STEP["now"] = "people-2031"
    pads = [Pad(c, n, p, "2030-09-01") for c, n, p in PADS_2031]
    deps = depots([f"Depot {i}" for i in range(4, 11)], pads, "2030-10-01 15:00", WIDE, "One of the seven tanks in orbit that fill the fleet of early 2031. The number and the days are ours.")
    fleet = [("crew" if i == 19 else "ship", at("2031-01-22 06:00") + i * 15 * HOUR, at("2031-08-01 02:00") + i * 11 * HOUR, 3.62, 7.5, 12 if i == 19 else 0) for i in range(20)]
    camp = Campaign(pads, tankers(7, 12, pads, "2030-09-01"), deps, "2030-10-18 06:00", "2031-01-28 00:00", WIDE, "2031")
    load = "One of twenty ships in the second window: 100 t for the base. SpaceX has spoken of about twenty in its second window; the days are ours, from the course."
    second = window("2031", camp, fleet, [(f"Mars ship {i + 6}" if i < 19 else "Mars ship 25 (first crew)", load if i < 19 else "The first people to Mars: twelve of them, with 60 t. The number is our guess. It waits at the base while its fuel for home is made.", i + 5) for i in range(20)])
    crew = second[-1]

    # Home: the first crew ship, filled on Mars.
    STEP["now"] = "home-2033"
    need = home("ship")
    base.stop("2032-11-20", "mine", f"{need * WATER:.0f} t of buried ice melted, since the works opened, for one ship's fuel", tonnes=round(need * WATER, 1), resource_key="water", duration_s=at("2032-11-20") - at("2029-09-15"))
    base.stop("2032-12-01", "unload", "into the crew ship's tanks", tonnes=need, resource_key="methane-oxygen", place_id=crew.id)
    crew.stop("2032-12-01", "refuel", f"{need:.0f} t made on Mars: {need * METHANE:.0f} t of methane and the rest oxygen", fuel_kg=round(need * 1000), from_construct_id=base.id, duration_s=20 * DAY)
    go = at("2033-01-27 09:00")
    crew.stop(go - DAY, "load", "rock and ice for the laboratories", tonnes=HOME_CARGO, resource_key="cargo")
    crew.stop(go, "depart", "for Earth, 218 days away")
    crew.burn(go, HOME_KM_S, need - HOME_KEEP, "raptor-3-sea and raptor-3-vacuum", "off the ground and straight on for Earth")
    crew.climb(go, OURS, "one stage all the way: Mars pulls about a third as hard as Earth").fly(go + 9 * MINUTE, orbit(MARS, 200, 40.0), OURS, "once round Mars, to line up").go(go + 2 * HOUR, EARTH, at("2033-09-02 15:00") - 40 * MINUTE)
    crew.land("2033-09-02 15:00", EARTH, LOUISIANA[0], OURS, "meets the air at about 11.8 km/s, half as fast again as from orbit", 25 * MINUTE)
    PLANS["home-2033"] = home_plan("ship", "The first crew ship", 8, go, "2033-09-02 15:00", {"step": "people-2031", "fleet": 1})
    crew.stop("2033-09-02 15:00", "arrive", "eight people and 20 t of Mars", duration_s=at("2033-09-02 15:00") - go)

    # Spring 2033. People go the quick way, which needs a steep orbit; cargo takes the slow one from an easy orbit.
    STEP["now"] = "crew-2033"
    quick = [Pad(c, n, p, "2032-12-01") for c, n, p in [(f"{c}-b", f"{n} (2033)", p) for c, n, p in PADS_2028]]
    deps = depots(["Depot 11"], quick, "2033-01-10 15:00", STEEP, "The tank in a steep orbit that fills the two crew ships of April 2033. The number and the days are ours.")
    camp = Campaign(quick, tankers(19, 4, quick, "2032-12-01"), deps, "2033-01-20 06:00", "2033-03-28 00:00", STEEP, "2033-crew")
    people = "Twenty-four more people, on the quick road: 178 days. It leaves at 55 degrees to the equator, so its orbit must be that steep, and each launch into it lifts a little less. The number is our guess."
    window("2033-crew", camp, [("crew", f"2033-04-{4 + 2 * i:02d} 12:00", f"2033-09-{29 + i} 18:00", 3.58, 6.3, 24) for i in range(2)], [(f"Mars ship {26 + i} (crew)", people, 25 + i) for i in range(2)])

    # The cargo goes on the fourth Starship: announced with no date, so that it flies by now is our guess.
    STEP["now"] = "cargo-2033"
    slow = [Pad(f"{c}-v4", f"{n} (V4)", p, "2032-12-01", 4) for c, n, p in PADS_2031]
    for old in pads:
        old.booster.on("2032-11-30", EARTH, (round(old.spot[0] + 0.003, 4), round(old.spot[1] - 0.012, 4)), OURS, "stood down in the yard, its pad given to the bigger rocket")
    deps = depots([f"Depot {i}" for i in range(12, 22)], slow, "2033-01-05 15:00", LOW_2033, "One of the ten bigger tanks in orbit that fill the cargo ships of spring 2033: 2,300 t each. The size, the number and the days are ours.", "depot-v4")
    fleet = [("mars-ship" if i == 19 else "v4", at("2033-04-22 06:00") + i * 15 * HOUR, at("2034-01-21 02:00") + i * 11 * HOUR, 3.56, 6.6, 0) for i in range(20)]
    camp = Campaign(slow, tankers(23, 12, slow, "2032-12-01", "tanker-v4"), deps, "2033-01-30 06:00", "2033-04-28 00:00", LOW_2033, "2033", V4_TANKER_LOAD, V4_TANKFUL)
    load = "A cargo ship of the third window, on the slow road of 274 days, which needs no steep orbit. It is the fourth Starship, with 200 t aboard. SpaceX has spoken of about a hundred ships in this window; we fly twenty."
    third = window("2033", camp, fleet, [(f"Mars ship {i + 28}" if i < 19 else "Mars-only ship (our design)", load if i < 19 else "Our own idea, sent beside the published ships so the two can be compared. It carries the same 100 t on less propellant, both ways, but can never land on Earth.", i + 27) for i in range(20)])
    ours = third[-1]
    STEP["now"] = "home-2035"
    need = home("mars-ship")
    ours.stop("2035-04-01", "refuel", f"{need:.0f} t made on Mars, against {home('ship'):.0f} t for the published ship", fuel_kg=round(need * 1000), from_construct_id=base.id, duration_s=20 * DAY)
    base.stop("2035-04-01", "unload", "into the Mars-only ship's tanks", tonnes=need, resource_key="methane-oxygen", place_id=ours.id)
    go = at("2035-05-07 09:00")
    ours.stop(go - DAY, "load", tonnes=HOME_CARGO, resource_key="cargo").stop(go, "depart", "for Earth orbit, 198 days away")
    ours.burn(go, HOME_KM_S, need - HOME_KEEP, "raptor-3-vacuum", "off the ground and straight on for Earth")
    ours.climb(go).fly(go + 9 * MINUTE, orbit(MARS, 200, 40.0), OURS, "once round Mars, to line up").go(go + 2 * HOUR, EARTH, "2035-11-21 15:00")
    ours.event("2035-11-21 15:00", "entry", OURS, "one dip through the top of the air to slow into orbit, not to land")
    ours.fly("2035-11-21 15:10", orbit(EARTH, 300, 29.7), OURS, "in orbit, to be filled and go again")
    ours.stop("2035-11-21 16:00", "arrive", "20 t of Mars, to be taken down by another ship", duration_s=at("2035-11-21 15:10") - go)
    PLANS["home-2035"] = home_plan("mars-ship", "The Mars-only ship", 0, go, "2035-11-21 15:10", {"step": "cargo-2033", "fleet": 1})
    FACTS["home"] = {"ship_t": home("ship"), "mars_ship_t": home("mars-ship"), "out_ship_t": outbound("ship", 3.56)[0], "out_v4_t": outbound("v4", 3.56)[0], "out_mars_ship_t": outbound("mars-ship", 3.56)[0]}
    windows = [FACTS[k] for k in ("2028", "2031", "2033-crew", "2033")]
    FACTS["depot"] = {"lagged_boiled_t": sum(w["boiled_t"] for w in windows), "tanker_flights": sum(w["tanker_flights"] for w in windows),
                      "bare_t_a_day": round(bare_loss(), 1), "tankers_bring_t_a_day": round(max(w["tanker_flights"] * w["tanker_load_t"] / w["days"] / w["depots"] for w in windows), 1),
                      "bare_boiled_t": round(sum(bare_loss() * w["days"] * w["depots"] for w in windows))}


# --- who is aboard ----------------------------------------------------------------------------------------------------

def crews(by_name):
    people, aboard = [], []

    def go(k, legs):
        for craft, a, b, role in legs:
            c = by_name[craft]
            aboard.append({"person": k, "from_s": at(a), "to_s": at(b or "2037-01-01"), "craft": c.name, "on": c.id, "role": role, "src": "estimate", "mark": OURS, **({} if b else {"why": "still there when the schedule stops"})})

    first, base = "Mars ship 25 (first crew)", "Arcadia base"
    away = by_name[first]
    up, down = away.events[1]["at_s"], next(e["at_s"] for e in away.events if e["kind"] == "landing")
    for i in range(12):
        k = f"STM-first-{i + 1}"
        people.append({"id": k, "name": f"First crew, seat {i + 1:02d} (not chosen yet)", "being": "human"})
        go(k, [(first, up, down, "crew"), (base, down, "2033-01-27 09:00", "first at Mars")] + [(first, "2033-01-27 09:00", "2033-09-02 15:00", "going home")] if i < 8 else [(first, up, down, "crew"), (base, down, None, "first at Mars, stayed on")])
    for s in (26, 27):
        name = f"Mars ship {s} (crew)"
        c = by_name[name]
        up, down = c.events[1]["at_s"], next(e["at_s"] for e in c.events if e["kind"] == "landing")
        for i in range(24):
            k = f"STM-{s}-{i + 1}"
            people.append({"id": k, "name": f"Ship {s}, seat {i + 1:02d} (not chosen yet)", "being": "human"})
            go(k, [(name, up, down, "crew"), (base, down, None, "settler")])
    aboard.sort(key=lambda x: (x["from_s"], x["person"]))
    return people, aboard


# The Moon. Its flights are not in the timeline: the app works them out from these figures (track MS, MS3).
MOON_DRY = 106.6  # the craft pack's Moon lander with nothing aboard, our guess
ORION_T = 26.5  # Orion as launched, less its escape tower
MOON_KM = 384400.0
# From a depot's orbit onto an ellipse that reaches the Moon; then into and out of low Moon orbit, and between that and
# the ground, each way, as round figures: Whitley and Martinez 2016, https://ntrs.nasa.gov/citations/20150019648 .
MOON_OUT = math.sqrt(MU[EARTH]) * (math.sqrt(2 / (RADIUS_KM[EARTH] + 300) - 2 / (RADIUS_KM[EARTH] + 300 + MOON_KM)) - math.sqrt(1 / (RADIUS_KM[EARTH] + 300)))
MOON_STOP, MOON_DOWN = 0.9, 2.0
MOON_SITE = (-84.6, 31.0)  # Mons Mouton, one of the places NASA has named for a first landing; which one is ours


def moon_plan(start, leaves, landers, load, first, people=0, orion=False, stores=1, every=14):
    """One step to the Moon: landers filled in low Earth orbit. With people it pushes their Orion along, and brings the
    fuel to climb back up to it."""
    day = round((at(leaves) - at(start)) / DAY, 4)
    ship = {"count": landers, "dry_t": MOON_DRY, "load_t": load, "exhaust_km_s": round(SHIP_S * G0, 6), "push_km_s": round(MOON_OUT + MOON_STOP, 2), "fix_km_s": FIX_KM_S, "tank_t": TANKFUL,
            "landing": {"push_km_s": MOON_DOWN, "spare": round(SPARE - 1, 6)}, "leaves_day": day, "every_days": every,
            **({"climb": {"push_km_s": MOON_DOWN, "load_t": 5.0}, "tows_t": ORION_T} if orion else {})}
    fleets = [{"name": "Moon landers with people" if people else "Moon landers", "craft": design("moon-lander"), "people": people, "lands_day": day + 6, "lands_every_days": every, "ship": ship}]
    if orion:
        fleets.append({"name": "Orion, on NASA's own rocket", "people": 0, "stays_up": True, "lands_day": day + 6, "lands_every_days": every, "ship": {"count": landers, "dry_t": ORION_T, "load_t": 0, "exhaust_km_s": 3.1, "push_km_s": 0, "tank_t": 9, "leaves_day": day, "every_days": every}})
    # They stop in orbit round the Moon for a day first. A crew stays a week, which is our guess.
    moon_orbit = {"a_m": 1837400.0, "e": 0.0005, "i_deg": 88.0, "node_deg": 0.0, "peri_deg": 0.0, "m0_deg": 0.0}
    goes = flying(LOW, [(n, p) for _, n, p in PADS_2028], MOON_SITE, first, circles=moon_orbit, stays_days=7)
    return {"starts_s": at(start), "up_days_before": WAIT[0] + 1, "fleets": fleets, "flying": goes,
            "stores": {"count": stores, "holds_t": TANKFUL, "tanker_load_t": TANKER_LOAD, "boils_pct_day": BOIL * 100, "from_day": 10, "to_day": day - 4, "after_launch_days": round(7 * HOUR / DAY, 6),
                       "fill_days_before": WAIT[0], "first_fill_days_before": WAIT[1]}}


def moon():
    PLANS["moon-trial"] = moon_plan("2028-03-01", "2028-06-10", 1, 0, 0)
    PLANS["moon-first"] = moon_plan("2028-08-15", "2028-12-02", 1, 5, 1, 2, True)
    PLANS["moon-machines"] = moon_plan("2029-02-01", "2029-06-15", 3, 100.0, 2, stores=2)
    PLANS["moon-stay"] = moon_plan("2029-12-01", "2030-04-10", 1, 20, 5, 4, True)


def scenarios():
    """The plan as scenarios for the first screen (track MS): the words, each step with its figures. The app counts the
    flights, and works the plan out again when somebody changes a figure."""
    out = json.loads((Path(__file__).resolve().parent / "scenarios.json").read_text(encoding="utf-8"))
    for sc in out:
        for step in sc["steps"] + sc.get("home", []):
            step["plan"] = PLANS[step["id"]]
    return out


# --- the pack ---------------------------------------------------------------------------------------------------------

SIZES = {"mars-cargo-v4": (61.0, 17.3), "tanker-v4": (61.0, 17.3), "depot-v4": (61.0, 9.0), "booster-v4": (81.0, 9.0), "stack-v4": (142.0, 17.3), "mars-cargo": (52.1, 17.3), "mars-crew": (52.1, 17.3), "ship": (52.1, 17.3), "ship-crew": (52.1, 17.3), "tanker": (52.1, 17.3), "depot": (52.1, 9.0), "mars-ship": (52.1, 12.0), "booster": (72.3, 9.0), "stack": (124.4, 17.3), "arcadia-base": (12.0, 90.0)}
NOTICE = ("Unofficial and free, made by fans of the idea. Not affiliated with, or endorsed by, SpaceX, NASA or anyone else named. The names belong to their owners. "
          "No SpaceX logos, photographs, video or drawings are used. Only the flights marked recorded have happened.")
CREDITS = [
    "The plan, its loads and its aims: SpaceX's Mars and Starship pages, https://www.spacex.com/humanspaceflight/mars and https://www.spacex.com/vehicles/starship (read 27 Dec 2026; facts only).",
    "Flights 12 to 16: launch times as listed by Wikipedia, https://en.wikipedia.org/wiki/List_of_Starship_launches , SpacePolicyOnline and Space.com (read 27 Dec 2026).",
    "Starbase Louisiana, its place and its pads: announced 25 August 2026. Where each pad stands is ours.",
    "What a fuel works needs: Oleson, Kleinhenz and Johnson 2024, NASA, https://ntrs.nasa.gov/citations/20230017069 .",
    "What boils away in orbit: Honour, Kwas, O'Neil and Kutter 2011, Thermal Optimization and Assessment of a Long Duration Cryogenic Propellant Depot, https://ntrs.nasa.gov/citations/20110013691 .",
    "How much sunlight bare steel takes in: Abdullahi and others 2026, https://doi.org/10.65760/paaujs.v1i1.1 .",
    "Courses, burns and landings: Star System Explorer's own.",
]


def dump(doc):
    return json.dumps(doc, indent=1, ensure_ascii=False) + "\n"


def build():
    ALL.clear()
    LAUNCHES.clear()
    PLANS.clear()
    STEP["now"] = None
    schedule()
    moon()
    assert len({c.id for c in ALL}) == len(ALL)
    rows, drawn, index, files = [], {}, [], {}
    for c in sorted(ALL, key=lambda c: (c.pieces[0]["from_s"], c.id)):
        slug = c.drawn.split(":")[-1]
        length, across = SIZES[slug]
        rows.append({"jcat": c.jcat, "name": c.name, "launched": c.first or day_of(c.pieces[0]["from_s"]), "owner": "SpaceX (as planned)", "state": "US", "length_m": length, "diameter_m": across, "span_m": across})
        drawn[c.jcat] = c.drawn if ":" in c.drawn else f"design:{CRAFT}.{c.drawn}"
        files[f"logs/{c.id}.json"] = json.dumps(c.log(), ensure_ascii=False) + "\n"
        index.append({"construct": c.id, "path": f"{c.id}.json", "name": c.name, "gcat": c.jcat, "from_s": c.pieces[0]["from_s"], "to_s": None})
    files["logs/index.json"] = dump({"about": "One row per flight log in this folder.", "logs": index})
    credit = "SpaceX's published plan (facts only); every day after December 2026 is ours unless its mark says planned"
    launches = [[f"STM {day_of(t)[:4]}-{i + 1:03d}", day_of(t), v, site, None, None, c.name, None, purpose, step, c.id] for i, (t, v, site, c, purpose, step, _) in enumerate(sorted(LAUNCHES, key=lambda x: x[0]))]
    files["catalogue.json"] = dump({"about": "Every ship, booster, depot and base in the timeline, and its launch schedule. Written by scripts/starship-to-mars/build_timeline.py.", "credit": credit,
                                    "launch_columns": ["tag", "date_utc", "vehicle", "site", "pad", "gcat_launch_code", "dest", "orbital_payload_t", "purpose", "step", "construct"], "launches": launches, "departed": rows, "landings": []})
    files["craft-designs.json"] = dump({"about": "Which model each craft is drawn as, in the craft pack this one requires.", "by_jcat": drawn})
    people, aboard = crews({c.name: c for c in ALL})
    files["crews.json"] = dump({"about": "Seats, not people: nobody has been chosen to go to Mars. How many go, and when, is our own guess.", "credit": credit, "listed_from_km": 80, "edge_of_space_km": 100, "people": people, "aboard": aboard})
    calendar = json.loads((ROOT / "store-packs/sol-today/pack.json").read_text(encoding="utf-8"))["provides"]["other"]["calendar"]
    f = FACTS
    pack = {
        "format": "sse.pack/2", "id": "fan.starship-to-mars", "version": VERSION, "kind": ["universe"],
        "requires": [{"id": r, "range": "^0.1"} for r in ("sse.base-sol", CRAFT)], "suggests": [{"id": "sse.space-centres", "range": "^0.1"}], "kernel_range": "^0.1", "licence": "CC-BY-4.0",
        "provides": {"other": {
            "about": {"label": "Starship to Mars", "title": "Starship to Mars", "fictional": False,
                      "text": "An unofficial pack: SpaceX's published plan for Mars, flown as a dated schedule on the real Solar System. Tankers fill ships in orbit and come home to go again, a fleet leaves at each close pass, and a base on Mars makes the fuel for the way back. "
                              "Every crossing is a course the app works out, and every landing is one it can fly.",
                      "note": "Written by scripts/starship-to-mars/build_timeline.py. Recorded was flown, planned was announced, estimated is our own guess."},
            "introduction": {
                "what": f"From the third Starship's first flight in May 2026 to a crew home from Mars in September 2033: {len(launches)} launches, {f['2028']['ships'] + f['2031']['ships'] + f['2033']['ships'] + f['2033-crew']['ships']} ships to Mars and one base.",
                # At most six lines, or the front page leaves the whole offer out (pack-intro.ts).
                "how": ["Mission scenarios adds the plan up: launches, tankers, fuel and dates, step by step.",
                        "Roll call says who is in space on any day, and aboard what. Press a craft to go to it.",
                        f"One ship with 100 t for Mars needs about {outbound('ship', 3.61)[0]:.0f} t of propellant in orbit: six tanker flights, not a full tank of 1,600 t.",
                        f"January 2033: the first ship comes home on {f['home']['ship_t']:.0f} t of propellant made from Mars's air and ice.",
                        f"April 2033: nineteen of the announced bigger Starship carry 200 t each on {f['2033']['tanker_flights']} tanker flights. That it flies by then is our guess.",
                        "Only what is marked recorded has happened. SpaceX's own dates have slipped before, and these are later than some it has given."],
                "opens": {"screen": "scenarios"}},
            "notice": {"text": NOTICE}, "credits": CREDITS,
            "dates": {"count_from": "present", "about": "Every date in this pack is whole seconds from J2000.0 (2000 January 1, 12:00); the universe's present is J2000.0."},
            "crews": "crews.json", "calendar": calendar,
            "scenarios": scenarios(),
            "files": {"catalogue": "catalogue.json", "logs": "logs/", "crews": "crews.json", "craft_designs": "craft-designs.json"},
        }},
    }
    files["pack.json"] = dump(pack)
    return files


def main():
    files = build()
    held = {p.relative_to(OUT).as_posix() for p in OUT.rglob("*.json")} if OUT.exists() else set()
    if "--facts" in sys.argv:
        print(json.dumps(FACTS, indent=1))
    if "--check" in sys.argv:
        if held != set(files) or any((OUT / f).read_text(encoding="utf-8") != t for f, t in files.items()):
            raise SystemExit("stale: run python3 -I scripts/starship-to-mars/build_timeline.py")
        return
    for f in held - set(files):
        (OUT / f).unlink()
    for f, t in files.items():
        (OUT / f).parent.mkdir(parents=True, exist_ok=True)
        (OUT / f).write_text(t, encoding="utf-8")


if __name__ == "__main__":
    main()
