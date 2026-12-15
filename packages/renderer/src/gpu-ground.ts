// The baked ground on the GPU (GU2, design SSE4-ground-up-close-design.md section 3.2): one small grid, stored once,
// drawn again for every level of the clipmap (ground-clipmap.ts) and lifted by that level's heights in the vertex
// stage. The grid IS the tessellation, finest under the eye: no tessellation stage is needed (WebGPU has none), and
// the triangles cost no memory of their own. One TSL source: WGSL on WebGPU, GLSL on WebGL2.
//
// Per level, the vertex stage:
// - reads its height (one 32-bit float per node, minus a base per level, from one array texture of all levels);
// - places the node in the eye's frame by the level's second-order expansion (ground-clipmap.ts `levelPlace`), with
//   the world's curve, so the GPU only sees numbers within the patch (rendering rule 3);
// - near its outer edge, eases toward the parent's ground (geometry clipmaps, Losasso and Hoppe 2004), so the levels
//   meet without cracks;
// - inside the finer level's square, collapses to one point (no triangles) and the fragments left are discarded;
// - marches toward the sun over this and coarser levels for the ground's own horizon (soft shadow with the edge
//   softness of this star's disc), and round four ways for how much sky a point sees.
// Light and air are the surface view's own (gpu-surface.ts passes them in), so the ground is lit like everything else.
import { AdditiveBlending, NormalBlending, BufferAttribute, BufferGeometry, ClampToEdgeWrapping, DataArrayTexture, DataTexture, DataUtils, FloatType, Group, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Mesh, NearestFilter, RedFormat, RepeatWrapping, RGBAFormat, UnsignedByteType, Vector2, Vector3, Vector4 } from "three";
import type { WireLook } from "./wire-look.ts";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { Discard, Fn, If, Loop, abs, acos, uniformArray, atan, asin, attribute, clamp, cos, cross, dFdx, dFdy, dot, exp, exp2, float, floor, fract, fwidth, int, ivec2, length, log2, max, min, mix, normalize, positionWorld, pow, reflect, select, sin, smoothstep, sqrt, tan, texture, textureLoad, uniform, varyingProperty, vec2, vec3, vec4 } from "three/tsl";
import { FADE_TEXELS, HORIZON_SIZE, KIT_SIZE, KitMaker, kitHas, kitHorizon, kitPicture, LS_REFERENCE, reflectanceTable, STRUCTURE, STRUCTURES, TALUS } from "./ground-materials.ts";
import { finestFor, GROUND_MARCH, levelPlace, type GroundClipmap } from "./ground-clipmap.ts";
import { createRocksGpu } from "./gpu-rocks.ts";
import { createStandingGpu, type StandingMesh } from "./gpu-standing.ts";
import { holesNear } from "./ground-solids.ts";

/** Most holes (ground-solids.ts) cut in one frame, nearest the eye first. */
export const MAX_GROUND_HOLES = 48;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/**
 * Ground steeper than this (the up part of its normal, cos 53 degrees: a picture projected from above is stretched
 * 1.7 times down it there) takes its material pictures on the wall itself (fudge register, "Walls take their pictures
 * along and up them").
 */
export const WALL_NZ = 0.6;
/** Below this |n.z| (and above WALL_NZ) ground is a talus slope: rubble from the face shows through. */
export const TALUS_NZ = 0.85;
const TALUS_KIND = STRUCTURE[TALUS]!;
/** Anisotropic filtering of the kit's pictures on a real GPU (WebGPU; the device's own cap applies). Software WebGL2 (CI, headless) draws with none: there it slowed frames past the tests' waits. */
export const KIT_ANISOTROPY = 8;
/** How far the patchy brightness between kernel samples swings either way (a share of the reflectance). */
const MID_VARY = 0.25;
/**
 * Where loose snow, frost or dust lying on the ground slides off first: a drawn face steeper than 40 degrees starts to
 * rank above the flats, one steeper than 60 degrees ranks highest, by STEEP_RANK of the picture's height range (snow
 * rarely holds past 50 to 60 degrees: McClung and Schaerer, The Avalanche Handbook, 2006). Where the overlay lies is
 * presentation; how much of the sample it hides stays the kernel's share. Fudge row gu4-steep-sheds-first.
 */
const STEEP_HOLD_NZ = 0.766;
const STEEP_BARE_NZ = 0.5;
const STEEP_RANK = 0.3;
/** Hex cells a picture repeat across (hex tiling): about one and a half cells to a repeat. */
const HEX_SCALE = 1.5;

/** Texels of parameters per level (RGBA floats). */
const PARAMS = 9;

/** The light and air the ground is drawn in (from the surface view, so it matches the rest of the picture). */
export interface GroundLight {
  /** Light reflected by a surface of reflectance `alb` and normal `n` at camera-relative `p`, its sun share `shadow` and sky share `sky` (radiance, before the air). */
  lit(alb: N, n: N, p: N, shadow: N, sky: N): N;
  /** The colour seen: `c` at camera-relative `p` through the air, exposed (vec3). */
  seen(c: N, p: N): N;
  /** The ink of the diagram looks (vec3). */
  ink: N;
  /**
   * The share of the sun's disc not hidden by casters at camera-relative `p` (rocks, the lander, built things, cave
   * roofs; the one lighting system's shadow map, LT2), 0 to 1. It multiplies the direct sun after the land's own horizon
   * and the ground's roughness shadowing. Absent: 1.
   */
  sunVis?(p: N, n: N): N;
  /** Light bounced onto `p` from sunlit ground and cliffs round it (LT2), irradiance in the sky light's units, reflected as albedo / π. Absent: none. */
  bounce?(p: N, n: N): N;
}

/** The direct sun's share at `p` once the one lighting system's casters are counted (1 until it feeds them). */
export const sunVisOf = (light: GroundLight, p: N, n: N): N => (light.sunVis ? light.sunVis(p, n) : float(1));
/** Bounced light reflected by reflectance `alb` at `p` (vec3; nothing until the one lighting system feeds it). */
export const bounceOf = (light: GroundLight, alb: N, p: N, n: N): N => (light.bounce ? alb.mul(light.bounce(p, n)).mul(1 / Math.PI) : vec3(0, 0, 0));


export interface GroundFrame {
  look: "true" | "3d" | "wireframe";
  /** Wireframe's look (WF1): Vector adds the lines as light; the others draw them plain. */
  wire?: WireLook;
  /** The eye in the site's frame, m. */
  eye: [number, number, number];
  /** Toward the sun, unit, site frame. */
  sun: [number, number, number];
  /** The star's angular radius, radians. */
  sun_radius: number;
  radius_m: number;
}

export interface GroundGpu {
  readonly group: Group;
  /** What on the ground casts the sun's shadow (gpu-shadow.ts): the rocks drawn as shapes. */
  readonly casters: Group;
  /** Re-centre on the eye, bake what is new (a whole new level only while under `budget` nodes this frame; at least one), upload what changed. */
  place(c: GroundClipmap, f: GroundFrame, budget?: number): { finest: number; drawn: number; triangles: number; baked: number; rocks: number; busy: boolean; standing: number };
  /** The standing rock to draw in the ground's material (ground-standing.ts; null: none). */
  setStanding(m: StandingMesh | null): void;
  dispose(): void;
}

