// The material library on the GPU (YD9): a material from library.ts as one three.js node material, its textures
// built as TSL maths from their recipes (texture-recipe.ts, the same code the processor runs), worked out per pixel in
// real metres on the surface. No picture files, so nothing to load and nothing that smears when a part is stretched.
// One shader source for WebGPU and WebGL2; on WebGL2 (phones) see-through falls back to plain transparency and shimmer
// to a slight tint (design 10.3), nothing else changes.
//
// Surfaces carry their texture coordinates in metres (`uv`: along and around), which every mesh of built things
// gives (ship-mesh.ts, station-mesh.ts at a panel size of 1 m, builder-shapes.ts `metreUVs`).
//
// Edges of every piece are softened over the pixel's own footprint (fwidth), and where a texture's finest detail is
// smaller than a pixel the layer folds to the texture's average, so nothing shimmers at a distance and a kilometre
// radiator far away is its average colour.
//
// Materials sit in the one light system (track LT): the views light them with three.js lights as before, and a layer
// may pass `extraLight(n, p)` (gpu-lights.ts `lightOn`: n the world-space unit normal, p the camera-relative world
// position, in the drawing's units) whose result is added as albedo / π times it, beside the star's light and before
// exposure. The lamp set stays the layer's; a material only reads it.
import { Color, DoubleSide, FrontSide, Vector3, type Side } from "three";
import { MeshPhysicalNodeMaterial, type Node } from "three/webgpu";
import { abs, acos, cameraPosition, cameraViewMatrix, clamp, cross, dot, faceDirection, float, floor, fwidth, length, max, min, mix, normalView, normalize, positionView, positionWorld, sqrt, step, uniform, uv, vec3, vec4, cos, sin, normalWorld, normalWorldGeometry, pow, reflect, sign, exp, log } from "three/tsl";
import { luminance } from "../drive-light.ts";
import type { Library } from "./library.ts";
import type { Material, Resolved } from "./material.ts";
import { BARE, platingAt, USUAL_WEAR, type HullState, type Plated } from "./plating.ts";
import { roomsLit, SIMPLE_LIGHTS } from "../running-lights.ts";
import { roomBehind } from "./rooms.ts";
import { textureValue, type TOps } from "./texture-recipe.ts";

// TSL nodes carry their maths as methods; three's types for them are loose, so the node type stays loose here too.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** The texture operations as TSL nodes (the ladder's set, plus division and the pixel's footprint). */
export const TSL_T: TOps<N> = {
  k: (v) => float(v),
  add: (a, b) => a.add(b),
  sub: (a, b) => a.sub(b),
  mul: (a, b) => a.mul(b),
  div: (a, b) => a.div(b),
  floor: (a) => floor(a),
  abs: (a) => abs(a),
  min: (a, b) => min(a, b),
  max: (a, b) => max(a, b),
  step: (e, x) => step(e, x),
  sqrt: (a) => sqrt(a),
  sin: (a) => sin(a),
  cos: (a) => cos(a),
  exp: (a) => exp(a),
  log: (a) => log(a),
  fw: (a) => fwidth(a),
};

export interface MaterialOptions {
  /** Draw both faces (thin sheets: arrays, wings, open shells). */
  side?: "front" | "double";
  /** A material only this caller holds (one it will change, as a selected part's highlight). */
  own?: boolean;
  /** Something painted on the bare colour, under the material's layers, so its seams, grime and chips run over it. */
  paint?: (colour: N) => N;
  /** Something over all of it (an engine's soot). */
  over?: (colour: N) => N;
}

/** Which hull this is and how it has been used (plating.ts `HullState`), as a build says it. */
export interface HullIs {
  /** The craft's name: the same name, the same panels. */
  name?: string;
  wear?: number;
  fittings?: boolean;
}

/** A name as a whole number from 0 to 288. */
export function hullSeed(name: string): number {
  let key = 2166136261;
  for (const ch of name) key = Math.imul(key ^ ch.codePointAt(0)!, 16777619) >>> 0;
  return (key ^ (key >>> 15)) % 289;
}

