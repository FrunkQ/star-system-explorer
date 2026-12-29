// The one material and texture library (YD9, the Yard design 10.3 and 10.4): every built thing SSE4 draws (ships,
// stations, the builder's parts, and in time megastructures, land structures and cities) takes its surfaces from here.
// The shipped materials and textures are pack data (base-ships `built_materials` and `built_textures`), so they are in the main
// program without the Shipyard; a pack, a set or a single build may add its own, read the same way, later ones
// winning. Pure data and processor maths; three.js only in gpu-material.ts.
//
// A style's skin (base-ships `ship_styles[].skin`, `station_skin`) names a material for each surface and may change
// its colour, roughness and metal; its panel size, patchiness and wear become the material's panel and grime layers.
// So the old single panel texture is gone: one mechanism draws every surface.

import type { FaceWear } from "../faces/face-patch.ts";
import type { Livery } from "../belly-lander.ts";
import { linear255, srgb255 } from "../srgb.ts";
import { checkMaterial, resolveMaterial, type Material, type Resolved, type Rgb } from "./material.ts";
import { BARE, platingAt, USUAL_WEAR, warmed } from "./plating.ts";
import { checkTexture, NUM_T, textureStats, textureValue, type TextureRecipe, type TextureStats } from "./texture-recipe.ts";

/** Materials and textures as a pack, a set or a build carries them. */
export interface Looks {
  materials?: Material[];
  textures?: TextureRecipe[];
  /** How the whole craft is dressed (a design's `look`): plate and tiles over its painted parts, soot, bands, a number. */
  livery?: Livery;
  /** The face it wears (faces/face-patch.ts); none: it has none. */
  face?: FaceWear;
}

/** A skin's surface as base-ships gives it: a library material, and what this style changes on it. */
export interface SkinLook {
  /** The library material this surface starts from (default "paint-white"). */
  material?: string;
  albedo: Rgb;
  roughness: number;
  metalness: number;
}

/** A skin's panel look, as base-ships gives it. */
export interface SkinPanels {
  panel_m: number;
  /** How much panels differ in shade (0 to 1). */
  patchiness: number;
  /** Grime and scuffing (0 to 1). */
  wear: number;
}

/** The builder's few finishes that are not a skin surface: solar cells, lit windows, dark openings, bare rock. */
export const FINISH_MATERIAL = { cells: "solar-cells", window: "window-lit", dark: "dark-opening", rock: "asteroid" } as const;

export class Library {
  private mats = new Map<string, Material>();
  private texs = new Map<string, TextureRecipe>();
  private stats = new Map<string, TextureStats>();
  /** Records refused on the way in, with the reasons (a bad record never reaches the GPU). */
  readonly refused: { id: string; why: string[] }[] = [];

  /** Later looks win over earlier ones with the same id (a pack over the base, a build over its pack). */
  constructor(...looks: (Looks | undefined)[]) {
    for (const l of looks) if (l) this.add(l);
  }

  add(l: Looks): this {
    for (const t of l.textures ?? []) {
      const why = checkTexture(t);
      if (why.length) this.refused.push({ id: String((t as { id?: unknown }).id), why });
      else (this.texs.set(t.id, t), this.stats.delete(t.id));
    }
    for (const m of l.materials ?? []) {
      const why = checkMaterial(m);
      if (why.length) this.refused.push({ id: String((m as { id?: unknown }).id), why });
      else this.mats.set(m.id, m);
    }
    return this;
  }

  material(id: string): Material | undefined {
    return this.mats.get(id);
  }
  texture(id: string): TextureRecipe | undefined {
    return this.texs.get(id);
  }
  get materials(): Material[] {
    return [...this.mats.values()];
  }
  get textures(): TextureRecipe[] {
    return [...this.texs.values()];
  }
  /** A texture's average and sizes, worked out once. */
  textureStats(id: string): TextureStats | undefined {
    const t = this.texs.get(id);
    if (!t) return undefined;
    let s = this.stats.get(id);
    if (!s) this.stats.set(id, (s = textureStats(t)));
    return s;
  }

  /** A material (or a material's id) with its base chain applied and its defaults filled; an unknown id is plain
   * paint. Layers whose texture is unknown are left out (and named by `checkRefs`). */
  resolve(m: Material | string): Resolved {
    const rec = typeof m === "string" ? (this.mats.get(m) ?? { id: m, base: "paint-white" }) : m;
    const r = resolveMaterial(rec, (id) => this.mats.get(id));
    r.layers = r.layers.filter((l) => this.texs.has(l.texture));
    return r;
  }

  /** What a material names that this library does not hold. */
  checkRefs(m: Material): string[] {
    const why: string[] = [];
    if (m.base && !this.mats.has(m.base)) why.push(`base "${m.base}" is not in the library`);
    for (const l of m.layers ?? []) if (!this.texs.has(l.texture)) why.push(`texture "${l.texture}" is not in the library`);
    return why;
  }
}

/** Read a pack's materials and textures (its `provides.other.built_materials` and `built_textures`: the pack keys
 * say "built" because `materials` is already the data sheet's key for what things are made of). */
