// True's bare ground from measured reflectance (VP3 part 5, Alex 25 Nov: "the moon is very brown"). The data sheet
// holds laboratory reflectance spectra of real soils (packs/base-reference mixtures, `optical.reflectance`, MP35); the
// kernel's space weathering (SW1) says how mature each sample's soil is. Here the two meet: each material's spectrum is
// sampled at the three bands True draws (650, 550, 450 nm), blended from fresh to mature by the sample's maturity, and
// laid on the tiles as `ground_rgb`, which ui-contract `sampleColour` then uses in place of the typed palette.
// Space weathering darkens and reddens soil (nanophase iron, Hapke 2001): blend in log space, so a mature fraction m
// gives fresh^(1-m) * mature^m, the same as fresh * (mature/fresh)^m.
import type { SurfaceTile } from "../../ui-contract/src/index.ts";
import { bareColour, drain, dustyFrostAt, frostAt, softenGroundSteps, SURFACE_MATERIALS as MATERIALS, SURFACE_COVERS as COVERS } from "../../ui-contract/src/index.ts";
import type { StainHue } from "./stain-look.ts";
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
export type GroundRowNames = Record<string, { fresh?: string; mature?: string; feo?: number }>;

/**
 * The material-to-row naming of an airless world's ground (ground-rows.json), for a world whose surface record does
 * not say (the kernel names each world's rows in `ground.rows`, PQ6b, from base-surface `ground`; a test holds this
 * copy to the pack's airless rows).
 */
export const GROUND_ROWS: GroundRowNames = ROWS.rows;

const rowsByWorld = new Map<string, GroundRowNames>();
/** FE2: worlds with a sea under air, whose land without a measured row is drawn about its mean (`landTone`). */
const seaWorlds = new Set<string>();
/** A tile's address ("<world>/shell:.../tile:...") as its world's own. */
const worldOf = (address: string) => address.split("/shell:")[0]!;
const landUnderSea = (address: string | undefined) => !!address && seaWorlds.has(worldOf(address));

/**
 * PQ6b: the rows a world's bare ground reads, from its surface record (`ground.rows`: soil on an airless world, rock
 * under air), remembered by the world's address for views that read its finer tiles without the record; else the
 * airless naming.
 */