export function createGroundGpu(n: number, levels: number, light: GroundLight, march: { sun: number; sky: number; rocks?: number } = GROUND_MARCH.ultra, anisotropy = 1): GroundGpu {
  const group = new Group();
  group.frustumCulled = false;

  // One grid: node numbers (i, j) as floats; quads split along the anti-diagonal, as surface-patch.ts groundMesh.
  const grid = new Float32Array(n * n * 2);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) ((grid[(j * n + i) * 2] = i), (grid[(j * n + i) * 2 + 1] = j));
  const idx = new Uint32Array((n - 1) * (n - 1) * 6);
  let q = 0;
  for (let j = 0; j < n - 1; j++)
    for (let i = 0; i < n - 1; i++) {
      const a = j * n + i;
      idx.set([a, a + 1, a + n, a + 1, a + n + 1, a + n], q);
      q += 6;
    }
  const geom = new BufferGeometry();
  geom.setAttribute("grid", new BufferAttribute(grid, 2));
  // three.js wants a position attribute to size the draw; the vertex stage ignores it.
  geom.setAttribute("position", new BufferAttribute(new Float32Array(n * n * 3), 3));
  geom.setIndex(new BufferAttribute(idx, 1));

  // Heights of every level (one layer each), the level-0 look (linear reflectance and a wet flag), and the levels' places.
  const heights = new DataArrayTexture(new Float32Array(n * n * levels), n, n, levels);
  heights.format = RedFormat;
  heights.type = FloatType;
  heights.minFilter = heights.magFilter = NearestFilter;
  heights.wrapS = heights.wrapT = ClampToEdgeWrapping;
  heights.needsUpdate = true;
  const lookData = new Uint16Array(n * n * 4);
  const look = new DataTexture(lookData, n, n, RGBAFormat, HalfFloatType);
  look.minFilter = look.magFilter = LinearFilter;
  look.wrapS = look.wrapT = RepeatWrapping;
  look.needsUpdate = true;
  // The bare ground under part-lying snow and the share it hides (ground-clipmap.ts `under`), and the world's snow.
  const underData = new Uint16Array(n * n * 4);
  const underTex = new DataTexture(underData, n, n, RGBAFormat, HalfFloatType);
  underTex.minFilter = underTex.magFilter = LinearFilter;
  underTex.wrapS = underTex.wrapT = RepeatWrapping;
  underTex.needsUpdate = true;
  const uSnowLook = uniform(new Vector3(1, 1, 1));
  const paramData = new Float32Array(PARAMS * levels * 4);
  const params = new DataTexture(paramData, PARAMS, levels, RGBAFormat, FloatType);
  params.minFilter = params.magFilter = NearestFilter;
  params.needsUpdate = true;

  // GU4: the ground recipe per level-0 node (two RGBA bytes, nearest: structure numbers do not blend), the structure
  // kit (one picture a layer, made a few rows a frame), and each structure's reflectance numbers.
  const rec0Data = new Uint8Array(n * n * 4);
  const rec1Data = new Uint8Array(n * n * 4);
  const recipeTex = (d: Uint8Array) => {
    const t = new DataTexture(d, n, n, RGBAFormat, UnsignedByteType);
    t.minFilter = t.magFilter = NearestFilter;
    t.wrapS = t.wrapT = RepeatWrapping;
    t.needsUpdate = true;
    return t;
  };
  const rec0 = recipeTex(rec0Data);
  const rec1 = recipeTex(rec1Data);
  const kinds = STRUCTURES.length;
  const kitData = new Uint8Array(KIT_SIZE * KIT_SIZE * kinds * 4);
  // Until a picture is made its layer is flat: middle rank, no slope, open to the sky.
  for (let q = 0; q < kitData.length; q += 4) kitData.set([128, 128, 128, 255], q);
  const kitTex = new DataArrayTexture(kitData, KIT_SIZE, KIT_SIZE, kinds);
  kitTex.format = RGBAFormat;
  kitTex.type = UnsignedByteType;
  // Mipmapped, so a picture read far past one texel a pixel averages instead of shimmering (the near read then fades
  // by its footprint at FADE_TEXELS, not at the kit's own size: a sharper kit is sharper near, not shorter-reaching).
  kitTex.magFilter = LinearFilter;
  kitTex.minFilter = LinearMipmapLinearFilter;
  kitTex.generateMipmaps = true;
  // Anisotropic: a wall or ground seen at a slant keeps its sharpness along the slant instead of taking the blurrier
  // mip of its long axis (a steep face's beds and cracks went soft and faintly patterned with mipmaps alone).
  kitTex.anisotropy = anisotropy;
  kitTex.wrapS = kitTex.wrapT = RepeatWrapping;
  kitTex.needsUpdate = true;
  // Each structure's horizons (ground-materials.ts horizonOf: eight directions in two layers); until made, none (0).
  const hzData = new Uint8Array(HORIZON_SIZE * HORIZON_SIZE * kinds * 8);
  const hzTex = new DataArrayTexture(hzData, HORIZON_SIZE, HORIZON_SIZE, kinds * 2);
  hzTex.format = RGBAFormat;
  hzTex.type = UnsignedByteType;
  hzTex.magFilter = LinearFilter;
  hzTex.minFilter = LinearMipmapLinearFilter;
  hzTex.generateMipmaps = true;
  hzTex.anisotropy = anisotropy;
  hzTex.wrapS = hzTex.wrapT = RepeatWrapping;
  hzTex.needsUpdate = true;
  const kitIn = new Set<number>();
  const putKit = (k: number) => {
    kitData.set(kitPicture(k), k * KIT_SIZE * KIT_SIZE * 4);
    const hz = kitHorizon(k);
    if (hz) {
      hzData.set(hz, k * HORIZON_SIZE * HORIZON_SIZE * 8);
      hzTex.addLayerUpdate(2 * k);
      hzTex.addLayerUpdate(2 * k + 1);
      hzTex.needsUpdate = true;
    }
    kitTex.addLayerUpdate(k);
    kitTex.needsUpdate = true;
    kitIn.add(k);
  };
  const maker = new KitMaker();
  // The dust picture is also the noise that softens where one sample's recipe gives way to the next: made first.
  maker.want([0]);
  const reflTex = new DataTexture(reflectanceTable(), kinds * 3, 1, RGBAFormat, FloatType);
  reflTex.minFilter = reflTex.magFilter = NearestFilter;
  reflTex.needsUpdate = true;

  const uEyeXY = uniform(new Vector2(0, 0));
  /** The eye's height in the site's frame, m (a wall's pictures are fixed to the place, not to the eye). */
  const uEyeZ = uniform(0);
  const uR = uniform(1);
  const uSun = uniform(new Vector3(0, 0, 1));
  const uSunR = uniform(0.0047);
  // The holes true 3D pieces make in the ground (ground-solids.ts): a = (ax, ay, bx, by), b = (half-width, disc).
  const uHoleA = uniformArray(Array.from({ length: MAX_GROUND_HOLES }, () => new Vector4()), "vec4");
  const uHoleB = uniformArray(Array.from({ length: MAX_GROUND_HOLES }, () => new Vector4()), "vec4");
  const uHoles = uniform(0, "int");
  // Where any hole touches: a coarse mask over the box round all the holes (a texel is set where a hole comes within
  // it), so a pixel tests the holes only where one may be. Holes are few and narrow; testing every one on every pixel
  // cut a software GPU's frame rate by a third.
  const uHoleBox = uniform(new Vector4(0, 0, -1, -1));
  const maskData = new Uint8Array(HOLE_MASK * HOLE_MASK * 4);
  const holeMask = new DataTexture(maskData, HOLE_MASK, HOLE_MASK, RGBAFormat);
  holeMask.minFilter = holeMask.magFilter = NearestFilter;
  holeMask.wrapS = holeMask.wrapT = ClampToEdgeWrapping;
  holeMask.needsUpdate = true;
  let maskKey = "";
  /**
   * The one reflectance model (ground-materials.ts sunRatio): the sun's light off reflectance `alb` with structure
   * `kind`'s numbers at normal `nrm`, camera-relative point `p` — Lommel-Seeliger for the dusty share, the opposition
   * surge, a gloss lobe — ready for `light.lit` as the sun's part. The ground and the rocks on it both use it.
   */
  /** Hapke's macroscopic roughness as ground-materials.ts `hapkeRoughness` works it: vec3(μ0e, μe, S). */
  const hapke = (m0: N, m: N, cp: N, tt: N): N => {
    const t = max(tt, float(1e-4));
    const c0 = clamp(m0, float(1e-4), float(1));
    const c = clamp(m, float(1e-4), float(1));
    const si = sqrt(float(1).sub(c0.mul(c0)));
    const se = sqrt(float(1).sub(c.mul(c)));
    const cot = float(1).div(t);
    const chi = float(1).div(sqrt(float(1).add(t.mul(t).mul(Math.PI))));
    const cotI = c0.div(max(si, float(1e-6)));
    const cotE = c.div(max(se, float(1e-6)));
    const E1 = (cx: N): N => exp(cot.mul(cx).mul(-2 / Math.PI));
    const E2 = (cx: N): N => exp(cot.mul(cot).mul(cx).mul(cx).mul(-1 / Math.PI));
    const eta = (cs: N, sn: N, cx: N): N => chi.mul(cs.add(sn.mul(t).mul(E2(cx).div(float(2).sub(E1(cx))))));
    const psi = acos(cp);
    const sin2 = float(1).sub(cp).mul(0.5);
    const f = exp(tan(min(psi, float(Math.PI - 1e-3)).mul(0.5)).mul(-2));
    const etaI = eta(c0, si, cotI);
    const etaE = eta(c, se, cotE);
    const share = psi.div(Math.PI);
    // The sun higher than the eye's line (i <= e), and the other way.
    const dA = float(2).sub(E1(cotE)).sub(share.mul(E1(cotI)));
    const m0A = chi.mul(c0.add(si.mul(t).mul(cp.mul(E2(cotE)).add(sin2.mul(E2(cotI))).div(dA))));
    const mA = chi.mul(c.add(se.mul(t).mul(E2(cotE).sub(sin2.mul(E2(cotI))).div(dA))));
    const sA = mA.div(etaE).mul(c0.div(etaI)).mul(chi).div(float(1).sub(f).add(f.mul(chi).mul(c0.div(etaI))));
    const dB = float(2).sub(E1(cotI)).sub(share.mul(E1(cotE)));
    const m0B = chi.mul(c0.add(si.mul(t).mul(E2(cotI).sub(sin2.mul(E2(cotE))).div(dB))));
    const mB = chi.mul(c.add(se.mul(t).mul(cp.mul(E2(cotI)).add(sin2.mul(E2(cotE))).div(dB))));
    const sB = mB.div(etaE).mul(c0.div(etaI)).mul(chi).div(float(1).sub(f).add(f.mul(chi).mul(c.div(etaE))));
    const a: N = c0.greaterThanEqual(c);
    const pick = (x: N, y: N): N => select(a, x, y);
    return vec3(max(pick(m0A, m0B), float(0)), max(pick(mA, mB), float(1e-4)), clamp(pick(sA, sB), float(0), float(1)));
  };
  const sunReflect = (kind: N, alb: N, nrm: N, p: N): N => {
    const rp = textureLoad(reflTex, ivec2(kind.mul(3), int(0)));
    const rq = textureLoad(reflTex, ivec2(kind.mul(3).add(1), int(0)));
    const V = normalize(p.negate());
    const mu0 = max(dot(nrm, uSun), float(0));
    const mu = max(dot(nrm, V), float(1e-3));
    const cosg = clamp(dot(uSun, V), float(-0.999), float(1));
    const tanHalf = sqrt(float(1).sub(cosg).div(float(1).add(cosg)));
    const surge = float(1).add(rp.x.div(float(1).add(tanHalf.div(max(rp.y, float(1e-3)))))).div(max(rq.x, float(1e-3)));
    // Roughness finer than drawn (ground-materials.ts hapkeRoughness, Hapke 1984): the facets' own cosines and their
    // shadowing, so rough ground darkens under a low sun as the Moon's and Mars's do; divided by the same at the
    // reference geometry, where the ground is the kernel's reflectance.
    const lp = uSun.sub(nrm.mul(mu0));
    const vp = V.sub(nrm.mul(mu));
    const cpsi = clamp(dot(lp, vp).div(max(length(lp).mul(length(vp)), float(1e-6))), float(-1), float(1));
    const hk = hapke(mu0, mu, cpsi, rq.y);
    const dusty = float(1).sub(rp.z).add(rp.z.mul(float(LS_REFERENCE).div(max(hk.x.add(hk.y), float(1e-4)))))
      .mul(hk.z.mul(hk.x).div(max(mu0, float(1e-3))))
      .div(max(rq.z, float(1e-3)));
    // Gloss: a white lobe round the mirror direction (normalised Phong, exponent 40), its whole a few per cent.
    const lobe = pow(max(dot(reflect(V.negate(), nrm), uSun), float(0)), 40).mul(21);
    const spec = rp.w.mul(0.04).mul(lobe).div(max(mu0, float(0.05)));
    return alb.mul(dusty.mul(surge)).add(vec3(spec));
  };
  // Rocks near the eye as shapes (GU5), on the tiers that draw them; farther and smaller ones are in the heights.
  const rocks = createRocksGpu(light, march.rocks ?? 0, sunReflect);
  group.add(rocks.group);
  // The structure kit's reads, shared by the ground and the standing rock (gpu-standing.ts) so both draw one material.
  const kit = (uv: N, layer: N): N => texture(kitTex, uv).depth(layer);
  // Hex tiling (Mikkelsen 2022, "Practical real-time hex-tiling", JCGT 11(2); MIT): the picture is read at the three
  // corners of the hex-grid triangle round the point, each corner shifted by a keyed offset from its whole-number
  // place, and the three blended by closeness sharpened by their heights, so no repeat shows as a lattice. The
  // gradients are the unshifted ones, so the shifts never jump the mip level at a corner's edge.
  // `az` (optional): the sun's heading in the picture's frame in eighths of a turn; then the texel's horizon toward
  // it is blended with the same weights (radians, in `.h`).
  const hexKitH = (uv: N, layer: N, az?: N): { t: N; h: N } => {
    const g = uv.mul(HEX_SCALE);
    const sk = vec2(g.x.sub(g.y.mul(0.57735027)), g.y.mul(1.15470054));
    const base = floor(sk);
    const f = fract(sk);
    const fz = float(1).sub(f.x).sub(f.y);
    const up: N = fz.greaterThan(0);
    const w = select(up, vec3(fz, f.y, f.x), vec3(fz.negate(), float(1).sub(f.y), float(1).sub(f.x)));
    const v1 = select(up, base, base.add(vec2(1, 1)));
    const v2 = select(up, base.add(vec2(0, 1)), base.add(vec2(1, 0)));
    const v3 = select(up, base.add(vec2(1, 0)), base.add(vec2(0, 1)));
    // A hash of a corner's whole-number place (Hoskins's hash22 form, no sine): the same corner, the same shift.
    const shift = (v: N): N => {
      const q = fract(vec3(v.x, v.y, v.x).mul(vec3(0.1031, 0.103, 0.0973)));
      const r = q.add(dot(q, vec3(q.y, q.z, q.x).add(33.33)));
      return fract(vec2(r.x.add(r.y).mul(r.z), r.x.add(r.z).mul(r.y)));
    };
    const dx = dFdx(uv);
    const dy = dFdy(uv);
    const read = (v: N): N => texture(kitTex, uv.add(shift(v))).depth(layer).grad(dx, dy);
    const t1 = read(v1);
    const t2 = read(v2);
    const t3 = read(v3);
    const sharp = (wi: N, t: N): N => pow(wi, float(7)).mul(t.x.add(0.25));
    const a1 = sharp(w.x, t1);
    const a2 = sharp(w.y, t2);
    const a3 = sharp(w.z, t3);
    const sum = max(a1.add(a2).add(a3), float(1e-6));
    const t = t1.mul(a1).add(t2.mul(a2)).add(t3.mul(a3)).div(sum);
    if (!az) return { t, h: float(0) };
    // The horizon toward the sun: the two kept directions either side of its heading, blended.
    const d0 = floor(az);
    const fr = az.sub(d0);
    const one = (k: N): N => vec4(float(1).sub(min(abs(k), float(1))), float(1).sub(min(abs(k.sub(1)), float(1))), float(1).sub(min(abs(k.sub(2)), float(1))), float(1).sub(min(abs(k.sub(3)), float(1))));
    const pick = (A: N, B: N, k: N): N => dot(A, one(k)).add(dot(B, one(k.sub(4))));
    const hzAt = (v: N): N => {
      const A = texture(hzTex, uv.add(shift(v))).depth(layer.mul(2)).grad(dx, dy);
      const B = texture(hzTex, uv.add(shift(v))).depth(layer.mul(2).add(1)).grad(dx, dy);
      const k1 = d0.sub(floor(d0.div(8)).mul(8));
      const k2 = k1.add(1).sub(floor(k1.add(1).div(8)).mul(8));
      return mix(pick(A, B, k1), pick(A, B, k2), fr);
    };
    const h = hzAt(v1).mul(a1).add(hzAt(v2).mul(a2)).add(hzAt(v3).mul(a3)).div(sum).mul(Math.PI / 2);
    return { t, h };
  };
  const hexKit = (uv: N, layer: N): N => hexKitH(uv, layer).t;
  /** The sun's heading in a picture's frame (axes `axX`, `axY`, turned by `cd`, `sd`), in eighths of a turn, 0 to 8. */
  const sunHeading = (axX: N, axY: N, cd: N, sd: N): N => {
    const spx = dot(uSun, axX);
    const spy = dot(uSun, axY);
    const az = atan(sd.negate().mul(spx).add(cd.mul(spy)), cd.mul(spx).add(sd.mul(spy))).div(Math.PI * 2).mul(8);
    return az.sub(floor(az.div(8)).mul(8));
  };
  /** Lit only where the sun stands over the texel's own horizon `h` (its edge as wide as the sun), weighted by `near`. */
  const texelLitOf = (h: N, nrm: N, near: N): N => mix(float(1), smoothstep(h.sub(0.02), h.add(0.02), asin(clamp(dot(uSun, nrm), float(-1), float(1)))), near);
  // Standing rock (hoodoos, towers, fins, cliff faces) in this same material (GU13b).
  const standing = createStandingGpu(light, sunReflect, { kit, hexKitH, sunHeading, texelLitOf, reflTex, eyeXY: uEyeXY, eyeZ: uEyeZ });
  group.add(standing.group);
  let standingRefined = -1;
  const uN = float(n);
  const half = (n - 1) / 2;

  const P = (k: N, t: number): N => textureLoad(params, ivec2(int(t), k));
  /** Height relative to the eye at texel (x, y) of level k (whole numbers, already wrapped). */
  const hAt = (k: N, x: N, y: N): N => textureLoad(heights, ivec2(x, y)).depth(k).x;
  // Whole node numbers into the texture's 0..n-1. Rounded before the floor: v / n in single precision can land just
  // under a whole number (n / n = 0.99999994 on some GPUs), and the unrounded wrap then reads texel n, off the texture,
  // which comes back as 0 (a crease along each level's wrap column and row, seen as straight lines on smooth ground).
  const wrap = (v: N): N => v.sub(floor(v.add(0.5).div(uN)).mul(uN));
  /** How far the ground has dropped below the site's level plane at local q from the eye (the world's curve, in a form that keeps its precision). */
  const drop = (q: N): N => {
    const s = uEyeXY.add(q);
    const d2 = dot(s, s);
    return d2.div(uR.mul(2)).add(d2.mul(d2).div(uR.mul(uR).mul(uR).mul(8)));
  };
  /** Local metres from the eye of node offset δ from level k's centre (the second-order expansion). */
  const placeAt = (k: N, d: N): N => {
    const t0 = P(k, 0);
    const J = P(k, 1);
    const t2 = P(k, 2);
    const t3 = P(k, 3);
    const ii = d.x.mul(d.x);
    const ij = d.x.mul(d.y);
    const jj = d.y.mul(d.y);
    const x = t0.x.add(J.x.mul(d.x)).add(J.y.mul(d.y)).add(t2.x.mul(ii).add(t2.y.mul(ij).mul(2)).add(t2.z.mul(jj)).mul(0.5));
    const y = t0.y.add(J.z.mul(d.x)).add(J.w.mul(d.y)).add(t2.w.mul(ii).add(t3.x.mul(ij).mul(2)).add(t3.y.mul(jj)).mul(0.5));
    return vec2(x, y);
  };
  /** Ground height relative to the eye at a local point, read from level k (nearest node; the linear part of its expansion inverted). */
  const groundAtLevel = (k: N, qx: N, qy: N): N => {
    const t0 = P(k, 0);
    const t3 = P(k, 3);
    const Ji = P(k, 6);
    const rx = qx.sub(t0.x);
    const ry = qy.sub(t0.y);
    const di = Ji.x.mul(rx).add(Ji.y.mul(ry));
    const dj = Ji.z.mul(rx).add(Ji.w.mul(ry));
    const tx = wrap(floor(di.add(half + 0.5)).add(t3.z));
    const ty = wrap(floor(dj.add(half + 0.5)).add(t3.w));
    return hAt(k, int(tx), int(ty)).add(t0.z).sub(drop(vec2(qx, qy)));
  };
  /** The finest level (≤ k) whose square holds a point at distance r from the eye. */
  const levelFor = (k: N, r: N, s0: N): N => clamp(floor(log2(float(half).mul(s0).div(max(r, 1e-3)))), float(0), k);

  const vNormal = varyingProperty("vec3", "vGroundNormal");
  const vUv = varyingProperty("vec2", "vGroundUv");
  const vDelta = varyingProperty("vec2", "vGroundDelta");
  const vShade = varyingProperty("vec2", "vGroundShade");

  const makeMaterial = (kind: "true" | "wire"): MeshBasicNodeMaterial => {
    const uK = uniform(0).onObjectUpdate(({ object }) => (object?.userData as { level?: number } | undefined)?.level ?? 0);
    const m = new MeshBasicNodeMaterial({ wireframe: kind === "wire" });
    // Drawn over the far ground where the two overlap (as the surface view's finer rings are).
    ((m.polygonOffset = true), (m.polygonOffsetFactor = -4), (m.polygonOffsetUnits = -8));
    m.positionNode = Fn(() => {
      const k = int(uK);
      const g = attribute("grid", "vec2");
      const d = g.sub(half);
      const t0 = P(k, 0);
      const t3 = P(k, 3);
      const t4 = P(k, 4);
      const t5 = P(k, 5);
      const t7 = P(k, 7);
      const t8 = P(k, 8);
      const tx = wrap(g.x.add(t3.z));
      const ty = wrap(g.y.add(t3.w));
      const at = (dx: number, dy: number) => hAt(k, int(wrap(tx.add(dx))), int(wrap(ty.add(dy))));
      const h = at(0, 0);
      // Slope from the nodes either side (one-sided at the grid's edge), in metres a node along each grid way.
      const left = select(g.x.lessThan(0.5), h, at(-1, 0));
      const right = select(g.x.greaterThan(n - 1.5), h, at(1, 0));
      const down = select(g.y.lessThan(0.5), h, at(0, -1));
      const up = select(g.y.greaterThan(n - 1.5), h, at(0, 1));
      const spanX = select(g.x.lessThan(0.5).or(g.x.greaterThan(n - 1.5)), float(1), float(2));
      const spanY = select(g.y.lessThan(0.5).or(g.y.greaterThan(n - 1.5)), float(1), float(2));
      const dhi = right.sub(left).div(spanX);
      const dhj = up.sub(down).div(spanY);
      // The parent's ground at this node: its own node, or the mean of the two its triangle edge runs between.
      const pxf = g.x.mul(0.5).add(t5.x);
      const pyf = g.y.mul(0.5).add(t5.y);
      const px0 = floor(pxf);
      const py0 = floor(pyf);
      const oddX = pxf.sub(px0).greaterThan(0.25);
      const oddY = pyf.sub(py0).greaterThan(0.25);
      const kp = int(max(uK.sub(1), float(0)));
      const pAt = (x: N, y: N) => hAt(kp, int(wrap(x.add(t5.z))), int(wrap(y.add(t5.w))));
      const a00 = pAt(px0, py0);
      const a10 = pAt(px0.add(1), py0);
      const a01 = pAt(px0, py0.add(1));
      const parent = select(oddX.and(oddY), a10.add(a01).mul(0.5), select(oddX, a00.add(a10).mul(0.5), select(oddY, a00.add(a01).mul(0.5), a00))).add(t8.x);
      // Ease toward the parent over the outer tenth of the square (none on level 0, which has no parent).
      const w = float(Math.max(2, Math.floor(n / 10)));
      const edge = max(abs(d.x), abs(d.y));
      const alpha = clamp(edge.sub(float(half).sub(w).sub(1)).div(w), float(0), float(1)).mul(t8.y);
      const hz = mix(h, parent, alpha).add(t0.z);
      // Place in the eye's frame, on the curve.
      const xy = placeAt(k, d);
      const z: N = hz.sub(drop(xy));
      // The normal: the slope along the grid's two ways through the expansion's linear part, eased like the height.
      const J = P(k, 1);
      const ex = vec3(J.x, J.z, dhi);
      const ey = vec3(J.y, J.w, dhj);
      const nrm = normalize(cross(ex, ey));
      vNormal.assign(nrm);
      vUv.assign(g.mul(t7.z).add(t7.xy).add(0.5).div(uN));
      vDelta.assign(d);
      // Inside the finer level's square: collapse to its middle (triangles there have no area; see the fragment stage).
      const inner = d.x.greaterThan(t4.x.add(1)).and(d.x.lessThan(t4.z.sub(1))).and(d.y.greaterThan(t4.y.add(1))).and(d.y.lessThan(t4.w.sub(1)));
      // The ground's own horizon toward the sun: samples spaced in doubling steps over this level and coarser ones.
      const s0 = t7.w.mul(float(2).pow(uK));
      const sunXY = vec2(uSun.x, uSun.y);
      const sunFlat = max(length(sunXY), 1e-4);
      const dir = sunXY.div(sunFlat);
      const best = float(-10).toVar();
      const sky = float(1).toVar();
      If(inner.not(), () => {
      if (march.sun > 0)
        Loop(march.sun, ({ i }: { i: N }) => {
          const dist = t7.w.mul(float(1.5)).mul(float(2.2).pow(float(i)));
          const qx = xy.x.add(dir.x.mul(dist));
          const qy = xy.y.add(dir.y.mul(dist));
          const kk = int(levelFor(uK, length(vec2(qx, qy)), s0));
          const zz = groundAtLevel(kk, qx, qy);
          best.assign(max(best, zz.sub(z).div(dist)));
        });
      // How much sky: the mean rise of the horizon round four ways at short range (none on the basic tier).
      if (march.sky > 0) {
        const lost = float(0).toVar();
        for (const [ax, ay] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) {
          const rise = float(0).toVar();
          Loop(march.sky, ({ i }: { i: N }) => {
            const dist = t7.w.mul(float(2).pow(float(i).add(1)));
            const qx = xy.x.add(dist.mul(ax));
            const qy = xy.y.add(dist.mul(ay));
            const kk = int(levelFor(uK, length(vec2(qx, qy)), s0));
            const t = groundAtLevel(kk, qx, qy).sub(z).div(dist);
            rise.assign(max(rise, t.div(sqrt(t.mul(t).add(1)))));
          });
          lost.addAssign(rise);
        }
        sky.assign(float(1).sub(lost.mul(0.25)));
      }
      });
      const horizon = atan(best);
      const sunUp = asin(clamp(uSun.z, float(-1), float(1)));
      const shadow = smoothstep(horizon.sub(uSunR), horizon.add(uSunR), sunUp);
      vShade.assign(vec2(select(uSun.z.lessThan(-0.1), float(0), shadow), sky));
      const mid = placeAt(k, vec2(t4.x.add(t4.z).mul(0.5), t4.y.add(t4.w).mul(0.5)));
      return select(inner, vec3(mid, z), vec3(xy, z));
    })();
    m.colorNode = Fn(() => {
      const k = int(uK);
      const t4 = P(k, 4);
      const d = vDelta;
      Discard(d.x.greaterThan(t4.x).and(d.x.lessThan(t4.z)).and(d.y.greaterThan(t4.y)).and(d.y.lessThan(t4.w)));
      // Where a true 3D piece takes the ground away (a cave's opening or mouth), nothing of the height map is drawn.
      const site = vec2(positionWorld.x, positionWorld.y).add(uEyeXY);
      // Only where the mask says a hole may be, and bounded by the holes in use.
      const span = uHoleBox.zw.sub(uHoleBox.xy);
      const muv = site.sub(uHoleBox.xy).div(max(span, vec2(1e-6, 1e-6)));
      const inBox = muv.x.greaterThanEqual(0).and(muv.x.lessThanEqual(1)).and(muv.y.greaterThanEqual(0)).and(muv.y.lessThanEqual(1)).and(texture(holeMask, muv).r.greaterThan(0.5));
      If(inBox, () => {
        Loop({ start: int(0), end: uHoles, type: "int", condition: "<" }, ({ i }: { i: N }) => {
          If(i.lessThan(int(MAX_GROUND_HOLES)), () => {
            const a: N = uHoleA.element(i);
            const b: N = uHoleB.element(i);
            // Each hole's own bounding circle first (b.z), then its exact shape.
            If(length(site.sub(a.xy.add(a.zw).mul(0.5))).lessThan(b.z), () => {
              const ab = a.zw.sub(a.xy);
              const l2 = max(dot(ab, ab), 1e-9);
              const t = dot(site.sub(a.xy), ab).div(l2);
              const off = length(site.sub(a.xy).sub(ab.mul(clamp(t, float(0), float(1)))));
              // A roof's arched edge (b.y 2): the strip opens as a quarter ellipse from a, plus its rim (b.w).
              const u = float(1).sub(clamp(t, float(0), float(1)));
              const reach = select(b.y.greaterThan(1.5), b.x.mul(sqrt(max(float(1).sub(u.mul(u)), float(0)))).add(b.w), b.x);
              const strip = t.greaterThanEqual(0).and(t.lessThanEqual(1)).and(off.lessThan(reach));
              const disc = length(site.sub(a.xy)).lessThan(b.x);
              Discard(select(b.y.greaterThan(0.5).and(b.y.lessThan(1.5)), disc, strip));
            });
          });
        });
      });
      if (kind === "wire") return vec4(light.ink, 1);
      const lk = texture(look, vUv);
      const nMesh = normalize(vNormal);
      // The mesh sits at the origin with the eye there, so the world position is the camera-relative point.
      const p = positionWorld;
      // GU4 materials. Where on the site: metres east and north of the site (`site`, worked out for the holes above).
      // The recipe of the nearest kernel sample, its edge with the next softened by noise (the dust picture read large).
      const jitter = vec2(kit(site.div(23.7), int(0)).x, kit(site.div(31.3).add(0.37), int(0)).x).sub(0.5).mul(1.2);
      const ruv = vUv.add(jitter.div(uN));
      const r0 = texture(rec0, ruv);
      const r1 = texture(rec1, ruv);
      // Steep ground takes its pictures on the wall itself, along it and up it, not projected from above (which drew a
      // pit's or a scarp's wall as one picture stretched down it, as sheets). The switch is a ragged line across the
      // slope (the dust picture as noise), so it is never one straight seam; no extra picture reads.
      const nh = vec2(nMesh.x, nMesh.y);
      const tW = vec2(nh.y.negate(), nh.x).div(max(length(nh), float(1e-4)));
      const nz = abs(nMesh.z).add(jitter.x.mul(0.08));
      const wall = nz.lessThan(float(WALL_NZ));
      const ka0 = int(floor(r0.x.mul(255).add(0.5)));
      // A wall shows its ground's rock face (ground-materials.ts CLIFF_OF: beds, columns, fractures) at that face's own
      // width and upright; between the wall and the flat, a talus band of rubble broken from it shows through.
      const rc = textureLoad(reflTex, ivec2(ka0.mul(3).add(2), int(0)));
      const ka = select(wall, int(rc.x.add(0.5)), ka0);
      const talus = float(1).sub(smoothstep(float(WALL_NZ), float(TALUS_NZ), nz)).mul(select(wall, float(0), float(1)));
      const kb = select(talus.greaterThan(0.05), int(TALUS_KIND), int(floor(r0.y.mul(255).add(0.5))));
      const wb = select(wall, float(0), max(select(talus.greaterThan(0.05), float(0), r0.z), talus.mul(0.6)));
      const share = select(wall, r0.w.mul(0.5), r0.w);
      const ko = int(floor(r1.x.mul(255).add(0.5)));
      const widthA = select(wall, rc.y, exp2(r1.y.mul(255 / 16).sub(8)));
      const widthO = exp2(r1.z.mul(255 / 16).sub(8));
      const dir = select(wall, float(0), r1.w.mul(Math.PI * 2));
      const cd = cos(dir);
      const sd = sin(dir);
      const plane = select(wall, vec2(dot(site, tW), p.z.add(uEyeZ)), site);
      const sr = vec2(cd.mul(plane.x).add(sd.mul(plane.y)), sd.negate().mul(plane.x).add(cd.mul(plane.y)));
      const uA = sr.div(widthA);
      // How many of the picture's texels one pixel spans: the near read fades out before it would shimmer; the far read
      // (the same structure 7.3 times larger) carries on further, and fades in its turn.
      const foot = length(fwidth(uA)).mul(FADE_TEXELS);
      const wNear = float(1).sub(smoothstep(float(0.6), float(2.5), foot));
      const wFar = float(1).sub(smoothstep(float(0.6), float(2.5), foot.mul(0.137)));
      // The middle distance: the same structure 53 times larger again, so ground past the far read never goes plain.
      const wMid = float(1).sub(smoothstep(float(0.6), float(2.5), foot.mul(0.0188)));
      // The sun's heading in the near picture's frame (the plane's axes, turned as `sr`), for the texels' own horizons.
      const axX = select(wall, vec3(tW.x, tW.y, 0), vec3(1, 0, 0));
      const axY = select(wall, normalize(vec3(0, 0, 1).sub((nMesh as N).mul(nMesh.z))), vec3(0, 1, 0));
      const nearH = hexKitH(uA, ka, sunHeading(axX, axY, cd, sd));
      const aN = nearH.t;
      const texelLit = texelLitOf(nearH.h, nMesh, wNear);
      const aF = kit(uA.mul(0.137).add(vec2(0.31, 0.77)), ka);
      const aM = kit(uA.mul(0.0188).add(vec2(0.63, 0.11)), ka);
      const bN = hexKit(uA.add(vec2(0.5, 0.21)), kb);
      const oN = hexKit(sr.div(widthO), ko);
      const slope = (t: N): N => t.yz.sub(0.5).mul(2);
      // Heights as ranks; the second structure shows through where it stands higher (a height blend, not a fade).
      const hA = mix(mix(mix(float(0.5), aM.x, wMid), aF.x, wFar), aN.x, wNear);
      const tA = hA.add(float(1).sub(wb));
      const tB = mix(float(0.5), bN.x, wNear).add(wb);
      const top = max(tA, tB).sub(0.15);
      const ga = max(tA.sub(top), float(0));
      const gb = max(tB.sub(top), float(0)).mul(select(wb.greaterThan(0.004), float(1), float(0)));
      const gs = max(ga.add(gb), float(1e-4));
      const fa = ga.div(gs);
      const fb = gb.div(gs);
      // Loose snow, frost or dust slides off steep ground first: the steeper the drawn face, the higher it ranks, so the
      // bare share shows on crags and faces before the flats (fudge row gu4-steep-sheds-first).
      const steep = float(1).sub(smoothstep(float(STEEP_BARE_NZ), float(STEEP_HOLD_NZ), nMesh.z));
      const rank = hA.mul(fa).add(mix(float(0.5), bN.x, wNear).mul(fb)).add(steep.mul(STEEP_RANK));
      // The overlay (dust, snow) lies where the rank falls under the kernel's share, hollows first: its area is the share.
      const cover = float(1).sub(smoothstep(share.sub(0.04), share.add(0.04), rank)).mul(select(share.greaterThan(0.002), float(1), float(0)));
      const sUnder = slope(aN).mul(fa.mul(wNear)).add(slope(aF).mul(fa.mul(wFar).mul(0.5))).add(slope(aM).mul(fa.mul(wMid).mul(0.3))).add(slope(bN).mul(fb.mul(wNear)));
      const sOver = slope(oN).mul(wNear);
      const sl: N = mix(sUnder, sOver, cover);
      // Back from the structure's turned frame to east and north (on a wall: along it and up it).
      const sx: N = cd.mul(sl.x).sub(sd.mul(sl.y));
      const sy: N = sd.mul(sl.x).add(cd.mul(sl.y));
      const upW = normalize(vec3(0, 0, 1).sub((nMesh as N).mul(nMesh.z)));
      const tilt = select(wall, vec3(tW.x, tW.y, 0).mul(sx).add(upW.mul(sy)), vec3(sx, sy, 0));
      const nrm: N = normalize((nMesh as N).sub(tilt));
      const openSky = mix(float(1), mix(mix(aN.w, bN.w, fb), oN.w, cover), wNear);
      // Brightness between the kernel's samples: patchy, isotropic and mean-preserving (two reads of the same noise
      // picture differenced, so its average is exactly zero), at tens and hundreds of metres; the sample's reflectance
      // stays the kernel's on average. Never on liquid. Fudge row gu4-walls-pictures.
      const vary = kit(site.div(173.1), int(0)).x.sub(kit(site.div(173.1).add(vec2(0.5, 0.29)), int(0)).x)
        .add(kit(site.div(587.9).add(vec2(0.17, 0.83)), int(0)).x.sub(kit(site.div(587.9).add(vec2(0.71, 0.4)), int(0)).x));
      // Where snow hides part of the sample, bare ground and snow each in their own colour where the picture places them;
      // past the pictures' reach the sample's mean (the kernel's albedo) as before.
      const un = texture(underTex, vUv);
      // Only where the near or far picture resolves the snow's patches: past them the share would place snow per sample,
      // all or nothing, in blocks; there the sample's mean stands.
      const detail = max(wNear, wFar);
      const parted = mix(un.xyz, uSnowLook, cover);
      const base = mix(lk.xyz, parted, select(un.w.greaterThan(0.002), detail, float(0)));
      const alb = base.mul(float(1).add(vary.mul(MID_VARY).mul(select(lk.w.greaterThan(0.5), float(0), float(1)))));
      // The one reflectance model, with the numbers of the structure on top at this point.
      const kTop = select(cover.greaterThan(0.5), ko, select(fb.greaterThan(fa), kb, ka));
      const sunPart = light.lit(sunReflect(kTop, alb, nrm, p), nrm, p, vShade.x.mul(min(openSky.add(0.25), float(1))).mul(sunVisOf(light, p, nrm)).mul(mix(texelLit, float(1), max(cover, fb))), float(0));
      const skyPart = light.lit(alb, nrm, p, float(0), vShade.y.mul(openSky));
      return vec4(light.seen(sunPart.add(skyPart).add(bounceOf(light, alb, p, nrm).mul(openSky)), p), 1);
    })();
    return m;
  };
  const mats = { true: makeMaterial("true"), wire: makeMaterial("wire") };
  const meshes: Mesh[] = [];
  for (let k = 0; k < levels; k++) {
    const mesh = new Mesh(geom, mats.true);
    mesh.frustumCulled = false;
    mesh.userData.level = k;
    // Coarser first; the depth test sorts the rest (finer squares are cut out of coarser ones, so nothing overlaps).
    mesh.renderOrder = 10 + k;
    meshes.push(mesh);
    group.add(mesh);
  }

  const uploaded = new Int32Array(levels).fill(-1);
  let lookVersion = -1;
  return {
    group,
    casters: rocks.group,
    setStanding(m) {
      standing.set(m);
      standingRefined = -1;
    },
    place(c, f, budget = 0) {
      const above = f.eye[2] - (Number.isFinite(c.heightAt(f.eye[0], f.eye[1])) ? c.heightAt(f.eye[0], f.eye[1]) : f.eye[2]);
      const want = finestFor(c, above);
      const baked = c.update(f.eye[0], f.eye[1], want, budget);
      let finest = -1;
      for (let k = 0; k <= want && c.levels[k]!.filled; k++) finest = k;
      uEyeXY.value.set(f.eye[0], f.eye[1]);
      uEyeZ.value = f.eye[2];
      uR.value = f.radius_m;
      uSun.value.set(f.sun[0], f.sun[1], f.sun[2]);
      uSunR.value = f.sun_radius;
      const holes = c.s.holes?.length ? holesNear([{ holes: c.s.holes }], f.eye[0], f.eye[1], MAX_GROUND_HOLES) : [];
      uHoles.value = holes.length;
      holes.forEach((h, i) => {
        (uHoleA.array[i] as Vector4).set(h.ax, h.ay, h.bx, h.by);
        const shape = h.arch !== undefined ? 2 : h.ax === h.bx && h.ay === h.by ? 1 : 0;
        (uHoleB.array[i] as Vector4).set(h.half, shape, Math.hypot(h.bx - h.ax, h.by - h.ay) / 2 + h.half + (h.arch ?? 0) + 0.01, h.arch ?? 0);
      });
      const all = c.s.holes ?? [];
      const key = all.length ? `${all.length}|${all[0]!.ax}|${all[0]!.ay}|${all[all.length - 1]!.bx}|${all[all.length - 1]!.by}` : "";
      if (key !== maskKey) {
        maskKey = key;
        const b = holeMaskOf(all, maskData);
        uHoleBox.value.set(b[0], b[1], b[2], b[3]);
        holeMask.needsUpdate = true;
      }
      const L0 = c.levels[0]!;
      if (L0.version !== lookVersion && L0.filled) {
        lookVersion = L0.version;
        for (let i = 0; i < n * n * 4; i++) lookData[i] = DataUtils.toHalfFloat(c.look[i]!);
        look.needsUpdate = true;
        for (let i = 0; i < n * n * 4; i++) underData[i] = DataUtils.toHalfFloat(c.under[i]!);
        underTex.needsUpdate = true;
        if (c.snowLook) uSnowLook.value.set(c.snowLook[0], c.snowLook[1], c.snowLook[2]);
        rec0Data.set(c.recipe0);
        rec1Data.set(c.recipe1);
        rec0.needsUpdate = true;
        rec1.needsUpdate = true;
        maker.want(c.structuresUsed);
      }
      // The structure kit, a few rows a frame (the pictures this ground uses first); pictures made for an earlier
      // ground are already in the session's kit.
      for (const k of c.structuresUsed) if (!kitIn.has(k) && kitHas(k)) putKit(k);
      if (maker.busy) for (const k of maker.step(2.5)) putKit(k);
      if (!maker.busy && kitIn.size < kinds) {
        // Then the rest, so a later place's ground has them ready.
        for (let k = 0; k < kinds; k++) if (!kitIn.has(k) && kitHas(k)) putKit(k);
        maker.want(Array.from({ length: kinds }, (_, k) => k).filter((k) => !kitIn.has(k)));
      }
      const data = heights.image.data as Float32Array;
      let dirty = false;
      const places = [];
      for (let k = 0; k < levels; k++) {
        const L = c.levels[k]!;
        const on = k <= finest;
        meshes[k]!.visible = on && f.look !== "3d";
        meshes[k]!.material = f.look === "wireframe" ? mats.wire : mats.true;
        if (f.look === "wireframe" && mats.wire.blending !== (f.wire === "vector" ? AdditiveBlending : NormalBlending)) ((mats.wire.blending = f.wire === "vector" ? AdditiveBlending : NormalBlending), (mats.wire.transparent = f.wire === "vector"), (mats.wire.needsUpdate = true));
        if (!on) {
          places.push(null);
          continue;
        }
        const p = levelPlace(c, k, f.eye[0], f.eye[1]);
        places.push(p);
        if (uploaded[k] !== L.version) {
          uploaded[k] = L.version;
          const off = k * n * n;
          for (let j = 0; j < n * n; j++) data[off + j] = L.h[j]! + L.lf[j]! - p.base;
          for (const [j, d] of c.cutsFor(k)) data[off + j] = data[off + j]! - d;
          heights.addLayerUpdate(k);
          dirty = true;
        }
      }
      if (dirty) heights.needsUpdate = true;
      for (let k = 0; k < levels; k++) {
        const p = places[k];
        const o = k * PARAMS * 4;
        if (!p) {
          paramData[o + 3] = 0;
          continue;
        }
        const L = c.levels[k]!;
        const mod = (a: number) => ((a % n) + n) % n;
        paramData.set([p.a[0], p.a[1], p.base - f.eye[2], 1], o);
        paramData.set(p.J, o + 4);
        paramData.set([p.Hx[0], p.Hx[1], p.Hx[2], p.Hy[0]], o + 8);
        paramData.set([p.Hy[1], p.Hy[2], mod(L.ox), mod(L.oy)], o + 12);
        // The finer level's square in this level's node offsets (empty when the finer level is not drawn).
        const F = k + 1 <= finest ? c.levels[k + 1]! : null;
        if (F) paramData.set([F.ox / 2 - p.cx, F.oy / 2 - p.cy, (F.ox + n - 1) / 2 - p.cx, (F.oy + n - 1) / 2 - p.cy], o + 16);
        else paramData.set([1e9, 1e9, -1e9, -1e9], o + 16);
        const Pl = k > 0 ? c.levels[k - 1]! : null;
        const pp = k > 0 ? places[k - 1]! : null;
        paramData.set(Pl ? [L.ox / 2 - Pl.ox, L.oy / 2 - Pl.oy, mod(Pl.ox), mod(Pl.oy)] : [0, 0, 0, 0], o + 20);
        paramData.set(p.Jinv, o + 24);
        // Level-0 look: the node (0, 0) of this level in level-0 node numbers, wrapped like level 0's texture.
        const s = 2 ** -k;
        paramData.set([L.ox * s - L0.ox + mod(L0.ox), L.oy * s - L0.oy + mod(L0.oy), s, c.spacing(k)], o + 28);
        paramData.set([pp ? pp.base - p.base : 0, Pl ? 1 : 0, 0, 0], o + 32);
      }
      params.needsUpdate = true;
      const drawn = finest + 1;
      const rocksDrawn = finest >= 0 ? rocks.place(c, f.eye, f.sun, f.look === "true", f.sun_radius) : 0;
      // The rock's ground structure from the kernel's recipe once level 0 is baked (and again when it bakes anew).
      if (c.levels[0]!.filled && standingRefined !== c.levels[0]!.version) {
        standingRefined = c.levels[0]!.version;
        standing.refine((x, y) => c.recipeAt(x, y));
      }
      standing.place(f.eye, f.look === "true");
      return { finest, drawn, triangles: drawn * (n - 1) * (n - 1) * 2, baked, rocks: rocksDrawn, busy: rocks.busy, standing: standing.triangles };
    },
    dispose() {
      rocks.dispose();
      standing.dispose();
      rec0.dispose();
      rec1.dispose();
      kitTex.dispose();
      hzTex.dispose();
      reflTex.dispose();
      geom.dispose();
      heights.dispose();
      look.dispose();
      underTex.dispose();
      params.dispose();
      mats.true.dispose();
      mats.wire.dispose();
    },
  };
}

