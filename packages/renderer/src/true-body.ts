// A body's face in True: one door for every view that draws a body in True (the system's 3D, the size comparison's
// lineup and gallery), so a look added here (a giant's bands, a haze, plumes, frosts, a star's glow) shows in all of
// them at once with no second code path. It takes what is known of the body and gives the GpuItem fields that draw it;
// the view keeps only where the body is and how big. Pure, apart from a cache of ring profiles by key.
import { smallBodyColour, smallBodyMesh, type SmallFigure } from "./small-body.ts";
import type { GpuItem } from "./gpu.ts";
import type { AuroraDraw } from "./aurora.ts";
import type { Vec3 } from "./frames.ts";
import { kernelProfile, ringProfile, type KernelRing, type RingBand, type RingLookData } from "./rings.ts";
import type { TrueTexture } from "./true-look.ts";
import type { CloudDecks } from "./cloud-cover.ts";
import type { DeckTime } from "./gpu-cloud-decks.ts";
import { drawnGlow, hotGlow } from "./hot-glow.ts";
import { plumeBrightness, plumeGrains, type PlumeFacts } from "./plumes.ts";
import { flowFace, type AirFlow } from "./true-air.ts";
import { airLuts, type AirLuts, type AirShape } from "./air-luts.ts";
import { constant } from "../../ui-contract/src/index.ts";

export interface TrueBody {
  /** Unique among what is drawn: keys the textures and ring profiles uploaded once. */
  key: string;
  /** A star draws by its own light. */
  star: boolean;
  /** The colour when nothing better is known (a star's, or the view's plain grey for a world not read yet). */
  colour: string;
  /** The body's mean radius, metres (rings are drawn in units of it). */
  radius_m?: number;
  /** Its own surface, read from the kernel (`trueSurface`). */
  surface?: TrueTexture;
  /** Its rings, as the ring data holds them. */
  rings?: readonly RingBand[];
  /** Its north pole in the drawing's frame: its rings lie in its equator. */
  pole: Vec3;
  /** A star's living face for this moment (star-now.ts `liveFace` or `drawStarNow`): churning cells, spots, flares. */
  face?: GpuItem["face"];
  /**
   * Its own heat (hot-glow.ts): its temperature and its star's (temperature, radius, distance). A world at or over
   * the Draper point glows by Planck against its own daylight.
   */
  heat?: { t_k: number; star?: { t_k: number; r_m: number; d_m: number } | null };
  /** Its plumes from the kernel's surface record (plumes.ts), with the light's and the eye's directions from it. */
  plumes?: { facts: PlumeFacts; toLight: Vec3; toEye: Vec3 };
  /**
   * The winds its face is carried by (a giant's, from `readTrueFace`), and how long after the face was read the
   * drawing is, in the body's own seconds: the bands slide at their jets' speeds and the storms turn (VP-A1).
   */
  flow?: { flow: AirFlow; dt_s: number };
  /**
   * A giant's face rolled on the GPU by its jets while the clock runs (gpu-face-roll.ts, JB7): its winds and how long
   * after the face's date the drawing is, seconds. Unlike `flow`, no new picture is made: the GPU reads it rolled.
   */
  roll?: { flow: AirFlow; since_s: number };
  /** Its clouds and haze alone (true-air.ts `AirLook.clouds`), drawn as a lit layer over `surface` (VP-A4). */
  clouds?: TrueTexture;
  /**
   * PQ-CL2: the kernel's next picture of its decks and the picture clock's time now (seconds since the campaign's
   * epoch): the decks roll from `clouds.decks` (read for its own `at_s`) toward this one by their zonal winds.
   */
  cloudsNext?: CloudDecks | null;
  cloudsAt_s?: number;
  /** Its air in its own radius (true-air.ts `readTrueAir`): the rim and terminator (VP-A3). */
  air?: AirShape;
  /**
   * A small body's own figure from the kernel (`small_body`, sse-small `Figure` with its albedo and weathering): drawn
   * as that shape, seeded by `key` (use the body's address), instead of a sphere.
   */
  figure?: SmallFigure;
  /**
   * Its ring, whole, from the kernel (`ring_structure`, VP-R3): zones, gaps and wave trains placed by its moons,
   * optical depth across it and its grains' colour. When given it is drawn instead of `rings`, and lit per pixel (VP-R2).
   */
  ring_kernel?: KernelRing;
  /** How much its spin flattens it (true-shape.ts `readTrueShape`, TA6). */
  flatten?: number;
  /** A locked moon's three semi-axes over its mean radius, x toward its host (true-shape.ts `readTrueShape`, P10b). */
  stretch?: [number, number, number];
  /** Toward its host in the drawing's space, for `stretch` when the view gives no spin frame. */
  toward?: Vec3;
  /** Its aurora under the view's exposure (aurora.ts `exposeAurora`), drawn as shells round its pole. */
  aurora?: AuroraDraw | null;
  /** Its seas' glint, as the kernel works it out (weather op `glint`: slope variance and reflectance), when read. */
  sea?: { slope_variance?: number; normal_reflectance?: number };
}

