#!/usr/bin/env python3
"""Tests for scripts/audit-block-copies.py (the block copies ledger).

Each case builds a small tree, so the check is seen to go red on a new copy,
red on a converted copy left in the ledger, red on a grown ledger, and green
once shrunk.
"""
import json
import os
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
AUDIT = os.path.join(HERE, "audit-block-copies.py")
LEDGER = "ledger.txt"


def run(root, *args):
    p = subprocess.run(
        [sys.executable, AUDIT, "--root", root, "--ledger", LEDGER, *args], capture_output=True, text=True
    )
    return p.returncode, p.stdout + p.stderr


def write(root, rel, text):
    path = os.path.join(root, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)


COPY = '//! Rust copy of `sse.x.area` (a test holds them equal).\npub fn area(r: f64) -> f64 { 3.0 * r * r }\n'
RUNS = 'pub fn area(r: f64) -> f64 { sse_physics::run("sse.x.area", &[r]).unwrap()[0] }\n'
VIA_CONST = 'const BLOCK: &str = "sse.x.area";\npub fn area(r: f64) -> f64 { run(BLOCK, &[r]).unwrap()[0] }\n'
POINTER = "// sse.x.area works this out (see a.rs).\n"


def main():
    fails = []

    def expect(cond, what, out=""):
        if not cond:
            fails.append(f"{what}\n{out}")

    with tempfile.TemporaryDirectory() as root:
        write(root, "packs/base-x/formulas/x.json", json.dumps({"atoms": [{"id": "sse.x.area"}]}))
        write(root, "crates/a/src/lib.rs", RUNS)
        write(root, LEDGER, "")
        code, out = run(root, "--check")
        expect(code == 0, "a block run through the door is not a copy", out)

        write(root, "crates/b/src/lib.rs", POINTER)
        code, out = run(root, "--check")
        expect(code == 0, "a pointer to a block run elsewhere is not a copy", out)

        write(root, "crates/a/src/lib.rs", COPY)
        code, out = run(root, "--check")
        expect(code == 1 and "NEW COPY sse.x.area in crates/a/src/lib.rs" in out, "a new copy goes red", out)
        code, out = run(root, "--shrink")
        expect(code == 1 and "refused" in out, "--shrink never adds a copy", out)

        write(root, "crates/a/src/lib_tests.rs", COPY)
        write(root, LEDGER, "sse.x.area crates/a/src/lib.rs\nsse.x.area crates/b/src/lib.rs\n")
        code, out = run(root, "--check")
        expect(code == 0, "a ledgered copy passes; test files are not scanned", out)

        write(root, "crates/a/src/lib.rs", VIA_CONST)
        code, out = run(root, "--check")
        expect(code == 1 and "CONVERTED sse.x.area" in out, "a converted copy left in the ledger goes red", out)
        code, out = run(root, "--shrink")
        expect(code == 0, "--shrink takes the converted lines out", out)
        code, out = run(root, "--check")
        expect(code == 0, "green once shrunk", out)

        # --base: the ledger may not gain a line since the base.
        write(root, "crates/a/src/lib.rs", COPY)
        write(root, "crates/b/src/lib.rs", "")
        subprocess.run(["git", "init", "-q", root], check=True)
        write(root, LEDGER, "")
        subprocess.run(["git", "-C", root, "add", "-A"], check=True)
        subprocess.run(
            ["git", "-C", root, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "base"], check=True
        )
        write(root, LEDGER, "sse.x.area crates/a/src/lib.rs\n")
        code, out = run(root, "--check", "--base", "HEAD")
        expect(code == 1 and "LEDGER GREW" in out, "a grown ledger goes red against the base", out)

    for f in fails:
        print("FAIL:", f, file=sys.stderr)
    if fails:
        return 1
    print("audit-block-copies tests passed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