/** Texels on a side of the hole mask (gpu-ground's coarse "a hole may be here" lookup). */
const HOLE_MASK = 512;

/**
 * Marks, in an RGBA mask of HOLE_MASK texels a side over the box round `holes`, every texel a hole comes within
 * (conservatively: within half a texel's diagonal); returns the box (min x, min y, max x, max y), empty if none.
 */
export function holeMaskOf(holes: readonly { ax: number; ay: number; bx: number; by: number; half: number; arch?: number }[], out: Uint8Array): [number, number, number, number] {
  out.fill(0);
  if (!holes.length) return [0, 0, -1, -1];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  // An arched hole reaches no further than its half-width and its rim.
  const R = (h: { half: number; arch?: number }) => h.half + (h.arch ?? 0);
  for (const h of holes) {
    x0 = Math.min(x0, h.ax - R(h), h.bx - R(h));
    y0 = Math.min(y0, h.ay - R(h), h.by - R(h));
    x1 = Math.max(x1, h.ax + R(h), h.bx + R(h));
    y1 = Math.max(y1, h.ay + R(h), h.by + R(h));
  }
  const tx = Math.max(1e-6, (x1 - x0) / HOLE_MASK);
  const ty = Math.max(1e-6, (y1 - y0) / HOLE_MASK);
  const pad = 0.75 * Math.hypot(tx, ty);
  for (const h of holes) {
    const ex = h.bx - h.ax;
    const ey = h.by - h.ay;
    const l2 = ex * ex + ey * ey;
    const r = R(h) + pad;
    const i0 = Math.max(0, Math.floor((Math.min(h.ax, h.bx) - r - x0) / tx));
    const i1 = Math.min(HOLE_MASK - 1, Math.floor((Math.max(h.ax, h.bx) + r - x0) / tx));
    const j0 = Math.max(0, Math.floor((Math.min(h.ay, h.by) - r - y0) / ty));
    const j1 = Math.min(HOLE_MASK - 1, Math.floor((Math.max(h.ay, h.by) + r - y0) / ty));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const px = x0 + (i + 0.5) * tx - h.ax;
        const py = y0 + (j + 0.5) * ty - h.ay;
        const t = l2 > 0 ? Math.max(0, Math.min(1, (px * ex + py * ey) / l2)) : 0;
        if (Math.hypot(px - t * ex, py - t * ey) <= r) out[(j * HOLE_MASK + i) * 4] = 255;
      }
  }
  return [x0, y0, x1, y1];
}
