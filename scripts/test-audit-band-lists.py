#!/usr/bin/env python3
"""Tests for scripts/audit-band-lists.py (the LN1 ledger of private band lists).

Each case builds a small tree, so the check is seen to go red on a view that
narrows the band to a private few or asks the sky by its own letter, red on a
moved site left in the ledger, green once shrunk, and a band named in a test,
in a view's controls.ts or in the one list's own home is not counted.
"""
import os
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
AUDIT = os.path.join(HERE, "audit-band-lists.py")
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
        write(root, "packages/views/a/src/A.svelte", '<script>\n  const b = band === "xray" || band === "infrared" ? band : "visible";\n</script>\n')
        write(root, "packages/views/a/src/controls.ts", 'export const C = { bands: { visible: true, infrared: true, xray: true } };\nconst x = ["visible", "radio"];\n')
        write(root, "packages/views/a/test/a.test.ts", 'const x = ["visible", "radio"];\n')
        write(root, "packages/ui-contract/src/view-controls.ts", 'export const VIEW_BANDS = ["visible", "infrared"];\n')
        write(root, "packages/views/b/src/sky.ts", '// asks the sky in "V" and "infrared" and "radio"\nexport const ask = { band: "V" };\n')
        code, out = run(root, "--write-ledger")
        expect(code == 0, "the ledger can be written", out)
        code, out = run(root, "--list")
        expect("narrow packages/views/a/src/A.svelte: lines 2" in out, "a band narrowed to a private few is a site", out)
        expect("letters packages/views/b/src/sky.ts: lines 2" in out, "the sky asked by its own letter is a site", out)
        expect("controls.ts" not in out and "a.test.ts" not in out and "view-controls" not in out, "controls, tests and the one list's home are not counted", out)
        expect("2 sites in 2 files" in out, "comments are not counted", out)
        code, out = run(root, "--check")
        expect(code == 0, "green when the ledger matches", out)
        # A new private list goes red.
        write(root, "packages/views/c/src/C.svelte", '<script>\n  const words = { xray: "X", radio: "R", infrared: "I" };\n</script>\n')
        code, out = run(root, "--check")
        expect(code == 1 and "NEW BAND LIST words packages/views/c/src/C.svelte" in out, "a new record of words per band goes red", out)
        code, out = run(root, "--shrink")
        expect(code == 1, "--shrink refuses to take a new site in", out)
        os.remove(os.path.join(root, "packages/views/c/src/C.svelte"))
        # A view moved to the one list: red until the ledger is shrunk, then green.
        write(root, "packages/views/a/src/A.svelte", "<script>\n  const b = o.shown.band;\n</script>\n")
        code, out = run(root, "--check")
        expect(code == 1 and "MOVED narrow packages/views/a/src/A.svelte" in out, "a moved site left in the ledger goes red", out)
        code, out = run(root, "--shrink")
        expect(code == 0, "--shrink takes the moved site out", out)
        code, out = run(root, "--check")
        expect(code == 0, "green once shrunk", out)

    for f in fails:
        print("FAIL", f, file=sys.stderr)
    if fails:
        return 1
    print("audit-band-lists: all cases pass")
    return 0


if __name__ == "__main__":
    sys.exit(main())
