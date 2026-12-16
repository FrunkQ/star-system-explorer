#!/usr/bin/env python3
"""Block copies ledger (equation blocks audit, 29 Nov 2026, ruling 1).

A physics block whose maths is a formula (`packs/*/formulas/*.json`) should be
the one place that maths is written: the kernel runs the block, so an edit to
the formula reaches the answer. A *copy* is Rust that works the same number
out itself and names the block only for its references, its "Why?" or a test
that holds the two equal. An edit to the formula never reaches a copy.

This scan lists every (block, file) pair where non-test Rust names a formula
block's id but no line of that file runs it. The ledger of pairs may only
shrink: a new block never ships with a copy (Alex, 29 Nov 21:29 UTC), and each
area converts its existing copies as it is next in that code.

Runs means the id (or a `const` holding it) is the first argument of a call
whose name is in RUNNERS: `run`, `run_block`, `block`, `memo`, `eval`,
`formula_atom`, `push` (the stability checks' helper), `law` and `held` (a block
held for a loop, RB0 and RB2) and the `sse_physics::` forms. A helper that runs a block under another name belongs in RUNNERS, with
the reason in its comment.

A pair counts only when no file runs the block at all: a file that merely
points at a block run elsewhere is not a copy.

Blind spots, said plainly: a copy that never names its block is not seen, and
neither is a second Rust writing of a block the kernel does run (the Roche
lobe, written three more times). Review catches those; the white dwarf, pair
and composition copies all name theirs.

Not scanned: test files (`*_tests.rs`, `tests.rs`, `tests/`, `test/`,
`benches/`, `examples/`) and inline `#[cfg(test)] mod ... { }` blocks; the
files that list blocks rather than compute them (`sse-atoms/src/formulas.rs`,
the formula loader; `sse-atoms/src/reach.rs`, each block's declared reach).
The Rust blocks of `handover/packages/ND3b-rust-atoms.txt` are not formulas
and have their own shrinking list.

Usage:
  scripts/audit-block-copies.py                  print the total
  scripts/audit-block-copies.py --list           every pair, with its lines
  scripts/audit-block-copies.py --check [--base REF]
                                                 the ledger must equal the
                                                 scan; with --base no pair may
                                                 be added since REF (a git ref)
  scripts/audit-block-copies.py --shrink         rewrite the ledger after
                                                 converting copies; refuses a
                                                 new pair
  scripts/audit-block-copies.py --write-ledger   write it from scratch (once)
  --ledger FILE   the ledger (default handover/packages/block-copies.txt)
  --root DIR      scan DIR instead of the repo (tests)

To convert a copy: call the block through `sse_physics::run(id, inputs)`
(or a flow), delete the Rust maths and its equality test, then `--shrink`.
Exit codes: 0 pass, 1 fail, 2 could not run. Textual: no build, deterministic.
"""
import glob
import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LEDGER = os.path.join("handover", "packages", "block-copies.txt")
SKIP = ["crates/sse-atoms/src/formulas.rs", "crates/sse-atoms/src/reach.rs"]
# Calls that run a block given its id as the first argument.
RUNNERS = [
    "run",
    "run_block",
    "block",
    "memo",
    "eval",
    "formula_atom",
    # sse-kernel/src/stability.rs: Checks::push(check, block, ...) runs `block`.
    "push",
    # RB0: sse_physics::law(id) holds the block in force for a loop.
    "law",
    # RB2: a stage's `held(id)` closure over sse_physics::law (cover.rs, ocean_cover.rs, ocean.rs).
    "held",
]
HEADER = (
    "# Block copies ledger (scripts/audit-block-copies.py). It may only shrink.\n"
    "# block id  file: Rust that works out a formula block's number itself. Convert it to\n"
    "# sse_physics::run, then `python3 scripts/audit-block-copies.py --shrink`. Never add a line.\n"
)


def is_test_file(rel):
    base = os.path.basename(rel)
    return (
        base == "tests.rs"
        or base.endswith("_tests.rs")
        or "/tests/" in rel
        or "/test/" in rel
        or "/benches/" in rel
        or "/examples/" in rel
    )


def lines_outside_tests(text):
    """(line number, line) outside inline #[cfg(test)] modules; comments kept,
    because a copy names its block in its doc comment."""
    lines = text.split("\n")
    i = 0
    while i < len(lines):
        if lines[i].strip() == "#[cfg(test)]":
            j = i + 1
            while j < len(lines) and not lines[j].strip():
                j += 1
            if j < len(lines) and re.match(r"\s*(pub\s+)?mod\s+\w+\s*\{", lines[j]):
                depth = 0
                k = j
                while k < len(lines):
                    depth += lines[k].count("{") - lines[k].count("}")
                    if depth <= 0:
                        break
                    k += 1
                i = k + 1
                continue
        yield i + 1, lines[i]
        i += 1


