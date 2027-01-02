// The one place a live view's renderer is made (world stage step D). The world layer (gpu.ts `createGpu`) and every
// layer stage (ship, station, builder, the ground, the light path) open their canvas's renderer here, so the GPU try
// (WebGPU, else WebGL2), the backend's name and the failure path are written once. What differs between scenes is
// only what a renderer must be made with, because three.js cannot change it after: a clear canvas (alpha), smoothing
// of edges (antialias), a logarithmic depth buffer (kilometre radiators beside metre modules, a pebble at 5 cm and
// the far ground 300 km off) and timestamp queries (the governor's signal). Work done off screen on the GPU (stirring
// clouds, folding them, the device probe and bench) opens its device here too, on a canvas of one pixel. Presentation
// only.
import { Color, NoToneMapping, SRGBColorSpace } from "three";
import { context } from "three/tsl";
import { WebGPURenderer } from "three/webgpu";

export interface DeviceAsk {
  /** The canvas can be clear where nothing is drawn. */
  alpha?: boolean;
  /** Smooth edges (default on). */
  antialias?: boolean;
  /** A logarithmic depth buffer. */
  logDepth?: boolean;
  /** Ask for frame timing where the device has timestamp queries. */
  timing?: boolean;
}

export interface Device {
  readonly renderer: WebGPURenderer;
  readonly backend: "webgpu" | "webgl2";
}

/** The canvas's renderer, or null where the device has neither WebGPU nor WebGL2. */
export async function openDevice(canvas: HTMLCanvasElement, ask: DeviceAsk = {}): Promise<Device | null> {
  let renderer: WebGPURenderer;
  try {
    renderer = new WebGPURenderer({ canvas, antialias: ask.antialias !== false, alpha: !!ask.alpha, logarithmicDepthBuffer: !!ask.logDepth, trackTimestamp: !!ask.timing });
    await renderer.init();
  } catch {
    return null;
  }
  return { renderer, backend: (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? "webgpu" : "webgl2" };
}

type Sort = Parameters<WebGPURenderer["setOpaqueSort"]>[0];
type Sorts = { _opaqueSort: Sort; _transparentSort: Sort };
/** What a scene leaves its renderer set to, kept while another scene has it. */
interface Left {
  space: string;
  tone: WebGPURenderer["toneMapping"];
  clear: Color;
  alpha: number;
  opaque: Sort;
  through: Sort;
}
const inHand = new WeakMap<WebGPURenderer, { leave(): void; of: object }>();

/**
 * One renderer, several scenes that take turns on it (UR7: the worlds from orbit, and the ground): call what this returns
 * before the scene draws or makes anything. Each scene finds the renderer set as it left it. Whether depth is logarithmic
 * is one of those settings: three.js reads it only as it builds a shader, and keeps built shaders by the renderer's
 * context, so each turn has a context of its own and neither is ever handed a shader built for the other's depth.
 */
export function sceneTurn(renderer: WebGPURenderer, ask: Pick<DeviceAsk, "logDepth"> = {}): () => void {
  const r = renderer as Omit<WebGPURenderer, "logarithmicDepthBuffer"> & Sorts & { logarithmicDepthBuffer: boolean };
  const read = (): Left => ({ space: r.outputColorSpace, tone: r.toneMapping, clear: r.getClearColor(new Color()).clone(), alpha: r.getClearAlpha(), opaque: r._opaqueSort, through: r._transparentSort });
  const own = context() as unknown as WebGPURenderer["contextNode"];
  const me = {};
  let kept: Left | null = null;
  return () => {
    const had = inHand.get(renderer);
    if (had?.of === me) return;
    had?.leave();
    inHand.set(renderer, { of: me, leave: () => (kept = read()) });
    r.logarithmicDepthBuffer = !!ask.logDepth;
    r.contextNode = own;
    r.outputColorSpace = kept?.space ?? SRGBColorSpace;
    r.toneMapping = kept?.tone ?? NoToneMapping;
    r.setClearColor(kept?.clear ?? new Color(0), kept?.alpha ?? (r.alpha ? 0 : 1));
    r.setOpaqueSort(kept?.opaque ?? null);
    r.setTransparentSort(kept?.through ?? null);
  };
}

/** Whether the renderer's device is drawn in software (SwiftShader, llvmpipe: no graphics card, as in CI). */
export function softwareDevice(r: WebGPURenderer): boolean {
  const b = r.backend as { gl?: WebGL2RenderingContext; device?: { adapterInfo?: { vendor?: string; architecture?: string; description?: string } } | null };
  let name = "";
  if (b.gl) {
    const ext = b.gl.getExtension("WEBGL_debug_renderer_info");
    name = String(b.gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : b.gl.RENDERER) ?? "");
  } else if (b.device?.adapterInfo) {
    const i = b.device.adapterInfo;
    name = `${i.vendor ?? ""} ${i.architecture ?? ""} ${i.description ?? ""}`;
  }
  return /swiftshader|llvmpipe|software/i.test(name);
}

/**
 * A device for work off screen, on a canvas of one pixel. `hardware`: null on a software device, which takes minutes
 * over a still and holds the page's own drawing up meanwhile (the work's processor twin runs instead).
 */
export async function openWorkDevice(o: { hardware?: boolean; timing?: boolean } = {}): Promise<Device | null> {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const d = await openDevice(canvas, { antialias: false, timing: !!o.timing });
  if (d && o.hardware && softwareDevice(d.renderer)) {
    d.renderer.dispose();
    return null;
  }
  return d;
}
