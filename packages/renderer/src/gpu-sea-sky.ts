// The night sky as water mirrors it: what lies beyond the air over the site (the stars, the band, the nebulae, a dying
// star's shell, the aurora) drawn once a frame into one small picture of the upper sky, which every pixel of water then
// reads a few times where its waves would throw the eye. The aurora is a walk of ninety-six steps a look, far too dear
// for each pixel of a sea, and rough water shows nothing finer than this picture anyway: the kernel's calmest sea still
// spreads a star over some three degrees. Moons, planets and other stars of the system are not in it: each is a light of
// its own with its own glint (sea.ts `seaGlint`), so they stay as sharp as the waves leave them.
import { DataTexture, DataUtils, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, LinearSRGBColorSpace, NoBlending, NoToneMapping, RGBAFormat, RenderTarget, RepeatWrapping } from "three";
import { MeshBasicNodeMaterial, QuadMesh, type Node, type WebGPURenderer } from "three/webgpu";
import { Fn, If, atan, clamp, cos, float, fract, log2, max, min, sin, sqrt, texture, uniform, uv, vec2, vec3, vec4 } from "three/tsl";
import { buildsOf } from "./stage/builds.ts";

type F = Node<"float">;
type V3 = Node<"vec3">;

/** Its size: once round the horizon, and up from it by the square root of a look's sine, so most of its rows lie low, where water seen along itself looks. */
export const SEA_SKY = [256, 64] as const;
/** Looks each pixel of water takes, across this many standard deviations of its slopes each way. */
const LOOKS = 6;
const ACROSS = 1.6;
/** The most of its halvings read: coarser, the horizon would mix with the top of the sky. */
const COARSEST = 4;

/** What a light `x` texels off the middle one of three gives each of them (a quadratic spline): a smooth hump, so no star is a square. */
const bell = (x: number): [number, number, number] => [0.5 * (0.5 - x) ** 2, 0.75 - x * x, 0.5 * (0.5 + x) ** 2];

/**
 * Stars as the picture holds them: each star's light shared smoothly between the nine texels round it, over the sky each covers.
 * `skip`: lights drawn on their own, whose stars are left out. Values over `peak`, which half floats can hold.
 */
export function starsInSeaSky(stars: { dirs: ArrayLike<number>; light: ArrayLike<number> }, skip: readonly (readonly number[])[] = []): { data: Float32Array; peak: number } {
  const [W, H] = SEA_SKY;
  const data = new Float32Array(W * H * 4);
  for (let i = 0; i + 2 < stars.dirs.length; i += 3) {
    const [x, y, z] = [stars.dirs[i]!, stars.dirs[i + 1]!, stars.dirs[i + 2]!];
    if (!(z > 0) || skip.some((s) => s[0]! * x + s[1]! * y + s[2]! * z > 1 - 1e-7)) continue;
    const u = ((((Math.atan2(y, x) / (2 * Math.PI)) % 1) + 1) % 1) * W - 0.5;
    const v = Math.sqrt(z) * H - 0.5;
    const [u0, v0] = [Math.round(u), Math.round(v)];
    const [us, vs] = [bell(u - u0), bell(v - v0)];
    for (let b = 0; b < 3; b++)
      for (let a = 0; a < 3; a++) {
        const row = Math.max(0, Math.min(H - 1, v0 + b - 1));
        const share = us[a]! * vs[b]!;
        // The sky in a texel: dz dφ, with z = v².
        const sr = ((2 * (row + 0.5)) / (H * H)) * ((2 * Math.PI) / W);
        const o = (row * W + ((u0 + a - 1 + W) % W)) * 4;
        for (let c = 0; c < 3; c++) data[o + c] = data[o + c]! + (stars.light[i + c]! * share) / sr;
      }
  }
  let peak = 0;
  for (let i = 0; i < data.length; i++) peak = Math.max(peak, data[i]!);
  if (peak > 0) for (let i = 0; i < data.length; i++) data[i] = data[i]! / peak;
  return { data, peak };
}

