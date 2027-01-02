// What stands round the eye depends on where the eye is, never on how it came there: two takes of one landing, or two
// runs of one test, must grow the same wood (30 Dec 2026: 2,807 trees in one run and 2,932 in the next).
import { test } from "node:test";
import assert from "node:assert/strict";
import { faceOf, type LivingLook, type PlantKind, type SurfaceTile } from "../../ui-contract/src/index.ts";
import { GroundClipmap } from "../src/ground-clipmap.ts";
import { siteFrame } from "../src/surface-patch.ts";

const [R, S, LEVEL] = [6_371_000, 64, 9];
const SPACING = ((Math.PI / 2) * R) / (2 ** LEVEL * S);
const SITE = { lat: 10.3, lon: 20.7 };
const kind = (over: Partial<PlantKind>): PlantKind => ({ id: "k", part: "tall", form: "layered crown", colour: "main", height: 1, height_m: 20, stem: 0.025, clear: 0.35, width: 0.35, crown: 1, tiers: 4, leaf_m: 0.08, leaf_aspect: 0.5, droop: 0.2, lean_deg: 0, to_star: 0, sun_deg: 40, moist: 0.6, share: 1, ...over }) as PlantKind;
const living = { colours: [{ lineage: "main", rgb: [0.03, 0.08, 0.03] }], kinds: [kind({ id: "a" }), kind({ id: "b", part: "bush" as PlantKind["part"], height_m: 2, width: 0.8 })] } as unknown as LivingLook;

/** Rough, hilly ground, wooded all over. */
function ground(): GroundClipmap {
  const { face, u, v } = faceOf(siteFrame(SITE.lat, SITE.lon).up);
  const N0 = 2 ** LEVEL * S;
  const [cx, cy] = [((u + 1) / 2) * N0, ((v + 1) / 2) * N0];
  const tiles: SurfaceTile[] = [];
  const N = S * S;
  for (let ty = Math.floor((cy - 60) / S); ty <= Math.floor((cy + 60) / S); ty++)
    for (let tx = Math.floor((cx - 60) / S); tx <= Math.floor((cx + 60) / S); tx++) {
      const elevation_dm: number[] = [];
      for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) elevation_dm.push(Math.round(900 * Math.sin((tx * S + i) / 2) * Math.cos((ty * S + j) / 3)));
      const all = (x: number) => new Array<number>(N).fill(x);
      tiles.push({ address: "b", key: { face, level: LEVEL, x: tx, y: ty }, samples: S, spacing_m: SPACING, epoch_myr: 0, elevation_dm, material: all(0), cover: all(0), albedo: all(150), slope_ddeg: all(0), surface_age_myr: all(3000), pending: [], hash: `${tx}/${ty}` });
    }
  const c = new GroundClipmap({ seed: 7, tiles, level: LEVEL, samples: S, spacing_m: SPACING, radius_m: R, site: SITE, n: 63, levels: 9, beyond: () => ({ z: 0, cover: 0, material: 0, albedo: 0.15 }), detail: { roughness_m: 25 }, living });
  return Object.assign(c, { plants: new Uint8Array(4), growthAt: () => ({ closure: 0.6, low: 0.5, moist: 0.6, canopy_m: 20 }) });
}