/** The GPU fields of a body's True face. */
export type TrueLook = Pick<GpuItem, "colour" | "shines" | "surface" | "rings" | "face" | "mesh" | "clouds" | "air" | "glow" | "plumes" | "flatten" | "stretch" | "toward" | "pole" | "glint" | "aurora">;

// Whether a surface has any liquid ground, worked out once per picture.
const wetSeen = new WeakMap<object, boolean>();
function hasLiquid(t: TrueTexture): boolean {
  const c = t.faces;
  if (!c) return false;
  let w = wetSeen.get(c);
  if (w === undefined) wetSeen.set(c, (w = c.faces.some((f) => !!f && f.wet)));
  return w;
}

/** A surface texture's mean colour, 0..1 (sRGB bytes over 255; a tint, not a measurement). */
export function meanColour(t: TrueTexture): [number, number, number] {
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let i = 0; i < t.data.length; i += 4 * 17) ((r += t.data[i]!), (g += t.data[i + 1]!), (b += t.data[i + 2]!), n++);
  return n ? [r / n / 255, g / n / 255, b / n / 255] : [0.5, 0.5, 0.5];
}

type Profile = { inner: number; outer: number; width: number; data: Uint8ClampedArray; assumed: boolean; look?: RingLookData };
const profiles = new Map<string, Profile | null>();
// The air's look-up tables, worked out once per world and air (about a tenth of a second each).
const tables = new Map<string, AirLuts>();

/**
 * The rings' profile for a body, worked out once per body, rings and surface: their colour is the world's own mean
 * surface colour when its surface has been read, else a neutral grey (the ring data carries no colour yet: fudge
 * register, "Rings in True").
 */
function ringsOf(b: TrueBody): (Profile & { key: string }) | null {
  if (!(b.radius_m && b.radius_m > 0)) return null;
  const k = b.ring_kernel;
  if (k && k.profile.tau.length) {
    // One texture per world for its kernel ring (the ring shadow binds it once: PR 617's seam); a new answer for the
    // same world, at the same size, is a new key only when its numbers change.
    let sum = 0;
    for (let i = 0; i < k.profile.tau.length; i += 7) sum += k.profile.tau[i]!;
    const key = `${b.key}|kring|${k.profile.tau.length}|${k.profile.lo_m}|${k.profile.hi_m}|${k.zones.length}|${sum}`;
    if (!profiles.has(key)) {
      const p = kernelProfile(k);
      profiles.set(key, { inner: p.inner_m / b.radius_m, outer: p.outer_m / b.radius_m, width: p.width, data: p.data, assumed: p.assumed, look: p.look });
    }
    const p = profiles.get(key);
    return p ? { ...p, key } : null;
  }
  if (!b.rings?.length) return null;
  const key = `${b.key}|${JSON.stringify(b.rings)}|${b.radius_m}|${b.surface ? "s" : "-"}`;
  if (!profiles.has(key)) {
    const p = ringProfile(b.rings, b.surface ? meanColour(b.surface) : [0.5, 0.5, 0.5], 512);
    profiles.set(key, p ? { inner: p.inner_m / b.radius_m, outer: p.outer_m / b.radius_m, width: p.width, data: p.data, assumed: p.assumed } : null);
  }
  const p = profiles.get(key);
  return p ? { ...p, key } : null;
}

