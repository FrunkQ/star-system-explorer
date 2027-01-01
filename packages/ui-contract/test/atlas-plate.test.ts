// The Atlas plate's names never overlap, however many worlds a system has (report 1566).
import { test } from "node:test";
import assert from "node:assert/strict";
import { PLATE_FONT, PLATE_W, platePlan, type PlatePlan } from "../src/index.ts";

/** Each name's box, with letters as wide as a fixed-width face draws them. */
const boxes = (p: PlatePlan) =>
  p.marks.map((m) => {
    const w = [...m.text].length * PLATE_FONT * 0.6;
    const x0 = p.down ? m.tx : m.tx - w / 2;
    return { x0, x1: x0 + w, y0: m.ty - PLATE_FONT, y1: m.ty + 2 };
  });
function clear(p: PlatePlan, what: string) {
  const b = boxes(p);
  for (const [i, a] of b.entries()) {
    assert.ok(a.x0 >= 0 && a.x1 <= PLATE_W && a.y1 <= p.height, `${what}: name ${i} is inside the plate`);
    for (const c of b.slice(i + 1)) assert.ok(a.x1 <= c.x0 || c.x1 <= a.x0 || a.y1 <= c.y0 || c.y1 <= a.y0, `${what}: no name is over another`);
  }
}

test("a few short names stay on one line across", () => {
  const p = platePlan(["Tarn", "Skerry", "Holm"]);
  assert.equal(p.down, false);
  clear(p, "three");
});

test("many names run down the page, a row each, in book order", () => {
  for (const n of [1, 2, 5, 9, 24, 25, 60, 146]) {
    const names = Array.from({ length: n }, (_, i) => `Kestrel Reach ${i + 1} b`);
    const p = platePlan(names);
    clear(p, `${n} names`);
    assert.deepEqual(p.marks.map((m) => m.text), names);
    if (n > 2) assert.equal(p.down, true);
  }
});

test("a very long name is cut to its row, and an empty plate still has a size", () => {
  const p = platePlan(["A".repeat(80), "B"]);
  clear(p, "long");
  assert.ok(p.marks[0]!.text.endsWith("…"));
  assert.ok(platePlan([]).height > 0);
});
