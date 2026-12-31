// What grows on a world's ground, as every picture of it is coloured (VG3): the kernel's living cover (op
// `read_living_cover`, ui-contract living.ts) laid on the ground's tiles as the plants' own colour and the share of the
// ground they hide. One function for the globe, the side globe, the maps, the way down and Land, so a wood seen from
// orbit is the wood walked into. How much stands where is the kernel's; nothing here decides that anything grows.
import { drain, inSlices, LIVING_TILES, type LivingCoverAsk, type LivingLook, type LivingRead, type LivingTile, type PlantKind, type SurfaceTile } from "../../ui-contract/src/index.ts";
import { CHAR } from "./ground-then.ts";

type RGB = readonly [number, number, number];

/**
 * How much darker a wood is than a level stand of the same leaves: crowns stand apart at different heights, and the
 * gaps between them are in each other's shade (fudge register, VG3-crown-shade). Meadows are drawn without it.
 */
export const CROWN_SHADE = 0.65;
/** How wide a span of moisture a kind holds its place over, about the one it does best at (fudge register, VG4-kinds). */
export const MOIST_SPAN = 0.3;

/** A kind's weight in a stand at moisture `moist` (0..1): its share, less where it is drier or wetter than suits it. */
export function kindWeight(k: Pick<PlantKind, "share" | "moist">, moist: number): number {
  const d = (moist - k.moist) / MOIST_SPAN;
  return k.share * Math.exp(-d * d);
}

/** The reflectance (linear) of a kind's lineage, or null when the look has none for it. */
export function kindRgb(look: LivingLook, k: Pick<PlantKind, "colour">): RGB | null {
  return look.colours.find((c) => c.lineage === k.colour)?.rgb ?? null;
}

/** The mean reflectance (linear) of the tall plants and of the low ones at a moisture, its kinds by weight. */
export function standRgb(look: LivingLook, moist: number): { tall: RGB; low: RGB } {
  const mean = (parts: readonly PlantKind["part"][]): RGB => {
    const sum = [0, 0, 0];
    let w = 0;
    for (const k of look.kinds) {
      const c = parts.includes(k.part) ? kindRgb(look, k) : null;
      if (!c) continue;
      const x = kindWeight(k, moist);
      for (let j = 0; j < 3; j++) sum[j]! += x * c[j]!;
      w += x;
    }
    return w > 0 ? [sum[0]! / w, sum[1]! / w, sum[2]! / w] : [0, 0, 0];
  };
  return { tall: mean(["tall"]), low: mean(["bush", "ground"]) };
}

const toByte = (v: number) => Math.round(255 * Math.max(0, Math.min(1, v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)));

/** The plants' colour (linear) and the share of the ground they hide, for a closed canopy `closure` over low cover `low` (each 0..1). */
export function plantsOver(stand: { tall: RGB; low: RGB }, closure: number, low: number): { rgb: [number, number, number]; share: number } {
  const under = (1 - closure) * low;
  const share = closure + under;
  if (share <= 0) return { rgb: [0, 0, 0], share: 0 };
  const at = (j: number) => (closure * CROWN_SHADE * stand.tall[j]! + under * stand.low[j]!) / share;
  return { rgb: [at(0), at(1), at(2)], share };
}

/** Plants' colour and share as a tile holds them (`plants_rgba`), written at `o`. */
function put(out: Uint8Array | number[], o: number, p: ReturnType<typeof plantsOver>, floor: number) {
  for (let j = 0; j < 3; j++) out[o + j] = toByte(p.rgb[j]! * floor);
  out[o + 3] = Math.round(255 * Math.min(1, p.share));
}

/**
 * What grows where people keep woods off: as the trees go (`open`, 0..1), the light they took feeds low plants, over as
 * much of the ground as was green before. The ground keeps no colour of a wood that is not there.
 */
export function keptOpen(look: LivingLook, closure: number, low: number, moist: number, open: number): { closure: number; low: number; rgba: [number, number, number, number] } {
  const left = closure * (1 - open);
  const grass = low + open * closure * (1 - low);
  const rgba: [number, number, number, number] = [0, 0, 0, 0];
  const stand = standRgb(look, moist);
  put(rgba, 0, plantsOver(stand, left, stand.low.some((c) => c > 0) ? grass : 0), look.growth?.floor ?? 1);
  return { closure: left, low: grass, rgba };
}

/** One tile's plants as `plants_rgba` (ui-contract globe.ts), or null where nothing stands on it. `floor`: the share of their light the plants drawn over it leave on it. */
export function plantsRgba(t: LivingTile, look: LivingLook, floor = 1): Uint8Array | null {
  return drain(plantsSteps(t, look, floor));
}

