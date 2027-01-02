// What is drawn of a record cave (GU10d): its rock has no gaps, its layers run through it, and its lamps, water and
// dripstone stand in its own space.
import { test } from "node:test";
import assert from "node:assert/strict";
import { withHollows, type CaveGround } from "../src/ground-dug.ts";
import { caveClear, caveLamps, caveRiver, caveSealed, dripsMesh, fallsMesh, recordHollows, wallBeds } from "../src/ground-record.ts";
import { lampLux } from "../src/lights.ts";
import { curveDrop } from "../src/surface-patch.ts";
import { caveStops } from "../../ui-contract/src/index.ts";
import { CAVE, GROUND_M } from "./a-cave.ts";

const R = 6.4e6;
const g: CaveGround = { groundZ: () => GROUND_M, rockAt: () => [0.4, 0.36, 0.3], radius_m: R };
const solids = withHollows([], recordHollows(CAVE), g);
type P3 = [number, number, number];

/** The nearest face along each of `dirs` from a place, m, and whether it is seen from its front. */
function faces(from: P3, dirs: readonly P3[]) {
  const best = dirs.map(() => ({ t: Infinity, front: false }));
  for (const { mesh: m } of solids)
    for (let k = 0; k < m.indices.length; k += 3) {
      const [a, b, c] = [0, 1, 2].map((q) => {
        const i = m.indices[k + q]! * 3;
        return [m.positions[i]! - from[0], m.positions[i + 1]! - from[1], m.positions[i + 2]! + curveDrop(Math.hypot(m.positions[i]!, m.positions[i + 1]!), R) - from[2]];
      }) as [P3, P3, P3];
      const [e1, e2] = [b.map((v, i) => v - a[i]!), c.map((v, i) => v - a[i]!)] as [P3, P3];
      const n: P3 = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const off = n[0] * a[0] + n[1] * a[1] + n[2] * a[2];
      dirs.forEach((d, i) => {
        const along = n[0] * d[0] + n[1] * d[1] + n[2] * d[2];
        const t = off / along;
        if (!(t > 1e-6 && t < best[i]!.t)) return;
        const q = [t * d[0] - a[0], t * d[1] - a[1], t * d[2] - a[2]] as P3;
        const inside = (x: P3, y: P3) => (x[1] * y[2] - x[2] * y[1]) * n[0] + (x[2] * y[0] - x[0] * y[2]) * n[1] + (x[0] * y[1] - x[1] * y[0]) * n[2];
        const nn = (n[0] ** 2 + n[1] ** 2 + n[2] ** 2) * (1 + 1e-9);
        const [u, v] = [inside(q, e2), inside(e1, q)];
        if (u >= -1e-9 * nn && v >= -1e-9 * nn && u + v <= nn) best[i] = { t, front: along < 0 };
      });
    }
  return best;
}
const round: P3[] = Array.from({ length: 1200 }, (_, i) => {
  const z = 1 - (2 * i + 1) / 1200;
  const a = i * Math.PI * (3 - Math.sqrt(5));
  return [Math.sqrt(1 - z * z) * Math.cos(a), Math.sqrt(1 - z * z) * Math.sin(a), z];
});

test("from inside, every look ends on the front of its rock, but up the shaft to the sky", () => {
  for (const s of caveStops(CAVE)) {
    const from: P3 = [s.x, s.y, s.floor_m + 1.7];
    const seen = faces(from, round);
    const out = seen.filter((f, i) => f.t === Infinity && !(round[i]![2] > 0.9 && s.name === "Foot of the way in")).length;
    const back = seen.filter((f) => f.t < Infinity && !f.front).length;
    assert.equal(out, 0, `${s.name}: ${out} looks out through a gap`);
    assert.ok(back <= 6, `${s.name}: ${back} looks at the back of a wall`);
  }
});

test("every place a person is put down is in the cave's own space", () => {
  const stops = caveStops(CAVE);
  assert.deepEqual(stops.map((s) => s.name), ["Foot of the way in", "Lip of the great pit", "Foot of the great pit", "River passage", "Great hall"]);
  for (const s of stops) assert.ok(caveClear(CAVE, [s.x, s.y, s.floor_m + 1.7], [s.x + 2, s.y, s.floor_m + 1.7]), s.name);
});

test("rock layers keep one colour along their slope and change across it", () => {
  const b = wallBeds(CAVE)!;
  const [e, n] = b.lean;
  const at = (x: number, y: number, z: number) => b.tint(x, y, z).map((v) => v.toFixed(6)).join();
  const sinks = (x: number, y: number) => x * e + y * n;
  for (const z of [300.3, 340.7, 391.1]) assert.equal(at(60, 25, z - sinks(60, 25)), at(0, 0, z), "along the slope");
  assert.ok(new Set(Array.from({ length: 40 }, (_, k) => at(0, 0, 300 + 3 * k))).size > 15, "across it");
});

test("each hollow has its lamps, in its own space and as bright on its wall as the rule asks", () => {
  const lamps = caveLamps(CAVE, R);
  for (const p of CAVE.parts) {
    const own = lamps.filter((l) => l.id.startsWith(`${p.id}/`));
    assert.ok(own.length > 0, p.id);
    for (const l of own) assert.ok(caveClear(CAVE, l.at, [l.at[0], l.at[1], l.at[2] + 1]), l.id);
  }
  const pit = lamps.find((l) => l.id.startsWith("c.2/"))!;
  const lux = lampLux(pit, [pit.at[0] + 18, pit.at[1], pit.at[2]], [-1, 0, 0])[1];
  assert.ok(lux > 1 && lux < 20, `${lux} lux`);
});

test("the sky is shut out only where none of it is seen", () => {
  const eye = Object.fromEntries(caveStops(CAVE).map((s) => [s.name, [s.x, s.y, s.floor_m + 1.7] as P3]));
  assert.equal(caveSealed(CAVE, eye["Foot of the way in"]!), false);
  assert.equal(caveSealed(CAVE, eye["Great hall"]!), true);
  assert.equal(caveSealed(CAVE, [0, 0, GROUND_M + 2]), false, "out on the ground");
  assert.equal(caveSealed(CAVE, [5000, 0, 300]), false, "in some other cave");
});

test("water falls down its pit and lies along the river, and dripstone keeps out of its way", () => {
  const f = fallsMesh(CAVE, R)!;
  const zs = f.positions.filter((_, i) => i % 3 === 2);
  assert.ok(Math.min(...zs) > 255 && Math.max(...zs) < 437, "from its lip to its foot");
  assert.ok(f.under.every((v, i) => i % 2 || v === -1), "marked as thin, so light comes through");
  const r = caveRiver(CAVE, R)!;
  for (let k = 0; k < r.indices.length; k += 3) {
    const [a, b, c] = [0, 1, 2].map((q) => [...r.positions.slice(r.indices[k + q]! * 3, r.indices[k + q]! * 3 + 3)]) as [P3, P3, P3];
    assert.ok((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) >= -1e-3, "the water faces up");
  }
  assert.equal(caveRiver({ ...CAVE, stream_m3_s: 0 }, R), null, "a dry cave has no river");
  const d = dripsMesh(CAVE, g.rockAt, R)!;
  for (let i = 0; i < d.positions.length; i += 3) assert.ok(Math.hypot(d.positions[i]! - 80, d.positions[i + 1]!) > 12 || d.positions[i + 2]! > 1e9, "none under the pit");
});
