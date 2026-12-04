#!/usr/bin/env python3
"""Tests for scripts/status-vs-merges.py: a stale open row is listed, a true one is not."""

import os
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(HERE, "status-vs-merges.py")

STATUS = """# Status: test track

| Package | What | State |
|---|---|---|
| AB1 first | a thing | next |
| AB2 second | a thing | on main (PR 10) |
| AB3 third | a thing | PR open |
| AB4 fourth | a thing | part 2 next |
| AB5 fifth | a thing | not started |
"""

TITLES = """AB1: the first thing
AB2: the second thing
AB4 part 1: half of the fourth thing
AB5: designed (docs only)
"""


def run(status, titles):
    with tempfile.TemporaryDirectory() as d:
        sd = os.path.join(d, "status")
        os.mkdir(sd)
        with open(os.path.join(sd, "test.md"), "w") as f:
            f.write(status)
        tf = os.path.join(d, "titles.txt")
        with open(tf, "w") as f:
            f.write(titles)
        return subprocess.run([sys.executable, SCRIPT, "--status-dir", sd, "--titles-file", tf,
                               "--strict"], capture_output=True, text=True)


r = run(STATUS, TITLES)
assert r.returncode == 1, r.stdout + r.stderr
assert "AB1:" in r.stdout, r.stdout            # merged, row still says next: listed
assert "AB2:" not in r.stdout, r.stdout        # row says on main: fine
assert "AB3:" not in r.stdout, r.stdout        # never merged: fine
assert "AB4:" not in r.stdout, r.stdout        # only part 1 merged: fine
assert "AB5:" not in r.stdout, r.stdout        # docs-only design: fine
assert "1 row(s)" in r.stdout, r.stdout        # absolute count, not a ratio

r = run(STATUS.replace("| next |", "| on main |"), TITLES)
assert r.returncode == 0, r.stdout
print("status-vs-merges tests passed")
