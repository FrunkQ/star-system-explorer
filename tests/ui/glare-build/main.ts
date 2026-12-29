import { DataTexture, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, QuadMesh, RGBAFormat, RenderTarget, MeshBasicNodeMaterial, WebGPURenderer, NoBlending, FloatType } from "three/webgpu";
import { max, min, smoothstep, texture, uniform, uv, vec3, vec4 } from "three/tsl";
import * as before from "./before.ts"; import * as after from "./after.ts"; import * as now from "./now.ts"; import * as short from "./short.ts";
const V: any = { before, after, now, short };
declare const KERNEL_: number;
const soft = (m: any) => (c: any) => { const most = max(c.r, max(c.g, c.b)); const hot = smoothstep(0.8, 1, c.r.div(most.max(1e-6))).mul(min(most, 1).pow(2)).mul(m); const n = hot.mul(19).add(1); return vec4(min(c.rgb, vec3(3000)).mul(n), n); };
(globalThis as any).go = async (gl: boolean) => {
  const shaders: Record<string, { v: string; f: string }> = {}; let as = "";
  const D: any = (globalThis as any).GPUDevice?.prototype, code = new WeakMap();
  let device: any = null, descs: any[] = [];
  if (D && !gl) {
    const m = D.createShaderModule; D.createShaderModule = function (d: any) { device = this; const r = m.call(this, d); code.set(r, d.code); return r; };
    const p = D.createRenderPipeline; D.createRenderPipeline = function (d: any) { if (as) descs.push([as, { ...d, vertex: { ...d.vertex }, fragment: { ...d.fragment, targets: [...d.fragment.targets] } }, code.get(d.vertex.module), code.get(d.fragment.module)]); return p.call(this, d); };
  }
  const G = WebGL2RenderingContext.prototype as any, src = new WeakMap(), parts = new WeakMap(); let ctx: any = null;
  if (gl) {
    const s = G.shaderSource; G.shaderSource = function (a: any, b: string) { ctx = this; src.set(a, b); return s.call(this, a, b); };
    const at = G.attachShader; G.attachShader = function (a: any, b: any) { parts.set(a, [...(parts.get(a) ?? []), src.get(b)]); return at.call(this, a, b); };
    const l = G.linkProgram; G.linkProgram = function (a: any) { if (as) descs.push([as, null, ...parts.get(a).sort((x: string) => (x.includes("gl_Position") ? -1 : 1))]); return l.call(this, a); };
  }
  const r = new WebGPURenderer({ forceWebGL: gl } as any); await r.init();
  // A picture with a lamp near the edge, small copies and all.
  const N = 128, px = new Float32Array(N * N * 4); for (let i = 0; i < N * N; i++) px.set([0.02 * ((i * 7919) % 97) / 97, 0.02, 0.03, 1], i * 4);
  px.set([900, 500, 200, 1], (64 * N + 60) * 4); px.set([900, 500, 200, 1], (30 * N) * 4);
  const lamp = new DataTexture(px, N, N, RGBAFormat, FloatType); lamp.needsUpdate = true;
  const rt = new RenderTarget(N, N, { type: HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
  const c = new MeshBasicNodeMaterial(); c.colorNode = texture(lamp); c.blending = NoBlending; r.setRenderTarget(rt); await new QuadMesh(c).renderAsync(r);
  const pictures: any = {};
  for (const name of Object.keys(V)) for (const kind of ["plain", "soft"]) {
    if (name === "now" && kind === "soft") continue; // PR 1440 took the soft camera out of this blur
    const b = new V[name].GlareBlurNode(texture(rt.texture), uniform(1.5), KERNEL_, { resolutionScale: 0.5 }, ...(kind === "soft" ? [soft(uniform(1))] : []));
    const m = new MeshBasicNodeMaterial(); m.colorNode = b; m.blending = NoBlending;
    const o = new RenderTarget(N, N, { type: HalfFloatType, depthBuffer: false });
    as = `${name} ${kind}`; r.setRenderTarget(o); await new QuadMesh(m).renderAsync(r); as = "";
    pictures[`${name} ${kind}`] = Array.from(await r.readRenderTargetPixelsAsync(o, 0, 0, N, N) as any);
  }
  const far: any = {}; for (const k of ["plain", "soft"]) { let d = 0, top = 0; const [a, b] = [pictures[`after ${k}`], pictures[`short ${k}`]]; const h = (v: number) => { const e = (v >> 10) & 31, f = v & 1023; return (v >> 15 ? -1 : 1) * (e ? 2 ** (e - 15) * (1 + f / 1024) : f * 2 ** -24); }; const raw = (globalThis as any).__raw ?? (a[0] > 100 || Number.isInteger(a[0])); for (let i = 0; i < a.length; i++) { const [x, y] = raw ? [h(a[i]), h(b[i])] : [a[i], b[i]]; top = Math.max(top, x); d = Math.max(d, Math.abs(x - y) / Math.max(0.01, x)); } far[k] = { top, worst: d }; }
  // Each shader built again by itself, never the same to the letter, so no store of built shaders answers for it.
  const out: any[] = []; let salt = (Date.now() % 1e5) / 1e3;
  for (let round = 0; round < 5; round++) for (const [n, d, vs, fs] of descs) {
    if (Math.max(fs.length) < 1500) continue;
    salt += 0.013; const f = fs.replaceAll("60000.0", (60000 + salt).toFixed(3)); if (f === fs) throw new Error("no salt " + n);
    const t = performance.now();
    if (d) { const fm = device.createShaderModule({ code: f }); await device.createRenderPipelineAsync({ ...d, layout: "auto", vertex: { ...d.vertex, module: device.createShaderModule({ code: vs }) }, fragment: { ...d.fragment, module: fm } }); }
    else { const p = ctx.createProgram(); for (const [ty, s] of [[ctx.VERTEX_SHADER, vs], [ctx.FRAGMENT_SHADER, f]] as any) { const sh = ctx.createShader(ty); ctx.shaderSource(sh, s); ctx.compileShader(sh); ctx.attachShader(p, sh); } ctx.linkProgram(p); if (!ctx.getProgramParameter(p, ctx.LINK_STATUS)) throw new Error("link " + n + ctx.getProgramInfoLog(p)); }
    out.push({ n, chars: f.length, ms: performance.now() - t });
  }
  const rows: any = {}; for (const o of out) { const k = `${o.n} ${o.chars}`; (rows[k] ??= []).push(Math.round(o.ms * 10) / 10); }
  return { backend: gl ? "WebGL2" : (r.backend as any).isWebGPUBackend ? "WebGPU" : "fell back", far, rows };
};
