// Browser half of tests/ui/sea-sky.mjs: a wide sea at night under a moon, a few stars and an aurora, drawn by the
// Land screen's own shaders (gpu-surface.ts) and read back as numbers. `see`: the picture itself, for a person.
import { FloatType, RenderTarget, Vector3 } from "three";
import { MeshBasicNodeMaterial, QuadMesh, WebGPURenderer } from "three/webgpu";
import { Fn, float, uniform, vec3, vec4 } from "three/tsl";
import { createSeaSky } from "../src/gpu-sea-sky.ts";
import { openDevice } from "../src/stage/device.ts";
import { surfaceLayer, type SurfaceFrame } from "../src/gpu-surface.ts";
import { auroraSky, groundAir, planAurora, type AuroraWorld } from "../src/index.ts";

const R = 6.371e6;
const [W, H] = [480, 320];

/** Water all round the eye, finer near it, on the world's curve. */
function sea(reach_m: number) {
  const [rings, turns] = [60, 96];
  const at: number[] = [0, 0, 0];
  for (let i = 1; i <= rings; i++) {
    const r = 2 * (reach_m / 2) ** (i / rings);
    for (let j = 0; j < turns; j++) {
      const a = (2 * Math.PI * j) / turns;
      at.push(r * Math.cos(a), r * Math.sin(a), (-r * r) / (2 * R));
    }
  }
  const tri: number[] = [];
  for (let j = 0; j < turns; j++) tri.push(0, 1 + j, 1 + ((j + 1) % turns));
  for (let i = 0; i < rings - 1; i++)
    for (let j = 0; j < turns; j++) {
      const [a, b] = [1 + i * turns + j, 1 + i * turns + ((j + 1) % turns)];
      tri.push(a, a + turns, b, b, a + turns, b + turns);
    }
  const n = at.length / 3;
  const all = (k: number, v: number) => new Float32Array(n * k).fill(v);
  return { key: "sea", positions: new Float32Array(at), albedo: all(3, 0.05), chart: all(3, 0.2), kernel_z: all(1, 0), wet: all(1, 1), depth: all(1, 500), floor: all(1, 0.1), indices: new Uint32Array(tri), layer: 0 };
}

export interface SeaSkyAsk {
  moon?: { el: number; az: number } | undefined;
  aurora?: boolean;
  stars?: boolean;
  /** The mean square slope of its waves. */
  slopes?: number;
  sun_el?: number;
  exposure: number;
  /** The way the eye looks, degrees from east, and how far down. */
  look?: number;
  down?: number;
}

