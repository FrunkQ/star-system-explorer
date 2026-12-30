import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MOTION, movingGalaxy, restMoment, satelliteAt, starAt, TAILS, tailShown, tailsShow, takenFrom, tidalStars, turnedAt, type MovingGalaxy, type MovingLights } from "../src/galaxy-motion.ts";
import { turnedBy } from "../src/turned.ts";
import type { GalaxyLightPart, GalaxyMotion, GalaxyTails, MotionStrand, TailDisc, TidalDwarf } from "../../ui-contract/src/index.ts";
import { gmSeat } from "../../ui-contract/src/seat.ts";
import { Session } from "../../ui-contract/src/session.ts";
import { nodeKernel } from "../../ui-contract/test/node-kernel.ts";
import { PRESENT_S } from "../../ui-contract/src/present.ts";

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
  turns: [],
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
/** Of the stars a galaxy made, the share still shining, where its light does not say. */
const SHINES = 0.6;
const near = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
const total = (c: MovingLights) => c.lum.subarray(0, c.count).reduce((a, v) => a + v, 0);
/** What a galaxy's tails and companions give, exposed with it and apart. */
const drawnBy = (g: MovingGalaxy) => total(g.streams) + total(g.pulled);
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
  const g = movingGalaxy(motion, { at_s: 0, parts, lit_msun: 0 });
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
  const g = movingGalaxy(motion, { at_s: 0, parts, lit_msun: 0 });
  const each = 683 * 1e26;
  g.to(LEFT + T);
  assert.ok(Math.abs(total(g.streams) / (each * 1e6) - 1) < 1e-6, String(total(g.streams)));
  assert.ok(g.streams.count <= MOTION.most);
  g.to(LEFT - 0.2 * GYR);
  assert.equal(g.streams.count, 0, "nothing torn off yet");
  g.to(T / 8);
  assert.ok(Math.abs(total(g.dwarfs) / (each * SHINES * 1.75e6) - 1) < 1e-6, "one whole, one three quarters left");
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
/** A host's light with, in each of the sheet's two rings, what that ring holds of its stars: 8 cells of 1e5 in 1e8. */
const RING = 8e5 / 1e8;
const hostParts = (young: { seen_w: number }, old: { seen_w: number }) =>
  [[0, 2, 1 - 2 * RING], [2, 4, RING], [4, 6, RING]].map(([inner_kpc, outer_kpc, x]) => ({ part: "ring", inner_kpc, outer_kpc, young: { ...young, seen_w: young.seen_w * x! }, old: { ...old, seen_w: old.seen_w * x! } }));
/** The host's picture as laid: its rings' old light, even all round and across each, and a dark cloud in each light's place. */
const picture = (n = 48, m = 30) => {
  const at: number[] = [];
  const lum: number[] = [];
  for (const [a, b, x] of [[0, 2, 1 - 2 * RING], [2, 4, RING], [4, 6, RING]] as const)
    for (let i = 0; i < m; i++) for (let k = 0; k < n; k++) {
      const [r, phi] = [a + ((b - a) * (i + 0.5)) / m, (2 * Math.PI * (k + 0.5)) / n];
      at.push(r * Math.cos(phi), r * Math.sin(phi), 0);
      lum.push(x / (n * m));
    }
  const c = { at: Float32Array.from(at), sigma: new Float32Array(lum.length).fill(0.1), shape: Float32Array.from(lum.flatMap(() => [0.01, 0.01, 0.01, 0, 0, 0])) };
  return { ...c, lum: Float64Array.from(lum), old: new Uint8Array(lum.length).fill(1), kind: new Uint8Array(lum.length), small: new Uint8Array(lum.length), rgb: new Float32Array(3 * lum.length).fill(1), dust: { ...c, depth: new Float32Array(3 * lum.length).fill(1) } };
};
const DUST = { visible: [0.8, 1, 1.3] as [number, number, number], infrared: 0.1, ultraviolet: 1.5 };
/** The share a sheet takes at a distance, round the whole circle. */
const goes = (x: MovingGalaxy["takes"][number], r: number) => Array.from({ length: 64 }, (_, k) => takenFrom(x, r * Math.cos((k * Math.PI) / 32), r * Math.sin((k * Math.PI) / 32))).reduce((a, b) => a + b, 0) / 64;
/** The share of a host's old light its sheets take off its picture, from their places and all over. */
const taken = (g: MovingGalaxy) =>
  g.thinned + g.takes.reduce((a, x) => a + x.now * [2, 4].reduce((b, r) => b + Array.from({ length: 50 }, (_, i) => goes(x, r + (i + 0.5) / 25)).reduce((p, q) => p + q, 0) / 50, 0) * RING, 0);
