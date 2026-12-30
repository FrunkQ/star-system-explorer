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
import { cornerProperty, faceDepth, onFace } from "./corner.ts";
import { AdditiveBlending, NormalBlending, BufferAttribute, BufferGeometry, ClampToEdgeWrapping, DataArrayTexture, DataTexture, DataUtils, FloatType, Group, HalfFloatType, InstancedBufferAttribute, LinearFilter, LinearMipmapLinearFilter, LineSegments, Mesh, NearestFilter, RedFormat, RepeatWrapping, RGBAFormat, type Sprite, UnsignedByteType, Vector2, Vector3, Vector4 } from "three";
import type { WireLook } from "./wire-look.ts";
import { dotSprite } from "./screen-dots.ts";
import { wireStride } from "../../ui-contract/src/index.ts";
import { LineBasicNodeMaterial, PointsNodeMaterial, MeshBasicNodeMaterial } from "three/webgpu";
import { Discard, Fn, If, Loop, abs, acos, uniformArray, atan, asin, attribute, clamp, cos, cross, dFdx, dFdy, dot, exp, exp2, float, floor, fract, fwidth, int, ivec2, length, log2, max, min, mix, normalize, positionWorld, pow, reflect, select, sign, sin, smoothstep, sqrt, tan, texture, textureLoad, uniform, varyingProperty, vec2, vec3, vec4 } from "three/tsl";
import { cliffOf, FADE_TEXELS, HORIZON_SIZE, KIT_SIZE, KitMaker, kitHas, kitHorizon, kitPicture, LS_REFERENCE, reflectanceTable, STRUCTURE, STRUCTURES, TALUS } from "./ground-materials.ts";
import { finestFor, GROUND_MARCH, levelPlace, type GroundClipmap } from "./ground-clipmap.ts";
import { CARPET_FROM, createPlantsGpu, type PlantsDrawn } from "./gpu-plants.ts";
import { coverTint, groundCover, wallAlong, type Relief } from "./gpu-relief.ts";
import { NO_SLOPE } from "./ground-relief.ts";
import type { FarLand } from "./gpu-far-land.ts";
import { createRocksGpu } from "./gpu-rocks.ts";
import { PLANT_REACH, type PlantReach } from "./ground-plants.ts";
import { MAX_WORN, nearestWorn, RUT_GROUPS, RUTS_IN_GROUP } from "./ground-tracks.ts";
import { createStandingGpu, type StandingMesh } from "./gpu-standing.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** How far the cell of a level that runs on under the finer one's rim falls, as a share of that cell. */
const RIM_FALLS = 0.15;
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
export const MID_VARY = 0.12;
/** Texels of FADE_TEXELS a pixel spans where the structure kit's read begins to give way to the relief, and where it is gone. */
export const KIT_FADE: readonly [number, number] = [1.5, 6];
/**
 * What each structure of ripples gives way to where the drawn ground is steeper than RIPPLES_TO (tan of 19 degrees; dry
 * sand rests at about 32 and its ripples are gone well before): loose grains run off a slope and leave the coarse ones,
 * and snow lies smooth (fudge row ng1-ripples-on-slopes).
 */
const RIPPLED: readonly (readonly [number, number])[] = [[STRUCTURE["rippled sand"]!, STRUCTURE["gravel lag"]!], [STRUCTURE["firn and snow"]!, STRUCTURE["dust"]!]];
const RIPPLES_TO = 0.34;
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
  /** How strongly its lines show (0 to 1): a place from the eye, its normal, and how far apart they lie there, m. */
  wireShows(p: N, n: N, cell_m: N): N;
  /** Where on the page a line's corner is drawn, its ground's normal `n`: a hair before the ground it lies on (vec4, clip space). */
  lineAt(n: N): N;
  /** And its depth there. */
  lineDepth(n: N): N;
  /** Vector's bright points where its lines cross: one's light, `shows` as strong as they are (vec4), and its place from the eye, drawn a hair nearer. */
  spotLight(shows: N): N;
  spotNear(p: N, n: N): N;
  /** What fills its faces in the two filled Wireframe looks (vec4), so near ground hides what is behind and under it. */
  faces: Record<"flat" | "flat-lit", () => N>;
  /**
   * The share of the sun's disc not hidden by casters at camera-relative `p` (rocks, the lander, built things, cave
   * roofs; the one lighting system's shadow map, LT2), 0 to 1. It multiplies the direct sun after the land's own horizon
   * and the ground's roughness shadowing. Absent: 1.
   */
  sunVis?(p: N, n: N): N;
  /** The share of the sun's disc the land round the site leaves clear, carried across a mesh's faces (gpu-far-land.ts). Absent: 1. */
  landVis?: N;
  /** Light bounced onto `p` from sunlit ground and cliffs round it (LT2), irradiance in the sky light's units, reflected as albedo / π. Absent: none. */
  bounce?(p: N, n: N): N;
  /** How wet the ground lies under what falls, 0 to 1 (gpu-weather.ts). Absent: dry. */
  wet?: N;
}

/** The direct sun's share at `p` once the one lighting system's casters are counted (1 until it feeds them). */
export const sunVisOf = (light: GroundLight, p: N, n: N): N => (light.sunVis ? light.sunVis(p, n) : float(1));
/** The same for what stands on the ground, which has no horizon of its own: the land's shadow counts too. */
export const standVisOf = (light: GroundLight, p: N, n: N): N => (light.landVis ? sunVisOf(light, p, n).mul(light.landVis) : sunVisOf(light, p, n));
/** Bounced light reflected by reflectance `alb` at `p` (vec3; nothing until the one lighting system feeds it). */
export const bounceOf = (light: GroundLight, alb: N, p: N, n: N): N => (light.bounce ? alb.mul(light.bounce(p, n)).mul(1 / Math.PI) : vec3(0, 0, 0));


/** How far a carpet of crowns goes lighter and darker about its colour (fudge register, VG3-crown-shade). */
const CARPET_DAPPLE = 1.3;
/** Most blast zones drawn in their own tone at once, the nearest ones: far more than land in sight of one place. */
const MAX_SWEPT = 4;
/**
 * How much brighter airless ground is once a jet has broken up its loose crust: 10 ± 1 % at Chang'e 3, measured from
 * orbit before and after the landing, and much the same at the Apollo, Luna and Surveyor sites (Clegg-Watkins et al.
 * 2016, doi 10.1016/j.icarus.2015.12.010; fudge register, LB1-swept-tone).
 */
const SWEPT_BRIGHT = 0.1;
/** Churned soil's colour about the ground's own brightness: browner, as wet clay and leaf litter are (fudge register, JD2-worn-ground). */
const MUD_TINT = vec3(1.25, 0.93, 0.62);
/** Bare earth is no darker than this, whatever grew on it; wet, it reflects this share less. */
const MUD_LEAST = 0.09;
const MUD_WET = 0.35;
/** Without soil (no plants ever grew here) worn ground keeps its own colour and only goes this much of its brightness, as
 * trodden dust and ice do; ground brighter than the pair is snow or ice whatever grows nearby (fudge register, JD2-worn-ground). */
const TRODDEN = 0.8;
const SNOW_BRIGHT = [0.35, 0.55] as const;

export interface GroundFrame {
  look: "true" | "3d" | "wireframe";
  /** Wireframe's look (WF1): Vector adds the lines as light; the others draw them plain. */
  wire?: WireLook;
  /** How many of a level's cells Wireframe draws, a step of WIRE_DETAILS. */
  wire_detail?: number;
  /** Vector: a bright point this many pixels across where the lines cross. Absent: none. */
  spots_px?: number;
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
  /** What on the ground casts the sun's shadow (gpu-shadow.ts): the rocks and plants drawn as shapes. */
  readonly casters: Group;
  /** `c`: any baked ground of the size this was made for. Re-centre on the eye, bake what is new (a whole new level only while under `budget` nodes this frame; at least one), upload what changed. */
  place(c: GroundClipmap, f: GroundFrame, budget?: number): { finest: number; drawn: number; triangles: number; baked: number; rocks: number; rocks_version: number; busy: boolean; standing: number; plants: PlantsDrawn & { version: number } };
  /** The standing rock to draw in the ground's material (ground-standing.ts; null: none). */
  setStanding(m: StandingMesh | null): void;
  dispose(): void;
}

