#!/usr/bin/env python3
"""KS1: the ledger of old shapes still in Rust (kernel trim audit, 16 Dec 2026).

Standing rule (Alex, 16 Dec 2026, on the kernel trim: lock in the "only goes down" counts right after the
dead-code and data-out steps, and after each half-move, so parallel work does not quietly leak legacy
patterns back in): two kinds of old shape may only shrink while their owners move them to the new one.

  years    a name ending `_yr`, `_myr` or `_gyr`: a date or span in years, where the one time axis
           (TP2, PR 1027) keeps seconds (`_s`). Move the record or argument to seconds.
  bodies   a struct carrying a body's own mass and radius (a field `mass` or `mass_*` beside a field
           `radius`, `radius_*`, `r` or `r_*`): one of the per-module body shapes the one body view
           (collapse engine R5) replaces with SI facts read through one accessor.

Textual on purpose: no build needed, runs in a second, deterministic. Rust only, outside tests
(`tests/`, `*tests.rs`, and anything after a file's first `#[cfg(test)]`), comment lines skipped.

Usage:
  scripts/audit-old-shapes.py                  print the totals
  scripts/audit-old-shapes.py --list           every site, by file and line
  scripts/audit-old-shapes.py --check [--base REF]
                                               the ledger must equal the scan; with
                                               --base no ledger line may be higher
                                               than at REF (a git ref)
  scripts/audit-old-shapes.py --shrink         rewrite the ledger to today's counts;
                                               refuses if any count would rise
  scripts/audit-old-shapes.py --write-ledger   write the ledger from scratch (once, KS1)
  --ledger FILE   the ledger (default handover/packages/KS-old-shapes.txt)
  --root DIR      scan DIR instead of the repo (tests)

Exit codes: 0 pass, 1 fail, 2 could not run.
"""
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LEDGER = os.path.join("handover", "packages", "KS-old-shapes.txt")
KINDS = ["years", "bodies"]
SCAN = ["crates"]
YEARS = re.compile(r"\b\w*_(?:yr|myr|gyr)\b")
STRUCT = re.compile(r"^\s*(?:pub(?:\([^)]*\))?\s+)?struct\s+(\w+)[^{;(]*\{([^{}]*)\}", re.M)
FIELD = re.compile(r"(?:^|[{,])\s*(?:pub(?:\([^)]*\))?\s+)?(\w+)\s*:(?!:)", re.M)
MASS = re.compile(r"mass(?:_\w+)?")
RADIUS = re.compile(r"(?:radius|r)(?:_\w+)?")


def is_skipped(rel):
    base = os.path.basename(rel)
    return "/tests/" in rel or "/target/" in rel or base.endswith("tests.rs") or base == "build.rs"


def shipped(text):
    """The file's text before its first `#[cfg(test)]`, comment lines blanked (line numbers kept)."""
    text = text.split("#[cfg(test)]")[0]
    return "\n".join("" if l.strip().startswith("//") else l for l in text.split("\n"))


def scan(root):
    """{(kind, path): [line numbers]}."""
    out = {}
    files = []
    for top in SCAN:
        for d, dirs, fs in os.walk(os.path.join(root, top)):
            dirs[:] = sorted(x for x in dirs if x not in ("target", "tests"))
            for f in sorted(fs):
                if f.endswith(".rs"):
                    files.append(os.path.relpath(os.path.join(d, f), root).replace(os.sep, "/"))
    for rel in sorted(files):
        if is_skipped(rel):
            continue
        with open(os.path.join(root, rel), encoding="utf-8") as f:
            text = shipped(f.read())
        for n, line in enumerate(text.split("\n"), 1):
            for _ in YEARS.finditer(line):
                out.setdefault(("years", rel), []).append(n)
        for m in STRUCT.finditer(text):
            fields = FIELD.findall(m.group(2))
            if any(MASS.fullmatch(x) for x in fields) and any(RADIUS.fullmatch(x) for x in fields):
                out.setdefault(("bodies", rel), []).append(text.count("\n", 0, m.start(1)) + 1)
    return out


def counts(found):
    return {k: len(v) for k, v in found.items()}


def read_ledger_text(text):
    led = {}
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        parts = line.split()
        if len(parts) != 3 or parts[0] not in KINDS:
            raise ValueError(f"bad ledger line: {line!r}")
        led[(parts[0], parts[1])] = int(parts[2])
    return led


