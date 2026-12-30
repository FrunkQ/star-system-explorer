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
type Out = { backend?: string; limit?: number; row?: Row; /** Graphics buffers more after a dozen further frames than before them, by what was drawn. */ grew?: Record<string, number>; errors?: string[]; error?: string };
const w = window as unknown as { __done?: Out };
const errors: string[] = [];
let row: Row | null = null;
let limit = 0;
/** Graphics buffers made and not yet let go. */
let buffers = 0;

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
    wrap("createBuffer", (_, made) => {
      buffers++;
      const b = made as { destroy(): void };
      const go = b.destroy.bind(b);
      let gone = false;
      b.destroy = () => {
        if (!gone) buffers--;
        gone = true;
        go();
      };
    });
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
  const grew: Record<string, number> = {};
  // A rocket's flame and cloud (LP3) are drawn over the ground, through its light and air.
  const launching = scene === "launch";
  if (tier in CLIPMAP_TIERS || launching) {
    const d = await openDevice(canvas(), { logDepth: true });
    if (d?.backend !== "webgpu") return { backend: d?.backend ?? "none" };
    backend = d.backend;
    d.renderer.setSize(WARM_PX, WARM_PX, false);
    const layer = surfaceLayer(d);
    const s = groundScene(launching ? "basic" : tier);
    layer.setMeshes(s.meshes);
    layer.setGround(s.clip, s.march);
    layer.setStanding(s.standing);
    layer.setLander(s.lander);
    if (launching) {
      const [x, y, z] = s.frame.eye;
      const flame = { exhaust: "sooty" as const, thrust: 1, jets: [[0, 0, 2]] as [number, number, number][], open: 0.12, wide_m: 6, length_m: 40, thick: 2 };
      layer.setLaunch([], { lit: false, rgb: [0, 0, 0] });
      layer.launchFrame({
        stands: [],
        flames: [{ flame, at: [x, y + 60, z + 30], along: [0, 0, -1], east: [1, 0, 0], north: [0, 1, 0], bright: 1e4 }],
        puffs: [{ at: [x + 15, y + 60, z + 10], r_m: 15, hides: 0.8, seed: 0.3, white: 0.5 }],
        ground_z: z - 2,
        t_s: 3,
      });
    }
    await until(() => layer.draw(s.frame), () => buildsOf(d.renderer).idle());
    // The rocket's own shaders are built one after another as they are first drawn: drawn until no more are asked for.
    if (launching)
      for (let had = 0, still = 0; still < 4; still = row.shaders === had ? still + 1 : 0, had = row.shaders) {
        layer.draw(s.frame);
        await buildsOf(d.renderer).idle();
        await new Promise((r) => setTimeout(r, 400));
      }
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
    // A view held still holds what it holds: each frame drew its worlds, lines and dots on new shapes whose buffers were
    // never let go, and the graphics process grew by 0.4 GB a minute (30 Dec 2026).
    const lines = { rings: [{ points: [[-1, 0, -4], [0, 1, -4], [1, 0, -4]] as [number, number, number][], colour: "#88aaff" }], dots: [{ points: [[0, 0, -4], [0.5, 0.5, -4]] as [number, number, number][], colour: "#ffffff" }] };
    for (const [what, more] of Object.entries({ still: {}, "lines and dots": lines, "sharp lines and dots": { ...lines, ratio: 2 }, wireframe: { ...lines, wire: { look: "vector" as const, line: "#ffffff" } } })) {
      const some = async (n: number) => {
        for (let i = 0; i < n; i++) (g.draw({ ...asked, ...more }, "whole"), await g.builds.idle());
      };
      await some(4);
      const had = buffers;
      await some(12);
      grew[what] = buffers - had;
    }
  }
  // The device's errors arrive after the draw; a rocket's are the last asked for, and a refused shader's took over half a
  // second (shader-words.test.ts holds the usual cause without waiting).
  await new Promise((r) => setTimeout(r, launching ? 4000 : 500));
  return { backend, limit, row, grew, errors: [...new Set(errors)] };
}
run().then(
  (o) => (w.__done = o),
  (e) => (w.__done = { error: String(e?.stack ?? e) }),
);
