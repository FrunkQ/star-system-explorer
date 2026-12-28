// YD19's drawn half: where a ship's parts stand in a state and between two. Run: node --test packages/renderer/test/ship-states.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Box3, Matrix4, Vector3 } from "three";
import { carriedBy, hangingOff, sectionId, ShipStand, shipPose, swept, withFloors } from "../src/ship-states.ts";
import { frameOf, placeBuild, type BuildRecipe } from "../src/ship-build.ts";
import type { PartsPalette, ShipState } from "../../ui-contract/src/index.ts";

const parts = JSON.parse(readFileSync(new URL("../../../packs/base-parts/pack.json", import.meta.url), "utf8"));
const palette = parts.provides.other.palette as PartsPalette;
const id = (kind: string) => palette.parts.find((p) => p.kind === kind)!.id;
const build: BuildRecipe = {
  format: "sse.build/1",
  name: "Test",
  parts: [
    { key: "tank", part: id("tank") },
    { key: "hab", part: id("habitat"), on: "tank", place: "front" },
    { key: "node", part: id("node"), on: "hab", place: "front" },
    { key: "wing", part: id("solar"), on: "tank", place: "hull", along: 0.5, clock_deg: 90 },
    { key: "rad", part: id("radiator"), on: "hab", place: "hull", along: 0.5, clock_deg: 0 },
  ],
};
const { placed } = placeBuild(build, palette);
const states: ShipState[] = [
  { id: "whole" },
  { id: "stowed", poses: { wing: "stowed", rad: "stowed" } },
  { id: "away", mounts: { hab: "released" } },
  { id: "out", mounts: { hab: { let_out_m: 50 } } },
  { id: "turning", mounts: { hab: { let_out_m: 50 } }, spin: { rpm: 3 } },
];
const S = Object.fromEntries(states.map((s) => [s.id, s]));
const at = (key: string, p: ReturnType<typeof shipPose>) => {
  const q = placed.find((x) => x.key === key)!;
  const v = new Vector3(...frameOf(q).c);
  const m = p.moved.get(key);
  return m ? v.applyMatrix4(m) : v;
};
const home = (key: string) => new Vector3(...frameOf(placed.find((x) => x.key === key)!).c);

test("a state with nothing changed leaves every part where it is built", () => {
  const p = shipPose(placed, S.whole!, S.whole!, 1);
  assert.equal(p.moved.size, 0);
  assert.equal(p.gone.size + p.cables.length, 0);
  assert.equal(p.spin, null);
});

test("side by side, the two ships' middles lie on the line they turn about, and the tube runs along it", () => {
  const hm = JSON.parse(readFileSync(new URL("../../../store-packs/hail-mary/pack.json", import.meta.url), "utf8")).provides.other;
  const all = { ...palette, parts: [...palette.parts, ...hm.palette.parts] } as PartsPalette;
  const d = hm.designs.find((x: { id: string }) => x.id === "fan.hail-mary.side-by-side");
  const { placed } = placeBuild(d.made.build, all);
  const at = (state: string, keys: string[]) => {
    const pose = shipPose(placed, null, d.states.find((s: { id: string }) => s.id === state), 1);
    const c = keys.map((k) => new Vector3(...frameOf(placed.find((q) => q.key === k)!).c).applyMatrix4(pose.moved.get(k) ?? new Matrix4()));
    return { pose, c: c.reduce((a, b) => a.add(b), new Vector3()).divideScalar(keys.length) };
  };
  const hers = at("joined", ["tank-1", "tank-2", "tank-3"]).c;
  const its = at("joined", ["blip-hub"]).c;
  // The axle is y: apart along it, and together across it.
  assert.ok(its.y - hers.y > 60 && Math.hypot(its.x - hers.x, its.z - hers.z) < 0.5, `${hers.toArray()} ${its.toArray()}`);
  const crew = at("joined", ["side-1"]).c;
  const tube = at("joined", ["tube"]);
  assert.ok(Math.hypot(tube.c.x - crew.x, tube.c.z - crew.z) < 0.1);
  assert.ok(crew.x - hers.x > 70, "her crew is out on the line");
  // Door to door: its landing's door is where the tube ends, facing her.
  const door = placed.find((q) => q.key === "blip-landing-lock")!;
  const face = frameOf(door);
  assert.ok(new Vector3(...face.c).addScaledVector(new Vector3(face.m[0], face.m[1], face.m[2]), 0.6).distanceTo(tube.c.clone().add(new Vector3(0, 22.5, 0))) < 0.2);
  assert.ok(face.m[1] < -0.999);
  assert.ok(!tube.pose.gone.has("tube") && at("turning", ["tube"]).pose.gone.has("tube"));
});

