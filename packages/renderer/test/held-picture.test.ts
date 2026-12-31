// A craft held over a world with a line let down (HL1): the picture follows the kernel's run and adds nothing to it.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stackPalette, type LineHangs, type ShipState } from "../../ui-contract/src/index.ts";
import { heldAxes, HeldMotion, rideDown, smoothLine, thrown, toEast, type V3 } from "../src/held-picture.ts";
import { wispsAbout } from "../src/wisps.ts";
import { partsLetDown, letsDown } from "../src/let-down.ts";
import type { BuildRecipe } from "../src/ship-build.ts";

const text = (p: string) => readFileSync(new URL(`../../../${p}`, import.meta.url), "utf8");
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const near = (a: readonly number[], b: readonly number[], tol = 1e-9) => assert.ok(a.every((x, i) => Math.abs(x - b[i]!) < tol), `${a} and ${b}`);
const run = (jolt: (i: number) => V3) => ({ step_s: 0.05, shape_step_s: 0.5, moments: Array.from({ length: 400 }, (_, i) => ({ rock_deg: [Math.sin(i / 20), 0], jolt_g: jolt(i), pull_n: 1000, end_way: [Math.sin(i / 30), 0, Math.cos(i / 30)] })), shapes: Array.from({ length: 40 }, (_, i) => [[0, 0, 0], [-i, 0, -100]]) });
const hangs = (r: unknown) => ({ ship: { lean_deg: 30, felt_g: 1.4 }, line: { shape_m: [[0, 0, 0], [0, 0, -100]], pull_n: 900 }, run: r }) as unknown as LineHangs;

test("nothing shakes her, and she does not move; a jolt throws her and the pilot brings her back", () => {
  assert.ok(thrown(run(() => [0, 0, 0]) as never).every((p) => p.every((x) => x === 0)));
  const p = thrown(run((i) => (i < 4 ? [0, 0, 0.3] : [0, 0, 0])) as never);
  assert.ok(Math.max(...p.map((x) => x[2])) > 0.1);
  assert.ok(Math.abs(p.at(-1)![2]) < 1e-3, `${p.at(-1)}`);
});

test("the run goes round with no jump, and her lean is the kernel's", () => {
  const m = new HeldMotion(hangs(run(() => [0, 0, 0])));
  const [a, b] = [m.at(m.loop_s - 1e-6), m.at(m.loop_s + 1e-6)];
  near([a.lean, ...a.line[1]!], [b.lean, ...b.line[1]!], 1e-3);
  assert.ok(Math.abs(m.at(10).lean - ((30 + Math.sin(10)) * Math.PI) / 180) < 1e-3);
  assert.equal(m.at(null).lean, Math.PI / 6);
  assert.equal(new HeldMotion(hangs(undefined)).at(7).pull_n, 900, "with no run she flies steadily");
});

test("her nose leans the way she flies, and the side the line is made fast on is turned away from it", () => {
  near(toEast([1, 0, 0], 90), [1, 0, 0]);
  near(toEast([1, 0, 0], 0), [0, 1, 0]);
  const [x, y, z] = heldAxes({ lean: Math.PI / 6, left: 0.1 }, 90, [0.6, 0.8]);
  for (const [p, q] of [[x, y], [y, z], [z, x]] as [V3, V3][]) assert.ok(Math.abs(dot(p, q)) < 1e-9);
  assert.ok(x[0] > 0.45 && x[2] > 0.8, `${x}`);
  const fast = y.map((c, k) => 0.6 * c + 0.8 * z[k]!);
  assert.ok(fast[0]! < -0.8, `${fast}`);
});

test("a line drawn smooth still goes through every weight it is followed as", () => {
  const line: V3[] = [[0, 0, 0], [-1, 0, -3], [-4, 1, -5], [-9, 1, -6]];
  const s = smoothLine(line, 8);
  line.forEach((p, i) => near(s[i * 8]!, p));
});

