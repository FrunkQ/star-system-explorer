#!/usr/bin/env python3
"""Reads the world's launch pads into `pads.json`, the table `build.py` stands them from: where each is, when it stood,
and the tallest and widest rocket it had to hold. From Jonathan McDowell's General Catalog of Artificial Space Objects
(GCAT, CC-BY 4.0): its launch points (`lp.tsv`) and launch vehicles (`lv.tsv`), joined to the launches the History of
spaceflight pack already has. Only pads something reached orbit from are kept; runways and ships are not pads.

Run by hand when the catalogue has moved on; `build.py` reads only the table, so nothing here needs a network.

Usage: python3 -I scripts/space-centres/read_pads.py <folder with lp.tsv and lv.tsv from planet4589.org/space/gcat/tsv/tables>
"""
import json
import math
import re
import sys
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
OUT = Path(__file__).resolve().parent / "pads.json"
MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()
# The names one site went by, and the name it is known by. A site left out is not one with a pad on the ground.
SITES = {
    "KSC": "Kennedy Space Center", "CC": "Cape Canaveral", "SPFL": "Cape Canaveral", "SPFLA": "Cape Canaveral",
    "NIIP-5": "Baikonur", "GIK-5": "Baikonur", "NIIP-53": "Plesetsk", "GNIIPV": "Plesetsk", "GIK-1": "Plesetsk",
    "V": "Vandenberg", "VS": "Vandenberg", "VSFB": "Vandenberg", "VSFBS": "Vandenberg", "PA": "Vandenberg",
    "CSG": "Kourou", "JQ": "Jiuquan", "XSC": "Xichang", "TYSC": "Taiyuan", "SHAR": "Sriharikota", "SDSC": "Sriharikota",
    "GTsP-4": "Kapustin Yar", "GTsMP-4": "Kapustin Yar", "TNSC": "Tanegashima", "MAHIA": "Mahia", "WEN": "Wenchang", "HCSLS": "Wenchang",
    "MARS": "Wallops Island", "WI": "Wallops Island", "KASC": "Uchinoura", "USC": "Uchinoura", "VOST": "Vostochny", "GIK-2": "Svobodny",
    "SEM": "Semnan", "SHAHR": "Shahrud", "PALB": "Palmachim", "STB": "Starbase", "YAS": "Yasny", "KMR": "Kwajalein", "NARO": "Naro",
    "SOHAE": "Sohae", "TONGH": "Tonghae", "WOO": "Woomera", "PSCA": "Kodiak", "KLC": "Kodiak", "HMG": "Hammaguir", "ALCA": "Alcantara",
    "KII": "Kii", "AND": "Andoya", "KAU": "Kauai", "BOWEN": "Bowen",
}
# Two names for one site have one set of pads in the catalogue, under one of them.
ALSO = {"NIIP-5": "GIK-5", "NIIP-53": "GIK-1", "GNIIPV": "GIK-1", "VSFBS": "VS", "VSFB": "V", "SDSC": "SHAR", "GTsMP-4": "GTsP-4", "SPFLA": "SPFL"}
# Further out than this, degrees, and the place is not known well enough to stand a pad on.
KNOWN_TO_DEG = 0.03
# Better places than the catalogue's, where it gives a pad to a kilometre or worse: [north, east, whose].
BETTER = json.loads((Path(__file__).resolve().parent / "better-places.json").read_text(encoding="utf-8"))["places"]


def table(path):
    rows = [line.rstrip("\n").split("\t") for line in path.read_text(encoding="utf-8").splitlines()]
    head = [h.lstrip("#") for h in rows[0]]
    return [dict(zip(head, (c.strip() for c in r))) for r in rows if not r[0].startswith("#")]


def day_of(text):
    """A whole date as the catalogue writes it, or None when it only knows the year."""
    m = re.match(r"^(\d{4}) ([A-Z][a-z]{2}) +(\d{1,2})", text)
    return date(int(m[1]), MONTHS.index(m[2]) + 1, int(m[3])) if m else None


def year_of(text):
    m = re.match(r"^(\d{4})", text)
    return int(m[1]) if m else None


def figure(text):
    """A number, or 0 where the catalogue has none."""
    try:
        return float(text)
    except ValueError:
        return 0.0


