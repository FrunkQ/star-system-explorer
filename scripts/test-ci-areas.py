#!/usr/bin/env python3
"""Tests for scripts/ci-areas.py: which jobs a change needs. The last part reads this tree, so a Rust test that starts
reading a new kind of path, or a renamed job in ci.yml, is seen here."""
import importlib.util
import os
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("ci_areas", os.path.join(HERE, "ci-areas.py"))
ci = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ci)

ALL, SCREENS, WEB, NONE = (True, False, True), (False, True, True), (False, False, True), (False, False, False)
fails = []


def expect(files, want, ci_lines=None):
    got = ci.areas(files, READS, ci_lines)[:3]
    if got != want:
        fails.append(f"{files} {ci_lines or ''}: wanted {want}, got {got}")


READS = ci.rust_reads(ci.ROOT)
expect(["docs/a.md", "handover/status/x.md", "README.md"], NONE)
expect(["packages/renderer/src/a.ts"], SCREENS)
expect(["tests/ui/walk.e2e.mjs", "package-lock.json"], WEB)
expect(["scripts/trailer/film.mjs"], WEB)
for f in (
    "crates/sse-nav/src/lib.rs", "packs/base-sol/pack.json", "store-packs/hail-mary/pack.json", "tests/golden/contract.jsonl",
    "tests/fixtures/a.json", "tests/launch/apollo-11.json", "Cargo.lock", "rust-toolchain.toml", ".cargo/config.toml",
    ".github/workflows/release.yml", "something/new.xyz", "newfile",
    # Outside crates/, read by the Rust tests.
    "packages/contracts/src/generated/anything.ts", "packages/shell/src/documents/kestrel.player-data.pack.json",
    "packages/shell/src/documents/stack.json", "handover/packages/block-contracts.txt", "handover/packages/TP1-float-dates.txt",
    "scripts/spaceflight/horizons_more.json", "scripts/sol-horizons-elements.json",
    # The Rust job's own scripts, and one that one of them imports.
    "scripts/pack.mjs", "scripts/build-base-reference.py", "scripts/gas_heat_rows.py", "scripts/build-sol-catalogues.py",
):
    expect([f], ALL)
    expect(["docs/a.md", "packages/renderer/src/a.ts", f], ALL)
CI = ".github/workflows/ci.yml"
expect([CI], ALL)
expect([CI], WEB, ["      # What it checks.", "      - run: node tests/ui/new-one.e2e.mjs chromium firefox --screens ui-screens/new-one"])
expect([CI], WEB, ["            tests: rename route scenarios", "            tests: rename route scenarios new-one"])
expect([CI], ALL, ["      - run: node tests/ui/new-one.e2e.mjs", "      - run: cargo test --workspace"])
expect([CI], ALL, ["      - run: node tests/ui/new-one.e2e.mjs || true"])
expect([CI], ALL, ["    if: false"])

# A branch behind main is not charged with main's own changes; a file moved out of crates/ still counts.
with tempfile.TemporaryDirectory() as root:
    def git(*a):
        return subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@t", *a], cwd=root, check=True, capture_output=True, text=True).stdout.strip()

    def put(path, text):
        os.makedirs(os.path.dirname(os.path.join(root, path)), exist_ok=True)
        with open(os.path.join(root, path), "w", encoding="utf-8") as f:
            f.write(text)
        git("add", "-A")
        git("commit", "-qm", path)

    def said(base, head):
        ci.ROOT = root
        old, sys.argv, sys.stdout = (sys.argv, sys.stdout), ["x", base, head], open(os.path.join(root, ".git/out"), "w+", encoding="utf-8")
        try:
            ci.main()
            sys.stdout.seek(0)
            return sys.stdout.read().split()
        finally:
            sys.stdout.close()
            sys.argv, sys.stdout = old

    git("init", "-qb", "main")
    put(CI, "jobs:\n  rust:\n    steps:\n      - run: cargo test\n  ui:\n    x: 1\n")
    put("crates/a/src/lib.rs", "fn a() {}\n" * 20)
    git("checkout", "-qb", "branch")
    put("packages/a.ts", "1\n")
    git("checkout", "-q", "main")
    put("crates/a/src/b.rs", "fn b() {}\n")
    if said("main", "branch") != ["rust=false", "dates=true", "web=true"]:
        fails.append("a branch behind main was charged with main's changes")
    git("checkout", "-q", "branch")
    git("mv", "crates/a/src/lib.rs", "packages/lib.ts")
    git("commit", "-qm", "moved")
    if said("main", "branch") != ["rust=true", "dates=false", "web=true"]:
        fails.append("a file moved out of crates/ did not run the Rust job")

if fails:
    print("\n".join(fails), file=sys.stderr)
    sys.exit(1)
print("ci-areas: every case as wanted")