const pulled = (discs: TailDisc[]): GalaxyTails => ({ address: "g", meetings: [{ with: "stays", fate: "survives", ends_s: T / 4, stars_msun: 1e6, passes: [], discs }] });

test("tails: a pulled disc's stars follow its corners, and the light it takes is taken from where it was", () => {
  const each = 683 * 1e26;
  const lit = [...parts, ...hostParts({ ...per, seen_w: 0 }, { ...per, seen_w: 1e26 * 1e8 })] as unknown as GalaxyLightPart[];
  const middle_s = T / 8 + 50 * MYR;
  // The host: only what was thrown out is drawn, and the host's own picture gives up as much.
  const h = movingGalaxy({ ...motion, satellites: [], strands: [] }, { at_s: 0, parts: lit, lit_msun: 1e8, dust: DUST, disc: picture() }, "visible", false, MOTION.most, { read: pulled([sheet("host")]), host_msun: () => 1e8 });
  h.to(middle_s);
  assert.ok(Math.abs(drawnBy(h) / (each * 4e5) - 1) < 0.1, String(drawnBy(h)));
  // Half of its outer ring, with a soft edge to it.
  assert.equal(h.host, 1);
  assert.deepEqual([1, 3, 5, 20].map((r) => +goes(h.takes[0]!, r).toFixed(6)), [0, 0.125, 0.375, 0.375]);
  // A disc that has made as many stars again gives up half as much.
  const grown = movingGalaxy({ ...motion, satellites: [], strands: [] }, { at_s: 0, parts: lit.map((p) => (p.part === "ring" ? { ...p, old: { ...p.old, stars_msun: 16e5 } } : p)), lit_msun: 1e8, disc: picture() }, "visible", false, MOTION.most, { read: pulled([sheet("host")]), host_msun: () => 1e8 });
  grown.to(middle_s);
  assert.ok(Math.abs(drawnBy(grown) / drawnBy(h) - 0.5) < 1e-6 && Math.abs(taken(grown) / taken(h) - 0.5) < 1e-6);
  // Taken from where the cells that left were: the first four of the outer ring's eight.
  const from = (k: number) => +takenFrom(h.takes[0]!, 5 * Math.cos(((k + 0.5) * Math.PI) / 4), 5 * Math.sin(((k + 0.5) * Math.PI) / 4)).toFixed(6);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map(from), [9, 12, 12, 9, 3, 0, 0, 3].map((x) => x / 16));
  assert.ok(Math.abs(drawnBy(h) / (taken(h) * each * 1e8) - 1) < 0.02, String(drawnBy(h) / (taken(h) * each * 1e8)));
  h.to(T / 8 - MYR);
  assert.equal(h.takes[0]!.now, 0);
  h.to(middle_s);
  // Its rim is 26 out by then, and a grain up to 0.4 past the disc is carried on as fast as the last cell opens, 11 to one.
  const out = (i: number) => Math.hypot(h.streams.at[3 * i]!, h.streams.at[3 * i + 1]!);
  for (let i = 0; i < h.streams.count; i++) assert.ok(out(i) > 1.5 && out(i) < 30.5, `light ${i} at ${out(i)} kpc`);
  // As they leave, its lights and dark clouds are where the picture has them, no more and no less than it gives up there:
  // nothing is changed for anything else.
  h.apart = false;
  h.to(T / 8 + MYR / 100);
  assert.equal(h.streams.count, 0, "told together, all are with the galaxies");
  const spots = picture();
  const all = total(h.pulled);
  const went = Array.from(spots.lum, (l, i) => ({ i, l: l * takenFrom(h.takes[0]!, spots.at[3 * i]!, spots.at[3 * i + 1]!) })).filter((x) => x.l > 0);
  const given = went.reduce((a, x) => a + x.l, 0);
  const place = (a: ArrayLike<number>, i: number) => [a[3 * i]!, a[3 * i + 1]!, a[3 * i + 2]!];
  // The grains, hardly begun, come after them.
  assert.ok(h.pulled.count >= went.length);
  assert.equal(h.pulled.dark, went.length);
  for (const [k, x] of went.entries()) {
    // Between eight corners a round ring is round to a fiftieth.
    const from = place(spots.at, x.i);
    for (const its of [h.pulled.at, h.pulled.dust!.at]) assert.ok(near(place(its, k), from) < 0.02 * Math.hypot(...from) + 0.02, `light ${k}`);
    assert.ok(Math.abs(h.pulled.lum[k]! / all / (x.l / given) - 1) < 1e-3, `light ${k}`);
  }
  // Drawn out, a light grows with its cell along the sheet, no longer than it may, and its stars stray no further than
  // their own speeds take them.
  h.to(middle_s);
  const longest = Math.max(...Array.from({ length: h.pulled.count }, (_, i) => h.pulled.shape[6 * i]! + h.pulled.shape[6 * i + 1]! + h.pulled.shape[6 * i + 2]!));
  assert.ok(longest > 0.05 && longest <= 2 * (TAILS.longest * 0.1) ** 2 + 0.1 ** 2 + 3 * (TAILS.strays * sheet("host").depth_kpc) ** 2, String(longest));
  h.apart = true;
  h.to(middle_s);
  // Played, a light keeps its place among the corners: none moves faster than they do (a tenth more at the outer edge, half
  // a cell beyond the last of them).
  const before = h.streams.at.slice();
  h.to(middle_s + MYR);
  for (let i = 0; i < h.streams.count; i++) assert.ok(near(before.subarray(3 * i), h.streams.at.subarray(3 * i)) < 0.46, `light ${i} jumped`);
  // Before and after it, nothing.
  for (const t of [T / 8 - MYR, T / 8 + 101 * MYR]) {
    h.to(t);
    assert.deepEqual([h.streams.count + h.pulled.count + h.pulled.dark, h.host], [0, 1]);
  }
  // Once the disc has gone round, its gaps have closed: as much is gone, but from all over it.
  const whole = movingGalaxy({ ...motion, satellites: [], strands: [], turns: [[T / 8, 0, (2 * Math.PI) / (50 * MYR)]] }, { at_s: 0, parts: lit, lit_msun: 1e8, dust: DUST, disc: picture() }, "visible", false, MOTION.most, { read: pulled([sheet("host")]), host_msun: () => 1e8 });
  for (const at of [25, 50]) {
    whole.to(T / 8 + at * MYR);
    assert.ok(Math.abs(drawnBy(whole) / (taken(whole) * each * 1e8) - 1) < 0.02, `${at}`);
  }
  assert.ok(whole.takes[0]!.now < 1e-9 && whole.thinned > 0);
  // The arriving galaxy: what its sheet draws, its body does not, coming in and going too.
  const d = sheet("arriving", { each_msun: [[4e4, 0], [4e4, 0]], shares: [[T / 8, 0.36, 1, 0], [T / 8 + 100 * MYR, 0.36, 1, 0]], strands: [] });
  const a = movingGalaxy({ ...motion, satellites: [motion.satellites[1]!], strands: [] }, { at_s: 0, parts: lit, lit_msun: 1e8, dust: DUST, disc: picture() }, "visible", false, MOTION.most, { read: pulled([d]), host_msun: () => 1e8 });
  for (const t of [T / 8 - MYR, T / 8 + 2 * MYR, T / 8 + 4 * MYR, T / 8 + 20 * MYR]) {
    a.to(t);
    assert.ok(Math.abs((total(a.dwarfs) + total(a.streams) + total(a.pulled)) / (each * SHINES * 1e6) - 1) < 1e-6, `${t}: ${total(a.dwarfs)} ${total(a.streams)}`);
  }
  // As its sheet, which goes with it, begins nothing jumps: its body's lights are where they were.
  const body = satelliteAt(motion.satellites[1]!, T / 8)!.at;
  const its = { ...d, paths: d.paths.map((rows) => rows.map((x) => x.map((v, j) => (j > 0 && j < 4 ? v + body[j - 1]! : v)))) as unknown as TailDisc["paths"] };
  const b = movingGalaxy({ ...motion, satellites: [motion.satellites[1]!], strands: [] }, { at_s: 0, parts: lit, lit_msun: 1e8, dust: DUST, disc: picture() }, "visible", false, MOTION.most, { read: pulled([its]), host_msun: () => 1e8 });
  b.apart = false;
  const [was, is] = [-1, 1].map((k) => (b.to(T / 8 + (k * MYR) / 1000), { n: b.pulled.count, at: Array.from(b.pulled.at.subarray(0, 3 * b.pulled.count), (v, j) => v + b.pulled.centre[j % 3]!) }));
  assert.ok(was!.n > 500 && was!.n <= is!.n, `${was!.n} ${is!.n}`);
  for (let i = 0; i < was!.n; i++) assert.ok(near(was!.at.slice(3 * i, 3 * i + 3), is!.at.slice(3 * i, 3 * i + 3)) < 0.25, `light ${i}`);
  assert.ok(tailShown(d, T / 8 + 4 * MYR) > 0.3 && tailShown(d, T / 8 + 4 * MYR) < 0.7, "half in");
  // Merged since: its stars are in the host's count, so the host gives up what the sheet still draws.
  const m = movingGalaxy({ ...motion, satellites: [], strands: [] }, { at_s: 0, parts: lit, lit_msun: 1e8, dust: DUST, disc: picture() }, "visible", false, MOTION.most, { read: pulled([sheet("arriving", { shares: [[T / 8, 0, 0, 1.6]] })]), host_msun: () => 1e8 });
  m.to(middle_s);
  assert.ok(Math.abs(drawnBy(m) + m.host * each * 1e8 - each * 1e8) < 1e-6 * each * 1e8);
});

