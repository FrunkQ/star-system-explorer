#!/usr/bin/env python3
"""LN1: the ledger of private band lists (one lens design, section 3.3).

Standing rule (Alex, 30 Nov 2026, "All suggestions look sensible"): there is one
list of lenses (packages/ui-contract/src/view-lenses.json), read off the master
sheet's Bands table, and a view reads the lens it draws from the view controls
(`viewOptions`). A view that keeps a band list of its own (narrowing the band to
the few it draws, typing the sky's filter letters, a record of words per band)
is how Ultraviolet came to be drawn as Visible under its own name. This scan
counts those places so the count can be kept from growing while each view's
owner moves its own to the one list (LN2, LN5, LN6, LN9).

Textual on purpose: no build needed, runs in a second, deterministic.

What counts as a site, per line of TypeScript or Svelte outside tests:

  narrow    a line naming two or more view bands in quotes ("visible",
            "infrared", "ultraviolet", "xray", "radio", "mag"): a band
            narrowed to a private few, or a private array of them
  words     a record keyed by three or more view bands (`xray: ...,`)
  letters   the sky asked by its own filter letter ("Ks", "V" or "B" as a band)

Not scanned: tests (`test/`, `*.test.ts`, `tests/`), the one list's own home
(`packages/ui-contract/src/`: the sheet, the lens list, the view controls), and
each view's `controls.ts` or `*-controls.ts` (which says what the view draws, the one place a view
should name bands).

Usage:
  scripts/audit-band-lists.py                  print the total
  scripts/audit-band-lists.py --list           every site, by file and line
  scripts/audit-band-lists.py --check [--base REF]
                                               the ledger must equal the scan; with
                                               --base no ledger line may be higher
                                               than at REF (a git ref)
  scripts/audit-band-lists.py --shrink         rewrite the ledger to today's counts;
                                               refuses if any count would rise
  scripts/audit-band-lists.py --write-ledger   write the ledger from scratch (once, LN1)
  --ledger FILE   the ledger (default handover/packages/LN-band-lists.txt)
  --root DIR      scan DIR instead of the repo (tests)

Exit codes: 0 pass, 1 fail, 2 could not run.
"""
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LEDGER = os.path.join("handover", "packages", "LN-band-lists.txt")
KINDS = ["narrow", "words", "letters"]
SCAN = ["packages"]
SKIP_PATHS = ["packages/ui-contract/src/", "packages/contracts/"]
BANDS = ["visible", "infrared", "ultraviolet", "xray", "radio", "mag"]
QUOTED = re.compile(r"[\"'](" + "|".join(BANDS) + r")[\"']")
KEYED = re.compile(r"(?<![\w.\"'])(" + "|".join(BANDS) + r")\s*:")
LETTERS = re.compile(r"[\"'](Ks|V|B)[\"']")
LETTER_CONTEXT = re.compile(r"(?i)\b(band|filter|sky|mag(?:nitude)?s?)\b")


def is_skipped(rel):
    base = os.path.basename(rel)
    return (
        "/test/" in rel
        or "/tests/" in rel
        or base.endswith(".test.ts")
        or base.endswith("controls.ts")
        or "/node_modules/" in rel
        or "/dist/" in rel
        or "/generated/" in rel
        or any(rel.startswith(s) for s in SKIP_PATHS)
    )


def code_lines(text):
    """(line number, line) outside comments (// lines, /* */ and <!-- --> blocks)."""
    block = None
    for n, line in enumerate(text.split("\n"), 1):
        s = line.strip()
        if block:
            if block in s:
                block = None
            continue
        if s.startswith("//") or s.startswith("*"):
            continue
        if s.startswith("/*") and "*/" not in s:
            block = "*/"
            continue
        if s.startswith("<!--") and "-->" not in s:
            block = "-->"
            continue
        if s.startswith("<!--"):
            continue
        yield n, line.split(" // ")[0]


def scan(root):
    """{(kind, path): [line numbers]}."""
    out = {}
    files = []
    for top in SCAN:
        for d, dirs, fs in os.walk(os.path.join(root, top)):
            dirs[:] = sorted(x for x in dirs if x not in ("node_modules", "dist", "target"))
            for f in sorted(fs):
                if f.endswith(".ts") or f.endswith(".svelte"):
                    files.append(os.path.relpath(os.path.join(d, f), root).replace(os.sep, "/"))
    for rel in sorted(files):
        if is_skipped(rel):
            continue
        with open(os.path.join(root, rel), encoding="utf-8") as f:
            text = f.read()
        for n, code in code_lines(text):
            if len(set(QUOTED.findall(code))) >= 2:
                out.setdefault(("narrow", rel), []).append(n)
            elif len(set(KEYED.findall(code))) >= 3:
                out.setdefault(("words", rel), []).append(n)
            elif LETTERS.search(code) and LETTER_CONTEXT.search(code):
                out.setdefault(("letters", rel), []).append(n)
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
        "# LN1 private band lists (scripts/audit-band-lists.py). It may only shrink.",
        "# kind  file  sites. Read the lens from the view controls (viewOptions) and the one list",
        "# (view-lenses.json), then run `python3 scripts/audit-band-lists.py --shrink`. Never add a line.",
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
        print("private band lists:", total(now))
        return 0
    if mode == "list":
        for (k, path), lines in sorted(found.items()):
            print(f"{k} {path}: lines {', '.join(map(str, lines))}")
        print("private band lists:", total(now))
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
                print(f"NEW BAND LIST {kind} {path}: {n} sites, ledger {was}", file=sys.stderr)
            print("refused: --shrink never raises a count. Read the lens from the view controls instead.", file=sys.stderr)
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
                f"NEW BAND LIST {kind} {path}: {n} sites (lines {lines}), ledger allows {l}. "
                "One list of lenses: read the lens a view draws from the view controls (viewOptions) "
                "and the bands from the one list (view-lenses.json, the sheet's Bands table)."
            )
        elif n < l:
            bad.append(
                f"MOVED {kind} {path}: {n} sites left, ledger says {l}. "
                "Good: run `python3 scripts/audit-band-lists.py --shrink` and commit the ledger."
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
    print("private band lists:", total(now))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
