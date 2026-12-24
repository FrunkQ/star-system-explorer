import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MOTION, movingGalaxy, satelliteAt, starAt, type MovingLights } from "../src/galaxy-motion.ts";
import type { GalaxyLightPart, GalaxyMotion, MotionStrand } from "../../ui-contract/src/index.ts";
import { gmSeat } from "../../ui-contract/src/seat.ts";
import { Session } from "../../ui-contract/src/session.ts";
import { nodeKernel } from "../../ui-contract/test/node-kernel.ts";

const MYR = 3.15576e13;
const GYR = 1e3 * MYR;
/** A round orbit 20 kpc out in the plane, once round in 600 million years, its stars let go at 1 Gyr. */
const R = 20;
const T = 600 * MYR;
const LEFT = 1 * GYR;
type Six = [number, number, number, number, number, number];
const ring = (a: number): Six => [R * Math.cos(a), R * Math.sin(a), 0, (-2 * Math.PI * R * Math.sin(a)) / T, (2 * Math.PI * R * Math.cos(a)) / T, 0];
const strand: MotionStrand = {
  from: "sat",
  strand: 0,
  kind: "stream",
  leaves_s: LEFT,
  period_s: T,
  axis: [0, 0, 1],
  turn: 0,
  lap: Array.from({ length: 65 }, (_, i) => ring((2 * Math.PI * i) / 64)),
  before: [[LEFT - 0.1 * GYR, [R, -8, 0]], [LEFT, [R, 0, 0]]],
  stars_by: Array.from({ length: 33 }, (_, i) => [i / 16 - 1, 1 + 0.1 * (i / 16 - 1), i / 32]),
  then: [[LEFT - 0.1 * GYR, [0, 0.02, 1]], [LEFT, [1e6, 0.02, 1]], [LEFT + 4 * GYR, [1e6, 0.05, 1]]],
};
const motion: GalaxyMotion = {
  address: "g",
  satellites: [
    { address: "sat", fate: "torn apart", fell_s: 0, ends_s: LEFT, half_kpc: 1, stars_msun: 1e6, path: [[0, ring(0), 1], [T / 4, ring(Math.PI / 2), 0.5], [T / 2, ring(Math.PI), 0]] },
    { address: "stays", fate: "survives", fell_s: 0, ends_s: T / 4, half_kpc: 1, stars_msun: 1e6, path: [[0, ring(0), 1], [T / 4, ring(Math.PI / 2), 1]] },
  ],
  strands: [strand],
  least_kpc: 0.05,
};
/** The colours of its stars, as the galaxy's own light says them. */
const per = { seen_w: 1e26, linear_srgb: [1, 0.8, 0.6], bands: {} };
const parts = [{ part: "remains", from: "sat", kind: "stream", stars_msun: 1e6, per_msun: per, blobs: [] }] as unknown as GalaxyLightPart[];
const near = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
const total = (c: MovingLights) => c.lum.subarray(0, c.count).reduce((a, v) => a + v, 0);
const middle = (c: MovingLights) => {
  const all = total(c);
  return [0, 1, 2].map((j) => c.lum.subarray(0, c.count).reduce((a, v, i) => a + v * c.at[3 * i + j]!, 0) / all);
};

test("a star let go keeps to its own orbit: `lam` times as far out, and as much slower", () => {
  const p = new Float64Array(3);
  for (const lam of [0.9, 1, 1.1])
    for (const since of [0, 0.3, 0.999, 1.001, 2.4]) {
      starAt(strand, lam, LEFT + since * T, p);
      const a = (2 * Math.PI * since) / lam;
      assert.ok(near(p, [lam * R * Math.cos(a), lam * R * Math.sin(a), 0]) < 1e-3, `${lam} ${since}: ${p}`);
    }
  // A rosette: each lap is turned on from the last.
  const turning = { ...strand, turn: 0.5 };
  starAt(turning, 1, LEFT + 2 * T, p);
  assert.ok(near(p, [R * Math.cos(1), R * Math.sin(1), 0]) < 1e-3, String(p));
});

