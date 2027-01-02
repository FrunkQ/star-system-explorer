import { FloatType, HalfFloatType, Mesh, OrthographicCamera, PerspectiveCamera, PlaneGeometry, RenderTarget, Scene, Vector3, Matrix4 } from "three";
import { MeshBasicNodeMaterial, WebGPURenderer, QuadMesh } from "three/webgpu";
import { Fn, float, vec3, vec4, vec2, screenUV, uniform, exp, normalize, select, max, min, mix, smoothstep, dot, pow, clamp, sin, fract } from "three/tsl";
import { createAirTables } from "@r/air-tables.ts";
import { createWeather } from "@r/gpu-weather.ts";
import { VOLUME_TIERS } from "@r/gpu-cloud-volume.ts";
import { createInsideClouds } from "@r/gpu-inside-clouds.ts";
import { auroraOnGround, type AuroraSky } from "@r/aurora.ts";
import { drawInside, readFromHere, skyTable } from "@r/from-here.ts";
let R: any = null;
let I: any = null;
/** From inside a giant (`o.inside`, a kernel column): as the card marches it, or with `flat` as the page draws it by hand. */
async function within(o: any): Promise<any> {
  const fh = readFromHere(o.inside)!;
  const [e, az] = [(o.sun * Math.PI) / 180, ((o.sun_az ?? 60) * Math.PI) / 180];
  const view = { yaw: ((o.yaw ?? 0) * Math.PI) / 180, pitch: (o.pitch * Math.PI) / 180, fov: ((o.fov ?? 60) * Math.PI) / 180, sun: [Math.sin(az) * Math.cos(e), Math.cos(az) * Math.cos(e), Math.sin(e)] as [number, number, number], sun_radius: 0.001, exposure: o.exposure ?? "long" } as const;
  const mu0 = Math.sin(e);
  if (o.flat) {
    const c = document.createElement("canvas");
    (c.width = o.w), (c.height = o.h);
    const g = c.getContext("2d")!;
    const img = g.createImageData(o.w, o.h);
    drawInside(fh, skyTable(fh, o.p_bar, mu0), view, o.w, o.h, img.data);
    g.putImageData(img, 0, 0);
    return { backend: "by hand", data: c.toDataURL("image/png") };
  }
  if (!I) {
    const canvas = document.createElement("canvas");
    const r = new WebGPURenderer({ canvas, forceWebGL: !!o.webgl } as any);
    await r.init();
    const clouds = createInsideClouds();
    I = { canvas, r, clouds };
  }
  const { canvas, r, clouds } = I;
  r.setPixelRatio(1); r.setSize(o.w, o.h); r.toneMapping = 0; r.outputColorSpace = "srgb-linear";
  clouds.column(fh, o.p_bar, mu0, view.exposure);
  // `looks`: at rest, as the page draws it, the mean of so many.
  const one = () => clouds.draw(r, view, o.w, o.h, { ...VOLUME_TIERS.full, ...(o.tier ?? {}) });
  const gl = (r.backend as any).gl;
  const done = async () => { if (gl) { const b = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); } else await (r.backend as any).device.queue.onSubmittedWorkDone(); };
  while (!one()) await new Promise((f) => setTimeout(f, 20));
  for (let k = 1; k <= (o.looks ?? 0); k++) clouds.draw(r, view, o.w, o.h, { ...VOLUME_TIERS.full, ...(o.tier ?? {}) }, k);
  await done();
  let frame_ms: number | undefined;
  if (o.frames) { one(); await done(); const a = performance.now(); for (let i = 0; i < o.frames; i++) one(); await done(); frame_ms = (performance.now() - a) / o.frames; one(); }
  return { frame_ms, backend: gl ? "webgl2" : "webgpu", data: canvas.toDataURL("image/png") };
}
export async function shot(o: any): Promise<any> {
  if (o.inside) return within(o);
  const canvas = R?.canvas ?? document.createElement("canvas");
  document.body.style.margin = "0";
  if (!R) {
    document.body.appendChild(canvas);
    const r = new WebGPURenderer({ canvas, trackTimestamp: !!o.time, forceWebGL: !!o.webgl } as any);
    await r.init();
    const uEyeZ = uniform(0), uSun = uniform(new Vector3(0, 0, 1)), uInv = uniform(new Matrix4()), uExp = uniform(1), uR = uniform(6e6);
    const H = 9000;
    // A stand-in air: blue haze, thinner higher up.
    const airTo = (d: any, dist: any) => {
      const k = float(1 / 3.2e5).mul(exp(uEyeZ.div(-H)));
      const s = d.z.mul(dist).div(H);
      const col = k.mul(dist).mul(select(s.abs().lessThan(1e-3), float(1), float(1).sub(exp(s.negate().max(-8))).div(select(s.abs().lessThan(1e-3), float(1), s)))).mul(4);
      const t = exp(vec3(0.35, 0.6, 1.3).mul(col).negate());
      return { light: vec3(0.55, 0.75, 1.1).mul(0.62).mul(vec3(1, 1, 1).sub(t)).mul(smoothstep(float(-0.05), float(0.25), uSun.z)), trans: t };
    };
    const weather = createWeather(uEyeZ as any, uSun as any, createAirTables(), airTo as any);
    const mat = new MeshBasicNodeMaterial();
    mat.colorNode = Fn(() => {
      const ndc = vec2(screenUV.x.mul(2).sub(1), float(1).sub(screenUV.y.mul(2)));
      const f: any = (uInv as any).mul(vec4(ndc, 0.5, 1));
      const d: any = normalize(f.xyz.div(f.w)).toVar();
      const b = uR.add(uEyeZ).mul(d.z), c = uEyeZ.mul(uR.mul(2).add(uEyeZ));
      const disc = b.mul(b).sub(c).toVar();
      const hit = disc.greaterThan(0).and(d.z.lessThan(0));
      const t: any = select(hit, b.negate().sub(disc.max(0).sqrt()), float(1e7)).toVar();
      const a: any = airTo(d, min(t, float(4e5)));
      const sky = a.light.add(vec3(1, 0.9, 0.75).mul(pow(max(dot(d, uSun), 0), 2000).mul(200).add(pow(max(dot(d, uSun), 0), 30).mul(0.25))));
      const g: any = vec2(d.x, d.y).mul(t).div(3000);
      const ground = vec3(0.05, 0.11, 0.035).mul(float(0.8).add(sin(g.x).mul(sin(g.y)).mul(0.3))).mul(max((uSun as any).z, 0.03)).mul(a.trans).add(a.light);
      const seen: any = weather.through(select(hit, ground, sky), select(hit, d, weather.farEdge(d)), t);
      const x: any = seen.mul(uExp);
      return vec4(pow(clamp(x.mul(x.mul(2.51).add(0.03)).div(x.mul(x.mul(2.43).add(0.59)).add(0.14)), 0, 1), vec3(1 / 2.2)), 1);
    })();
    R = { canvas, r, weather, uEyeZ, uSun, uInv, uExp, uR, quad: new QuadMesh(mat) };
  }
  const { r, weather, uEyeZ, uSun, uInv, uExp, quad, uR } = R;
  r.setPixelRatio(1); r.setSize(o.w, o.h); r.toneMapping = 0; r.outputColorSpace = "srgb-linear";
  const cam = new PerspectiveCamera(o.fov ?? 50, o.w / o.h, 0.1, 1e7);
  cam.up.set(0, 0, 1);
  const [p, y] = [(o.pitch * Math.PI) / 180, ((o.yaw ?? 0) * Math.PI) / 180];
  cam.lookAt(Math.sin(y) * Math.cos(p), Math.cos(y) * Math.cos(p), Math.sin(p)); cam.updateMatrixWorld();
  uInv.value.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse);
  const [e, az] = [(o.sun * Math.PI) / 180, ((o.sun_az ?? 60) * Math.PI) / 180];
  uSun.value.set(Math.sin(az) * Math.cos(e), Math.cos(az) * Math.cos(e), Math.sin(e));
  uEyeZ.value = o.z; uExp.value = o.exposure ?? 0.9; uR.value = o.R ?? 6e6;
  const day = Math.PI * Math.max(0.05, Math.sin(e)) ;
  const soaks = 1 / (1 + 0.1125 * o.deck.optical_depth);
  const under = { ground: [soaks, soaks, soaks], base: [soaks * 1.2, soaks * 1.2, soaks * 1.2], here: [0, 0, 0], through: new Float32Array(64 * 3).fill(1), glow: new Float32Array(64 * 3) };
  // An aurora's oval, `colat` degrees round an axis leaning north, its middle `off` degrees north of the eye: it lights the cloud by place.
  const sun3 = uSun.value.toArray() as [number, number, number];
  const lean = o.aurora ? ((o.aurora.colat + o.aurora.off) * Math.PI) / 180 : 0;
  const sky: AuroraSky | null = o.aurora ? { axis: [0, Math.sin(lean), Math.cos(lean)], layers: [{ colatitude_rad: (o.aurora.colat * Math.PI) / 180, width_rad: (o.aurora.width * Math.PI) / 180, diffuse: false, radius: 1 + 1.1e5 / (o.R ?? 6e6), thickness: 0.003, rgb: o.aurora.rgb }], says: "", lift: 1 } : null;
  const glow = sky ? auroraOnGround(sky, sun3) : [0, 0, 0];
  const light = [day, day * 0.98, day * 0.94].map((x, i) => (sky ? 0.002 : x) + glow[i]!);
  weather.set({ look: "true", weather: { deck: o.deck, falls: null, wind: [0, 0], from: o.from ?? [3.3, 7.7] }, eye: [o.x ?? 0, o.y ?? 0, o.z], gravity_m_s2: 9.8, radius_m: o.R ?? 6e6, time_s: 0, pixel: (o.fov ?? 50) * Math.PI / 180 / o.h, exposure: 1, daylight: light, aurora: sky ? { sky, sun: sun3 } : null, over: [o.x ?? 0, o.y ?? 0], under, ground_albedo: 0.1 } as any, new Vector3());
  weather.volume.show(o.volume ? { ...(VOLUME_TIERS as any)[o.volume], ...(o.tier ?? {}) } : null);
  const one = () => { const ready = weather.volume.draw(r, cam, o.w, o.h, (o.fov ?? 50) * Math.PI / 180 / o.h); r.setRenderTarget(null); quad.render(r); return ready; };
  while (!one()) await new Promise((f) => setTimeout(f, 20));
  const done = async () => { const g = (r.backend as any).gl; if (g) { const b = new Uint8Array(4); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, b); } else await (r.backend as any).device.queue.onSubmittedWorkDone(); };
  let frame_ms: number | undefined;
  if (o.frames) { one(); await done(); one(); await done(); const a = performance.now(); for (let i = 0; i < o.frames; i++) one(); await done(); frame_ms = (performance.now() - a) / o.frames; }
  const t0 = performance.now(); one();
  const gl = (r.backend as any).gl; const px = new Uint8Array(4); if (gl) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const dbg = gl?.getExtension('WEBGL_debug_renderer_info'); const info = gl ? gl.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER) : JSON.stringify((await (navigator as any).gpu.requestAdapter({ powerPreference: 'high-performance' }))?.info?.description ?? (r.backend as any).device?.adapterInfo?.description ?? '');
  return { frame_ms, info, ms: performance.now() - t0, backend: gl ? "webgl2" : "webgpu", data: canvas.toDataURL("image/png") };
}