/** Whether a body's rings are drawn at a fallback depth or brightness (for the view's note). */
export function ringsAssumed(b: TrueBody): boolean {
  return ringsOf(b)?.assumed ?? false;
}

// Each picture handed in gets a number of its own, so a new picture under the same key is uploaded (gpu.ts keeps one
// texture a key and uploads again only when the version changes): a giant's stirred still arriving after its first
// face was never shown (AC-ProArt, 28 Nov).
const pictureIds = new WeakMap<TrueTexture, number>();
let pictures = 0;
const pictureId = (t: TrueTexture): number => {
  let n = pictureIds.get(t);
  if (n === undefined) pictureIds.set(t, (n = ++pictures));
  return n;
};

/**
 * PQ-CL2: where the picture clock stands between a world's two cloud pictures. The share of the next is how far the
 * clock has come from the last's date toward the next's; each is rolled from its own date. With no time or no dated
 * picture, the decks as read.
 */
/** How far a lone key (no next yet) is carried by its winds, seconds: a day. */
const CARRY_ALONE_S = constant("day");

function decksNow(b: TrueBody): { next?: CloudDecks | null; time?: DeckTime } {
  const a = b.clouds?.decks;
  const t = b.cloudsAt_s;
  if (!a || !(b.radius_m && b.radius_m > 0)) return {};
  // Undated or no clock: the decks as read, unrolled, but with the world's radius (the tops' heights need it, RM1).
  if (t === undefined || a.at_s === undefined) return { next: null, time: { since_a_s: 0, since_b_s: 0, b_share: 0, radius_m: b.radius_m } };
  const n = b.cloudsNext && b.cloudsNext.at_s !== undefined && b.cloudsNext.at_s > a.at_s ? b.cloudsNext : null;
  const gap = n ? n.at_s! - a.at_s : CARRY_ALONE_S;
  const share = n ? (t - a.at_s) / gap : 0;
  // A key is carried no further than the gap between keys: while a fresh key is still being read, the picture waits
  // rather than shearing the jets' rows apart over many days of wind.
  const carry = (s: number) => Math.max(-gap, Math.min(gap, s));
  return { next: n, time: { since_a_s: carry(t - a.at_s), since_b_s: n ? carry(t - n.at_s!) : 0, b_share: share, radius_m: b.radius_m } };
}

