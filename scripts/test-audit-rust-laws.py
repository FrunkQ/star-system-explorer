#!/usr/bin/env python3
"""Tests for scripts/audit-rust-laws.py (the Rust laws ledger).

Each case builds a small tree, so the check is seen to go red on a new law,
green on a block run, a held law or a plumbing mark, green on a rename within
a file, red on a grown ledger against the base, and green once shrunk; and
red on a plumbing mark the ledger does not count or gives no reason for.
"""
import os
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
AUDIT = os.path.join(HERE, "audit-rust-laws.py")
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


LAW = "/// Tetens.\npub fn sat(t: f64) -> f64 {\n    611.0 * m::exp(17.27 * t / (t + 237.3))\n}\n"
RENAMED = LAW.replace("fn sat", "fn saturation")
RUNS = 'pub fn sat(t: f64) -> f64 {\n    sse_physics::run("sse.x.sat", &[t]).unwrap()[0] + m::exp(0.0)\n}\n'
HELD = "pub fn sat(l: &Law, t: f64) -> f64 {\n    l.run1(&[m::exp(t)])\n}\nfn plain(x: f64) -> f64 { x * 2.0 }\n"
PLUMB = "/// Great-circle distance.\n// plumbing: geometry on a sphere\npub fn arc(a: f64) -> f64 {\n    m::acos(a)\n}\n"
INSIDE = LAW.replace("    611.0", "    // plumbing: reading a table\n    611.0")
TWO = LAW + "\n" + LAW.replace("fn sat", "fn other")
B1 = "crates/a/src/b.rs plumbing 1\n"
IN_TEST = "#[cfg(test)]\nmod tests {\n    fn sat(t: f64) -> f64 { m::exp(t) }\n}\n"