test("today's moment is today's still picture: every torn star's strand lies where the galaxy's light has it", async () => {
  const k = nodeKernel();
  try {
    const pack = (p: string) => JSON.parse(readFileSync(new URL(`../../../packs/${p}/pack.json`, import.meta.url), "utf8"));
    const session = await Session.open(k.client, gmSeat(), { id: "h2", seed: "h2" }, ["base-physics", "base-time", "base-reference", "base-manifest"].map(pack));
    const r = await session.galaxyChart({ cell: [0, 0, 0], halo: "halo:milky-way" });
    assert.ok(r.ok, JSON.stringify(r).slice(0, 300));
    const node = r.chart.light!;
    const m = (await session.galaxyMotion(r.chart, MOTION.over_msun))!;
    let met = 0;
    let bodies = 0;
    for (const c of node.children) {
      if (c.part === "satellite") {
        const s = m.satellites.find((s) => s.address === c.address);
        if (!s) continue;
        assert.ok(near(satelliteAt(s, node.at_s)!.at, c.at_kpc) < 0.1, c.address);
        // And as bright: its stars are counted as made, its torn ones as still shining.
        const g = movingGalaxy({ ...m, satellites: [s], strands: [] }, { at_s: 0, parts: node.children, lit_msun: 0 }, "visible", false, 4000);
        g.to(node.at_s);
        const told = 683 * c.light.seen_w;
        assert.ok(Math.abs((total(g.dwarfs) + total(g.pulled)) / told - 1) < 0.05, `${c.address}: ${total(g.dwarfs) + total(g.pulled)} for ${told}`);
        bodies++;
      }
      if (c.part !== "remains" || c.kind === "mixed remains") continue;
      for (const s of m.strands.filter((s) => s.from === c.from)) {
        const beads = c.blobs.filter((b) => b[10] === s.strand);
        const stars = beads.reduce((a, b) => a + b[9]!, 0);
        if (stars < 2e6) continue;
        const at = [0, 1, 2].map((j) => beads.reduce((a, b) => a + b[9]! * b[j]!, 0) / stars);
        const out = beads.reduce((a, b) => a + b[9]! * Math.hypot(b[0]!, b[1]!, b[2]!), 0) / stars;
        const g = movingGalaxy({ ...m, satellites: [], strands: [s] }, { at_s: 0, parts: node.children, lit_msun: 0 }, "visible", false, 4000);
        g.to(node.at_s);
        assert.ok(near(middle(g.streams), at) < 0.12 * out + 0.1, `${c.from} ${s.strand}: ${middle(g.streams)} for ${at}`);
        met++;
      }
    }
    assert.ok(met >= 8, `${met} strands`);
    assert.ok(bodies >= 5, `${bodies} bodies`);
  } finally {
    await k.close();
  }
});