/** A body's face in True. */
export function trueLook(b: TrueBody): TrueLook {
  const out: TrueLook = { colour: b.colour };
  if (b.star) out.shines = true;
  if (b.star && b.face) out.face = b.face;
  if (b.surface) {
    const f = b.flow;
    // Carried by its winds: a new picture each time asked, uploaded into the same texture by its version.
    if (f && f.dt_s && b.radius_m && b.radius_m > 0)
      out.surface = { key: b.key, texture: flowFace(b.surface, f.flow, { radius_m: b.radius_m, dt_s: f.dt_s }), version: `${pictureId(b.surface)}:${f.dt_s}` };
    else if (b.roll && b.radius_m && b.radius_m > 0 && b.roll.flow.rowEast.length)
      out.surface = { key: b.key, texture: b.surface, version: pictureId(b.surface), roll: { since_s: b.roll.since_s, radius_m: b.radius_m, rowEast: b.roll.flow.rowEast, ...(b.roll.flow.storms ? { storms: b.roll.flow.storms } : {}) } };
    else out.surface = { key: b.key, texture: b.surface, version: pictureId(b.surface) };
  }
  // Liquid ground glints in its star's light (gpu-shade.ts): drawn on the face pictures, which carry where it is wet.
  if (!b.star && b.surface && hasLiquid(b.surface)) out.glint = { ...(b.sea?.slope_variance !== undefined ? { slope_variance: b.sea.slope_variance } : {}), ...(b.sea?.normal_reflectance !== undefined ? { normal_reflectance: b.sea.normal_reflectance } : {}) };
  if (!b.star && b.flatten && b.flatten > 0) ((out.flatten = b.flatten), (out.pole = b.pole));
  if (!b.star && b.stretch && !b.figure) {
    out.stretch = b.stretch;
    out.pole = b.pole;
    if (b.toward) out.toward = b.toward;
  }
  // No air and no cloud: no clouds layer. Its clear sphere catches the star's light, a faint round disc behind a small
  // body's lump (Phobos, 1 Jan 2027). With air it stays: the clock may bring clouds to a clear sky.
  if (!b.star && b.clouds && (b.air || !b.clouds.clear)) out.clouds = { key: `${b.key}|clouds`, texture: b.clouds, ...decksNow(b) };
  if (!b.star && b.air) {
    const key = `${b.key}|air|${b.air.beta.join(",")}|${b.air.absorb?.join(",") ?? ""}|${b.air.scale_height}|${b.air.haze ? `${b.air.haze.tau},${b.air.haze.albedo.join(",")}` : ""}`;
    if (!tables.has(key)) tables.set(key, airLuts(b.air));
    out.air = { key, shape: b.air, luts: tables.get(key)! };
  }
  const r = b.star ? null : ringsOf(b);
  if (r) out.rings = { key: r.key, inner: r.inner, outer: r.outer, normal: b.pole, width: r.width, data: r.data, ...(r.look ? { look: r.look } : {}) };
  if (!b.star && b.heat) {
    const g = drawnGlow(hotGlow(b.heat.t_k, b.heat.star));
    if (g) out.glow = g.rgb;
  }
  if (!b.star && b.plumes && b.radius_m) {
    const p = b.plumes;
    const unit = (v: Vec3) => {
      const l = Math.hypot(v[0], v[1], v[2]) || 1;
      return [v[0] / l, v[1] / l, v[2] / l] as Vec3;
    };
    // The light travels from the star to the plume, then to the eye: back-lit when the star is behind the plume.
    const l = unit(p.toLight);
    const e = unit(p.toEye);
    const cosPhase = -(l[0] * e[0] + l[1] * e[1] + l[2] * e[2]);
    const brightness = plumeBrightness(p.facts, cosPhase);
    if (brightness > 0) out.plumes = { points: turnToPole(plumeKept(b.key, p.facts, b.radius_m), b.pole), brightness };
  }
  if (!b.star && b.aurora?.layers.length) out.aurora = { key: `${b.key}|aurora`, draw: b.aurora, pole: b.pole };
  if (b.figure && !b.star) {
    out.mesh = smallBodyMesh(b.figure, b.key);
    if (!b.surface) out.colour = smallBodyColour(b.figure);
  }
  return out;
}

// A plume's grains are made once per body and its facts (they are a drawing's, deterministic).
const grains = new Map<string, Float32Array>();
function plumeKept(key: string, f: PlumeFacts, radius_m: number): Float32Array {
  const k = `${key}|${JSON.stringify(f)}|${radius_m}`;
  let g = grains.get(k);
  if (!g) grains.set(k, (g = plumeGrains(f, radius_m)));
  return g;
}

/** Points in the body's own frame (+z its pole) turned so +z lies along `pole` in the drawing's frame. */
function turnToPole(pts: Float32Array, pole: Vec3): Float32Array {
  const l = Math.hypot(pole[0], pole[1], pole[2]) || 1;
  const z: Vec3 = [pole[0] / l, pole[1] / l, pole[2] / l];
  const a: Vec3 = Math.abs(z[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const xr: Vec3 = [a[1] * z[2] - a[2] * z[1], a[2] * z[0] - a[0] * z[2], a[0] * z[1] - a[1] * z[0]];
  const xl = Math.hypot(xr[0], xr[1], xr[2]) || 1;
  const x: Vec3 = [xr[0] / xl, xr[1] / xl, xr[2] / xl];
  const y: Vec3 = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  const out = new Float32Array(pts.length);
  for (let i = 0; i < pts.length; i += 3) {
    const [u, v, w] = [pts[i]!, pts[i + 1]!, pts[i + 2]!];
    for (let k = 0; k < 3; k++) out[i + k] = u * x[k]! + v * y[k]! + w * z[k]!;
  }
  return out;
}
