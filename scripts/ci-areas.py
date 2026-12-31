#!/usr/bin/env python3
"""Which CI jobs a pull request needs, from the files it changes (Alex, 30 Dec 2026: "for most a localised check").

    python3 scripts/ci-areas.py BASE HEAD     prints rust=, dates= and web= for $GITHUB_OUTPUT, reasons on stderr

  rust   the Linux Rust job (every crate's tests, the pack checks, the generated types)
  dates  the one Rust ledger that counts files under packages/, when the Rust job itself is not needed
  web    the kernel build and every job that tests it in Node or a browser

The files are the pull request's own: the difference from where its branch left main (`BASE...HEAD`). Until 30 Dec it
was the difference from main's tip, so a branch behind main was charged with main's own newer changes.

The rule is "everything, unless the file is known not to matter": a path no line below names runs every job. What the Rust
tests read outside crates/ is not a list kept by hand. It is read out of the Rust sources and the Rust job in ci.yml each
time: a file they name in a string, a file in a directory they name, and a script they name or one of those scripts names.
"""
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CI = ".github/workflows/ci.yml"
# In ci.yml, a line that names a browser test, its comment or a list of them: a thread adding its own test, no more.
TEST_LINE = re.compile(r"^\s*(#.*|- run: (SSE_SHOTS=\S+ )?node tests/ui/[\w-]+\.e2e\.mjs( [\w./-]+)*|tests: [\w -]+)?\s*$")
WEB = re.compile(r"(packages|tests/ui|tests/harness|worker)/|(package(-lock)?\.json|tsconfig[\w.]*\.json|wrangler\.jsonc)$")
DOCS = re.compile(r"(docs|handover)/|.*\.md$")
PATH = re.compile(r"(?:packages|handover|docs|scripts|worker)/[\w./-]+")


def tree_text(root):
    """Every string in the Rust sources, build scripts and cargo settings, and the Rust job of ci.yml."""
    out = []
    for folder in ("crates", ".cargo"):
        for d, dirs, files in os.walk(os.path.join(root, folder)):
            dirs[:] = [x for x in dirs if x != "target"]
            for f in files:
                if f.endswith((".rs", ".toml")):
                    with open(os.path.join(d, f), encoding="utf-8") as h:
                        for line in h:
                            if not line.lstrip().startswith("//"):
                                out += re.findall(r'"([^"\n]*)"', line)
    with open(os.path.join(root, CI), encoding="utf-8") as h:
        job = re.search(r"^  rust:\n(.*?)(?=^  \w[\w-]*:\n|\Z)", h.read(), re.M | re.S)
    if not job:
        raise SystemExit("ci-areas: ci.yml has no `rust:` job to read")
    return "\n".join(out + [line for line in job[1].split("\n") if not line.lstrip().startswith("#")])


def rust_reads(root):
    """The paths outside crates/ that the Rust job reads: files, and directories (kept without a closing slash)."""
    named = {p.rstrip("/.") for p in PATH.findall(tree_text(root))}
    named = {p for p in named if p.count("/") >= 1}
    scripts = {}
    for d, _, files in os.walk(os.path.join(root, "scripts")):
        for f in files:
            if f.endswith((".py", ".mjs", ".sh", ".js")):
                p = os.path.join(d, f)
                with open(p, encoding="utf-8") as h:
                    text = "\n".join(x for x in h.read().split("\n") if not x.lstrip().startswith(("#", "//", "*")))
                    scripts[os.path.relpath(p, root).replace(os.sep, "/")] = text
    todo = [p for p in named if p in scripts]
    while todo:
        text = scripts[todo.pop()]
        for p in scripts:
            name = p.rsplit("/", 1)[1]
            stem = name.rsplit(".", 1)[0]
            used = name in text or re.search(rf"^\s*(import|from) {re.escape(stem)}\b", text, re.M)
            if p not in named and used:
                named.add(p)
                todo.append(p)
        named |= {p for p in PATH.findall(text) if p.startswith("scripts/") and p not in scripts and os.path.isfile(os.path.join(root, p))}
    return named


def under(path, named):
    parts = path.split("/")
    return any("/".join(parts[:n]) in named for n in range(2, len(parts) + 1))


def areas(files, reads, ci_lines=None):
    """(rust, dates, web, reasons). `ci_lines` is what changed in ci.yml, needed only when it is among the files."""
    rust, dates, web, why = False, False, False, []
    for f in files:
        if f == CI and ci_lines is not None and all(TEST_LINE.match(x) for x in ci_lines):
            web = True
        elif under(f, reads):
            rust = web = True
            why.append(f"rust: {f} (the Rust job reads it)")
        elif WEB.match(f):
            web = True
            dates = dates or f.startswith("packages/")
        elif DOCS.match(f):
            pass
        elif f.startswith("scripts/"):
            web = True
        else:
            rust = web = True
            why.append(f"rust: {f}")
    return rust, dates and not rust, web, why


def git(*args):
    return subprocess.run(["git", *args], capture_output=True, text=True, check=True, cwd=ROOT).stdout


def main():
    base, head = sys.argv[1:3]
    span = f"{base}...{head}"
    # Both names of a moved file: what it was may matter as much as what it is.
    files = [f for f in git("diff", "--name-only", "--no-renames", "-z", span).split("\0") if f]
    ci_lines = None
    if CI in files:
        diff = git("diff", "--unified=0", span, "--", CI).split("\n")
        ci_lines = [x[1:] for x in diff if re.match(r"[+-](?!\+\+ |-- )", x)]
    rust, dates, web, why = areas(files, rust_reads(ROOT), ci_lines)
    print(f"{len(files)} files changed since the branch left main", *why[:20], sep="\n", file=sys.stderr)
    for name, on in (("rust", rust), ("dates", dates), ("web", web)):
        print(f"{name}={'true' if on else 'false'}")


if __name__ == "__main__":
    main()