test("tidal dwarfs: one takes its stars off its tail, lives on past it, and is blue while its gas lasts", () => {
  const each = 683 * 1e26;
  const blue = { seen_w: 1e26 * 1e6, linear_srgb: [0.5, 0.9, 2], bands: {} };
  const lit = hostParts(blue, { ...per, seen_w: 1e26 * 1e8 }) as unknown as GalaxyLightPart[];
  const [from_s, end] = [T / 8 + 20 * MYR, T / 8 + 1500 * MYR];
  const w = (more: Partial<TidalDwarf> = {}): TidalDwarf => ({
    from_s,
    to_s: end,
    torn: false,
    gas_msun: 0,
    stars_msun: 5e4,
    uses_gas_s: 500 * MYR,
    reach_kpc: 1,
    takes: [[8, 0.5, 0]],
    path: [[from_s, 30, 0, 0, 0, 0, 0], [end, 60, 0, 0, 0, 0, 0]],
    ...more,
  });
  const of = (d: TidalDwarf) => movingGalaxy({ ...motion, satellites: [], strands: [] }, { at_s: 0, parts: lit, lit_msun: 1e8, lit_sfr: 1, disc: picture() }, "visible", false, MOTION.most, { read: pulled([sheet("host", { to_s: T / 8 + 1000 * MYR, dwarfs: [d] })]), host_msun: () => 1e8 });
  // Forming, formed, as its tail goes and long after: all the old stars are drawn once.
  const g = of(w());
  // The host's own light per M☉ has its young stars in it.
  const all = each * (1e8 + 1e6);
  for (const at of [10, 30, 45, 200, 960, 990, 1200, 1500]) {
    g.to(T / 8 + at * MYR);
    const drawn = total(g.dwarfs) + drawnBy(g) + g.host * all - taken(g) * each * 1e8;
    assert.ok(Math.abs(drawn / all - 1) < 0.03 * RING, `${at}: ${drawn / all}`);
  }
  assert.ok(Math.abs(total(g.dwarfs) / ((all / 1e8) * 5e4) - 1) < 1e-6);
  assert.ok(near(middle(g.dwarfs), [60, 0, 0]) < 0.2, String(middle(g.dwarfs)));
  g.to(from_s - MYR);
  assert.equal(g.dwarfs.count, 0);
  // Its gas makes new stars, bluest and brightest first: light a M☉ a year from the host's own young stars.
  const wet = w({ gas_msun: 1e8, stars_msun: 0, takes: [] });
  const made = tidalStars(wet, from_s + 100 * MYR);
  assert.ok(Math.abs(made.young_a_yr * 1e8 - 1e8 * (1 - Math.exp(-0.2))) < 1 && Math.abs(made.grown) < 1);
  const old = tidalStars(wet, end);
  assert.ok(Math.abs(old.grown + old.young_a_yr * 1e8 - 1e8 * (1 - Math.exp(-(end - from_s) / (500 * MYR)))) < 1);
  const h = of(wet);
  const blueness = () => h.dwarfs.rgb.subarray(0, 3 * h.dwarfs.count).reduce((a, v, i) => a + (i % 3 === 2 ? v : i % 3 === 0 ? -v : 0), 0);
  h.to(from_s + 100 * MYR);
  assert.ok(Math.abs(total(h.dwarfs) / (made.young_a_yr * 683 * 1e26 * 1e6) - 1) < 1e-6);
  assert.ok(blueness() > 0);
  // Pulled apart, it thins out and is gone, and its stars are the tail's again.
  const torn = of(w({ torn: true, to_s: T / 8 + 300 * MYR }));
  torn.to(T / 8 + 301 * MYR);
  assert.equal(torn.dwarfs.count, 0);
  assert.ok(Math.abs(drawnBy(torn) / (taken(torn) * each * 1e8) - 1) < 0.02);
});

