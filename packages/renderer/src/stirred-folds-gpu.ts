// A giant's folds on the GPU (track JB, package JB6; design handover/design/SSE4-jet-barriers-design.md section 12):
// the same sum as stirred-folds.ts `Folds.place`, one draw per read age, each giving a place per pixel. Nothing is
// stepped, so one draw does all of an age and the device is never held for long; the places are read back and the
// picture laid from them as the processor version lays it (`composeFolds`).
//
// The traps of stirred-gpu.ts hold here too, and are met the same way: textures are read inline, never inside a shader
// function of its own (three r187 on WebGL names them wrongly there); sine, cosine and the arc tangent are written out
// (SwiftShader's own are off by 1e-3); loop counts are read from data, never constants; WebGL reads targets back from the bottom row up.

import { ClampToEdgeWrapping, Color, DataTexture, FloatType, Mesh, MeshBasicNodeMaterial, NearestFilter, NoBlending, OrthographicCamera, PlaneGeometry, RenderTarget, RGBAFormat, RGFormat, RedFormat, Scene, type WebGPURenderer } from "three/webgpu";
import { Continue, Fn, If, Loop, abs, clamp, cross, dot, exp, float, floor, int, ivec2, length, max, min, screenCoordinate, select, texture, textureLoad, uniform, vec2, vec3, vec4 } from "three/tsl";
import { nextRows } from "./stir-pace.ts";
import { slope5, smooth5 } from "./gpu-curves.ts";
import { constant } from "../../ui-contract/src/index.ts";
import { REACH_R } from "./stirred-carry.ts";
import { MOST_HOLDS, TURNER_TEXELS, type FoldPack, type Folds } from "./stirred-folds.ts";
import type { TrueTexture } from "./true-look.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const DEG = 180 / Math.PI;
const DAY_S = constant("day");
/** Texels per row of every table texture. */
const W = 2048;

const dataTexture = (data: Float32Array, per: 1 | 2 | 4) => {
  const rows = Math.max(1, Math.ceil(data.length / per / W));
  const full = new Float32Array(rows * W * per);
  full.set(data);
  const tex = new DataTexture(full, W, rows, per === 1 ? RedFormat : per === 2 ? RGFormat : RGBAFormat, FloatType);
  tex.magFilter = NearestFilter;
  tex.minFilter = NearestFilter;
  tex.wrapS = ClampToEdgeWrapping;
  tex.wrapT = ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
};

function raw(): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial();
  m.blending = NoBlending;
  m.depthTest = false;
  m.depthWrite = false;
  m.toneMapped = false;
  return m;
}

/** A place's storm drift that means none (deg/s; no storm drifts a fifth of a turn a second). */
const NO_STORM = 1e6;

/**
 * The folds as a TSL program over a texture of places (lat, lon in degrees, storm drift, RGBA): one material for every
 * world and read age. A world's radius, table step and ages are numbers it reads, never written into the shader, which
 * is 1,400 lines and was built again for each age of each giant.
 */
