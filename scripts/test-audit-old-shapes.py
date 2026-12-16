#!/usr/bin/env python3
"""Tests for scripts/audit-old-shapes.py (the KS1 ledger of old shapes in Rust).

Each case builds a small tree, so the check is seen to go red on a new date in years and on a new body
struct, red on a moved site left in the ledger, green once shrunk, and names in tests or comments are not
counted.
"""
import os
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
AUDIT = os.path.join(HERE, "audit-old-shapes.py")
LEDGER = "ledger.txt"


def run(root, *args):
    p = subprocess.run([sys.executable, AUDIT, "--root", root, "--ledger", LEDGER, *args], capture_output=True, text=True)
    return p.returncode, p.stdout + p.stderr


def write(root, rel, text):
    path = os.path.join(root, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)


def main():
    fails = []

    def expect(cond, what, out=""):
        if not cond:
            fails.append(f"{what}\n{out}")

    with tempfile.TemporaryDirectory() as root:
        write(root, "crates/a/src/lib.rs", "pub fn age(birth_gyr: f64) -> f64 {\n    // a comment naming at_yr is not counted\n    birth_gyr * 2.0\n}\n#[cfg(test)]\nmod t { const X_MYR: f64 = 1.0; fn f(at_myr: f64) {} }\n")
        write(root, "crates/a/src/body.rs", "pub struct World {\n    pub mass_kg: f64,\n    pub radius_m: f64,\n}\npub struct Orbit {\n    pub mass_kg: f64,\n    pub a_m: f64,\n}\n")
        write(root, "crates/a/tests/t.rs", "fn f(at_yr: f64) {}\n")
        code, out = run(root, "--write-ledger")
        expect(code == 0, "the ledger can be written", out)
        code, out = run(root, "--list")
        expect("years crates/a/src/lib.rs: lines 1, 3" in out, "names in years are sites, comments and tests are not", out)
        expect("bodies crates/a/src/body.rs: lines 1" in out, "a struct with its own mass and radius is a body", out)
        expect("3 sites in 2 files" in out, "only shipped code counts", out)
        code, out = run(root, "--check")
        expect(code == 0, "green when the ledger matches", out)
        write(root, "crates/b/src/lib.rs", "pub struct Moon { mass: f64, r: f64 }\npub fn at(t_myr: f64) {}\n")
        code, out = run(root, "--check")
        expect(code == 1 and "NEW OLD SHAPE bodies crates/b/src/lib.rs" in out and "NEW OLD SHAPE years crates/b/src/lib.rs" in out, "a new body struct and a new date in years go red", out)
        code, out = run(root, "--shrink")
        expect(code == 1, "--shrink refuses to take a new site in", out)
        os.remove(os.path.join(root, "crates/b/src/lib.rs"))
        write(root, "crates/a/src/lib.rs", "pub fn age(birth_s: i64) -> i64 {\n    birth_s * 2\n}\n")
        code, out = run(root, "--check")
        expect(code == 1 and "MOVED years crates/a/src/lib.rs" in out, "a moved site left in the ledger goes red", out)
        code, out = run(root, "--shrink")
        expect(code == 0, "--shrink takes the moved site out", out)
        code, out = run(root, "--check")
        expect(code == 0, "green once shrunk", out)

    for f in fails:
        print("FAIL", f, file=sys.stderr)
    if fails:
        return 1
    print("audit-old-shapes: all cases pass")
    return 0


if __name__ == "__main__":
    sys.exit(main())
