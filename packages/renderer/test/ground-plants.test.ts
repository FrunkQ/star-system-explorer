// VG3 and VG5: what grows on the ground, as it is coloured and as it stands. How much grows is the kernel's (sse-life
// and sse-kernel living tests); these hold that the drawing keeps the share it is given, and finds the same plant twice.
import { test } from "node:test";
import type { InstancedMesh } from "three";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { faceOf, type LivingLook, type LivingTile, type PlantKind, type SurfaceTile } from "../../ui-contract/src/index.ts";
import { CROWN_SHADE, plantsOver, plantsRgba, standRgb, withLiving } from "../src/living-look.ts";
import { groundColours, patchPoint, rockColour, siteFrame, type Patch } from "../src/surface-patch.ts";
import { cellChance, crownHoldsEye, crownRadius, keepAt, PlantField, PlantLife, plantOfCell, type GrowthAt } from "../src/ground-plants.ts";
import { GroundClipmap } from "../src/ground-clipmap.ts";
import { PICTURE_H, PICTURE_LAYERS, PICTURE_W, PICTURE_WAYS, plantPictures } from "../src/plant-cards.ts";
import { LEAVES, PART, plantShape } from "../src/plant-shapes.ts";

const kind = (over: Partial<PlantKind>): PlantKind => ({ id: "k", part: "tall", form: "layered crown", colour: "main", height: 1, height_m: 20, stem: 0.025, clear: 0.35, width: 0.35, crown: 1, tiers: 4, leaf_m: 0.08, leaf_aspect: 0.5, droop: 0.2, lean_deg: 0, to_star: 0, sun_deg: 40, moist: 0.6, share: 1, ...over }) as PlantKind;
const look = {
  colours: [
    { lineage: "main", rgb: [0.03, 0.08, 0.03] },
    { lineage: "second", rgb: [0.1, 0.02, 0.09] },
    { lineage: "fungal", rgb: [0.3, 0.1, 0.02] },
  ],
  kinds: [kind({ id: "a" }), kind({ id: "b", colour: "second" as PlantKind["colour"], share: 0.3 }), kind({ id: "g", part: "ground", form: "blade tuft", height_m: 0.4, width: 0.8 }), kind({ id: "f", part: "fungal", form: "stalk and cap", height_m: 0.3, width: 0.7, clear: 0.6, colour: "fungal" as PlantKind["colour"] })],
} as unknown as LivingLook;

const SPACING = 305;
const everywhere = (g: Partial<GrowthAt>) => () => ({ closure: 0.8, low: 0.5, moist: 0.6, canopy_m: 20, ...g });

/** Every tall plant of a square of cells. */
const wood = (g: Partial<GrowthAt>, keep = 1, n = 90) => {
  const life = new PlantLife(look, SPACING);
  const out = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) out.push(plantOfCell(life, 7, 2, "tall", 1000 + i, 5000 + j, SPACING, everywhere(g), keep));
  const cell = SPACING / 2 ** life.level.tall;
  return { plants: out.filter((p) => p !== null), area: (n * cell) ** 2, cell };
};
/** The share of the sky crowns falling at random close. */
const closed = (w: ReturnType<typeof wood>) => 1 - Math.exp(-w.plants.reduce((s, p) => s + (Math.PI / 4) * p.w * p.w, 0) / w.area);

test("a wood's crowns close the share of the sky the kernel gives", () => {
  for (const closure of [0.1, 0.3, 0.6, 0.85]) {
    const got = closed(wood({ closure }));
    assert.ok(Math.abs(got - closure) < 0.07, `${closure} asked, ${got} closed`);
  }
});

test("a wood seen from farther off has fewer trees and closes the same", () => {
  const near = wood({ closure: 0.5 });
  const far = wood({ closure: 0.5 }, keepAt(1000));
  assert.ok(far.plants.length < 0.4 * near.plants.length && far.plants.length > 0.1 * near.plants.length);
  assert.ok(Math.abs(closed(far) - closed(near)) < 0.08);
});

