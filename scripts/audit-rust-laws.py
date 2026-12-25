#!/usr/bin/env python3
"""Rust laws ledger (thread "Move hard-coded physics into editable blocks",
15 Dec 2026; Alex's yes to question 2 of
`sse4/designs/SSE4-physics-debt-and-repeat-blocks.md`, 23:18 UTC).

All physics lives in editable blocks. A *Rust law* is a non-test Rust function
that does physics maths (`m::exp`, `ln`, `pow`, `sqrt`, `sin` and the rest of
`sse_core::math`) and runs no block. An edit in the block editor never reaches
one. Between 7 and 15 Dec about 59 of them were added while only 15 blocks
were, so this ledger stops the growth: it lists every Rust law, and it may
only shrink.

A new function that does maths must be one of:
- a block (a formula in `packs/*/formulas/*.json`) that the code runs through
  `sse_physics::run`, a held law (`sse_physics::law`, then `.run1` or
  `.run_into`), a flow or a repeat box; or
- plumbing, marked with a line `// plumbing: <why>` in the comment just above
  its `fn` (a note inside covers nothing: it may speak of one closure only): geometry, grids and their neighbours, noise, orbits by Kepler or
  n-body, a solver's stepping, unit changes. Physics laws with a citation
  are never plumbing; a reviewer reads every new mark; or
- inside a code block (CB2; Alex 17 Dec 2026: per-step laws stay kernel
  code, shown in the chain as code blocks, changed only in a PR or a fork),
  marked `// code block: <id>`. It counts as paid only if <id> is a
  registered code block: a Rust atom of sse-atoms (`id: "sse...."`) or a
  stage in a file that declares `BlockClass::Code` (`stage("sse....."`).
  A mark naming any other id is an error.

An **owed** line lets a law written before the gate merge while it waits for
the package that moves it: `path::function owed RB2 2026-12-15`. Only the
coordinator grants one, for named functions on a branch that predates the
gate (15 Dec 2026: the east-west climate branch, owed to RB2). Against the
base, an owed line may be new; every other line may not.

Ledger keys are `path::function` (a second function of the same name in a
file is `name#2`). Renaming a law inside its file is allowed: per file, the
count may not grow, and a new name is accepted only in place of one gone.

Not scanned: test files and inline `#[cfg(test)]` modules (the same filter as
`audit-block-copies.py`), and the crates that are the block machinery and the
pinned maths themselves: sse-core, sse-formula, sse-flow, sse-logic.

Usage:
  scripts/audit-rust-laws.py                  print the total
  scripts/audit-rust-laws.py --list           every law with its line
  scripts/audit-rust-laws.py --check [--base REF]
                                              the ledger must equal the scan;
                                              with --base no file's count may
                                              grow since REF (a git ref)
  scripts/audit-rust-laws.py --shrink         rewrite the ledger after
                                              converting laws; refuses growth
  scripts/audit-rust-laws.py --write-ledger   write it from scratch (once)
  --ledger FILE   the ledger (default handover/packages/rust-laws.txt)
  --root DIR      scan DIR instead of the repo (tests)

Exit codes: 0 pass, 1 fail, 2 could not run. Textual: no build, deterministic.
"""
import collections
import glob
import importlib.util
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LEDGER = os.path.join("handover", "packages", "rust-laws.txt")
MACHINERY = {"sse-core", "sse-formula", "sse-flow", "sse-logic"}
HEADER = (
    "# Rust laws ledger (scripts/audit-rust-laws.py). It may only shrink.\n"
    "# path::function: physics maths in Rust that runs no block. Move the law into a block and run it\n"
    "# through sse_physics (or mark true plumbing `// plumbing: <why>`), then `audit-rust-laws.py --shrink`.\n"
)

_spec = importlib.util.spec_from_file_location(
    "audit_block_copies", os.path.join(os.path.dirname(os.path.abspath(__file__)), "audit-block-copies.py")
)
_abc = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_abc)
is_test_file = _abc.is_test_file
lines_outside_tests = _abc.lines_outside_tests