test("tails: one still there at the present is drawn whole then, not faded out", () => {
  const now = Number(PRESENT_S);
  const d = sheet("host", { from_s: now - 600 * MYR, to_s: now - 0.6 * MYR, tick_s: 4 * MYR });
  assert.equal(tailShown(d, now), 1);
  assert.equal(tailShown(d, now - 10 * MYR), 1);
  assert.equal(tailShown({ ...d, to_s: now - 5 * MYR }, now), 0);
  assert.ok(tailsShow(pulled([d]), now));
});

test("tails: at rest a galaxy is drawn at the date it is asked for, not at the present", () => {
  const now = Number(PRESENT_S);
  const then = now - 300 * MYR;
  const read = pulled([sheet("host", { from_s: now - 600 * MYR, to_s: now - 0.6 * MYR, tick_s: 4 * MYR })]);
  assert.equal(restMoment(read, now), now);
  assert.equal(restMoment(read, then), then);
  // The meeting over and its tail gone, the chart's own light is that date's; before its first pass the galaxy it meets is
  // already drawn as it is when time plays.
  const over = { ...read, meetings: [{ ...read.meetings[0]!, ends_s: then, discs: [sheet("host", { from_s: then - 200 * MYR, to_s: then + 50 * MYR })] }] };
  assert.equal(restMoment(over, then - 900 * MYR), then - 900 * MYR);
  assert.equal(restMoment(over, then + 40 * MYR), then + 40 * MYR);
  assert.equal(restMoment(over, then + 60 * MYR), null);
  assert.equal(restMoment(null, now), null);
});

