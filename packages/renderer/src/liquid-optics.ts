// A sea coloured by what it is (Alex 6 Dec 2026, "Liquid may not be blue!"). The kernel sends, with a world's ground
// tiles, the liquid lying on it and that liquid's own optics from the data sheet (surface record `sea`, sea.rs
// `optics`: absorption, molecular backscatter, the deep colour 0.33 b_b / (a + b_b) and the refractive index). Here
// they are laid on the tiles (`liquid`), so every picture of the ground, the globe faces, the side globe, the map and
// Land's own sea, colours a sea from them through one function (ui-contract `sampleColour`, `liquidBody`). No colour
// is made up here: a liquid the sheet has no optics for is drawn clear over its floor.
import type { LiquidOptics, SurfaceTile } from "../../ui-contract/src/index.ts";
import { SURFACE_COVERS as COVERS } from "../../ui-contract/src/index.ts";
import type { RGB, SeaOptics } from "./sea.ts";

const rgb = (v: unknown): number[] | undefined => (Array.isArray(v) && v.length >= 3 && v.slice(0, 3).every((x) => typeof x === "number" && Number.isFinite(x)) ? (v.slice(0, 3) as number[]) : undefined);

const byWorld = new Map<string, LiquidOptics>();

/**
 * The world's liquid and its optics from its surface record (`sea`), remembered by the world's address for views that
 * read its finer tiles without the record (as ground-optics.ts `groundRowsOf` does); a tile's address finds the world
 * it lies on. Null where the world has no liquid on its ground.
 */
export function liquidOf(record: unknown, address?: string): LiquidOptics | null {
  const r = record as { address?: unknown; sea?: Record<string, unknown> } | null | undefined;
  const at = address ?? (typeof r?.address === "string" ? r.address : undefined);
  const sea = r?.sea;
  if (sea && typeof sea === "object") {
    const deep = rgb(sea.deep_rgb);
    const absorb = rgb(sea.absorb_per_m);
    const n = typeof sea.refractive_index === "number" && Number.isFinite(sea.refractive_index) ? sea.refractive_index : undefined;
    const o: LiquidOptics = { ...(typeof sea.liquid === "string" ? { liquid: sea.liquid } : {}), ...(deep ? { deep_rgb: deep } : {}), ...(absorb ? { absorb_per_m: absorb } : {}), ...(n !== undefined ? { refractive_index: n } : {}) };
    if (at) byWorld.set(at, o);
    return o;
  }
  if (!at) return null;
  const hit = byWorld.get(at);
  if (hit) return hit;
  for (const [w, o] of byWorld) if (at.startsWith(w)) return o;
  return null;
}

/** The tiles with the world's liquid optics laid on those holding a sea (`liquid`); the same tiles where there is none. */
export function withLiquid(tiles: readonly SurfaceTile[], o: LiquidOptics | null): SurfaceTile[] {
  if (!o) return tiles as SurfaceTile[];
  return tiles.map((t) => {
    for (let i = 0; i < t.cover.length; i++) {
      const c = COVERS[t.cover[i]!];
      if (c === "water" || c === "hydrocarbon") return { ...t, liquid: o };
    }
    return t;
  });
}

/** The liquid's optics as Land's sea shader reads them (sea.ts `SeaOptics`, colour keys only). */
export function liquidSeaOptics(o: LiquidOptics | null | undefined): SeaOptics | undefined {
  if (!o) return undefined;
  const t = (v: readonly number[] | undefined): RGB | undefined => (v ? [v[0]!, v[1]!, v[2]!] : undefined);
  const deep = t(o.deep_rgb);
  const absorb = t(o.absorb_per_m);
  return { ...(deep ? { deep_rgb: deep } : {}), ...(absorb ? { absorb_per_m: absorb } : {}), ...(o.refractive_index !== undefined ? { refractive_index: o.refractive_index } : {}) };
}