test("nothing stands where nothing grows, and the same place grows the same plant", () => {
  assert.equal(wood({ closure: 0 }).plants.length, 0);
  assert.equal(wood({ canopy_m: 0 }).plants.length, 0);
  assert.equal(cellChance(0, 10, 3), 0);
  const life = new PlantLife(look, SPACING);
  const at = (i: number, seed = 7) => plantOfCell(life, seed, 2, "ground", i, 9, SPACING, everywhere({ low: 1 }));
  assert.deepEqual(at(123456), at(123456));
  assert.notDeepEqual(at(123456), at(123456, 8));
  assert.equal(plantOfCell(life, 7, 2, "tall", 1, 9, SPACING, () => null), null);
});

test("both lineages stand in a wood, and rotters are the rare ones", () => {
  const w = wood({});
  const second = w.plants.filter((p) => look.kinds[p.kind]!.colour === ("second" as PlantKind["colour"])).length / w.plants.length;
  assert.ok(second > 0.08 && second < 0.45, `second lineage ${second}`);
  const life = new PlantLife(look, SPACING);
  let f = 0;
  for (let i = 0; i < 10000; i++) if (plantOfCell(life, 7, 2, "fungal", i % 100, Math.floor(i / 100), SPACING, everywhere({}))) f++;
  assert.ok(f > 0 && f < 400, `${f} in 10,000`);
});

test("a world set to a jungle hides its ground, whatever its plants are (VG7)", () => {
  // Shares of a patch seen from above that some low plant or bush covers, laid as squares of points.
  const hidden = (l: LivingLook, low: number) => {
    const life = new PlantLife(l, SPACING);
    const at = [];
    for (const storey of ["ground", "bush"] as const) {
      const cell = SPACING / 2 ** life.level[storey];
      const n = Math.ceil(24 / cell);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) at.push(plantOfCell(life, 7, 2, storey, 5000 * 2 ** life.level[storey] + i, 5000 * 2 ** life.level[storey] + j, SPACING, everywhere({ low, closure: 0 })));
    }
    const plants = at.filter((p) => p !== null).map((p) => ({ x: (p.px - 5000) * SPACING, y: (p.py - 5000) * SPACING, r: p.w / 2 }));
    let n = 0;
    for (let j = 0; j < 60; j++) for (let i = 0; i < 60; i++) if (plants.some((p) => Math.hypot(p.x - 4 - i / 4, p.y - 4 - j / 4) < p.r)) n++;
    return { share: n / 3600, plants: plants.length, widest: Math.max(...plants.map((p) => p.r * 2)) };
  };
  const bare = { ...look, kinds: [...look.kinds, kind({ id: "u", part: "bush", form: "bush", height_m: 2, width: 0.8 })] } as LivingLook;
  const jungle = { ...bare, growth: { id: "jungle", leaf: 3, apart: 1.2, bushes: 0.4, floor: 0.3 } } as LivingLook;
  const was = hidden(bare, 0.4);
  const now = hidden(jungle, 0.99);
  assert.ok(was.share < 0.7, `${was.share} hidden as grown`);
  assert.ok(now.share > 0.97, `${now.share} hidden in a jungle`);
  // No more plants than the tier already draws in a full meadow, for bigger leaves.
  assert.ok(now.plants <= 1.1 * hidden(bare, 1).plants, `${now.plants}`);
  // Great sheets are not made greater still: the eye stands among them.
  const sheets = { ...jungle, kinds: jungle.kinds.map((k) => (k.part === "bush" ? { ...k, height_m: 3, width: 2 } : k)) } as LivingLook;
  assert.ok(hidden(sheets, 0.99).widest < 6 * 1.25 * 1.5);
});

