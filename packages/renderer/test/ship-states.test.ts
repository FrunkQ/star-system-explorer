// YD19's drawn half: where a ship's parts stand in a state and between two. Run: node --test packages/renderer/test/ship-states.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Vector3 } from "three";
import { hangingOff, ShipStand, shipPose } from "../src/ship-states.ts";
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
  const near = shipPose(placed, S.turning!, S.turning!, 1, { turning: { mount: "hab", near_m: 10, far_m: 40 } });
  const far = shipPose(placed, S.turning!, S.turning!, 1, { turning: { mount: "hab", near_m: 40, far_m: 10 } });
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
