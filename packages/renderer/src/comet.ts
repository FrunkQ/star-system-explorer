// Comets in True (track SB5): an icy body's coma, dust tail and gas tail as the kernel works them out (`comet_light`,
// sse-small comet_light.rs): soft clouds of light, each with its place, its spread and how much light it sends. This
// file only turns them into the renderer's light cloud (gpu-light-cloud.ts) in real units. Nothing about how a comet
// looks is decided here but the camera's exposure, which is one number for every comet (`COMET_NIT`, fudge register).
import { say, sayNumber } from "../../ui-contract/src/index.ts";
import { lineLight } from "./line-colour.ts";
import { KM_LM_PER_W } from "./lights.ts";
import type { LightCloud } from "./gpu-light-cloud.ts";
import type { Vec3 } from "./frames.ts";

/** What an icy body gives off (sse-small `Activity`). */
export interface CometActivity {
  r_au: number;
  active: boolean;
  /** Why it sleeps, in words, where it has ice to ask about. */
  waiting?: string | null;
  dominant?: string | null;
  volatiles?: { id: string; production_per_s: number; onset_au: number }[];
  gas_kg_s: number;
  dust_kg_s: number;
  gas_speed_m_s: number;
  /** How far its gas gets before sunlight breaks it. */
  coma_km: number;
  ion_speed_km_s: number;
}

/** One soft cloud of a comet's light (sse-small `Puff`). */
export interface CometPuff {
  /** `dust`, or the radical or ion that glows. */
  of: string;
  /** From the body, metres, the system's frame. */
  at_m: [number, number, number];
  /** Covariance xx yy zz xy xz yz, m². */
  spread_m2: [number, number, number, number, number, number];
  /** Dust: candela for a lux of starlight at the body. What glows: watts, all ways together. */
  light: number;
}

/** The kernel's `comet_light` answer. */
export interface CometLight {
  body: string;
  star: string;
  r_m: [number, number, number];
  v_m_s: [number, number, number];
  activity: CometActivity;
  /** The bands each glows in: nm, and the share of its light. */
  glow_nm: Record<string, [number, number][]>;
  puffs: CometPuff[];
  each_time_round?: { gas_kg: number; dust_kg: number; layer_m: number };
}

/** Whether there is a coma or a tail to draw (dust let go before it fell asleep still shines). */
export const hasLight = (c: CometLight | undefined | null): c is CometLight => !!c && c.puffs.length > 0;

/**
 * The brightness, cd/m², a comet is drawn at full white for: its tail is ten million times fainter than the
 * sunlit face of its own nucleus, so a picture of it is a long exposure, as every photograph of one is. One number for
 * every comet, so a faint one looks faint beside a great one.
 */
export const COMET_NIT = 1e-4;
/** The brightest any one cloud's middle is drawn, over full white: the heart of the coma burns out, as on a photograph. */
const COMET_MOST = 1.6;

/** A covariance carried through a map's local stretch `j` (columns: where each axis goes). */
function carried(s: readonly number[], j: readonly Vec3[]): [number, number, number, number, number, number] {
  const [xx, yy, zz, xy, xz, yz] = s as [number, number, number, number, number, number];
  const m = [[xx, xy, xz], [xy, yy, yz], [xz, yz, zz]];
  const at = (a: number, b: number) => {
    let sum = 0;
    for (let p = 0; p < 3; p++) for (let q = 0; q < 3; q++) sum += j[p]![a]! * m[p]![q]! * j[q]![b]!;
    return sum;
  };
  return [at(0, 0), at(1, 1), at(2, 2), at(0, 1), at(0, 2), at(1, 2)];
}

/** How a comet stands in a picture. */
export interface CometStand {
  /** What its arrays are built for: the same key keeps them. */
  key: string;
  /** Starlight at the body, lux, and its colour (linear, luminance 1). */
  lux: number;
  star_rgb: readonly [number, number, number];
  /** Where a place this far from the body is drawn, in display units from where the body is drawn. */
  place: (from_body_m: Vec3) => Vec3;
  /** The view's linear units for one cd/m² where its exposure is set for brighter things: never drawn dimmer than that. */
  per_nit: number;
}

/** Its emitters, built once for a key. */
export interface CometDrawn {
  key: string;
  at: Float32Array;
  sigma: Float32Array;
  rgb: Float32Array;
  shape: Float32Array;
  scale: number;
}

/** The colour of what glows, for each watt of it. */
const hueOf = (bands: readonly [number, number][]): Vec3 => bands.reduce((a, [nm, share]) => lineLight(nm).map((x, k) => a[k]! + share * x) as Vec3, [0, 0, 0] as Vec3);
/** One cloud's whole light: lumens as linear colour (a white of 1 lumen is 1, 1, 1). */
const lightOf = (c: CometLight, p: CometPuff, lux: number, star: readonly [number, number, number]): Vec3 => {
  const [of, k] = p.of === "dust" ? [star, 4 * Math.PI * p.light * lux] : [hueOf(c.glow_nm[p.of] ?? []), KM_LM_PER_W * p.light];
  return [of[0] * k, of[1] * k, of[2] * k];
};