test("bushes on dry ground are low and far apart, unless the world is set to grow thicker", () => {
  const bushy = { ...look, kinds: [...look.kinds, kind({ id: "u", part: "bush", form: "bush", height_m: 3, width: 0.8 })] } as LivingLook;
  const stand = (l: LivingLook, moist: number) => {
    const life = new PlantLife(l, SPACING);
    const got = [];
    for (let j = 0; j < 80; j++) for (let i = 0; i < 80; i++) got.push(plantOfCell(life, 7, 2, "bush", 90000 + i, 90000 + j, SPACING, everywhere({ moist, low: 0.63, closure: 0, canopy_m: 0 })));
    const all = got.filter((p) => p !== null);
    return { count: all.length, tallest: Math.max(...all.map((p) => p.h)) };
  };
  const wet = stand(bushy, 0.7);
  const dry = stand(bushy, 0.235);
  assert.ok(wet.tallest > 3, `${wet.tallest}`);
  assert.ok(dry.tallest < 1.4, `${dry.tallest} m tall on dry ground`);
  assert.ok(dry.count > 0 && dry.count < 0.5 * wet.count, `${dry.count} of ${wet.count} bushes`);
  const thick = { ...bushy, growth: { id: "jungle", leaf: 3, apart: 1.2, bushes: 0.4, floor: 0.3 } } as LivingLook;
  assert.equal(stand(thick, 0.235).tallest, stand(thick, 0.7).tallest);
});

test("a crown is widest inside and closes at both ends", () => {
  for (const c of [0, 0.5, 1, 1.5, 2]) {
    assert.equal(crownRadius(c, 0), 0);
    assert.equal(crownRadius(c, 1), 0);
    const most = Math.max(...Array.from({ length: 99 }, (_, i) => crownRadius(c, (i + 1) / 100)));
    assert.ok(most > 0.8 && most <= 1.001, `crown ${c} widest ${most}`);
  }
  const peak = (c: number) => Array.from({ length: 99 }, (_, i) => (i + 1) / 100).reduce((b, t) => (crownRadius(c, t) > crownRadius(c, b) ? t : b), 0.01);
  assert.ok(peak(0) < peak(1) && peak(1) < peak(2), "a spire is widest low, a flat top high");
});

test("a camera among the tops is not shut in one crown, and a walker loses no tree", () => {
  const tree = { x: 10, y: 0, w: 8, h: 30 };
  assert.ok(crownHoldsEye(tree, 100, 0.35, [12, 1, 120]), "in the crown");
  assert.ok(!crownHoldsEye(tree, 100, 0.35, [10.6, 0, 101.7]), "beside the stem, on foot");
  assert.ok(!crownHoldsEye(tree, 100, 0.35, [18, 0, 120]), "beside the crown");
  assert.ok(!crownHoldsEye(tree, 100, 0.35, [10, 0, 134]), "over the top");
});

test("every kind has a shape: whole numbers, unit normals, its foot on the ground and its top at its height", () => {
  for (const k of look.kinds)
    for (const weight of [0, 1])
      for (let v = 0; v < 3; v++) {
        const s = plantShape(k, v, weight);
        assert.equal(s.position.length, s.normal.length);
        assert.equal(s.position.length, s.look.length);
        assert.ok(s.position.length > 0 && s.position.every(Number.isFinite));
        let [lo, hi, wide] = [Infinity, -Infinity, 0];
        for (let i = 0; i < s.position.length; i += 3) {
          lo = Math.min(lo, s.position[i + 2]!);
          hi = Math.max(hi, s.position[i + 2]!);
          wide = Math.max(wide, Math.hypot(s.position[i]!, s.position[i + 1]!));
          assert.ok(Math.abs(Math.hypot(s.normal[i]!, s.normal[i + 1]!, s.normal[i + 2]!) - 1) < 1e-4);
          assert.ok(s.look[i + 1]! >= 0 && s.look[i + 1]! <= 1.001);
        }
        assert.ok(lo > -0.2 && lo < 0.05 && hi > 0.7 && hi < 1.25 && wide < 1, `${k.id}: ${lo} to ${hi}, ${wide} out`);
      }
  const leaves = (w: number) => plantShape(look.kinds[0]!, 0, w).look.filter((_, i) => i % 3 === 0).filter((x) => x === PART.leaf).length / 12;
  assert.equal(leaves(0), LEAVES.tall[0]);
  assert.equal(leaves(1), LEAVES.tall[1]);
});

