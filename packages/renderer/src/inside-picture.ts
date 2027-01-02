// The view from inside a giant as the card draws it (inside-layer.ts), off the page: for a postcard, which lays its own
// things over it. Where the card's clouds have no depth there is none, and the card's front is drawn by hand
// (from-here.ts `drawInside`).
import { skyTable, type FromHere, type InsideView } from "./from-here.ts";
import { quality } from "./device.ts";
import { createInsideLayer, INSIDE_LOOKS, insideTier } from "./inside-layer.ts";
import { buildsOf } from "./stage/builds.ts";
import { openWorkDevice } from "./stage/device.ts";

export interface InsidePicture {
  /** The view at rest, on a canvas of its own; null if its clouds have no depth here. */
  draw(a: { fh: FromHere; p_bar: number; mu0: number; view: InsideView; width: number; height: number }): Promise<HTMLCanvasElement | null>;
  dispose(): void;
}

/** Opens it, or null where it is drawn by hand. */
export async function openInsidePicture(pixels: number): Promise<InsidePicture | null> {
  const choice = quality();
  if (choice === "canvas" || choice === "light") return null;
  // Software draws it only when the person asked for the whole picture.
  const d = await openWorkDevice({ hardware: choice === "auto" });
  if (d?.backend !== "webgpu" || !(await insideTier("webgpu", pixels).catch(() => null))) return void d?.renderer.dispose(), null;
  const { renderer } = d;
  renderer.setPixelRatio(1);
  const layer = createInsideLayer(renderer, "webgpu");
  const builds = buildsOf(renderer);
  return {
    async draw(a) {
      await layer.placed;
      renderer.setSize(a.width, a.height, false);
      const table = skyTable(a.fh, a.p_bar, a.mu0);
      const one = () => layer.draw(a.fh, table, a.view, a.width, a.height);
      for (let it = one(); ; it = one()) {
        if (it.late) await builds.idle().then(() => new Promise((r) => setTimeout(r, 0)));
        else if (!it.deep) return null;
        else if (!it.more) {
          // Taken before the page is next shown, when a card's canvas is emptied.
          const out = document.createElement("canvas");
          [out.width, out.height] = [a.width, a.height];
          out.getContext("2d")!.drawImage(renderer.domElement, 0, 0);
          return out;
        }
      }
    },
    dispose() {
      layer.dispose();
      renderer.dispose();
    },
  };
}
