// A craft pushed by its engines between the kernel's whole seconds (VS6): it moves as the push moves it, and is where
// the kernel has it on every second, whichever part of a second the engines burn for and whichever way time is stepped.
import test from "node:test";
import assert from "node:assert/strict";
import { carried, flownBetween, flownOn, standing, visitFrom, type CraftHere } from "../../views/system-3d/src/crafts.ts";

import { nodeKernel } from "../../ui-contract/test/node-kernel.ts";
import { gmSeat } from "../../ui-contract/src/seat.ts";
import { Session } from "../../ui-contract/src/session.ts";
import type { PackDoc } from "../../ui-contract/src/physics.ts";
import { readFileSync } from "node:fs";
import { CraftModels } from "../../views/system-chart/src/crafts-here.ts";

type V3 = [number, number, number];
type Place = { r_m: V3; v_m_s: V3 };
const near = (a: readonly number[], b: readonly number[], e = 1e-6) => assert.ok(a.every((x, i) => Math.abs(x - b[i]!) <= e), `${a} is not ${b}`);
const G = 500 * 9.80665;
const START: Place = { r_m: [4e8, -2e7, 5], v_m_s: [3e3, 1e4, -20] };
/** Where a craft is `t` on, pushed at `a` from `from` to `to`, and otherwise left alone. */
const pushed = (a: V3, from: number, to: number, t: number): Place => {
  const on = Math.min(Math.max(t - from, 0), to - from);
  const after = Math.max(0, t - to);
  return { r_m: START.r_m.map((r, i) => r + START.v_m_s[i]! * t + a[i]! * (on * on * 0.5 + on * after)) as V3, v_m_s: START.v_m_s.map((v, i) => v + a[i]! * on) as V3 };
};
const A: V3 = [G * 0.6, 0, G * 0.8];
const TIMES = [0, 0.05, 0.25, 0.5, 0.75, 0.95, 1];

test("a craft gone to is first seen whole, whichever way it lies in the part of the picture nothing covers", () => {
  const fovY = 0.7;
  for (const clear of [1, 0.6, 0.3]) {
    // Its end, seen square on from there, is inside the clear part's edge, and not lost far inside it.
    const edge = Math.tan(fovY / 2) * clear;
    const end = 62 / visitFrom(62, fovY, clear);
    assert.ok(end < edge && end > 0.7 * edge, `${clear}: ${end} of ${edge}`);
  }
});

test("one told which way to face keeps its roof where it was when its engines light", () => {
  // Low over a world, tail first and roof outward: the engines' own way of standing it is belly outward.
  const c = { id: "a", name: "a", words: "", with: "w", near: { r_m: [6.5e6, 0, 0], v_m_s: [0, 7500, 0] }, sun: [0, 0, 1], model: null } as unknown as CraftHere;
  const burn = { throttle: 1, along: [0, -1, 0] as V3 };
  const roof = (x: CraftHere) => standing([x], 0)[0]!.axes![2];
  near(roof({ ...c, burn }), [-1, 0, 0]);
  const heading = { of: "sky" as const, x: [0.05, -1, 0] as V3, y: [0, 0, -1] as V3 };
  near(roof({ ...c, burn, heading }), [1, 0, 0]);
  near(standing([{ ...c, burn, heading }], 0)[0]!.axes![0], burn.along);
  // Told to face along its own upright, it has no such side to keep.
  near(roof({ ...c, burn, heading: { of: "sky", x: [1, 0, 0], y: [0, 1, 0] } }), [-1, 0, 0]);
});

test("a beetle at 500 g leaves smoothly: 6 m in a twentieth of a second, 613 m in half", () => {
  const b = pushed(A, 0, 9, 1);
  const gone = (t: number) => Math.hypot(...flownBetween(START, b, 1, t).r_m.map((x, i) => x - START.r_m[i]! - START.v_m_s[i]! * t));
  assert.ok(Math.abs(gone(0.05) - 6.13) < 0.01, `${gone(0.05)}`);
  assert.ok(Math.abs(gone(0.5) - 612.9) < 0.1, `${gone(0.5)}`);
  // What was drawn before: straight on for the whole second, then 2.4 km at once.
  assert.ok(Math.abs(Math.hypot(...flownOn(START.r_m, START.v_m_s, 1).r_m.map((x, i) => x - b.r_m[i]!)) - 2451.7) < 0.1);
});

test("engines lit or cut inside a second push for that part of it alone", () => {
  for (const [from, to] of [[0, 9], [0.3, 9], [0.9, 9], [-9, 0.2], [-9, 0.7], [0, 0]] as const) {
    const lit = (t: number) => pushed(A, Math.max(0, from), Math.min(to, 9), t);
    const b = lit(1);
    for (const t of TIMES) {
      const p = flownBetween(START, b, 1, t);
      near(p.r_m, lit(t).r_m, 1e-2);
      near(p.v_m_s, lit(t).v_m_s, 1e-2);
    }
  }
});

test("a burn kept as an instant is met without a bulge", () => {
  // The kernel turns it at the second itself: straight on until then.
  const b: Place = { r_m: flownOn(START.r_m, START.v_m_s, 1).r_m, v_m_s: [9e3, 1e4, -20] };
  for (const t of [0.2, 0.6, 0.99]) near(flownBetween(START, b, 1, t).r_m, flownOn(START.r_m, START.v_m_s, t).r_m, 1e-5);
});