/** A hull's state as uniforms, and how to set them. */
export function hullState(is: HullIs = {}): HullState<N> & { set(is: HullIs): void } {
  const [seed, wear, fittings] = [uniform(0), uniform(USUAL_WEAR), uniform(1)];
  const set = (h: HullIs) => {
    seed.value = hullSeed(h.name ?? "");
    wear.value = Math.max(0, Math.min(1, h.wear ?? USUAL_WEAR));
    fittings.value = h.fittings === false ? 0 : 1;
  };
  set(is);
  return { seed, wear, fittings, set };
}

/**
 * What there is round a craft for bright metal to reflect: the world it is beside, a disc of its own light in a dark sky (its
 * star is a light already, and shines in it as one). Uniforms, so a craft in flight sets them each frame.
 */
export interface Surround {
  /** The way to the world, the cosine of its half width in the sky, and the light it sends from each part of it. */
  readonly down: { value: Vector3 };
  readonly cos: { value: number };
  readonly light: { value: Color };
}
export function surround(): Surround {
  return { down: uniform(new Vector3(0, 0, -1)), cos: uniform(2), light: uniform(new Color(0, 0, 0)) };
}

/** The share of light every surface that is not metal sends back off its skin, met straight on (three's own, a refractive index of 1.5). */
const SKIN_SHINE = 0.04;
/** A colour darker than this gets a quarter or more of its light from its skin's shine. */
const DARK_PAINT = 4 * SKIN_SHINE;

/** The light a surface sends back of what is round it: the disc where the eye's ray bounces to, its edge as blurred as the surface is rough. */
function mirrored(s: Surround, colour: N, metal: N, rough: N): N {
  const eye = normalize(positionWorld.sub(cameraPosition));
  // How far inside the disc's edge the bounce lands, an angle.
  const wide = acos(clamp(s.cos as N, -1, 1));
  const inside = wide.sub(acos(clamp(dot(reflect(eye, normalWorld), s.down as N), -1, 1)));
  // A bounce turns twice as far as the surface leans. Creased film turns its own a long way from one pixel to the next, so
  // the edge is never sharper than that. And film is crumpled at every size: a crease drawn has finer ones on it that lean
  // about as much again, so its bounce is spread by its own lean.
  const lean = length(normalWorld.sub(normalWorldGeometry)).mul(2);
  const soft = rough.mul(rough).mul(2).add(0.01).add(max(min(fwidth(inside), 0.5), lean));
  // How much of what the pixel gathers the disc can fill: nearly all for a world close by, next to none for one far off.
  const disc = float(1).sub(s.cos as N);
  const share = clamp(disc.div(disc.add(rough.mul(rough).add(0.01))), 0, 1);
  // The share of a rough surface's small leanings (GGX, the same spread its star light has) that send the eye past the edge,
  // summed across it: a long fade, where a hard step drew foil in shade as black dashes.
  const seen = inside.div(sqrt(inside.mul(inside).add(soft.mul(soft)))).mul(0.5).add(0.5);
  // Schlick's rise to a mirror at a glancing angle, less on a rough surface.
  const edge = pow(clamp(float(1).add(dot(eye, normalWorld)), 0, 1), 5).mul(float(1).sub(rough));
  const f = mix(vec3(SKIN_SHINE), colour, metal);
  return f.add(vec3(1).sub(f).mul(edge)).mul(s.light as N).mul(seen).mul(share);
}

/** A library material as drawn, with the few things a view changes after it is made. */
export interface LibMaterial {
  readonly material: MeshPhysicalNodeMaterial;
  readonly resolved: Resolved;
  /** Glow added by the view (a radiator's heat, a shield in a pass, a selected part), linear colour times strength,
   * shaded by the material's own panel seams. */
  addGlow(rgb: readonly [number, number, number] | null, strength?: number): void;
}

export interface MaterialMaker {
  readonly library: Library;
  make(m: Material | string, o?: MaterialOptions): LibMaterial;
  /** How lit the craft is, 0 (every glow that is a light is dark) to 1: the more, the more of the rooms behind its windows are (running-lights.ts `indoorLights`). */
  setLights(k: number): void;
  /** Whose hull it is and how worn: its panels, their fittings and their edges. */
  setHull(is: HullIs): void;
  /** Let go of an `own` material. */
  release(m: LibMaterial): void;
  dispose(): void;
}