test("a part let out takes what is clipped to it, along its mount, and hangs on cables", () => {
  const p = shipPose(placed, S.out!, S.out!, 1);
  for (const k of hangingOff(placed, "hab")) {
    const d = at(k, p).sub(home(k));
    assert.ok(Math.abs(d.x - 50) < 1e-6 && Math.abs(d.y) < 1e-6 && Math.abs(d.z) < 1e-6, `${k} moved ${d.toArray()}`);
  }
  assert.ok(at("tank", p).distanceTo(home("tank")) < 1e-9);
  assert.equal(p.cables.length, 4);
  for (const c of p.cables) assert.ok(Math.abs(new Vector3(...c.from).distanceTo(new Vector3(...c.to)) - 50) < 1e-6);
  const half = shipPose(placed, S.whole!, S.out!, 0.5);
  assert.ok(Math.abs(at("hab", half).x - home("hab").x - 25) < 1e-6);
});

test("a part let go leaves with everything on it, and is gone at the end", () => {
  const mid = shipPose(placed, S.whole!, S.away!, 0.5);
  assert.deepEqual([...mid.leaving].sort(), ["hab", "node", "rad"]);
  assert.ok(at("hab", mid).x > home("hab").x + 1);
  const end = shipPose(placed, S.whole!, S.away!, 1);
  assert.deepEqual([...end.gone].sort(), ["hab", "node", "rad"]);
});

test("a panel folds flat along the hull it is on, about its own root", () => {
  const p = shipPose(placed, S.stowed!, S.stowed!, 1);
  const q = placed.find((x) => x.key === "wing")!;
  const span = q.part.shape.span_m ?? Math.max(4 * q.part.shape.radius_m, q.part.shape.length_m);
  const root = home("wing");
  // At clock 90 a panel reaches along +y.
  const tip = root.clone().add(new Vector3(0, span, 0));
  const m = p.moved.get("wing")!;
  assert.ok(root.clone().applyMatrix4(m).distanceTo(root) < 1e-6, "the root stays");
  const t = tip.applyMatrix4(m).sub(root);
  assert.ok(Math.abs(t.y) < 1e-6 && Math.abs(t.length() - span) < 1e-6, `the tip lies along the hull: ${t.toArray()}`);
});

test("two halves on a cable turn about the kernel's centre of mass, square to the cable", () => {
  const near = shipPose(placed, S.turning!, S.turning!, 1, { turning: { about: { mount: "hab", near_m: 10, far_m: 40 } } });
  const far = shipPose(placed, S.turning!, S.turning!, 1, { turning: { about: { mount: "hab", near_m: 40, far_m: 10 } } });
  assert.ok(near.spin && far.spin);
  assert.ok(Math.abs(near.spin.axis[0]) < 1e-9, "across the cable");
  assert.ok(near.spin.centre[0] < far.spin.centre[0], "nearer the heavier side");
});

test("a ship spins at its true rate on the picture's clock, and stops the way up it was built", () => {
  const s = new ShipStand(placed, states, "whole");
  assert.equal(s.at(0).moving, false);
  s.go("turning", 0, 0);
  const x = new Vector3(1, 0, 0);
  // 3 rpm: a quarter turn in five seconds.
  const a = x.clone().transformDirection(s.at(1000).turn);
  const b = x.clone().transformDirection(s.at(6000).turn);
  assert.ok(Math.abs(a.dot(b)) < 1e-6, `a quarter turn: ${a.dot(b)}`);
  s.go("whole", 6000, 4000);
  const near = s.at(9999).turn;
  assert.ok(x.clone().transformDirection(near).dot(x) > 0.999, "at rest as built, no jump at the end");
  assert.equal(s.at(10000).moving, false);
  assert.ok(x.clone().transformDirection(s.at(10000).turn).dot(x) > 1 - 1e-12);
});

test("a still draws the end of a change and does not turn", () => {
  const s = new ShipStand(placed, states, "whole");
  s.go("turning", 0, 4000);
  const f = s.at(100, true);
  assert.equal(f.moving, false);
  assert.equal(f.pose.cables.length, 4);
  assert.ok(f.turn.elements.every((v, i) => v === (i % 5 ? 0 : 1)));
});

