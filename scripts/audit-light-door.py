#!/usr/bin/env python3
"""LD1: the light door's ledger (megastructures design, section 10.1).

Standing rule (Alex, 29 Nov 2026): no new code works out light at a place
for itself. It asks the light door (`crates/sse-light-door`), so that what
sits in the light's path (a swarm, a sunshade) or adds light (ringshine,
planetshine, a mirror) is one entry there and every reader sees it.

This scan counts the places that still work starlight out for themselves, so
the count can be kept from growing while each area's thread moves its own
sites to the door as it next touches that code. Textual on purpose: no build
needed, runs in a second, deterministic (files and sites are sorted).

What counts as a site, per line of code outside tests and comments:

  sphere    light spread over a sphere, `4.0 * PI * d * d` (any path to PI),
            with a word for light (luminosity, flux, insolation, L_SUN ...)
            on the line or the three lines before it
  ratio     light scaled by the inverse square of a distance in au,
            `(AU / r) * (AU / r)`, or `/ (d * d)`, with a word for light on
            the line
  block     the spreading block `sse.climate.insolation` run outside the door

Not scanned: test files (`*_tests.rs`, `tests.rs`, `tests/`, `test/`,
`benches/`, `examples/`) and inline `#[cfg(test)] mod ... { }` blocks; the
door itself (`crates/sse-light-door/`); the blocks' own home (`sse-atoms`,
whose formulas are the physics the door runs).

Usage:
  scripts/audit-light-door.py                  print the total
  scripts/audit-light-door.py --list           every site, by file and line
  scripts/audit-light-door.py --check [--base REF]
                                               the ledger must equal the scan
                                               (a new site fails; a moved site
                                               whose line is still in the ledger
                                               fails too), and with --base no
                                               ledger line may be higher than
                                               at REF (a git ref)
  scripts/audit-light-door.py --shrink         rewrite the ledger to today's
                                               counts; refuses if any count
                                               would rise
  scripts/audit-light-door.py --write-ledger   write the ledger from scratch
                                               (once, LD1; never to take in a
                                               new site)
  --ledger FILE   the ledger (default handover/packages/LD-light-sites.txt)
  --root DIR      scan DIR instead of the repo (tests)

Exit codes: 0 pass, 1 fail, 2 could not run.
"""
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LEDGER = os.path.join("handover", "packages", "LD-light-sites.txt")
KINDS = ["sphere", "ratio", "block"]

SKIP_PATHS = [
    "crates/sse-light-door/",
    "crates/sse-atoms/",
]

LIGHT = re.compile(
    r"(?i)\b(lum|lum_w|l_w|luminosity\w*|l_sun\w*|l_lsun|lit_by|visible_w|power_between"
    r"|spectral_luminosity\w*|l_at|l_rest|host_l|s_sun|insolation\w*|flux\w*|starlight\w*|irradiance\w*)\b"
)
# A term repeated: `d`, `o.distance_m`, `(c.a_au * AU)`.
TERM = r"(\([^()]*\)|[\w.]+)"
SPHERE = re.compile(r"4\.0 \* (?:\w+::)*PI \* " + TERM + r" \* \1\b(?! \* \1\b)")
RATIO = re.compile(r"\(AU / (\w+)\) \* \(AU / \1\)|/ \(" + TERM + r" \* \2\)")
BLOCK = re.compile(r"\b(run|block|eval|run_block|atom)\(\s*\"sse\.climate\.insolation\"")

# Exact exceptions: (path, the line's code, why). Each matches a pattern but
# is not light arriving at a place.
EXCEPTIONS = [
    (
        "crates/sse-surface/src/starlight.rs",
        'block("sse.climate.insolation", &[l_sun, AU])?;',
        "asks whether the block is in force at all, before any light is worked out",
    ),
    (
        "crates/sse-physics/src/warmth.rs",
        'first(crate::run("sse.climate.insolation", &[l_w, d_m]))',
        "the law in force handed to the door (sse-surface's law_in_force asks this one)",
    ),
    (
        "crates/sse-hazard/src/lib.rs",
        'let law = |l: f64, d: f64| match run("sse.climate.insolation", &[l, d], &[]) {',
        "the law in force handed to the door",
    ),
    (
        "crates/sse-surface/src/giant_field.rs",
        "let flux = light.luminosity_lsun * sse_core::sheet::L_SUN / (4.0 * m::PI * rt * rt);",
        "a giant's own light leaving its own surface, not light arriving from elsewhere",
    ),
    (
        "crates/sse-place/src/model.rs",
        "const I_EARTH: f64 = L_SUN / (4.0 * m::PI * AU * AU); // not-sheet: worked out from L_sun and au",
        "a unit: the Sun's light at 1 au, that the model's fits are written in",
    ),
    (
        "crates/sse-sky/src/glow.rs",
        "let f10 = l_at(limit.effective_m) / (4.0 * m::PI * d10 * d10);",
        "an absolute magnitude, which is defined at 10 parsecs",
    ),
    (
        "crates/sse-kernel/src/galaxies.rs",
        "|lam| l_rest(lam) / (4.0 * m::PI * ten * ten),",
        "an absolute magnitude, which is defined at 10 parsecs",
    ),
    (
        "crates/sse-nav/src/hazards.rs",
        "let k = lum * (AU / r) * (AU / r);",
        "solar storms' particles by distance, not light",
    ),
]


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


