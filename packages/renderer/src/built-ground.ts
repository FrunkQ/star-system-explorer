// MG16: the ground on a ringworld, a spun Dyson sphere or a Birch planet as a picture: the kernel's own plan of it
// (`built_ground`), each cell in the colour of what is there. One picture for the card and for True. It is a plan seen
// from far off, not ground to stand on.
import type { BuiltGround } from "../../ui-contract/src/index.ts";

type Rgb = readonly [number, number, number];

/** A stretch of ground ready to draw: sRGB, and in the fourth byte how brightly it is lit after dark. */
export interface GroundPicture {
  /** The same again, and it is the same picture. */
  key: string;
  lie: BuiltGround["lie"];
  long: number;
  wide: number;
  /** How often it is laid end to end round the structure. */
  stretches: number;
  /** From one edge to the other, metres. */
  wide_m: number;
  /** The share of it with cloud over it: none where water boils away. */
  clouds: number;
  rgba: Uint8Array;
}

// What bare things look like from orbit, linear light: open sea, pack ice, damp soil, dry soil, roofs and roads, works.
const SEA: Rgb = [0.012, 0.04, 0.075];
const ICE: Rgb = [0.62, 0.68, 0.72];
const SOIL: Rgb = [0.13, 0.09, 0.055];
const SAND: Rgb = [0.36, 0.26, 0.15];
const CITY: Rgb = [0.2, 0.19, 0.18];
const WORKS: Rgb = [0.09, 0.085, 0.085];
const GREEN: Rgb = [0.045, 0.085, 0.025];

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const srgb = (x: number) => Math.round(255 * Math.min(1, x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055));
/** One of a run of even draws. */
const draw = (i: number) => {
  let h = Math.imul(i ^ (i >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};

/** The colour of a zone in the open, linear light: what grows there over the soil it grows in. */
export function zoneColour(z: BuiltGround["zones"][number], plants: Rgb | null): Rgb {
  if (z.boiled) return SAND;
  if (z.use === "sea") return z.frozen ? ICE : SEA;
  if (z.use === "city") return CITY;
  if (z.use === "industry") return WORKS;
  const green = Math.min(1, z.green ?? 0);
  const leaf = plants ?? GREEN;
  const soil = mix(SAND, SOIL, z.use === "dry" ? 0.15 : z.use === "mid" ? 0.6 : 1);
  // Grass and crops are lighter than woods, whose tops shade each other.
  const trees = Math.min(1, z.trees ?? 0);
  const open: Rgb = [leaf[0] * 1.9 + 0.02, leaf[1] * 1.7 + 0.01, leaf[2] * 1.5];
  return mix(soil, mix(open, mix(leaf, [0, 0, 0], 0.25), trees), green * (z.use === "farm" ? 0.8 : 0.92));
}

/** The kernel's plan as a picture. */
export function groundPicture(g: BuiltGround, map: string, key: string): GroundPicture {
  const at = atob(map);
  const { long, wide } = g.cells;
  const colours = g.zones.map((z) => zoneColour(z, g.plants?.rgb ?? null));
  const rgba = new Uint8Array(long * wide * 4);
  for (let i = 0; i < long * wide; i++) {
    const k = at.charCodeAt(i);
    const z = g.zones[k]!;
    const c = colours[k]!;
    // Fields and blocks are never quite one colour.
    const shade = z.use === "sea" ? 1 + 0.12 * (draw(i) - 0.5) : 1 + 0.35 * (draw(i) - 0.5);
    for (let j = 0; j < 3; j++) rgba[i * 4 + j] = srgb(c[j]! * shade);
    rgba[i * 4 + 3] = z.use === "city" ? 150 + 105 * draw(i + 7) : z.use === "industry" ? 90 * draw(i + 7) : 0;
  }
  const all = g.zones.reduce((n, z) => n + z.share, 0);
  const clouds = all > 0 ? g.zones.reduce((n, z) => n + (z.boiled ? 0 : z.share), 0) / all : 0;
  // Its cities stand on ground as hot as the rest: with a sea boiled off there is no cloud over them either.
  const dry = g.zones.some((z) => z.use === "sea" && z.boiled) && g.zones.every((z) => z.use !== "sea" || z.boiled);
  return { key, clouds: dry ? 0 : clouds, lie: g.lie, long, wide, stretches: g.stretches, wide_m: g.wide_m, rgba };
}

/** Does a structure have ground anyone could plan? */
export const canHaveGround = (settings: Readonly<Record<string, number>>): boolean => settings["sea_share"] !== undefined;
