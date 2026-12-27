// Plating (YD12a): the same hull is always the same, two hulls differ, panels differ in shine as well as tone, wear bares
// metal, a real craft has no fittings, and what cannot be seen from far off averages out instead of glittering.
import assert from "node:assert/strict";
import test from "node:test";
import { LatheGeometry, Vector2 } from "three";
import { asDesigned, lookOf } from "../src/assembly.ts";
import { metreUVs } from "../src/builder-shapes.ts";
import { hash2, hash2Square, NUM } from "../src/ladder-noise.ts";
import { hullIs } from "../src/livery.ts";
import { platingAt, USUAL_WEAR, type Plating } from "../src/materials/plating.ts";
import { NUM_T } from "../src/materials/texture-recipe.ts";
import type { BuildRecipe } from "../src/ship-build.ts";

const P: Plating = { panel_m: 1.2 };
const HULL = { seed: 12, wear: USUAL_WEAR, fittings: 1 };
const look = (hull = HULL, px = 0.004, p = P, step = 0.23, n = 70) =>
  Array.from({ length: n * n }, (_, i) => platingAt(NUM_T, p, (i % n) * step, Math.floor(i / n) * step, px, hull));
const spread = (v: number[]) => {
  const m = v.reduce((a, b) => a + b, 0) / v.length;
  return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length);
};

test("one hull is always the same, and another name's is another hull", () => {
  assert.deepEqual(look(), look());
  const other = look({ ...HULL, seed: 13 });
  assert.ok(look().filter((p, i) => Math.abs(p.tone - other[i]!.tone) > 0.01).length > 2000);
});

test("panels differ in tone, in shine and in how they lie, and every figure is a sane one", () => {
  const all = look();
  assert.ok(spread(all.map((p) => p.tone)) > 0.03);
  assert.ok(spread(all.map((p) => p.rough)) > 0.05, "shine varies");
  assert.ok(spread(all.map((p) => p.lean[0])) > 0.002, "no two lie in one plane");
  for (const p of all) {
    assert.ok(p.tone > 0.05 && p.tone < 1.6 && p.bare >= 0 && p.bare <= 1 && Math.abs(p.rough) < 0.8 && Math.abs(p.height_m) < 0.05);
    assert.ok(Math.hypot(...p.lean) < 0.05, "a lean is a degree or two");
  }
});

test("a new hull shows no bare metal, and the more it is worn the more shows", () => {
  const bare = (wear: number) => look({ ...HULL, wear }).reduce((a, p) => a + p.bare, 0);
  assert.equal(bare(0), 0);
  assert.ok(bare(USUAL_WEAR) < 0.02 * 4900, "a usual hull is not a battered one");
  assert.ok(bare(1) > 4 * bare(USUAL_WEAR) && bare(1) > 0.01 * 4900);
});

test("from far off panels average out: no glitter, and the hull keeps its colour", () => {
  const far = look(HULL, 4, P, 3.1);
  assert.ok(spread(far.map((p) => p.tone)) < 0.06);
  assert.ok(far.every((p) => p.bare === 0));
  const mean = far.reduce((a, p) => a + p.tone, 0) / far.length;
  assert.ok(Math.abs(mean - 1) < 0.1, `mean tone ${mean}`);
});

test("a real craft is drawn as new, with nothing it never had; a design's own setting wins", () => {
  const b: BuildRecipe = { format: "sse.build/1", name: "x", parts: [] };
  const real = asDesigned(b, { year: 1969 });
  assert.deepEqual([real.running_lights, real.looks?.livery?.wear, real.looks?.livery?.fittings], [0, 0, false]);
  assert.equal(asDesigned(b, { year: 2140 }), b);
  assert.equal(lookOf({ year: 1981, look: { wear: 0.6 } })!.wear, 0.6);
  // A craft that comes down through air is the more used, unless it says.
  assert.ok(hullIs("a", { soot_m: 2 }).wear! > hullIs("a").wear!);
  assert.equal(hullIs("a", { soot_m: 2, wear: 0.1 }).wear, 0.1);
});

test("a tank's flat end is plated across in metres, not in gores crowding to its middle", () => {
  const [R, L, seg] = [4, 10, 24];
  const g = metreUVs(new LatheGeometry([new Vector2(0, 0), new Vector2(R, 0), new Vector2(R, L), new Vector2(0, L)], seg));
  const [pos, uv, index] = [g.getAttribute("position"), g.getAttribute("uv"), g.index!];
  let ends = 0;
  for (let f = 0; f < index.count; f += 3) {
    const at = [0, 1, 2].map((k) => index.getX(f + k));
    if (new Set(at.map((i) => pos.getY(i))).size > 1) continue;
    ends++;
    for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) {
      const [i, j] = [at[a]!, at[b]!];
      const real = Math.hypot(pos.getX(i) - pos.getX(j), pos.getZ(i) - pos.getZ(j));
      assert.ok(Math.abs(Math.hypot(uv.getX(i) - uv.getX(j), uv.getY(i) - uv.getY(j)) - real) < 1e-4);
    }
  }
  assert.ok(ends >= 2 * seg);
});

test("a lattice square's four hashes are the ones its corners have alone", () => {
  for (let n = -400; n < 900; n += 7) {
    const [i, j] = [n, 3 * n - 11];
    assert.deepEqual(hash2Square(NUM, i, j, n), [hash2(NUM, i, j, n), hash2(NUM, i + 1, j, n), hash2(NUM, i, j + 1, n), hash2(NUM, i + 1, j + 1, n)]);
  }
});