function foldsProgram() {
  const empty = () => texture(dataTexture(new Float32Array(4), 4));
  const tex = { turners: empty(), bins: empty(), list: empty(), u: empty(), age: empty(), places: empty() };
  const at = (t: N, i: N): N => {
    const node = textureLoad(t, ivec2(int(i).mod(int(W)), int(i).div(int(W))));
    (node as unknown as { setupUV: (b: unknown, uv: N) => N }).setupUV = (_b, uv) => uv;
    return node;
  };
  const A = uniform(1);
  const uCount = uniform(2);
  const uStep = uniform(1);
  const age_s = uniform(0);

  // One of two worked-out numbers, without a branch, exactly (`mix` may round). three.js writes each `select` as an if
  // and an else, and a software card's WebGPU takes more memory to build the loop with every branch in it: over 14 GB with
  // the 70 there were, enough to lose the machine (30 Dec 2026), 0.1 GB without. Both sides must be finite.
  const pick = (on: N, a: N, b: N): N => {
    const f = float(on).toVar();
    return a.mul(f).add(b.mul(float(1).sub(f)));
  };
  // Sine and cosine: a quarter turn taken off, then the series (stirred-gpu.ts `sinCos`).
  const sinCos = (a: N): N => {
    const q = floor(a.mul(2 / Math.PI).add(0.5)).toVar();
    const r = a.sub(q.mul(1.5707963705062866)).sub(q.mul(-4.371139000186243e-8)).toVar();
    const r2 = r.mul(r).toVar();
    const series = (terms: number[]): N => terms.reduceRight((acc: N, c: number) => acc.mul(r2).add(c), float(0));
    const sn = r.mul(series([1, -1 / 6, 1 / 120, -1 / 5040, 1 / 362880, -1 / 39916800])).toVar();
    const cs = series([1, -1 / 2, 1 / 24, -1 / 720, 1 / 40320, -1 / 3628800, 1 / 479001600]).toVar();
    const m = q.sub(floor(q.div(4)).mul(4)).toVar();
    const odd = m.equal(1).or(m.equal(3)).toVar();
    const sx = pick(odd, cs, sn).mul(pick(m.greaterThanEqual(2), float(-1), float(1)));
    const cx = pick(odd, sn, cs).mul(pick(m.equal(1).or(m.equal(2)), float(-1), float(1)));
    return vec2(sx, cx).toVar();
  };
  // The arc tangent (stirred-gpu.ts `atan2`).
  const atan2 = (y: N, x: N): N => {
    const ax = abs(x).toVar();
    const ay = abs(y).toVar();
    const big = max(ax, ay);
    const t0 = min(ax, ay).div(max(big, 1e-30)).toVar();
    const far = t0.greaterThan(Math.SQRT2 - 1).toVar();
    const tt = pick(far, t0.sub(1).div(t0.add(1)), t0).toVar();
    const t2 = tt.mul(tt).toVar();
    let series: N = float(-1 / 15);
    for (const k of [13, 11, 9, 7, 5, 3]) series = series.mul(t2).add((k % 4 === 1 ? 1 : -1) / k);
    series = series.mul(t2).add(1).mul(tt);
    const r1 = series.add(pick(far, float(Math.PI / 4), float(0))).toVar();
    const r2 = pick(ay.greaterThan(ax), float(Math.PI / 2).sub(r1), r1).toVar();
    const r3 = pick(x.lessThan(0), float(Math.PI).sub(r2), r2).toVar();
    return pick(y.lessThan(0), r3.negate(), r3);
  };
  const unitOf = (lat: N, lon: N): N => {
    const a = sinCos(lat.div(DEG));
    const b = sinCos(lon.div(DEG));
    return vec3(a.y.mul(b.y), a.y.mul(b.x), a.x).toVar();
  };
  const latOf = (q: N): N => atan2(q.z, length(q.xy)).mul(DEG);
  const lonOf = (q: N): N => atan2(q.y, q.x).mul(DEG);
  const wrapLon = (l: N): N => l.sub(floor(l.add(180).div(360)).mul(360));
  // The angle between two places from the chord (near) or the arc tangent (far), as stirred-gpu.ts does.
  const angle = (a: N, b: N): N => {
    const c = length(a.sub(b)).toVar();
    const c2 = c.mul(c).toVar();
    const near = c.mul(float(1).add(c2.mul(float(1 / 24).add(c2.mul(float(3 / 640).add(c2.mul(5 / 7168)))))));
    return pick(c.lessThan(0.5), near, atan2(length(cross(a, b)), dot(a, b)));
  };
  const smooth = (x: N): N => {
    const t = clamp(x, 0, 1).toVar();
    return t.mul(t).mul(float(3).sub(t.mul(2)));
  };
  const zonal = (lat: N): N => {
    const x = clamp(lat.add(90).div(uStep), 0, uCount.sub(1)).toVar();
    const k = min(floor(x), uCount.sub(2)).toVar();
    const f = x.sub(k);
    const u0 = at(tex.u, k).x;
    const u1 = at(tex.u, k.add(1)).x;
    return u0.add(u1.sub(u0).mul(f));
  };
  /** The row's eastward drift, degrees of longitude a second. */
  const rowRate = (lat: N): N => zonal(lat).div(A.mul(max(sinCos(lat.div(DEG)).y, 1e-6))).mul(DEG);
  /** A Gaussian vortex's turn rate at x of its radii (stirred-folds.ts `turnRate`). */
  const turnRate = (q: N, r: N, x: N): N => {
    const t = float(REACH_R).sub(x).div(0.5).toVar();
    const w = smooth5(t);
    const dwNeg = slope5(t).mul(30 / 0.5);
    const ex = exp(float(0.5).mul(float(1).sub(x.mul(x)))).toVar();
    const v = q.mul(ex).div(r).mul(x.mul(w).add(dwNeg));
    return select(x.lessThan(1e-6), q.mul(ex).mul(w).div(r.mul(r)).negate(), v.negate().div(x.mul(r)));
  };

  const material = () => {
    const m = raw();
    m.fragmentNode = Fn(() => {
      const here = textureLoad(tex.places, ivec2(int(screenCoordinate.x), int(screenCoordinate.y)));
      const lat0 = here.x;
      // Inside a storm (stirred-folds.ts `stormRate`, B below NO_STORM): the storm's drift, never the row's.
      const held = here.z.lessThan(NO_STORM * 0.5).toVar();
      const pla = lat0.toVar();
      const rate = select(held, here.z, rowRate(lat0)).toVar();
      const plo = wrapLon(here.y.sub(rate.mul(age_s))).toVar();
      const bin = clamp(floor(lat0.add(90)), 0, 179);
      const bs = at(tex.bins, bin);
      const start = int(bs.x);
      const count = int(bs.y);
      Loop({ start: int(0), end: count, type: "int", condition: "<" }, ({ i }: { i: N }) => {
        const vi = at(tex.list, start.add(i)).x;
        const ag = at(tex.age, vi).toVar();
        const T = ag.x.toVar();
        If(T.lessThanEqual(0), () => Continue());
        const base = vi.mul(TURNER_TEXELS);
        const t0 = at(tex.turners, base).toVar();
        const vlat = t0.x.toVar();
        const r = t0.y.toVar();
        const q = t0.z.toVar();
        const kk = t0.w.toVar();
        const reach = r.mul(kk).mul(REACH_R).toVar();
        If(abs(vlat.sub(pla)).div(DEG).mul(A).greaterThan(reach), () => Continue());
        const s = ag.y.toVar();
        const cLon = ag.z.toVar();
        const lonAct = wrapLon(plo.add(rate.mul(s))).toVar();
        const dl = wrapLon(lonAct.sub(cLon)).toVar();
        const cmin = max(sinCos(max(abs(vlat), abs(pla)).add(1).div(DEG)).y, 1e-3).toVar();
        If(abs(dl).mul(cmin).greaterThan(reach.div(A).mul(DEG * 1.05)), () => Continue());
        const p = unitOf(pla, lonAct);
        const c = unitOf(vlat, cLon);
        const d = angle(p, c).mul(A).toVar();
        // In the ellipse's round frame for a storm (k ≠ 1).
        const sc = sinCos(cLon.div(DEG)).toVar();
        const sl = sinCos(vlat.div(DEG)).toVar();
        const e = vec3(sc.x.negate(), sc.y, 0);
        const nn = vec3(sl.x.negate().mul(sc.y), sl.x.negate().mul(sc.x), sl.y);
        const pe = dot(p, e).toVar();
        const pn = dot(p, nn).toVar();
        const len = max(length(vec2(pe, pn)), 1e-30).toVar();
        const ex = d.mul(pe).div(len).toVar();
        const ny = d.mul(pn).div(len).toVar();
        const round = kk.equal(1).toVar();
        const x = pick(round, d.div(r), length(vec2(ex.div(kk), ny.mul(kk))).div(r)).toVar();
        If(x.greaterThanEqual(REACH_R), () => Continue());
        // Held jets: a turn keeps its radius, so cloud inside a fully held core's distance stays inside.
        const t1 = at(tex.turners, base.add(1)).toVar();
        const nh = t1.y.toVar();
        const holds = [at(tex.turners, base.add(1)), at(tex.turners, base.add(2)), at(tex.turners, base.add(3)), at(tex.turners, base.add(4))];
        // Floats 6.. of the turner: hold j at 6 + 3j, as (texel, lane).
        const lane = (f: number): N => {
          const tx = holds[Math.floor(f / 4) - 1]!;
          return [tx.x, tx.y, tx.z, tx.w][f % 4];
        };
        const g = float(1).toVar();
        for (let j = 0; j < MOST_HOLDS; j++) {
          const hl = lane(6 + 3 * j);
          const hw = lane(7 + 3 * j);
          const hh = lane(8 + 3 * j);
          const dc = abs(hl.sub(vlat)).div(DEG).mul(A);
          const w = max(hw.div(DEG).mul(A), 1);
          g.assign(g.mul(pick(float(j).lessThan(nh), float(1).sub(hh.mul(smooth(d.sub(dc.sub(w)).div(w)))), float(1))));
        }
        // A storm's shield: an eddy turns cloud only out to the nearest living storm's outline (stirred-folds.ts).
        const D = ag.w;
        const ws = r.mul(0.5);
        g.assign(pick(t1.x.lessThan(0.5), g.mul(float(1).sub(smooth(d.sub(D.sub(ws)).div(ws)))), g));
        If(g.lessThanEqual(0), () => Continue());
        const ang = turnRate(q, r, x).mul(T).mul(g).toVar();
        const cs = sinCos(ang).toVar();
        // Round: Rodrigues' turn of p about c.
        const dd = dot(p, c).toVar();
        const qr = p.mul(cs.y).add(cross(c, p).mul(cs.x)).add(c.mul(dd.mul(float(1).sub(cs.y)))).toVar();
        // Ellipse: turned in its round frame and back, area kept.
        const X = ex.div(kk).toVar();
        const Y = ny.mul(kk).toVar();
        const X2 = X.mul(cs.y).sub(Y.mul(cs.x)).mul(kk).toVar();
        const Y2 = X.mul(cs.x).add(Y.mul(cs.y)).div(kk).toVar();
        const la2 = vlat.add(Y2.div(A).mul(DEG)).toVar();
        const lo2 = cLon.add(X2.div(A.mul(max(sinCos(la2.div(DEG)).y, 1e-6))).mul(DEG)).toVar();
        const qla = pick(round, latOf(qr), la2).toVar();
        const qlo = pick(round, lonOf(qr), lo2).toVar();
        pla.assign(qla);
        rate.assign(select(held, rate, rowRate(qla)));
        plo.assign(wrapLon(qlo.sub(rate.mul(s))));
      });
      // Inside a storm, read in the storm's own frame on the table's date (stirred-folds.ts `place`).
      return vec4(pla, select(held, wrapLon(plo.add(rate.mul(age_s))), plo), 0, 1);
    })();
    return m;
  };
  return {
    material: material(),
    /** Take a world's tables and a texture of places. Returns the read ages' own step, and how to let the tables go. */
    load(pk: FoldPack, radius_m: number, ages: number[], places: DataTexture) {
      const t = { turners: dataTexture(pk.turners, 4), bins: dataTexture(pk.binStarts, 2), list: dataTexture(pk.list, 1), u: dataTexture(pk.u, 1) };
      const of = pk.ages.map((a) => dataTexture(a, 4));
      tex.turners.value = t.turners;
      tex.bins.value = t.bins;
      tex.list.value = t.list;
      tex.u.value = t.u;
      tex.places.value = places;
      A.value = radius_m;
      uCount.value = pk.u.length;
      uStep.value = pk.uStep;
      return {
        age(k: number) {
          tex.age.value = of[k]!;
          age_s.value = ages[k]! * DAY_S;
        },
        dispose() {
          for (const x of [...Object.values(t), ...of]) x.dispose();
        },
      };
    },
  };
}
/** Each device's program, kept: and its folds one after another, since they share it. */
const programs = new WeakMap<WebGPURenderer, { program: ReturnType<typeof foldsProgram>; last: Promise<unknown> }>();