test("plants colour the ground by the share they hide, and a wood is darker than its leaves", () => {
  const stand = standRgb(look, 0.6);
  assert.deepEqual(plantsOver(stand, 0, 0), { rgb: [0, 0, 0], share: 0 });
  const w = plantsOver(stand, 1, 1);
  assert.equal(w.share, 1);
  assert.ok(Math.abs(w.rgb[1] - CROWN_SHADE * stand.tall[1]) < 1e-9);
  const g = { z: 0, hue: [180, 170, 160] as [number, number, number], albedo: 0.3, depth: 0, cover: 0 };
  const bare = groundColours(g as never).albedo;
  const grownOver = groundColours({ ...g, plants: [40, 90, 40, 255] } as never).albedo;
  const half = groundColours({ ...g, plants: [40, 90, 40, 128] } as never).albedo;
  for (let j = 0; j < 3; j++) assert.ok(Math.abs(half[j]! - (bare[j]! + grownOver[j]!) / 2) < 0.003);
});

test("a cave's rock wears neither the plants nor the snow on the ground above it", () => {
  const one = (v: number[]) => new Float32Array(v);
  const four = (v: number[]) => [...v, ...v, ...v, ...v];
  const p = { n: 2, half_m: 1, step_m: 2, height_m: new Float32Array(4), floor_m: new Float32Array(4), cover: new Uint8Array(4), material: new Uint8Array(4), albedo: new Float32Array(4).fill(0.8), bare: one(four([0.8, 0.8, 0.8])), rock: one(four([0.3, 0.25, 0.2])), plants: new Uint8Array(four([40, 90, 40, 200])) } as unknown as Patch;
  const g = patchPoint(p, 0, 0);
  assert.ok(groundColours(g).albedo[1] > groundColours(g).albedo[0], "the ground is green");
  rockColour(g).forEach((v, j) => assert.ok(Math.abs(v - [0.3, 0.25, 0.2][j]!) < 1e-6));
  // With no colour of its own the rock takes its material's, still without the plants.
  const plain = { ...g, bare: undefined, rock: undefined };
  assert.deepEqual(rockColour(plain), groundColours({ ...plain, plants: undefined }).albedo);
});

test("a tile with nothing growing on it is handed back as it was", () => {
  const key = { face: 0, level: 0, x: 0, y: 0 };
  const t = { key, samples: 2 } as unknown as SurfaceTile;
  const l = (v: number) => ({ key, samples: 2, spacing_m: 1, closure: new Uint8Array(4).fill(v), ground: new Uint8Array(4), moist: new Uint8Array(4).fill(150), canopy_dm: new Uint16Array(4).fill(200) }) as unknown as LivingTile;
  assert.equal(withLiving([t], null)[0], t);
  assert.equal(withLiving([t], { look, tiles: [l(0)] })[0], t);
  assert.equal(withLiving([t], { look, tiles: [l(255)] })[0]!.living, undefined);
  const near = withLiving([t], { look, tiles: [l(255)] }, true)[0]!;
  assert.equal(near.plants_rgba![3], 255);
  assert.ok(near.living);
});

const PLANS = ["sails", "fan", "spiral", "dishes", "globes", "hoops", "ribbons"] as const;
const odd = (over: Partial<PlantKind>) => kind({ fold: 3, twist: 0.6, lobes: 5, leaf_aspect: 0.6, ...over });

test("a plant that is not a tree is a whole, lit shape that keeps to its own size, whatever its numbers", () => {
  for (const plan of PLANS)
    for (const part of ["tall", "bush", "ground"] as const)
      for (const over of [{}, { fold: 8, twist: -3, lobes: 14, width: 0.2, clear: 0, crown: 0 }, { fold: plan === "fan" ? 2 : 3, twist: 0, lobes: 0, width: 2.5, tiers: 1, crown: 2, droop: 1 }])
        for (const weight of [0, 1]) {
          const s = plantShape(odd({ plan, part, ...over }), 1, weight);
          const what = `${plan} ${part} ${JSON.stringify(over)} ${weight}`;
          const n = s.position.length / 9;
          assert.ok(n > 30 && n < 12000, `${what}: ${n} triangles`);
          for (let i = 0; i < s.position.length; i += 3) {
            const [x, y, z] = [s.position[i]!, s.position[i + 1]!, s.position[i + 2]!];
            assert.ok(Math.hypot(x, y) < 0.95 && z > -0.45 && z < 1.35, `${what}: ${x},${y},${z}`);
            assert.ok(Math.abs(Math.hypot(s.normal[i]!, s.normal[i + 1]!, s.normal[i + 2]!) - 1) < 1e-3, `${what}: a normal`);
            assert.ok(s.look[i + 1]! >= 0 && s.look[i + 1]! <= 1.001 && Math.abs(s.look[i + 2]!) <= 1, `${what}: its look`);
          }
        }
});