def ledger_text(c):
    out = [
        "# KS1 old shapes in Rust (scripts/audit-old-shapes.py). It may only shrink.",
        "# kind  file  sites. years: a date or span in years, move it to seconds on the one time axis.",
        "# bodies: a body's own mass and radius struct, move it to SI facts (the one body view).",
        "# Then run `python3 scripts/audit-old-shapes.py --shrink`. Never add a line.",
    ]
    for kind in KINDS:
        for (k, path), n in sorted(c.items()):
            if k == kind and n > 0:
                out.append(f"{k} {path} {n}")
    return "\n".join(out) + "\n"


def total(c):
    return f"{sum(c.values())} sites in {len({p for _, p in c})} files"


def main(argv):
    args = argv[1:]
    root = ROOT
    ledger = None
    base = None
    mode = "summary"
    i = 0
    while i < len(args):
        a = args[i]
        if a in ("--root", "--ledger", "--base"):
            if i + 1 >= len(args):
                print(f"{a} needs a value", file=sys.stderr)
                return 2
            v = args[i + 1]
            if a == "--root":
                root = v
            elif a == "--ledger":
                ledger = v
            else:
                base = v
            i += 2
            continue
        if a in ("--list", "--check", "--shrink", "--write-ledger"):
            mode = a[2:]
        else:
            print(f"unknown argument {a}", file=sys.stderr)
            return 2
        i += 1
    ledger_rel = ledger or LEDGER
    ledger_path = ledger_rel if os.path.isabs(ledger_rel) else os.path.join(root, ledger_rel)
    found = scan(root)
    now = counts(found)

    if mode == "summary":
        print("old shapes:", total(now))
        return 0
    if mode == "list":
        for (k, path), lines in sorted(found.items()):
            print(f"{k} {path}: lines {', '.join(map(str, lines))}")
        print("old shapes:", total(now))
        return 0
    if mode == "write-ledger":
        with open(ledger_path, "w", encoding="utf-8", newline="\n") as f:
            f.write(ledger_text(now))
        print("ledger written:", total(now))
        return 0
    try:
        with open(ledger_path, encoding="utf-8") as f:
            led = read_ledger_text(f.read())
    except (OSError, ValueError) as e:
        print(f"cannot read the ledger: {e}", file=sys.stderr)
        return 2
    if mode == "shrink":
        rises = [(k, n, led.get(k, 0)) for k, n in sorted(now.items()) if n > led.get(k, 0)]
        if rises:
            for (kind, path), n, was in rises:
                print(f"NEW OLD SHAPE {kind} {path}: {n} sites, ledger {was}", file=sys.stderr)
            print("refused: --shrink never raises a count. Use seconds (`_s`) and SI facts instead.", file=sys.stderr)
            return 1
        with open(ledger_path, "w", encoding="utf-8", newline="\n") as f:
            f.write(ledger_text(now))
        print("ledger shrunk:", total(now))
        return 0

    bad = []
    for key in sorted(set(now) | set(led)):
        n, l = now.get(key, 0), led.get(key, 0)
        kind, path = key
        if n > l:
            lines = ", ".join(map(str, found.get(key, [])))
            bad.append(
                f"NEW OLD SHAPE {kind} {path}: {n} sites (lines {lines}), ledger allows {l}. "
                + ("Dates and spans are seconds on the one time axis (`_s`, TP2); convert at the edge of the screen."
                   if kind == "years" else
                   "A body's facts are SI facts read through the one body view (collapse engine R5), not a new struct.")
            )
        elif n < l:
            bad.append(
                f"MOVED {kind} {path}: {n} sites left, ledger says {l}. "
                "Good: run `python3 scripts/audit-old-shapes.py --shrink` and commit the ledger."
            )
    if base:
        try:
            text = subprocess.run(["git", "show", f"{base}:{ledger_rel}"], cwd=root, capture_output=True, text=True, check=True).stdout
            was = read_ledger_text(text)
        except subprocess.CalledProcessError:
            was = None  # no ledger at the base yet: this change starts it
        except ValueError as e:
            print(f"cannot read the base ledger: {e}", file=sys.stderr)
            return 2
        if was is not None:
            for key, l in sorted(led.items()):
                if l > was.get(key, 0):
                    bad.append(f"LEDGER GREW {key[0]} {key[1]}: {l}, was {was.get(key, 0)} at {base}. The ledger may only shrink.")
    for b in bad:
        print(b, file=sys.stderr)
    if bad:
        return 1
    print("old shapes:", total(now))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
