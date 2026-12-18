#!/usr/bin/env python3
"""Tests for scripts/side-by-side-diff.py (CB3). Run: python3 scripts/test-side-by-side-diff.py"""
import importlib.util
import json
import os

spec = importlib.util.spec_from_file_location(
    "sbs", os.path.join(os.path.dirname(os.path.abspath(__file__)), "side-by-side-diff.py")
)
sbs = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sbs)

j = json.dumps

# The same answers: nothing moved.
same = [j({"type": "a", "t_k": 288.0}), j({"type": "b", "x": [1, 2]})]
text, n = sbs.report("same", same, same)
assert n == 0 and "All 2 answers are the same." in text, text

# A number moved, a list grew, a value changed, an answer appeared.
base = [j({"type": "climate", "t_k": 288.0, "why": ["a"]}), j({"type": "b", "ok": True})]
head = [
    j({"type": "climate", "t_k": 290.88, "why": ["a", "b"]}),
    j({"type": "b", "ok": False}),
    j({"type": "c"}),
]
text, n = sbs.report("moved", base, head)
assert n == 3, (n, text)
assert "| 0 climate | `t_k` | 288.0 | 290.88 | 0.99 % |" in text, text
assert "`why[1]` | added" in text, text
assert "`ok` | value | true | false" in text, text
assert "| 2 c | `(whole answer)` | added" in text, text

# Ordering: the largest relative change first; a bool is a value, not a number.
base = [j({"a": 1.0, "b": 100.0, "f": True})]
head = [j({"a": 2.0, "b": 101.0, "f": False})]
text, _ = sbs.report("order", base, head)
assert text.index("`a`") < text.index("`b`"), text
assert "`f` | value" in text, text

# A reordered list folds into one line by field.
base = [j({"type": "s", "built": [{"dir": [0.5, 0.1]}, {"dir": [-0.5, 0.2]}]})]
head = [j({"type": "s", "built": [{"dir": [-0.5, 0.2]}, {"dir": [0.5, 0.1]}]})]
text, _ = sbs.report("fold", base, head)
assert "| s | `built[].dir[]` | 4 | 200 % |" in text, text

# Zero to zero is no change; zero to something is 100 %.
assert sbs.rel(0.0, 0.0) == 0.0 and sbs.rel(0.0, 5.0) == 1.0

print("side-by-side diff: all tests passed")