test("dishes, globes and sails repeat round the stem as many times as their lineage's symmetry", () => {
  // The share of a full turn's outline that comes back after 1/fold of a turn, against a turn that is no symmetry of it.
  const rim = (plan: PlantKind["plan"], fold: number) => {
    const s = plantShape(odd({ plan, fold, tiers: 1, twist: 0, lobes: 0, lean_deg: -1.5 }), 0, 0);
    const far = new Float64Array(360);
    for (let i = 0; i < s.position.length; i += 3) {
      const [x, y] = [s.position[i]!, s.position[i + 1]!];
      const a = Math.floor(((Math.atan2(y, x) / (2 * Math.PI) + 1) % 1) * 360);
      far[a] = Math.max(far[a]!, Math.hypot(x, y));
    }
    return Math.max(...far.map((r, a) => (r > 0.45 ? Math.cos((2 * Math.PI * fold * a) / 360) : -1)));
  };
  for (const fold of [3, 5]) assert.ok(rim("dishes", fold) > 0.95);
  const across = plantShape(odd({ plan: "fan", fold: 2, twist: 0, lobes: 0 }), 0, 0).position;
  let deep = 0;
  for (let i = 1; i < across.length; i += 3) deep = Math.max(deep, Math.abs(across[i]!));
  assert.ok(deep < 0.15, `a fan is flat: ${deep}`);
});

test("far pictures hold the shape: only for tall plants that are not trees, each way round and from above", () => {
  const p = plantPictures([kind({}), odd({ plan: "fan", fold: 2, twist: 0 }), odd({ plan: "globes", part: "bush" }), odd({ plan: "dishes" })]);
  assert.deepEqual(p.first, [-1, 0, -1, PICTURE_LAYERS]);
  assert.equal(p.layers, 2 * PICTURE_LAYERS);
  const filled = (layer: number) => {
    let n = 0;
    for (let q = 0; q < PICTURE_W * PICTURE_H; q++) if (p.data[(layer * PICTURE_W * PICTURE_H + q) * 4 + 3]) n++;
    return n / (PICTURE_W * PICTURE_H);
  };
  // A flat fan is wide seen from its face, thin from its edge.
  const ways = Array.from({ length: PICTURE_WAYS }, (_, w) => filled(w));
  assert.ok(Math.max(...ways) > 0.3 && Math.min(...ways) < 0.35 * Math.max(...ways), ways.join());
  for (let l = PICTURE_LAYERS; l < p.layers; l++) assert.ok(filled(l) > 0.05, `layer ${l}`);
  // Bytes: across, up, leaf, there. The foot is at the bottom row.
  const foot = Array.from({ length: PICTURE_W }, (_, i) => p.data[(PICTURE_LAYERS * PICTURE_W * PICTURE_H + PICTURE_W + i) * 4 + 3]!).filter(Boolean).length;
  assert.ok(foot > 0 && foot < PICTURE_W / 3, `${foot}`);
});

