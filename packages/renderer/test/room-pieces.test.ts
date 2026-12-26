import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { builtModel, flashAt, offStrip, standBuilt, wornGround } from "../src/index.ts";
import { insetBy, roomOutline, roomPieces, type RoomAt } from "../src/room-pieces.ts";

const pack = JSON.parse(readFileSync(new URL("../../../packs/base-parts/pack.json", import.meta.url), "utf8")).provides.other;
const design = (id: string) => builtModel(pack.designs.find((d: { id: string }) => d.id === id).made.build, pack.palette)!;
const room = (key: string, y: number, z: number, more: Partial<RoomAt["shape"]> = {}, turn_deg = 0): RoomAt => ({ key, x0: 0, y, z, turn_deg, upper: false, shape: { hint: "box", look: "room", length_m: 4, radius_m: 1.8, span_m: 3.6, cell_m: 3.6, ...more } });
/** The roof: the outline at the top of the last leaning band. */
const roof = (r: RoomAt, all: RoomAt[]) => roomPieces(r, all, "crew", "room").filter((p) => p.prism && p.x1 === 4)[0]!.prism!.head;

test("a room alone leans in all round; beside another its edge runs straight through", () => {
  const a = room("a", 0, 0);
  const b = room("b", 3.6, 0);
  assert.ok(roof(a, [a]).every(([y, z]) => Math.abs(y) < 1.5 && Math.abs(z) < 1.5));
  const east = Math.max(...roof(a, [a, b]).map(([y]) => y));
  assert.ok(Math.abs(east - 1.8) < 1e-9, `${east}`);
});

test("a passage runs into the lean of a wider hall's wall, and shows no window there", () => {
  const hall = room("hall", 0, 0, { radius_m: 5.4, span_m: 10.8 });
  const way = room("way", 0, 7.2);
  assert.ok(Math.min(...roof(way, [hall, way]).map(([, z]) => z)) < -1.8 - 0.4);
  const panes = (all: RoomAt[]) => roomPieces(hall, all, "crew", "hall").filter((p) => p.tone === "dark").length;
  assert.equal(panes([hall]), 12);
  assert.equal(panes([hall, way]), 11);
});

test("outlines are anticlockwise and convex, round ends and all, and stay so moved in", () => {
  for (const round_ends of [0, 1, 2] as const)
    for (const turn of [0, 90, 180, 270]) {
      const o = roomOutline({ hint: "box", length_m: 4, radius_m: 5.4, span_m: 10.8, round_ends }, turn);
      for (const q of [o, insetBy(o, o.map(() => 0.45))])
        q.forEach((p, i) => {
          const [a, b] = [q[(i + 1) % q.length]!, q[(i + 2) % q.length]!];
          assert.ok((a[0] - p[0]) * (b[1] - a[1]) - (a[1] - p[1]) * (b[0] - a[0]) > 0);
        });
    }
});

test("the modular base stands level on legs carried down to the ground, with a way in and a gate", () => {
  const model = design("modular-base");
  assert.ok(!model.slab && !model.deck);
  assert.ok(model.legs!.at.length > 50);
  assert.equal(model.doors.length, 2);
  // The airlock's faces south, the garage's west.
  assert.ok(model.doors[0]![1] < -15 && model.doors[1]![0] < -15);
  const s = standBuilt({ id: "b", name: "b", at_m: [0, 0], model, wrecked: false }, (x) => 0.05 * x);
  assert.deepEqual(s.axes[0], [0, 0, 1]);
  const reach = Math.max(...model.legs!.at.map((p) => p[0]));
  assert.ok(Math.abs(s.origin[2] - 0.05 * reach) < 0.01);
  assert.ok(s.foundation_m > 0.05 * 2 * 15);
  // Every wall faces out: each triangle is wound the way its normal points.
  const { positions: p, normals: n, indices: idx } = model;
  let wrong = 0;
  for (let i = 0; i < idx.length; i += 3) {
    const v = [0, 1, 2].map((k) => [0, 1, 2].map((c) => p[3 * idx[i + k]! + c]!));
    const [a, b] = [1, 2].map((k) => v[k]!.map((x, c) => x - v[0]![c]!)) as [number[], number[]];
    const g = [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
    if (g.reduce((s0, x, c) => s0 + x * n[3 * idx[i]! + c]!, 0) < -1e-6) wrong++;
  }
  assert.equal(wrong, 0);
});

test("a yard round each place, a track between them to the nearest way in, and a fork to the other", () => {
  const worn = wornGround([{ at_m: [0, 0], radius_m: 12 }, { at_m: [62, 96], radius_m: 28, doors: [[62, 78], [44, 110]] }, { at_m: [6, 17], radius_m: 1.5 }]);
  assert.equal(worn.length, 4);
  const on = (x: number, y: number) => worn.some((s) => offStrip(s, x, y) < 0);
  assert.ok(on(0, 16) && on(31, 39) && on(37, 74));
  // The jungle between keeps its ground.
  assert.ok(!on(60, 20) && !on(-30, 40) && !on(0, 60));
  assert.equal(wornGround([{ at_m: [6, 17], radius_m: 1.5 }]).length, 0);
  assert.equal(wornGround([{ at_m: [0, 0], radius_m: 12 }, { at_m: [900, 0], radius_m: 12 }]).length, 2);
});

test("a flashing lamp is lit for half its beat, and steady where motion is reduced", () => {
  assert.equal(flashAt(1, null), 1);
  assert.equal(flashAt(undefined, 3.7), 1);
  assert.equal(flashAt(1, 5.3), 1);
  assert.equal(flashAt(1, 5.8), 0);
  // No marker in the pack beats faster than three a second.
  for (const p of pack.palette.parts) if (p.light?.flash_s) assert.ok(p.light.flash_s >= 1 / 3);
});
