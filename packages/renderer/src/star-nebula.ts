// A dying star's outer layers as they leave it: the kernel's planetary nebula (`read_nebulae`: how far the shell has
// gone, how thick it is, the light its gas gives off line by line) drawn as light in space on the one Light mechanism
// (gpu-light-cloud.ts), so it can be watched from outside as it grows past the planets and then from inside.
//
// What is the kernel's: the shell's radius, thickness, stretch and every line's power. Its brightness here is only that
// power shared over the shell: thin glowing gas sends its light every way, so each part's light is its share of the
// whole, and the rim is brighter than the middle because the line of sight runs through more of it. What is a
// drawing's: the wisps, which move light about the shell and never add any (fudge register, "A dying star's shell").
import { LINES, say, sayNumber, type ShedShell } from "../../ui-contract/src/index.ts";
import type { LightCloud } from "./gpu-light-cloud.ts";
import type { Vec3 } from "./frames.ts";
import { cieXyz, linesRgb } from "./line-colour.ts";
import { cross, unit } from "./plant-shapes.ts";
import { KM_LM_PER_W } from "./lights.ts";
import { volumeTile } from "./volume-tile.ts";

/** How many soft clouds the shell is made of, and how unevenly the light is shared among them (0: evenly). */
const PARTS = 520;
const WISPS = 0.75;
/** Each cloud's width along the shell, over its radius: wide enough that neighbours run together. */
const ALONG = 0.1;
/** The shared cloudy detail (volume-tile.ts) laid through the shell: times it repeats in a radius, and its finer layings. */
const DETAIL = { to_a_radius: 0.8, finer: 2.7, layings: 2, bend: 0.05 } as const;
/**
 * The brightest the shell is drawn, on the view's scale (a star's face is 1). In its first years it is brighter than a
 * sunlit world, and a camera set for the worlds would show it burnt out: it is held at this, and the note says by how much.
 */
export const SHELL_BRIGHTEST = 0.6;
/** Fainter than this on the view's scale it cannot be told from black, and is not drawn. */
const SHELL_FAINTEST = 2e-4;

/** The light of the shell's lines as the eye takes it: lumens in all, and its colour (linear, unit luminance). */
export function shellLight(s: Pick<ShedShell, "lines">): { lumens: number; rgb: Vec3 } {
  const known = s.lines.flatMap((l) => {
    const at_m = LINES.find((x) => x.id === l.line)?.at_m;
    return at_m && l.power_w > 0 ? [{ at_m, power_w: l.power_w }] : [];
  });
  const lumens = known.reduce((a, l) => a + KM_LM_PER_W * l.power_w * cieXyz(l.at_m * 1e9)[1], 0);
  const c = linesRgb(known);
  const y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  return { lumens, rgb: y > 0 ? [c[0] / y, c[1] / y, c[2] / y] : [0, 0, 0] };
}

/**
 * The shell's brightness through its middle, cd/m²: its light spread evenly over a sphere's face, seen from outside.
 * All its lumens go out over 4π, so its mean over the disc it covers is lumens / (4π · πr²).
 */
export const shellLuminance = (s: Pick<ShedShell, "lines" | "radius_m">): number => shellLight(s).lumens / (4 * Math.PI * Math.PI * s.radius_m * s.radius_m);