/** How far each point looks: steps toward the sun over the baked ground (gpu-far-land.ts has the land past it), steps for the open sky, and the most rocks and plants drawn as shapes. */
export interface GroundMarch {
  sun: number;
  sky: number;
  rocks?: number;
  plants?: PlantReach;
}

export function createGroundGpu(n: number, levels: number, light: GroundLight, march: GroundMarch, anisotropy: number, relief: Relief, farLand: FarLand): GroundGpu {
  const group = new Group();
  group.frustumCulled = false;

  // One grid: node numbers (i, j) as floats; quads split along the anti-diagonal, as surface-patch.ts groundMesh. Wireframe
  // may draw fewer cells, `s` by `s` of the level's as one: its nodes are those whose numbers over the whole ground are
  // whole multiples of `s` (so lines stay on the ground as the eye moves) and the square's own rim, hence one more a side.
  const gridOf = (s: number): { faces: BufferGeometry; rows: BufferGeometry; cells: number } => {
    const side = s === 1 ? n : Math.ceil((n - 1 + s - 1) / s) + 1;
    const grid = new Float32Array(side * side * 2);
    for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) ((grid[(j * side + i) * 2] = i), (grid[(j * side + i) * 2 + 1] = j));
    const faces = new Uint32Array((side - 1) * (side - 1) * 6);
    const rows = new Uint32Array(side * (side - 1) * 4);
    let [q, r] = [0, 0];
    for (let j = 0; j < side; j++)
      for (let i = 0; i < side; i++) {
        const a = j * side + i;
        if (i < side - 1) ((rows[r++] = a), (rows[r++] = a + 1));
        if (j < side - 1) ((rows[r++] = a), (rows[r++] = a + side));
        if (i === side - 1 || j === side - 1) continue;
        faces.set([a, a + 1, a + side, a + 1, a + side + 1, a + side], q);
        q += 6;
      }
    const at = new BufferAttribute(grid, 2);
    // three.js wants a position attribute to size the draw; the vertex stage ignores it.
    const pos = new BufferAttribute(new Float32Array(side * side * 3), 3);
    const [f, l] = [faces, rows].map((index) => {
      const g = new BufferGeometry();
      g.setAttribute("grid", at);
      g.setAttribute("position", pos);
      g.setIndex(new BufferAttribute(index, 1));
      return g;
    });
    return { faces: f!, rows: l!, cells: side - 1 };
  };
  const grids = new Map<number, ReturnType<typeof gridOf>>();
  const gridAt = (s: number) => grids.get(s) ?? grids.set(s, gridOf(s)).get(s)!;
  const geom = gridAt(1).faces;
  /** How many of a level's cells go into one drawn: 1 but in Wireframe. */
  const uStep = uniform(1);

  // Heights of every level (one layer each), the level-0 look (linear reflectance and a wet flag), and the levels' places.
  const heights = new DataArrayTexture(new Float32Array(n * n * levels), n, n, levels);
  heights.format = RedFormat;
  heights.type = FloatType;
  heights.minFilter = heights.magFilter = NearestFilter;
  heights.wrapS = heights.wrapT = ClampToEdgeWrapping;
  heights.needsUpdate = true;
  // Its second layer is the grain of the same nodes (ground-clipmap.ts `grain`): bare rock's colour less the ground's, and
  // how rough. Layers and not textures of their own: a fragment stage may read 16 textures on any device, and one more
  // left the ground undrawn (RTX 4070, 26 Dec 2026; counted by tests/ui/surface.e2e.mjs).
  const lookData = new Uint16Array(n * n * 4 * 2);
  const look = new DataArrayTexture(lookData, n, n, 2);
  look.format = RGBAFormat;
  look.type = HalfFloatType;
  look.minFilter = look.magFilter = LinearFilter;
  look.wrapS = look.wrapT = RepeatWrapping;
  look.needsUpdate = true;
  const paramData = new Float32Array(PARAMS * levels * 4);
  const params = new DataTexture(paramData, PARAMS, levels, RGBAFormat, FloatType);
  params.minFilter = params.magFilter = NearestFilter;
  params.needsUpdate = true;

  // GU4: the ground recipe per level-0 node (two layers of RGBA bytes, nearest: structure numbers do not blend), the structure
  // kit (one picture a layer, made a few rows a frame), and each structure's reflectance numbers.
  const recData = new Uint8Array(n * n * 4 * 2);
  const rec = new DataArrayTexture(recData, n, n, 2);
  rec.format = RGBAFormat;
  rec.type = UnsignedByteType;
  rec.minFilter = rec.magFilter = NearestFilter;
  rec.wrapS = rec.wrapT = RepeatWrapping;
  rec.needsUpdate = true;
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
  // Only once the whole kit has gone up may a layer go up by itself: a first upload of some layers leaves the rest at
  // nought, which reads as shut to the sky (black rock) and not as the flat picture above.
  let kitUp = false;
  kitTex.onUpdate = () => (kitUp = true);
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
    if (kitUp) kitTex.addLayerUpdate(k);
    kitTex.needsUpdate = true;
    kitIn.add(k);
  };
  const maker = new KitMaker();
  /** The structures this ground shows, and the rock each shows in a face (gpu-standing.ts). */
  let used: number[] = [];
  // The dust picture is also the noise that softens where one sample's recipe gives way to the next: made first.
  maker.want([0]);
  const reflTex = new DataTexture(reflectanceTable(), kinds * 3, 1, RGBAFormat, FloatType);
  reflTex.minFilter = reflTex.magFilter = NearestFilter;
  reflTex.needsUpdate = true;

  const uHurst = uniform(0.8);

  const uEyeXY = uniform(new Vector2(0, 0));
  /** The eye's height in the site's frame, m (a wall's pictures are fixed to the place, not to the eye). */
  const uEyeZ = uniform(0);
  const uR = uniform(1);
  const uSun = uniform(new Vector3(0, 0, 1));
  const uSunR = uniform(0.0047);
  // The holes true 3D pieces make in the ground (ground-solids.ts), every one of them, as two texels each
  // (`holeTexels`), and a grid over the box round them listing in each cell the holes that reach it (`holeGridOf`), so
  // a pixel tests only those. All in one picture, for a device need let the ground read only 16: the grid's cells (first
  // entry, count), the list's entries in the same texels' blue, and the holes in the rows under them. (The 48 nearest the eye, as uniforms, left farther openings uncut, or cut only by their
  // few nearest pieces: ragged ends and flat ground across them, RTX 4070, 15 and 16 Dec 2026.)
  const uHoleBox = uniform(new Vector4(0, 0, -1, -1));
  const holeData = new Float32Array(HOLE_GRID * (HOLE_GRID + MAX_GROUND_HOLES / HOLE_ROW) * 4);
  const holeTex = new DataTexture(holeData, HOLE_GRID, HOLE_GRID + MAX_GROUND_HOLES / HOLE_ROW, RGBAFormat, FloatType);
  holeTex.minFilter = holeTex.magFilter = NearestFilter;
  holeTex.wrapS = holeTex.wrapT = ClampToEdgeWrapping;
  holeTex.needsUpdate = true;
  let holeKey = "";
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
  /** A structure's numbers for it, two rows of the table. */
  const numbersOf = (kind: N): [N, N] => [textureLoad(reflTex, ivec2(kind.mul(3), int(0))), textureLoad(reflTex, ivec2(kind.mul(3).add(1), int(0)))];
  const sunReflect = (kind: N, alb: N, nrm: N, p: N): N => sunReflectBy(...numbersOf(kind), alb, nrm, p);
  const sunReflectBy = (rp: N, rq: N, alb: N, nrm: N, p: N): N => {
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
  const rocks = createRocksGpu(light, march.rocks ?? 0, sunReflect, relief);
  const plantReach = march.plants ?? PLANT_REACH.basic;
  const plants = createPlantsGpu(light, plantReach);
  // Rocks and plants together: what casts.
  const casters = new Group();
  casters.frustumCulled = false;
  casters.add(rocks.group, plants.casters);
  group.add(casters, plants.group);
  // Where the wood stops being trees and lies on the ground as a carpet at its own height (VG3), m from the eye: over
  // the last of the cards, or, where none are drawn, from near enough that the ground is never seen to rise.
  const uCarpet = uniform(new Vector2(150, 400));
  // Worn ground (ground-tracks.ts): each strip's ends from the eye and its half width, and one circle round them all,
  // so ground outside it asks nothing more.
  const uWornAB = Array.from({ length: MAX_WORN }, () => uniform(new Vector4(0, 0, 0, 0)));
  // x: half width; y: 1 where wheels have left ruts.
  const uWornR = Array.from({ length: MAX_WORN }, () => uniform(new Vector2(-1e6, 0)));
  /** 1 where the world's tiles carry a living cover, so the ground is soil and wears to mud. */
  const uSoil = uniform(0);
  const uWornIn = uniform(new Vector3(0, 0, -1));
  /** x: how much the ground is worn at `q` (from the eye, m), 0 to 1; y: how deep in a wheel rut. `rough` (-1 to 1) breaks the edge. */
  const wornAt = (q: N, rough: N): N =>
    Fn(() => {
      const out: N = vec2(0, 0).toVar();
      If(length(q.sub(uWornIn.xy)).lessThan(uWornIn.z), () => {
        for (let i = 0; i < MAX_WORN; i++) {
          const ab: N = uWornAB[i]!;
          const u: N = ab.zw.sub(ab.xy);
          const l2 = max(dot(u, u), float(1e-4));
          const v: N = q.sub(ab.xy);
          const at = clamp(dot(v, u).div(l2), float(0), float(1));
          const off = length(v.sub(u.mul(at))).sub((uWornR[i] as N).x).add(rough.mul(min((uWornR[i] as N).x.mul(0.5), float(2.2))));
          const on = float(1).sub(smoothstep(float(-1), float(0.6), off));
          // Two ruts a truck's width apart, wandering a little; a yard has none.
          const side = abs(v.x.mul(u.y).sub(v.y.mul(u.x)).div(sqrt(l2)).add(rough.mul(0.5)));
          const rut: N = float(1).sub(smoothstep(float(0.15), float(0.5), abs(side.sub(1.1)))).mul((uWornR[i] as N).y);
          out.assign(vec2(max(out.x, on), max(out.y, rut.mul(on))));
        }
      });
      return out;
    })();
  // A vehicle's ruts (GV2b) in groups of runs: each group's circle from the eye (z: how far it reaches, below 0 none) and
  // its first run's place, each run's ends, and each group's half spacing, half floor, side and depth.
  const uRutIn = uniformArray(Array.from({ length: RUT_GROUPS }, () => new Vector4(0, 0, -1, 0)));
  const uRutRun = uniformArray(Array.from({ length: RUT_GROUPS * RUTS_IN_GROUP }, () => new Vector4(0, 0, 0, 0)));
  const uRutOf = uniformArray(Array.from({ length: RUT_GROUPS }, () => new Vector4(1, 0.1, 0.01, 0)));
  /** x: how many groups there are; y: how far from the eye the mesh itself still has their shape, m. */
  const uRuts = uniform(new Vector2(0, 0));
  /** x: how much of the ground at `q` (from the eye, m) lies in a rut, over a pixel `foot` wide; yz: how its sides lean, where the mesh is too coarse to. */
  const rutAt = (q: N, foot: N): N =>
    Fn(() => {
      const out: N = vec3(0, 0, 0).toVar();
      Loop({ start: int(0), end: int((uRuts as N).x), type: "int", condition: "<" }, ({ i: g }: { i: N }) => {
        const ring: N = (uRutIn as N).element(g);
        If(length(q.sub(ring.xy)).lessThan(ring.z.add(foot)), () => {
          const of: N = (uRutOf as N).element(g);
          Loop({ start: int(0), end: int(ring.w), type: "int", condition: "<", name: "r" } as N, (({ r }: { r: N }) => {
            const ab: N = (uRutRun as N).element(g.mul(RUTS_IN_GROUP).add(r));
            const u: N = ab.zw.sub(ab.xy);
            const l = max(length(u), float(1e-3));
            const along = u.div(l);
            const v: N = q.sub(ab.xy);
            const t = dot(v, along);
            const side = v.x.mul(along.y).sub(v.y.mul(along.x));
            const off = abs(side).sub(of.x);
            const past = abs(off).sub(of.y);
            // Past its ends a run has none, but for the little that closes a bend.
            const on = select(t.greaterThan(-0.1).and(t.lessThan(l.add(0.1))), float(1), float(0));
            const wide = of.y.mul(2).add(of.z);
            const share = float(1).sub(smoothstep(foot.mul(-0.5), of.z.add(foot.mul(0.5)), past)).mul(min(float(1), wide.div(max(foot, float(1e-4))))).mul(on);
            const s = clamp(past.div(of.z), float(0), float(1));
            const lean = s.mul(float(1).sub(s)).mul(6).mul(of.w.div(of.z)).mul(clamp(of.z.div(max(foot, float(1e-4))), float(0), float(1))).mul(on);
            If(share.greaterThan(out.x), () => out.assign(vec3(share as N, (vec2(along.y, along.x.negate()) as N).mul(sign(side)).mul(sign(off)).mul(lean)) as N));
          }) as N);
        });
      });
      return out;
    })();
  // Ground a jet swept (LB1): the middle from the eye, and how far out its old skin is gone (0: none).
  const uSwept = Array.from({ length: MAX_SWEPT }, () => uniform(new Vector3(0, 0, 0)));
  const uSweptBright = uniform(0);
  /** How far the ground's skin is gone at `q` (from the eye, m), 0 to 1; whole near the middle, thinning to its edge. */
  const sweptAt = (q: N, rough: N): N => uSwept.reduce((most: N, s: N) => max(most, float(1).sub(smoothstep(float(0.55), float(1), length(q.sub(s.xy)).div(max(s.z, float(1e-3))).add(rough.mul(0.12))))), float(0));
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
  const standing = createStandingGpu(light, sunReflect, { kit, relief, hexKitH, sunHeading, texelLitOf, reflTex, eyeXY: uEyeXY, eyeZ: uEyeZ });
  group.add(standing.group);
  let standingRefined = -1;
  let standingFollowed = "";
  let standingFollowing = false;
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
  /** A local point as a node offset from level k's centre (the linear part of its expansion inverted). */
  const offsetIn = (k: N, qx: N, qy: N): N => {
    const t0 = P(k, 0);
    const Ji = P(k, 6);
    const rx = qx.sub(t0.x);
    const ry = qy.sub(t0.y);
    return vec2(Ji.x.mul(rx).add(Ji.y.mul(ry)), Ji.z.mul(rx).add(Ji.w.mul(ry)));
  };
  /**
   * Ground height relative to the eye at a local point, read from level k: the nearest node's, or `between` the four
   * round it. The march toward the sun needs the second: the nearest lies up to half a cell off, so a gentle rise read
   * as a steep one, and where the sun grazed the ground single corners went dark, a grid of black dots.
   *
   * A level's square follows the
   * eye in whole steps and its spacing is not quite even, so a point `levelFor` puts just inside can lie just past its
   * edge: that one is read a level coarser, and past the coarsest the edge's own ground stands. Read as it lay, the
   * texture's wrap gave the ground of the square's far side: straight dark bars across flat ground under a low sun.
   */
  const groundAtLevel = (asked: N, qx: N, qy: N, between = false): N => {
    const at = offsetIn(asked, qx, qy);
    const k = select(max(abs(at.x), abs(at.y)).greaterThan(half - 0.5), int(max(float(asked).sub(1), float(0))), asked).toVar();
    const d: N = clamp(offsetIn(k, qx, qy), float(-half), float(half)).add(between ? half : half + 0.5);
    const t3 = P(k, 3);
    const node = (x: number, y: number): N => hAt(k, int(wrap(floor(d.x).add(t3.z).add(x))), int(wrap(floor(d.y).add(t3.w).add(y))));
    const h = between ? mix(mix(node(0, 0), node(1, 0), fract(d.x)), mix(node(0, 1), node(1, 1), fract(d.x)), fract(d.y)) : node(0, 0);
    return h.add(P(k, 0).z).sub(drop(vec2(qx, qy)));
  };
  /** The finest level (≤ k) whose square holds a point at distance r from the eye. */
  const levelFor = (k: N, r: N, s0: N): N => clamp(floor(log2(float(half).mul(s0).div(max(r, 1e-3)))), float(0), k);

  const vNormal = cornerProperty("vec3", "vGroundNormal");
  const vUv = varyingProperty("vec2", "vGroundUv");
  const vDelta = varyingProperty("vec2", "vGroundDelta");
  const vShade = cornerProperty("vec2", "vGroundShade");
  // The reflectance's numbers of the ground's own mix of structures at each corner, carried across the faces. Where the
  // structures are too small to see, the pixels use these: each taking its nearest sample's drew hard-edged patches, one
  // cell to the next, on far crater walls (Moon, sun low, 27 Dec 2026).
  const vNumbersP = cornerProperty("vec4", "vGroundReflP");
  const vNumbersQ = cornerProperty("vec4", "vGroundReflQ");

  const makeMaterial = (kind: "true" | "wire" | "flat" | "flat-lit" | "spots"): MeshBasicNodeMaterial | LineBasicNodeMaterial | PointsNodeMaterial => {
    const uK = uniform(0).onObjectUpdate(({ object }) => (object?.userData as { level?: number } | undefined)?.level ?? 0);
    const m = kind === "spots" ? new PointsNodeMaterial({ sizeAttenuation: false, transparent: true, blending: AdditiveBlending, depthWrite: false }) : kind === "wire" ? new LineBasicNodeMaterial({ transparent: true, depthWrite: false }) : new MeshBasicNodeMaterial();
    // Drawn over the far ground where the two overlap (as the surface view's finer rings are).
    ((m.polygonOffset = true), (m.polygonOffsetFactor = -4), (m.polygonOffsetUnits = -8));
    // Filled faces lie a hair behind their own lines instead.
    if (kind === "flat" || kind === "flat-lit") ((m.polygonOffsetFactor = 4), (m.polygonOffsetUnits = 16));
    if (kind !== "wire") m.depthNode = faceDepth();
    m.positionNode = Fn(() => {
      const k = int(uK);
      const t8 = P(k, 8);
      const g: N = clamp((attribute("grid", "vec2") as N).mul(uStep).sub(t8.zw), vec2(0, 0), vec2(n - 1, n - 1));
      const d = g.sub(half);
      const t0 = P(k, 0);
      const t3 = P(k, 3);
      const t4 = P(k, 4);
      const t5 = P(k, 5);
      const t7 = P(k, 7);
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
      // Where Wireframe draws the parent with fewer cells, on the triangle it draws there, so no gap shows between them.
      const kp = int(max(uK.sub(1), float(0)));
      const pMod: N = P(kp, 8).zw;
      const pxf = g.x.mul(0.5).add(t5.x).add(pMod.x).div(uStep);
      const pyf = g.y.mul(0.5).add(t5.y).add(pMod.y).div(uStep);
      const px0 = floor(pxf);
      const py0 = floor(pyf);
      const node = (v: N, m: N): N => clamp(v.mul(uStep).sub(m), float(0), float(n - 1));
      const pAt = (x: N, y: N) => hAt(kp, int(wrap(node(x, pMod.x).add(t5.z))), int(wrap(node(y, pMod.y).add(t5.w))));
      const a00 = pAt(px0, py0);
      const a10 = pAt(px0.add(1), py0);
      const a01 = pAt(px0, py0.add(1));
      const a11 = pAt(px0.add(1), py0.add(1));
      const [fx, fy] = [pxf.sub(px0), pyf.sub(py0)];
      const low = a00.add(a10.sub(a00).mul(fx)).add(a01.sub(a00).mul(fy));
      const high = a11.add(a01.sub(a11).mul(fx.oneMinus())).add(a10.sub(a11).mul(fy.oneMinus()));
      const parent = select(fx.add(fy).lessThanEqual(1), low, high).add(t8.x);
      // Ease toward the parent over the outer tenth of the square (none on level 0, which has no parent).
      const w = float(Math.max(2, Math.floor(n / 10)));
      const edge = max(abs(d.x), abs(d.y));
      const alpha = clamp(edge.sub(float(half).sub(w).sub(1)).div(w), float(0), float(1)).mul(t8.y);
      const hz = mix(h, parent, alpha).add(t0.z);
      // Place in the eye's frame, on the curve.
      const xy = placeAt(k, d);
      const z0: N = hz.sub(drop(xy));
      // The canopy's height over the ground, as the look carries it (ground-clipmap.ts `look`): lifted where no tree is drawn.
      const luv = g.mul(t7.z).add(t7.xy).add(0.5).div(uN);
      const canopy = max((texture(look, luv) as N).depth(int(0)).level(float(0)).w.negate(), float(0)).mul(smoothstep(uCarpet.x, uCarpet.y, length(xy)));
      const z: N = z0.add(canopy);
      // The normal: the slope along the grid's two ways through the expansion's linear part, eased like the height.
      const J = P(k, 1);
      const ex = vec3(J.x, J.z, dhi);
      const ey = vec3(J.y, J.w, dhj);
      const nrm = normalize(cross(ex, ey));
      vNormal.assign(nrm);
      vUv.assign(luv);
      vDelta.assign(d);
      const q0 = (texture(rec, luv) as N).depth(int(0)).level(float(0));
      const q1 = (texture(rec, luv) as N).depth(int(1)).level(float(0));
      const kinds = [int(floor(q0.x.mul(255).add(0.5))), int(floor(q0.y.mul(255).add(0.5))), int(floor(q1.x.mul(255).add(0.5)))] as const;
      const face = int(textureLoad(reflTex, ivec2(kinds[0].mul(3).add(2), int(0))).x.add(0.5));
      const [own, second, over, cliff] = [numbersOf(kinds[0]), numbersOf(kinds[1]), numbersOf(kinds[2]), numbersOf(face)];
      const steepHere = float(1).sub(smoothstep(float(WALL_NZ - 0.05), float(WALL_NZ + 0.05), nrm.z));
      const mixed = (r: 0 | 1): N => mix(mix(mix(own[r], second[r], q0.z.mul(0.5)), cliff[r], steepHere), over[r], mix(q0.w, q0.w.mul(0.5), steepHere));
      vNumbersP.assign(mixed(0));
      vNumbersQ.assign(mixed(1));
      // Inside the finer level's square: collapse to its middle (triangles there have no area; see the fragment stage).
      const inset = uStep.mul(2).sub(1);
      const inner = d.x.greaterThan(t4.x.add(inset)).and(d.x.lessThan(t4.z.sub(inset))).and(d.y.greaterThan(t4.y.add(inset))).and(d.y.lessThan(t4.w.sub(inset)));
      // The ground's own horizon toward the sun: samples spaced in doubling steps over this level and coarser ones,
      // so two levels, whose cells are twice each other's, look at the same places.
      const s0 = t7.w.mul(float(2).pow(uK));
      const sunXY = vec2(uSun.x, uSun.y);
      const sunFlat = max(length(sunXY), 1e-4);
      const dir = sunXY.div(sunFlat);
      const best = float(-10).toVar();
      const sky = float(1).toVar();
      If(inner.not(), () => {
      if (march.sun > 0)
        Loop(march.sun, ({ i }: { i: N }) => {
          const dist = t7.w.mul(float(1.5)).mul(float(2).pow(float(i)));
          const qx = xy.x.add(dir.x.mul(dist));
          const qy = xy.y.add(dir.y.mul(dist));
          const kk = int(levelFor(uK, length(vec2(qx, qy)), s0));
          const zz = groundAtLevel(kk, qx, qy, true);
          best.assign(max(best, zz.sub(z).div(dist)));
        });
      // And the land round the site: a canyon's far wall or a range on the horizon, the same from every level.
      best.assign(max(best, farLand.rise(uEyeXY.add(xy), z.add(uEyeZ))));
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
      // The horizon itself goes to the pixels, which ask whether the sun clears it: a share of the sun worked out at the
      // corners gave a shadow's edge a tooth at every triangle.
      vShade.assign(vec2(atan(best), sky));
      const mid = placeAt(k, vec2(t4.x.add(t4.z).mul(0.5), t4.y.add(t4.w).mul(0.5)));
      // One cell of it runs on under the finer level's rim, falling away from it. The rim has a corner in the middle of each
      // of this level's edges, and rounding there left single pixels to neither: dashed pale lines over a lawn, sky seen
      // through the ground (RTX 4070, 30 Dec 2026). Flat's faces fall too: level with the rim they stood over the finer
      // level's own lines in a valley's floor, which broke into dots there (the same card, the same day).
      const past = d.x.greaterThan(t4.x.add(0.5)).and(d.x.lessThan(t4.z.sub(0.5))).and(d.y.greaterThan(t4.y.add(0.5))).and(d.y.lessThan(t4.w.sub(0.5)));
      const laid = kind === "wire" || kind === "spots" ? z : z.sub(select(past, s0.mul(uStep).mul(RIM_FALLS), float(0)));
      const place: N = select(inner, vec3(mid, laid), vec3(xy, laid));
      return kind === "spots" ? light.spotNear(place, nrm) : place;
    })();
    if (kind === "wire") ((m.vertexNode = light.lineAt(vNormal)), (m.depthNode = light.lineDepth(vNormal)));
    m.colorNode = Fn(() => {
      const k = int(uK);
      const t4 = P(k, 4);
      const d = vDelta;
      // Faces with fewer cells run on a little under the finer level's rim, whose cells need not end where theirs bend.
      const under: N = kind === "flat" || kind === "flat-lit" ? uStep.sub(1) : float(kind === "true" ? 1 : 0);
      Discard(d.x.greaterThan(t4.x.add(under)).and(d.x.lessThan(t4.z.sub(under))).and(d.y.greaterThan(t4.y.add(under))).and(d.y.lessThan(t4.w.sub(under))));
      // Where a true 3D piece takes the ground away (a cave's opening or mouth), nothing of the height map is drawn.
      const site = vec2(positionWorld.x, positionWorld.y).add(uEyeXY);
      // Only the holes the grid lists for this place, each by its own bounding circle first, then its exact shape.
      const span = uHoleBox.zw.sub(uHoleBox.xy);
      const muv = site.sub(uHoleBox.xy).div(max(span, vec2(1e-6, 1e-6)));
      const inBox = muv.x.greaterThanEqual(0).and(muv.x.lessThan(1)).and(muv.y.greaterThanEqual(0)).and(muv.y.lessThan(1));
      If(inBox, () => {
        const cell: N = textureLoad(holeTex, ivec2(floor(muv.mul(HOLE_GRID))));
        const first: N = int(cell.x.add(0.5));
        Loop({ start: int(0), end: int(cell.y.add(0.5)), type: "int", condition: "<" }, ({ i }: { i: N }) => {
          const li: N = first.add(i);
          const row: N = li.div(int(HOLE_GRID));
          const n: N = int(textureLoad(holeTex, ivec2(li.sub(row.mul(int(HOLE_GRID))), row)).z.add(0.5));
          const hr: N = n.div(int(HOLE_ROW));
          const hc: N = n.sub(hr.mul(int(HOLE_ROW))).mul(2);
          const a: N = textureLoad(holeTex, ivec2(hc, hr.add(int(HOLE_GRID))));
          const b: N = textureLoad(holeTex, ivec2(hc.add(1), hr.add(int(HOLE_GRID))));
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
      if (kind === "wire") return vec4(light.ink, light.wireShows(positionWorld, normalize(vNormal), P(int(uK), 7).w.mul(uStep)));
      if (kind === "spots") return light.spotLight(light.wireShows(positionWorld, normalize(vNormal), P(int(uK), 7).w.mul(uStep)));
      if (kind === "flat" || kind === "flat-lit") return light.faces[kind]();
      const lk: N = (texture(look, vUv) as N).depth(int(0));
      const nMesh = normalize(vNormal);
      // The mesh sits at the origin with the eye there, so the world position is the camera-relative point.
      const p = onFace(positionWorld);
      // GU4 materials. Where on the site: metres east and north of the site (`site`, worked out for the holes above).
      // The recipe of the nearest kernel sample, its edge with the next softened by noise (the dust picture read large).
      const jitter = vec2(kit(site.div(23.7), int(0)).x, kit(site.div(31.3).add(0.37), int(0)).x).sub(0.5).mul(1.2);
      const ruv = vUv.add(jitter.div(uN));
      const r0 = (texture(rec, ruv) as N).depth(int(0));
      const r1 = (texture(rec, ruv) as N).depth(int(1));
      // Steep ground takes its pictures on the wall itself, along it and up it, not projected from above (which drew a
      // pit's or a scarp's wall as one picture stretched down it, as sheets). The switch is a ragged line across the
      // slope (the dust picture as noise), so it is never one straight seam; no extra picture reads.
      const nh = vec2(nMesh.x, nMesh.y);
      const tW = wallAlong(nh, jitter.y);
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
      // How many of the picture's texels one pixel spans: the structure is read at its own size alone, until its shapes
      // are too small to see; from there on, and under it, the rough ground between the mesh and the pixel shows
      // (gpu-relief.ts), at every distance.
      const px = relief.pixel();
      const foot = px.foot.div(widthA).mul(FADE_TEXELS);
      const wNear = float(1).sub(smoothstep(float(KIT_FADE[0]), float(KIT_FADE[1]), foot));
      // Ripples lie on ground gentler than loose sand's rest, and not on the rocks and banks that stand through it.
      const steep = length(nh).div(max(nMesh.z, float(0.05)));
      const slips = steep.add(jitter.y.mul(0.1)).greaterThan(float(RIPPLES_TO));
      const lain = (kind: N): N => RIPPLED.reduce((k: N, [from, to]) => select(slips.and(kind.equal(int(from))), int(to), k), kind);
      // The sun's heading in the near picture's frame (the plane's axes, turned as `sr`), for the texels' own horizons.
      const axX = select(wall, vec3(tW.x, tW.y, 0), vec3(1, 0, 0));
      const axY = select(wall, normalize(vec3(0, 0, 1).sub((nMesh as N).mul(nMesh.z))), vec3(0, 1, 0));
      const nearH = hexKitH(uA, lain(ka), sunHeading(axX, axY, cd, sd));
      const aN = nearH.t;
      const texelLit = texelLitOf(nearH.h, nMesh, wNear);
      const grain: N = (texture(look, vUv) as N).depth(int(1));
      const rough = relief.at(plane, axX, axY, px, grain.w, uHurst, select(grain.w.greaterThan(NO_SLOPE + 1), textureLoad(reflTex, ivec2(ka0.mul(3).add(1), int(0))).y, float(0)));
      // Bumps lie flatter on ground already steep, as the levels' own do (ground-clipmap.ts, SLOPE_DAMP).
      const lies = max(float(1).div(float(1).add(dot(nh, nh).div(max(nMesh.z.mul(nMesh.z), float(1e-3))).mul(3))), float(0.35));
      const bN = hexKit(uA.add(vec2(0.5, 0.21)), lain(kb));
      const oN = hexKit(sr.div(widthO), lain(ko));
      const slope = (t: N): N => t.yz.sub(0.5).mul(2);
      // Heights as ranks; the second structure shows through where it stands higher (a height blend, not a fade).
      const hA: N = mix(rough.rank, aN.x, wNear);
      const tA: N = hA.add(float(1).sub(wb));
      const tB: N = mix(float(0.5), bN.x, wNear).add(wb);
      const top = max(tA, tB).sub(0.15);
      const ga = max(tA.sub(top), float(0));
      const gb = max(tB.sub(top), float(0)).mul(select(wb.greaterThan(0.004), float(1), float(0)));
      const gs = max(ga.add(gb), float(1e-4));
      const fa = ga.div(gs);
      const fb = gb.div(gs);
      const rank = hA.mul(fa).add(mix(float(0.5), bN.x, wNear).mul(fb));
      // The overlay (dust, snow) lies where the rank falls under the kernel's share, hollows first: its area is the share.
      const edge = mix(float(0.2), float(0.08), wNear);
      const cover: N = groundCover(share, rank, edge, px.foot);
      const sUnder: N = slope(aN).mul(fa.mul(wNear)).add(slope(bN).mul(fb.mul(wNear)));
      const sOver = slope(oN).mul(wNear);
      const sl: N = mix(sUnder, sOver, cover);
      // Back from the structure's turned frame to east and north (on a wall: along it and up it).
      const sx: N = cd.mul(sl.x).sub(sd.mul(sl.y)).add(rough.slope.x.mul(lies));
      const sy: N = sd.mul(sl.x).add(cd.mul(sl.y)).add(rough.slope.y.mul(lies));
      const upW = normalize(vec3(0, 0, 1).sub((nMesh as N).mul(nMesh.z)));
      const tilt = select(wall, vec3(tW.x, tW.y, 0).mul(sx).add(upW.mul(sy)), vec3(sx, sy, 0));
      const nrm0: N = normalize((nMesh as N).sub(tilt));
      const openSky: N = mix(float(1), mix(mix(aN.w, bN.w, fb), oN.w, cover), wNear).mul(rough.open);
      // Brightness between the kernel's samples: hollows darker, crests lighter, evenly both ways about the sample's own
      // reflectance (the rank is spread evenly round a half). Never on liquid. Fudge row gu4-patchy-brightness.
      const vary = rough.rank.sub(0.5).mul(2);
      // Rock and mantle each in their own colour, over their own shares of the ground: together the colour it has from
      // orbit (ground-relief.ts coverContrast).
      // Swept ground has lost its dust: what the mantle hid shows. With no air no dust ever settled in a mantle, and the
      // loose crust the jet broke up was darker than what is left (SWEPT_BRIGHT).
      const patchy = kit(site.div(11.3), int(0)).x.sub(kit(site.div(11.3).add(vec2(0.5, 0.29)), int(0)).x).mul(2);
      const swept = sweptAt(vec2(p.x, p.y), patchy);
      const tint = coverTint(grain.xyz, r0.w, cover.mul(float(1).sub(swept)));
      // A carpet of crowns: lit tops and the shade between them, evenly both ways about the wood's colour.
      const crowns = min(max(lk.w.negate(), float(0)).div(6), float(1)).mul(smoothstep(uCarpet.x, uCarpet.y, length(p)));
      const lumps = (size: number): N => {
        const v: N = site.div(size);
        const i: N = floor(v);
        const f: N = fract(v);
        const e = f.mul(f).mul(vec2(3, 3).sub(f.mul(2)));
        const h = (a: number, b: number): N => {
          const q: N = fract(vec3(i.x.add(a), i.y.add(b), i.x.add(a)).mul(vec3(0.1031, 0.103, 0.0973)));
          const r = q.add(dot(q, vec3(q.y, q.z, q.x).add(33.33)));
          return fract(r.x.add(r.y).mul(r.z));
        };
        // Gone before a lump is smaller than a pixel, so a far wood does not shimmer.
        const seen = float(1).sub(smoothstep(float(0.25), float(0.8), length(fwidth(v))));
        return mix(mix(h(0, 0), h(1, 0), e.x), mix(h(0, 1), h(1, 1), e.x), e.y).sub(0.5).mul(seen);
      };
      const dapple = lumps(11).add(lumps(47).mul(0.6)).mul(crowns).mul(CARPET_DAPPLE);
      const alb0 = max(lk.xyz.add(tint), vec3(0.003)).mul(clamp(float(1).add(dapple), float(0.35), float(1.65))).mul(float(1).add(vary.mul(MID_VARY).mul(select(lk.w.greaterThan(0.5), float(0), float(1))))).mul(float(1).add(swept.mul(uSweptBright)));
      // Worn ground: churned soil in place of the structure's own patchiness, darker in the ruts; under rain, standing
      // water where it lies low (the ruts and the structure's hollows), flat, so it mirrors the sky and the lamps.
      const worn = wornAt(vec2(p.x, p.y), patchy);
      const wet: N = light.wet ?? float(0);
      const pool = smoothstep(float(0.5), float(0.62), rank.oneMinus().mul(0.6).add(patchy.mul(0.25)).add(worn.y.mul(0.35))).mul(worn.x).mul(wet).mul(smoothstep(float(0.9), float(0.97), (nMesh as N).z));
      const own = dot(alb0, vec3(0.2126, 0.7152, 0.0722));
      const mud = vec3(max(own, float(MUD_LEAST))).mul(MUD_TINT).mul(float(1).sub(wet.mul(MUD_WET)));
      const churned = mix(alb0.mul(TRODDEN), mud, uSoil.mul(float(1).sub(smoothstep(float(SNOW_BRIGHT[0]), float(SNOW_BRIGHT[1]), own))));
      // A vehicle's ruts: trodden as worn ground is, and leaning in at their sides past where the mesh has their shape.
      const rut: N = rutAt(vec2(p.x, p.y), px.foot);
      const alb = mix(alb0, churned.mul(float(1).sub(worn.y.mul(0.35))).mul(float(1).sub(pool.mul(0.55))), worn.x).mul(mix(float(1), float(TRODDEN), rut.x));
      const ruts = rut.yz.mul(smoothstep(uRuts.y.mul(0.7), max(uRuts.y, float(1e-3)), length(p)));
      const nrm: N = normalize(mix((nrm0 as N).sub(vec3(ruts.x, ruts.y, 0)), vec3(0, 0, 1), pool.mul(0.95)));
      // The one reflectance model, with the numbers of the structure on top at this point.
      const kTop = select(cover.greaterThan(0.5), ko, select(fb.greaterThan(fa), kb, ka));
      const [topP, topQ] = numbersOf(kTop);
      const sunUp = asin(clamp(uSun.z, float(-1), float(1)));
      const clearSun = select(uSun.z.lessThan(-0.1), float(0), smoothstep(vShade.x.sub(uSunR), vShade.x.add(uSunR), sunUp));
      const sunPart = light.lit(sunReflectBy(mix(vNumbersP, topP, wNear), mix(vNumbersQ, topQ, wNear), alb, nrm, p), nrm, p, clearSun.mul(min(openSky.add(0.25), float(1))).mul(sunVisOf(light, p, nrm)).mul(mix(texelLit, float(1), max(cover, fb))), float(0));
      const skyPart = light.lit(alb, nrm, p, float(0), vShade.y.mul(openSky));
      return vec4(light.seen(sunPart.add(skyPart).add(bounceOf(light, alb, p, nrm).mul(openSky)), p), 1);
    })();
    return m;
  };
  const mats = { true: makeMaterial("true"), wire: makeMaterial("wire"), flat: makeMaterial("flat"), "flat-lit": makeMaterial("flat-lit"), spots: makeMaterial("spots") as PointsNodeMaterial };
  const meshes: Mesh[] = [];
  /** The same squares again for the filled Wireframe looks: their faces, under their lines. */
  const filled: Mesh[] = [];
  /** And their rows, Wireframe's lines. */
  const rows: LineSegments[] = [];
  /** Vector's bright points, a level's at a time, made when first asked for and again when their number of cells changes. */
  let dots: { cells: number; each: Sprite[] } | null = null;
  const dropDots = () => dots?.each.forEach((s) => (group.remove(s), s.geometry.dispose()));
  const dotsFor = (cells: number, grid: BufferGeometry): Sprite[] => {
    if (dots?.cells === cells) return dots.each;
    dropDots();
    const at = new InstancedBufferAttribute(grid.getAttribute("grid").array as Float32Array, 2);
    const each = rows.map((_, k) => {
      const s = dotSprite({}, mats.spots);
      s.geometry.setAttribute("grid", at);
      s.count = at.count;
      s.userData.level = k;
      s.renderOrder = 40 + k;
      group.add(s);
      return s;
    });
    dots = { cells, each };
    return each;
  };
  for (let k = 0; k < levels; k++) {
    const mesh = new Mesh(geom, mats.true);
    mesh.frustumCulled = false;
    mesh.userData.level = k;
    // Coarser first; the depth test sorts the rest (finer squares are cut out of coarser ones, so nothing overlaps).
    mesh.renderOrder = 10 + k;
    meshes.push(mesh);
    group.add(mesh);
    const face = new Mesh(geom, mats.flat);
    face.frustumCulled = false;
    face.userData.level = k;
    face.visible = false;
    filled.push(face);
    const row = new LineSegments(gridAt(1).rows, mats.wire);
    row.frustumCulled = false;
    row.userData.level = k;
    row.renderOrder = 10 + k;
    row.visible = false;
    rows.push(row);
    group.add(face, row);
  }

  const uploaded = new Int32Array(levels).fill(-1);
  let lookVersion = -1;
  let wornKey = "";
  /** The baked ground last placed: another one has counts of its own, so all that was sent for the last is sent again. */
  let placed: GroundClipmap | null = null;
  return {
    group,
    casters,
    setStanding(m) {
      standing.set(m);
      standingRefined = -1;
      standingFollowed = "";
    },
    place(c, f, budget = 0) {
      if (c !== placed) {
        placed = c;
        uploaded.fill(-1);
        lookVersion = standingRefined = -1;
        standingFollowed = "";
        used = [];
        // Some caves' cuts can stand in the same places with other rims.
        if (holeKey) holeKey = "another ground";
      }
      const above = f.eye[2] - (Number.isFinite(c.heightAt(f.eye[0], f.eye[1])) ? c.heightAt(f.eye[0], f.eye[1]) : f.eye[2]);
      const want = finestFor(c, above);
      const baked = c.update(f.eye[0], f.eye[1], want, budget);
      let finest = -1;
      for (let k = 0; k <= want && c.levels[k]!.filled; k++) finest = k;
      uEyeXY.value.set(f.eye[0], f.eye[1]);
      uEyeZ.value = f.eye[2];
      uSoil.value = c.s.tiles.some((t) => t.living) ? 1 : 0;
      const strips = nearestWorn(c.s.worn ?? [], f.eye[0], f.eye[1]);
      const key0 = `${strips.map((w) => `${w.ax},${w.ay},${w.bx},${w.by},${w.r},${w.ruts ?? ""}`).join()}|${f.eye[0]}|${f.eye[1]}`;
      if (key0 !== wornKey) {
        wornKey = key0;
        let [lx, ly, hx, hy] = [Infinity, Infinity, -Infinity, -Infinity];
        for (let i = 0; i < MAX_WORN; i++) {
          const w = strips[i];
          uWornR[i]!.value.set(w ? w.r : -1e6, w && (w.ruts ?? Math.hypot(w.bx - w.ax, w.by - w.ay) > 1) ? 1 : 0);
          if (!w) continue;
          uWornAB[i]!.value.set(w.ax - f.eye[0], w.ay - f.eye[1], w.bx - f.eye[0], w.by - f.eye[1]);
          lx = Math.min(lx, w.ax - w.r, w.bx - w.r);
          ly = Math.min(ly, w.ay - w.r, w.by - w.r);
          hx = Math.max(hx, w.ax + w.r, w.bx + w.r);
          hy = Math.max(hy, w.ay + w.r, w.by + w.r);
        }
        if (strips.length) uWornIn.value.set((lx + hx) / 2 - f.eye[0], (ly + hy) / 2 - f.eye[1], Math.hypot(hx - lx, hy - ly) / 2 + 4);
        else uWornIn.value.set(0, 0, -1);
      }
      const ruts = c.rutsNear(f.eye[0], f.eye[1]);
      ruts.forEach((g, i) => {
        const of = g.runs[0]!;
        (uRutIn.array[i] as Vector4).set(g.x - f.eye[0], g.y - f.eye[1], g.r, g.runs.length);
        (uRutOf.array[i] as Vector4).set(of.apart, of.half, Math.max(1e-3, of.side), of.depth);
        g.runs.forEach((r, k) => (uRutRun.array[i * RUTS_IN_GROUP + k] as Vector4).set(r.ax - f.eye[0], r.ay - f.eye[1], r.bx - f.eye[0], r.by - f.eye[1]));
      });
      uRuts.value.set(ruts.length, ruts.length ? c.rutsShaped(2 * ruts[0]!.runs[0]!.half + ruts[0]!.runs[0]!.side, finest) : 0);
      const bare = c.sweptNear(f.eye[0], f.eye[1], MAX_SWEPT);
      uSwept.forEach((u, i) => u.value.set(bare[i] ? bare[i]!.x - f.eye[0] : 0, bare[i] ? bare[i]!.y - f.eye[1] : 0, bare[i]?.r ?? 0));
      uSweptBright.value = c.s.air ? 0 : SWEPT_BRIGHT;
      uR.value = f.radius_m;
      uSun.value.set(f.sun[0], f.sun[1], f.sun[2]);
      uSunR.value = f.sun_radius;
      const all = c.s.holes ?? [];
      const key = all.length ? `${all.length}|${all[0]!.ax}|${all[0]!.ay}|${all[all.length - 1]!.bx}|${all[all.length - 1]!.by}` : "";
      if (key !== holeKey) {
        holeKey = key;
        const holes = all.slice(0, MAX_GROUND_HOLES);
        holes.forEach((h, n) => {
          const [a, b] = holeTexels(h);
          holeData.set(a, HOLES_AT + n * 8);
          holeData.set(b, HOLES_AT + n * 8 + 4);
        });
        const g = holeGridOf(holes);
        // A list past the texture's room keeps its first entries (never seen: a few thousand for nine caves).
        const L = Math.min(g.list.length, MAX_HOLE_LIST);
        holeData.fill(0, 0, HOLES_AT);
        for (let k = 0; k < HOLE_GRID * HOLE_GRID; k++) {
          const f = g.cells[k * 2]!;
          holeData[k * 4] = f;
          holeData[k * 4 + 1] = Math.max(0, Math.min(g.cells[k * 2 + 1]!, L - f));
        }
        for (let k = 0; k < L; k++) holeData[k * 4 + 2] = g.list[k]!;
        uHoleBox.value.set(g.box[0], g.box[1], g.box[2], g.box[3]);
        holeTex.needsUpdate = true;
      }
      const L0 = c.levels[0]!;
      if (L0.version !== lookVersion && L0.filled) {
        lookVersion = L0.version;
        for (let i = 0; i < n * n * 4; i++) lookData[i] = DataUtils.toHalfFloat(c.look[i]!);
        look.needsUpdate = true;
        for (let i = 0; i < n * n * 4; i++) lookData[n * n * 4 + i] = DataUtils.toHalfFloat(c.grain[i]!);
        uHurst.value = c.hurst;
        recData.set(c.recipe0);
        recData.set(c.recipe1, n * n * 4);
        rec.needsUpdate = true;
        used = [...new Set([...c.structuresUsed, ...[...c.structuresUsed].map(cliffOf)])];
        maker.want(used);
      }
      // The structure kit, a few rows a frame (the pictures this ground uses first); pictures made for an earlier
      // ground are already in the session's kit.
      for (const k of used) if (!kitIn.has(k) && kitHas(k)) putKit(k);
      if (maker.busy) for (const k of maker.step(2.5)) putKit(k);
      if (!maker.busy && kitIn.size < kinds) {
        // Then the rest, so a later place's ground has them ready.
        for (let k = 0; k < kinds; k++) if (!kitIn.has(k) && kitHas(k)) putKit(k);
        maker.want(Array.from({ length: kinds }, (_, k) => k).filter((k) => !kitIn.has(k)));
      }
      const data = heights.image.data as Float32Array;
      let dirty = false;
      const step = f.look === "wireframe" ? wireStride(n - 1, f.wire_detail) : 1;
      const grid = gridAt(step);
      uStep.value = step;
      const spots = f.look === "wireframe" && f.spots_px ? dotsFor(grid.cells, grid.rows) : null;
      if (spots) mats.spots.size = f.spots_px!;
      else dots?.each.forEach((s) => (s.visible = false));
      const places = [];
      for (let k = 0; k < levels; k++) {
        const L = c.levels[k]!;
        const on = k <= finest;
        meshes[k]!.visible = on && f.look === "true";
        rows[k]!.visible = on && f.look === "wireframe";
        rows[k]!.geometry = grid.rows;
        if (spots) spots[k]!.visible = on;
        const face = f.look === "wireframe" && (f.wire === "flat" || f.wire === "flat-lit") ? f.wire : null;
        filled[k]!.visible = on && face !== null;
        if (face) ((filled[k]!.material = mats[face]), (filled[k]!.geometry = grid.faces));
        if (f.look === "wireframe" && mats.wire.blending !== (f.spots_px ? AdditiveBlending : NormalBlending)) ((mats.wire.blending = f.spots_px ? AdditiveBlending : NormalBlending), (mats.wire.needsUpdate = true));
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
        paramData.set([pp ? pp.base - p.base : 0, Pl ? 1 : 0, ((L.ox % step) + step) % step, ((L.oy % step) + step) % step], o + 32);
      }
      params.needsUpdate = true;
      const drawn = finest + 1;
      const rocksDrawn = finest >= 0 ? rocks.place(c, f.eye, f.sun, f.look === "true", f.sun_radius) : 0;
      const grown = plants.place(c, f.eye, f.sun, f.look === "true" && finest >= 0, f.sun_radius, want);
      if (grown.far_m > 0) uCarpet.value.set(CARPET_FROM * grown.far_m, grown.far_m);
      // The rock's ground structure from the kernel's recipe once level 0 is baked (and again when it bakes anew).
      if (c.levels[0]!.filled && standingRefined !== c.levels[0]!.version) {
        standingRefined = c.levels[0]!.version;
        standing.refine((x, y) => c.recipeAt(x, y));
      }
      // A cave's rim and walls on the ground as it is drawn: only levels up to `finest` are, and the finer ones carry
      // what is stamped below the coarser (a pit's rim built on the finest stood 5 m off the drawn ground, its cut
      // edge a black band: RTX 4070, 16 Dec). Moved again when which levels draw over the rock changes.
      const fb = standing.followBox;
      if (fb && finest >= 0) {
        let key = String(finest);
        for (let k = 0; k <= finest; k++) {
          const L = c.levels[k]!;
          const s = 2 ** k;
          const a = c.nodeOfLocal(fb[0], fb[1]);
          const b = c.nodeOfLocal(fb[2], fb[3]);
          const [x0, x1] = [Math.min(a[0], b[0]) * s, Math.max(a[0], b[0]) * s];
          const [y0, y1] = [Math.min(a[1], b[1]) * s, Math.max(a[1], b[1]) * s];
          const [lx0, ly0, lx1, ly1] = [L.ox + 1, L.oy + 1, L.ox + n - 2, L.oy + n - 2];
          const whole = x0 >= lx0 && x1 <= lx1 && y0 >= ly0 && y1 <= ly1;
          const none = x1 < lx0 || x0 > lx1 || y1 < ly0 || y0 > ly1;
          // Where a level only partly covers the rock, its edge moving with the eye is not followed: that edge is
          // where the ground blends into the coarser level anyway, and following it re-read the rock at every step.
          key += `|${whole ? "w" : none ? "n" : "p"}`;
        }
        const restart = key !== standingFollowed;
        standingFollowed = key;
        if (restart || standingFollowing) standingFollowing = standing.follow((x, y) => c.heightAt(x, y, finest), restart);
      }
      standing.place(f.eye, f.look === "true");
      return { finest, drawn, triangles: drawn * grid.cells * grid.cells * 2, baked, rocks: rocksDrawn, rocks_version: rocks.version, busy: rocks.busy || grown.busy, standing: standing.triangles, plants: { ...grown, version: plants.version } };
    },
    dispose() {
      rocks.dispose();
      plants.dispose();
      standing.dispose();
      rec.dispose();
      kitTex.dispose();
      hzTex.dispose();
      reflTex.dispose();
      holeTex.dispose();
      for (const g of grids.values()) (g.faces.dispose(), g.rows.dispose());
      heights.dispose();
      look.dispose();
      params.dispose();
      mats.true.dispose();
      mats.wire.dispose();
      dropDots();
      mats.spots.dispose();
      mats.flat.dispose();
      mats["flat-lit"].dispose();
    },
  };
}

/** Cells on a side of the hole grid (gpu-ground's "which holes may be here" lookup). */
const HOLE_GRID = 512;
/** Holes a row of the holes' texels holds (two texels each). */
const HOLE_ROW = HOLE_GRID / 2;
/** The most holes, and list entries, the ground draws (far more than a site has: 9 caves made about 540, 16 Dec 2026). */
export const MAX_GROUND_HOLES = 32 * HOLE_ROW;
const MAX_HOLE_LIST = HOLE_GRID * HOLE_GRID;
/** Where the holes' own texels begin in the picture's numbers, under the grid. */
const HOLES_AT = HOLE_GRID * HOLE_GRID * 4;

/** A hole's two texels for the shader: (ax, ay, bx, by) and (half, shape, bounding radius, arch). */
export function holeTexels(h: { ax: number; ay: number; bx: number; by: number; half: number; arch?: number }): [number[], number[]] {
  const shape = h.arch !== undefined ? 2 : h.ax === h.bx && h.ay === h.by ? 1 : 0;
  return [[h.ax, h.ay, h.bx, h.by], [h.half, shape, Math.hypot(h.bx - h.ax, h.by - h.ay) / 2 + h.half + (h.arch ?? 0) + 0.01, h.arch ?? 0]];
}

/**
 * Over the box round `holes`, a grid of HOLE_GRID cells a side, each listing every hole that comes within it
 * (conservatively: within three quarters of a cell's diagonal), so a pixel tests exactly the holes that may take it
 * away and no others, however many holes the site has. `cells` holds (first list entry, count) per cell, row by row;
 * `list` the holes' indices. The box is (min x, min y, max x, max y), empty if no holes.
 */
export function holeGridOf(holes: readonly { ax: number; ay: number; bx: number; by: number; half: number; arch?: number }[]): { box: [number, number, number, number]; cells: Uint32Array; list: number[] } {
  const cells = new Uint32Array(HOLE_GRID * HOLE_GRID * 2);
  if (!holes.length) return { box: [0, 0, -1, -1], cells, list: [] };
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  // An arched hole reaches no further than its half-width and its rim.
  const R = (h: { half: number; arch?: number }) => h.half + (h.arch ?? 0);
  for (const h of holes) {
    x0 = Math.min(x0, h.ax - R(h), h.bx - R(h));
    y0 = Math.min(y0, h.ay - R(h), h.by - R(h));
    x1 = Math.max(x1, h.ax + R(h), h.bx + R(h));
    y1 = Math.max(y1, h.ay + R(h), h.by + R(h));
  }
  const tx = Math.max(1e-6, (x1 - x0) / HOLE_GRID);
  const ty = Math.max(1e-6, (y1 - y0) / HOLE_GRID);
  const pad = 0.75 * Math.hypot(tx, ty);
  const per: number[][] = [];
  holes.forEach((h, n) => {
    const ex = h.bx - h.ax;
    const ey = h.by - h.ay;
    const l2 = ex * ex + ey * ey;
    const r = R(h) + pad;
    const i0 = Math.max(0, Math.floor((Math.min(h.ax, h.bx) - r - x0) / tx));
    const i1 = Math.min(HOLE_GRID - 1, Math.floor((Math.max(h.ax, h.bx) + r - x0) / tx));
    const j0 = Math.max(0, Math.floor((Math.min(h.ay, h.by) - r - y0) / ty));
    const j1 = Math.min(HOLE_GRID - 1, Math.floor((Math.max(h.ay, h.by) + r - y0) / ty));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const px = x0 + (i + 0.5) * tx - h.ax;
        const py = y0 + (j + 0.5) * ty - h.ay;
        const t = l2 > 0 ? Math.max(0, Math.min(1, (px * ex + py * ey) / l2)) : 0;
        if (Math.hypot(px - t * ex, py - t * ey) <= r) (per[j * HOLE_GRID + i] ??= []).push(n);
      }
  });
  const list: number[] = [];
  per.forEach((l, c) => {
    if (!l) return;
    cells[c * 2] = list.length;
    cells[c * 2 + 1] = l.length;
    list.push(...l);
  });
  return { box: [x0, y0, x1, y1], cells, list };
}
