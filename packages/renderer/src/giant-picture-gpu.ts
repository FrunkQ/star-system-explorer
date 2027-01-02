// A stirred giant's picture laid on the GPU from where each pixel's cloud is read (DL11): the folds' (stirred-folds.ts
// `drawFrom`) and the traced still's (stirred-still.ts `composeStill`), the same sums at every pixel. The places come from
// stirred-folds-gpu.ts and stirred-gpu.ts. Presentation only: the picture is read back for the views, never by the kernel.
// Textures are read inline by index, as those files do and for their reasons.
import { ClampToEdgeWrapping, DataTexture, FloatType, Mesh, MeshBasicNodeMaterial, NearestFilter, NoBlending, NoColorSpace, OrthographicCamera, PlaneGeometry, RedFormat, RenderTarget, RGBAFormat, RGFormat, Scene, UnsignedByteType, type WebGPURenderer } from "three/webgpu";
import { Fn, Loop, abs, clamp, exp2, float, floor, int, ivec2, log2, max, min, mix, mod, pow, round, screenCoordinate, select, texture, textureLoad, uniform, vec2, vec3, vec4 } from "three/tsl";
import { inSlices } from "../../ui-contract/src/index.ts";
import { OLD_TAPS, type Folds } from "./stirred-folds.ts";
import type { LevelSheet } from "./stirred-still.ts";
import { readsOf, type CarryTable } from "./stirred-carry.ts";
import type { TrueTexture } from "./true-look.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

function data(a: Float32Array | Uint8Array, width: number, height: number, format: typeof RedFormat | typeof RGFormat | typeof RGBAFormat): DataTexture {
  const t = new DataTexture(a, width, height, format, a instanceof Uint8Array ? UnsignedByteType : FloatType);
  t.colorSpace = NoColorSpace;
  t.magFilter = t.minFilter = NearestFilter;
  t.wrapS = t.wrapT = ClampToEdgeWrapping;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}
const at = (t: N, x: N, y: N): N => {
  const node = textureLoad(t, ivec2(int(x), int(y)));
  (node as unknown as { setupUV: (b: unknown, uv: N) => N }).setupUV = (_b, uv) => uv;
  return node;
};
const wrapped = (x: N, w: N): N => x.sub(floor(x.div(w)).mul(w));
/** A longitude, or a difference of two, in −180 to 180. */
const wrap = (l: N): N => l.sub(floor(l.add(180).div(360)).mul(360));
const linear = (c: N): N => select(c.lessThanEqual(0.04045), c.div(12.92), pow(max(c, 0).add(0.055).div(1.055), vec3(2.4)));
const encoded = (l: N): N => select(l.lessThanEqual(0.0031308), l.mul(12.92), pow(max(l, 0), vec3(1 / 2.4)).mul(1.055).sub(0.055));

/** The `w` × `h` picture whose corner is at texel `from` of `t`, at a place: bilinear, wrapped east-west, held at the poles. */
function picture(t: N, from: N, w: N, h: N, place: N, of: (c: N) => N = (c) => c): N {
  const x = wrap(place.y).add(180).div(360).mul(w).sub(0.5).toVar();
  const y = clamp(place.x.add(90).div(180).mul(h).sub(0.5), 0, h.sub(1)).toVar();
  const x0 = floor(x).toVar();
  const y0 = floor(y).toVar();
  const xa = from.x.add(wrapped(x0, w)).toVar();
  const xb = from.x.add(wrapped(x0.add(1), w)).toVar();
  const ya = from.y.add(y0).toVar();
  const yb = from.y.add(min(y0.add(1), h.sub(1))).toVar();
  const row = (yy: N): N => mix(of(at(t, xa, yy)), of(at(t, xb, yy)), x.sub(x0));
  return mix(row(ya), row(yb), y.sub(y0));
}

/**
 * A picture's mean over a pixel (stirred-folds.ts `oldTaps`): `read` at `OLD_TAPS` squared places, each between the
 * pixel's own read place and those of its neighbours on that side (its own again for one it cannot be read across to).
 */