def main():
    src = Path(sys.argv[1])
    points = {(r["Site"], r["Code"]): r for r in table(src / "lp.tsv")}
    size = {r["LV_Name"]: (figure(r["Length"]), figure(r["Diameter"])) for r in table(src / "lv.tsv")}
    launches = json.loads((ROOT / "store-packs/sol-today/catalogue.json").read_text(encoding="utf-8"))["launches"]
    pads, left = {}, {}
    for _tag, when, rocket, site, code, *_ in launches:
        code = code.replace("?", "").strip()
        bases = [site, ALSO.get(site, site)]
        point = next((points[b, c] for b in bases for c in (code, code.split("/")[0]) if (b, c) in points), None)
        better = BETTER.get(f"{SITES.get(site)} {code}")
        if site not in SITES or code.startswith("RW") or not point or (float(point["Error"]) > KNOWN_TO_DEG and not better):
            left[f"{site} {code}"] = left.get(f"{site} {code}", 0) + 1
            continue
        lat, lon = better[:2] if better else (float(point["Latitude"]), float(point["Longitude"]))
        name = SITES[site]
        # Pads the catalogue puts on one spot are one pad under two names, or two so close that one stands for both.
        k = math.pi / 180 * 6_371_009
        same = next((p for p in pads.values() if p["site"] == name and math.hypot((p["lat"] - lat) * k, (p["lon"] - lon) * k * math.cos(math.radians(lat))) < 90), None)
        if not same:
            same = pads[name, code] = {"site": name, "names": [], "lat": lat, "lon": lon, "error_deg": 0.0005 if better else float(point["Error"]), **({"src": better[2]} if better else {}), "launches": 0, "first": None, "last": None, "from": None, "until": None, "open": False, "height_m": 0, "width_m": 0, "rockets": {}}
        p = same
        day = day_of(when)
        p["names"] += [code] if code not in p["names"] else []
        p["launches"] += 1
        p["first"], p["last"] = min(p["first"] or day, day), max(p["last"] or day, day)
        p["rockets"][rocket] = p["rockets"].get(rocket, 0) + 1
        high, wide = size.get(rocket, (0, 0))
        p["height_m"], p["width_m"] = max(p["height_m"], high), max(p["width_m"], wide)
        start, stop = day_of(point["TStart"]), day_of(point["TStop"])
        p["from"] = min(p["from"] or start, start) if start else p["from"]
        p["open"] = p["open"] or year_of(point["TStop"]) is None
        p["until"] = max(p["until"] or stop, stop) if stop else p["until"]
    rows = []
    for p in pads.values():
        # A pad was there before its first launch. Where the catalogue has no day for it, half a year before is our guess.
        known = p["from"] is not None and p["from"] <= p["first"]
        built = p["from"] if known else p["first"] - timedelta(days=183)
        top = sorted(p["rockets"].items(), key=lambda r: (-r[1], r[0]))
        rows.append({"site": p["site"], "names": p["names"], "lat": round(p["lat"], 5), "lon": round(p["lon"], 5), "error_deg": p["error_deg"], **({"src": p["src"]} if "src" in p else {}),
                     "from": built.isoformat(), "from_known": known, "until": None if p["open"] or not p["until"] or p["until"] < p["last"] else p["until"].isoformat(), "last": p["last"].isoformat(), "launches": p["launches"],
                     "height_m": p["height_m"], "width_m": p["width_m"], "rockets": [r[0] for r in top[:4]]})
    rows.sort(key=lambda r: (r["site"], -r["launches"], r["names"][0]))
    text = json.dumps({"about": "Launch pads, from GCAT (J. McDowell, planet4589.org/space/gcat, CC-BY 4.0). Written by read_pads.py; do not edit by hand.",
                       "left_out": dict(sorted(left.items(), key=lambda r: (-r[1], r[0]))), "pads": "@"}, indent=1, ensure_ascii=False)
    OUT.write_text(text.replace('"@"', "[\n" + ",\n".join("  " + json.dumps(r, ensure_ascii=False) for r in rows) + "\n ]") + "\n", encoding="utf-8")
    print(len(rows), "pads,", sum(r["launches"] for r in rows), "launches of", len(launches))


if __name__ == "__main__":
    main()
