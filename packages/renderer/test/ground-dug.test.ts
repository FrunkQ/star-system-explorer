// Hollows dug under the ground (DG2): each joins every hollow it meets, so from inside there is only air until rock.
import { test } from "node:test";
import assert from "node:assert/strict";
import { dugSolid, hollowsAmong, hollowVolume, withHollows, type CaveGround, type DugHollow } from "../src/ground-dug.ts";
import { caveSolids, DARKEST, inHole, standAt, type GroundSolid } from "../src/ground-solids.ts";
import { caveLooks } from "../src/cave-looks.ts";
import { viewLooks } from "../src/ground-air.ts";
import { curveDrop } from "../src/surface-patch.ts";

const R = 1.7e6;
const g: CaveGround = { groundZ: () => 100, rockAt: () => [0.2, 0.2, 0.2], radius_m: R };
// A natural passage running east with a bend, 30 m of rock over its roof.
const survey = {
  passages: [
    {
      id: "cave",
      kind: "lava-tube",
      nodes: [
        { x_m: 0, y_m: 0, ground_m: 100, floor_m: 60 },
        { x_m: 100, y_m: 0, ground_m: 100, floor_m: 60 },
        { x_m: 200, y_m: 40, ground_m: 100, floor_m: 58 },
      ],
      segments: [
        { from: 0, to: 1, width_m: 10, height_m: 8, roofed: true },
        { from: 1, to: 2, width_m: 10, height_m: 8, roofed: true },
      ],
    },
  ],
};
const natural = caveSolids(survey, g.groundZ, g.rockAt, R);
const chamber: DugHollow = { id: "room", points: [{ x: 50, y: 3, floor_m: 60 }], half_m: 14, high_m: 16, open: false };
const shaft: DugHollow = { id: "shaft", points: [{ x: 80, y: 0, floor_m: 60 }], half_m: 3, high_m: 8, open: true };
const tunnel: DugHollow = { id: "tunnel", points: [{ x: 150, y: 20, floor_m: 59 }, { x: 150, y: 120, floor_m: 65 }], half_m: 2, high_m: 3, open: false };
const wider: DugHollow = { id: "wider", points: [{ x: 10, y: 0, floor_m: 60 }, { x: 30, y: 0, floor_m: 60 }], half_m: 9, high_m: 11, open: false };

/** How far along a ray from `from` the first drawn face is, and the first back of one (backs are not drawn). */
function firstFace(solids: readonly GroundSolid[], from: readonly number[], dir: readonly number[]): { t: number; back: number } {
  const best = { t: Infinity, back: Infinity };
  for (const { mesh: m } of solids)
    for (let k = 0; k < m.indices.length; k += 3) {
      const [a, b, c] = [0, 1, 2].map((q) => {
        const i = m.indices[k + q]! * 3;
        const [x, y] = [m.positions[i]!, m.positions[i + 1]!];
        return [x, y, m.positions[i + 2]! + curveDrop(Math.hypot(x, y), R)];
      }) as [number[], number[], number[]];
      const s = (p: readonly number[], q: readonly number[]) => [p[0]! - q[0]!, p[1]! - q[1]!, p[2]! - q[2]!];
      const x = (p: readonly number[], q: readonly number[]) => [p[1]! * q[2]! - p[2]! * q[1]!, p[2]! * q[0]! - p[0]! * q[2]!, p[0]! * q[1]! - p[1]! * q[0]!];
      const d = (p: readonly number[], q: readonly number[]) => p[0]! * q[0]! + p[1]! * q[1]! + p[2]! * q[2]!;
      const [e1, e2] = [s(b, a), s(c, a)];
      const h = x(dir, e2);
      const det = d(e1, h);
      if (Math.abs(det) < 1e-12) continue;
      const o = s(from, a);
      const u = d(o, h) / det;
      const q = x(o, e1);
      const v = d(dir, q) / det;
      if (u < -1e-9 || v < -1e-9 || u + v > 1 + 1e-9) continue;
      const t = d(e2, q) / det;
      if (t > 1e-6) (d(x(e1, e2), dir) < 0 ? (best.t = Math.min(best.t, t)) : (best.back = Math.min(best.back, t)));
    }
  return best;
}
/** Directions spread evenly over the sphere. */
const spread = Array.from({ length: 1500 }, (_, i) => {
  const z = 1 - (2 * i + 1) / 1500;
  const a = i * Math.PI * (3 - Math.sqrt(5));
  const r = Math.sqrt(1 - z * z);
  return [r * Math.cos(a), r * Math.sin(a), z];
});
/**
 * Rays from inside that get out through a gap: they meet the back of a wall well before any drawn face (a lip of a few
 * centimetres where two hollows meet is no gap), or nothing at all and no opening to the sky.
 */