function overPixel(own: N, west: N, east: N, south: N, north: N, read: (place: N) => N): N {
  const to = (p: N): N => vec2(p.x.sub(own.x), wrap(p.y.sub(own.y))).toVar();
  const [w, e, s, n] = [to(west.toVar()), to(east.toVar()), to(south.toVar()), to(north.toVar())];
  const sum = vec4(0).toVar();
  const taps = OLD_TAPS * OLD_TAPS;
  Loop({ start: int(0), end: int(taps), type: "int", condition: "<", name: "tap" } as N, ({ tap }: N) => {
    const k = float(tap);
    const v = floor(k.div(OLD_TAPS));
    const u = k.sub(v.mul(OLD_TAPS));
    const f = vec2(u, v).add(0.5).div(OLD_TAPS).sub(0.5).toVar();
    const q = own.xy.add(select(f.x.lessThan(0), w, e).mul(abs(f.x))).add(select(f.y.lessThan(0), s, n).mul(abs(f.y))).toVar();
    sum.addAssign(read(vec2(clamp(q.x, -90, 90), wrap(q.y)).toVar()));
  });
  return sum.div(taps);
}

type Tex = Record<"places" | "face" | "mixed" | "shares", DataTexture>;
/** One material, for every world: what changes is textures and numbers. `sum` is the picture at a pixel, 0 to 1. */
function program(sum: (p: { tex: Record<keyof Tex, N>; size: N; reads: N; top: N; here: N; share: (k: N) => N }) => N) {
  const blank = () => texture(data(new Float32Array(4), 1, 1, RGBAFormat));
  const tex = { places: blank(), face: blank(), mixed: blank(), shares: blank() };
  const size = uniform(vec2(1, 1) as N) as N;
  const reads = uniform(1, "int") as N;
  const top = uniform(vec2(1, 1) as N) as N;
  const m = new MeshBasicNodeMaterial();
  m.blending = NoBlending;
  m.depthTest = m.depthWrite = m.toneMapped = false;
  m.fragmentNode = Fn(() => {
    const here = floor(screenCoordinate.xy).toVar();
    return sum({ tex, size, reads, top, here, share: (k) => at(tex.shares, k, here.y).x });
  })();
  return { m, tex, size, reads, top };
}
type Program = ReturnType<typeof program>;

/** The folds: `face` holds four pictures one above another (the face, it without its storms, the mixed face, it without its storms), `places` an age above another. */
const foldsProgram = () =>
  program(({ tex, size, reads, here, share }) => {
    const acc = vec4(0).toVar();
    const place: N = vec4(0).toVar();
    const from = (old: 0 | 2): N => vec2(0, (select(place.z.greaterThan(0.5), float(old), float(old + 1)) as N).mul(size.y));
    const read = (old: 0 | 2): N => picture(tex.face, from(old), size.x, size.y, place, (c) => vec4(linear(c.xyz), c.w));
    Loop({ start: int(0), end: reads, type: "int", condition: "<" }, ({ i }: { i: N }) => {
      place.assign(at(tex.places, here.x, here.y.add(float(i).mul(size.y))));
      acc.addAssign(read(0).mul(share(i)));
    });
    // The old cloud over the whole pixel (stirred-folds.ts `oldTaps`); a storm's edge is not read across.
    const old = at(tex.places, here.x, here.y.add(float(reads.sub(1)).mul(size.y))).toVar();
    const by = (x: N, y: N): N => {
      const q = at(tex.places, wrapped(x, size.x), clamp(y, 0, size.y.sub(1)).add(float(reads.sub(1)).mul(size.y))).toVar();
      return select(q.z.greaterThan(0.5).equal(old.z.greaterThan(0.5)), q.xy, old.xy);
    };
    acc.addAssign(overPixel(old, by(here.x.sub(1), here.y), by(here.x.add(1), here.y), here.y.lessThan(0.5).select(old.xy, by(here.x, here.y.sub(1))), here.y.greaterThan(size.y.sub(1.5)).select(old.xy, by(here.x, here.y.add(1))), (q) => {
      place.assign(vec4(q, old.zw));
      return read(2);
    }).mul(share(reads)));
    return vec4(encoded(acc.xyz), acc.w);
  });

