// True's bare ground from measured reflectance (VP3 part 5, Alex 25 Nov: "the moon is very brown"). The data sheet
// holds laboratory reflectance spectra of real soils (packs/base-reference mixtures, `optical.reflectance`, MP35); the
// kernel's space weathering (SW1) says how mature each sample's soil is. Here the two meet: each material's spectrum is
// sampled at the three bands True draws (650, 550, 450 nm), blended from fresh to mature by the sample's maturity, and
// laid on the tiles as `ground_rgb`, which ui-contract `sampleColour` then uses in place of the typed palette.
// Space weathering darkens and reddens soil (nanophase iron, Hapke 2001): blend in log space, so a mature fraction m
// gives fresh^(1-m) * mature^m, the same as fresh * (mature/fresh)^m.
import type { SurfaceTile } from "../../ui-contract/src/index.ts";
import { sampleColour, softenGround, SURFACE_MATERIALS as MATERIALS, SURFACE_COVERS as COVERS } from "../../ui-contract/src/index.ts";
import ROWS from "./ground-rows.json" with { type: "json" };
import { GRAIN_UM, grainAlbedo, indexAt, indexTableOf, layerReflectance } from "./sheet-optics.ts";

type V3 = [number, number, number];

/** The wavelengths True draws as red, green and blue, nm (the light thread's band centres). */
export const GROUND_BANDS_NM: readonly [number, number, number] = [650, 550, 450];

/** A sheet reflectance table as MP35 writes it. */
export interface ReflectanceTable {
  lambda_nm: number[];
  r: number[];
  maturity?: string;
}

/** Each material's measured reflectance at the three bands, fresh and mature (either may be missing). */
export type GroundOptics = Record<string, { fresh?: V3; mature?: V3 }>;

/** The table's value at a wavelength: linear between points, ends held (as the sheet's note says). */
export function reflectanceAt(t: ReflectanceTable, nm: number): number {
  const l = t.lambda_nm;
  const r = t.r;
  if (!l.length) return NaN;
  if (nm <= l[0]!) return r[0]!;
  for (let i = 1; i < l.length; i++) if (nm <= l[i]!) return r[i - 1]! + ((r[i]! - r[i - 1]!) * (nm - l[i - 1]!)) / (l[i]! - l[i - 1]!);
  return r[l.length - 1]!;
}

export const bandsOf = (t: ReflectanceTable): V3 => [reflectanceAt(t, GROUND_BANDS_NM[0]), reflectanceAt(t, GROUND_BANDS_NM[1]), reflectanceAt(t, GROUND_BANDS_NM[2])];

/** Which sheet rows each ground material reads, fresh and fully weathered. */
export type GroundRowNames = Record<string, { fresh?: string; mature?: string }>;

/**
 * The material-to-row naming of an airless world's ground (ground-rows.json), for a world whose surface record does
 * not say (the kernel names each world's rows in `ground.rows`, PQ6b, from base-surface `ground`; a test holds this
 * copy to the pack's airless rows).
 */
export const GROUND_ROWS: GroundRowNames = ROWS.rows;

const rowsByWorld = new Map<string, GroundRowNames>();

/**
 * PQ6b: the rows a world's bare ground reads, from its surface record (`ground.rows`: soil on an airless world, rock
 * under air), remembered by the world's address for views that read its finer tiles without the record; else the
 * airless naming.
 */
export function groundRowsOf(record: unknown, address?: string): GroundRowNames {
  const r = record as { address?: unknown; ground?: { rows?: unknown } } | null | undefined;
  const rows = r?.ground?.rows;
  const at = address ?? (typeof r?.address === "string" ? r.address : undefined);
  if (rows && typeof rows === "object") {
    if (at) rowsByWorld.set(at, rows as GroundRowNames);
    return rows as GroundRowNames;
  }
  return (at && rowsByWorld.get(at)) || GROUND_ROWS;
}

/** The kernel door this needs (a ViewSession has it). */
export interface MatterReader {
  readMatter(ask: { table?: string; id?: string }): Promise<{ ok: true; value: unknown } | { ok: false; message: string }>;
}

/**
 * A sheet row's reflectance at the three bands: its measured spectrum (`optical.reflectance`) where it has one, else a
 * thick layer of its grains from its refractive index n + ik (Hapke's equivalent slab, sheet-optics.ts, at the same
 * grain size the stains use for regolith, GRAIN_UM, or the row's own `grain_um` when its k was retrieved at one), or null
 * when it has neither.
 */
export function rowBands(row: unknown): V3 | null {
  const t = (row as { optical?: { reflectance?: ReflectanceTable } } | null)?.optical?.reflectance;
  if (t?.lambda_nm?.length && t.r?.length === t.lambda_nm.length) return bandsOf(t);
  const ix = indexTableOf(row);
  if (!ix) return null;
  return GROUND_BANDS_NM.map((nm) => {
    const { n, k } = indexAt(ix, nm);
    return layerReflectance(grainAlbedo(n, k, nm, ix.grain_um ?? GRAIN_UM));
  }) as V3;
}

