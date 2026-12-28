// A material (YD9, the Yard design 10.3): everything a modern graphics card can do with a surface, as data
// (`sse.material/1`). Colour, metal, roughness, clear coat, sheen, shimmer (a thin film whose colour turns with the
// angle), brushed metal, see-through (clear or tinted, with a thickness), glow, cut-outs, and up to four texture
// layers on top. A material may start from another (`base`) and change only what it says, so a part can name a shipped
// material with no more than its id.
//
// The coating is the one thing here physics may read (sunlight absorbed, heat shed). Everything else is looks, and a
// look never fakes a fact: the renderer never reads `coating`, and nothing that works out a figure reads the rest.
// The coating rows themselves are not on the data sheet yet (the ship sums thread owns the heat sums), so the field is
// reserved and the shipped materials leave it out rather than name rows that do not exist.

import { checkPlating, type Plating } from "./plating.ts";
import { validId } from "./texture-recipe.ts";

export const MATERIAL_FORMAT = "sse.material/1";
/** At most this many texture layers on one material (design 10.3). */
export const MAX_LAYERS = 4;
/** A base chain may run this deep (a material on a material on a shipped one...). */
export const MAX_BASE_DEPTH = 6;

export type Rgb = [number, number, number];
/** What a texture layer changes on the surface. */
export const DRIVES = ["colour", "relief", "rough", "metal", "glow", "cut"] as const;
export type Drive = (typeof DRIVES)[number];

export interface Layer {
  /** A texture's id: the library's or the pack's own. */
  texture: string;
  /** Multiplies every size in the texture (its panels are this many times bigger); default 1. */
  scale?: number;
  /** How much it shows (0 to 1); default 1. */
  strength?: number;
  /** What it changes; default colour only. */
  drives?: Drive[];
  /** Colour where the texture is high (linear, 0 to 1): two-colour patterns such as hazard stripes and camouflage.
   * Without it the texture darkens the surface where it is low (seams, grime). */
  tint?: Rgb;
  /** Height of the relief where the texture is high, in metres (driving relief); default 5 mm. */
  relief_m?: number;
}

export interface Material {
  format?: typeof MATERIAL_FORMAT;
  id: string;
  name?: string;
  /** Start from this material (the library's or the pack's own) and change only what is said here. */
  base?: string;
  /** Linear albedo, 0 to 1 (never a display colour). */
  colour?: Rgb;
  metallic?: number;
  roughness?: number;
  clearcoat?: number;
  clearcoat_roughness?: number;
  sheen?: number;
  sheen_colour?: Rgb;
  /** Thin-film colour that turns with the angle (iridescence), 0 to 1, over a film from shimmer_nm[0] to [1] thick. */
  shimmer?: number;
  shimmer_nm?: [number, number];
  /** Brushed metal (anisotropy), 0 to 1, its streaks turned by brushed_deg from the surface's first direction. */
  brushed?: number;
  brushed_deg?: number;
  /** See-through, 0 (solid) to 1 (clear), tinted by `tint`, as thick as thickness_m, bending light by ior. */
  see_through?: number;
  tint?: Rgb;
  thickness_m?: number;
  ior?: number;
  /** Light given out, as a multiple of what the star's light makes of a white surface; coloured by glow_colour. */
  glow?: number;
  glow_colour?: Rgb;
  /** A glow that is a light (a window, a sign) goes dark when the craft's power is off; "always" never does. */
  glow_is?: "light" | "always";
  /** Its glow is lit rooms seen through it, each this wide, high and deep, m (rooms.ts); null: a base's are taken off. */
  rooms_m?: [number, number, number] | null;
  /** Physics: a coating row's id (sunlight absorbed, heat shed). Never read by the renderer. */
  coating?: string;
  /** Laid in panels, each a little its own (plating.ts); null: a base's plating is taken off. Under its layers. */
  plating?: Plating | null;
  layers?: Layer[];
  why?: string;
}

