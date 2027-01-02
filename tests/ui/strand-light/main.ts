// The strands' light summed on the GPU (strand-light.ts), for tests/ui/strand-light.e2e.mjs to call.
import { WebGPURenderer } from "three/webgpu";
import { strandSums } from "../../../packages/renderer/src/strand-light.ts";
import type { StrandTables } from "../../../packages/ui-contract/src/index.ts";

/** Sums the parts on a fresh device: the backend it got, each part's answer and how long each took, ms. */
(window as unknown as { __sum?: unknown }).__sum = async (forceWebGL: boolean, parts: StrandTables[], most = Infinity) => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const r = new WebGPURenderer({ canvas, antialias: false, forceWebGL });
  await r.init();
  const sums = strandSums(r, () => most);
  const out: number[][] = [];
  const ms: number[] = [];
  for (const p of parts) {
    const t0 = performance.now();
    out.push([...(await sums.add(p))]);
    ms.push(performance.now() - t0);
  }
  sums.done();
  return { backend: (r.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? "webgpu" : "webgl2", out, ms };
};