const reads = new Map<string, Promise<GroundOptics>>();

/**
 * Every named row's bands (the airless naming unless a world's own is given, `groundRowsOf`), read from the sheet once
 * for the page. A row the sheet lacks is simply left out.
 */
export function readGroundOptics(k: MatterReader, rows: GroundRowNames = GROUND_ROWS): Promise<GroundOptics> {
  const key = JSON.stringify(rows);
  let read = reads.get(key);
  if (read) return read;
  read = (async () => {
    const out: GroundOptics = {};
    for (const [material, ids] of Object.entries(rows)) {
      const o: { fresh?: V3; mature?: V3 } = {};
      for (const which of ["fresh", "mature"] as const) {
        const id = ids[which];
        if (!id) continue;
        const r = await k.readMatter({ id });
        const b = r.ok ? rowBands((r.value as { row?: unknown }).row) : null;
        if (b) o[which] = b;
      }
      if (o.fresh || o.mature) out[material] = o;
    }
    return out;
  })();
  reads.set(key, read);
  return read;
}

/** For tests: forget the page's copy. */
export function forgetGroundOptics(): void {
  reads.clear();
  rowsByWorld.clear();
}

/**
 * A material's reflectance at the three bands for a mature fraction m (0 fresh, 1 fully mature), linear 0..1, or null
 * when the sheet has nothing for it. With one row only, that row is drawn as it is (a fresh soil's spectrum is not
 * guessed from a mature one).
 */
export function groundReflectance(o: GroundOptics, material: string, m: number): V3 | null {
  const e = o[material];
  if (!e) return null;
  const f = e.fresh;
  const a = e.mature;
  if (f && a) {
    const t = Math.min(1, Math.max(0, m));
    return [0, 1, 2].map((i) => Math.exp((1 - t) * Math.log(f[i]!) + t * Math.log(a[i]!))) as V3;
  }
  return (f ?? a)!.slice() as V3;
}

const enc = (v: number) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(Math.min(1, Math.max(0, v)), 1 / 2.4) - 0.055);
const dec = (c: number) => {
  const x = c / 255;
  return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
};

/**
 * PQ3: one sample's linear reflectance at the three bands, its brightness the kernel's and its hue the sheet's. The
 * kernel's `albedo` is the ground's reflectance at 550 nm (ice_ground.rs `ground_optics` reads every row there), with
 * its weathering, its dust lag and its stains already in; the sheet row (or, for a material with none, the palette)
 * says only how the three bands stand to one another. So the row is scaled until its 550 nm band is the kernel's
 * number: Callisto's lagged ice is as dark as the kernel says, Europa's clean ice as bright. Null where there is no
 * hue to scale (a black row) or no albedo.
 */
export function groundAtAlbedo(hue: readonly number[], albedo: number): V3 | null {
  const g = hue[1]!;
  if (!(g > 0) || !Number.isFinite(albedo)) return null;
  const k = Math.min(1, Math.max(0, albedo)) / g;
  return [hue[0]! * k, g * k, hue[2]! * k].map((v) => Math.min(1, v)) as V3;
}

/**
 * The tiles with their ground colour laid on (`ground_rgb`, sRGB 0..255) for every bare sample, on every world
 * (MATCH1, 25 Nov: one typed tan palette made Mercury, Mars, Io, Europa and Pluto alike). The hue comes from the
 * material's measured rows on the sheet, blended fresh to mature by the tile's `maturity` (one without is drawn
 * mature, fudge register 'Ground with no weathering age drawn mature'), or from the palette where the sheet has no
 * row; the brightness is the kernel's own albedo for that sample (PQ3, `groundAtAlbedo`). The reflectance is the
 * colour's linear value, so True's physical lighting shows the ground as dark as the kernel says it is.
 */
export function withGround(tiles: readonly SurfaceTile[], o: GroundOptics): SurfaceTile[] {
  // Then softened over its neighbours (natural outlines, ui-contract softenGround), so ground colour has no square patches.
  return tiles.map((t) => softenGround(withRows(t, o)));
}

function withRows(t: SurfaceTile, o: GroundOptics): SurfaceTile {
  const n = t.material.length;
  const rgb = new Float32Array(n * 3).fill(NaN);
  let any = false;
  for (let i = 0; i < n; i++) {
    if ((COVERS[t.cover[i]!] ?? "none") !== "none") continue;
    const row = groundReflectance(o, MATERIALS[t.material[i]!] ?? "", (t.maturity?.[i] ?? 255) / 255);
    const hue = row ?? sampleColour(t, i, 1).map(dec);
    const r = groundAtAlbedo(hue, (t.albedo[i] ?? NaN) / 1000);
    if (!r) continue;
    rgb[i * 3] = enc(r[0]);
    rgb[i * 3 + 1] = enc(r[1]);
    rgb[i * 3 + 2] = enc(r[2]);
    any = true;
  }
  return any ? { ...t, ground_rgb: rgb } : t;
}
