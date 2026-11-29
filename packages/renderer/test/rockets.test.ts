// Every rocket as a build (HC4): each of Sol today's launchers lays out from its real stages with nothing left out;
// the N1 stands on its 30 engines and narrows as a cone; a Soyuz carries four strap-ons with their bottoms level with
// the core's; engine clusters fit under their stages.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { engineRing, rocketRecipe, type Rocket } from "../src/rockets.ts";
import { frameOf, placeBuild } from "../src/ship-build.ts";
import { type PartsPalette } from "../../ui-contract/src/index.ts";

const json = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const BASE = json("../../../packs/base-parts/pack.json").provides.other.palette as PartsPalette;
const RK = json("../../../store-packs/sol-today/builds/rockets.json");
const PALETTE: PartsPalette = { ...BASE, parts: [...BASE.parts, ...RK.parts] };
const ROCKETS = RK.rockets as Rocket[];
const byId = (id: string) => ROCKETS.find((r) => r.id === id)!;

test("every rocket in the pack lays out from its own stages, nothing left out", () => {
  assert.ok(ROCKETS.length > 500, `${ROCKETS.length}`);
  for (const rk of ROCKETS) {
    const { build, notes } = rocketRecipe(rk, PALETTE);
    assert.deepEqual(notes, [], rk.id);
    const { placed, notes: n2 } = placeBuild(build, PALETTE);
    assert.deepEqual(n2, [], rk.id);
    assert.equal(placed.length, build.parts.length, rk.id);
  }
});

test("the N1: three stages narrowing as a cone on 30, 8 and 4 engines, about 105 m tall with its fairing", () => {
  const { build } = rocketRecipe(byId("n-1-11a52"), PALETTE);
  const count = (on: string) => build.parts.filter((b) => b.on === on && b.place === "behind").length;
  assert.deepEqual([count("s1"), count("s2"), count("s3")], [30, 8, 4]);
  const { placed } = placeBuild(build, PALETTE);
  const s1 = placed.find((q) => q.key === "s1")!;
  assert.ok(s1.part.shape.profile && s1.part.shape.profile.at(-1)![1] < 0.8, "the first stage narrows");
  const tall = Math.max(...placed.map((q) => q.x0 + q.part.shape.length_m)) - Math.min(...placed.filter((q) => q.part.kind !== "engine").map((q) => q.x0));
  assert.ok(tall > 70 && tall < 110, `${tall}`);
});

test("a Soyuz carries four strap-ons round its core, their bottoms level with the core's", () => {
  const { build } = rocketRecipe(byId("soyuz-fg"), PALETTE);
  const { placed } = placeBuild(build, PALETTE);
  const core = placed.find((q) => q.key === "s1")!;
  const straps = placed.filter((q) => q.built.place === "hull" && q.built.on === "s1");
  assert.equal(straps.length, 4);
  for (const b of straps) assert.ok(Math.abs(b.x0 - core.x0) < 1e-6, `${b.key} ${b.x0} vs ${core.x0}`);
  // Each strap-on has its own engine under it.
  assert.ok(straps.every((b) => build.parts.some((x) => x.on === b.key && x.place === "behind")));
});

test("engine clusters fit under their stage: bells inside the base and not overlapping", () => {
  for (const n of [1, 2, 3, 4, 5, 8, 9, 27, 30, 33]) {
    const R = 5;
    const { r, at } = engineRing(n, R);
    assert.equal(at.length, n);
    for (const a of at) assert.ok(a.ring_m + r <= R * 1.001, `n=${n}`);
    const pts = at.map((a) => [a.ring_m * Math.sin((a.clock_deg * Math.PI) / 180), a.ring_m * Math.cos((a.clock_deg * Math.PI) / 180)]);
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) assert.ok(Math.hypot(pts[i]![0]! - pts[j]![0]!, pts[i]![1]! - pts[j]![1]!) >= 1.99 * r, `n=${n}: bells ${i} and ${j} overlap`);
  }
});

test("frameOf is used by the layout: a fairing sits on the top stage", () => {
  const { build } = rocketRecipe(byId("soyuz-fg"), PALETTE);
  const { placed } = placeBuild(build, PALETTE);
  const f = placed.find((q) => q.key === "fairing")!;
  const top = placed.find((q) => q.key === build.parts.find((b) => b.key === "fairing")!.on)!;
  assert.ok(Math.abs(frameOf(f).c[0] - f.part.shape.length_m / 2 - (top.x0 + top.part.shape.length_m)) < 1e-6);
});
