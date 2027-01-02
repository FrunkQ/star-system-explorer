// The light of engines burning in space (TV12): what shines, how brightly, and what stays dark.
import test from "node:test";
import assert from "node:assert/strict";
import { AS_HEAT, bellHeat, burners, burning, burnLight, inInfrared, jetWidths, litMost, luminance, starGrey, engineHeat, starHeat, towards, type Burner } from "../src/drive-light.ts";
import { heatRgb } from "../../ui-contract/src/index.ts";
import type { DriveJet, PartsPalette } from "../../ui-contract/src/index.ts";
import { readFileSync } from "node:fs";
import { partShapes } from "../src/builder-shapes.ts";
import { placeBuild, type BuildRecipe } from "../src/ship-build.ts";

type V3 = [number, number, number];
const palette = JSON.parse(readFileSync(new URL("../../../packs/base-parts/pack.json", import.meta.url), "utf8")).provides.other.palette as PartsPalette;
const engine = (jet: Partial<DriveJet>): Burner => ({ jet: { key: "e", ...jet }, exit: [0, 0, 0], out: [-1, 0, 0], r_m: 1, throat_m: 0.3, bell_m: 1.5 });
const beam = { w: 1.9e14, um: 25.984, half_deg: 1, stray: 2.3e-5 };
const behind: V3 = [-1, 0, 0];

test("a hot bell glows by its heat, hottest at its throat, and only while it burns", () => {
  const b = engine({ wall_k: 1250 });
  const l = burnLight(b, 1);
  // A black body at 1,250 K gives about 11 cd/m² (Planck through the eye's curve; the source solid sheets use 1,235 K at a few cd/m²).
  assert.ok(luminance(l.bell[1]) > 0.5 && luminance(l.bell[1]) < 100, `${luminance(l.bell[1])} cd/m²`);
  assert.ok(luminance(l.bell[0]) > luminance(l.bell[1]));
  assert.ok(l.bell[1][0] > l.bell[1][2] * 5, "red");
  assert.ok(luminance(burnLight(b, 0.2).bell[1]) < luminance(l.bell[1]));
  assert.equal(luminance(towards(burnLight(b, 0), b.out, behind)), 0);
  assert.ok(bellHeat(2600, 0.3, 0.3, 1) <= 2700);
});

test("it is brightest from behind, and from ahead its bell hides it", () => {
  const l = burnLight(engine({ wall_k: 1250, throat: { k: 3300, share: 0.01 } }), 1);
  const at = (v: V3) => luminance(towards(l, [-1, 0, 0], v));
  assert.ok(at(behind) > at([0, 1, 0]) && at([0, 1, 0]) > at([1, 0, 0]));
  assert.equal(at([1, 0, 0]), 0);
});

test("a drive of infrared light shows nothing to the eye and blazes in infrared; its beam shows only from inside it", () => {
  const b = engine({ beam });
  const eye = burnLight(b, 1);
  assert.equal(luminance(towards(eye, b.out, behind)), 0);
  const ir = burnLight(b, 1, inInfrared(5772));
  assert.equal(starGrey(ir.face[0]), 1);
  assert.deepEqual(starHeat(ir.face[0], 5772).map((v) => Math.round(v * 100)), [100, 100, 100], "white in false colour");
  const at = (deg: number) => towards(ir, b.out, [-Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180), 0])[0];
  assert.ok(at(0) > 1000 * at(10), "the beam is narrow");
  assert.ok(at(90) < 1e-6, "seen from the side there is nothing");
  assert.equal(ir.plume, null);
});

test("a hot bell is the same colour in infrared beside any star", () => {
  for (const star of [3000, 5772, 9000]) {
    const bell = burnLight(engine({ wall_k: 1250 }), 1, inInfrared(star)).bell[1][0];
    const want = heatRgb(bellHeat(1250, 1, 0.3, 1));
    engineHeat(bell, star).forEach((v, i) => assert.ok(Math.abs(v / 60 - want[i]!) < 1e-6, "and drawn sixty times over"));
    starHeat(bell, star).forEach((v, i) => assert.ok(Math.abs(v - want[i]!) < 1e-6));
  }
});

test("all of a beam's power arrives as heat", () => {
  const l = burnLight(engine({ beam }), 1, AS_HEAT);
  const solid = Math.PI * l.beam_rad ** 2;
  assert.ok(Math.abs((l.beam_cd[0] * solid) / (beam.w * (1 - beam.stray)) - 1) < 1e-9);
});

test("soot glows where it leaves and an ion drive's gas shines in its own colour", () => {
  const soot = burnLight(engine({ grains: { tau: 0.27, k: 1000, fade_m: 0.9, albedo: 0.2 } }), 1).plume!;
  assert.ok(luminance(soot.glow) > 0 && soot.scatter > 0 && soot.fade_m === 0.9 && soot.meets === 1);
  const ion = burnLight(engine({ lines: { w: 20, at: [[484.4, 0.5], [460.3, 0.5]] } }), 1).plume!;
  assert.ok(ion.glow[2] > ion.glow[0] && ion.meets === 2 && ion.scatter === 0);
});

test("a stage's engines wait behind what is still fixed on below them", () => {
  const recipe = { format: "sse.build/1", name: "Two stages", parts: [
    { key: "top", part: "tank-2m" },
    { key: "high", part: "engine-rl10a-3", on: "top", place: "behind" },
    { key: "low", part: "tank-2m", on: "high", place: "behind" },
    { key: "first", part: "engine-merlin-1d-5", on: "low", place: "behind" },
  ] } as unknown as BuildRecipe;
  const { placed } = placeBuild(recipe, palette);
  const jets: DriveJet[] = [{ key: "high", wall_k: 1200 }, { key: "first", wall_k: 1200 }];
  assert.deepEqual(burners(placed, jets).map((b) => b.jet.key), ["first"]);
  assert.deepEqual(burners(placed.filter((q) => q.key === "top" || q.key === "high"), jets).map((b) => b.jet.key), ["high"]);
  assert.ok(burners(placed, jets)[0]!.out[0] < -0.99, "it throws its exhaust astern");
});