/** A light or a length to the nearest tenth of itself, as a whole number, for a key. */
export const nearly = (x: number): number => (x > 0 ? Math.round(Math.log(x) * 10) : -1e6);

export interface SeaSkyFrame {
  /** Whether anything of the night sky can show on water now; false draws nothing and costs nothing. */
  on: boolean;
  exposure: number;
  /** What its picture is of besides the stars, as text: while it stays the same the last picture is kept. Absent: drawn every time. */
  of?: string | undefined;
  /** The stars over the site, by key; `lift` as the sky draws them. */
  stars?: { key: string; dirs: Float32Array; light: Float32Array } | undefined;
  lift: number;
  skip: readonly (readonly number[])[];
  /** The aurora's light along a look, once there is one. */
  aurora: ((d: V3, turn: F) => V3) | null;
}

export interface SeaSky {
  /** Draw it for this frame. False: its shaders are still being built, and water shows none of it until they are. */
  draw(renderer: WebGPURenderer, f: SeaSkyFrame): boolean;
  /**
   * The mean of it that water of normal `n` mirrors toward an eye looking along `view`, its undrawn waves of mean square slope
   * `s2`; `mirrors` is the liquid's reflectance at a cosine. For use inside an `Fn`.
   */
  mirrored(view: V3, n: V3, s2: F, mirrors: (c: F) => F): V3;
  uOn: F;
  dispose(): void;
}