test("only what a state lets a kilometre or more down is let down, and it leaves the ship", () => {
  assert.equal(letsDown({ mounts: { a: { let_out_m: 40 } } }), null);
  const other = JSON.parse(text("store-packs/hail-mary/pack.json")).provides.other;
  const mary = other.designs.find((d: { id: string }) => d.id === "fan.hail-mary.hail-mary");
  const state = mary.states.find((s: ShipState) => s.id === "sampling") as ShipState;
  assert.deepEqual(letsDown(state), { key: "sampler", length_m: 10000 });
  const palette = stackPalette(JSON.parse(text("packs/base-parts/pack.json")).provides.other.palette, [{ id: "fan.hail-mary", provides: { other } }] as never);
  const h = partsLetDown(mary.made.build as BuildRecipe, palette, state)!;
  const size = (b: [V3, V3]) => Math.max(...b[1].map((v, k) => v - b[0][k]!));
  assert.ok(size(h.end!.bounds as never) < 2, "the sampler alone");
  assert.ok(Math.abs(size(h.ship.bounds as never) - 47) < 3, `${size(h.ship.bounds as never)} m`);
  assert.ok(Math.abs(Math.hypot(...h.clock) - 1) < 1e-9);
});

test("the line never stops between two shapes it was told in, and what hangs on it is turned as the kernel says", () => {
  const m = new HeldMotion(hangs(run(() => [0, 0, 0])));
  // Its end goes back a metre every half second: as fast through a shape as between two.
  const speed = (t: number) => (m.at(t).line[1]![0] - m.at(t + 0.01).line[1]![0]) / 0.01;
  for (const t of [9.99, 10.1, 10.25, 10.4]) assert.ok(Math.abs(speed(t) - 2) < 0.05, `${t}: ${speed(t)}`);
  near(m.at(10.025).end_way, [Math.sin(200.5 / 30), 0, Math.cos(200.5 / 30)], 1e-6);
  near(m.at(null).end_way, [0, 0, 1]);
});

test("a ride down the line starts beside her, keeps by the line, and ends beside what hangs on it", () => {
  const line = Array.from({ length: 161 }, (_, i): V3 => [-55 * i, 40 * Math.sin(i / 6), -28 * i]);
  const last = line[160]!;
  const [from, to]: [V3, V3] = [[-30, -45, 5], [last[0] + 1, last[1] - 7.5, last[2] + 1.2]];
  const at = (u: number) => rideDown(line, u, from, [0.5, 0.9, 0], to, [-1, 7.5, -1.2]);
  near(at(0).eye, from);
  near(at(1).eye, to);
  assert.ok(at(0).look[1] > 0.8 && at(1).look[1] > 0.9);
  let was = -1;
  for (let u = 0; u <= 1.0001; u += 0.02) {
    const r = at(u);
    assert.ok(r.along >= was);
    was = r.along;
    assert.ok(Math.abs(Math.hypot(...r.look) - 1) < 1e-9);
    const off = Math.min(...smoothLine(line, 8).map((p) => Math.hypot(...p.map((v, k) => v - r.eye[k]!))));
    assert.ok(off < 60, `${u}: ${off} m from the line`);
  }
  assert.ok(at(0.5).look[2] < -0.3 && at(0.5).look[0] < -0.7, "half way it looks on down the line");
});

test("wisps stand in their layer, fixed in the air, and only haze has them", () => {
  const deck = { haze: true, top_z_m: 3000, base_z_m: 1000 };
  const fh = { decks: [deck, { ...deck, haze: false }] } as never;
  const a = wispsAbout(fh, [5000, -300, 1200]);
  assert.ok(a.length > 50 && a.every((w) => w.deck === 0 && w.at[2] + 1200 >= 1000 && w.at[2] + 1200 <= 3000));
  assert.ok(a.every((w, i) => !i || Math.hypot(...w.at) <= Math.hypot(...a[i - 1]!.at)), "farthest first");
  const moved = wispsAbout(fh, [5040, -300, 1200]);
  const near = a.find((w) => Math.hypot(...w.at) < 400)!;
  assert.ok(moved.some((w) => Math.abs(w.at[0] + 40 - near.at[0]) < 1e-6 && w.at[1] === near.at[1] && w.half_m === near.half_m), "40 m on it is 40 m nearer");
  assert.equal(wispsAbout(fh, [0, 0, 9000]).length, 0, "none in clear air far over it");
});
