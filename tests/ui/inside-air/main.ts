// The view inside a giant's air by the card against the processor's, point by point. Built and run by check.mjs.
import { drawInside, readFromHere, skyTable, type InsideView } from "../../../packages/renderer/src/from-here.ts";
import { RenderTarget } from "three";
import { createInsideAirGpu } from "../../../packages/renderer/src/gpu-inside-air.ts";
import { openDevice } from "../../../packages/renderer/src/stage/device.ts";
import lines from "../../golden/areas/from-here.jsonl?raw";

interface Row { what: string; mean: number; off: number; worst: number; mid: number }
const w = window as unknown as { __done?: { backend?: string; rows?: Row[]; error?: string } };
const [W, H] = [320, 180];
try {
  const canvas = document.getElementById("c") as HTMLCanvasElement;
  const d = await openDevice(canvas, { antialias: false, ...(location.search.includes("webgl") ? { force: "webgl2" } : {}) } as never);
  if (!d) throw new Error("no device");
  d.renderer.setPixelRatio(1);
  d.renderer.setSize(W, H, false);
  const air = createInsideAirGpu(d.renderer);
  const into = new RenderTarget(W, H, { depthBuffer: false });
  const rows: Row[] = [];
  const air_of = lines.split("\n").flatMap((l) => (l ? [JSON.parse(l) as { want?: string; world?: string; data?: unknown }] : [])).filter((l) => l.want === "from_here");
  for (const l of air_of) {
    const fh = readFromHere(l.data);
    if (!fh) continue;
    const deck = fh.decks.find((x) => x.falls) ?? fh.decks.find((x) => !x.haze && x.cover > 0);
    const top = fh.levels[0]!.p_bar;
    const places: [string, number][] = [["over it all", top * 3], ...(deck ? ([["in the cloud", Math.sqrt(deck.base_bar * deck.top_bar)], ["under it", deck.base_bar * 1.15]] as [string, number][]) : [])];
    for (const [where, p_bar] of places)
      for (const [pitch, yaw, mu0] of [[0.15, 0.4, 0.5], [-0.5, 2, 0.9]] as const) {
        const view: InsideView = { yaw, pitch, fov: 1.1, sun: [Math.sin(yaw) * Math.sqrt(1 - mu0 * mu0), Math.cos(yaw) * Math.sqrt(1 - mu0 * mu0), mu0], sun_radius: 0.01, exposure: "long", at: [1234, -777] };
        const table = skyTable(fh, p_bar, mu0);
        const own = new Uint8ClampedArray(W * H * 4);
        drawInside(fh, table, view, W, H, own);
        // Into a picture of its own and read back: a canvas drawn by WebGPU reads as black without a screen.
        d.renderer.setRenderTarget(into);
        air.draw(fh, table, view, W, H);
        d.renderer.setRenderTarget(null);
        const got = (await d.renderer.readRenderTargetPixelsAsync(into, 0, 0, W, H)) as Uint8Array;
        // WebGL reads from the bottom row up.
        if (d.backend === "webgl2") for (let y = 0; y < H / 2; y++) {
          const [a, b] = [y * W * 4, (H - 1 - y) * W * 4];
          const row = got.slice(a, a + W * 4);
          got.copyWithin(a, b, b + W * 4);
          got.set(row, b);
        }
        if (location.search.includes("see")) for (const px of [own, got]) {
          const c = Object.assign(document.createElement("canvas"), { width: W, height: H });
          c.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(px), W, H), 0, 0);
          document.body.append(c);
        }
        let [sum, off, worst, mid] = [0, 0, 0, 0];
        for (let i = 0; i < own.length; i++) {
          if (i % 4 === 3) continue;
          const by = Math.abs(own[i]! - got[i]!);
          sum += by;
          mid += own[i]!;
          if (by > 6) off++;
          worst = Math.max(worst, by);
        }
        const n = W * H * 3;
        rows.push({ what: `${l.world ?? "?"} ${where} ${pitch > 0 ? "up" : "down"}`, mean: sum / n, off: off / n, worst, mid: mid / n });
      }
  }
  w.__done = { backend: d.backend, rows };
} catch (e) {
  w.__done = { error: String((e as Error).stack ?? e) };
}