/** Places (lat, lon) for a face's pixels, row by row from the south. */
export function facePlaces(width: number, height: number): Float32Array {
  const out = new Float32Array(width * height * 2);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) out.set([-90 + (180 * (y + 0.5)) / height, -180 + (360 * (x + 0.5)) / width], (y * width + x) * 2);
  return out;
}

/** `bandPx`: the most pixels one draw may hold. `between`: waited on before each band (stir-pace.ts). */
export interface FoldOptions {
  bandPx?: number;
  between?: () => Promise<unknown>;
}

/**
 * Every place given (`width` × `height`, lat and lon in degrees, row by row), folded back on the GPU to each of the
 * folds' read ages: one draw an age. Returns per age a Float32Array of RGBA per place (lat, lon, 0, 1).
 */
export function foldOnGpu(renderer: WebGPURenderer, folds: Folds, places: Float32Array, width: number, height: number, opts: FoldOptions = {}): Promise<Float32Array[]> {
  let p = programs.get(renderer);
  if (!p) programs.set(renderer, (p = { program: foldsProgram(), last: Promise.resolve() }));
  const { program } = p;
  const run = p.last.then(() => foldWith(program, renderer, folds, places, width, height, opts));
  p.last = run.catch(() => null);
  return run;
}

async function foldWith(program: ReturnType<typeof foldsProgram>, renderer: WebGPURenderer, folds: Folds, places: Float32Array, width: number, height: number, opts: FoldOptions): Promise<Float32Array[]> {
  const pk = folds.pack();
  // Lat, lon, and the drift of the storm holding the place (NO_STORM outside every storm).
  const four = new Float32Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const sr = folds.stormRate(places[i * 2]!, places[i * 2 + 1]!);
    four.set([places[i * 2]!, places[i * 2 + 1]!, Number.isNaN(sr) ? NO_STORM : sr, 0], i * 4);
  }
  const placeTex = new DataTexture(four, width, height, RGBAFormat, FloatType);
  placeTex.magFilter = NearestFilter;
  placeTex.minFilter = NearestFilter;
  placeTex.generateMipmaps = false;
  placeTex.needsUpdate = true;
  const tables = program.load(pk, folds.a, folds.ages, placeTex);
  const rt = new RenderTarget(width, height, { type: FloatType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false });
  const scene = new Scene();
  const quad = new Mesh(new PlaneGeometry(2, 2), program.material);
  scene.add(quad);
  const cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  cam.position.z = 0.5;
  const was = renderer.getRenderTarget();
  const cleared = renderer.autoClear;
  const clearAlpha = renderer.getClearAlpha();
  const clearColour = renderer.getClearColor(new Color());
  // Each band is its own render pass. WebGPU clears the whole target at the start of a pass, scissor or not, so with
  // clearing left on every band wipes the ones before it and the places read (0, 0) (seen on AC-ProArt: a plain disc).
  renderer.autoClear = false;
  const gl = !!(renderer.backend as { isWebGLBackend?: boolean }).isWebGLBackend;
  const out: Float32Array[] = [];
  try {
    // An age is drawn in bands of rows, each waited on, so no one draw holds the device long enough to be lost (a
    // software device's watchdog takes the whole context with it).
    // Bands are sized by how long the last one held the card, so the page's own frames come between them (PRESS3).
    const most = Math.max(1, Math.floor((opts.bandPx ?? 65536) / width));
    let rows = Math.max(1, most >> 2);
    for (let k = 0; k < folds.ages.length; k++) {
      tables.age(k);
      renderer.setRenderTarget(rt);
      await renderer.compileAsync(scene, cam);
      // Cleared to alpha 0 before each age, so a band left undrawn shows (below) rather than keeping the last age's.
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, false, false);
      rt.scissorTest = true;
      for (let y = 0; y < height; ) {
        await opts.between?.();
        const t0 = performance.now();
        const n = Math.min(rows, height - y);
        rt.scissor.set(0, y, width, n);
        rt.viewport.set(0, 0, width, height);
        renderer.render(scene, cam);
        await renderer.readRenderTargetPixelsAsync(rt, 0, y, 1, 1);
        y += n;
        if (n === rows) rows = nextRows(rows, performance.now() - t0, most);
      }
      rt.scissorTest = false;
      let px = (await renderer.readRenderTargetPixelsAsync(rt, 0, 0, width, height)) as Float32Array;
      // Every place drawn writes alpha 1. A band the device skipped (a pipeline not ready, a lost pass) leaves 0, and
      // its places would all read (0, 0): a plain disc (seen once in five on AC-ProArt, 4 Dec). Drawn again whole once;
      // still short, the fold fails and the caller folds on the processor.
      const missed = (a: Float32Array) => {
        for (let i = 3; i < a.length; i += 4) if (a[i] !== 1) return true;
        return false;
      };
      if (missed(px)) {
        renderer.render(scene, cam);
        px = (await renderer.readRenderTargetPixelsAsync(rt, 0, 0, width, height)) as Float32Array;
        if (missed(px)) throw new Error("the GPU left places undrawn");
      }
      if (!gl) {
        out.push(Float32Array.from(px));
        continue;
      }
      const flipped = new Float32Array(px.length);
      const row = width * 4;
      for (let j = 0; j < height; j++) flipped.set(px.subarray((height - 1 - j) * row, (height - j) * row), j * row);
      out.push(flipped);
    }
    return out;
  } finally {
    renderer.autoClear = cleared;
    renderer.setClearColor(clearColour, clearAlpha);
    renderer.setRenderTarget(was);
    rt.dispose();
    placeTex.dispose();
    tables.dispose();
  }
}

/** The picture from the places of each age: Σ w_k face(place_k) + old share × mixed face at the oldest place. */
export function composeFolds(folds: Folds, face: TrueTexture, mixed: TrueTexture | null, places: Float32Array[], width: number, height: number): TrueTexture {
  return folds.drawFrom((k, i) => [places[k]![i * 4]!, places[k]![i * 4 + 1]!], face, mixed, width, height);
}