/** A layer's value at a point on the surface in metres, folded to its average where its finest detail is under about a pixel. */
function layerValue(library: Library, l: Resolved["layers"][number], coord: N, footprint: N): { v: N; mean: number } {
  const st = library.textureStats(l.texture)!;
  const p = coord.mul(1 / l.scale);
  const fold = clamp(footprint.div(st.finest_m * l.scale).sub(0.35).div(0.85), 0, 1);
  return { v: mix(textureValue(TSL_T, library.texture(l.texture)!, p.x, p.y), float(st.mean), fold), mean: st.mean };
}

/** What a layer does to the colour (library.ts `applyColour` on the GPU). */
const layered = (colour: N, l: Resolved["layers"][number], v: N): N => (l.tint ? mix(colour, vec3(...l.tint), v.mul(l.strength)) : colour.mul(v.mul(l.strength).add(1 - l.strength)));

/** A pixel's side on the surface, of the footprint (its two sides together). */
const PIXEL = 0.7;
const platedAt = (r: Resolved, coord: N, footprint: N, hull: HullState<N>, light = false): Plated<N> | null =>
  r.plating ? platingAt(TSL_T, r.plating, coord.x, coord.y, footprint.mul(PIXEL), hull, light) : null;
/** What plating does to the colour. */
const plated = (c: N, p: Plated<N> | null): N => (p ? mix(c.mul(vec3(p.warmth.add(1), 1, float(1).sub(p.warmth))).mul(p.tone), vec3(...BARE.colour), p.bare) : c);

/**
 * A library material's colour alone over a paint of the caller's own, for a view that lights things itself (the ground
 * view's one sun, sky and lamps: surface-lander.ts). `coord`: the point on the surface, metres.
 */
export function materialColour(library: Library, m: Material | string, paint: N, coord: N, hull?: HullState<N>): N {
  const footprint = length(fwidth(coord));
  const r = library.resolve(m);
  return r.layers.filter((l) => l.drives.includes("colour")).reduce((c, l) => layered(c, l, layerValue(library, l, coord, footprint).v), plated(paint, platedAt(r, coord, footprint, hull ?? hullState())));
}

/** A library material worked out at the pixel. */
interface SurfaceAt {
  colour: N;
  rough: N;
  metal: N;
  /** Metres; null where it has no relief. */
  height: N | null;
  plates: Plated<N> | null;
  /** How dark its seams make it, the share of its glow that shows, and what is cut through it (null: nothing). */
  seams: N;
  glowMask: N;
  cut: N | null;
}
function surfaceAt(library: Library, r: Resolved, coord: N, hull: HullState<N>, light: boolean, paint?: MaterialOptions["paint"]): SurfaceAt {
  let colour: N = vec3(...r.colour);
  if (paint) colour = paint(colour);
  let rough: N = float(r.roughness);
  let metal: N = float(r.metallic);
  let height: N = null;
  let glowMask: N = float(1);
  let seams: N = float(1);
  let cut: N = null;
  const footprint = length(fwidth(coord));
  const p = platedAt(r, coord, footprint, hull, light);
  if (p) {
    colour = plated(colour, p);
    seams = p.tone;
    rough = mix(clamp(rough.add(p.rough), 0.12, 1), BARE.rough, p.bare);
    metal = mix(metal, BARE.metal, p.bare);
    height = p.height_m;
  }
  for (const l of r.layers) {
    const { v, mean } = layerValue(library, l, coord, footprint);
    const k = l.strength;
    if (l.drives.includes("colour")) {
      colour = layered(colour, l, v);
      if (!l.tint) seams = seams.mul(v.mul(k).add(1 - k));
    }
    if (l.drives.includes("rough")) rough = clamp(rough.add(float(mean).sub(v).mul(0.4 * k)), 0.02, 1);
    if (l.drives.includes("metal")) metal = clamp(metal.add(v.sub(mean).mul(k)), 0, 1);
    if (l.drives.includes("relief")) height = (height ?? float(0)).add(v.mul(l.relief_m * k));
    if (l.drives.includes("glow")) glowMask = glowMask.mul(v.mul(k).add(1 - k));
    if (l.drives.includes("cut")) cut = (cut ?? float(1)).mul(v.mul(k).add(1 - k));
  }
  return { colour, rough, metal, height, plates: p, seams, glowMask, cut };
}

