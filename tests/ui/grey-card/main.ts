// A grey card in daylight on the GPU (PQ18): a ball of reflectance 0.18 lit face-on by the star, drawn by the system
// view's drawing (gpu.ts) without the finish and through it, plain and textured. Built and run by tests/ui/grey-card.e2e.mjs.
import { createGpu } from "../../../packages/renderer/src/gpu.ts";
import { glareAt } from "./glare.ts";

type Out = { backend?: string; plain?: number[]; textured?: number[]; finished?: number[]; inside?: number[]; edge?: number[]; error?: string };
const out: Out = {};
(async () => {
  try {
    if (new URLSearchParams(location.search).has("glare")) {
      const inside = await glareAt([[480, 270], [487, 270], [495, 270], [511, 277], [530, 290], [-90, -90]]);
      const edge = await glareAt([[1, 270], [0, 270], [959, 270], [480, 0], [0, 539]]);
      (window as unknown as { __done: Out }).__done = { inside, edge };
      return;
    }
    const c = document.getElementById("c") as HTMLCanvasElement;
    const gpu = await createGpu(c);
    if (!gpu) throw new Error("no GPU drawing here");
    // sRGB 118 is linear 0.1812.
    const data = new Uint8Array(64 * 32 * 4);
    for (let i = 0; i < data.length; i += 4) data.set([118, 118, 118, 255], i);
    const ball = { id: "card", rel: [0, 0, -3] as [number, number, number], radius: 1, colour: "#767676" };
    const textured = { ...ball, id: "card-t", surface: { key: "card", texture: { width: 64, height: 32, data, mean: [118, 118, 118] as [number, number, number] } } };
    const draw = (item: typeof ball, finish: boolean) => gpu.draw({ items: [item], rings: [], forward: [0, 0, -1], up: [0, 1, 0], fovY: 0.8, width: 64, height: 64, ground: "#000000", light: { from: [0, 0, 1] }, ...(finish ? { finish: { glare: false } } : {}) });
    const read = () => {
      const g = document.createElement("canvas");
      g.width = g.height = 64;
      const x = g.getContext("2d")!;
      x.drawImage(c, 0, 0);
      return Array.from(x.getImageData(32, 32, 1, 1).data.slice(0, 3));
    };
    const shot = async (item: typeof ball, finish: boolean) => {
      draw(item, finish);
      await new Promise((r) => setTimeout(r, 200));
      draw(item, finish);
      return read();
    };
    out.plain = await shot(ball, false);
    out.textured = await shot(textured, false);
    out.finished = await shot(ball, true);
    out.backend = "ok";
  } catch (e) {
    out.error = String((e as Error)?.stack ?? e);
  }
  (window as unknown as { __done: Out }).__done = out;
})();