test("a wood drawn at Full keeps its trees and bushes however slow the frames, and at Light a few trees, none on a phone", async () => {
  const { vec4, vec3 } = await import("three/tsl");
  const { createPlantsGpu } = await import("../src/gpu-plants.ts");
  const { groundMarch, clipmapTier } = await import("../src/ground-clipmap.ts");
  const { TrueRun } = await import("../src/true-run.ts");
  const { LIBRARY } = await import("../src/passes.ts");
  const recipe = JSON.parse(readFileSync(new URL("../src/recipes/land-true.json", import.meta.url), "utf8"));
  const light = { lit: () => vec3(0, 0, 0), seen: () => vec4(0, 0, 0, 1), ink: vec3(0, 0, 0) } as unknown as Parameters<typeof createPlantsGpu>[0];
  const drawnAt = async (quality: "full" | "light", phone = false) => {
    const run = new TrueRun({
      recipe,
      library: LIBRARY,
      pixels: 1600 * 900,
      backend: "webgl2",
      source: "render.land",
      device: { caps: async () => ({ backend: "webgl2", compute: false }) as never, speed: async () => null, quality: () => quality, heatCeiling: () => null, heatDown: () => null, onChange: () => () => {} },
    });
    await run.place();
    for (let i = 0; i < 100; i++) run.frame(900, i * 900);
    const gpu = createPlantsGpu(light, groundMarch(clipmapTier(run.settings().tier), phone).plants);
    const map = {
      s: { living: look, spacing_m: SPACING, seed: 7, radius_m: 6.4e6 },
      face: 2,
      plants: new Uint8Array(4),
      levels: [{ filled: true, version: 1 }],
      levelAtNode: () => 0,
      ready: () => true,
      growthAt: everywhere({ closure: 0.9 }),
      nodeOfLocal: (x: number, y: number) => [x / SPACING, y / SPACING],
      localOfNode: (i: number, j: number) => [i * SPACING, j * SPACING],
      heightAt: () => 0,
      heightAtNode: () => 0,
      cleared: () => false,
      unwooded: () => false,
    } as unknown as Parameters<typeof gpu.place>[0];
    let got = gpu.place(map, [0, 0, 2], [0.3, 0, 0.95], true, 0.005);
    for (let i = 0; i < 100 && got.busy; i++) got = gpu.place(map, [0, 0, 2], [0.3, 0, 0.95], true, 0.005);
    // The same plants on ground laid again: the same meshes, and one material for every shape, so no shader is written again.
    const shapes = () => [...gpu.casters.children, ...gpu.group.children].filter((m) => (m as InstancedMesh).geometry.getAttribute("tone")) as InstancedMesh[];
    const were = shapes();
    assert.ok(new Set(were.map((m) => m.material)).size <= 1);
    const again = { ...map, s: { ...map.s, living: structuredClone(look) } } as unknown as typeof map;
    let next = gpu.place(again, [0, 0, 2], [0.3, 0, 0.95], true, 0.005);
    for (let i = 0; i < 100 && next.busy; i++) next = gpu.place(again, [0, 0, 2], [0.3, 0, 0.95], true, 0.005);
    assert.deepEqual([next.shapes, next.low], [got.shapes, got.low]);
    assert.deepEqual(new Set(shapes()), new Set(were));
    gpu.dispose();
    return got;
  };
  const full = await drawnAt("full");
  assert.ok(full.shapes > 20 && full.cards > 200 && full.low > 20, JSON.stringify(full));
  // Light: a few trees as flat pictures, and nothing else (Alex, 27 Dec 2026).
  const few = await drawnAt("light");
  assert.deepEqual([few.shapes, few.low], [0, 0]);
  assert.ok(few.cards > 100 && few.cards <= 800, JSON.stringify(few));
  // A phone draws none, as before (Alex's yes, VG5).
  const phone = await drawnAt("light", true);
  assert.deepEqual([phone.shapes, phone.cards, phone.low], [0, 0, 0]);
});

