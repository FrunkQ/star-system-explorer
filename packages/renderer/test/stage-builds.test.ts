// Shaders built in the background (stage/builds.ts): a frame between `begin` and `end` never makes a pipeline in line,
// says what it left out, and is told when it is ready; anything outside is made in line as before.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { WebGPURenderer } from "three/webgpu";
import { buildsOf } from "../src/stage/builds.ts";

/** A renderer with only the insides the builder uses: pipelines made in the background are ready when `finish` is called. */
function fake(card = "NVIDIA GeForce RTX 4070") {
  const ready = new Set<object>();
  const made: string[] = [];
  const waiting: (() => void)[] = [];
  const backend = {
    device: { adapterInfo: { vendor: "", architecture: "", description: card } },
    createRenderPipeline(o: { pipeline: object }, promises: Promise<void>[] | null) {
      made.push(promises ? "background" : "in line");
      if (promises) promises.push(new Promise((res) => waiting.push(() => (ready.add(o.pipeline), res()))));
      else ready.add(o.pipeline);
    },
    get: () => ({}),
  };
  const renderer = { backend, _pipelines: { isReady: (o: { pipeline: object }) => ready.has(o.pipeline) } };
  const draw = (o: { object: object; pipeline: object }, isNew: boolean) => {
    if (isNew) renderer.backend.createRenderPipeline(o, null);
    return renderer._pipelines.isReady(o);
  };
  return { renderer: renderer as unknown as WebGPURenderer, draw, made, finish: () => waiting.splice(0).forEach((f) => f()) };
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

test("three.js still has the insides the builder uses", () => {
  const src = (p: string) => readFileSync(new URL(`../../../node_modules/three/src/renderers/${p}`, import.meta.url), "utf8");
  assert.match(src("common/Pipelines.js"), /this\.backend\.createRenderPipeline\( renderObject, promises \)/);
  assert.match(src("common/Pipelines.js"), /isReady\( renderObject \)/);
  assert.match(src("common/Renderer.js"), /if \( this\._pipelines\.isReady\( renderObject \) \)/);
  assert.match(src("webgl-fallback/WebGLBackend.js"), /this\._completeCompile\( renderObject, pipeline \);\s*resolve\(\)/);
  assert.match(src("webgpu/utils/WebGPUTextureUtils.js"), /texture\.internalFormat \|\| options\.format/);
});
