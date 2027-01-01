// Hull sections and the swing joint (HM1, 25 Dec 2026): a section's ends narrow on their own, it leans in towards the
// ship's middle line with its room kept, what is clipped behind it follows, a fluted one is ribbed, and a joint held at
// its middle keeps both its ends free. The Hail Mary is built from these.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Box3, Mesh, Vector3 } from "three";
import { freePoints, placeBuild, type BuildRecipe } from "../src/ship-build.ts";
import { partShapes } from "../src/builder-shapes.ts";
import { shipPose } from "../src/ship-states.ts";
import { shapeVolume, type PartsPalette, type ShipState } from "../../ui-contract/src/index.ts";

const pack = (p: string) => JSON.parse(readFileSync(new URL(`../../../${p}/pack.json`, import.meta.url), "utf8")).provides.other;
const PALETTE = pack("packs/base-parts").palette as PartsPalette;
const build = (parts: BuildRecipe["parts"]) => placeBuild({ format: "sse.build/1", name: "t", parts }, PALETTE).placed;
const near = (a: number, b: number, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`);
/** The middle and half width across y of a part's shape near one of its ends. */
const slice = (q: Parameters<typeof partShapes>[0], end: "stern" | "nose") => {
  const xs: [number, number][] = [];
  const box = new Box3();
  for (const p of partShapes(q, 32)) {
    box.expandByObject(new Mesh(p.geometry));
    const pos = p.geometry.getAttribute("position");
    for (let i = 0; i < pos.count; i++) xs.push([pos.getX(i), pos.getY(i)]);
  }
  const x = end === "stern" ? box.min.x : box.max.x;
  const ys = xs.filter((v) => Math.abs(v[0] - x) < 1e-3).map((v) => v[1]);
  return { mid: (Math.min(...ys) + Math.max(...ys)) / 2, half: (Math.max(...ys) - Math.min(...ys)) / 2 };
};

test("a section narrows at either end and leans in, keeping its room", () => {
  for (const part of ["hull-section", "hull-section-fluted"]) {
    const [, straight] = build([{ key: "b", part: "tank-4m" }, { key: "s", part, on: "b", place: "hull", clock_deg: 90, ends: [0.25, 1] }]);
    const [, leaning, behind] = build([{ key: "b", part: "tank-4m" }, { key: "s", part, on: "b", place: "hull", clock_deg: 90, ends: [0.25, 1], lean_m: 3 }, { key: "e", part: "docking-port", on: "s", place: "behind" }]);
    near(slice(straight!, "stern").mid, 4, 0.05);
    near(slice(leaning!, "nose").mid, 4, 0.05);
    near(slice(leaning!, "stern").mid, 1, 0.05);
    near(slice(leaning!, "stern").half, 0.5, 0.05);
    near(slice(leaning!, "nose").half, 2, 0.05);
    near(shapeVolume(leaning!.part.shape), shapeVolume(straight!.part.shape));
    near(behind!.y, 1);
  }
});

test("a swing joint keeps both its ends free, and swings what is on them across its cable", () => {
  const parts: BuildRecipe["parts"] = [{ key: "m", part: "truss" }, { key: "j", part: "swing-joint", on: "m", place: "front" }];
  const free = freePoints({ format: "sse.build/1", name: "t", parts }, build(parts)).filter((f) => f.key === "j");
  assert.deepEqual(free.filter((f) => f.place === "front" || f.place === "behind").map((f) => f.place).sort(), ["behind", "front"]);
  const placed = build([...parts, { key: "a", part: "habitat-4m", on: "j", place: "behind" }, { key: "b", part: "habitat-4m", on: "j", place: "front" }]);
  const out: ShipState = { id: "x", mounts: { j: { let_out_m: 50 } }, poses: { j: "across" } };
  const pose = shipPose(placed, out, out, 1);
  const c = (k: string) => {
    const q = placed.find((x) => x.key === k)!;
    const v = new Vector3(q.x0 + q.part.shape.length_m / 2, q.y, q.z);
    const m = pose.moved.get(k);
    return m ? v.applyMatrix4(m) : v;
  };
  near(c("j").x, 60.5);
  // Both cans sit square to the cable at the joint's distance, one to each side of it, and the mast has stayed.
  for (const k of ["a", "b"]) near(c(k).x, 60.5), near(Math.abs(c(k).z), 4.5);
  near(c("a").z, -c("b").z);
  near(c("m").x, 5);
  assert.ok(pose.cables.length > 0);
});

test("the Hail Mary: three alike hulls round the crew's stack, which clears them when it slides out", () => {
  const hm = pack("store-packs/hail-mary");
  const d = hm.designs.find((x: { id: string }) => x.id === "fan.hail-mary.hail-mary");
  const { placed, notes } = placeBuild(d.made.build, { ...PALETTE, parts: [...PALETTE.parts, ...hm.palette.parts] });
  assert.deepEqual(notes, []);
  const nose = Math.max(...placed.map((q) => q.x0 + q.part.shape.length_m));
  near(nose, 47, 0.6);
  const tanks = placed.filter((q) => q.built.sym === "tank");
  assert.equal(tanks.length, 3);
  for (const t of tanks) near(Math.hypot(t.y, t.z), 5.6, 1e-3);
  const out = d.states.find((s: ShipState) => s.id === "let-out") as ShipState;
  const pose = shipPose(placed, out, out, 1);
  const caps = Math.max(...placed.filter((q) => q.built.sym).map((q) => q.x0 + q.part.shape.length_m));
  for (const q of placed.filter((q) => pose.moved.has(q.key))) assert.ok(new Vector3(q.x0, 0, 0).applyMatrix4(pose.moved.get(q.key)!).x > caps, `${q.key} is clear`);
  assert.ok(pose.moved.has("neck") && pose.moved.has("probe") && !pose.moved.has("mast"));
});

test("a pod stands off the hull on its strut, and its nose may be drawn in", () => {
  const [hull, pod, strut, spike] = build([
    { key: "h", part: "tank-4m" },
    { key: "p", part: "hull-section", on: "h", place: "hull", clock_deg: 90, out_m: 6, lean_nose_m: 3 },
    { key: "s", part: "strut-plate", on: "h", place: "hull", clock_deg: 90, radius_m: 0.15 },
    { key: "e", part: "boom", on: "p", place: "front" },
  ]);
  near(pod!.y, 10);
  near(slice(pod!, "stern").mid, 10, 0.05);
  near(slice(pod!, "nose").mid, 7, 0.05);
  near(spike!.y, 7);
  // The strut's plate reaches from the hull to the pod.
  const box = new Box3();
  for (const p of partShapes(strut!, 16)) box.expandByObject(new Mesh(p.geometry));
  near(box.min.y, hull!.part.shape.radius_m, 1e-3);
  near(box.max.y, 8, 1e-3);
});

test("a petal shroud holds what sits inside it and leaves gaps where three parts clip on; a round tank is a ball", () => {
  const [shroud, ball] = build([{ key: "a", part: "petal-shroud" }, { key: "b", part: "tank-round", on: "a", place: "bay", length_m: 3.8, radius_m: 1.9 }]);
  near(ball!.x0, 0.1);
  near(shapeVolume(ball!.part.shape), (4 / 3) * Math.PI * 1.9 ** 3, 0.4);
  const pos = partShapes(shroud!, 16)[0]!.geometry.getAttribute("position");
  const clocks = new Set<number>();
  for (let i = 0; i < pos.count; i++) if (Math.abs(pos.getX(i) - 1) < 0.2) clocks.add(((Math.round((Math.atan2(pos.getY(i), pos.getZ(i)) * 180) / Math.PI) + 360) % 360));
  for (const gap of [0, 120, 240]) assert.ok(![...clocks].some((c) => Math.min(Math.abs(c - gap), 360 - Math.abs(c - gap)) < 15), `clear at ${gap}`);
  assert.ok([...clocks].some((c) => Math.abs(c - 60) < 5));
});

test("a rack of rods is longest at its root and lies within its own size", () => {
  const [hull, rack] = build([{ key: "h", part: "tank-4m" }, { key: "r", part: "rod-rack", on: "h", place: "hull", clock_deg: 90, out_m: 2 }]);
  const pos = partShapes(rack!, 16)[0]!.geometry.getAttribute("position");
  const reach = (from: number, to: number) => {
    const xs = Array.from({ length: pos.count }, (_, i) => i).filter((i) => pos.getY(i) >= from && pos.getY(i) < to).map((i) => pos.getX(i));
    return Math.max(...xs) - Math.min(...xs);
  };
  const { length_m: L, span_m } = rack!.part.shape;
  assert.ok(reach(4, 6) > 1.3 * reach(12, 14.1), `${reach(4, 6)} against ${reach(12, 14.1)}`);
  for (let i = 0; i < pos.count; i++) assert.ok(pos.getY(i) > 3.9 && pos.getY(i) < 4 + span_m! + 0.1 && Math.abs(pos.getX(i) - hull!.x0 - 4) < 0.6 * L);
});

test("the Blip-A, the docked pair and the Liberator lay out whole", () => {
  for (const [from, id, alike] of [["hail-mary", "fan.hail-mary.blip-a", "rods"], ["hail-mary", "fan.hail-mary.docked-pair", "blip-rods"], ["blakes-7", "fan.blakes-7.liberator", "block"]] as const) {
    const p = pack(`store-packs/${from}`);
    const d = p.designs.find((x: { id: string }) => x.id === id);
    const { placed, notes } = placeBuild(d.made.build, { ...PALETTE, parts: [...PALETTE.parts, ...p.palette.parts] });
    assert.deepEqual(notes, [], id);
    assert.equal(placed.length, d.made.build.parts.length);
    assert.ok(placed.filter((q) => q.built.sym === alike).length >= 3);
    for (const q of placed) assert.ok(partShapes(q, 12).length > 0, `${id} ${q.key} draws`);
  }
});

test("every Blake's 7 design lays out whole, from its own parts and the Shipyard's", () => {
  const p = pack("store-packs/blakes-7");
  assert.equal(p.designs.length, 5);
  for (const d of p.designs) {
    const { placed, notes } = placeBuild(d.made.build, { ...PALETTE, parts: [...PALETTE.parts, ...p.palette.parts] });
    assert.deepEqual(notes, [], d.id);
    assert.equal(placed.length, d.made.build.parts.length, d.id);
    for (const q of placed) assert.ok(partShapes(q, 12).length > 0, `${d.id} ${q.key} draws`);
  }
});

test("a strut's tip is carried towards the nose, and its area stays", () => {
  const box = (tip_m?: number) => {
    const [, strut] = build([{ key: "h", part: "tank-4m" }, { key: "s", part: "strut-plate", on: "h", place: "hull", clock_deg: 90, ...(tip_m ? { tip_m } : {}) }]);
    const g = partShapes(strut!, 16)[0]!.geometry;
    const pos = g.getAttribute("position");
    const far = Math.max(...Array.from({ length: pos.count }, (_, i) => pos.getY(i)));
    const tip = Array.from({ length: pos.count }, (_, i) => i).filter((i) => pos.getY(i) > far - 1e-3).map((i) => pos.getX(i));
    return [Math.min(...tip), Math.max(...tip)] as const;
  };
  const [a0, a1] = box();
  const [b0, b1] = box(5);
  assert.ok(Math.abs(b0 - a0 - 5) < 1e-4 && Math.abs(b1 - a1 - 5) < 1e-4, `${a0} ${a1} ${b0} ${b1}`);
});