export async function run(asks: SeaSkyAsk[], aurora: { read: unknown; world: AuroraWorld }, see = false): Promise<{ backend: string; out: { px: number[]; url?: string }[] }> {
  const canvas = Object.assign(document.createElement("canvas"), { width: W, height: H });
  document.body.append(canvas);
  const d = (await openDevice(canvas, { logDepth: true }))!;
  d.renderer.setSize(W, H, false);
  const layer = surfaceLayer(d);
  layer.setMeshes([sea(4e4)]);
  const air = groundAir({ beta: [0.037, 0.086, 0.21], scale_height: 1.3e-3, haze: { tau: 0.1, albedo: [0.9, 0.9, 0.9], g: 0.7 }, above: { step_m: 8000, share: [1, 0.35, 0.1, 0.03] } }, R);
  const plan = planAurora(aurora.read as never, aurora.world);
  const lat = 90 - (plan.layers[0]!.colatitude_rad * 180) / Math.PI - 5;
  const dir = (el: number, az: number): [number, number, number] => {
    const [e, a] = [(el * Math.PI) / 180, (az * Math.PI) / 180];
    return [Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e)];
  };
  // Stars strewn evenly, a few thousand of the sixth magnitude and some bright.
  const n = 3000;
  const [dirs, light] = [new Float32Array(n * 3), new Float32Array(n * 3)];
  for (let i = 0; i < n; i++) {
    const z = (i + 0.5) / n;
    dirs.set(dir((Math.asin(z) * 180) / Math.PI, i * 137.508), i * 3);
    light.fill(2e-13 * (i % 97 === 0 ? 300 : 1), i * 3, i * 3 + 3);
  }
  const out: { px: number[]; url?: string }[] = [];
  for (const a of asks) {
    const sky = a.aurora ? auroraSky(plan, R, { lat_deg: lat, lon_deg: 0 }, "camera", 1.3e5, a.exposure) : null;
    const f: SurfaceFrame = {
      look: "true", eye: [0, 0, 4], forward: dir(-(a.down ?? 8), a.look ?? 90), up: [0, 0, 1], fovY: 0.9, width: W, height: H, sun: dir(a.sun_el ?? -40, 270), sunRgb: [1, 1, 1],
      tau: [0.05, 0.1, 0.24], air, scale_height_m: 8000, radius_m: R, sun_radius: 0.0047, exposure: a.exposure, ground: "#000000", ink: "#ffffff", contour_m: 50,
      ...(a.stars ? { stars: { key: "s", dirs, light } } : { stars: { key: "none", dirs: new Float32Array(3), light: new Float32Array(3) } }),
      ...(a.moon ? { sky_lights: [{ dir: dir(a.moon.el, a.moon.az), light: [2.5e-6, 2.5e-6, 2.4e-6] as const, half: 0.0045 }] } : {}),
      ...(a.slopes !== undefined ? { wave_slopes: a.slopes } : {}),
      starSky: [0, 0, 0],
      aurora: sky,
      sea: { wave_m: 0.8, period_s: 5, dir_rad: 1.1, gravity_m_s2: 9.8, tide_m: 0, time_s: 3, optics: { deep_rgb: [0.01, 0.03, 0.05], absorb_per_m: [0.3, 0.06, 0.02], refractive_index: 1.34 } },
      quality: {},
    };
    for (let i = 0; i < 60 && layer.draw(f) !== "drawn"; i++) await new Promise((r) => setTimeout(r, 50));
    layer.draw(f);
    const c = Object.assign(document.createElement("canvas"), { width: W, height: H }).getContext("2d")!;
    c.drawImage(canvas, 0, 0);
    const px = c.getImageData(0, 0, W, H).data;
    out.push({ px: Array.from({ length: W * H * 3 }, (_, i) => px[Math.floor(i / 3) * 4 + (i % 3)]!), ...(see ? { url: c.canvas.toDataURL() } : {}) });
  }
  return { backend: d.backend, out };
}

/** The small picture of the sky read back by still water looked at from above: a sky as bright as its height, redder to the east. Each: the look's height in the sky and its eastness, then what the water gave. */
export async function facing(): Promise<{ backend: string; seen: { z: number; x: number; rgb: number[] }[] }> {
  const r = new WebGPURenderer({ canvas: document.createElement("canvas") });
  await r.init();
  const sky = createSeaSky((d) => vec3(d.x.mul(0.5).add(0.5), d.z, 0), () => vec3(1, 1, 1));
  const aims = [0.1, 0.5, 0.9].flatMap((z) => [0, 1.2, 2.5, 4].map((a) => [Math.cos(a) * Math.sqrt(1 - z * z), Math.sin(a) * Math.sqrt(1 - z * z), z] as const));
  const uView = uniform(new Vector3());
  const mat = new MeshBasicNodeMaterial();
  mat.colorNode = Fn(() => vec4(sky.mirrored(vec3(uView), vec3(0, 0, 1), float(1e-5), () => float(1)), 1))();
  const quad = new QuadMesh(mat);
  const to = new RenderTarget(1, 1, { type: FloatType });
  const seen: { z: number; x: number; rgb: number[] }[] = [];
  for (const [x, y, z] of aims) {
    for (let i = 0; i < 100 && !sky.draw(r, { on: true, exposure: 2, lift: 1, skip: [], aurora: null }); i++) await new Promise((f) => setTimeout(f, 20));
    uView.value.set(x, y, -z);
    r.setRenderTarget(to);
    quad.render(r);
    r.setRenderTarget(null);
    seen.push({ z, x, rgb: Array.from((await r.readRenderTargetPixelsAsync(to, 0, 0, 1, 1)) as Float32Array).slice(0, 3) });
  }
  return { backend: (r.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? "webgpu" : "webgl2", seen };
}