test("a plant drawn close up stands where it grows, wherever the eye is and whoever holds the shadow casters", async () => {
  const { Group, Matrix4, Vector3 } = await import("three");
  const { vec4, vec3 } = await import("three/tsl");
  const { createPlantsGpu } = await import("../src/gpu-plants.ts");
  const { PLANT_REACH } = await import("../src/ground-plants.ts");
  const light = { lit: () => vec3(0, 0, 0), seen: () => vec4(0, 0, 0, 1), ink: vec3(0, 0, 0) } as unknown as Parameters<typeof createPlantsGpu>[0];
  const gpu = createPlantsGpu(light, { ...PLANT_REACH.high, card_m: 200, bush_m: 0, tuft_m: 0 });
  // Flat ground, wooded all over.
  const map = {
    s: { living: { ...look, kinds: [look.kinds[0]!] }, spacing_m: SPACING, seed: 7, radius_m: 6.4e6 },
    face: 2,
    plants: new Uint8Array(4),
    levels: [{ filled: true, version: 1 }],
    levelAtNode: () => 0,
    ready: () => true,
    growthAt: everywhere({ closure: 0.5 }),
    nodeOfLocal: (x: number, y: number) => [x / SPACING, y / SPACING],
    localOfNode: (i: number, j: number) => [i * SPACING, j * SPACING],
    heightAt: () => 3,
    heightAtNode: () => 3,
    cleared: () => false,
    unwooded: () => false,
  } as unknown as Parameters<typeof gpu.place>[0];
  // As the ground holds it (gpu-ground.ts): the casters under a group of its own.
  const ground = new Group();
  const held = new Group();
  held.add(gpu.casters);
  ground.add(held, gpu.group);
  const wasCast = gpu.version;
  const feet = (eye: [number, number, number]) => {
    for (let i = 0; i < 50 && gpu.place(map, eye, [0.3, 0, 0.95], true, 0.005).busy; i++);
    gpu.place(map, eye, [0.3, 0, 0.95], true, 0.005);
    ground.updateMatrixWorld(true);
    const out = new Set<string>();
    held.traverse((o) => {
      const m = o as InstanceType<typeof import("three").InstancedMesh>;
      if (!m.isInstancedMesh) return;
      for (let i = 0; i < m.count; i++) {
        const M = new Matrix4();
        m.getMatrixAt(i, M);
        const at = new Vector3().setFromMatrixPosition(M.premultiply(m.matrixWorld));
        out.add(`${Math.round((at.x + eye[0]) * 10)}/${Math.round((at.y + eye[1]) * 10)}/${Math.round((at.z + eye[2]) * 10)}`);
      }
    });
    return out;
  };
  const a = feet([0, 0, 5]);
  const b = feet([12, -9, 6]);
  assert.ok(gpu.version > wasCast, "the shadow picture is drawn again for new casters");
  assert.ok(a.size > 5 && b.size > 5, `${a.size} ${b.size}`);
  const both = [...a].filter((k) => b.has(k)).length;
  assert.ok(both > 0.6 * Math.min(a.size, b.size), `${both} of ${a.size} and ${b.size} stand still`);
  for (const k of a) assert.ok(Math.abs(Number(k.split("/")[2]) - 30) <= 1, k);
  gpu.place(map, [0, 0, 5], [0.3, 0, 0.95], false, 0.005);
  assert.equal(gpu.casters.visible, false);
  gpu.dispose();
  // Light's flat trees cast nothing: walking among them never has the shadow picture drawn again.
  const flat = createPlantsGpu(light, PLANT_REACH.light);
  let trees = 0;
  for (let i = 0; i < 60; i++) trees = flat.place(map, [i * 3, 0, 5], [0.3, 0, 0.95], true, 0.005).cards;
  assert.ok(trees > 100, `${trees}`);
  assert.equal(flat.version, 0);
  flat.dispose();
});

