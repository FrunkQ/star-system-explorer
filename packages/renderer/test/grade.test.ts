// The camera's contrast wheel (grade.ts) in numbers, as the shader takes them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { gradeFor } from "../../ui-contract/src/index.ts";
import { GRADE, gradeLight } from "../src/grade.ts";

type C = [number, number, number];
const level = (c: readonly number[]) => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
const redness = (c: readonly number[]) => c[0]! / c[2]!;
/** Jupiter in Hubble's light, and what lies round either on its disc. */
const zone: C = [0.78, 0.8, 0.7];
const belt: C = [0.61, 0.58, 0.43];
const disc: C = [0.7, 0.69, 0.57];
const at7 = gradeFor(7, undefined)!;

test("turned up, Jupiter's belts stand out from its zones as on NASA's map", () => {
  const before = level(belt) / level(zone);
  const after = level(gradeLight(belt, disc, at7)) / level(gradeLight(zone, disc, at7));
  assert.ok(Math.abs(Math.log(after) / Math.log(before) - 2.4) < 0.01, `${before} to ${after}`);
  assert.ok(redness(gradeLight(belt, disc, at7)) > 1.3 * redness(belt), "and their colour is deeper");
});

test("a picture keeps its own brightness, and a pale zone does not turn lilac", () => {
  for (const c of [disc, [0.17, 0.09, 0.04] as C, [0.12, 0.1, 0.085] as C]) assert.ok(Math.abs(level(gradeLight(c, c, at7)) / level(c) - 1) < 1e-6);
  const z = gradeLight(zone, disc, at7);
  assert.ok(z[1] >= z[2] * 0.97 && z[1] >= z[0], `zone ${z}`);
});

test("Mercury stays brown and Mars rust, only deeper", () => {
  for (const c of [[0.12, 0.1, 0.085], [0.17, 0.09, 0.04]] as C[]) {
    const d = gradeLight(c, c, at7);
    assert.ok(d[0] > d[1] && d[1] > d[2] && redness(d) > redness(c), `${c} to ${d}`);
  }
});

test("a grey rock in a pink nebula stays grey", () => {
  const g = gradeLight([0.2, 0.2, 0.2], [0.8, 0.2, 0.45], at7);
  assert.ok(Math.max(...g) / Math.min(...g) < 1.02, `${g}`);
});

test("black stays black, and a star or a pure colour stays finite", () => {
  const ten = gradeFor(10, undefined)!;
  assert.ok(gradeLight([0, 0, 0], [0, 0, 0], ten).every((x) => x >= 0 && x < 1e-5));
  const star = gradeLight([900, 900, 900], [0.01, 0.01, 0.01], ten);
  assert.ok(level(star) <= 900 * GRADE.most * 1.001);
  assert.ok(gradeLight([1, 0, 0], [0.2, 0.2, 0.2], ten).every(Number.isFinite));
});
