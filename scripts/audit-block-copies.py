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

Unnamed copies (RB8): the pairs above are only copies that name their block.
`--unnamed` looks for the ones that do not, and for a second Rust writing of
a block that does run, by two signs: a function called what a block is called
(`shell_radius_m` and `sse.nebula.shell_radius`; a unit on the end is
dropped), or a function holding a block's rare numbers (two of three digits
or more, or one of four). Such a function is only a suspect: each one read and
found innocent is listed with why in `handover/packages/block-lookalikes.txt`,
and `--unnamed` fails on a suspect not listed there and on a line there that
no longer matches anything.

Blind spots, said plainly: an unnamed copy with a name of its own and no rare
number is still not seen (a Kepler period called something else), and neither
is maths in TypeScript or a shader (the far light bend, found by hand).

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
  scripts/audit-block-copies.py --unnamed        suspects that name no block:
                                                 fails on one not reviewed
  --lookalikes FILE  the reviewed suspects (default handover/packages/block-lookalikes.txt)
  --ledger FILE   the ledger (default handover/packages/block-copies.txt)
  --root DIR      scan DIR instead of the repo (tests)

To convert a copy: call the block through `sse_physics::run(id, inputs)`
(or a flow), delete the Rust maths and its equality test, then `--shrink`.
Exit codes: 0 pass, 1 fail, 2 could not run. Textual: no build, deterministic.
"""
import collections
import glob
import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LEDGER = os.path.join("handover", "packages", "block-copies.txt")
LOOKALIKES = os.path.join("handover", "packages", "block-lookalikes.txt")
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
    # RB8: a code block built as a loop over this block (sse-atoms/src/loops.rs).
    "build_loop",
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


FN = re.compile(r"^\s*(?:pub(?:\([^)]*\))?\s+)?(?:const\s+)?(?:unsafe\s+)?fn\s+(\w+)")
NUMBER = re.compile(r"(?<![\w.])(\d[\d_]*\.?\d*(?:e[+-]?\d+)?)(?:_?f64)?(?![\w.])", re.I)
# The crates that work the blocks themselves, not physics.
MACHINERY = {"sse-core", "sse-formula", "sse-flow", "sse-logic"}
# Numbers every law may use: units, reference states, round figures.
COMMON = {365.25, 273.15, 298.15, 86400.0, 149597870700.0, 9.81, 1.4142}
# Units and small words a function's name may end with.
ENDINGS = set("m k w pa s kg au km msun gyr yr kms m2 m3 bar at of for the block".split())


def digits(x):
    return len(f"{x:.12e}".split("e")[0].replace(".", "").rstrip("0"))


def rare(values):
    """The numbers of three digits or more, to six figures."""
    out = set()
    for v in values:
        try:
            v = abs(float(str(v).replace("_", "")))
        except ValueError:
            continue
        if v and digits(v) >= 3:
            out.add(float(f"{v:.6g}"))
    return out - COMMON


def stem(name):
    parts = name.split("_")
    while len(parts) > 1 and parts[-1] in ENDINGS:
        parts.pop()
    return "_".join(parts)


def functions(text):
    """(name, line, body) of each function outside tests, comments and the
    text inside quotes dropped from the numbers' view later."""
    lines = list(lines_outside_tests(text))
    i = 0
    while i < len(lines):
        m = FN.match(lines[i][1])
        if not m:
            i += 1
            continue
        depth, opened, j, body = 0, False, i, []
        while j < len(lines):
            q = lines[j][1].split("//")[0]
            body.append(q)
            depth += q.count("{") - q.count("}")
            opened = opened or "{" in q
            if (opened and depth <= 0) or (not opened and q.rstrip().endswith(";")):
                break
            j += 1
        yield m.group(1), lines[i][0], "\n".join(body)
        i = j + 1


