// GD1: a shore to stand on, found on the world's own ground: dry land beside water, looking out over it, and the ground
// with its sea taken away.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { SurfaceTile } from "../../ui-contract/src/index.ts";
import { coastsOnMap, findShore, groundMesh, seaPastNear, standOnShore, toWatersEdge, wetOnly, withSeaAt, type Patch } from "../src/index.ts";
import { faceDirection } from "../src/texture-ladder.ts";

const N = 64;
/** A tile of a world that is land east of longitude 20 and a sea growing deeper west of it, green all over the land. */
function tile(face: number, level: number, x: number, y: number): SurfaceTile {
  const cover = new Uint8Array(N * N);
  const elevation_dm = new Int32Array(N * N);
  const plants_rgba = new Uint8Array(N * N * 4);
  const span = 2 / 2 ** level;
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const d = faceDirection(face, -1 + span * (x + (i + 0.5) / N), -1 + span * (y + (j + 0.5) / N));
      const lon = (Math.atan2(d[1], d[0]) * 180) / Math.PI;
      const k = j * N + i;
      // Shallow at the far coast, so the one at 20 is the better.
      const h = Math.max(-3000 * Math.min(1, (lon + 180) / 90), Math.min(900, (lon - 20) * 400));
      cover[k] = h < 0 ? 1 : 0;
      elevation_dm[k] = h * 10;
      plants_rgba[k * 4 + 3] = h < 0 ? 0 : 200;
    }
  return { key: { face, level, x, y }, samples: N, spacing_m: 100_000 / 2 ** level, cover, elevation_dm, albedo: new Uint8Array(N * N), material: new Uint8Array(N * N), plants_rgba, snow: new Uint8Array(N * N) } as unknown as SurfaceTile;
}
const map = [0, 1, 2, 3, 4, 5].map((f) => tile(f, 0, 0, 0));

test("coasts on the map lie where the land meets the sea", () => {
  const c = coastsOnMap(map);
  assert.ok(c.length >= 1);
  assert.ok(c[0]!.lon_deg > 19 && c[0]!.lon_deg < 27, JSON.stringify(c[0]));
  assert.deepEqual(coastsOnMap(map.map((t) => ({ ...t, cover: new Uint8Array(N * N) }))), [], "no sea, no coast");
});

test("the eye stands on dry land with the sea in front", () => {
  const n = 41;
  const cover = new Uint8Array(n * n);
  const height_m = new Float32Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const h = (i - 20.5) * 10; // land to the east
      height_m[j * n + i] = h;
      cover[j * n + i] = h < 0 ? 1 : 0;
    }
  const p = { n, half_m: 2000, step_m: 100, cover, height_m, floor_m: height_m } as unknown as Patch;
  const s = standOnShore(p)!;
  assert.ok(s.x > 0 && s.x <= 100, `${s.x}`);
  assert.ok(Math.abs(Math.abs(s.bearing) - 90) < 15 && s.bearing < 0, `looks west: ${s.bearing}`);
  assert.equal(standOnShore({ ...p, cover: new Uint8Array(n * n) } as Patch), null);
});

test("the eye moves back out of the shallows, and up to the water from too far off", () => {
  const n = 161;
  // Land to the east; the water's edge 40 m east of the eye, then 60 m west of it.
  const at = (edge_m: number) => ({ n, half_m: 160, step_m: 2, cover: new Uint8Array(n * n), floor_m: Float32Array.from({ length: n * n }, (_, k) => ((k % n) - 80) * 2 - edge_m) }) as unknown as Patch;
  assert.ok(Math.abs(toWatersEdge(at(40), -90) - -54) <= 3, `${toWatersEdge(at(40), -90)}`);
  assert.ok(Math.abs(toWatersEdge(at(-60), -90) - 46) <= 3, `${toWatersEdge(at(-60), -90)}`);
  // A sample that is the sea's is drawn as sea, however its floor slopes.
  const wet = { ...at(0), cover: Uint8Array.from({ length: n * n }, (_, k) => (k % n < 100 ? 1 : 0)) } as unknown as Patch;
  assert.ok(Math.abs(toWatersEdge(wet, -90) - -52) <= 3, `${toWatersEdge(wet, -90)}`);
  assert.equal(toWatersEdge(at(-500), -90), 0, "no water in reach: stay");
});

