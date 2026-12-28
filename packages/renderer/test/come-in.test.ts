// A craft coming in to its berth (AT3): it starts where it is, lines up clear of its carrier, and the places along a hull hold many.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stackPalette } from "../../ui-contract/src/index.ts";
import { berthOf, comeFrom, dockPlaces, spotsAlong, usualPlace } from "../src/berth.ts";
import { spaceModel, type SpaceModel } from "../src/space-built.ts";
import { comingNow, stood, turnedAbout, type HeldCome, type Standing, type Triad, type V3 } from "../src/space-stand.ts";
import { besideOf, type CraftHere } from "../../views/system-3d/src/crafts.ts";
import type { BuildRecipe } from "../src/ship-build.ts";

const read = (p: string) => JSON.parse(readFileSync(new URL(`../../../${p}`, import.meta.url), "utf8"));
const [base, ...packs] = ["packs/base-parts/pack.json", "store-packs/starship-parts/pack.json", "store-packs/mothership-ships/pack.json"].map(read);
const palette = stackPalette(base.provides.other.palette, packs);
const model = (id: string): SpaceModel => {
  const d = [base, ...packs].flatMap((p) => p.provides.other.designs ?? []).find((x: { id: string }) => x.id === id);
  return spaceModel(d.made.build as BuildRecipe, palette, { surfaces: {} } as never)!;
};
const near = (a: readonly number[], b: readonly number[], e = 1e-9) => assert.ok(a.every((x, i) => Math.abs(x - b[i]!) <= e), `${a} is not ${b}`);
const [carrier, drop] = [model("fan.mothership-ships.metamorphosis"), model("sse.starship-parts.dunlin")];
const I: Triad = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

test("it starts from where it is, and lines up with the two hulls clear of each other", () => {
  const b = berthOf(carrier, usualPlace(dockPlaces(carrier)), drop, usualPlace(dockPlaces(drop))).berth;
  const on = { r_m: [7e7, 10, 20] as V3, axes: [[0, 1, 0], [-1, 0, 0], [0, 0, 1]] as Triad };
  const c = comeFrom(on, { r_m: [7e7 + 500, 10, 20], axes: I }, b, carrier.radius_m + drop.radius_m, 600);
  near(c.at_m, [0, -500, 0]);
  near(c.x, [0, -1, 0]);
  const stop = b.at_m.map((x, i) => x + b.out[i]! * c.clear_m);
  assert.ok(Math.abs(Math.hypot(...stop) - carrier.radius_m - drop.radius_m) < 1e-6 || c.clear_m === 0);
});

test("the way in is drawn between the kernel's rows, turned about its carrier's line, and gives way to the berth", () => {
  const come: HeldCome = { axis: [0, 0, 1], left_s: 20, motion: [
    { after_s: 0, at_m: [100, 0, 0], x: [1, 0, 0], y: [0, 1, 0], turns: 0.5, hz: -0.05 },
    { after_s: 10, at_m: [60, 0, 0], x: [1, 0, 0], y: [0, 1, 0], turns: 0, hz: 0 },
    { after_s: 20, at_m: [50, 0, 0], x: [1, 0, 0], y: [0, 1, 0], turns: 0, hz: 0 },
  ] };
  near(comingNow(come, 0)!.at_m, turnedAbout([0, 0, 1], 0.5, [100, 0, 0]));
  // Half the time on it has gone further than half the turn: it is slowing.
  near(comingNow(come, 5)!.at_m, turnedAbout([0, 0, 1], 0.1875, [80, 0, 0]), 1e-6);
  assert.equal(comingNow(come, 20), null);
  const near_ = { r_m: [7e7, 0, 0] as V3, v_m_s: [0, 1e4, 0] as V3 };
  const all = (after_s: number): Standing[] => [
    { id: "a", near: near_, sun: [1, 0, 0], after_s },
    { id: "b", near: near_, sun: [1, 0, 0], after_s, held: { on: "a", berth: { at_m: [50, 0, 0], x: [1, 0, 0], y: [0, 1, 0], out: [1, 0, 0] }, come } },
  ];
  const at = (s: number) => stood(all(s), () => I, () => null).get("b")!.r_m[0] - 7e7;
  assert.ok(Math.abs(at(15) - 55) < 1e-6 && Math.abs(at(25) - 50) < 1e-6);
});

test("one told to turn over a time has gone half as far round by the end of it", () => {
  const spin = (after_s: number) => stood([{ id: "a", near: { r_m: [7e7, 0, 0], v_m_s: [0, 1e4, 0] }, sun: [1, 0, 0], after_s, heading: { of: "sky", x: [1, 0, 0], y: [0, 1, 0], turn: { hz: 0.01, axis: [0, 0, 1], from_hz: 0, over_s: 50 } } }], () => I, () => null).get("a")!.axes[0];
  near(spin(50), [0, 1, 0]);
  near(spin(75), [-1, 0, 0]);
});

test("a long hull holds a dozen side by side, none through another", () => {
  const by = usualPlace(dockPlaces(drop));
  const tug = { ...drop };
  const spots = [...dockPlaces(carrier), ...spotsAlong(carrier, tug, by)];
  assert.equal(new Set(spots.map((s) => s.id)).size, spots.length);
  const top = spots.filter((s) => s.id.startsWith("top")).map((s) => berthOf(carrier, s, tug, by).berth.at_m);
  for (const [i, a] of top.entries()) for (const b of top.slice(i + 1)) assert.ok(Math.abs(a[0] - b[0]) > 17, `${a} ${b}`);
  assert.ok(spots.length >= 12, `${spots.length} places on ${Math.round(carrier.radius_m * 2)} m`);
});

test("between two reads the picture has one on its way in where the kernel does", () => {
  interface Ship { held?: { come?: HeldCome } }
  const reads = readFileSync(new URL("../../../tests/golden/areas/compound.jsonl", import.meta.url), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as { type: string; at_s: number; ships: Ship[] });
  const at = (s: number) => reads.find((r) => r.type === "ships_are" && r.at_s === s)!.ships.find((x) => x.held?.come)!.held!.come!;
  const [drawn, told] = [comingNow(at(63115207300), 10)!, comingNow(at(63115207310), 0)!];
  near(drawn.at_m, told.at_m, 1);
  near(drawn.x, told.x, 5e-3);
});

test("the camera holds one coming in by itself while it is far, and both by the time they meet, with no jump", () => {
  const about: V3 = [5, 0, 0];
  const craft = (id: string, x: number, m: SpaceModel, more: Partial<CraftHere>) => ({ id, near: { r_m: [x, 0, 0], v_m_s: [0, 1, 0] }, model: m, with: "w", name: id, words: "", sun: [1, 0, 0], ...more }) as CraftHere;
  const at = (d: number) => [craft("on", 0, carrier, {}), craft("in", d, drop, { joins: { on: "on", about } })];
  const R = carrier.radius_m + drop.radius_m;
  near(besideOf(at(20 * R)[1]!, at(20 * R)).at_m, [20 * R, 0, 0]);
  assert.equal(besideOf(at(20 * R)[1]!, at(20 * R)).reach_m, drop.radius_m);
  const d = 0.9 * R;
  const joined = [craft("on", 0, carrier, { tie: "on" }), craft("in", d, drop, { tie: "on", line: { ends: [about, about], about, hz: 0.1 } })];
  for (const i of [0, 1]) assert.deepEqual(besideOf(at(d)[i]!, at(d)), besideOf(joined[i]!, joined));
});