/** The still: `face` is the sheet of the face's levels, `places` holds each pixel's ages side by side. */
const stillProgram = () =>
  program(({ tex, size, reads, top, here, share }) => {
    const acc = vec4(0).toVar();
    const place = vec2(0).toVar();
    Loop({ start: int(0), end: reads, type: "int", condition: "<" }, ({ i }: { i: N }) => {
      const read = (x: N, y: N): N => at(tex.places, wrapped(x, size.x).mul(float(reads)).add(float(i)), y).xy;
      place.assign(read(here.x, here.y));
      // The pixel's footprint on the face, from the places either side (stirred-still.ts `slopes`, `footprintAt`).
      const up = min(here.y.add(1), size.y.sub(1)).toVar();
      const down = max(here.y.sub(1), 0).toVar();
      const across = (a: N, b: N, n: N): N => vec2(wrap(b.y.sub(a.y)).div(360).mul(size.x), b.x.sub(a.x).div(180).mul(size.y)).div(n);
      const e = across(read(here.x.sub(1), here.y), read(here.x.add(1), here.y), float(2)).toVar();
      const n = across(read(here.x, down), read(here.x, up), up.sub(down)).toVar();
      const level = min(log2(max(abs(e).add(abs(n)), vec2(1))), top).toVar();
      const l0 = floor(level).toVar();
      const l1 = min(l0.add(1), top).toVar();
      const f = level.sub(l0).toVar();
      const sample = (east: N, north: N): N => {
        const part = vec2(exp2(east), exp2(north));
        const s: N = round(size.div(part)).toVar();
        return picture(tex.face, round(size.mul(2).sub(size.mul(2).div(part))), s.x, s.y, place);
      };
      const row = (north: N): N => mix(sample(l0.x, north), sample(l1.x, north), f.x);
      acc.addAssign(mix(row(l0.y), row(l1.y), f.y).mul(share(i)));
    });
    // The old cloud over the whole pixel (stirred-folds.ts `oldTaps`).
    const oldAt = (x: N, y: N): N => at(tex.places, wrapped(x, size.x).mul(float(reads)).add(float(reads.sub(1))), y).xy;
    const own = oldAt(here.x, here.y).toVar();
    const old = overPixel(own, oldAt(here.x.sub(1), here.y), oldAt(here.x.add(1), here.y), here.y.lessThan(0.5).select(own, oldAt(here.x, max(here.y.sub(1), 0))), here.y.greaterThan(size.y.sub(1.5)).select(own, oldAt(here.x, min(here.y.add(1), size.y.sub(1)))), (q) => picture(tex.mixed, vec2(0), size.x, size.y, q));
    return acc.add(old.mul(share(reads)));
  });

const programs = new WeakMap<WebGPURenderer, { folds?: Program; still?: Program }>();

/** Draw a program over a `width` × `height` picture and read it back, row 0 at the south pole. */
async function draw(renderer: WebGPURenderer, p: Program, tex: Tex, width: number, height: number, reads: number, top: readonly [number, number]): Promise<Uint8Array> {
  for (const k of Object.keys(tex) as (keyof Tex)[]) p.tex[k].value = tex[k];
  p.size.value.set(width, height);
  p.reads.value = reads;
  p.top.value.set(...top);
  const rt = new RenderTarget(width, height, { type: UnsignedByteType, format: RGBAFormat, colorSpace: NoColorSpace, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false });
  const scene = new Scene();
  const quad = new Mesh(new PlaneGeometry(2, 2), p.m);
  scene.add(quad);
  const cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  cam.position.z = 0.5;
  const was = renderer.getRenderTarget();
  try {
    renderer.setRenderTarget(rt);
    await renderer.compileAsync(scene, cam);
    renderer.render(scene, cam);
    const px = (await renderer.readRenderTargetPixelsAsync(rt, 0, 0, width, height)) as Uint8Array;
    const out = new Uint8Array(width * height * 4);
    const row = width * 4;
    // A target reads back from the bottom row up on WebGL, while the shader counts rows from the top as WebGPU does.
    const gl = !!(renderer.backend as { isWebGLBackend?: boolean }).isWebGLBackend;
    for (let j = 0; j < height; j++) out.set(px.subarray((gl ? height - 1 - j : j) * row, (gl ? height - j : j + 1) * row), j * row);
    // A giant's face is opaque: a pixel with no cover is one the device never drew.
    for (let i = 3; i < out.length; i += 4) if (out[i] === 0) throw new Error("the GPU left the picture undrawn");
    return out;
  } finally {
    renderer.setRenderTarget(was);
    quad.geometry.dispose();
    rt.dispose();
    for (const t of Object.values(tex)) t.dispose();
  }
}
const ownPrograms = (r: WebGPURenderer) => programs.get(r) ?? (programs.set(r, {}), programs.get(r)!);