const leaks = (solids: readonly GroundSolid[], from: readonly number[]) =>
  spread.filter((d) => {
    const f = firstFace(solids, from, d);
    if (f.t < Infinity) return f.back < f.t - 1;
    const up = (100 - from[2]!) / d[2]!;
    return !(up > 0 && solids.some((s) => s.holes.some((h) => inHole(h, from[0]! + d[0]! * up, from[1]! + d[1]! * up))));
  }).length;

test("a chamber, a shaft, a tunnel and a widened stretch open into the cave with no rock left between and no gap", () => {
  const all = withHollows(natural, [chamber, shaft, tunnel, wider], g);
  assert.equal(all.length, 5);
  for (const [name, p] of Object.entries({ room: [50, 3, 66], "where the room meets the cave": [62, 1, 63], "under the shaft": [80, 0, 62], "up the shaft": [80, 0, 85], "in the tunnel": [150, 60, 62.5], "where the tunnel starts": [150, 21, 61], "the wide stretch": [20, 6, 63], "the bend": [101, 1, 63] })) assert.ok(leaks(all, p) <= 2, `${name}: ${leaks(all, p)} of ${spread.length} rays`);
  // Down the cave from the wide stretch, through the room, to the far end: nothing stands across it.
  const f = firstFace(all, [12, 0, 63], [1, 0, 0]);
  assert.ok(f.t > 80, `clear for ${f.t} m`);
  // From the cave's floor straight up the shaft: sky.
  assert.equal(firstFace(all, [80, 0, 61], [0, 0, 1]).t, Infinity);
});

test("without the joining the rock stands across them (the check above can fail)", () => {
  const apart = [...natural, ...[chamber, shaft, tunnel, wider].map((h) => dugSolid(h, g)!)];
  assert.ok(firstFace(apart, [12, 0, 63], [1, 0, 0]).t < 80);
});

test("the cave itself is not changed, and one nothing meets is handed back as it was", () => {
  const before = natural[0]!.mesh.indices.slice();
  withHollows(natural, [chamber, shaft], g);
  assert.deepEqual(natural[0]!.mesh.indices, before);
  const far: DugHollow = { ...chamber, points: [{ x: 50, y: 300, floor_m: 60 }] };
  assert.equal(withHollows(natural, [far], g)[0], natural[0]);
  assert.deepEqual(withHollows(natural, [], g), natural);
});

test("one walks from the cave into what was dug, and drops down a shaft", () => {
  const all = withHollows(natural, [chamber, shaft, tunnel], g);
  assert.equal(standAt(all, 50, 13, 60, 100), 60, "in the room beyond the cave's wall");
  assert.equal(standAt(all, 50, 13, 100, 100), 100, "on the ground over it");
  assert.equal(standAt(all, 80, 0, 100, 100), 60, "down the shaft");
  assert.ok(Math.abs(standAt(all, 150, 70, 62, 100) - 62) < 0.1, "along the tunnel");
});

test("daylight comes down the shaft into the cave and fades along it", () => {
  const share = (solids: readonly GroundSolid[], x: number) => {
    const m = solids[0]!.mesh;
    let [best, s] = [Infinity, 0];
    for (let i = 0; i < m.positions.length / 3; i++) {
      const d = Math.hypot(m.positions[i * 3]! - x, m.positions[i * 3 + 1]!, m.positions[i * 3 + 2]! - 60);
      if (d < best) ((best = d), (s = m.cave[i * 4 + 3]!));
    }
    return s;
  };
  const all = withHollows(natural, [{ ...shaft, half_m: 15 }], g);
  assert.ok(Math.abs(share(natural, 60) - DARKEST) < 1e-9);
  assert.ok(share(all, 60) > share(all, 40) && share(all, 40) > DARKEST, `${share(all, 60)} ${share(all, 40)}`);
  // 15 m wide each side and 40 m deep, its foot sees an eighth of the sky; past the opening, less.
  assert.ok(share(all, 60) < 0.125, `${share(all, 60)}`);
});

