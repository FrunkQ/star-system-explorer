// Shaders built in the background (stage/builds.ts): a frame between `begin` and `end` never makes a pipeline in line,
// says what it left out, and is told when it is ready; anything outside is made in line as before.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { WebGPURenderer } from "three/webgpu";
import Pipelines from "three/src/renderers/common/Pipelines.js";
import { buildsOf, KEPT } from "../src/stage/builds.ts";

/** A renderer with only the insides the builder uses: pipelines made in the background are ready when `finish` is called. */
function fake(card = "NVIDIA GeForce RTX 4070") {
  const ready = new Set<object>();
  const made: string[] = [];
  const waiting: (() => void)[] = [];
  const gone = new Set<object>();
  const used: object[] = [];
  const backend = {
    device: { adapterInfo: { vendor: "", architecture: "", description: card } },
    createRenderPipeline(o: { pipeline: object }, promises: Promise<void>[] | null) {
      made.push(promises ? "background" : "in line");
      if (promises) promises.push(new Promise((res) => waiting.push(() => {
        // As three.js does on WebGL2: a program deleted while it links never says it is done.
        if (gone.has(o.pipeline)) return;
        backend._completeCompile(o, o.pipeline);
        res();
      })));
      else ready.add(o.pipeline);
    },
    _completeCompile(_o: object, pipeline: object) {
      used.push(pipeline);
      ready.add(pipeline);
    },
    destroyPipeline: (p: object) => void gone.add(p),
    get: (p: object) => ({ programGPU: gone.has(p) ? undefined : {} }),
  };
  const renderer = { backend, _pipelines: { isReady: (o: { pipeline: object }) => ready.has(o.pipeline) } };
  const draw = (o: { object: object; pipeline: object }, isNew: boolean) => {
    if (isNew) renderer.backend.createRenderPipeline(o, null);
    return renderer._pipelines.isReady(o);
  };
  return { renderer: renderer as unknown as WebGPURenderer, draw, made, gone, used, finish: () => waiting.splice(0).forEach((f) => f()) };
}
const thing = () => ({ object: {}, pipeline: {} });

test("a live frame builds in the background, says what it left out, and hears when it is ready", async () => {
  const f = fake();
  const b = buildsOf(f.renderer);
  let told = 0;
  b.onready(() => told++);
  const world = thing();
  b.begin();
  assert.equal(f.draw(world, true), false);
  assert.deepEqual([...b.end()], [world.object]);
  assert.deepEqual(f.made, ["background"]);
  assert.equal(b.pending, 1);
  f.finish();
  await b.idle();
  assert.equal(told, 1);
  b.begin();
  assert.equal(f.draw(world, false), true);
  assert.equal(b.end().size, 0);
});

test("one let go while it is being built is deleted once it is built, never used, and nothing waits on it for ever", async () => {
  const f = fake();
  const b = buildsOf(f.renderer);
  const [left, kept] = [thing(), thing()];
  b.begin();
  f.draw(left, true);
  f.draw(kept, true);
  b.end();
  const backend = (f.renderer as unknown as { backend: { destroyPipeline(p: object): void } }).backend;
  backend.destroyPipeline(left.pipeline);
  assert.equal(f.gone.size, 0, "still being built: three.js is still asking after it");
  f.finish();
  await b.idle();
  assert.equal(b.pending, 0);
  assert.deepEqual([...f.gone], [left.pipeline]);
  assert.deepEqual(f.used, [kept.pipeline]);
  backend.destroyPipeline(kept.pipeline);
  assert.equal(f.gone.size, 2, "one that is built goes at once");
});

test("outside a live frame, and on a device drawn in software, shaders are built in line", () => {
  const f = fake();
  buildsOf(f.renderer);
  assert.equal(f.draw(thing(), true), true, "a texture baked once is drawn when asked for");
  const s = fake("SwiftShader Device");
  const b = buildsOf(s.renderer);
  b.begin();
  assert.equal(s.draw(thing(), true), true);
  assert.equal(b.end().size, 0);
  assert.deepEqual([...f.made, ...s.made], ["in line", "in line"]);
});

test("a pipeline nothing draws with any more is kept for the next that asks, and the longest unused goes when there are many", () => {
  // three.js's own bookkeeping, over a backend that only counts.
  const log = { made: 0, gone: 0, programs: 0, programsGone: 0 };
  const backend = {
    device: { adapterInfo: { vendor: "", architecture: "", description: "SwiftShader" } },
    createProgram: () => void log.programs++,
    destroyProgram: () => void log.programsGone++,
    createRenderPipeline: () => void log.made++,
    destroyPipeline: () => void log.gone++,
    needsRenderUpdate: () => false,
    getRenderCacheKey: () => "",
    get: () => ({}),
  };
  const info = { createProgram() {}, destroyProgram() {} };
  const pipes = new (Pipelines as unknown as new (b: unknown, n: unknown, i: unknown) => { getForRender(o: object): object; delete(o: object): void })(backend, {}, info);
  buildsOf({ backend, _pipelines: pipes } as unknown as WebGPURenderer);
  // Every one shares a vertex program, as a scene's do.
  const drawn = (fragmentShader: string) => {
    const o = { material: { name: "" }, getNodeBuilderState: () => ({ vertexShader: "v", fragmentShader }) };
    return { o, pipeline: pipes.getForRender(o) };
  };
  const first = drawn("world");
  pipes.delete(first.o);
  assert.deepEqual(log, { made: 1, gone: 0, programs: 2, programsGone: 0 });
  const again = drawn("world");
  assert.equal(again.pipeline, first.pipeline, "the same one, not built again");
  assert.equal(log.made, 1);
  for (let i = 0; i < KEPT + 5; i++) pipes.delete(drawn(`other ${i}`).o);
  assert.equal(log.gone, 5, "the oldest go; the one in use again only leaves the list");
  assert.equal(log.programsGone, log.gone, "their own fragment programs, never the vertex program the rest share");
  pipes.delete(again.o);
  assert.equal(drawn("world").pipeline, first.pipeline);
  assert.equal(log.made, 1 + KEPT + 5);
});

test("three.js still has the insides the builder uses", () => {
  const src = (p: string) => readFileSync(new URL(`../../../node_modules/three/src/renderers/${p}`, import.meta.url), "utf8");
  assert.match(src("common/Pipelines.js"), /this\.backend\.createRenderPipeline\( renderObject, promises \)/);
  assert.match(src("common/Pipelines.js"), /isReady\( renderObject \)/);
  assert.match(src("common/Renderer.js"), /if \( this\._pipelines\.isReady\( renderObject \) \)/);
  assert.match(src("common/Pipelines.js"), /this\.backend\.destroyPipeline\( pipeline \)/);
  assert.match(src("common/Pipelines.js"), /_releasePipeline\( pipeline \) \{/);
  assert.match(src("common/Pipelines.js"), /_releaseProgram\( program \) \{/);
  assert.match(src("webgl-fallback/WebGLBackend.js"), /this\._completeCompile\( renderObject, pipeline \);\s*resolve\(\)/);
  assert.match(src("webgpu/utils/WebGPUTextureUtils.js"), /texture\.internalFormat \|\| options\.format/);
});
