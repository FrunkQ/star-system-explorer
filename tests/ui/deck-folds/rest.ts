// A globe comes to rest and sharpens while its clouds' program is still being built, and takes the clouds in once it is
// (stage.ts `bare`). The page's own graphics card stands in for a real one: it says it is an RTX 4070, so shaders are
// built in the background, and the clouds' program is said to be still in the building until the test lets it through.
import { createStage } from "../../../packages/renderer/src/stage/stage.ts";
import type { CloudDecks } from "../../../packages/renderer/src/cloud-cover.ts";
import type { StageStatus } from "../../../packages/renderer/src/stage/stage.ts";

export type RestOut = { error?: string; status?: StageStatus; without?: number[]; with?: number[]; settledEarly?: boolean };
const w = window as unknown as { __rest: RestOut; __let(): void; __held: number };

/** What the stage says of itself when a wait gives up. */
let told = () => "";
/** Until `ok`, or 60 s. */
async function until(ok: () => boolean, what: string): Promise<void> {
  const t0 = performance.now();
  while (!ok()) {
    if (performance.now() - t0 > 60000) throw new Error(`waited 60 s for ${what} (${told()})`);
    await new Promise((res) => setTimeout(res, 50));
  }
}

export async function restCheck(): Promise<void> {
  const out: RestOut = {};
  try {
    const host = document.createElement("div");
    host.style.cssText = "position:relative;width:200px;height:200px";
    document.body.replaceChildren(host);
    const [W, H] = [64, 32];
    const flat = (px: number[]) => new Uint8Array(Array.from({ length: W * H }, () => px).flat());
    // Cloud over everything: white, over a dark blue ground.
    const decks: CloudDecks = { width: W, height: H, layers: [flat([255, 255, 255, 0])], freq: 8, offsets: [[50, 50, 50]], zonal: new Float32Array(H * 4), flow: null, at_s: 0 } as unknown as CloudDecks;
    const mean = (v: number): [number, number, number] => [v, v, v];
    const item = {
      id: "world", rel: [0, 0, -3] as [number, number, number], radius: 1, colour: "#204060",
      surface: { key: "ground", texture: { width: W, height: H, data: flat([20, 40, 90, 255]), mean: mean(40) } },
      clouds: { key: "clouds", texture: { width: W, height: H, data: flat([0, 0, 0, 0]), mean: mean(255), decks } },
    };
    let status: StageStatus | null = null;
    const one = document.createElement("canvas");
    one.width = one.height = 1;
    const g = one.getContext("2d", { willReadFrequently: true })!;
    let middle: number[] = [];
    const stage = createStage({
      host,
      size: () => ({ width: 200, height: 200 }),
      pixelRatio: () => 1,
      rest: 4,
      frame: () => ({
        scene: { look: "true", items: [item], rings: [], ground: "#000", light: { from: [0, 0, 1] }, finish: { stretch: 1 } } as never,
        camera: { forward: [0, 0, -1], up: [0, 1, 0], fovY: 0.8 } as never,
      }),
      onstatus: (s) => (status = s),
      // The middle of each picture, read while it is still on the canvas.
      ondrawn: () => {
        g.drawImage(host.querySelector("canvas")!, 100, 100, 1, 1, 0, 0, 1, 1);
        middle = [...g.getImageData(0, 0, 1, 1).data];
      },
    });
    told = () => `${w.__held} looks at the held program, ${JSON.stringify(status)}, ${host.querySelector("canvas")?.dataset.rest}`;
    const canvas = () => host.querySelector("canvas")!;
    const frames = () => (status as StageStatus | null)?.rest_frames ?? 0;
    // Sharpened: refining frames averaged and no more coming. How many is the machine's to say: the clock stops at its
    // time budget, which a processor drawing in place of a card reaches after three of the four now and then.
    let [seen, since] = [0, performance.now()];
    await until(() => {
      if (frames() !== seen) [seen, since] = [frames(), performance.now()];
      return w.__held > 0 && seen > 0 && performance.now() - since > 1500;
    }, "the globe to sharpen with its clouds still in the building");
    let settled = false;
    void stage.port.settled("proper").then(() => (settled = true));
    await new Promise((res) => setTimeout(res, 600));
    out.settledEarly = settled || (status as StageStatus | null)?.rest === "sharp" || canvas().dataset.rest === "sharp";
    out.without = middle;
    w.__let();
    await until(() => settled && (status as StageStatus | null)?.rest === "sharp", "the clouds to come in and the globe to sharpen again");
    out.with = middle;
    out.status = status!;
    stage.dispose();
  } catch (e) {
    out.error = String((e as Error).stack ?? e);
  }
  w.__rest = out;
}
