#!/usr/bin/env python3
"""logs/index.json: one row per flight log, so a viewer fetches only the logs it needs and finds a station from a
"docked to gcat:S16609" piece by its GCAT id.

Usage (from the repo root): python3 -I scripts/spaceflight/log_index.py
build_crews.py writes it too; run this alone after changing a few logs.
"""
import glob
import json
import os

PACK = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "store-packs/sol-today"))


def write(pack=PACK):
    rows = []
    for f in sorted(glob.glob(os.path.join(pack, "logs/**/*.json"), recursive=True)):
        if os.path.basename(f) == "index.json":
            continue
        d = json.load(open(f, encoding="utf-8"))
        rows.append({"construct": d["construct"], "path": os.path.relpath(f, os.path.join(pack, "logs")).replace(os.sep, "/"),
                     "name": d.get("name"), "gcat": d.get("gcat"), "from_s": d["pieces"][0]["from_s"],
                     "to_s": d["pieces"][-1].get("to_s")})
    with open(os.path.join(pack, "logs/index.json"), "w", encoding="utf-8") as fh:
        json.dump({"about": "One row per flight log in this folder (written by scripts/spaceflight/log_index.py).",
                   "logs": rows}, fh, ensure_ascii=False, indent=0)
        fh.write("\n")
    return len(rows)


if __name__ == "__main__":
    print(write(), "logs in the index")