def main():
    fails = []

    def expect(cond, what, out=""):
        if not cond:
            fails.append(f"{what}\n{out}")

    with tempfile.TemporaryDirectory() as root:
        write(root, LEDGER, B1)
        write(root, "crates/a/src/lib.rs", RUNS)
        write(root, "crates/a/src/b.rs", PLUMB)
        write(root, "crates/a/src/c.rs", IN_TEST)
        write(root, "crates/a/src/c_tests.rs", LAW)
        write(root, "crates/sse-formula/src/lib.rs", LAW)
        code, out = run(root, "--check")
        expect(code == 0, "block runs, plumbing marks, tests and the formula crate are not laws", out)

        write(root, "crates/a/src/lib.rs", HELD)
        code, out = run(root, "--check")
        expect(code == 0, "a held law is a block run", out)

        write(root, "crates/a/src/lib.rs", LAW)
        code, out = run(root, "--check")
        expect(code == 1 and "NEW LAW crates/a/src/lib.rs::sat" in out, "a new law goes red", out)
        write(root, "crates/a/src/lib.rs", INSIDE)
        code, out = run(root, "--check")
        expect(code == 1 and "NEW LAW crates/a/src/lib.rs::sat" in out, "a plumbing note inside a law does not cover it", out)
        write(root, "crates/a/src/lib.rs", LAW)
        code, out = run(root, "--shrink")
        expect(code == 1 and "refused" in out, "--shrink never adds a law", out)

        write(root, LEDGER, "crates/a/src/lib.rs::sat\n" + B1)
        code, out = run(root, "--check")
        expect(code == 0, "a ledgered law passes", out)

        write(root, "crates/a/src/lib.rs", RENAMED)
        code, out = run(root, "--check")
        expect(code == 1 and "LEDGER STALE" in out and "NEW LAW" not in out, "a rename in its file asks for a shrink", out)
        code, out = run(root, "--shrink")
        expect(code == 0, "--shrink takes a rename in its file", out)
        code, out = run(root, "--check")
        expect(code == 0, "green after the rename is recorded", out)

        write(root, "crates/a/src/lib.rs", TWO.replace("fn sat", "fn saturation", 1))
        code, out = run(root, "--check")
        expect(code == 1 and "NEW LAW crates/a/src/lib.rs::other" in out, "a second law in the file goes red", out)

        write(root, "crates/a/src/lib.rs", RUNS)
        code, out = run(root, "--check")
        expect(code == 1 and "LEDGER STALE" in out, "a converted law left in the ledger goes red", out)
        code, out = run(root, "--shrink")
        expect(code == 0, "--shrink takes the converted law out", out)
        code, out = run(root, "--check")
        expect(code == 0, "green once shrunk", out)

        # --base: no file's count may grow since the base.
        write(root, "crates/a/src/lib.rs", LAW)
        subprocess.run(["git", "init", "-q", root], check=True)
        write(root, LEDGER, B1)
        subprocess.run(["git", "-C", root, "add", "-A"], check=True)
        subprocess.run(
            ["git", "-C", root, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "base"], check=True
        )
        write(root, LEDGER, "crates/a/src/lib.rs::sat\n" + B1)
        code, out = run(root, "--check", "--base", "HEAD")
        expect(code == 1 and "LEDGER GREW" in out, "a grown ledger goes red against the base", out)
        write(root, LEDGER, "crates/a/src/lib.rs::sat owed RB2 2026-12-15\n" + B1)
        code, out = run(root, "--check", "--base", "HEAD")
        expect(code == 0, "an owed line may be new against the base", out)
        write(root, LEDGER, "crates/a/src/lib.rs::sat owed later\n")
        code, out = run(root, "--check", "--base", "HEAD")
        expect(code == 2 and "bad ledger line" in out, "an owed line names a package and a date", out)

        # Plumbing marks: one count a file, which grows only by hand and with a reason.
        write(root, "crates/a/src/lib.rs", RUNS)
        write(root, "crates/a/src/b.rs", PLUMB + "\n" + PLUMB.replace("fn arc", "fn arc2"))
        write(root, LEDGER, B1)
        code, out = run(root, "--check")
        expect(code == 1 and "NEW PLUMBING crates/a/src/b.rs: 2" in out, "a new plumbing mark goes red", out)
        code, out = run(root, "--shrink")
        expect(code == 1 and "refused" in out, "--shrink never adds a plumbing mark", out)
        write(root, LEDGER, B1.replace("1", "2"))
        code, out = run(root, "--check")
        expect(code == 0, "the counted marks pass", out)
        code, out = run(root, "--check", "--base", "HEAD")
        expect(code == 1 and "no new reason" in out, "a grown count with no reason goes red against the base", out)
        write(root, LEDGER, B1.replace("1", "2 grew 2026-12-27: an arc the other way"))
        code, out = run(root, "--check", "--base", "HEAD")
        expect(code == 0, "a grown count with its reason passes", out)
        subprocess.run(
            ["git", "-C", root, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qam", "two"], check=True
        )
        write(root, "crates/a/src/b.rs", "\n".join(PLUMB.replace("fn arc", f"fn arc{i}") for i in range(3)))
        write(root, LEDGER, B1.replace("1", "3 grew 2026-12-27: an arc the other way"))
        code, out = run(root, "--check", "--base", "HEAD")
        expect(code == 1 and "no new reason" in out, "the base's reason does not cover a further mark", out)
        write(root, "crates/a/src/b.rs", PLUMB)
        code, out = run(root, "--check")
        expect(code == 1 and "LEDGER STALE" in out, "a mark taken away asks for a shrink", out)
        code, out = run(root, "--shrink")
        with open(os.path.join(root, LEDGER), encoding="utf-8") as f:
            text = f.read()
        expect(code == 0 and text.endswith("\n" + B1), "--shrink lowers the count and drops the reason", out + text)
        write(root, LEDGER, B1 + B1)
        code, out = run(root, "--check")
        expect(code == 2 and "two plumbing lines" in out, "one plumbing line a file", out)
        write(root, LEDGER, B1.replace("1", "1 because"))
        code, out = run(root, "--check")
        expect(code == 2 and "bad ledger line" in out, "a plumbing line's reason carries a date", out)

    for f in fails:
        print("FAIL:", f, file=sys.stderr)
    if fails:
        return 1
    print("audit-rust-laws tests passed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