/** A material with every field worked out (its base chain applied, defaults filled). */
export interface Resolved {
  id: string;
  name: string;
  colour: Rgb;
  metallic: number;
  roughness: number;
  clearcoat: number;
  clearcoat_roughness: number;
  sheen: number;
  sheen_colour: Rgb;
  shimmer: number;
  shimmer_nm: [number, number];
  brushed: number;
  brushed_deg: number;
  see_through: number;
  tint: Rgb;
  thickness_m: number;
  ior: number;
  glow: number;
  glow_colour: Rgb;
  glow_is: "light" | "always";
  rooms_m: [number, number, number] | null;
  coating: string | null;
  plating: Plating | null;
  layers: ResolvedLayer[];
}

export interface ResolvedLayer {
  texture: string;
  scale: number;
  strength: number;
  drives: Drive[];
  tint: Rgb | null;
  relief_m: number;
}

export const DEFAULTS: Omit<Resolved, "id" | "name"> = {
  colour: [0.6, 0.6, 0.6],
  metallic: 0,
  roughness: 0.6,
  clearcoat: 0,
  clearcoat_roughness: 0.1,
  sheen: 0,
  sheen_colour: [1, 1, 1],
  shimmer: 0,
  shimmer_nm: [250, 650],
  brushed: 0,
  brushed_deg: 0,
  see_through: 0,
  tint: [1, 1, 1],
  thickness_m: 0.01,
  ior: 1.5,
  glow: 0,
  glow_colour: [1, 1, 1],
  glow_is: "light",
  rooms_m: null,
  coating: null,
  plating: null,
  layers: [],
};

/** Apply a material over the one it starts from. `find` looks a base up by id (the library's or the pack's). */
export function resolveMaterial(m: Material, find: (id: string) => Material | undefined): Resolved {
  const chain: Material[] = [m];
  const seen = new Set([m.id]);
  let at = m;
  while (at.base) {
    const b = find(at.base);
    if (!b || seen.has(b.id) || chain.length > MAX_BASE_DEPTH) break;
    chain.unshift(b);
    seen.add(b.id);
    at = b;
  }
  // Records may come from a screen's reactive state (a proxy, which structuredClone refuses): copy as plain JSON.
  const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
  const out: Resolved = { id: m.id, name: m.name ?? m.id, ...plain(DEFAULTS) };
  for (const c of chain) {
    for (const k of Object.keys(DEFAULTS) as (keyof typeof DEFAULTS)[]) {
      if (k === "layers" || k === "coating") continue;
      const v = (c as unknown as Record<string, unknown>)[k];
      if (v !== undefined) (out as unknown as Record<string, unknown>)[k] = plain(v);
    }
    if (c.coating !== undefined) out.coating = plain(c.coating);
    if (c.layers) out.layers = c.layers.map((l) => ({ texture: l.texture, scale: l.scale ?? 1, strength: l.strength ?? 1, drives: [...(l.drives ?? ["colour"])], tint: l.tint ? plain(l.tint) : null, relief_m: l.relief_m ?? 0.005 }));
    if (c.name && c === m) out.name = c.name;
  }
  return out;
}

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isRgb = (v: unknown) => Array.isArray(v) && v.length === 3 && v.every((x) => isNum(x) && x >= 0 && x <= 1);

const RANGES: Record<string, [number, number]> = {
  metallic: [0, 1],
  roughness: [0, 1],
  clearcoat: [0, 1],
  clearcoat_roughness: [0, 1],
  sheen: [0, 1],
  shimmer: [0, 1],
  brushed: [0, 1],
  brushed_deg: [-360, 360],
  see_through: [0, 1],
  thickness_m: [0, 100],
  ior: [1, 3],
  glow: [0, 100],
};
const COLOURS = ["colour", "sheen_colour", "tint", "glow_colour"];

/** The format check (shared cases: tests/formats/sse.material-1.json): the reasons a material is refused, or none. An
 * unknown field is a reason, never dropped. References to bases and textures are checked by the library, which knows
 * what exists (library.ts `checkRefs`). */