test("the ground is read finer until the kernel's floor, and the shore holds there", async () => {
  const asked: number[] = [];
  const k = {
    surfaceTilesAt: async (_s: string, _b: string, keys: { face: number; level: number; x: number; y: number }[]) => {
      asked.push(keys[0]!.level);
      const ok = keys.filter((q) => q.level <= 5);
      return { ok: true, tiles: ok.map((q) => tile(q.face, q.level, q.x, q.y)), refused: keys.filter((q) => q.level > 5).map((key) => ({ key, why: "BelowFactFloor { level: 6, floor_level: 5 }" })) };
    },
  };
  const r = await findShore(k as unknown as Parameters<typeof findShore>[0], { system: "s", body: "b", radius_m: 6.4e6 }, map);
  assert.ok(r.ok, JSON.stringify(r));
  assert.ok(Math.abs(r.at.lon_deg - 20) < 0.1, `${r.at.lon_deg}`);
  assert.ok(Math.abs(r.at.heading_deg - 270) < 30 && r.at.time === "dusk", JSON.stringify(r.at));
  assert.ok(asked.includes(5));
  const dry = await findShore(k as unknown as Parameters<typeof findShore>[0], { system: "s", body: "b", radius_m: 6.4e6 }, map.map((t) => ({ ...t, cover: new Uint8Array(N * N) })));
  assert.ok(!dry.ok && /sea/.test(dry.why));
});

test("the sea runs level to the ground that rises through it, not up over it", () => {
  // Land climbing east from the water's edge at x = 30, on a grid 100 m apart.
  const at = (x: number) => ({ z: x < 0 ? 0 : (x - 30) * 0.1 + 3, cover: x < 0 ? 1 : 0, material: 0, albedo: 0.2, depth: x < 0 ? 5 : 0 });
  const whole = groundMesh("g", 5, 200, 0, 1e12, (x) => at(x));
  const sea = wetOnly(whole);
  const used = new Set(sea.indices);
  const xs = [...used].map((k) => sea.positions[k * 3]!);
  assert.equal(Math.max(...xs), 0, "one sample past the last wet one");
  for (const k of used) assert.ok(Math.abs(sea.positions[k * 3 + 2]!) < 1e-6 && sea.wet[k] === 1, `level at ${sea.positions[k * 3]}`);
  assert.ok(whole.positions.some((v, i) => i % 3 === 2 && v > 1), "the ground's own mesh is left as it was");
});

test("no water is missing between the near sea's edge and the baked ground's", () => {
  // The coarser ring's patch, all sea, 200 m apart; the near ground ends at 6 km, the baked ground at 9 km.
  const n = 151;
  const one = (v: number, T: typeof Uint8Array | typeof Float32Array = Float32Array) => new T(n * n).fill(v);
  const ring = { n, half_m: 15000, step_m: 200, spacing_m: 200, level: 5, height_m: one(0), floor_m: one(-20), cover: one(1, Uint8Array), material: one(0, Uint8Array), albedo: one(0.1), missing: 0, tiles: [] } as unknown as Patch;
  const drawn = (baked: number) => {
    const m = seaPastNear("s", ring, 6000, baked, 6.4e6);
    if (!m) return null;
    const cells = new Set<string>();
    for (let t = 0; t < m.indices.length; t += 6) cells.add([m.positions[m.indices[t]! * 3]!, m.positions[m.indices[t]! * 3 + 1]!].join());
    return cells;
  };
  const sea = drawn(9000)!;
  for (let x = -9000; x < 9000; x += 200)
    for (let y = -9000; y < 9000; y += 200) if (Math.max(Math.abs(x + 100), Math.abs(y + 100)) > 6000) assert.ok(sea.has([x, y].join()), `no water at ${x}, ${y}`);
  assert.ok(!sea.has("0,0") && !sea.has("12000,0"), "only there: the near sea and the ring draw the rest");
  assert.equal(drawn(3600), null, "baked ground that ends inside the near ground leaves no gap");
});

test("with its sea gone the ground is the sea's own floor", () => {
  const [t] = withSeaAt([map[0]!], Number.NEGATIVE_INFINITY);
  assert.ok(!t!.cover.some((c) => c === 1));
  assert.deepEqual(t!.elevation_dm, map[0]!.elevation_dm, "nothing filled in");
  assert.ok(map[0]!.cover.some((c) => c === 1), "the map itself is untouched");
});
