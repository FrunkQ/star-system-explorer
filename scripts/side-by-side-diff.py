#!/usr/bin/env python3
"""Side-by-side diff (CB3; Alex 17 Dec 2026: code blocks change only in a PR
or a fork, "plus side-by-side"). Compares two builds' answers to the same
requests, as `sse ask` prints them (one JSON response per line), and reports
what moved in words a reviewer reads: each number that changed with its old
and new value and its relative change, each other value that changed, and
answers that appeared or went.

Usage:
  scripts/side-by-side-diff.py BASE.jsonl HEAD.jsonl [--name NAME] [--top N]

Prints Markdown. Exit 0 whether or not anything moved (a report, not a gate);
2 if it could not run. Deterministic: no build, no clock.
"""
import json
import re
import sys


def walk(a, b, path, out):
    """Every difference between a and b, as (path, kind, old, new)."""
    if isinstance(a, dict) and isinstance(b, dict):
        for k in sorted(set(a) | set(b)):
            p = f"{path}.{k}" if path else k
            if k not in a:
                out.append((p, "added", None, b[k]))
            elif k not in b:
                out.append((p, "removed", a[k], None))
            else:
                walk(a[k], b[k], p, out)
        return
    if isinstance(a, list) and isinstance(b, list):
        for i in range(max(len(a), len(b))):
            p = f"{path}[{i}]"
            if i >= len(a):
                out.append((p, "added", None, b[i]))
            elif i >= len(b):
                out.append((p, "removed", a[i], None))
            else:
                walk(a[i], b[i], p, out)
        return
    num = (int, float)
    if isinstance(a, num) and isinstance(b, num) and not isinstance(a, bool) and not isinstance(b, bool):
        if a != b:
            out.append((path, "number", a, b))
        return
    if a != b:
        out.append((path, "value", a, b))


def rel(a, b):
    """Relative change of a number, |b - a| / max(|a|, |b|); 0 when both are 0."""
    m = max(abs(a), abs(b))
    return abs(b - a) / m if m else 0.0


def short(v, n=60):
    s = json.dumps(v, sort_keys=True, ensure_ascii=False)
    return s if len(s) <= n else s[: n - 1] + "…"


def compare(base_lines, head_lines):
    """[(index, op, diffs)] for each response that differs."""
    out = []
    for i in range(max(len(base_lines), len(head_lines))):
        a = json.loads(base_lines[i]) if i < len(base_lines) else None
        b = json.loads(head_lines[i]) if i < len(head_lines) else None
        op = (b or a or {}).get("type", "?") if isinstance(b or a, dict) else "?"
        if a is None:
            out.append((i, op, [("", "added", None, b)]))
        elif b is None:
            out.append((i, op, [("", "removed", a, None)]))
        else:
            d = []
            walk(a, b, "", d)
            if d:
                out.append((i, op, d))
    return out


def report(name, base_lines, head_lines, top=20):
    moved = compare(base_lines, head_lines)
    lines = [f"## {name}", ""]
    n = max(len(base_lines), len(head_lines))
    if not moved:
        lines.append(f"All {n} answers are the same.")
        return "\n".join(lines) + "\n", 0
    nums = [(rel(o, w), i, op, p, o, w) for i, op, d in moved for p, k, o, w in d if k == "number"]
    nums.sort(key=lambda x: (-x[0], x[1], x[3]))
    others = [(i, op, p, k, o, w) for i, op, d in moved for p, k, o, w in d if k != "number"]
    lines.append(
        f"{len(moved)} of {n} answers moved: {len(nums)} numbers changed, {len(others)} other values changed, appeared or went."
    )
    if nums:
        # By field, list positions folded (`built[].dir[]`): a list that
        # reordered moves every entry, and one line says so.
        by = {}
        for r, i, op, p, o, w in nums:
            key = (op, re.sub(r"\[\d+\]", "[]", p))
            c, m = by.get(key, (0, 0.0))
            by[key] = (c + 1, max(m, r))
        grouped = sorted(by.items(), key=lambda kv: (-kv[1][1], -kv[1][0], kv[0]))
        lines += ["", f"By field (of {len(grouped)}):", "", "| answer type | field | numbers moved | largest change |", "|---|---|---|---|"]
        for (op, f), (c, m) in grouped[:top]:
            lines.append(f"| {op} | `{f}` | {c} | {100 * m:.3g} % |")
        lines += ["", f"Largest number changes (of {len(nums)}):", "", "| answer | field | base | head | change |", "|---|---|---|---|---|"]
        for r, i, op, p, o, w in nums[:top]:
            lines.append(f"| {i} {op} | `{p}` | {o!r} | {w!r} | {100 * r:.3g} % |")
    if others:
        lines += ["", f"Other changes (first {min(top, len(others))} of {len(others)}):", "", "| answer | field | what | base | head |", "|---|---|---|---|---|"]
        for i, op, p, k, o, w in others[:top]:
            lines.append(f"| {i} {op} | `{p or '(whole answer)'}` | {k} | {short(o)} | {short(w)} |")
    return "\n".join(lines) + "\n", len(moved)


def main(argv):
    args = argv[1:]
    name, top, files = None, 20, []
    i = 0
    while i < len(args):
        if args[i] in ("--name", "--top") and i + 1 < len(args):
            if args[i] == "--name":
                name = args[i + 1]
            else:
                top = int(args[i + 1])
            i += 2
        else:
            files.append(args[i])
            i += 1
    if len(files) != 2:
        print(__doc__, file=sys.stderr)
        return 2
    try:
        base, head = (open(f, encoding="utf-8").read().splitlines() for f in files)
        text, _ = report(name or files[1], [l for l in base if l.strip()], [l for l in head if l.strip()], top)
    except (OSError, ValueError) as e:
        print(f"cannot compare: {e}", file=sys.stderr)
        return 2
    sys.stdout.write(text)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