test("companions take the colour of the date shown: read again at another date, their light goes smoothly from one to the other", () => {
  const at = (seen_w: number, linear_srgb: [number, number, number]) => motion.satellites.map((s) => ({ part: "satellite", address: s.address, at_kpc: [0, 0, 0], half_kpc: 1, stars_kept: 1, light: { seen_w, linear_srgb, bands: {} } })) as unknown as GalaxyLightPart[];
  const whole = { ...motion, strands: [], satellites: motion.satellites.map((s) => ({ ...s, fate: "survives" as const, path: [[0, [10, 0, 0, 0, 0, 0], 1], [T, [10, 0, 0, 0, 0, 0], 1]] as (typeof s)["path"] })) };
  const late = { at_s: T, parts: at(1e34, [2, 1, 0.5]), lit_msun: 0 };
  const g = movingGalaxy(whole, late);
  g.to(T / 2);
  const old = total(g.dwarfs);
  const blueness = () => g.dwarfs.rgb[2]! / g.dwarfs.rgb[0]!;
  assert.ok(Math.abs(blueness() - 0.25) < 1e-6);
  g.relight({ at_s: T / 4, parts: at(8e34, [0.5, 1, 2]), lit_msun: 0 });
  g.to(T / 4);
  assert.ok(Math.abs(total(g.dwarfs) / old / 8 - 1) < 1e-6);
  assert.ok(Math.abs(blueness() - 4) < 1e-5);
  let was = total(g.dwarfs);
  for (let k = 1; k <= 100; k++) {
    g.to(T / 4 + (0.75 * T * k) / 100);
    const now = total(g.dwarfs);
    assert.ok(now <= was * (1 + 1e-9) && now > was * 0.96, `${k}: ${now / was}`);
    was = now;
  }
});

test("a companion that merges goes over into the galaxy, and is not gone in one frame", () => {
  const merged = { ...motion.satellites[1]!, fate: "merged" as const };
  const g = movingGalaxy({ ...motion, satellites: [merged], strands: [] }, { at_s: 0, parts, lit_msun: 0 });
  const end = merged.path.at(-1)![0];
  const step = MYR * (1000 / 600);
  let last = 0;
  let whole = 0;
  let steps = 0;
  for (let t = end - 5 * step; t < end + MOTION.settles_yr * 3.15576e7 + 5 * step; t += step) {
    g.to(t);
    const now = total(g.dwarfs) + total(g.pulled);
    if (steps++) assert.ok(Math.abs(now - last) < 0.06 * whole, `${(t - end) / MYR}: ${last} to ${now}`);
    whole ||= now;
    last = now;
  }
  assert.ok(whole > 0 && last === 0);
});

test("the disc's turning: smooth through the kernel's rows, its speed too, and steady past them", () => {
  const m = { turns: [[0, -3, 1], [2, -1.5, 0.5], [6, 0, 0.25]] as [number, number, number][] };
  assert.deepEqual([0, 2, 6].map((t) => turnedAt(m, t)), [-3, -1.5, 0]);
  assert.equal(turnedAt(m, 8), 0.5);
  for (const [t, w] of m.turns.map(([t, , w]) => [t, w] as const)) {
    if (t) assert.ok(Math.abs((turnedAt(m, t) - turnedAt(m, t - 1e-6)) / 1e-6 - w) < 1e-5, `into ${t}`);
    if (t < 6) assert.ok(Math.abs((turnedAt(m, t + 1e-6) - turnedAt(m, t)) / 1e-6 - w) < 1e-5, `out of ${t}`);
  }
  assert.equal(turnedAt({ turns: [] }, 5), 0);
  const [x, y] = turnedBy([1, 0, 0], Math.PI / 2);
  assert.ok(Math.abs(x) < 1e-12 && Math.abs(y - 1) < 1e-12);
});
