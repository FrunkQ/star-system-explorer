// A craft held over a world with a line let down (HL1): the picture follows the kernel's run and adds nothing to it.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stackPalette, type LineHangs, type ShipState } from "../../ui-contract/src/index.ts";
import { heldAxes, HeldMotion, smoothLine, thrown, toEast, type V3 } from "../src/held-picture.ts";
import { partsLetDown, letsDown } from "../src/let-down.ts";
import type { BuildRecipe } from "../src/ship-build.ts";

const text = (p: string) => readFileSync(new URL(`../../../${p}`, import.meta.url), "utf8");
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const near = (a: readonly number[], b: readonly number[], tol = 1e-9) => assert.ok(a.every((x, i) => Math.abs(x - b[i]!) < tol), `${a} and ${b}`);
const run = (jolt: (i: number) => V3) => ({ step_s: 0.05, shape_step_s: 0.5, moments: Array.from({ length: 400 }, (_, i) => ({ rock_deg: [Math.sin(i / 20), 0], jolt_g: jolt(i), pull_n: 1000 })), shapes: Array.from({ length: 40 }, (_, i) => [[0, 0, 0], [-i, 0, -100]]) });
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