test("a room too near the surface falls open, and a tunnel from the ground starts as an open ramp", () => {
  const shallow = dugSolid({ ...chamber, points: [{ x: 0, y: 0, floor_m: 84 }] }, g)!;
  assert.ok(shallow.holes.length && shallow.open);
  const ramp = dugSolid({ id: "ramp", points: [{ x: 0, y: 0, floor_m: 100 }, { x: 100, y: 0, floor_m: 80 }], half_m: 2, high_m: 3, open: false }, g)!;
  assert.ok(ramp.holes.some((h) => inHole(h, 8, 0)) && !ramp.holes.some((h) => inHole(h, 40, 0)));
  assert.ok(Math.abs(standAt([ramp], 10, 0, 98, 100) - 98) < 0.01);
});

test("the rock dug out is the hollow's own size", () => {
  // Half the arch: 0.6 + 0.85 × 0.32 + 0.35 × 0.08 = 0.9 of its box.
  assert.ok(Math.abs(hollowVolume({ ...tunnel, points: [{ x: 0, y: 0, floor_m: 60 }, { x: 100, y: 0, floor_m: 60 }] }, g.groundZ) - 0.9 * 4 * 3 * 100) < 1e-6);
  assert.ok(Math.abs(hollowVolume(shaft, g.groundZ) - Math.PI * 9 * 40) < 1e-6);
  const v = hollowVolume(chamber, g.groundZ) / (Math.PI * 14 * 14 * 16);
  assert.ok(v > 0.8 && v < 0.9, `${v}`);
});

test("hollows are read from the record's groundworks near the site, and nothing else is", () => {
  const shape = { line: [[1, 2]] as [number, number][], half_width_m: 5, side_m: 0, change: { to_m: [40] }, only: "dig" as const };
  const got = hollowsAmong([{ id: "a", shape: { ...shape, under: { high_m: 6 } } }, { id: "b", shape }], (la, lo) => [la * 10, lo * 10], 100);
  assert.deepEqual(got, [{ id: "a", points: [{ x: 10, y: 20, floor_m: 40 }], half_m: 5, high_m: 6, open: false }]);
  assert.deepEqual(hollowsAmong([{ id: "a", shape: { ...shape, under: { high_m: 6 } } }], () => [500, 0], 100), []);
});

test("where a natural tube changes size, by a lot or by a hair, rock closes the step all round it", () => {
  // As surveyed under the Moon: 122, 121 and 88 m wide, then higher but no wider.
  const sizes = [[122.2, 73.3], [121.4, 72.9], [88.1, 52.9], [88.1, 60]] as const;
  const at = [[0, 0], [100, 0], [190, 45], [280, 45], [380, 45]] as const;
  const tube = caveSolids(
    {
      passages: [
        {
          id: "tube",
          kind: "lava-tube",
          nodes: at.map(([x_m, y_m]) => ({ x_m, y_m, ground_m: 100, floor_m: 0 })),
          segments: sizes.map(([width_m, height_m], i) => ({ from: i, to: i + 1, width_m, height_m, roofed: true })),
        },
      ],
    },
    g.groundZ,
    g.rockAt,
    R,
  );
  const wide: DugHollow = { id: "wide", points: [{ x: 150, y: 25, floor_m: 0 }, { x: 230, y: 45, floor_m: 0 }], half_m: 65, high_m: 78, open: false };
  // Along the wall at each joint too: a slit is a few tenths of a metre, which spread rays can miss.
  const down = (s: readonly GroundSolid[], from: readonly number[]) => {
    let n = 0;
    for (let a = 0; a < 360; a += 0.1) {
      const [c, q] = [Math.cos((a * Math.PI) / 180), Math.sin((a * Math.PI) / 180)];
      for (const up of [0.02, 0.2]) {
        const f = firstFace(s, from, [c, q, up]);
        if (f.t === Infinity || f.back < f.t - 1) n++;
      }
    }
    return n;
  };
  for (const x of [[60, 0, 10], [150, 25, 10], [330, 45, 10]] as const) {
    assert.ok(leaks(tube, x) <= 2, `from ${x}: ${leaks(tube, x)} of ${spread.length} rays`);
    assert.ok(down(tube, x) <= 2, `from ${x}, level: ${down(tube, x)}`);
    const dug = withHollows(tube, [wide], g);
    assert.ok(leaks(dug, x) <= 2, `widened, from ${x}: ${leaks(dug, x)} of ${spread.length} rays`);
  }
});

