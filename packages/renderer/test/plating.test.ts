// Plating (YD12a): the same hull is always the same, two hulls differ, panels differ in shine as well as tone, wear bares
// metal, a real craft has no fittings, and what cannot be seen from far off averages out instead of glittering.
import assert from "node:assert/strict";
import test from "node:test";
import { BoxGeometry, BufferAttribute, BufferGeometry, LatheGeometry, Vector2 } from "three";
import { asDesigned, lookOf } from "../src/assembly.ts";
import { metreUVs, paneUVs } from "../src/builder-shapes.ts";
import { shipMesh } from "../src/ship-mesh.ts";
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
    for (const i of at) assert.ok(Math.abs(g.getAttribute("normal").getY(i)) > 0.999, "a flat end faces one way all over");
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

test("a facet half way between two planes is plated in one of them, whatever its corners round to", () => {
  const g = new BufferGeometry();
  const [a, b] = [Math.SQRT1_2, Math.SQRT1_2 * (1 + 1e-6)];
  g.setAttribute("position", new BufferAttribute(new Float32Array([0, 0, 0, 0, 0, 1, 1, -1, 0, 1, -1, 1]), 3));
  g.setAttribute("normal", new BufferAttribute(new Float32Array([a, b, 0, b, a, 0, a, b, 0, b, a, 0]), 3));
  g.setIndex([0, 1, 2, 2, 1, 3]);
  metreUVs(g);
  const [pos, uv, index] = [g.getAttribute("position"), g.getAttribute("uv"), g.index!];
  for (let f = 0; f < index.count; f += 3) {
    const at = [0, 1, 2].map((k) => index.getX(f + k));
    const along = [0, 1].map((ax) => at.every((i) => Math.abs(uv.getX(i) - pos.getComponent(i, ax)) < 1e-6));
    assert.ok(along[0] || along[1]);
    for (const i of at) assert.equal(uv.getY(i), pos.getZ(i));
  }
});

test("a tapering flat wall is laid out in true metres, both halves alike", () => {
  const ring = (y: number, z: number): [number, number][] => [[-y, -z], [y, -z], [y, z], [-y, z]];
  const m = shipMesh({ pieces: [{ system: "crew", shape: "body", x0: 0, x1: 1.1, r0: 0.5, r1: 0.5, y: 2, z: 1, sides: 4, prism: { foot: ring(0.4, 0.13), head: ring(0.15, 0.08) }, label: "" }] } as never, { segments: 8, panel_m: 1 });
  let walls = 0;
  for (const s of Object.values(m.surfaces ?? {}) as { positions: ArrayLike<number>; uvs: ArrayLike<number>; indices: ArrayLike<number> }[])
    for (let f = 0; f < s.indices.length; f += 3) {
      const at = [0, 1, 2].map((k) => s.indices[f + k]!);
      for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) {
        const [i, j] = [at[a]!, at[b]!];
        const real = Math.hypot(...[0, 1, 2].map((k) => s.positions[3 * i + k]! - s.positions[3 * j + k]!));
        assert.ok(Math.abs(Math.hypot(s.uvs[2 * i]! - s.uvs[2 * j]!, s.uvs[2 * i + 1]! - s.uvs[2 * j + 1]!) - real) < 1e-5);
        walls++;
      }
    }
  assert.ok(walls >= 24);
});

test("a cockpit's glass looks into one room, wherever it is on the ship, and a long strip into a row of them", () => {
  const rooms = (long: number, high: number) => {
    const g = paneUVs(new BoxGeometry(long, 0.02, high).translate(83.1, 2, 0.7));
    const [uv, n] = [g.getAttribute("uv"), g.getAttribute("normal")];
    const at = Array.from({ length: uv.count }, (_, i) => i).filter((i) => n.getY(i) > 0.9);
    return ([(i: number) => uv.getX(i), (i: number) => uv.getY(i)] as const).map((of) => {
      const all = at.map((i) => of(i) / 1.8);
      return Math.ceil(Math.max(...all) - 1e-4) - Math.floor(Math.min(...all) + 1e-4);
    });
  };
  assert.deepEqual(rooms(0.6, 0.6), [1, 1]);
  assert.deepEqual(rooms(3, 2.4), [1, 1]);
  assert.deepEqual(rooms(18, 1), [10, 1]);
});

test("a pane carries the way its rooms run, and keeps it when the part is turned", () => {
  const g = paneUVs(new BoxGeometry(3, 0.02, 2.4)).rotateZ(Math.PI / 2);
  const [way, uv, pos] = [g.getAttribute("tangent"), g.getAttribute("uv"), g.getAttribute("position")];
  // Along the tangent of a face, and only so, u grows.
  let grew = 0;
  for (let i = 0; i < 24; i += 4)
    for (let j = i + 1; j < i + 4; j++) {
      const d = [0, 1, 2].map((a) => pos.getComponent(j, a) - pos.getComponent(i, a));
      const on = d.reduce((t, x, a) => t + x * way.getComponent(i, a), 0);
      const du = uv.getX(j) - uv.getX(i);
      assert.equal(Math.abs(on) > 1e-6, Math.abs(du) > 1e-6);
      if (Math.abs(on) > 1e-6) assert.ok(on * du > 0), grew++;
    }
  assert.ok(grew > 0);
});
