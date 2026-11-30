#!/usr/bin/env python3
"""Tests for scripts/audit-light-door.py (the LD1 light-door ledger).

Each case builds a small tree, so the check is seen to go red on a new site
that works starlight out for itself, red on a moved site left in the ledger,
green once shrunk, and a site in a test or in the door itself is not counted.
"""
import os
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
AUDIT = os.path.join(HERE, "audit-light-door.py")
LEDGER = "ledger.txt"


def run(root, *args):
    p = subprocess.run(
        [sys.executable, AUDIT, "--root", root, "--ledger", LEDGER, *args],
        capture_output=True,
        text=True,
    )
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
        write(root, "crates/sse-a/src/lib.rs",
              "fn f(lum: f64, r: f64) -> f64 {\n    lum / (4.0 * m::PI * r * r)\n}\n"
              "fn g(l_lsun: f64, d: f64) -> f64 { l_lsun / (d * d) }\n"
              "fn h(p: f64, r: f64) -> f64 { p / (4.0 * m::PI * r * r * r) }\n"
              "fn k(x: f64) -> f64 { run(\"sse.climate.insolation\", &[x, 1.0]) }\n"
              "#[cfg(test)]\nmod tests {\n    fn t(lum: f64, r: f64) -> f64 { lum / (4.0 * m::PI * r * r) }\n}\n")
        # Heat over a body's surface is not light: no word for light near it.
        write(root, "crates/sse-a/src/heat.rs",
              "fn q(power: f64, radius: f64) -> f64 {\n    power / (4.0 * m::PI * radius * radius)\n}\n")
        write(root, "crates/sse-a/src/a_tests.rs", "fn t(lum: f64, r: f64) -> f64 { lum / (4.0 * m::PI * r * r) }\n")
        write(root, "crates/sse-light-door/src/lib.rs",
              "fn inverse_square(luminosity_w: f64, d: f64) -> f64 { luminosity_w / (4.0 * m::PI * d * d) }\n")
        code, out = run(root, "--write-ledger")
        expect(code == 0, "write the ledger", out)
        with open(os.path.join(root, LEDGER), encoding="utf-8") as f:
            led = f.read()
        expect("sphere crates/sse-a/src/lib.rs 1" in led, "light over a sphere counted once", led)
        expect("ratio crates/sse-a/src/lib.rs 1" in led, "an inverse-square ratio counted", led)
        expect("block crates/sse-a/src/lib.rs 1" in led, "the spreading block outside the door counted", led)
        expect("heat.rs" not in led, "heat over a surface is not light", led)
        expect("a_tests.rs" not in led and "sphere crates/sse-light-door" not in led,
               "test files and the door itself are not scanned", led)
        code, out = run(root, "--check")
        expect(code == 0, "the fresh ledger checks", out)

        # A new site goes red, and --shrink refuses to take it in.
        write(root, "crates/sse-b/src/lib.rs",
              "fn s(luminosity_w: f64, d: f64) -> f64 {\n    luminosity_w / (4.0 * PI * d * d)\n}\n")
        code, out = run(root, "--check")
        expect(code == 1 and "NEW LIGHT SITE sphere crates/sse-b/src/lib.rs" in out, "a new site fails", out)
        code, out = run(root, "--shrink")
        expect(code == 1 and "refused" in out, "--shrink never raises a count", out)
        os.remove(os.path.join(root, "crates/sse-b/src/lib.rs"))

        # A site moved to the door: red until the ledger is shrunk, then green.
        write(root, "crates/sse-a/src/lib.rs",
              "fn f(lum: f64, r: f64) -> f64 {\n    door.whole_w_m2(&[Source::new(lum, r)], &inverse_square)\n}\n"
              "fn g(l_lsun: f64, d: f64) -> f64 { l_lsun / (d * d) }\n"
              "fn k(x: f64) -> f64 { run(\"sse.climate.insolation\", &[x, 1.0]) }\n")
        code, out = run(root, "--check")
        expect(code == 1 and "MOVED sphere crates/sse-a/src/lib.rs" in out, "a moved site left in the ledger fails", out)
        code, out = run(root, "--shrink")
        expect(code == 0, "shrink after moving", out)
        code, out = run(root, "--check")
        expect(code == 0 and "2 sites in 1 files" in out, "green once shrunk", out)

        # --base: the ledger may not grow against a git ref.
        subprocess.run(["git", "init", "-q", root], check=True)
        subprocess.run(["git", "-C", root, "add", "-A"], check=True)
        subprocess.run(["git", "-C", root, "-c", "user.name=t", "-c", "user.email=t@t",
                        "commit", "-q", "-m", "base"], check=True)
        with open(os.path.join(root, LEDGER), "a", encoding="utf-8") as f:
            f.write("ratio crates/sse-c/src/lib.rs 1\n")
        write(root, "crates/sse-c/src/lib.rs", "fn g(lum: f64, d: f64) -> f64 { lum / (d * d) }\n")
        code, out = run(root, "--check", "--base", "HEAD")
        expect(code == 1 and "LEDGER GREW ratio crates/sse-c/src/lib.rs" in out, "the ledger may only shrink", out)

    for f in fails:
        print("FAIL:", f)
    if fails:
        return 1
    print("audit-light-door tests passed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
