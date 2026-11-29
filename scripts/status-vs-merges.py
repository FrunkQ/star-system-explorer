#!/usr/bin/env python3
"""Status notes against merges (audit 2026-11-29, question 4).

A status file in handover/status/ can say a package is "next" or "PR open" long after it
merged. This reads every package table in those files and lists each row whose State cell
still reads as open while a pull request named for that package is already on main.

Warn-only: it prints the rows and exits 0, so a thread can fix its own file. `--strict`
exits 1 when any row is listed (for its own test). It never edits a status file: only the
owner thread edits its file.

Usage:
  python3 scripts/status-vs-merges.py                 # against origin/main (or HEAD)
  python3 scripts/status-vs-merges.py --base main
  python3 scripts/status-vs-merges.py --status-dir D --titles-file T --strict   # tests
"""

import argparse
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

# A package code: letters, an optional hyphen, digits, an optional letter, optional .N parts.
# Matches BX4, TP3, HF4b.2, VP-P1, CM16, XO19, GZ15b.
CODE = r"[A-Z][A-Za-z]{0,4}(?:-[A-Z]{1,3})?\d+[a-z]?(?:\.\d+[a-z]?)*"
ROW_CODE = re.compile(r"^\W*(" + CODE + r")\b")
# A code followed by "part 2", "parts 1 and 1b", "follow-up" or "fix" closes only a piece of it.
TITLE_CODE = re.compile(r"\b(" + CODE + r")\b(\s+(?:parts?\s+\d|follow-up|fix|status))?", re.IGNORECASE)

OPEN = re.compile(
    r"\b(next|not started|queued|in review|pr open|pr \d+ open|open|to do|todo|"
    r"can start|waiting|planned|parked|unbuilt|after [A-Z])",
    re.IGNORECASE,
)
SHUT = re.compile(r"\b(on main|merged|done|closed|retired|superseded|dropped)\b", re.IGNORECASE)


def merged_titles(base):
    """The titles of every pull request merged into `base`, plus plain commit subjects."""
    out = subprocess.run(
        ["git", "log", base, "--first-parent", "--format=%s%x1f%b%x1e"],
        cwd=ROOT, capture_output=True, text=True, check=True,
    ).stdout
    titles = []
    for rec in out.split("\x1e"):
        if not rec.strip():
            continue
        subject, _, body = rec.partition("\x1f")
        subject = subject.strip()
        if subject.startswith("Merge pull request"):
            pr = re.search(r"#(\d+)", subject)
            first = body.strip().splitlines()[0] if body.strip() else ""
            titles.append((pr.group(1) if pr else "?", first))
        elif not subject.startswith("Merge "):
            pr = re.search(r"\(#(\d+)\)\s*$", subject)
            titles.append((pr.group(1) if pr else "-", subject))
    return titles


def merged_codes(titles):
    """Code -> (PR, title) that carried it. A title saying "CM16 part 1" closes only that part,
    and a docs-only PR (a design or a status edit) closes no package."""
    codes = {}
    for pr, title in titles:
        low = title.lower()
        if "docs only" in low or "status row" in low:
            continue
        head = title.split(":", 1)[0]
        for m in TITLE_CODE.finditer(head):
            if m.group(2) or not m.group(1)[0].isupper():
                continue
            codes.setdefault(m.group(1), (pr, title))
    return codes


def split_row(line):
    cells = [c.strip() for c in line.strip().strip("|").split("|")]
    return cells


def stale_rows(status_dir, codes):
    found = []
    for name in sorted(os.listdir(status_dir)):
        if not name.endswith(".md") or name.startswith("systems-audit"):
            continue
        path = os.path.join(status_dir, name)
        with open(path, encoding="utf-8") as f:
            lines = f.read().splitlines()
        state_col = None
        for n, line in enumerate(lines, 1):
            if not line.lstrip().startswith("|"):
                state_col = None
                continue
            cells = split_row(line)
            if state_col is None:
                heads = [c.lower().strip("* ") for c in cells]
                state_col = heads.index("state") if "state" in heads else -1
                continue
            if state_col < 0 or set(line.replace("|", "").strip()) <= set("-: "):
                continue
            if len(cells) <= state_col:
                continue
            m = ROW_CODE.match(cells[0])
            if not m:
                continue
            code, state = m.group(1), cells[state_col]
            if code in codes and OPEN.search(state) and not SHUT.search(state):
                found.append((name, n, code, codes[code], state))
    return found


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--base", help="branch to read merges from (default origin/main, else HEAD)")
    ap.add_argument("--status-dir", default=os.path.join(ROOT, "handover", "status"))
    ap.add_argument("--titles-file", help="one merged title per line instead of git (tests)")
    ap.add_argument("--strict", action="store_true", help="exit 1 when a row is listed")
    a = ap.parse_args()

    if a.titles_file:
        with open(a.titles_file, encoding="utf-8") as f:
            titles = [("?", t.strip()) for t in f if t.strip()]
    else:
        base = a.base
        if not base:
            ok = subprocess.run(["git", "rev-parse", "-q", "--verify", "origin/main"],
                                cwd=ROOT, capture_output=True).returncode == 0
            base = "origin/main" if ok else "HEAD"
        titles = merged_titles(base)

    rows = stale_rows(a.status_dir, merged_codes(titles))
    if not rows:
        print("status vs merges: no open row names a merged package")
        return 0
    print(f"status vs merges: {len(rows)} row(s) read as open but their package has merged "
          "(warning: the owner thread updates its own file)")
    print("  (two tracks can share a code, so read the merged title before changing a row)")
    for name, n, code, (pr, title), state in rows:
        short = state if len(state) <= 70 else state[:67] + "..."
        where = f"PR {pr}" if pr not in ("-", "?") else "a commit"
        t = title if len(title) <= 70 else title[:67] + "..."
        print(f"  status/{name}:{n}  {code}: row says \"{short}\"; merged in {where}: \"{t}\"")
    return 1 if a.strict else 0


if __name__ == "__main__":
    sys.exit(main())
