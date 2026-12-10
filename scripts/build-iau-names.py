#!/usr/bin/env python3
"""Real place names for real worlds (track L7): the IAU's Gazetteer of Planetary Nomenclature, one compact file
per world, read by the kernel only when a request touches that world (crates/sse-builtin/on-demand.txt).

Source: the Gazetteer's per-body centre-point downloads (USGS Astrogeology for the IAU Working Group for Planetary
System Nomenclature), https://planetarynames.wr.usgs.gov, files <BODY>_nomenclature_center_pts.zip as served from
asc-planetarynames-data.s3.us-west-2.amazonaws.com. Names are facts adopted by the IAU; the Gazetteer is a US
government work (public domain). Only features with approval "Adopted by IAU" are kept.

Each row: [gazetteer id, name, IAU descriptor term in lower case, latitude, east longitude in -180..180, diameter km].
The id is the Gazetteer's own feature number, so a feature keeps its id (iau@<number>) across Gazetteer updates.

Usage: build-iau-names.py <world> <unzipped shapefile dir> <out.json>
Needs pyshp (scratch tooling only).
"""
import glob
import json
import sys

import shapefile


def term(t):
    # "Crater, craters" -> "crater"; "Satellite Feature" -> "satellite feature"
    return t.split(",")[0].strip().lower()


def main(world, src, out):
    r = shapefile.Reader(glob.glob(f"{src}/*.shp")[0])
    rows = []
    for x in r.records():
        if x["approval"] != "Adopted by IAU":
            continue
        fid = int(str(x["link"]).rstrip("/").rsplit("/", 1)[1])
        lon = float(x["center_lon"])
        lon = lon - 360.0 if lon > 180.0 else lon
        rows.append([fid, x["clean_name"] or x["name"], term(x["type"]), round(float(x["center_lat"]), 4), round(lon, 4), round(float(x["diameter"]), 3)])
    rows.sort()
    doc = {
        "format": "sse.iau-names/1",
        "world": world,
        "source": "iau-wgpsn-gazetteer",
        "columns": ["id", "name", "kind", "lat_deg", "lon_deg", "diameter_km"],
        "rows": rows,
    }
    with open(out, "w", encoding="utf-8") as f:
        json.dump(doc, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")
    print(f"{out}: {len(rows)} names")


if __name__ == "__main__":
    if len(sys.argv) != 4:
        print(__doc__)
        sys.exit(2)
    main(*sys.argv[1:])