test("from inside, the camera's meter reads the cave's walls and the way out, not the sunlit ground over its roof", () => {
  const all = withHollows(natural, [chamber, shaft], g);
  const rock = caveLooks(all, [50, 3, 61.7], g.groundZ)!;
  for (const d of spread.filter((_, i) => i % 7 === 0)) {
    const met = rock(d);
    const drawn = firstFace(all, [50, 3, 61.7], d);
    if ("out_m" in met) assert.ok(drawn.t === Infinity || drawn.t > met.out_m - 1, `${d}: out at ${met.out_m}, drawn ${drawn.t}`);
    else (assert.ok(Math.abs(met.dist_m - drawn.t) < 1, `${d}: ${met.dist_m} m, drawn ${drawn.t}`), assert.ok(met.share < 0.6));
  }
  // Up the shaft: out at the ground.
  const up = caveLooks(all, [80, 0, 61], g.groundZ)!([0, 0, 1]);
  assert.ok("out_m" in up && Math.abs(up.out_m - 39) < 0.1);
  // On the ground above, no cave is in the way.
  assert.equal(caveLooks(all, [50, 3, 101.7], g.groundZ), null);
  // A view along the cave: every look ends on rock within it. Without the cave they all meet the ground overhead.
  const view = { eye: [20, 0, 61.7], forward: [-1, 0, 0], up: [0, 0, 1], fovY: 1, aspect: 1.5 };
  const looks = viewLooks(view, g.groundZ, () => ({ albedo: 0.1 }), caveLooks(all, view.eye, g.groundZ));
  assert.ok(looks.every((l) => l.hit && l.hit.z_m < 69 && l.hit.share !== undefined));
  assert.ok(viewLooks(view, g.groundZ, () => ({ albedo: 0.1 })).every((l) => l.hit?.z_m === 100));
});

test("what is left of a wall has no corner on another face's edge, where a pixel of what lies beyond would show", () => {
  for (const { id, mesh: m } of withHollows(natural, [chamber, shaft, tunnel, wider], g)) {
    const P = (i: number) => [m.positions[i * 3]!, m.positions[i * 3 + 1]!, m.positions[i * 3 + 2]!] as const;
    const name = (p: readonly number[]) => p.map((v) => v.toFixed(4)).join();
    const used = [...new Map([...m.indices].map((i) => [name(P(i)), P(i)])).values()];
    // A sliver between the edge and the corner joins them.
    const faces = new Set(Array.from({ length: m.indices.length / 3 }, (_, t) => [0, 1, 2].map((k) => name(P(m.indices[t * 3 + k]!))).sort().join("|")));
    let bad = 0;
    for (let t = 0; t < m.indices.length; t++) {
      const [a, b] = [P(m.indices[t]!), P(m.indices[t % 3 === 2 ? t - 2 : t + 1]!)];
      const d = b.map((v, k) => v - a[k]!);
      const l = Math.hypot(...d);
      for (const c of l > 0.02 ? used : []) {
        const s = c.reduce((q, v, k) => q + (v - a[k]!) * d[k]!, 0) / (l * l);
        if (s * l > 0.01 && (1 - s) * l > 0.01 && Math.hypot(...c.map((v, k) => a[k]! + s * d[k]! - v)) < 0.0005 && !faces.has([a, b, c].map(name).sort().join("|"))) bad++;
      }
    }
    assert.equal(bad, 0, id);
  }
});