export function checkMaterial(m: unknown): string[] {
  if (!m || typeof m !== "object" || Array.isArray(m)) return ["a material must be an object"];
  const t = m as Record<string, unknown>;
  const why: string[] = [];
  const known = new Set(["format", "id", "name", "base", "coating", "plating", "layers", "why", "shimmer_nm", "glow_is", "rooms_m", ...COLOURS, ...Object.keys(RANGES)]);
  for (const k of Object.keys(t)) if (!known.has(k)) why.push(`unknown field "${k}"`);
  if (t.format !== undefined && t.format !== MATERIAL_FORMAT) why.push(`format must be "${MATERIAL_FORMAT}"`);
  if (typeof t.id !== "string" || !validId(t.id)) why.push("id must be a-z, 0-9, '-' and '.', starting with a letter or digit, at most 64 characters");
  if (t.base !== undefined && (typeof t.base !== "string" || !validId(t.base))) why.push("base must be a material's id");
  if (t.base !== undefined && t.base === t.id) why.push("a material cannot start from itself");
  if (t.coating !== undefined && (typeof t.coating !== "string" || !validId(t.coating))) why.push("coating must be a coating row's id");
  if (t.name !== undefined && (typeof t.name !== "string" || t.name.length > 80)) why.push("name must be text of at most 80 characters");
  if (t.why !== undefined && (typeof t.why !== "string" || t.why.length > 400)) why.push("why must be text of at most 400 characters");
  for (const c of COLOURS) if (t[c] !== undefined && !isRgb(t[c])) why.push(`${c} must be three numbers from 0 to 1 (linear)`);
  for (const [k, [lo, hi]] of Object.entries(RANGES)) if (t[k] !== undefined && (!isNum(t[k]) || (t[k] as number) < lo || (t[k] as number) > hi)) why.push(`${k} must be from ${lo} to ${hi}`);
  if (t.shimmer_nm !== undefined) {
    const v = t.shimmer_nm;
    if (!Array.isArray(v) || v.length !== 2 || !v.every((x) => isNum(x) && x >= 50 && x <= 2000) || v[0] > v[1]) why.push("shimmer_nm must be two thicknesses from 50 to 2000 nm, thinner first");
  }
  if (t.glow_is !== undefined && t.glow_is !== "light" && t.glow_is !== "always") why.push('glow_is must be "light" or "always"');
  if (t.rooms_m !== undefined && t.rooms_m !== null && (!Array.isArray(t.rooms_m) || t.rooms_m.length !== 3 || !t.rooms_m.every((x) => isNum(x) && x >= 0.1 && x <= 100))) why.push("rooms_m must be three sizes from 0.1 to 100 m: wide, high, deep");
  if (t.plating !== undefined && t.plating !== null) why.push(...checkPlating(t.plating));
  if (t.layers !== undefined) {
    if (!Array.isArray(t.layers) || t.layers.length > MAX_LAYERS) why.push(`layers must be a list of at most ${MAX_LAYERS}`);
    else t.layers.forEach((l, i) => why.push(...checkLayer(l).map((w) => `layer ${i + 1}: ${w}`)));
  }
  return why;
}

function checkLayer(l: unknown): string[] {
  if (!l || typeof l !== "object" || Array.isArray(l)) return ["must be an object"];
  const t = l as Record<string, unknown>;
  const why: string[] = [];
  for (const k of Object.keys(t)) if (!["texture", "scale", "strength", "drives", "tint", "relief_m"].includes(k)) why.push(`unknown field "${k}"`);
  if (typeof t.texture !== "string" || !validId(t.texture)) why.push("texture must be a texture's id");
  if (t.scale !== undefined && (!isNum(t.scale) || t.scale < 1e-3 || t.scale > 1e5)) why.push("scale must be from 0.001 to 100000");
  if (t.strength !== undefined && (!isNum(t.strength) || t.strength < 0 || t.strength > 1)) why.push("strength must be from 0 to 1");
  if (t.relief_m !== undefined && (!isNum(t.relief_m) || t.relief_m < 0 || t.relief_m > 10)) why.push("relief_m must be from 0 to 10");
  if (t.tint !== undefined && !isRgb(t.tint)) why.push("tint must be three numbers from 0 to 1 (linear)");
  if (t.drives !== undefined && (!Array.isArray(t.drives) || !t.drives.length || t.drives.some((d) => !(DRIVES as readonly string[]).includes(d)) || new Set(t.drives).size !== t.drives.length))
    why.push(`drives must list some of ${DRIVES.join(", ")}, each once`);
  return why;
}