/** The comet as emitters in display units about where its body is drawn. */
export function cometDrawn(c: CometLight, s: CometStand): CometDrawn {
  const n = c.puffs.length;
  const out: CometDrawn = { key: s.key, at: new Float32Array(3 * n), sigma: new Float32Array(n), rgb: new Float32Array(3 * n), shape: new Float32Array(6 * n), scale: Math.max(1 / COMET_NIT, s.per_nit) };
  c.puffs.forEach((p, i) => {
    const [xx, yy, zz] = p.spread_m2;
    const wide = Math.sqrt(Math.max(1, (xx + yy + zz) / 3));
    // The map round the puff, by looking half its width each way: exact where the picture is to scale.
    const h = 0.5 * wide;
    const j = ([0, 1, 2] as const).map((k): Vec3 => {
      const [a, b] = [[...p.at_m], [...p.at_m]] as [Vec3, Vec3];
      a[k] += h;
      b[k] -= h;
      const [pa, pb] = [s.place(a), s.place(b)];
      return [(pa[0] - pb[0]) / (2 * h), (pa[1] - pb[1]) / (2 * h), (pa[2] - pb[2]) / (2 * h)];
    });
    const det = Math.abs(j[0]![0] * (j[1]![1] * j[2]![2] - j[1]![2] * j[2]![1]) - j[0]![1] * (j[1]![0] * j[2]![2] - j[1]![2] * j[2]![0]) + j[0]![2] * (j[1]![0] * j[2]![1] - j[1]![1] * j[2]![0]));
    const light = lightOf(c, p, s.lux, s.star_rgb);
    const at = s.place(p.at_m);
    out.at.set(at, 3 * i);
    out.sigma[i] = wide * Math.cbrt(det);
    out.shape.set(carried(p.spread_m2, j), 6 * i);
    for (let k = 0; k < 3; k++) out.rgb[3 * i + k] = light[k]! / (8 * Math.PI * Math.PI * wide * wide);
  });
  return out;
}

/** Those emitters as the light cloud of a picture, the body drawn at `at` from the eye and all of it `size` times larger. */
export const cometCloud = (d: CometDrawn, at: Vec3, size: number, pixel_sr: number): LightCloud => ({ key: d.key, at: d.at, sigma: d.sigma, rgb: d.rgb, shape: d.shape, origin: [-at[0] / size, -at[1] / size, -at[2] / size], size, scale: d.scale, most: COMET_MOST, pixel_sr });

/** How far its light reaches from the body, metres: nine tenths of its dust and gas by what is seen of it. */
export function cometReach_m(c: CometLight, lux: number): number {
  const far = c.puffs.map((p) => ({ d: Math.hypot(...p.at_m) + Math.sqrt(Math.max(...p.spread_m2.slice(0, 3))), nit: Math.max(...lightOf(c, p, lux, [1, 1, 1])) / Math.max(1, (p.spread_m2[0] + p.spread_m2[1] + p.spread_m2[2]) / 3) }));
  const seen = far.filter((x) => x.nit / (8 * Math.PI * Math.PI) > 0.05 * COMET_NIT);
  return Math.max(0, ...(seen.length ? seen : far).map((x) => x.d));
}

/** A CSS hex colour as linear 0..1. */
export function hexLinear(hex: string): [number, number, number] {
  const dec = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const m = hex.match(/[0-9a-f]{2}/gi) ?? ["ff", "ff", "ff"];
  return [dec(parseInt(m[0] ?? "ff", 16) / 255), dec(parseInt(m[1] ?? "ff", 16) / 255), dec(parseInt(m[2] ?? "ff", 16) / 255)];
}

/** A CSS hex colour as linear light of luminance 1. */
export function hexLight(hex: string): [number, number, number] {
  const c = hexLinear(hex);
  const y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  return y > 0 ? [c[0] / y, c[1] / y, c[2] / y] : [1, 1, 1];
}

const ICES: Record<string, string> = { h2o: "water ice", co2: "carbon dioxide ice", co: "carbon monoxide ice" };

/** A comet in words, for True's note. */
export function cometNote(name: string, c: CometLight, lux: number): string {
  const a = c.activity;
  if (!hasLight(c)) return "";
  const len = (m: number) => say(m, "length", { class: "star", what: "orbit" }, { sig: 2 }).text;
  const mass = (kg: number) => say(kg, "mass", undefined, { sig: 2 }).text;
  const wakes = a.active
    ? `${name} is awake: its ${ICES[a.dominant ?? ""] ?? "ice"} turns to gas at ${mass(a.gas_kg_s)} a second and carries off ${mass(a.dust_kg_s)} of dust.`
    : `${name} sleeps; what shines is dust it let go before.`;
  // A sunlit white wall at the body gives off lux / π.
  return `${wakes} Its light reaches ${len(cometReach_m(c, lux))}. Where each grain and molecule goes, and how brightly it shines, is the kernel's; the exposure is a long one, ${sayNumber(lux / Math.PI / COMET_NIT, 1)} times what its sunlit surface needs.`;
}