function* plantsSteps(t: LivingTile, look: LivingLook, floor: number): Generator<void, Uint8Array | null, void> {
  const n = t.closure.length;
  const out = new Uint8Array(n * 4);
  // The stand's colour at each step of moisture, worked out once.
  const stands = Array.from({ length: 33 }, (_, i) => standRgb(look, i / 32));
  let any = false;
  for (let i = 0; i < n; i++) {
    if (i % 256 === 0) yield;
    const closure = t.closure[i]! / 255;
    const low = t.ground[i]! / 255;
    if (closure <= 0 && low <= 0) continue;
    const p = plantsOver(stands[Math.round((t.moist[i]! / 255) * 32)]!, closure, low);
    put(out, i * 4, p, floor);
    any ||= out[i * 4 + 3]! > 0;
  }
  return any ? out : null;
}

const keyOf = (k: LivingTile["key"]) => `${k.face}/${k.level}/${k.x}/${k.y}`;

/**
 * The tiles with their plants laid on; a tile the read has no cover for (or none grows on) is handed back as it was.
 * `keep`: the cover itself too, for the ground up close, where the plants stand (ground-plants.ts).
 */
export function withLiving(tiles: readonly SurfaceTile[], read: Pick<LivingRead, "look" | "tiles"> | null, keep = false): SurfaceTile[] {
  return drain(withLivingSteps(tiles, read, keep));
}

function* withLivingSteps(tiles: readonly SurfaceTile[], read: Pick<LivingRead, "look" | "tiles"> | null, keep = false): Generator<void, SurfaceTile[], void> {
  const look = read?.look;
  if (!look || !read.tiles.length) return tiles as SurfaceTile[];
  const by = new Map(read.tiles.map((t) => [keyOf(t.key), t]));
  const out: SurfaceTile[] = [];
  for (const t of tiles) {
    const l = by.get(keyOf(t.key));
    const p = l && l.samples === t.samples ? yield* plantsSteps(l, look, keep ? (look.growth?.floor ?? 1) : 1) : null;
    out.push(p ? { ...t, plants_rgba: p, ...(keep ? { living: l! } : {}) } : t);
  }
  return out;
}

/** The kernel door the living cover is read through (a ViewSession has it; a reader without one draws bare ground). */
export interface LivingReader {
  livingCover?(ask: LivingCoverAsk): Promise<{ ok: true; living: LivingRead } | { ok: false; message: string }>;
}

/** The living cover on `tiles` (`under`: at another date of its star's life), in as many reads as it takes; null where nothing lives on the land, or it cannot be read. */
export async function readLiving(k: LivingReader, system: string, body: string, tiles: readonly { key: LivingTile["key"] }[], under?: LivingCoverAsk["under"] | null): Promise<LivingRead | null> {
  if (!k.livingCover || !tiles.length) return null;
  if (under) {
    // Plants the heat of that date has just killed still stand, burnt: today's, in the colour of char.
    const r = await k.livingCover({ system, body, tiles: [], under });
    if (r.ok && r.living.then?.burning) return burnt(await readLiving(k, system, body, tiles));
  }
  let all = null as LivingRead | null;
  for (let i = 0; i < tiles.length; i += LIVING_TILES) {
    const r = await k.livingCover({ system, body, tiles: tiles.slice(i, i + LIVING_TILES).map((t) => t.key), ...(under ? { under } : {}) });
    if (!r.ok || !r.living.land_life) return all;
    const had: LivingRead | null = all;
    all = had ? { ...had, tiles: [...had.tiles, ...r.living.tiles] } : r.living;
  }
  return all;
}

/** A read of the same plants burnt where they stand. */
function burnt(r: LivingRead | null): LivingRead | null {
  if (!r?.look) return r;
  return { ...r, look: { ...r.look, colours: r.look.colours.map((c) => ({ ...c, word: "burnt", rgb: CHAR })) } };
}

/** Tiles for the ground up close: grown, each keeping its cover, with the look its plants are drawn by (null: nothing lives on this land). */
export async function grownNear(k: LivingReader, system: string, body: string, tiles: readonly SurfaceTile[], under?: LivingCoverAsk["under"] | null): Promise<{ tiles: SurfaceTile[]; look: LivingLook | null }> {
  const read = await readLiving(k, system, body, tiles, under);
  return { tiles: withLiving(tiles, read, true), look: read?.look ?? null };
}

/** Tiles as read, with what grows on them read and laid on, between the page's frames. */
export async function grown(k: LivingReader, system: string, body: string, tiles: readonly SurfaceTile[], under?: LivingCoverAsk["under"] | null): Promise<SurfaceTile[]> {
  return inSlices(withLivingSteps(tiles, await readLiving(k, system, body, tiles, under)));
}
