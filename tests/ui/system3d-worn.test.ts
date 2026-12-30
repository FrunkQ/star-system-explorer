// A picture at rest starts afresh only for what it draws (views/system-3d/src/worn.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import { keepFigures, keepWorn, mayBeSeen } from "../../packages/views/system-3d/src/worn.ts";

const ground = (n: number, mean = [90, 100, 120]) => ({ n, mean });

test("a world out of sight getting finer ground changes nothing the scene reads; one in sight does", () => {
  const earth = ground(0);
  const s0 = new Map([["earth", earth], ["venus", ground(0)]]);
  const a0 = new Map([["earth", { k: 0 }]]);
  const w0 = keepWorn(null, s0, a0, { whole: ["earth"] });
  const s1 = new Map(s0).set("venus", ground(1));
  const w1 = keepWorn(w0, s1, a0, { whole: ["earth"] });
  assert.equal(w1, w0);
  assert.equal(keepWorn(w1, new Map(s1), new Map(a0), {}), w0, "by its heat no world wears a picture");
  assert.notEqual(keepWorn(w1, s1, new Map(a0).set("earth", { k: 1 }), { whole: ["earth"] }), w0);
  // Turned to look at Venus, it has the ground it was given meanwhile.
  assert.equal(keepWorn(w1, s1, a0, { whole: ["earth", "venus"] }).surfaces.get("venus")!.n, 1);
});

test("a world drawn as a spot changes the scene by its colour alone", () => {
  const w0 = keepWorn(null, new Map([["mars", ground(0)]]), new Map(), { spots: ["mars"] });
  assert.equal(keepWorn(w0, new Map([["mars", ground(1)], ["ceres", ground(0)]]), new Map(), { spots: ["mars"] }), w0);
  assert.notEqual(keepWorn(w0, new Map([["mars", ground(1, [91, 100, 120])]]), new Map(), { spots: ["mars"] }), w0);
  assert.notEqual(keepWorn(keepWorn(null, new Map<string, ReturnType<typeof ground>>(), new Map(), {}), new Map([["mars", ground(0)]]), new Map(), { spots: ["mars"] }).surfaces.size, 0, "its first colour shows");
});

test("by its heat a world changes the scene by its shape alone", () => {
  const airs = (n: number, flatten: number) => new Map([["saturn", { n, flatten }]]);
  const w0 = keepWorn(null, new Map([["saturn", ground(0)]]), airs(0, 0.1), {});
  assert.equal(keepWorn(w0, new Map([["saturn", ground(1)]]), airs(1, 0.1), { shapes: ["saturn"] }), w0);
  assert.notEqual(keepWorn(w0, new Map([["saturn", ground(1)]]), airs(1, 0.09), { shapes: ["saturn"] }), w0);
});

test("figures are kept by what they say", () => {
  const airs = (n: number, x = 1.1) => new Map([["a", { n, flatten: 0.06 }], ["b", { n, stretch: [x, 1, 0.9] as [number, number, number] }], ["c", { n }]]);
  const f0 = keepFigures(null, airs(0));
  assert.deepEqual([...f0], [["a", { flatten: 0.06 }], ["b", { stretch: [1.1, 1, 0.9] }]]);
  assert.equal(keepFigures(f0, airs(1)), f0);
  assert.notEqual(keepFigures(f0, airs(1, 1.2)), f0);
});

test("what may be seen errs to yes: ahead, at the edge, and a world under the eye; not one behind", () => {
  const see = (rel: [number, number, number], radius: number) => mayBeSeen(rel, radius, [0, 0, -1], 0.7, 1.6);
  assert.ok(see([0, 0, -10], 1));
  assert.ok(see([6, 0, -10], 0.1), "at the picture's edge");
  assert.ok(see([0, 0, 1.01], 1), "the ground just behind the eye reaches round it");
  assert.ok(!see([0, 0, 10], 1));
  assert.ok(!see([10, 0, 0.1], 0.1));
});