/** What a view that lights things itself needs to know of a surface beside its colour. `normal` is in the world's frame. */
export interface SurfaceLook {
  rough: N;
  metal: N;
  normal: N;
}
/** A library material whole, over a paint of the caller's own, for such a view (the ground view's). The drawing is in metres. */
export function materialLook(library: Library, m: Material | string, paint: N, coord: N, hull: HullState<N> = hullState()): SurfaceLook & { colour: N } {
  const s = surfaceAt(library, library.resolve(m), coord, hull, true, () => paint);
  const normal = s.height ? normalize(perturbed(s.height, float(1), s.plates ? { lean: s.plates.lean, coord } : null).transformNormalByInverseViewMatrix(cameraViewMatrix)) : normalize(normalWorld);
  return { colour: s.colour, rough: s.rough, metal: s.metal, normal };
}

/**
 * A colour with nothing see-through in it. three asks a material's colour for its alpha at every pixel of a shadow map
 * (Renderer `_getShadowNodes`), and would work the whole surface out again there to learn that it is 1.
 */
function solid(colour: N): N {
  const c = vec4(colour, 1);
  Object.defineProperty(c, "a", { value: float(1) });
  return c;
}

/**
 * One maker per drawing: materials with the same resolved look are made once and shared, so a ship is a handful of
 * materials and draw calls. `white` is the light a white surface sends back under the view's star in the drawing's
 * units, which a material's glow is measured against (design: glow 1 is as bright as a white surface in sunlight).
 */
