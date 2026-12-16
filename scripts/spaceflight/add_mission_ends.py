#!/usr/bin/env python3
"""End of mission for the History of spaceflight logs (Alex, 15 Dec 2026: a craft past its end of mission "should
grey out a bit"). Adds one `stop` event of type `end_of_mission` to each log whose craft Wikidata says ended, from
`wikidata_mission_ends.csv` (CC0). Re-runnable: earlier events this script wrote are replaced.

Usage: python3 -I scripts/spaceflight/add_mission_ends.py [--check]

The source rows came from this SPARQL (query.wikidata.org), kept to craft in the catalogue and to events that end a
mission:
  SELECT ?item ?cospar ?event ?t WHERE { ?item wdt:P247 ?cospar . ?item p:P793 ?st . ?st ps:P793 ?event .
    { ?st pq:P585 ?t } UNION { ?st pq:P580 ?t } }

Which date ends a mission: the earliest mission termination, retirement, decommissioning or destruction; failing
those, the last loss of signal. A log that already ends (landed or gone) before that date is left alone, since its
own end says more, and so is a date after the pack's present or before the log begins.

Every other craft still flying (Alex, 15 Dec 2026: "Anything not logged means end of mission is a good guess") gets an
estimated end a year after the last thing its log records, unless `ongoing_missions.csv` names it as still working
(Voyager-type missions meant to keep going) or that year has not yet passed by the pack's present.
"""
import datetime
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
PACK = os.path.join(HERE, "..", "..", "store-packs", "sol-today")
ENDS = ("T", "R", "Z", "D", "DD")
SIGNAL = ("X", "Y")
WORDS = {
    "T": "mission terminated",
    "R": "retired from service",
    "Z": "retired",
    "D": "decommissioned",
    "DD": "destroyed",
    "X": "last signal",
    "Y": "last signal",
}
# Today's date as the pack counts it (no wall clock: the pack is built to a stated day).
PRESENT = datetime.date(2026, 12, 15)


def tt_seconds(day):
    """Noon UTC on `day`, as seconds from J2000.0 TT (the pack's `dates`). TT-UTC by era, to a few seconds (a day's
    date is all the source gives): 64.184 s at J2000, 69.184 s since 2017, about 42 s through the 1970s and 80s."""
    t = datetime.datetime(day.year, day.month, day.day, 12) - datetime.datetime(2000, 1, 1, 12)
    tt_utc = 69.184 if day.year >= 2017 else 64.184 if day.year >= 1999 else 42.184 if day.year >= 1972 else 36.4
    return int(round(t.total_seconds() + tt_utc - 64.184))


def parse(tok):
    code = tok.rstrip("0123456789-/")
    rest = tok[len(code):]
    date, _, prec = rest.partition("/")
    y, m, d = (int(x) for x in date.split("-"))
    return code, datetime.date(y, m, d), int(prec) if prec else 11


