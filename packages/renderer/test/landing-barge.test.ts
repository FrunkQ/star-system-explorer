// A barge to land on at sea (FL5): drawn by the spaceflight parts pack, floated and judged by the kernel, and nothing in
// either knows it is a barge: it floats, and it has a deck.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { after } from "node:test";
import type { DescentPlan, Part, PartsPalette } from "../../ui-contract/src/index.ts";
import { nodeKernel } from "../../ui-contract/test/node-kernel.ts";
import { kernelHullOf } from "../src/floating.ts";
import { builtModel, builtPoint, standBuilt } from "../src/ground-built.ts";
import type { BuildRecipe } from "../src/ship-build.ts";

const read = (p: string) => JSON.parse(readFileSync(new URL(`../../../${p}`, import.meta.url), "utf8"));
const base = read("packs/base-parts/pack.json").provides.other.palette as PartsPalette;
const palette: PartsPalette = { ...base, parts: [...base.parts, ...(read("store-packs/spaceflight-parts/builds/craft-parts.json").parts as Part[])] };
const design = (read("store-packs/spaceflight-parts/pack.json").provides.other.designs as { id: string; made: { build: BuildRecipe } }[]).find((d) => d.id === "landing-barge")!;
const model = builtModel(design.made.build, palette)!;
const kernel = nodeKernel();
after(() => kernel.close());

const land = async (waves: object[], lander: unknown) => {
  const deck = { ...model.deck!, name: "the barge", afloat: { hull: kernelHullOf("the barge", model.floats!, model.bounds), waves } };
  const r = (await kernel.client.call({ op: "plan_descent", fixture: "Earth", quick: true, lat_deg: 26, lon_deg: -97.16, lander, deck } as never)) as unknown as { descent?: DescentPlan };
  assert.ok(r.descent, JSON.stringify(r).slice(0, 600));
  return r.descent;
};
const booster = { name: "booster", mass_kg: 30000, area_m2: 10.8, cd: 1, nose_radius_m: 1.8, lift_to_drag: 0, g_limit: 12, engine: { thrust_n: 8e5, isp_s: 282, propellant_kg: 4000 } };

test("it floats, its deck level and dry, wide enough and up out of the liquid", () => {
  assert.ok(model.floats && model.deck && !model.slab);
  const s = standBuilt({ id: "b", name: "", at_m: [0, 0], model, wrecked: false, faces_deg: 0 }, () => 0, () => ({ level_m: 0, depth_m: 500, density: 1025 }));
  const top = builtPoint(s, [40, 0, model.deck.height_m])[2];
  assert.ok(top > 4 && top < 6, `deck ${top} m over the sea`);
  assert.ok(model.deck.radius_m >= 25);
});

test("a rocket lands on it in a calm sea and is warned off it in a wild one", async () => {
  const wave = (amplitude_m: number) => [{ wavelength_m: 120, amplitude_m, period_s: 8.8, along_deg: 90 }];
  const calm = await land(wave(0.3), booster);
  assert.equal(calm.verdict, "landed", JSON.stringify(calm.hazards));
  assert.match(calm.hazards.find((h) => h.kind === "floating")!.why, /deeper with the craft on it/);
  const wild = await land(wave(7), booster);
  assert.equal(wild.verdict, "landed-on-a-bad-site");
  assert.ok(wild.hazards.some((h) => h.level === "danger" && (h.kind === "heave" || h.kind === "sway")));
});