const shapes = new Map<string, { at: Float32Array; sigma: Float32Array; shape: Float32Array; phase: Float32Array; weight: Float32Array }>();
/** Where the shell's clouds lie at unit radius, how wide each is, and its share of the light (all adding to 1). */
function shapeOf(seed: string, thickness: number, elongation: number) {
  const key = `${seed}|${thickness}|${elongation}`;
  const hit = shapes.get(key);
  if (hit) return hit;
  let h = Number.parseInt(seed.slice(-8) || "1", 16) >>> 0 || 1;
  const next = () => {
    h = (Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0;
    const x = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
    return ((x ^ (x >>> 15)) >>> 0) / 4294967296;
  };
  // Broad unevenness: a few waves across the shell, each its own way and strength.
  const waves = Array.from({ length: 7 }, (_, k) => {
    const z = 2 * next() - 1;
    const a = 2 * Math.PI * next();
    const q = Math.sqrt(1 - z * z);
    const turns = 2 + k * 1.3;
    return { d: [q * Math.cos(a) * turns, q * Math.sin(a) * turns, z * turns], from: 2 * Math.PI * next() };
  });
  // Where in the detail's tile the star stands: a cell of its own, and between the planes the noise is laid on, which
  // seen edge on from near the star would draw straight creases across the picture.
  const from = [0, 1, 2].map(() => Math.floor(4 * next()) / 4 + 0.094);
  const at = new Float32Array(3 * PARTS);
  const sigma = new Float32Array(PARTS);
  const shape = new Float32Array(6 * PARTS);
  const phase = new Float32Array(4 * PARTS);
  const weight = new Float32Array(PARTS);
  const golden = Math.PI * (3 - Math.sqrt(5));
  let sum = 0;
  for (let i = 0; i < PARTS; i++) {
    const z = 1 - (2 * (i + 0.5)) / PARTS;
    const q = Math.sqrt(1 - z * z);
    const p = [q * Math.cos(i * golden), q * Math.sin(i * golden), z] as const;
    const r = 1 + thickness * (next() - 0.5);
    at.set([p[0] * r, p[1] * r, p[2] * r * elongation], 3 * i);
    // Flat to the shell: as deep as its gas (a slab of that thickness has this spread), as wide as fills the gaps.
    const wide = ALONG * (0.8 + 0.5 * next());
    const deep = thickness / Math.sqrt(12);
    sigma[i] = wide;
    const [t2, d2] = [wide * wide, deep * deep - wide * wide];
    shape.set([t2 + d2 * p[0] * p[0], t2 + d2 * p[1] * p[1], t2 + d2 * p[2] * p[2], d2 * p[0] * p[1], d2 * p[0] * p[2], d2 * p[1] * p[2]], 6 * i);
    // One field of detail through the whole shell, fixed in it: it grows with the gas.
    const d = DETAIL.to_a_radius;
    phase.set([at[3 * i]! * d + from[0]!, at[3 * i + 1]! * d + from[1]!, at[3 * i + 2]! * d + from[2]!, d], 4 * i);
    let w = 0;
    for (const v of waves) w += Math.sin(v.d[0]! * p[0] + v.d[1]! * p[1] + v.d[2]! * p[2] + v.from);
    weight[i] = Math.exp(WISPS * (w / Math.sqrt(waves.length / 2)) * 0.8);
    sum += weight[i]!;
  }
  for (let i = 0; i < PARTS; i++) weight[i]! /= sum;
  if (shapes.size > 8) shapes.clear();
  const made = { at, sigma, shape, phase, weight };
  shapes.set(key, made);
  return made;
}

/**
 * The shell as a light cloud round the star at `at` (camera-relative, display units), `size` display units in radius.
 * `per_nit` is the view's scale: its linear units for one cd/m² at the exposure the worlds are lit for. Null when it
 * is too faint to show. `holds` is how bright and how faint the view can show it, where its exposure is not set for it.
 */
export function shellCloud(s: ShedShell, at: Vec3, size: number, per_nit: number, pixel_sr: number, holds: { brightest: number; faintest: number } = { brightest: SHELL_BRIGHTEST, faintest: SHELL_FAINTEST }): LightCloud | null {
  const light = shellLight(s);
  const mean = shellLuminance(s) * per_nit;
  if (!(mean > holds.faintest) || !(s.radius_m > 0 && size > 0)) return null;
  const shape = shapeOf(s.seed, s.thickness_m / s.radius_m, s.elongation);
  const rgb = new Float32Array(3 * PARTS);
  for (let i = 0; i < PARTS; i++) {
    // A round emitter's whole light is its luminance at the middle × 8π²σ² (gpu-light-cloud.ts).
    const l = shape.weight[i]! / (8 * Math.PI * Math.PI * shape.sigma[i]! ** 2);
    for (let c = 0; c < 3; c++) rgb[3 * i + c] = l * light.rgb[c]!;
  }
  const held = Math.min(1, holds.brightest / mean);
  return { key: `shed|${s.star}|${s.seed}|${s.age_s}`, at: shape.at, sigma: shape.sigma, shape: shape.shape, phase: shape.phase, detail: { tile: volumeTile(), finer: DETAIL.finer, layings: DETAIL.layings, bend: DETAIL.bend }, rgb, origin: [-at[0], -at[1], -at[2]], size, scale: (light.lumens / (s.radius_m * s.radius_m)) * per_nit * held, pixel_sr };
}

/** Dots along a side of the cube a world's far sky takes the shell in: a quarter of a degree each; the shell is soft. */
export const SHELL_CUBE = 384;
/** And for a picture that may take its time (a film): 226 MB of light while it lasts, so never for a live view. */
export const SHELL_CUBE_FINE = 1536;

type Axes = readonly [Vec3, Vec3, Vec3];
/** The second cube's axes in the first's: turned so that corners stand where sides stood. */
const [R2, R3, R6] = [Math.SQRT1_2, 1 / Math.sqrt(3), 1 / Math.sqrt(6)];
const CORNERWISE: Axes = [[R2, -R2, 0], [R6, R6, -2 * R6], [R3, R3, R3]];

/** The same shell from a world inside or beside it (GD2), for the far sky behind that world's air. */
export interface ShellSky {
  /** Dots along a side of each cube. */
  dots: number;
  /** The one drawing of the shell (`shellCloud`), about an eye standing where the world is, its mean brightness 1. */
  cloud: LightCloud;
  /** What that brightness is, over the star's light at the top of the air. */
  gain: number;
  /** Its light on level ground, over the star's: red, green, blue. */
  on_ground: Vec3;
  /**
   * The axes of the two cubes it is drawn into, in the cloud's frame. Each part of the shell is drawn flat to the side of
   * a cube it falls on, so sides meet unevenly: the first cube faces the star, a corner of the second does, and a line of
   * sight near an edge of one is read from the other.
   */
  cubes: readonly [Axes, Axes];
}

/**
 * The shell as a world `orbit_m` from the star sees it, the star lying along `star` (a unit direction in the frame the
 * space view draws in) and giving `lux` there. Nothing is held back: the ground's own exposure opens and closes for it.
 */
export function shellOver(s: ShedShell, orbit_m: number, star: Vec3, lux: number, fine = false): ShellSky | null {
  const mean = shellLuminance(s);
  if (!(mean > 0 && orbit_m > 0 && lux > 0)) return null;
  const dots = fine ? SHELL_CUBE_FINE : SHELL_CUBE;
  const cloud = shellCloud(s, star, s.radius_m / orbit_m, 1 / mean, (2 / dots) ** 2, { brightest: Number.POSITIVE_INFINITY, faintest: 0 });
  if (!cloud) return null;
  // The light through a point at distance d from the middle of a glowing sphere of radius r falls as the mean of 1/s²
  // over the sphere, ln((r + d) / |r − d|) / (2 r d), its own depth being as near as any of it comes. A sky as bright
  // all over puts a quarter of that on level ground.
  const { lumens, rgb } = shellLight(s);
  const [r, d] = [s.radius_m, orbit_m];
  const near = Math.log((r + d) / Math.max(Math.abs(r - d), s.thickness_m / 2)) / (2 * r * d);
  const k = ((lumens / (4 * Math.PI)) * Math.max(0, near)) / 4 / lux;
  const side: Vec3 = Math.abs(star[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const x = unit(cross(side, star));
  const first: Axes = [x, cross(star, x), star];
  const second = CORNERWISE.map((v) => [0, 1, 2].map((k) => v[0] * first[0][k]! + v[1] * first[1][k]! + v[2] * first[2][k]!)) as unknown as Axes;
  return { dots, cubes: [first, second], cloud: { ...cloud, key: `${cloud.key}|sky${dots}` }, gain: mean / lux, on_ground: [k * rgb[0], k * rgb[1], k * rgb[2]] };
}

/** The shell in words, for the view's note. */
export function shellNote(s: ShedShell, per_nit: number): string {
  const mean = shellLuminance(s) * per_nit;
  const since = s.age_s > 0 ? `after ${say(s.age_s, "time", undefined, { sig: 2 }).text}` : "as it leaves";
  const where = `The star's outer layers are leaving as a glowing shell: ${say(s.radius_m, "length", { class: "star", what: "orbit" }, { sig: 2 }).text} out ${since}, at ${say(s.speed_m_s, "speed", undefined, { sig: 2 }).text}.`;
  if (!(mean > SHELL_FAINTEST)) return `${where} It has spread too thin to show at the exposure the worlds are lit for.`;
  return `${where} Its light is the kernel's, line by line; the wisps are a drawing's.${mean > SHELL_BRIGHTEST ? ` Drawn ${sayNumber(mean / SHELL_BRIGHTEST, 2)} times dimmer than at the exposure the worlds are lit for, so it does not burn out the picture.` : ""}`;
}