/** `beyond(d)`: the band, the nebulae and the like through the clear air; `clear(d)`: what that air lets through. */
export function createSeaSky(beyond: (d: V3) => V3, clear: (d: V3) => V3): SeaSky {
  const [W, H] = SEA_SKY;
  const rt = new RenderTarget(W, H, { type: HalfFloatType, format: RGBAFormat, depthBuffer: false, generateMipmaps: true, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, wrapS: RepeatWrapping });
  // Kept as the picture will show it, and given back as light: unlifted, a night sky is under a half float's least step.
  const uExp = uniform(1);
  const uOn = uniform(0);
  const uStars = uniform(0);
  const uAurora = uniform(0);
  const blank = () => {
    const t = new DataTexture(new Uint16Array(W * H * 4), W, H, RGBAFormat, HalfFloatType);
    t.magFilter = t.minFilter = LinearFilter;
    t.wrapS = RepeatWrapping;
    t.needsUpdate = true;
    return t;
  };
  const starTex = blank();
  const starNode = texture(starTex);
  let drawnOf: string | null = null;
  let starKey = "";
  const paint = (aurora: SeaSkyFrame["aurora"]) => {
    const mat = new MeshBasicNodeMaterial();
    mat.blending = NoBlending;
    mat.depthTest = mat.depthWrite = false;
    mat.colorNode = Fn(() => {
      const at = uv().toVar();
      const turn = at.x.mul(2 * Math.PI).toVar();
      const z = at.y.mul(at.y).toVar();
      const flat = sqrt(max(float(1).sub(z.mul(z)), 0));
      const d = vec3(cos(turn).mul(flat), sin(turn).mul(flat), z).toVar();
      const c: V3 = beyond(d).add(starNode.sample(at).level(float(0)).xyz.mul(uStars).mul(clear(d)));
      if (!aurora) return vec4(min(c.mul(uExp), vec3(6e4)), 1);
      const all = c.toVar();
      If(uAurora.greaterThan(0), () => all.addAssign(aurora(d, float((2 * Math.PI) / W))));
      return vec4(min(all.mul(uExp), vec3(6e4)), 1);
    })();
    return mat;
  };
  let withAurora = false;
  let quad = new QuadMesh(paint(null));
  let builtFor: unknown = null;
  const seen = texture(rt.texture);
  const mirrored: SeaSky["mirrored"] = (view, n, s2, mirrors) => {
    const sd = sqrt(s2.mul(0.5)).toVar();
    const along = vec2(view.x, view.y).div(max(sqrt(view.x.mul(view.x).add(view.y.mul(view.y))), 1e-4)).toVar();
    // Waves tipped sideways throw a look along the water hardly aside, and one straight down by twice their tilt.
    const aside = sd.mul(2).mul(max(view.z.negate(), sd));
    const level = clamp(log2(max(aside.mul(W / (2 * Math.PI)), 1)).add(1), 1, COARSEST).toVar();
    let sum: V3 = vec3(0, 0, 0);
    let all: F = float(1e-5);
    for (let i = 0; i < LOOKS; i++) {
      const t = ACROSS * ((2 * (i + 0.5)) / LOOKS - 1);
      const tip = sd.mul(t);
      const m = vec3(n.x.sub(along.x.mul(tip)), n.y.sub(along.y.mul(tip)), n.z).normalize().toVar();
      const faces = max(view.dot(m).negate(), 0).toVar();
      // A slope counts by how much of it the eye sees, and by how much it mirrors.
      const w = faces.mul(mirrors(faces)).mul(Math.exp((-t * t) / 2)).toVar();
      const r = view.add(m.mul(faces.mul(2))).normalize().toVar();
      // Thrown under level it meets the next wave, and goes up from there much as it came.
      const at = vec2(fract(atan(r.y, r.x).div(2 * Math.PI)), sqrt(clamp(r.z.abs(), 1e-4, 1)));
      sum = sum.add(seen.sample(at).level(level).xyz.mul(w));
      all = all.add(w);
    }
    return sum.div(all).div(uExp);
  };
  return {
    uOn,
    mirrored,
    draw(renderer, f) {
      uOn.value = 0;
      if (!f.on) return true;
      if (!!f.aurora && !withAurora) {
        withAurora = true;
        (quad.material as MeshBasicNodeMaterial).dispose();
        quad = new QuadMesh(paint(f.aurora));
      }
      const key = f.stars ? `${f.stars.key}|${f.skip.map((s) => s.map((x) => Math.round(x * 1e4))).join(";")}` : "";
      if (key !== starKey) {
        starKey = key;
        const s = f.stars ? starsInSeaSky(f.stars, f.skip) : null;
        const to = starTex.image.data as unknown as Uint16Array;
        for (let i = 0; i < to.length; i++) to[i] = s ? DataUtils.toHalfFloat(s.data[i]!) : 0;
        starTex.userData.peak = s?.peak ?? 0;
        starTex.needsUpdate = true;
      }
      // The same sky still: the last picture of it does. It is kept with the exposure it was drawn at, which only has to
      // be near enough for half floats to hold both.
      const of = f.of === undefined ? null : `${f.of}|${key}|${!!f.aurora}|${nearly(f.lift)}`;
      const near = f.exposure / uExp.value;
      if (of !== null && of === drawnOf && builtFor === quad && near > 0.5 && near < 2) {
        uOn.value = 1;
        return true;
      }
      uStars.value = (starTex.userData.peak ?? 0) * f.lift;
      uExp.value = f.exposure;
      uAurora.value = f.aurora ? 1 : 0;
      const was = renderer.getRenderTarget();
      const [tone, space] = [renderer.toneMapping, renderer.outputColorSpace];
      renderer.toneMapping = NoToneMapping;
      renderer.outputColorSpace = LinearSRGBColorSpace;
      renderer.setRenderTarget(rt);
      const builds = buildsOf(renderer);
      // Once built it is drawn in line: nothing is left to build.
      const first = builtFor !== quad;
      if (first) builds.begin();
      quad.render(renderer);
      const ready = !first || builds.end().size === 0;
      if (ready) builtFor = quad;
      drawnOf = ready ? of : null;
      renderer.setRenderTarget(was);
      renderer.toneMapping = tone;
      renderer.outputColorSpace = space;
      uOn.value = ready ? 1 : 0;
      return ready;
    },
    dispose() {
      (quad.material as MeshBasicNodeMaterial).dispose();
      rt.dispose();
      starTex.dispose();
    },
  };
}
