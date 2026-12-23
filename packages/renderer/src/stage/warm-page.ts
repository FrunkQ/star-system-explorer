// The page's side of preparing True ahead (warm.ts): when it is quiet, what its device is, and the worker.
import { deviceCaps, deviceSpeed, onPlacementChange, quality } from "../device.ts";
import { clipmapTier, type ClipmapTier } from "../ground-clipmap.ts";
import { LIBRARY } from "../passes.ts";
import { LAND_TRUE } from "../recipes.ts";
import { TrueRun } from "../true-run.ts";
import { prepareTrue, type WarmHost } from "./warm.ts";
import type { WarmAnswer } from "./warm-worker.ts";

/** Whether the page's graphics are drawn by a card, asked of a small WebGL context and let go at once. */
function hardware(): boolean {
  if (typeof OffscreenCanvas === "undefined" || typeof Worker === "undefined") return false;
  try {
    const gl = new OffscreenCanvas(1, 1).getContext("webgl2");
    if (!gl) return false;
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? "");
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return !/swiftshader|llvmpipe|software|basic render/i.test(name);
  } catch {
    return false;
  }
}

/** How the ground is drawn on this device, its speed measured first where it never was (the ground would measure it). */
async function groundTier(): Promise<ClipmapTier> {
  const caps = await deviceCaps();
  if (!(await deviceSpeed(caps)))
    await new Promise<void>((res) => {
      const off = onPlacementChange(() => (off(), res()));
      setTimeout(() => (off(), res()), 20_000);
    });
  const run = new TrueRun({ recipe: LAND_TRUE, library: LIBRARY, pixels: innerWidth * innerHeight, backend: caps.backend, source: "render.land" });
  await run.place();
  const { tier } = run.settings();
  run.dispose();
  return clipmapTier(tier);
}

/** This page as the preparing sees it, and how to stop. */
function pageHost(): { host: WarmHost; stop(): void } {
  let last = performance.now();
  let stopped = false;
  const touched = () => void (last = performance.now());
  const kinds = ["pointerdown", "pointerup", "keydown", "wheel", "touchmove"] as const;
  for (const k of kinds) addEventListener(k, touched, { capture: true, passive: true });
  const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
  const idle = () => new Promise<void>((r) => (typeof requestIdleCallback === "function" ? requestIdleCallback(() => r()) : setTimeout(r, 50)));
  return {
    host: {
      async quiet(ms) {
        touched();
        while (!stopped) {
          const left = last + ms - performance.now();
          if (left <= 0 && document.visibilityState === "visible") {
            await idle();
            if (last + ms <= performance.now()) return !stopped;
          } else await wait(Math.max(250, left));
        }
        return false;
      },
      able: hardware,
      tier: groundTier,
      worker() {
        const w = new Worker(new URL("./warm-worker.ts", import.meta.url), { type: "module" });
        return {
          ask: (q) =>
            new Promise((res) => {
              w.onmessage = (ev: MessageEvent<WarmAnswer>) => res(ev.data);
              w.onerror = () => res({ piece: q.piece, ok: false, ms: 0 });
              w.postMessage(q);
            }),
          close: () => w.terminate(),
        };
      },
    },
    stop() {
      stopped = true;
      for (const k of kinds) removeEventListener(k, touched, { capture: true });
    },
  };
}

/**
 * Prepare True's shaders whenever this page is quiet, once. Not for someone who chose the plain picture or asked the
 * browser to save data. The page's root says what was prepared (`data-true-prepared`), for tests and measuring.
 */
export function prepareTrueWhenQuiet(): void {
  const saving = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
  if (saving || quality() === "canvas") return;
  const { host, stop } = pageHost();
  void prepareTrue(host).then((done) => {
    stop();
    document.documentElement.dataset.truePrepared = done.map((d) => `${d.piece}:${d.ms}`).join(" ");
  }, stop);
}
