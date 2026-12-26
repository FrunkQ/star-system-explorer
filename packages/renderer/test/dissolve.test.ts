import { test } from "node:test";
import assert from "node:assert/strict";
import { makeDissolve } from "../src/dissolve.ts";

test("one picture gives way to the next smoothly: the shares add up, none jumps, and only the newest waits", () => {
  const d = makeDissolve<string>(600);
  assert.deepEqual(d.at("a", 0, false), [{ of: "a", share: 1 }]);
  assert.equal(d.busy(), false);
  const seen: Record<string, number>[] = [];
  // b comes at 100 ms; c, d and e while it is still coming up.
  const newest = (t: number) => (t < 100 ? "a" : t < 300 ? "b" : t < 400 ? "c" : t < 500 ? "d" : "e");
  for (let t = 20; t <= 1600; t += 20) {
    const now = d.at(newest(t), t, false);
    assert.ok(now.length <= 2);
    assert.ok(Math.abs(now.reduce((a, x) => a + x.share, 0) - 1) < 1e-12);
    seen.push(Object.fromEntries(now.map((x) => [x.of, x.share])));
  }
  for (const [i, x] of seen.entries()) if (i) for (const k of ["a", "b", "c", "d", "e"]) assert.ok(Math.abs((x[k] ?? 0) - (seen[i - 1]![k] ?? 0)) < 0.06, `${k} at ${i}`);
  assert.ok(!seen.some((x) => "c" in x || "d" in x));
  assert.deepEqual(seen.at(-1), { e: 1 });
  assert.equal(d.busy(), false);
  assert.deepEqual(d.at("f", 1700, true), [{ of: "f", share: 1 }]);
});