export function materialMaker(library: Library, o: { backend: "webgpu" | "webgl2"; white?: number; extraLight?: (n: N, p: N) => N; /** The drawing's units in a metre, where it is not drawn in metres. */ per_m?: N; /** What bright metal reflects. */ surround?: Surround }): MaterialMaker {
  const shared = new Map<string, LibMaterial>();
  const owned = new Set<LibMaterial>();
  const [uLights, uRooms] = [uniform(1), uniform(roomsLit(SIMPLE_LIGHTS))];
  const hull = hullState();
  const white = o.white ?? 1;
  const phone = o.backend === "webgl2";

  function build(m: Material | string, side: Side, paint?: MaterialOptions["paint"], over?: MaterialOptions["over"]): LibMaterial {
    const r = library.resolve(m);
    const mat = new MeshPhysicalNodeMaterial({ side });
    const coord = uv();
    const { rough, metal, height, plates: p, seams, glowMask, cut, colour: bare } = surfaceAt(library, r, coord, hull, phone, paint);
    let colour = bare;
    if (over) colour = over(colour);
    // A shimmer on a phone: a slight cool tint where WebGPU would draw the thin film.
    if (phone && r.shimmer > 0) colour = colour.mul(vec3(1 - 0.06 * r.shimmer, 1 + 0.02 * r.shimmer, 1 + 0.12 * r.shimmer));
    mat.colorNode = solid(colour);
    mat.roughnessNode = rough;
    mat.metalnessNode = metal;
    if (height) mat.normalNode = perturbed(height, o.per_m ?? float(1), p ? { lean: p.lean, coord } : null);
    if (r.clearcoat > 0) (mat.clearcoat = r.clearcoat), (mat.clearcoatRoughness = r.clearcoat_roughness);
    if (r.sheen > 0) (mat.sheen = r.sheen), (mat.sheenColor = new Color(...r.sheen_colour)), (mat.sheenRoughness = 0.6);
    if (r.shimmer > 0 && !phone) (mat.iridescence = r.shimmer), (mat.iridescenceIOR = 1.3), (mat.iridescenceThicknessMinimum = r.shimmer_nm[0]), (mat.iridescenceThicknessMaximum = r.shimmer_nm[1]);
    if (r.brushed > 0) (mat.anisotropy = r.brushed), (mat.anisotropyRotation = (r.brushed_deg * Math.PI) / 180);
    if (r.see_through > 0) {
      if (phone) {
        mat.transparent = true;
        mat.opacity = 1 - 0.85 * r.see_through;
        mat.colorNode = solid(colour.mul(vec3(...r.tint)));
        mat.depthWrite = false;
      } else {
        mat.transmission = r.see_through;
        mat.thickness = r.thickness_m;
        mat.ior = r.ior;
        mat.attenuationColor = new Color(...r.tint);
        mat.attenuationDistance = Math.max(r.thickness_m, 1e-3) * 4;
      }
    }
    if (cut) {
      mat.opacityNode = cut;
      mat.alphaTest = 0.5;
    }
    // Glow: the material's own (a light follows the craft's power), the view's added glow shaded by the seams, and
    // the light system's lamps on the surface.
    const uAdd = uniform(new Vector3(0, 0, 0));
    const own = r.glow > 0 ? vec3(...r.glow_colour).mul(r.glow * white).mul(glowMask).mul(r.glow_is === "light" ? uLights : 1).mul(r.rooms_m ? roomBehind(r.rooms_m, r.glow_is === "light" ? uRooms : float(roomsLit(SIMPLE_LIGHTS))) : 1) : null;
    let emissive: N = uAdd.mul(seams);
    if (own) emissive = emissive.add(own);
    if (o.extraLight) emissive = emissive.add(colour.mul(float(1).sub(metal)).mul(1 / Math.PI).mul(o.extraLight(normalWorld, positionWorld.sub(cameraPosition))));
    // Pale paint sends back too little of it to be worth the sums. On a dark one (heat tiles) the shine of the skin is near
    // as much as its colour sends back. Plating may be bare metal at its edges, but not on a phone.
    if (o.surround && (r.metallic >= 0.3 || luminance(r.colour) < DARK_PAINT || r.clearcoat > 0 || (p && !phone))) emissive = emissive.add(mirrored(o.surround, colour, metal, rough));
    mat.emissiveNode = emissive;
    return {
      material: mat,
      resolved: r,
      addGlow(rgb, strength = 1) {
        uAdd.value.set(rgb ? rgb[0] * strength : 0, rgb ? rgb[1] * strength : 0, rgb ? rgb[2] * strength : 0);
      },
    };
  }

  return {
    library,
    make(m, opt = {}) {
      const side = opt.side === "double" ? DoubleSide : FrontSide;
      if (opt.own || opt.paint || opt.over) {
        const lm = build(m, side, opt.paint, opt.over);
        owned.add(lm);
        return lm;
      }
      const key = `${opt.side ?? "front"}|${JSON.stringify(library.resolve(m))}`;
      let lm = shared.get(key);
      if (!lm) shared.set(key, (lm = build(m, side)));
      return lm;
    },
    setLights(k) {
      uLights.value = k > 0 ? 1 : 0;
      uRooms.value = roomsLit(k);
    },
    setHull: (is) => hull.set(is),
    release(m) {
      if (owned.delete(m)) m.material.dispose();
    },
    dispose() {
      for (const m of shared.values()) m.material.dispose();
      for (const m of owned) m.material.dispose();
      shared.clear();
      owned.clear();
    },
  };
}

/**
 * The surface normal tilted by a height worked out per pixel (Mikkelsen 2010, bump mapping unparametrised surfaces:
 * the height's screen derivatives against the surface's), in view space as three's normalNode wants it. `h` is in metres,
 * `per_m` the drawing's units in one. `lean`: a flat slope along and round the surface, which has no edge to break on.
 */
function perturbed(h: N, per_m: N, flat: { lean: [N, N]; coord: N } | null): N {
  const sx = normalize(positionView.dFdx());
  const sy = normalize(positionView.dFdy());
  const n = normalView;
  const r1 = cross(sy, n);
  const r2 = cross(n, sx);
  const det = dot(sx, r1).mul(faceDirection);
  // Scale the derivatives by the pixel's size so the tilt is the slope.
  const px = max(length(positionView.dFdx()), 1e-9);
  const py = max(length(positionView.dFdy()), 1e-9);
  const rise = (d: "dFdx" | "dFdy"): N => (flat ? h[d]().add(flat.coord.x[d]().mul(flat.lean[0])).add(flat.coord.y[d]().mul(flat.lean[1])) : h[d]());
  const grad = sign(det).mul(r1.mul(rise("dFdx").mul(per_m).div(px)).add(r2.mul(rise("dFdy").mul(per_m).div(py))));
  return normalize(abs(det).mul(n).sub(grad));
}
