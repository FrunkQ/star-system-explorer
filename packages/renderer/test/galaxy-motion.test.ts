import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MOTION, movingGalaxy, satelliteAt, starAt, TAILS, tailShown, type MovingLights } from "../src/galaxy-motion.ts";
import type { GalaxyLightPart, GalaxyMotion, GalaxyTails, MotionStrand, TailDisc } from "../../ui-contract/src/index.ts";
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

/** A disc of two rings of cells, its corners on straight lines outwards, 40 kpc in its 100 million years. */
const sheet = (of: "host" | "arriving", more: Partial<TailDisc> = {}): TailDisc => ({
  of,
  spin: [0, 0, 1],
  prograde: 1,
  from_s: T / 8,
  to_s: T / 8 + 100 * MYR,
  tick_s: MYR,
  rings_kpc: [2, 4, 6],
  spokes: 8,
  depth_kpc: 0.1,
  disc_msun: [2e6, 0],
  holds_msun: [16e5, 0],
  thrown_msun: 4e5,
  each_msun: [[1e5, 0], [1e5, 0]],
  thrown: Array.from({ length: 16 }, (_, i) => (i >= 8 && i < 12 ? 1 : 0)) as (0 | 1)[],
  paths: [2, 4, 6].flatMap((r) =>
    Array.from({ length: 8 }, (_, k): TailDisc["paths"][number] => {
      const [c, s] = [Math.cos((2 * Math.PI * k) / 8), Math.sin((2 * Math.PI * k) / 8)];
      const far = r === 6 ? 40 : 0;
      const v = far / (100 * MYR);
      return [[0, r * c, r * s, 0, v * c, v * s, 0], [100, (r + far) * c, (r + far) * s, 0, v * c, v * s, 0]];
    }),
  ),
  ...more,
});
const pulled = (discs: TailDisc[]): GalaxyTails => ({ address: "g", meetings: [{ with: "stays", fate: "survives", ends_s: T / 4, stars_msun: 1e6, passes: [], discs }] });

test("tails: a pulled disc's stars follow its corners, and the light it takes is taken from where it was", () => {
  const each = 683 * 1e26;
  const lit = [...parts, { part: "ring", young: { ...per, seen_w: 0 }, old: { ...per, seen_w: 1e26 * 1e8 } }] as unknown as GalaxyLightPart[];
  const middle_s = T / 8 + 50 * MYR;
  // The host: only what was thrown out is drawn, and the host's own picture gives up as much.
  const h = movingGalaxy({ ...motion, satellites: [], strands: [] }, lit, "visible", false, MOTION.most, { read: pulled([sheet("host")]), lit_msun: 1e8, host_msun: () => 1e8 });
  h.to(middle_s);
  assert.equal(h.streams.count, 4 * TAILS.thrown);
  assert.ok(Math.abs(total(h.streams) / (each * 4e5) - 1) < 1e-6, String(total(h.streams)));
  assert.ok(Math.abs(h.host - (1 - 4e5 / 1e8)) < 1e-12);
  const out = (i: number) => Math.hypot(h.streams.at[3 * i]!, h.streams.at[3 * i + 1]!);
  for (let i = 0; i < h.streams.count; i++) assert.ok(out(i) > 3.2 && out(i) < 26.8, `light ${i} at ${out(i)} kpc`);
  // Played, a light keeps its place among the corners: none moves faster than they do.
  const before = h.streams.at.slice();
  h.to(middle_s + MYR);
  for (let i = 0; i < h.streams.count; i++) assert.ok(near(before.subarray(3 * i), h.streams.at.subarray(3 * i)) < 0.41, `light ${i} jumped`);
  // Before and after it, nothing.
  for (const t of [T / 8 - MYR, T / 8 + 101 * MYR]) {
    h.to(t);
    assert.deepEqual([h.streams.count, h.host], [0, 1]);
  }
  // The arriving galaxy: what its sheet draws, its body does not, coming in and going too.
  const d = sheet("arriving", { each_msun: [[4e4, 0], [4e4, 0]], shares: [[T / 8, 0.36, 1, 0], [T / 8 + 100 * MYR, 0.36, 1, 0]], strands: [] });
  const a = movingGalaxy({ ...motion, satellites: [motion.satellites[1]!], strands: [] }, lit, "visible", false, MOTION.most, { read: pulled([d]), lit_msun: 1e8, host_msun: () => 1e8 });
  for (const t of [T / 8 - MYR, T / 8 + 2 * MYR, T / 8 + 4 * MYR, T / 8 + 20 * MYR]) {
    a.to(t);
    assert.ok(Math.abs((total(a.dwarfs) + total(a.streams) + total(a.pulled)) / (each * 1e6) - 1) < 1e-6, `${t}: ${total(a.dwarfs)} ${total(a.streams)}`);
  }
  assert.ok(tailShown(d, T / 8 + 4 * MYR) > 0.3 && tailShown(d, T / 8 + 4 * MYR) < 0.7, "half in");
  // Merged since: its stars are in the host's count, so the host gives up what the sheet still draws.
  const m = movingGalaxy({ ...motion, satellites: [], strands: [] }, lit, "visible", false, MOTION.most, { read: pulled([sheet("arriving", { shares: [[T / 8, 0, 0, 1.6]] })]), lit_msun: 1e8, host_msun: () => 1e8 });
  m.to(middle_s);
  assert.ok(Math.abs(total(m.streams) + total(m.pulled) + m.host * each * 1e8 - each * 1e8) < 1e-6 * each * 1e8);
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
