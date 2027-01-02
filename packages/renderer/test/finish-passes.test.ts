// The finish's passes each read one picture and write another. WebGPU refuses a pass that reads the picture it writes,
// and the drawing is lost; WebGL2 lets it by with whatever comes out. No graphics card here: a stand-in renderer
// notes what each pass reads and writes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { PerspectiveCamera, Scene, type Object3D, type RenderTarget, type Texture, type Vector2 } from "three";
import type { WebGPURenderer } from "three/webgpu";
import { HALF_LIFTS, startFinish, type FinishFrame } from "../src/finish.ts";

/** A renderer that draws nothing and lists, for each pass, the pictures it reads and the one it writes. */
function standIn() {
  const passes: { reads: Set<Texture>; writes: Texture | null }[] = [];
  let target: RenderTarget | null = null;
  const r = {
    backend: { isWebGPUBackend: false, gl: { getExtension: () => ({}), getParameter: () => "a card" }, createRenderPipeline() {}, get: () => ({}), destroyPipeline() {} },
    _pipelines: { isReady: () => true },
    samples: 0,
    toneMapping: 0,
    outputColorSpace: "srgb",
    xr: { enabled: false },
    hasFeature: () => true,
    getDrawingBufferSize: (v: Vector2) => v.set(64, 32),
    getRenderTarget: () => target,
    setRenderTarget: (t: RenderTarget | null) => void (target = t),
    render(o: Object3D) {
      const reads = new Set<Texture>();
      const m = (o as unknown as { material?: { colorNode?: { traverse(f: (n: { isTextureNode?: boolean; value: Texture }) => void): void } } }).material;
      m?.colorNode?.traverse((n) => n.isTextureNode && reads.add(n.value));
      passes.push({ reads, writes: target?.texture ?? null });
    },
  };
  return { renderer: r as unknown as WebGPURenderer, passes };
}

test("no pass reads the picture it writes, when a long shutter changes the pictures' kind after a mean of any length", () => {
  for (const means of [0, 1, 2, 3]) {
    const { renderer, passes } = standIn();
    const finish = startFinish(renderer);
    const draw = (f: Partial<FinishFrame>) => finish.render(new Scene(), new PerspectiveCamera(), { exposure: 1, pixel_deg: 0.05, late: () => "show", ...f });
    draw({});
    for (let k = 0; k < means; k++) draw({ accumulate: k });
    draw({ exposure: HALF_LIFTS * 2 });
    draw({ exposure: HALF_LIFTS * 2, accumulate: 0 });
    assert.ok(passes.filter((p) => p.reads.size > 0 && p.writes).length >= 4, "the passes were seen");
    for (const [i, p] of passes.entries()) assert.ok(!p.writes || !p.reads.has(p.writes), `after ${means} averaged frames, pass ${i} reads the picture it writes`);
    finish.dispose();
  }
});