test("trees and bushes keep off what is built and a craft's landing place, and grass comes up to a building", () => {
  const S = 32;
  const N = S * S;
  const spacing_m = 70;
  const up = siteFrame(20, 30).up;
  const { face, u, v } = faceOf(up);
  const at = (q: number) => Math.floor((((q + 1) / 2) * 2 ** 10 * S) / S);
  const living = (key: object) => ({ key, samples: S, spacing_m, closure: new Uint8Array(N).fill(230), ground: new Uint8Array(N).fill(200), moist: new Uint8Array(N).fill(150), canopy_dm: new Uint16Array(N).fill(200) }) as unknown as LivingTile;
  const tiles = [];
  for (let y = at(v) - 1; y <= at(v) + 1; y++)
    for (let x = at(u) - 1; x <= at(u) + 1; x++) {
      const key = { face, level: 10, x, y };
      tiles.push({ address: "b", key, samples: S, spacing_m, epoch_myr: 0, elevation_dm: new Array(N).fill(0), material: new Array(N).fill(0), cover: new Array(N).fill(0), albedo: new Array(N).fill(150), slope_ddeg: new Array(N).fill(0), surface_age_myr: new Array(N).fill(3000), pending: [], hash: `${x}/${y}`, living: living(key), plants_rgba: plantsRgba(living(key), look)! });
    }
  const grown = (woods: { x: number; y: number; r: number; low?: number; kept?: boolean }[]) => {
    const map = new GroundClipmap({ seed: 7, tiles, level: 10, samples: S, spacing_m, radius_m: (spacing_m * 2 ** 10 * S * 2) / Math.PI, site: { lat: 20, lon: 30 }, n: 31, levels: 7, beyond: () => ({ z: 0, cover: 0, material: 0, albedo: 0.15 }), detail: {}, living: look, woods } as unknown as ConstructorParameters<typeof GroundClipmap>[0]);
    map.update(0, 0);
    const field = new PlantField(map, look);
    const tall = field.tall([0, 0, 0], 250, 1e9).flatMap((c) => c.plants);
    /** The ground's own colour and how high its carpet of crowns stands, at the node nearest a place. */
    const seen = (x: number, y = 0) => {
      const [i, j] = map.nodeOfLocal(x, y).map(Math.round) as [number, number];
      const q = ((((j % 31) + 31) % 31) * 31 + (((i % 31) + 31) % 31)) * 4;
      return { green: map.look[q + 1]!, carpet_m: -map.look[q + 3]! };
    };
    return { tall, seen, grass: field.near("ground", 0, 0, 40, 1e5) };
  };
  const least = (ps: { x: number; y: number }[], x = 0) => ps.reduce((m, p) => Math.min(m, Math.hypot(p.x - x, p.y)), Infinity);
  const wild = grown([]);
  assert.ok(wild.tall.length > 100 && least(wild.tall) < 12, `${wild.tall.length} trees, the nearest ${least(wild.tall)} m off`);
  const pad = grown([{ x: 0, y: 0, r: 90 }]);
  assert.ok(least(pad.tall) >= 90 && least(pad.tall) < 110, `${least(pad.tall)} m`);
  assert.ok(least(pad.grass) < 3, "grass grows on kept ground");
  assert.ok(least(grown([{ x: 0, y: 0, r: 20, low: 20 }]).grass) >= 20, "nothing at all under a craft");
  assert.ok(least(grown([{ x: 100, y: 0, r: 60 }]).tall, 100) >= 60, "wherever on the ground it stands");
  // Ground people keep is a meadow, no shade of a wood that is gone, and the wood thins toward it: no ring from above.
  const kept = grown([{ x: 0, y: 0, r: 300, kept: true }]);
  assert.ok(least(kept.tall) >= 300, `${least(kept.tall)} m`);
  assert.ok(kept.seen(0).green > 1.1 * wild.seen(0).green, `${kept.seen(0).green} against ${wild.seen(0).green} under the wood`);
  assert.equal(kept.seen(0).carpet_m, 0);
  assert.ok(Math.abs(kept.seen(480).carpet_m - wild.seen(480).carpet_m) < 1e-6 && kept.seen(480).green === wild.seen(480).green, "the wood is whole again well inside twice the clearing");
  const ring = (r: number) => {
    const of = Array.from({ length: 72 }, (_, k) => [r * Math.cos((k * Math.PI) / 36), r * Math.sin((k * Math.PI) / 36)] as const).map(([x, y]) => kept.seen(x, y).carpet_m / wild.seen(x, y).carpet_m);
    return { mean: of.reduce((p, c) => p + c, 0) / of.length, thin: of.filter((c) => c > 0.05 && c < 0.95).length };
  };
  const [near, mid, far] = [ring(330), ring(370), ring(560)];
  assert.ok(near!.mean < mid!.mean && mid!.mean < far!.mean && mid!.thin > 20, JSON.stringify([near, mid, far]));
});