MATH = re.compile(
    r"\b(?:m|math)::(?:exp|expm1|ln|ln_1p|log10|log2|log1p|pow|powf|powi|sqrt|cbrt|sin|cos|tan|asin|acos|atan|"
    r"atan2|sinh|cosh|tanh|hypot|erf|erfc)\s*\("
)
_RUNNER = "|".join(sorted(_abc.RUNNERS, key=len, reverse=True))
# A block run: the block-copies runner form with a literal id or a const, or any
# call through the physics door, a held law, a flow or a repeat box.
RUNS = re.compile(
    r"(?:\b|::)(?:" + _RUNNER + r")\s*\(\s*(?:(?:&?[\w.]+|\"[^\"]*\")\s*,\s*)?"
    r"(?:\"sse\.[a-z0-9_]+\.[a-z0-9_]+\"|[A-Z][A-Z0-9_]{2,})"
    r"|sse_physics::|\bphysics::(?:run|block|law|warmth|repeat)\b|\brun_flow\s*\(|\.run1\s*\(|\.run_into\s*\(|\bRepeat::"
)
PLUMBING = re.compile(r"//[/!]?\s*plumbing:\s*\S")
CODE_MARK = re.compile(r"//[/!]?\s*code block:\s*(\S+)")
ATOM_ID = re.compile(r'\bid:\s*"(sse\.[a-z0-9_.]+)"')
STAGE_ID = re.compile(r'\bstage\(\s*"(sse\.[a-z0-9_.]+)"')
# Filled by scan(): the registered code blocks, and marks naming none.
CODE_IDS = set()
BAD_MARKS = []


def code_ids(root):
    """Ids of the registered code blocks: sse-atoms' Rust atoms and the
    stages of files that declare `BlockClass::Code`."""
    out = set()
    for path in sorted(glob.glob(os.path.join(root, "crates", "**", "*.rs"), recursive=True)):
        rel = os.path.relpath(path, root).replace(os.sep, "/")
        if is_test_file(rel):
            continue
        with open(path, encoding="utf-8") as fh:
            text = fh.read()
        if rel.startswith("crates/sse-atoms/"):
            out.update(ATOM_ID.findall(text))
        if "BlockClass::Code" in text:
            out.update(STAGE_ID.findall(text))
    return out
FN = re.compile(r"^\s*(?:pub(?:\([^)]*\))?\s+)?(?:const\s+)?(?:unsafe\s+)?fn\s+(\w+)")


def laws_in(text):
    """[(name, first line)] of the laws in one file's text."""
    lines = list(lines_outside_tests(text))
    out = []
    i = 0
    while i < len(lines):
        n, line = lines[i]
        m = FN.match(line)
        if not m:
            i += 1
            continue
        # The doc comment and attributes just above.
        doc = []
        k = i - 1
        while k >= 0 and lines[k][1].strip().startswith(("//", "#[")):
            doc.append(lines[k][1])
            k -= 1
        body = []
        depth = 0
        opened = False
        j = i
        while j < len(lines):
            s = lines[j][1]
            body.append(s)
            depth += s.count("{") - s.count("}")
            opened = opened or "{" in s
            if opened and depth <= 0:
                break
            if not opened and s.rstrip().endswith(";"):
                break  # a declaration with no body
            j += 1
        code = "\n".join(x for x in body if not x.strip().startswith("//"))
        marked = False
        for x in doc + body:
            cm = CODE_MARK.search(x)
            if cm:
                if cm.group(1) in CODE_IDS:
                    marked = True
                else:
                    BAD_MARKS.append(f"{m.group(1)} (line {n}): `// code block: {cm.group(1)}` names no registered code block")
        if (
            not marked
            and 
            opened
            and MATH.search(code)
            and not RUNS.search(code)
            and not any(PLUMBING.search(x) for x in doc)
        ):
            out.append((m.group(1), n))
        i = j + 1
    return out


def scan(root):
    """{key: (path, line)} for every Rust law."""
    found = {}
    CODE_IDS.clear()
    CODE_IDS.update(code_ids(root))
    BAD_MARKS.clear()
    for path in sorted(glob.glob(os.path.join(root, "crates", "**", "*.rs"), recursive=True)):
        rel = os.path.relpath(path, root).replace(os.sep, "/")
        parts = rel.split("/")
        if len(parts) < 2 or parts[1] in MACHINERY or is_test_file(rel):
            continue
        with open(path, encoding="utf-8") as fh:
            text = fh.read()
        seen = collections.Counter()
        for name, n in laws_in(text):
            seen[name] += 1
            key = f"{rel}::{name}" + (f"#{seen[name]}" if seen[name] > 1 else "")
            found[key] = n
    return found