test("it meets the kernel at both ends, whatever happened between, with no step in the way", () => {
  // Turning over from one push to the other, and a pull that is not along the push.
  const over = pushed(A, 0, 0.5, 0.5);
  const b: Place = { r_m: over.r_m.map((r, i) => r + over.v_m_s[i]! * 0.5 - A[i]! * 0.125 + (i === 1 ? 40 : 0)) as V3, v_m_s: over.v_m_s.map((v, i) => v - A[i]! * 0.5) as V3 };
  near(flownBetween(START, b, 1, 0).r_m, START.r_m);
  near(flownBetween(START, b, 1, 1).r_m, b.r_m);
  let last = START.r_m;
  for (let t = 0.01; t < 1.005; t += 0.01) {
    const r = flownBetween(START, b, 1, t).r_m;
    assert.ok(Math.hypot(...r.map((x, i) => x - last[i]!)) < 0.01 * (Math.hypot(...START.v_m_s) + G), `a step at ${t}`);
    last = r;
  }
});

test("a reading that is late to come is waited for under the same push, and stepping back goes back under it", () => {
  const b = pushed(A, 0, 9, 1);
  near(flownBetween(START, b, 1, 1.3).r_m, pushed(A, 0, 9, 1.3).r_m, 1e-3);
  // Burning since before the first reading, too: stepped back a quarter of a second.
  const back = flownBetween(START, b, 1, -0.25);
  near(back.r_m, START.r_m.map((r, i) => r - START.v_m_s[i]! * 0.25 + A[i]! * 0.03125), 1e-3);
  // One whose engines were cut goes straight on.
  const cut = pushed(A, 0, 0.4, 1);
  near(flownBetween(START, cut, 1, 1.5).r_m, pushed(A, 0, 0.4, 1.5).r_m, 1e-2);
});

test("a clock stopped between two seconds leaves it where it was, and another date's reading is not carried on", () => {
  const b = pushed(A, 0, 9, 1);
  const c = { id: "c", name: "c", words: "", with: "star", near: START, then: { ...b, after_s: 1 }, course: true, sun: [1, 0, 0], model: null } as unknown as CraftHere;
  near(carried(c, 0.5, false).near.r_m, carried(c, 0.5, true).near.r_m, 0);
  assert.equal(carried(c, 5000, false), c);
});

test("it is where the kernel has it halfway between two of the kernel's own places, as its engines light, burn and are cut", async () => {
  const k = nodeKernel();
  try {
    const pack = (p: string) => JSON.parse(readFileSync(new URL(`../../../${p}`, import.meta.url), "utf8")) as PackDoc;
    const s = await Session.open(k.client, gmSeat(), { id: "kestrel", seed: "k" }, ["packs/base-physics/pack.json", "packs/base-reference/pack.json", "packs/base-nav/pack.json"].map(pack));
    const here = "u:kestrel/sys:t";
    const [star, craft] = [`${here}/star:0`, `${here}/construct:john`];
    const facts = Object.entries({ [here]: { "system.age": 1.45e17 }, [star]: { name: "Star", "body.kind": "star", "body.mass": 1.989e30, "body.radius": 6.957e8 }, [craft]: { name: "John", "construct.mass": 900 } });
    const set = await s.send({ kind: "set_values", edits: facts.flatMap(([subject, f]) => Object.entries(f).map(([field, value]) => ({ address: subject, field, value }))), at_yr: 0, evidence: "authored" } as unknown as Parameters<typeof s.send>[0]);
    assert.equal(set.status, "applied", JSON.stringify(set));
    // Two burns of twenty seconds at 500 g, with a coast between them.
    const course = { kind: "two_burns", from_m: START.r_m.map((x) => x * 400), v_m_s: START.v_m_s, burn_s: 20, first_m_s2: A, second_m_s2: A.map((x) => -x) };
    const w = await s.logFlight({ construct: craft, at_s: 3000, piece: { from_s: 3000, to_s: 3100, mark: "planned", state: { kind: "course", course } } } as unknown as Parameters<typeof s.logFlight>[0]);
    assert.ok(w.ok, JSON.stringify(w));
    const read = async (at_s: number) => {
      const r = await s.shipsAt({ at_s, system: here });
      assert.ok(r.ok, JSON.stringify(r));
      return r.ships;
    };
    for (const at_s of [3000, 3010, 3019, 3050, 3079, 3090]) {
      const [a, half, b] = [await read(at_s), await read(at_s + 1), await read(at_s + 2)];
      const c = CraftModels.placed(a, b)[0]!;
      assert.ok(c?.then, JSON.stringify(a));
      const there = CraftModels.placed(half)[0]!.near;
      near(carried(c, 1, true).near.r_m, there.r_m, 0.01);
      near(carried(c, 1, true).near.v_m_s, there.v_m_s, 0.01);
      near(carried(c, 2, true).near.r_m, CraftModels.placed(b)[0]!.near.r_m, 0.01);
    }
  } finally {
    await k.close();
  }
});
