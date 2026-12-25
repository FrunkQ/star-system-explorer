// Finding a place on a world by what is there: the thickest woods, and of those the one with the most rain falling now.
// The ground of a made-up world is its own in every campaign, so a place to go is looked for, never typed. Reads the
// kernel's living cover on the whole world once (level 0, about 40 km a sample) and its weather at a few places.
import type { LivingRead } from "../../ui-contract/src/index.ts";
import type { LivingReader } from "./living-look.ts";
import { faceDirection } from "./texture-ladder.ts";

export interface Woods {
  lat_deg: number;
  lon_deg: number;
  /** Share of the sky the trees close, 0 to 1. */
  closure: number;
  canopy_m: number;
}

/** At least this much of the sky closed counts as woods to go to. */
const CLOSED = 0.6;
/** Places found lie at least this far apart, degrees of arc, so a second look is a different wood and not its far edge. */
const APART_DEG = 8;

/** The thickest, tallest, wettest woods on the tiles, best first, each with woods all round it. */
export function thickestWoods(living: LivingRead, most = 8): Woods[] {
  const all: { score: number; w: Woods; d: readonly number[] }[] = [];
  for (const t of living.tiles) {
    const n = t.samples;
    const last = n - 1;
    const span = 2 / 2 ** t.key.level;
    // Every other sample, off the tile's own edge, where the ring round it is on this tile.
    for (let j = 2; j < last - 1; j += 2) {
      for (let i = 2; i < last - 1; i += 2) {
        const k = j * n + i;
        const c = t.closure[k]! / 255;
        if (c < CLOSED) continue;
        const ring = Math.min(t.closure[k - 1]!, t.closure[k + 1]!, t.closure[k - n]!, t.closure[k + n]!) / 255;
        if (ring < CLOSED / 2) continue;
        const canopy_m = t.canopy_dm[k]! / 10;
        const d = faceDirection(t.key.face, -1 + span * (t.key.x + i / last), -1 + span * (t.key.y + j / last));
        const w = { lat_deg: (Math.asin(d[2]) * 180) / Math.PI, lon_deg: (Math.atan2(d[1], d[0]) * 180) / Math.PI, closure: c, canopy_m };
        all.push({ score: Math.min(c, ring) * canopy_m * (t.moist[k]! / 255), w, d });
      }
    }
  }
  all.sort((a, b) => b.score - a.score);
  const near = Math.cos((APART_DEG * Math.PI) / 180);
  const out: typeof all = [];
  for (const x of all) {
    if (out.length >= most) break;
    if (out.every((o) => o.d[0]! * x.d[0]! + o.d[1]! * x.d[1]! + o.d[2]! * x.d[2]! < near)) out.push(x);
  }
  return out.map((x) => x.w);
}

export type FoundWoods = { ok: true; at: Woods; rain_mm_day: number } | { ok: false; why: string };

/** The wettest of the world's thickest woods, by the rain falling there now (`rainAt`, mm a day). */
export async function findJungle(k: LivingReader, system: string, body: string, rainAt: (lat_deg: number, lon_deg: number) => Promise<number>): Promise<FoundWoods> {
  if (!k.livingCover) return { ok: false, why: "This screen cannot read what grows here." };
  const r = await k.livingCover({ system, body, tiles: [0, 1, 2, 3, 4, 5].map((face) => ({ face, level: 0, x: 0, y: 0 })) });
  if (!r.ok) return { ok: false, why: r.message };
  if (!r.living.land_life) return { ok: false, why: `No plants here: ${r.living.why[0] ?? "nothing lives on this land"}.` };
  const woods = thickestWoods(r.living);
  if (!woods.length) return { ok: false, why: "Plants grow here, but no wood closes over the ground anywhere." };
  let best = { at: woods[0]!, rain_mm_day: 0 };
  for (const at of woods) {
    const rain_mm_day = await rainAt(at.lat_deg, at.lon_deg);
    if (rain_mm_day > best.rain_mm_day) best = { at, rain_mm_day };
  }
  return { ok: true, ...best };
}