OWED = re.compile(r"^owed (RB\d+[a-z]?) (\d{4}-\d\d-\d\d)$")


def read_ledger(text, owed=None):
    """The ledger's keys; `owed` (a dict) gets key -> "owed <package> <date>"."""
    out = set()
    for line in text.split("\n"):
        s = line.strip()
        if not s or s.startswith("#"):
            continue
        key, _, rest = s.partition(" ")
        if "::" not in key or (rest and not OWED.match(rest)):
            raise ValueError(f"bad ledger line: {line!r} (a key, or a key then `owed RBn YYYY-MM-DD`)")
        out.add(key)
        if rest and owed is not None:
            owed[key] = rest
    return out


def ledger_text(keys, owed=None):
    owed = owed or {}
    return HEADER + "".join(f"{k} {owed[k]}\n" if k in owed else f"{k}\n" for k in sorted(keys))


def path_of(key):
    return key.split("::")[0]


def grown(now, was):
    """Files whose count of laws grew, or that gained a name without losing one."""
    by_now = collections.defaultdict(set)
    by_was = collections.defaultdict(set)
    for k in now:
        by_now[path_of(k)].add(k)
    for k in was:
        by_was[path_of(k)].add(k)
    out = []
    for p in sorted(by_now):
        added = sorted(by_now[p] - by_was[p])
        removed = by_was[p] - by_now[p]
        if len(added) > len(removed):
            out.append((p, added[len(removed):] if removed else added))
    return out


def main(argv):
    args = argv[1:]
    root, ledger, base, mode = ROOT, None, None, "summary"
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
    now = set(found)

    if mode == "summary":
        print(f"rust laws: {len(now)}")
        return 0
    if mode == "list":
        for k in sorted(found):
            print(f"{k} (line {found[k]})")
        print(f"rust laws: {len(now)}")
        return 0
    if mode == "write-ledger":
        with open(ledger_path, "w", encoding="utf-8", newline="\n") as f:
            f.write(ledger_text(now))
        print(f"ledger written: {len(now)} laws")
        return 0
    owed = {}
    try:
        with open(ledger_path, encoding="utf-8") as f:
            led = read_ledger(f.read(), owed)
    except (OSError, ValueError) as e:
        print(f"cannot read the ledger: {e}", file=sys.stderr)
        return 2
    if mode == "shrink":
        g = grown(now, led)
        if g:
            for p, keys in g:
                for k in keys:
                    print(f"NEW LAW {k} (line {found[k]})", file=sys.stderr)
            print(
                "refused: --shrink never adds a law. Write it as a block and run it through sse_physics.",
                file=sys.stderr,
            )
            return 1
        with open(ledger_path, "w", encoding="utf-8", newline="\n") as f:
            f.write(ledger_text(now, owed))
        print(f"ledger shrunk: {len(now)} laws")
        return 0

    bad = [f"BAD MARK {x}" for x in BAD_MARKS]
    for p, keys in grown(now, led):
        for k in keys:
            bad.append(
                f"NEW LAW {k} (line {found[k]}): physics maths in Rust that runs no block, so an edit in the "
                "block editor never reaches it. Write the law as a formula block and run it through "
                "sse_physics (or a held law or repeat box). If it is truly plumbing (geometry, grids, noise, "
                "a solver's stepping), mark it `// plumbing: <why>`; if it is the working of a registered code block, "
                "mark it `// code block: <id>`."
            )
    if not bad and now != led:
        bad.append(
            f"LEDGER STALE: the scan finds {len(now)} laws, the ledger lists {len(led)}. Run "
            "`python3 scripts/audit-rust-laws.py --shrink` and commit the ledger."
        )
    if base:
        try:
            text = subprocess.run(
                ["git", "show", f"{base}:{ledger_rel}"],
                cwd=root,
                capture_output=True,
                text=True,
                check=True,
            ).stdout
            was = read_ledger(text)
        except subprocess.CalledProcessError:
            was = None  # no ledger at the base yet: this change starts it
        except ValueError as e:
            print(f"cannot read the base ledger: {e}", file=sys.stderr)
            return 2
        if was is not None:
            for p, keys in grown(led - set(owed), was):
                for k in keys:
                    bad.append(f"LEDGER GREW {k}: {p} has more laws than at {base}. The ledger may only shrink.")
    for x in bad:
        print(x, file=sys.stderr)
    if bad:
        return 1
    print(f"rust laws left: {len(now)}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