export function readLooks(other: { built_materials?: unknown; built_textures?: unknown } | undefined): Looks {
  return { materials: Array.isArray(other?.built_materials) ? (other.built_materials as Material[]) : [], textures: Array.isArray(other?.built_textures) ? (other.built_textures as TextureRecipe[]) : [] };
}

/** A skin surface as a material: the named library material, with the style's colour, roughness and metal. One laid in
 * panels takes the skin's panel size and patchiness for its plating; any other has the skin's panels and grime in place
 * of its own panel and grime layers. Its other layers stay. */
export function skinMaterial(lib: Library, id: string, look: SkinLook, panels: SkinPanels): Material {
  const base = lib.resolve(look.material ?? "paint-white");
  const own = base.layers.filter((l) => l.texture !== "panels" && l.texture !== "grime");
  return {
    id,
    base: base.id,
    colour: [...look.albedo],
    roughness: look.roughness,
    metallic: look.metalness,
    ...(base.plating ? { plating: { ...base.plating, panel_m: PANEL_SHARE * panels.panel_m, vary: Math.min(1, 0.4 + panels.patchiness) } } : {}),
    layers: [
      ...(base.plating ? [] : skinLayers(panels)),
      ...own.slice(0, 2).map((l) => ({ texture: l.texture, scale: l.scale, strength: l.strength, drives: l.drives, ...(l.tint ? { tint: l.tint } : {}), relief_m: l.relief_m })),
    ],
  };
}

/** A skin's panel size is its big plates': the middling one is this share of it. */
const PANEL_SHARE = 0.6;
const skinLayers = (panels: SkinPanels): NonNullable<Material["layers"]> => [
  { texture: "panels", scale: panels.panel_m, strength: Math.min(1, 0.25 + panels.patchiness), drives: ["colour", "relief"], relief_m: 0.002 * panels.panel_m },
  ...(panels.wear > 0 ? [{ texture: "grime", strength: Math.min(1, panels.wear), drives: ["colour", "rough"] as ("colour" | "rough")[] }] : []),
];

/** A part's paint on a surface material: a colour (#rrggbb) keeps the surface's textures and finish and changes only
 * its colour, but paint on foil or cloth covers it, so what shows is painted plate; a library material's id replaces the
 * surface. Anything else leaves the surface as it is. */
export function paintedMaterial(lib: Library, surface: Material, paint: string | undefined): Material {
  if (!paint) return surface;
  const under = lib.resolve(surface);
  if (/^#[0-9a-fA-F]{6}$/.test(paint) && (under.metallic >= 0.5 || under.plating?.kind === "blanket") && lib.material("paint-white"))
    return { id: `painted.${paint.slice(1).toLowerCase()}`, base: "paint-white", colour: hexToLinear(paint), ...(under.plating ? { plating: { ...under.plating, kind: "plate" } } : {}) };
  if (/^#[0-9a-fA-F]{6}$/.test(paint)) return { ...surface, id: `${surface.id}.paint-${paint.slice(1).toLowerCase()}`, colour: hexToLinear(paint) };
  return lib.material(paint) ?? surface;
}

export function hexToLinear(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [linear255((n >> 16) & 255), linear255((n >> 8) & 255), linear255(n & 255)];
}

/**
 * A small flat picture of a material (sRGB bytes, `px` square, `metres` across): its colour and texture layers as
 * the surface would show them under even white light, for palettes and the texturizer's preview. No lighting, shine
 * or relief: those need the GPU.
 */
export function swatch(lib: Library, m: Material | string, px: number, metres: number): Uint8ClampedArray<ArrayBuffer> {
  const r = lib.resolve(m);
  const out = new Uint8ClampedArray(px * px * 4);
  const layers = r.layers.map((l) => ({ l, t: lib.texture(l.texture)! }));
  for (let j = 0; j < px; j++)
    for (let i = 0; i < px; i++) {
      const x = ((i + 0.5) / px) * metres;
      const y = ((j + 0.5) / px) * metres;
      let c: Rgb = [...r.colour];
      if (r.plating) {
        const p = platingAt(NUM_T, r.plating, x, y, metres / px, { seed: 0, wear: USUAL_WEAR, fittings: 1 });
        c = warmed(p.warmth).map((k, i) => c[i]! * k * p.tone * (1 - p.bare) + BARE.colour[i]! * p.bare) as Rgb;
      }
      for (const { l, t } of layers) {
        const v = textureValue(NUM_T, t, x / l.scale, y / l.scale);
        c = applyColour(c, l, v);
      }
      if (r.glow > 0) c = c.map((ch, k) => ch + r.glow * r.glow_colour[k]! * 0.5) as Rgb;
      const at = 4 * (j * px + i);
      out[at] = srgb255(c[0]);
      out[at + 1] = srgb255(c[1]);
      out[at + 2] = srgb255(c[2]);
      out[at + 3] = 255;
    }
  return out;
}

/** What a layer does to the colour at a texture value v (the GPU does the same, gpu-material.ts). */
export function applyColour(c: Rgb, l: Resolved["layers"][number], v: number): Rgb {
  if (!l.drives.includes("colour")) return c;
  if (l.tint) return c.map((ch, k) => ch + (l.tint![k]! - ch) * v * l.strength) as Rgb;
  const f = 1 - l.strength + l.strength * v;
  return c.map((ch) => ch * f) as Rgb;
}