def formula_ids(root):
    ids = set()
    for f in sorted(glob.glob(os.path.join(root, "packs", "*", "formulas", "*.json"))):
        with open(f, encoding="utf-8") as fh:
            for a in json.load(fh).get("atoms", []):
                ids.add(a["id"])
    return ids


def scan(root):
    """{(id, path): [lines]} for every copy."""
    ids = formula_ids(root)
    mention = re.compile(r"(?<![\w.])(sse\.[a-z0-9_]+\.[a-z0-9_]+)(?![\w.])")
    runner = "|".join(sorted(RUNNERS, key=len, reverse=True))
    maybe = {}
    ran = set()
    for path in sorted(glob.glob(os.path.join(root, "crates", "**", "*.rs"), recursive=True)):
        rel = os.path.relpath(path, root).replace(os.sep, "/")
        if is_test_file(rel) or rel in SKIP:
            continue
        with open(path, encoding="utf-8") as fh:
            text = fh.read()
        named = {}
        body = []
        for n, line in lines_outside_tests(text):
            body.append(line)
            for m in mention.finditer(line):
                if m.group(1) in ids:
                    named.setdefault(m.group(1), []).append(n)
        if not named:
            continue
        code = "\n".join(body)
        for bid, lns in sorted(named.items()):
            q = re.escape(bid)
            consts = re.findall(r"const\s+([A-Z][A-Z0-9_]*)\s*:\s*&str\s*=\s*\"" + q + "\"", code)
            heads = ['"' + q + '"'] + [r"\b" + c + r"\b" for c in consts]
            call = re.compile(
                r"(?:\b|::)(?:" + runner + r")\s*\(\s*(?:(?:&?[\w.]+|" + '"[^"]*"' + r")\s*,\s*)?(?:" + "|".join(heads) + ")"
            )
            if call.search(code):
                ran.add(bid)
            else:
                maybe[(bid, rel)] = lns
    # A block some file runs is not a copy where another file only names it
    # (a pointer in a comment). A second Rust writing of a block that does run
    # is the duplicates blind spot: see the docstring.
    return {k: v for k, v in maybe.items() if k[0] not in ran}


def read_ledger(text):
    out = set()
    for line in text.split("\n"):
        s = line.strip()
        if not s or s.startswith("#"):
            continue
        parts = s.split()
        if len(parts) != 2:
            raise ValueError(f"bad ledger line: {line!r}")
        out.add((parts[0], parts[1]))
    return out


def ledger_text(pairs):
    return HEADER + "".join(f"{b} {p}\n" for b, p in sorted(pairs))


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
    blocks = len({b for b, _ in now})

    if mode == "summary":
        print(f"block copies: {len(now)} pairs, {blocks} blocks")
        return 0
    if mode == "list":
        for (b, p), lns in sorted(found.items()):
            print(f"{b} {p}: lines {', '.join(map(str, lns))}")
        print(f"block copies: {len(now)} pairs, {blocks} blocks")
        return 0
    if mode == "write-ledger":
        with open(ledger_path, "w", encoding="utf-8", newline="\n") as f:
            f.write(ledger_text(now))
        print(f"ledger written: {len(now)} pairs")
        return 0
    try:
        with open(ledger_path, encoding="utf-8") as f:
            led = read_ledger(f.read())
    except (OSError, ValueError) as e:
        print(f"cannot read the ledger: {e}", file=sys.stderr)
        return 2
    if mode == "shrink":
        new = sorted(now - led)
        if new:
            for b, p in new:
                print(f"NEW COPY {b} {p}", file=sys.stderr)
            print("refused: --shrink never adds a copy. Run the block through sse_physics::run.", file=sys.stderr)
            return 1
        with open(ledger_path, "w", encoding="utf-8", newline="\n") as f:
            f.write(ledger_text(now))
        print(f"ledger shrunk: {len(now)} pairs")
        return 0

    bad = []
    for b, p in sorted(now - led):
        lns = ", ".join(map(str, found[(b, p)]))
        bad.append(
            f"NEW COPY {b} in {p} (lines {lns}): this file names the block but works its number out in Rust. "
            "Run it through sse_physics::run (or a flow), so an edit to its formula reaches the answer. "
            "If a helper does run it, add the helper's name to RUNNERS in this script."
        )
    for b, p in sorted(led - now):
        bad.append(
            f"CONVERTED {b} in {p}: no longer a copy. Good: run `python3 scripts/audit-block-copies.py --shrink` "
            "and commit the ledger."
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
            for b, p in sorted(led - was):
                bad.append(f"LEDGER GREW {b} {p}: not in the ledger at {base}. The ledger may only shrink.")
    for x in bad:
        print(x, file=sys.stderr)
    if bad:
        return 1
    print(f"block copies left: {len(now)} pairs, {blocks} blocks")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