test("a burning ship lights its neighbour, the nearest most, and one that coasts lights nothing", () => {
  const recipe = { format: "sse.build/1", name: "Tug", parts: [{ key: "t", part: "tank-2m" }, { key: "e", part: "engine-merlin-1d-vac", on: "t", place: "behind" }] } as unknown as BuildRecipe;
  const { placed } = placeBuild(recipe, palette);
  const ship = (x: number, burn?: number) => ({ rel: [x, 0, 0] as V3, per_m: 1, axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as [V3, V3, V3], ...(burn ? { burn } : {}), model: { placed, jets: [{ key: "e", wall_k: 1250 }], pose: null, centre_m: [0, 0, 0] as V3, radius_m: 4 } });
  const [far, close, dark] = [ship(300, 1), ship(40, 1), ship(20)];
  const lit = burning([far, close, dark]);
  assert.equal(lit.length, 2);
  const most = litMost(lit, ship(0));
  assert.ok(most[0]!.at[0] < 50, "the near one first");
});

test("air holds a jet to the widths it is given; without them it spreads as in a vacuum", () => {
  assert.equal(jetWidths(null, 1), null);
  assert.equal(jetWidths({ wide: [], fade_m: 3 }, 1), null);
  const w = jetWidths({ wide: [[2, 3], [10, 4]], fade_m: 3 }, 2)!;
  assert.deepEqual(w.slice(0, 3), [[0, 1], [1, 1.5], [5, 2]]);
  assert.equal(w.length, 6);
  assert.ok(w.every(([z, r], i) => !i || (z > w[i - 1]![0] && r >= w[i - 1]![1])), "and it goes on as it was");
});

test("a flat-sided engine burns in its own nozzle, which is open behind", () => {
  const placed = placeBuild({ format: "sse.build/1", name: "Pod", parts: [{ key: "t", part: "tank-2m" }, { key: "e", part: "engine-particle-bed", on: "t", place: "behind" }] } as BuildRecipe, palette).placed;
  const [b] = burners(placed, [{ key: "e", wall_k: 1200 }]);
  const pod = placed.find((q) => q.key === "e")!;
  assert.ok(b!.r_m < 0.9 * pod.part.shape.radius_m && b!.throat_m < b!.r_m / 2 && b!.bell_m < pod.part.shape.length_m / 2, JSON.stringify(b));
  assert.equal(b!.flat!.sides, 16);
  const g = partShapes(pod, 16).find((p) => p.finish === "drive")!.geometry;
  const [at, n] = [g.getAttribute("position"), g.getAttribute("normal")];
  let [lids, inside, corner, all] = [0, 0, 0, 0];
  for (let i = 0; i < at.count; i++) {
    // Its bands, its rams and its legs' tubes are bare metal too: the nozzle's own rings alone.
    const out = Math.hypot(at.getY(i), at.getZ(i));
    if (!b!.rings!.some(([x, r]) => Math.abs(at.getX(i) - b!.exit[0] - x) < 2e-3 && Math.abs(out - r) < 0.02 * r)) continue;
    all++;
    if (Math.abs(n.getX(i)) > 0.999) lids++;
    if (at.getY(i) * n.getY(i) + at.getZ(i) * n.getZ(i) < 0) inside++;
    if (Math.abs(at.getX(i) - b!.exit[0]) < 1e-4) corner = Math.max(corner, (at.getY(i) * b!.flat!.corner[1] + at.getZ(i) * b!.flat!.corner[2]) / b!.r_m);
  }
  assert.equal(lids, 0);
  assert.ok(all > 0);
  assert.equal(inside, all / 2);
  assert.ok(Math.abs(corner - 1) < 1e-3, `its glow's corner is the nozzle's own: ${corner}`);
});

test("an engine with a form of its own burns in the bell that form draws", () => {
  const size = { length_m: 2, radius_m: 1 };
  const form = { format: "sse.form/1", size: { length_m: 4, radius_m: 2 }, bodies: [{ family: "hull", at: [0.4, 0.2, 0], stations: [{ x: 0, r: 1.6 }, { x: 1, r: 1 }, { x: 2.4, r: 0.4 }], ends: ["open", "open"] }] };
  const e = { id: "own", name: "Own bell", kind: "engine", mass_t: 1, shape: { ...size, profile: [[0, 1], [1, 0.4]] }, form };
  const placed = placeBuild({ format: "sse.build/1", name: "Own", parts: [{ key: "t", part: "tank-2m" }, { key: "e", part: "own", on: "t", place: "behind" }] } as BuildRecipe, { ...palette, parts: [...palette.parts, e] } as unknown as typeof palette).placed;
  const [b] = burners(placed, [{ key: "e", wall_k: 1200 }]);
  assert.deepEqual(b!.rings, [[0, 0.8], [0.5, 0.5], [1.2, 0.2]]);
  assert.deepEqual([b!.r_m, b!.throat_m, b!.bell_m, b!.flat], [0.8, 0.2, 1.2, undefined]);
  // Its lip is where the form's is drawn: nothing of the part is further astern.
  const at = partShapes(placed.find((q) => q.key === "e")!, 16)[0]!.geometry.getAttribute("position");
  const stern = Math.min(...Array.from({ length: at.count }, (_, i) => at.getX(i)));
  assert.ok(Math.abs(stern - b!.exit[0]) < 1e-3, `${stern} and ${b!.exit[0]}`);
});