test("the same place grows the same wood, however the eye came to it and however slowly the ground came in", async () => {
  const { Matrix4 } = await import("three");
  const { vec4, vec3 } = await import("three/tsl");
  const { createPlantsGpu } = await import("../src/gpu-plants.ts");
  const { PLANT_REACH } = await import("../src/ground-plants.ts");
  const light = { lit: () => vec3(0, 0, 0), seen: () => vec4(0, 0, 0, 1), ink: vec3(0, 0, 0) } as unknown as Parameters<typeof createPlantsGpu>[0];
  const sun: [number, number, number] = [0.6, 0, 0.8];
  /** Fly the way, each step with the levels it can see, `budget` nodes a frame; then stand still until nothing more comes. */
  const wood = (cards: number, way: [number, number, number][], budget: number) => {
    const c = ground();
    const gpu = createPlantsGpu(light, { ...PLANT_REACH.high, card_m: 500, cards });
    const end = way.at(-1)!;
    const step = (eye: [number, number, number]) => {
      const finest = eye[2] > 700 ? 3 : 8;
      return (c.update(eye[0], eye[1], finest, budget), gpu.place(c, eye, sun, true, 0.005, finest));
    };
    for (const eye of way) step(eye);
    let got = step(end);
    let frames = 1;
    for (; got.busy && frames < 2000; frames++) got = step(end);
    assert.ok(!got.busy, "it comes to rest");
    const all: string[] = [];
    for (const g of [gpu.group, gpu.casters])
      g.traverse((o) => {
        const m = o as InstanceType<typeof import("three").InstancedMesh>;
        const M = new Matrix4();
        if (m.isInstancedMesh && m.visible) for (let i = 0; i < m.count; i++) (m.getMatrixAt(i, M), all.push(M.elements.map((x) => x.toFixed(3)).join()));
      });
    gpu.dispose();
    return { got, all: all.sort() };
  };
  const z = ground();
  z.update(0, 0);
  const eye: [number, number, number] = [0, 0, z.heightAt(0, 0) + 8];
  const down: [number, number, number][] = Array.from({ length: 30 }, (_, i) => [600 - 20 * i, -300 + 10 * i, eye[2] + 1500 - 50 * i]);
  const past: [number, number, number][] = Array.from({ length: 40 }, (_, i) => [-200 + 10 * i, 5 * i, eye[2]]);
  // With cards to spare, and with too few of them, where the reach comes in.
  for (const cards of [14000, 600]) {
    const at = wood(cards, [eye], Infinity);
    assert.ok(at.got.shapes > 5 && at.got.cards > 200 && at.got.low > 20, JSON.stringify(at.got));
    if (cards === 600) assert.ok(at.got.cards === 600 && at.got.far_m < 500, JSON.stringify(at.got));
    for (const [say, way, budget] of [["slowly", [eye], 1], ["from above", [...down, eye], 1], ["walking past and back", [...past, eye], Infinity]] as const) {
      const b = wood(cards, way as [number, number, number][], budget);
      assert.deepEqual(b.got, at.got, `${say}, ${cards} cards`);
      assert.deepEqual(b.all, at.all, `${say}, ${cards} cards`);
    }
  }
});

test("plants still to come stand nowhere, but have a mesh in the scene for every shader the wood will need", async () => {
  const { vec4, vec3 } = await import("three/tsl");
  const { createPlantsGpu } = await import("../src/gpu-plants.ts");
  const { PLANT_REACH } = await import("../src/ground-plants.ts");
  const light = { lit: () => vec3(0, 0, 0), seen: () => vec4(0, 0, 0, 1), ink: vec3(0, 0, 0) } as unknown as Parameters<typeof createPlantsGpu>[0];
  type Shown = InstanceType<typeof import("three").InstancedMesh>;
  for (const tier of ["high", "light"] as const) {
    const gpu = createPlantsGpu(light, { ...PLANT_REACH[tier], card_m: 500 });
    const shown = () => {
      const all: Shown[] = [];
      for (const g of [gpu.group, gpu.casters]) g.traverse((o) => void ((o as Shown).isInstancedMesh && o.visible && all.push(o as Shown)));
      return all;
    };
    // three.js writes a shader for a material and the size of its list of places; the geometry has the same parts in every shape.
    const shader = (m: Shown) => `${(m.material as { id: number }).id}|${m.instanceMatrix.count}`;
    const place = (c: GroundClipmap) => (c.update(0, 0, 8, 1e9), gpu.place(c, [0, 0, 2], [0.6, 0, 0.8], true, 0.005, 8));
    const before = ground();
    Object.assign(before.s, { living: undefined, living_next: living });
    place(before);
    const ready = new Set(shown().map(shader));
    assert.equal(shown().reduce((n, m) => n + m.count, 0), 0, `${tier}: nothing stands yet`);
    assert.ok(ready.size > 0, `${tier}: shaders are asked for`);
    const c = ground();
    let got = place(c);
    for (let i = 0; got.busy && i < 2000; i++) got = place(c);
    const stands = shown();
    assert.ok(stands.reduce((n, m) => n + m.count, 0) > 50, `${tier}: then the wood stands`);
    for (const m of stands) assert.ok(ready.has(shader(m)), `${tier}: ${shader(m)} was asked for before the wood stood`);
    gpu.dispose();
  }
});