/** `Folds.drawFrom` on the GPU, from the places `foldOnGpu` gives for each age. */
export async function foldsPicture(renderer: WebGPURenderer, folds: Folds, face: TrueTexture, mixed: TrueTexture | null, places: Float32Array[]): Promise<TrueTexture> {
  const { width, height } = face;
  if (mixed && (mixed.width !== width || mixed.height !== height)) throw new Error("the mixed face is another size");
  const four = new Uint8Array(width * height * 16);
  (await inSlices(folds.pictures(face, mixed))).forEach((f, k) => four.set(f.data, k * width * height * 4));
  const all = new Float32Array(width * height * 4 * places.length);
  places.forEach((a, k) => all.set(a, k * width * height * 4));
  const row = [...folds.weights, folds.oldWeight];
  const shares = Float32Array.from({ length: row.length * height }, (_, i) => row[i % row.length]!);
  const tex = { places: data(all, width, height * places.length, RGBAFormat), face: data(four, width, height * 4, RGBAFormat), mixed: data(new Uint8Array(4), 1, 1, RGBAFormat), shares: data(shares, row.length, height, RedFormat) };
  const px = await draw(renderer, (ownPrograms(renderer).folds ??= foldsProgram()), tex, width, height, places.length, [1, 1]);
  const sum = [0, 0, 0];
  let mw = 0;
  for (let y = 0; y < height; y++) {
    const cw = Math.cos((Math.PI * (y + 0.5)) / height - Math.PI / 2);
    for (let i = y * width * 4; i < (y + 1) * width * 4; i += 4) for (let c = 0; c < 3; c++) sum[c]! += cw * px[i + c]!;
    mw += cw * width;
  }
  return { width, height, data: px, mean: [sum[0]! / mw, sum[1]! / mw, sum[2]! / mw] };
}

/** `composeStill` on the GPU, from the places `carryOnGpu` gives and the face's levels on one sheet (`levelSheet`). */
export async function stillPicture(renderer: WebGPURenderer, face: TrueTexture, t: CarryTable, read: Float32Array, sheet: LevelSheet, mixed: TrueTexture = face): Promise<TrueTexture> {
  const { width, height } = face;
  const reads = readsOf(t, 0).ages.length;
  const shares = new Float32Array((reads + 1) * height);
  for (let j = 0; j < height; j++) {
    const r = readsOf(t, ((j + 0.5) / height) * 180 - 90);
    shares.set([...r.weights, r.old], j * (reads + 1));
  }
  const tex = { places: data(read, width * reads, height, RGFormat), face: data(sheet.data, 2 * width, 2 * height, RGBAFormat), mixed: data(mixed.data, mixed.width, mixed.height, RGBAFormat), shares: data(shares, reads + 1, height, RedFormat) };
  const px = await draw(renderer, (ownPrograms(renderer).still ??= stillProgram()), tex, width, height, reads, sheet.top);
  // Stirring moves the colours and makes none, so the disc's mean colour is the face's own.
  return { width, height, data: px, mean: [...face.mean] };
}
