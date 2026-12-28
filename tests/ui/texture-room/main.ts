// Every shader True asks for in its stand-in scenes (stage/warm-scenes.ts), and how many textures each stage of it
// reads. Built and run by tests/ui/texture-room/check.mjs.
import { createGpu } from "../../../packages/renderer/src/gpu.ts";
import { PerspectiveCamera, Scene } from "three";
import { createSpaceBuilt } from "../../../packages/renderer/src/gpu-space-built.ts";
import { packDesigns, readLooks, spaceModel } from "../../../packages/renderer/src/index.ts";
import type { PartsPalette } from "../../../packages/ui-contract/src/index.ts";
import baseParts from "../../../packs/base-parts/pack.json";
import baseShips from "../../../packs/base-ships/pack.json";
import starshipParts from "../../../store-packs/starship-parts/pack.json";
import { surfaceLayer } from "../../../packages/renderer/src/gpu-surface.ts";
import { CLIPMAP_TIERS, type ClipmapTier } from "../../../packages/renderer/src/ground-clipmap.ts";
import { buildsOf } from "../../../packages/renderer/src/stage/builds.ts";
import { openDevice } from "../../../packages/renderer/src/stage/device.ts";
import { groundScene, systemScene, WARM_PX, worldScene } from "../../../packages/renderer/src/stage/warm-scenes.ts";

type Row = { scene: string; shaders: number; vertex: number; fragment: number };
type Out = { backend?: string; limit?: number; row?: Row; errors?: string[]; error?: string };
const w = window as unknown as { __done?: Out };
const errors: string[] = [];
let row: Row | null = null;
let limit = 0;

// Each device counts what its pipelines read: the textures of the layouts a pipeline is made with, by stage.
type Entry = { visibility: number; texture?: unknown };
type Any = Record<string, (d: never) => object>;
const entries = new WeakMap<object, Entry[]>();
const layouts = new WeakMap<object, object[]>();
const adapter = (globalThis as unknown as { GPUAdapter?: { prototype: { requestDevice(d?: unknown): Promise<object> } } }).GPUAdapter?.prototype;
if (adapter) {
  const ask = adapter.requestDevice;
  adapter.requestDevice = async function (d) {
    const device = await ask.call(this, d);
    limit = (device as { limits: { maxSampledTexturesPerShaderStage: number } }).limits.maxSampledTexturesPerShaderStage;
    device.addEventListener("uncapturederror", (e: unknown) => errors.push((e as { error: { message: string } }).error.message));
    const on = device as unknown as Any;
    const wrap = (name: string, seen: (d: never, made: object) => void) => {
      const f = on[name]!.bind(device);
      on[name] = (q: never) => {
        const made = f(q);
        seen(q, made);
        return made;
      };
    };
    wrap("createBindGroupLayout", (q: { entries: Entry[] }, made) => entries.set(made, [...q.entries]));
    wrap("createPipelineLayout", (q: { bindGroupLayouts: object[] }, made) => layouts.set(made, [...q.bindGroupLayouts]));
    const pipeline = (q: { layout: object }) => {
      const all = (layouts.get(q.layout) ?? []).flatMap((l) => entries.get(l) ?? []).filter((e) => e.texture);
      if (!row) return;
      row.shaders++;
      row.vertex = Math.max(row.vertex, all.filter((e) => e.visibility & 1).length);
      row.fragment = Math.max(row.fragment, all.filter((e) => e.visibility & 2).length);
    };
    wrap("createRenderPipeline", pipeline);
    wrap("createRenderPipelineAsync", pipeline);
    return device;
  } as typeof ask;
}

const canvas = () => Object.assign(document.createElement("canvas"), { width: WARM_PX, height: WARM_PX });
/** Draw until whole; each draw waits for what is being built, so a few are enough. */
async function until(draw: () => string, idle: () => Promise<void>): Promise<void> {
  for (let i = 0; i < 12; i++) {
    if (draw() === "drawn") return;
    await idle();
  }
  errors.push(`${row?.scene}: never drawn whole`);
}

/** One scene a page (`?ultra`, `?system`...): software WebGPU loses its device when several come and go. */
async function run(): Promise<Out> {
  const scene = location.search.slice(1);
  const tier = scene as ClipmapTier;
  row = { scene, shaders: 0, vertex: 0, fragment: 0 };
  let backend: string;
  if (tier in CLIPMAP_TIERS) {
    const d = await openDevice(canvas(), { logDepth: true });
    if (d?.backend !== "webgpu") return { backend: d?.backend ?? "none" };
    backend = d.backend;
    d.renderer.setSize(WARM_PX, WARM_PX, false);
    const layer = surfaceLayer(d);
    const s = groundScene(tier);
    layer.setMeshes(s.meshes);
    layer.setGround(s.clip, s.march);
    layer.setStanding(s.standing);
    layer.setLander(s.lander);
    await until(() => layer.draw(s.frame), () => buildsOf(d.renderer).idle());
  } else if (scene === "craft") {
    // A craft beside a world in its whole livery: plate, tiles, bands and number, shadowed, with its lamps.
    const d = await openDevice(canvas());
    if (d?.backend !== "webgpu") return { backend: d?.backend ?? "none" };
    backend = d.backend;
    d.renderer.setSize(WARM_PX, WARM_PX, false);
    const own = baseShips.provides.other as unknown as { ship_styles: Record<string, { skin: Parameters<typeof spaceModel>[2] }> } & Parameters<typeof readLooks>[0];
    const palette = baseParts.provides.other.palette as unknown as PartsPalette;
    const parts = (starshipParts.provides.other as { palette?: { parts?: PartsPalette["parts"] } }).palette?.parts ?? [];
    const model = spaceModel(packDesigns([starshipParts])[0]!.build, { ...palette, parts: [...palette.parts, ...parts] }, Object.values(own.ship_styles)[0]!.skin, [readLooks(own)])!;
    const built = createSpaceBuilt(d.renderer, d.backend);
    const [stage, camera] = [new Scene(), new PerspectiveCamera(40, 1, 0.5, 1e4)];
    stage.add(built.group);
    camera.updateMatrixWorld();
    built.set([{ id: "craft", model, rel: [0, 0, -3 * model.radius_m], per_m: 1, axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], light: { star: 1, world: [0.1, 0.1, 0.1] }, lux: 1e5, sun: [0.5, 0.6, 0.6], down: [0, -1, 0], t_s: 0 }], camera.near, WARM_PX, camera, null);
    for (let i = 0; i < 3; i++) await d.renderer.renderAsync(stage, camera);
  } else {
    const g = await createGpu(canvas());
    if (g?.backend !== "webgpu") return { backend: g?.backend ?? "none" };
    backend = g.backend;
    const asked = scene === "system" ? systemScene() : worldScene(scene === "globe");
    await until(() => g.draw(asked, "whole"), () => g.builds.idle());
  }
  await new Promise((r) => setTimeout(r, 500)); // the device's errors arrive after the draw
  return { backend, limit, row, errors: [...new Set(errors)] };
}
run().then(
  (o) => (w.__done = o),
  (e) => (w.__done = { error: String(e?.stack ?? e) }),
);