def code_lines(text):
    """(line number, line) outside inline #[cfg(test)] modules and comments."""
    lines = text.split("\n")
    i = 0
    while i < len(lines):
        line = lines[i]
        if line.strip() == "#[cfg(test)]":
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
        if not line.lstrip().startswith("//"):
            yield i + 1, line
        i += 1


def scan(root):
    """{(kind, path): [line numbers]}."""
    out = {}
    files = []
    for d, dirs, fs in os.walk(os.path.join(root, "crates")):
        dirs[:] = sorted(x for x in dirs if x != "target")
        for f in sorted(fs):
            if f.endswith(".rs"):
                files.append(os.path.relpath(os.path.join(d, f), root).replace(os.sep, "/"))
    for rel in sorted(files):
        if is_test_file(rel) or any(rel.startswith(s) for s in SKIP_PATHS):
            continue
        with open(os.path.join(root, rel), encoding="utf-8") as f:
            text = f.read()
        recent = []
        for n, line in code_lines(text):
            code = line.split("//")[0] if "//" in line and '"' not in line else line
            near = " ".join(recent[-3:] + [code])
            recent.append(code)
            if any(rel == p and line.strip() == c for p, c, _ in EXCEPTIONS):
                continue
            if BLOCK.search(code):
                out.setdefault(("block", rel), []).append(n)
            elif SPHERE.search(code) and LIGHT.search(near):
                out.setdefault(("sphere", rel), []).append(n)
            elif RATIO.search(code) and LIGHT.search(code):
                out.setdefault(("ratio", rel), []).append(n)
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
        "# LD1 light-door ledger (scripts/audit-light-door.py). It may only shrink.",
        "# kind  file  sites. Move a file's sites to the light door (crates/sse-light-door),",
        "# then run `python3 scripts/audit-light-door.py --shrink`. Never add a line.",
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
        print("light worked out outside the door:", total(now))
        return 0
    if mode == "list":
        for (k, path), lines in sorted(found.items()):
            print(f"{k} {path}: lines {', '.join(map(str, lines))}")
        print("light worked out outside the door:", total(now))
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
                print(f"NEW LIGHT SITE {kind} {path}: {n} sites, ledger {was}", file=sys.stderr)
            print("refused: --shrink never raises a count. Ask the light door instead.", file=sys.stderr)
            return 1
        with open(ledger_path, "w", encoding="utf-8", newline="\n") as f:
            f.write(ledger_text(now))
        print("ledger shrunk:", total(now))
        return 0

    # --check
    bad = []
    for key in sorted(set(now) | set(led)):
        n, l = now.get(key, 0), led.get(key, 0)
        kind, path = key
        if n > l:
            lines = ", ".join(map(str, found.get(key, [])))
            bad.append(
                f"NEW LIGHT SITE {kind} {path}: {n} sites (lines {lines}), ledger allows {l}. "
                "No new code works out light at a place for itself: ask the light door "
                "(crates/sse-light-door) instead."
            )
        elif n < l:
            bad.append(
                f"MOVED {kind} {path}: {n} sites left, ledger says {l}. "
                "Good: run `python3 scripts/audit-light-door.py --shrink` and commit the ledger."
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
            was = read_ledger_text(text)
        except subprocess.CalledProcessError:
            was = None  # no ledger at the base yet: this change starts it
        except ValueError as e:
            print(f"cannot read the base ledger: {e}", file=sys.stderr)
            return 2
        if was is not None:
            for key, l in sorted(led.items()):
                if l > was.get(key, 0):
                    bad.append(
                        f"LEDGER GREW {key[0]} {key[1]}: {l}, was {was.get(key, 0)} at {base}. "
                        "The ledger may only shrink."
                    )
    for b in bad:
        print(b, file=sys.stderr)
    if bad:
        return 1
    print("light worked out outside the door:", total(now))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