export function groundRowsOf(record: unknown, address?: string): GroundRowNames {
  const r = record as { address?: unknown; ground?: { rows?: unknown; airless?: unknown }; sea?: { lakes?: unknown } | null } | null | undefined;
  const rows = r?.ground?.rows;
  const given = address ?? (typeof r?.address === "string" ? r.address : undefined);
  const at = given === undefined ? undefined : worldOf(given);
  if (at && r?.ground) {
    // The land's mean the tones stand about is land an ocean rains on: a world with only lakes (Titan) keeps its own.
    if (r.sea && r.sea.lakes !== true && r.ground.airless === false) seaWorlds.add(at);
    else seaWorlds.delete(at);
  }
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
  seaWorlds.clear();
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
 * How much of its colour fully wet ground loses, sRGB: the kernel's own `wet_darkening` (base-surface `cover`), by which
 * it darkens its survey colour with a place's wetness (cover.rs). A test holds this copy to the pack.
 */
export const WET_DARKENING = 0.3;
/** A living world's land as it lies: its mean wetness and the mean share of it under loose soil and sand (the kernel's own fields for Earth, measured again with EV2's winds, which leave the storm belts calmer and the trade-wind deserts more swept). */
export const LAND_AS_IT_LIES: Readonly<{ wet: number; mantle: number }> = { wet: 0.38, mantle: 0.3 };
/** Bare rock and loose sand or soil against the land's one mean reflectance (fudge register, FE2-land-tones). */
export const LAND_TONES: Readonly<{ rock: number; mantle: number }> = { rock: 0.65, mantle: 1.35 };

/** How much of its light ground of wetness `wet` (0 to 1) keeps against the same ground dry, by the kernel's darkening. */
export const wetKeeps = (wet: number): number => dec(255 * (1 - WET_DARKENING * Math.min(1, Math.max(0, wet))));

/**
 * FE2: how bright bare land is at a place, over the land's one mean reflectance. The kernel gives granite and sediment
 * under air its regime's single albedo (no measured row yet, fudge pq6b-ground-without-a-row), so a continent came out
 * one flat tone. That number is the land's mean as it lies, so the places are drawn about it by two of the
 * kernel's own fields: how wet the ground is (water in the pores darkens soil, Twomey, Bohren and Mergenthaler 1986),
 * and how much of it lies under loose soil and sand (`dust`, 0 rock the wind keeps swept, 1 mantled), as the Sahara's
 * dark massifs stand in its bright sand seas (Tsvetsinskaya et al. 2002). 1 at the mean of both.
 */
export function landTone(wet: number, mantle: number): number {
  const of = (m: number) => LAND_TONES.rock + (LAND_TONES.mantle - LAND_TONES.rock) * m;
  return (wetKeeps(wet) * of(mantle)) / (wetKeeps(LAND_AS_IT_LIES.wet) * of(LAND_AS_IT_LIES.mantle));
}

/**
 * The tiles with their ground colour laid on (`ground_rgb`, sRGB 0..255) for every bare sample, on every world
 * (MATCH1, 25 Nov: one typed tan palette made Mercury, Mars, Io, Europa and Pluto alike). The hue comes from the
 * material's measured rows on the sheet, blended fresh to mature by the tile's `maturity` (one without is drawn
 * mature, fudge register 'Ground with no weathering age drawn mature'), or from the palette where the sheet has no
 * row; the brightness is the kernel's own albedo for that sample (PQ3, `groundAtAlbedo`). The reflectance is the
 * colour's linear value, so True's physical lighting shows the ground as dark as the kernel says it is.
 */
export function withGround(tiles: readonly SurfaceTile[], o: GroundOptics, stains: readonly StainHue[] = []): SurfaceTile[] {
  return drain(withGroundSteps(tiles, o, stains));
}

/** `withGround` a row a step. */
export function* withGroundSteps(tiles: readonly SurfaceTile[], o: GroundOptics, stains: readonly StainHue[] = []): Generator<void, SurfaceTile[], void> {
  // Then softened over its neighbours (natural outlines, ui-contract softenGround), so ground colour has no square patches.
  // The snow is drawn at the kernel's own albedo for it (IC2), so a frosted place is as bright as the kernel says.
  const clean = cleanSnowAlbedo(tiles);
  // IC4: where the air carries dust, the frost brings it down and takes its colour too.
  const dust = airDust(stains);
  const frost = clean === undefined ? undefined : dust ? dustyFrostAt(clean, dust) : frostAt(clean);
  const out: SurfaceTile[] = [];
  for (const t of tiles) {
    const g = yield* softenGroundSteps(yield* withRows(t, o, clean, landUnderSea(t.address)));
    out.push(frost && t.snow?.length ? { ...g, frost_rgb: frost } : g);
  }
  return out;
}

/** IC4: the reflectance of the dust a world's air carries: its stain the air lays on the ground's dust mantle (PQ19), where that has been measured. */
export const airDust = (stains: readonly StainHue[]): V3 | undefined => stains.find((s) => s.bare !== undefined)?.reflectance;

/**
 * The albedo of the world's snow where it hides all the ground: the kernel gives a fully hidden sample the clean
 * snow's albedo (or its ground's, if that is brighter), so the darkest of them is the snow's own. Undefined where no
 * sample on the world is fully hidden.
 */
export function cleanSnowAlbedo(tiles: readonly SurfaceTile[]): number | undefined {
  let a = Infinity;
  for (const t of tiles) {
    if (!t.snow?.length) continue;
    for (let i = 0; i < t.snow.length; i++) if (t.snow[i] === 255) a = Math.min(a, t.albedo[i]! / 1000);
  }
  return Number.isFinite(a) ? a : undefined;
}

/**
 * The ground's own albedo under snow hiding `f` of it (PQ15d): the kernel's albedo for the place mixes the two by
 * area, A = (1 - f) ground + f snow, with the snow never darker than its ground. With no fully hidden sample to read
 * the snow's albedo from, the place's own albedo stands in (the ground drawn a little bright under thin snow).
 */
export function groundUnderSnow(a: number, f: number, clean: number | undefined): number {
  if (clean === undefined || f <= 0 || a >= clean) return a;
  if (f >= 1) return a;
  return Math.max(0, (a - f * clean) / (1 - f));
}

function* withRows(t: SurfaceTile, o: GroundOptics, clean?: number, land = false): Generator<void, SurfaceTile, void> {
  const n = t.material.length;
  const rgb = new Float32Array(n * 3).fill(NaN);
  let any = false;
  for (let i = 0; i < n; i++) {
    if (i % t.samples === 0) yield;
    // Bare ground, and the ground under snow or frost that does not hide it all (PQ15c: the picture fades between them).
    const cover = COVERS[t.cover[i]!] ?? "none";
    const under = cover === "ice" && (t.snow?.[i] ?? 0) > 0 && t.snow![i]! < 255;
    if (cover !== "none" && !under) continue;
    // PQ10a: open airless ice carries the kernel's own top-layer colour (what has landed on it and what radiation
    // made of it), so its hue is the kernel's, not the clean-ice row's.
    const top = t.top_rgb && (t.top_rgb[i * 3 + 1] ?? 0) > 0 ? [0, 1, 2].map((k) => t.top_rgb![i * 3 + k]! / 1000) : null;
    const row = top ?? groundReflectance(o, MATERIALS[t.material[i]!] ?? "", (t.maturity?.[i] ?? 255) / 255);
    const hue = row ?? bareColour(t, i).map((x) => dec(Math.round(x)));
    const a = (t.albedo[i] ?? NaN) / 1000;
    // Under lying snow or frost the kernel's albedo is the place's, ground and snow mixed: the ground takes its own.
    const f = (t.snow?.[i] ?? 0) / 255;
    // FE2: ground of a measured row (measured dry) darkened where it is wet; land on its regime's one number drawn about it.
    const m = MATERIALS[t.material[i]!] ?? "";
    const w = (t.wetness?.[i] ?? 0) / 255;
    const wet = m === "ice" ? 1 : row ? wetKeeps(w) : land ? landTone(w, (t.dust?.[i] ?? 255) / 255) : 1;
    const r = groundAtAlbedo(hue, (f > 0 ? groundUnderSnow(a, f, clean) : a) * wet);
    if (!r) continue;
    rgb[i * 3] = enc(r[0]);
    rgb[i * 3 + 1] = enc(r[1]);
    rgb[i * 3 + 2] = enc(r[2]);
    any = true;
  }
  return any ? { ...t, ground_rgb: rgb } : t;
}