def unnamed(root):
    """[(path, line, function, block, sign)] for every function that looks like
    a formula block it does not name."""
    numbers = {}
    for f in sorted(glob.glob(os.path.join(root, "packs", "*", "formulas", "*.json"))):
        with open(f, encoding="utf-8") as fh:
            for a in json.load(fh).get("atoms", []):
                found = rare(NUMBER.findall((a.get("equation") or {}).get("formula", "")))
                found |= rare(m.get("value") for m in (a.get("models") or {}).values())
                found |= rare(p.get("default") for p in a.get("params") or [])
                numbers[a["id"]] = found
    seen = collections.Counter(x for n in numbers.values() for x in n)
    by_name = collections.defaultdict(list)
    for b in numbers:
        by_name[stem(b.split(".")[-1])].append(b)
    files, consts = [], collections.defaultdict(dict)
    for path in sorted(glob.glob(os.path.join(root, "crates", "**", "*.rs"), recursive=True)):
        rel = os.path.relpath(path, root).replace(os.sep, "/")
        crate = rel.split("/")[1]
        if is_test_file(rel) or crate in MACHINERY or rel in SKIP:
            continue
        with open(path, encoding="utf-8") as fh:
            text = fh.read()
        files.append((rel, crate, text))
        for m in re.finditer(r"const\s+([A-Z][A-Z0-9_]+)\s*:\s*[^=]+=\s*([^;]+);", text):
            consts[crate][m.group(1)] = rare(NUMBER.findall(re.sub(r'"[^"]*"', "", m.group(2))))
    out = []
    for rel, crate, text in files:
        for name, line, body in functions(text):
            have = rare(NUMBER.findall(re.sub(r'"[^"]*"', "", body)))
            for c in sorted(set(re.findall(r"\b[A-Z][A-Z0-9_]{2,}\b", body))):
                have |= consts[crate].get(c, set())
            same = set(by_name.get(stem(name), []))
            for b in sorted(numbers):
                if f'"{b}"' in body:
                    continue
                shared = numbers[b] & have
                if b in same:
                    out.append((rel, line, name, b, "same name"))
                elif len(shared) >= 2 or any(digits(x) >= 4 and seen[x] <= 3 for x in shared):
                    out.append((rel, line, name, b, "numbers " + ", ".join(f"{x:g}" for x in sorted(shared))))
    return out


def check_unnamed(root, path):
    """0 when every suspect has been read (its line in `path` says why it is
    no copy) and every line there still matches one."""
    try:
        with open(path, encoding="utf-8") as f:
            text = f.read()
    except OSError as e:
        print(f"cannot read the reviewed suspects: {e}", file=sys.stderr)
        return 2
    reviewed = {}
    for line in text.split("\n"):
        if not line.strip() or line.startswith("#"):
            continue
        parts = line.split(None, 2)
        if len(parts) != 3 or "::" not in parts[0]:
            print(f"bad line (path::function block why): {line!r}", file=sys.stderr)
            return 2
        reviewed[(parts[0], parts[1])] = parts[2]
    used, bad = set(), []
    suspects = unnamed(root)
    for rel, line, name, b, sign in suspects:
        keys = [(f"{rel}::{name}", b), (f"{rel}::*", "*")]
        hit = [k for k in keys if k in reviewed]
        used.update(hit)
        if not hit:
            bad.append(
                f"UNNAMED COPY? {rel}:{line} fn {name} looks like {b} ({sign}) and never names it. If it works the "
                "same thing out, run the block through sse_physics::run instead. If not, add "
                f"`{rel}::{name} {b} <why>` to {os.path.relpath(path, root)}."
            )
    for k in sorted(set(reviewed) - used):
        bad.append(f"STALE {k[0]} {k[1]}: matches no suspect any more; take the line out of {os.path.relpath(path, root)}.")
    for x in bad:
        print(x, file=sys.stderr)
    print(f"look-alikes: {len(suspects)} suspects, {len(reviewed)} lines reviewed")
    return 1 if bad else 0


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
    lookalikes = LOOKALIKES
    i = 0
    while i < len(args):
        a = args[i]
        if a in ("--root", "--ledger", "--base", "--lookalikes"):
            if i + 1 >= len(args):
                print(f"{a} needs a value", file=sys.stderr)
                return 2
            v = args[i + 1]
            if a == "--root":
                root = v
            elif a == "--ledger":
                ledger = v
            elif a == "--lookalikes":
                lookalikes = v
            else:
                base = v
            i += 2
            continue
        if a in ("--list", "--check", "--shrink", "--write-ledger", "--unnamed"):
            mode = a[2:]
        else:
            print(f"unknown argument {a}", file=sys.stderr)
            return 2
        i += 1
    if mode == "unnamed":
        return check_unnamed(root, os.path.join(root, lookalikes))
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