// A hull with two arms, a pod on each, and a drum in its line with a bridge ahead of it.
const wheels: BuildRecipe = {
  format: "sse.build/1",
  name: "Wheels",
  parts: [
    { key: "hull", part: id("tank") },
    { key: "drum", part: id("habitat"), on: "hull", place: "front" },
    { key: "bridge", part: id("habitat"), on: "drum", place: "front" },
    { key: "arm-1", part: id("tank"), on: "hull", place: "hull", along: 0.5, clock_deg: 0, out_m: 10 },
    { key: "pod-1", part: id("habitat"), on: "arm-1", place: "front" },
    { key: "arm-2", part: id("tank"), on: "hull", place: "hull", along: 0.5, clock_deg: 180, out_m: 10 },
    { key: "pod-2", part: id("habitat"), on: "arm-2", place: "front" },
  ],
};
const W = placeBuild(wheels, palette).placed;
const middleOf = (key: string) => new Vector3(...frameOf(W.find((q) => q.key === key)!).c);

test("a section turns with what it carries while the rest stays still, and the other way about a turned axis", () => {
  const arms: ShipState = { id: "arms", sections: [{ parts: ["arm-1"], spin: { rpm: 3 } }, { parts: ["arm-2"], spin: { rpm: 3, axis: [-1, 0, 0] } }] };
  const s = new ShipStand(W, [{ id: "still" }, arms], "arms");
  s.at(0);
  const f = s.at(5000);
  assert.equal(f.moving, true);
  // 3 rpm: a quarter turn in five seconds, about the hull's own line.
  for (const [k, way] of [["pod-1", 1], ["pod-2", -1]] as const) {
    const [a, b] = [middleOf(k), middleOf(k).applyMatrix4(f.at(k))];
    assert.ok(Math.abs(b.x - a.x) < 1e-9 && Math.abs(Math.hypot(b.y, b.z) - Math.hypot(a.y, a.z)) < 1e-9, "round the hull");
    assert.ok(Math.abs(a.y * b.y + a.z * b.z) < 1e-6, "a quarter turn");
    assert.ok(Math.sign(a.y * b.z - a.z * b.y) === way, `${k} the way its axis points`);
  }
  for (const k of ["hull", "drum", "bridge"]) assert.ok(f.at(k).elements.every((v, i) => Math.abs(v - (i % 5 ? 0 : 1)) < 1e-12), `${k} is still`);
  // Told to stop, it comes to rest as it was built.
  s.go("still", 5000, 4000);
  assert.ok(middleOf("pod-1").applyMatrix4(s.at(8999.9).at("pod-1")).distanceTo(middleOf("pod-1")) < 0.01);
  assert.equal(s.at(9000).moving, false);
});

test("a drum in the ship's line leaves the hull ahead of it still; one on its side takes all it carries", () => {
  assert.deepEqual(carriedBy(W, "drum"), ["drum"]);
  assert.deepEqual(carriedBy(W, "arm-1"), ["arm-1", "pod-1"]);
});

test("each room's floor is measured from the line it turns about, unless the design states one", () => {
  const [s] = withFloors([{ id: "a", spin: { rpm: 1 }, sections: [{ parts: ["arm-1"], spin: { felt_g: 0.3 } }, { parts: ["arm-2"], spin: { rpm: 1, radius_m: 9 } }] }], W);
  const pod = W.find((q) => q.key === "pod-1")!;
  const far = Math.hypot(middleOf("pod-1").y, middleOf("pod-1").z);
  const floor = s!.sections![0]!.spin.floors_m!["pod-1"]!;
  assert.ok(floor > far && floor <= far + Math.hypot(pod.part.shape.length_m / 2, pod.part.shape.radius_m) + 0.5, `${floor} past ${far}`);
  assert.equal(s!.sections![1]!.spin.floors_m, undefined);
  assert.deepEqual(Object.keys(s!.spin!.floors_m!).sort(), ["bridge", "drum"], "rooms in a section are not the ship's");
});

test("a gravity's rate is the kernel's, and the picture waits for it", () => {
  const s: ShipState = { id: "a", sections: [{ parts: ["drum"], spin: { felt_g: 0.3 } }] };
  assert.equal(shipPose(W, s, s, 1).sections[0]!.rpm, 0);
  assert.equal(shipPose(W, s, s, 1, { a: { sections: { [sectionId({ parts: ["drum"] })]: 4 } } }).sections[0]!.rpm, 4);
});

test("the camera leaves room for the whole sweep of an arm", () => {
  const s: ShipState = { id: "a", sections: [{ parts: ["arm-1"], spin: { rpm: 3 } }] };
  const c = middleOf("pod-1");
  const b = swept(new Box3(c.clone().subScalar(1), c.clone().addScalar(1)), shipPose(W, s, s, 1), "pod-1");
  const out = Math.hypot(c.y, c.z);
  for (const v of [b.max.y, b.max.z, -b.min.y, -b.min.z]) assert.ok(v >= out, `${v} of ${out}`);
  assert.ok(Math.abs(b.max.x - c.x - 1) < 1e-9);
});