def ends():
    out = {}
    with open(os.path.join(HERE, "wikidata_mission_ends.csv"), encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            cospar, events = line.split(",", 1)
            evs = [parse(t) for t in events.split()]
            firm = sorted((e for e in evs if e[0] in ENDS), key=lambda e: e[1])
            lost = sorted((e for e in evs if e[0] in SIGNAL), key=lambda e: e[1])
            pick = firm[0] if firm else lost[-1] if lost else None
            if pick and pick[1] <= PRESENT:
                out[cospar] = pick
    return out


GRACE_S = 31_557_600  # one Julian year after the last logged event


def ongoing():
    out = set()
    with open(os.path.join(HERE, "ongoing_missions.csv"), encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if line and not line.startswith("#"):
                out.add(line.split(",", 1)[0])
    return out


def estimate(log, events, present_s):
    """An estimated end for a craft still flying with no dated end: a year after its last logged event."""
    last = log["pieces"][-1]
    if last["state"]["kind"] in ("landed", "gone", "docked"):
        return None
    if any(e.get("type") == "end_of_mission" for e in events):
        return None
    latest = max([e["at_s"] for e in events] + [p["from_s"] for p in log["pieces"]])
    at = latest + GRACE_S
    if at > present_s:
        return None
    year = datetime.date(2000, 1, 1) + datetime.timedelta(seconds=latest)
    return {"at_s": at, "kind": "stop", "mark": "estimated", "src": "estimate", "writer": "pack", "type": "end_of_mission", "text": "mission probably over", "why": f"nothing logged after {year.year}"}


def main(check):
    cat = json.load(open(os.path.join(PACK, "catalogue.json"), encoding="utf-8"))
    jcat_of = {r["piece"]: r["jcat"] for k in ("departed", "landings") for r in cat[k]}
    craft = json.load(open(os.path.join(PACK, "craft.json"), encoding="utf-8"))["craft"]
    construct_of = {c["cospar"]: c["id"] for c in craft if c.get("cospar")}
    index = json.load(open(os.path.join(PACK, "logs", "index.json"), encoding="utf-8"))["logs"]
    by_gcat = {e["gcat"]: e for e in index if e.get("gcat")}
    by_construct = {e["construct"]: e for e in index}
    added, skipped, stale = 0, [], []
    keep = ongoing()
    dated = set()
    for cospar, (code, day, prec) in sorted(ends().items()):
        entry = by_gcat.get(jcat_of.get(cospar)) or by_construct.get(construct_of.get(cospar))
        if not entry:
            skipped.append(f"{cospar}: no log")
            continue
        dated.add(entry["path"])
        path = os.path.join(PACK, "logs", entry["path"])
        with open(path, encoding="utf-8") as fh:
            text = fh.read()
        log = json.loads(text)
        at = tt_seconds(day)
        last = log["pieces"][-1]
        events = [e for e in log.get("events", []) if not (e.get("type") == "end_of_mission" and e.get("src") == "wikidata")]
        if at < log["pieces"][0]["from_s"]:
            skipped.append(f"{cospar}: before its log")
        elif last["state"]["kind"] in ("landed", "gone") and last["from_s"] <= at:
            skipped.append(f"{cospar}: its log already ends")
        else:
            ev = {"at_s": at, "kind": "stop", "mark": "recorded" if prec >= 11 else "estimated", "src": "wikidata", "writer": "pack", "type": "end_of_mission", "text": WORDS[code]}
            if prec < 11:
                ev["why"] = "Wikidata gives only the " + ("month" if prec == 10 else "year")
            events.append(ev)
            added += 1
        events.sort(key=lambda e: e["at_s"])
        log["events"] = events
        # Written as the log was: the showcase logs one key a line, the departed ones on one line.
        new = json.dumps(log, indent=1 if text.startswith("{\n") else None, ensure_ascii=False) + "\n"
        if new != text:
            stale.append(entry["path"])
            if not check:
                with open(path, "w", encoding="utf-8") as fh:
                    fh.write(new)
    # The rest: estimated, unless still working.
    piece_of = {r["jcat"]: r["piece"] for k in ("departed", "landings") for r in cat[k]}
    cospar_of = {c["id"]: c.get("cospar") for c in craft}
    present_s = tt_seconds(PRESENT)
    guessed, kept = 0, 0
    for entry in index:
        if entry["path"] in dated:
            continue
        path = os.path.join(PACK, "logs", entry["path"])
        with open(path, encoding="utf-8") as fh:
            text = fh.read()
        log = json.loads(text)
        events = [e for e in log.get("events", []) if not (e.get("type") == "end_of_mission" and e.get("src") in ("wikidata", "estimate"))]
        names = {entry["construct"], piece_of.get(entry.get("gcat")), cospar_of.get(entry["construct"])}
        ev = None if names & keep else estimate(log, events, present_s)
        if names & keep:
            kept += 1
        if ev:
            events.append(ev)
            guessed += 1
        events.sort(key=lambda e: e["at_s"])
        log["events"] = events
        new = json.dumps(log, indent=1 if text.startswith("{\n") else None, ensure_ascii=False) + "\n"
        if new != text:
            stale.append(entry["path"])
            if not check:
                with open(path, "w", encoding="utf-8") as fh:
                    fh.write(new)
    print(f"estimated end of mission: {guessed} logs; {kept} named as still working")
    print(f"end of mission: {added} logs; skipped {len(skipped)}")
    for s in skipped:
        print("  " + s)
    if check and stale:
        print(f"{len(stale)} logs out of date: run scripts/spaceflight/add_mission_ends.py", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main("--check" in sys.argv))