test("played, no light jumps: every star moves as far as its orbit's speed takes it, and is never dealt again", () => {
  const g = movingGalaxy(motion, parts);
  const step = 1 * MYR;
  // Its own speed, and what the strand's slow widening adds.
  const most = 1.35 * ((2 * Math.PI * R) / T) * step;
  // Across the end of a lap, where the table begins again.
  for (const from of [LEFT + 0.2 * T, LEFT + 0.999 * T, LEFT + 1.0995 * T, LEFT + 3 * T]) {
    g.to(from);
    const before = g.streams.at.slice();
    const n = g.streams.count;
    g.to(from + step);
    assert.equal(g.streams.count, n);
    for (let i = 0; i < n; i++) assert.ok(near(before.subarray(3 * i), g.streams.at.subarray(3 * i)) < most, `light ${i} jumped`);
  }
  // Back to a moment already shown, it is the same picture.
  g.to(LEFT + T);
  const once = g.streams.at.slice();
  g.to(LEFT + 2 * T);
  g.to(LEFT + T);
  assert.deepEqual(g.streams.at, once);
});

test("the light is kept: a strand gives its stars' light, a dwarf what it still holds, and both come and go when theirs do", () => {
  const g = movingGalaxy(motion, parts);
  const each = 683 * 1e26;
  g.to(LEFT + T);
  assert.ok(Math.abs(total(g.streams) / (each * 1e6) - 1) < 1e-6, String(total(g.streams)));
  assert.ok(g.streams.count <= MOTION.most);
  g.to(LEFT - 0.2 * GYR);
  assert.equal(g.streams.count, 0, "nothing torn off yet");
  g.to(T / 8);
  assert.ok(Math.abs(total(g.dwarfs) / (each * 1.75e6) - 1) < 1e-6, "one whole, one three quarters left");
  assert.equal(satelliteAt(motion.satellites[0]!, T), null, "torn apart by then");
  assert.equal(satelliteAt(motion.satellites[1]!, -MYR), null, "not yet fallen in");
  // The kernel's last step is a little before the present: one still there goes on from it.
  const on = satelliteAt(motion.satellites[1]!, T / 4 + MYR)!;
  assert.ok(near(on.at, ring(Math.PI / 2 + (2 * Math.PI * MYR) / T)) < 0.01, String(on.at));
});

test("today's moment is today's still picture: every torn star's strand lies where the galaxy's light has it", async () => {
  const k = nodeKernel();
  try {
    const pack = (p: string) => JSON.parse(readFileSync(new URL(`../../../packs/${p}/pack.json`, import.meta.url), "utf8"));
    const session = await Session.open(k.client, gmSeat(), { id: "h2", seed: "h2" }, ["base-physics", "base-time", "base-reference", "base-manifest"].map(pack));
    const r = await session.galaxyChart({ cell: [-1, 0, -1], halo: "halo:1" });
    assert.ok(r.ok, JSON.stringify(r).slice(0, 300));
    const node = r.chart.light!;
    const m = (await session.galaxyMotion(r.chart, MOTION.over_msun))!;
    let met = 0;
    for (const c of node.children) {
      if (c.part === "satellite") {
        const s = m.satellites.find((s) => s.address === c.address);
        if (s) assert.ok(near(satelliteAt(s, node.at_s)!.at, c.at_kpc) < 0.1, c.address);
      }
      if (c.part !== "remains" || c.kind === "mixed remains") continue;
      for (const s of m.strands.filter((s) => s.from === c.from)) {
        const beads = c.blobs.filter((b) => b[10] === s.strand);
        const stars = beads.reduce((a, b) => a + b[9]!, 0);
        if (stars < 2e6) continue;
        const at = [0, 1, 2].map((j) => beads.reduce((a, b) => a + b[9]! * b[j]!, 0) / stars);
        const out = beads.reduce((a, b) => a + b[9]! * Math.hypot(b[0]!, b[1]!, b[2]!), 0) / stars;
        const g = movingGalaxy({ ...m, satellites: [], strands: [s] }, node.children, "visible", false, 4000);
        g.to(node.at_s);
        assert.ok(near(middle(g.streams), at) < 0.12 * out + 0.1, `${c.from} ${s.strand}: ${middle(g.streams)} for ${at}`);
        met++;
      }
    }
    assert.ok(met >= 8, `${met} strands`);
  } finally {
    await k.close();
  }
});
