import { test } from "node:test";
import assert from "node:assert/strict";
import { GIVEN, keptShare, softVolumes, splitVolume, widest, type Cov, type SoftVolume, type SplitLook, type VolumeRoots } from "../src/soft-volumes.ts";
import type { Vec3 } from "../src/frames.ts";

// Test data, not physics: a tilted, stretched cloud.
const LOOK: SplitLook = { children: 7, apart: 0.75, clumpy: 0.8, deepest: 5, from: 0.3 };
const COV: Cov = [4, 1, 0.5, 1.2, 0.3, -0.1];
const cloud = (at: Vec3 = [10, -3, 1], key = 77): SoftVolume => ({ key, at, cov: COV, amount: [3, 2, 1], depth: 0 });
const near = (a: number, b: number, tol: number, what: string) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`);
const rootsOf = (vs: SoftVolume[]): VolumeRoots => ({ at: Float32Array.from(vs.flatMap((v) => v.at)), wide: Float32Array.from(vs, (v) => widest(v.cov)), root: (i) => vs[i]! });

test("children hold the parent's amount between them, at its middle and as wide", () => {
  const v = cloud();
  const c = splitVolume(v, LOOK);
  assert.equal(c.length, 7);
  for (let k = 0; k < 3; k++) near(c.reduce((s, x) => s + x.amount[k]!, 0), v.amount[k]!, 1e-12, "amount");
  const w = c.map((x) => x.amount[0] / v.amount[0]);
  for (let k = 0; k < 3; k++) near(c.reduce((s, x, i) => s + w[i]! * x.at[k]!, 0), v.at[k]!, 1e-9, "middle");
  // Over many clouds the spread between children and within them adds up to the parent's own shape.
  const got = [0, 0, 0, 0, 0, 0];
  const N = 4000;
  for (let n = 0; n < N; n++) {
    for (const x of splitVolume(cloud([0, 0, 0], 1000 + n), LOOK)) {
      const s = x.amount[0] / v.amount[0] / N;
      const [a, b, d] = x.at;
      [a * a, b * b, d * d, a * b, a * d, b * d].forEach((q, k) => (got[k]! += s * (q + x.cov[k]!)));
    }
  }
  got.forEach((q, k) => near(q, COV[k]!, 0.12, `shape ${k}`));
  assert.ok(Math.max(...w) > 2 * Math.min(...w), "some are clumps and some are wisps");
});

test("the same key always gives the same children, and another key others", () => {
  assert.deepEqual(splitVolume(cloud(), LOOK), splitVolume(cloud(), LOOK));
  assert.notDeepEqual(splitVolume(cloud(), LOOK)[0]!.at, splitVolume(cloud(undefined, 78), LOOK)[0]!.at);
});

test("the longest width is the shape's own", () => {
  near(widest([9, 4, 1, 0, 0, 0]), 3, 1e-9, "along an axis");
  near(widest([5, 5, 1, 4, 0, 0]), 3, 1e-9, "turned");
  near(widest([2, 2, 2, 0, 0, 0]), Math.SQRT2, 1e-9, "round");
});

test("a volume's whole amount is on the picture at every distance on the way in", () => {
  const v = cloud([0, 0, 0]);
  const vol = softVolumes([{ roots: rootsOf([v]), look: LOOK }], { most: 20000 });
  const w = widest(COV);
  let last = 0;
  for (let d = 40; d > 0.5; d *= 0.93) {
    const eye: Vec3 = [d, 0.3 * d, 0.1 * d];
    const size = w / Math.hypot(...eye);
    const { volumes: live } = vol.live(eye);
    const sum = live.reduce((s, x) => s + x.weight * x.v.amount[1], keptShare(size, LOOK) * v.amount[1]);
    near(sum, v.amount[1], 1e-6, `at ${d}`);
    // No jump: from one step to the next no volume's weight leaps in from nothing.
    if (live.length && last === 0) assert.ok(live.every((x) => x.weight < 0.2), "the first children come in faintly");
    last = live.length;
    // Nothing is drawn larger than it was made for, but the smallest.
    for (const x of live) assert.ok(x.v.depth === LOOK.deepest || widest(x.v.cov) / x.distance < LOOK.from * GIVEN + 1e-9);
  }
  assert.ok(last > 7, "and close in it is many");
});

test("past the budget detail waits, evenly and without a jump, and every amount is still kept", () => {
  const vs = Array.from({ length: 3000 }, (_, i) => cloud([(i % 60) - 30, Math.floor(i / 60) - 25, 0], i + 1));
  const roots = rootsOf(vs);
  const vol = softVolumes([{ roots, look: LOOK }], { most: 600 });
  const seen = (eye: Vec3) => {
    const { volumes, ease } = vol.live(eye);
    assert.ok(volumes.length <= 600, `${volumes.length} volumes`);
    assert.ok(vol.held <= 300, `${vol.held} held`);
    assert.ok(ease > 1, "it asks for more than there is room for");
    let want = 0;
    for (let i = 0; i < vs.length; i++) want += (1 - keptShare(roots.wide[i]! / Math.hypot(vs[i]!.at[0] - eye[0], vs[i]!.at[1] - eye[1], eye[2]) / ease, LOOK)) * 3;
    near(volumes.reduce((s, l) => s + l.weight * l.v.amount[0], 0), want, 1e-3 * want, "amount");
    return { ease, first: JSON.stringify(volumes) };
  };
  let last = seen([-20, 0.2, 3]);
  const begun = last;
  for (let x = -19.95; x < -15; x += 0.05) {
    const now = seen([x, 0.2, 3]);
    assert.ok(Math.abs(Math.log(now.ease / last.ease)) < 0.12, `the wait moves gently: ${last.ease} to ${now.ease}`);
    last = now;
  }
  // The same place shows the same clouds whichever way it was reached.
  assert.equal(seen([-20, 0.2, 3]).first, begun.first);
});

test("what the picture cannot show is left out, and nothing it can", () => {
  const vs = Array.from({ length: 200 }, (_, i) => cloud([40 * Math.cos(i), 40 * Math.sin(i), (i % 7) * 4 - 12], i + 1));
  const make = () => softVolumes([{ roots: rootsOf(vs), look: { ...LOOK, from: 0.03 } }], { most: 1e6 });
  const eye: Vec3 = [1, 2, 0];
  const half = 0.5;
  const all = make().live(eye).volumes;
  const some = make().live(eye, { forward: [1, 0, 0], half }).volumes;
  assert.ok(some.length < all.length / 2, `${some.length} of ${all.length}`);
  const got = new Set(some.map((x) => x.v.key));
  for (const x of all) {
    const angle = Math.acos((x.v.at[0] - eye[0]) / x.distance);
    if (angle < half) assert.ok(got.has(x.v.key), "one whose middle is on the picture is kept");
  }
});
