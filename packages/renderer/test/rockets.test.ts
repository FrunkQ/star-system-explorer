// Every rocket as a build (HC4): each of Sol today's launchers lays out from its real stages with nothing left out;
// the N1 stands on its 30 engines and narrows as a cone; a Soyuz carries four strap-ons with their bottoms level with
// the core's; engine clusters fit under their stages.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Box3 } from "three";
import { partShapes } from "../src/builder-shapes.ts";
import { engineRing, rocketRecipe, withTop, type Rocket } from "../src/rockets.ts";
import { buildLayout, frameOf, placeBuild, type PlacedPart } from "../src/ship-build.ts";
import { heldPack, shipKernel } from "./ship-kernel.ts";
import { type PartsPalette } from "../../ui-contract/src/index.ts";

const json = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const BASE = json("../../../packs/base-parts/pack.json").provides.other.palette as PartsPalette;
const RK = json("../../../store-packs/spaceflight-parts/builds/rockets.json");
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

test("the Shuttle: the orbiter rides on the tank's side with its wings and fin, the main engines on the orbiter", () => {
  const { build } = rocketRecipe(byId("space-shuttle"), PALETTE);
  const { placed } = placeBuild(build, PALETTE);
  const at = (k: string) => placed.find((q) => q.key === k)!;
  const ov = build.parts.find((b) => b.part === "lv-stage-ov")!;
  assert.equal(ov.place, "hull");
  assert.equal(ov.on, "s1");
  // On top of the tank (belly to it), not stacked on its nose.
  const tank = frameOf(at("s1")).c;
  const orbiter = frameOf(at(ov.key)).c;
  assert.ok(orbiter[2] > tank[2] + 4 && Math.abs(orbiter[0] - tank[0]) < 10, `${orbiter} ${tank}`);
  // The tank has no engines; the orbiter has three main engines and two orbital manoeuvring engines.
  assert.equal(build.parts.filter((b) => b.on === "s1" && b.place === "behind").length, 0);
  const eng = build.parts.filter((b) => b.on === ov.key && b.place === "behind").map((b) => b.part);
  assert.equal(eng.filter((e) => e === "lv-engine-ssme").length, 3);
  assert.equal(eng.filter((e) => e === "lv-engine-aj10-190").length, 2);
  // Two wings out to the sides and a fin on top, their mass inside the orbiter's.
  const extras = build.parts.filter((b) => b.on === ov.key && b.place === "hull");
  assert.deepEqual(extras.map((b) => b.part).sort(), ["lv-orbiter-fin", "lv-orbiter-wing", "lv-orbiter-wing"]);
  assert.ok(extras.every((b) => b.mass_in === ov.key));
  // The wings lie level and low, one flat underside with the hull: she comes home belly first.
  const low = (q: PlacedPart) => {
    const box = new Box3();
    for (const p of partShapes(q, 24)) {
      p.geometry.computeBoundingBox();
      box.union(p.geometry.boundingBox!);
    }
    return box.min.z;
  };
  const belly = -2.72;
  const wings = extras.filter((b) => b.part === "lv-orbiter-wing").map((b) => at(b.key));
  for (const w of wings) {
    assert.ok(Math.abs(low(w) - orbiter[2] - belly) < 0.1, `${w.key}'s underside is ${low(w) - orbiter[2]} m from the middle line, the belly ${belly}`);
    assert.ok(Math.abs(Math.sin((w.roll_deg * Math.PI) / 180)) > 0.9999, `${w.key} lies level`);
  }
  assert.ok(Math.abs(wings[0]!.y + wings[1]!.y) < 1e-3, "one each side");
  // Two solid boosters on the tank.
  assert.equal(build.parts.filter((b) => b.part.endsWith("-strap-on") && b.on === "s1").length, 2);
});

test("a launcher's engines are weighed inside their stage, and a fairing by its area: the Saturn V's mass is known", async () => {
  const { build } = rocketRecipe(byId("saturn-v"), PALETTE);
  const k = await shipKernel([heldPack({ "builds/rockets.json": { parts: RK.parts } })]);
  const t = await k.sums({ build }).then((s) => buildLayout(build, PALETTE, s, 2026).totals).finally(() => k.close());
  assert.deepEqual(t.unmassed, [], t.missing.join(" | "));
  // Dry: the three stages' GCAT dry masses plus the fairing, engines not counted twice.
  const stages = build.parts.filter((b) => /^s\d$/.test(b.key)).map((b) => PALETTE.parts.find((p) => p.id === b.part)!.figures.dry_t!.v);
  assert.ok(Math.abs(t.dry_t - stages.reduce((a, x) => a + x, 0)) < 1e-6, `${t.dry_t}`);
  assert.match(t.mass_said["s1-e1"]!, /inside .* dry mass/);
  // About 2,900 t at launch with its propellant (GCAT's launch mass 2,913 t, without the spacecraft).
  assert.ok(t.dry_t + t.propellant_t > 2700 && t.dry_t + t.propellant_t < 3000, `${t.dry_t + t.propellant_t}`);
});

test("a fairing's mass follows its area: a wider rocket's fairing weighs more, about two tonnes for Falcon 9's size", () => {
  const withFairing = ROCKETS.filter((r) => r.stack.some((x) => x.fairing));
  const fairingT = (rk: Rocket) => {
    const { build } = rocketRecipe(rk, PALETTE);
    const { placed } = placeBuild(build, PALETTE);
    const q = placed.find((x) => x.key === "fairing");
    return q ? { t: q.part.figures.dry_t!.v, r: q.part.shape.radius_m } : null;
  };
  const got = withFairing.map(fairingT).filter((x) => x !== null).sort((a, b) => a!.r - b!.r);
  assert.ok(got.length > 100, `${got.length}`);
  assert.ok(got.at(-1)!.t > got[0]!.t * 4, `${got[0]!.t} ${got.at(-1)!.t}`);
  const f9 = got.find((x) => Math.abs(x!.r - 1.83) < 0.05);
  if (f9) assert.ok(f9.t > 0.3 && f9.t < 3, `${f9.t}`);
});

test("no rocket stands on its pad with its top missing: a fairing, a nose of its own, or a word on why it flew with none", () => {
  const bare: string[] = [];
  let worked = 0;
  for (const rk of ROCKETS) {
    const { build, worked_out } = withTop(rk, PALETTE);
    worked += worked_out ? 1 : 0;
    const { placed, notes } = placeBuild(build, PALETTE);
    assert.deepEqual(notes, [], rk.id);
    if (rk.no_fairing) {
      assert.equal(worked_out, false, rk.id);
      continue;
    }
    // The foremost part comes in to a nose: under half its width at its end.
    const tip = placed.filter((q) => q.part.kind !== "engine").reduce((a, q) => (q.x0 + q.part.shape.length_m > a.x0 + a.part.shape.length_m ? q : a));
    const end = tip.built.ends?.[1] ?? tip.part.shape.profile?.at(-1)?.[1] ?? 1;
    if (end >= 0.5) bare.push(rk.id);
  }
  assert.deepEqual(bare, []);
  assert.ok(worked > 140 && worked < 170, `${worked} worked out`);
});

test("a fairing worked out is the size Falcon 9's is, fits the stage under it, and is never put over a recorded one or a capsule", () => {
  const { build } = withTop(byId("falcon-9-ft5"), PALETTE);
  const on = build.parts.slice(-2);
  const long = on.reduce((a, p) => a + p.length_m!, 0);
  assert.ok(Math.abs(long - 13.1) < 0.4 && Math.abs(2 * on[0]!.radius_m! - 5.2) < 0.2, `${long} ${on[0]!.radius_m}`);
  assert.ok(Math.abs(on[0]!.ends![0] * on[0]!.radius_m! - 1.825) < 1e-9, "its foot is as wide as the stage");
  const weighed = placeBuild(build, PALETTE).placed.find((q) => q.key === "fairing")!.part.figures.dry_t!.v;
  assert.ok(weighed > 1.6 && weighed < 2.1, `about 1.9 t, not ${weighed}`);
  for (const id of ["soyuz-fg", "titan-ii-glv", "saturn-v", "space-shuttle"]) assert.equal(withTop(byId(id), PALETTE).build.parts.length, rocketRecipe(byId(id), PALETTE).build.parts.length, id);
  assert.equal(withTop(byId("saturn-v-2"), PALETTE).build.parts.at(-1)!.radius_m, 5.03, "a wide rocket's is as wide as its stage");
});
