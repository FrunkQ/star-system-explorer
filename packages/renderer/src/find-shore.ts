// A shore to stand on (GD1): the place on a world where its land meets its sea, with something growing at the back of it
// and a sea floor that falls away, facing the way its star rises or sets. The world's own map says where to look, then
// the ground is read finer and finer round the best of them until the kernel's fact floor, and the eye stands on land a
// step from the water. Nothing is placed or changed: it only looks.
import { faceDirection } from "./texture-ladder.ts";
import { floorFromRefusal, levelFor, localToDir, patchKeys, readPatch, siteFrame, type Patch } from "./surface-patch.ts";
import type { SurfaceTile, ViewSession } from "../../ui-contract/src/index.ts";

export interface Shore {
  lat_deg: number;
  lon_deg: number;
  /** The way the sea lies, degrees clockwise from north. */
  heading_deg: number;
  /** The hour the star stands low over it. */
  time: "dawn" | "dusk";
  /** How far down the sea's floor goes within a few kilometres, m: the basin left when the water has gone. */
  basin_m: number;
  /** The share of the land round it that is under plants. */
  green: number;
  /** The share of its sky under cloud now. */
  cloud: number;
}

type V3 = [number, number, number];
const isSea = (cover: number) => cover === 1 || cover === 3;
const RAD = 180 / Math.PI;
const latLon = (d: readonly number[]) => ({ lat_deg: Math.asin(Math.max(-1, Math.min(1, d[2]!))) * RAD, lon_deg: Math.atan2(d[1]!, d[0]!) * RAD });

/** Coasts on the world's map, best first: green land beside water that gets deep, no two within `apart_deg`. */
export function coastsOnMap(tiles: readonly SurfaceTile[], most = 6, apart_deg = 10): { lat_deg: number; lon_deg: number }[] {
  const all: { score: number; d: V3 }[] = [];
  for (const t of tiles) {
    const n = t.samples;
    const span = 2 / 2 ** t.key.level;
    for (let j = 4; j < n - 4; j += 2)
      for (let i = 4; i < n - 4; i += 2) {
        const k = j * n + i;
        if (t.cover[k] !== 0) continue;
        let deep = 0;
        for (const q of [k - 2, k + 2, k - 2 * n, k + 2 * n]) if (isSea(t.cover[q]!)) deep = Math.max(deep, -t.elevation_dm[q]! / 10);
        if (!(deep > 0)) continue;
        const green = (t.plants_rgba?.[k * 4 + 3] ?? 0) / 255;
        const d = faceDirection(t.key.face, -1 + (span * (t.key.x * n + i + 0.5)) / n, -1 + (span * (t.key.y * n + j + 0.5)) / n) as V3;
        // Toward the poles the star keeps low and to one side: the warmer half of the world shows its whole life.
        all.push({ score: (0.2 + green) * Math.min(1, deep / 1500) * Math.sqrt(1 - d[2] * d[2]), d });
      }
  }
  all.sort((a, b) => b.score - a.score);
  const near = Math.cos(apart_deg / RAD);
  const out: V3[] = [];
  for (const x of all) {
    if (out.length >= most) break;
    if (out.every((o) => o[0] * x.d[0] + o[1] * x.d[1] + o[2] * x.d[2] < near)) out.push(x.d);
  }
  return out.map(latLon);
}

/** How far back from the water's edge the eye stands, m. */
const BACK_M = 12;

/** The best place to stand on a patch: dry land beside the sea, looking out over it. Null where no land meets a sea. */
export function standOnShore(p: Patch, look_m = Math.min(p.half_m / 2, 4000)): { x: number; y: number; bearing: number; basin_m: number; green: number; score: number } | null {
  const { n } = p;
  let best: ReturnType<typeof standOnShore> = null;
  const reach = Math.max(2, Math.floor(look_m / p.step_m));
  const stride = Math.max(1, Math.round(reach / 12));
  // Only where the whole look round fits on the patch: half a look says the sea lies the wrong way.
  for (let j = reach; j < n - reach; j++)
    for (let i = reach; i < n - reach; i++) {
      const k = j * n + i;
      if (p.cover[k] !== 0 || !(p.height_m[k]! > 1.5)) continue;
      // Down to the water: the steepest way to a sea sample one or two from this one (a sample on the very edge is
      // neither), and where the ground crosses the sea's level.
      let [slope, wx, wy] = [0, 0, 0];
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const)
        for (const m of [1, 2]) {
          const q = k + m * (dy * n + dx);
          const down = (p.height_m[k]! - p.floor_m[q]!) / (m * p.step_m);
          if (isSea(p.cover[q]!) && down > slope) ((slope = down), (wx = dx), (wy = dy));
        }
      if (!slope) continue;
      const edge = p.height_m[k]! / slope;
      let [sx, sy, sea, land, green, basin, fall] = [0, 0, 0, 0, 0, 0, 0];
      for (let b = -reach; b <= reach; b += stride)
        for (let a = -reach; a <= reach; a += stride) {
          const [ii, jj] = [i + a, j + b];
          const r = Math.hypot(a, b);
          if (r === 0 || r > reach) continue;
          const q = jj * n + ii;
          if (isSea(p.cover[q]!)) ((sx += a / r), (sy += b / r), sea++, (basin = Math.max(basin, -p.floor_m[q]!), (fall = Math.max(fall, -p.floor_m[q]! / (r * p.step_m)))));
          else (land++, (green += (p.plants?.[q * 4 + 3] ?? 0) / 255));
        }
      if (!sea || !land) continue;
      const open = Math.hypot(sx, sy) / sea;
      const share = sea / (sea + land);
      // A bank that goes down to the water plainly enough to see over (five degrees), half the view sea, the water all to one side and toward where the
      // star rises or sets, and a floor that falls away steeply enough to
      // be looked down into once it is bare (three degrees).
      const bank = Math.min(1, slope / 0.09) / (1 + p.height_m[k]! / 25);
      const west = Math.abs(sx) / (Math.hypot(sx, sy) || 1);
      const score = bank * open * Math.min(share, 1 - share) * (0.3 + 0.7 * west) * (0.3 + green / land) * (0.2 + Math.min(1, fall / 0.05));
      if (!best || score > best.score) best = { x: -p.half_m + i * p.step_m + wx * Math.max(0, edge - BACK_M), y: -p.half_m + j * p.step_m + wy * Math.max(0, edge - BACK_M), bearing: Math.atan2(sx, sy) * RAD, basin_m: basin, green: green / land, score };
    }
  return best;
}

/**
 * How far to move along the look to stand `BACK_M` short of the water, m, on a patch centred where the eye is: the
 * drawn ground ends where its samples are the sea's or stand below it, up to a whole sample from where a straight line
 * between two of them meets the sea's level. Without this the eye stood in the shallows. 0 where the look crosses no water's edge.
 */
export function toWatersEdge(p: Patch, bearing_deg: number): number {
  const [ux, uy] = [Math.sin(bearing_deg / RAD), Math.cos(bearing_deg / RAD)];
  const mid = (p.n - 1) / 2;
  const dry = (q: number) => {
    const k = Math.round(mid + q * uy) * p.n + Math.round(mid + q * ux);
    return p.cover[k] === 0 && p.floor_m[k]! > 0;
  };
  const most = Math.floor(mid) - 1;
  let best: number | null = null;
  for (let q = -most; q < most; q++) if (dry(q) && !dry(q + 1) && (best === null || Math.abs(q) < Math.abs(best))) best = q;
  return best === null ? 0 : best * p.step_m - BACK_M;
}

export type ShoreReader = Pick<ViewSession, "surfaceTilesAt">;
export type FoundShore = { ok: true; at: Shore } | { ok: false; why: string };

/** Coasts read closely before the best is taken. */
const LOOK_AT = 5;
/** Each step reads the ground this many levels finer, over this many of its samples either side. */
const FINER = 3;
const SAMPLES_ACROSS = 60;

/** The shore to stand on: `tiles` is the world's whole map (its six faces), with its plants on. `grow` lays them on finer
 *  ground, and `cloudAt` says how much of the sky over a place is clouded now: of shores much alike, the clear one shows its star. */
export async function findShore(
  k: ShoreReader,
  world: { system: string; body: string; radius_m: number },
  tiles: readonly SurfaceTile[],
  grow: (tiles: SurfaceTile[]) => Promise<SurfaceTile[]> = async (t) => t,
  cloudAt: (lat_deg: number, lon_deg: number) => Promise<number> = async () => 0,
): Promise<FoundShore> {
  const t0 = tiles[0];
  if (!t0) return { ok: false, why: "This world's map is not read yet." };
  const all = coastsOnMap(tiles, 3 * LOOK_AT);
  if (!all.length) return { ok: false, why: "No land here meets a sea." };
  const skies = await Promise.all(all.map(async (c) => ({ c, cloud: await cloudAt(c.lat_deg, c.lon_deg) })));
  // The sort keeps the map's own order among skies alike to a tenth.
  const coasts = skies.sort((a, b) => Math.round(a.cloud * 10) - Math.round(b.cloud * 10)).slice(0, LOOK_AT);
  const { system, body, radius_m } = world;
  let floor = levelFor(t0.spacing_m, 100);
  let best: { at: Shore; score: number } | null = null;
  for (const { c, cloud } of coasts) {
    let at = c;
    for (let level = Math.min(FINER, floor); ; level = Math.min(level + FINER, floor)) {
      const half = SAMPLES_ACROSS * (t0.spacing_m / 2 ** level);
      const r = await k.surfaceTilesAt(system, body, patchKeys(at.lat_deg, at.lon_deg, half, level, radius_m, t0.samples).slice(0, 24));
      if (!r.ok) return { ok: false, why: r.message };
      const least = r.refused.map((x) => floorFromRefusal(x.why)).find((x) => x !== null);
      if (typeof least === "number" && least < level) {
        floor = least;
        continue;
      }
      if (!r.tiles.length) break;
      const last = level === floor;
      const laid = last ? await grow(r.tiles) : r.tiles;
      const p = readPatch(laid, at.lat_deg, at.lon_deg, radius_m, half, 2 * SAMPLES_ACROSS + 1);
      const s = standOnShore(p);
      if (!s) break;
      at = latLon(localToDir(siteFrame(at.lat_deg, at.lon_deg), s.x, s.y, radius_m));
      if (last) {
        const by = toWatersEdge(readPatch(laid, at.lat_deg, at.lon_deg, radius_m, 2 * laid[0]!.spacing_m, 161), s.bearing);
        at = latLon(localToDir(siteFrame(at.lat_deg, at.lon_deg), by * Math.sin(s.bearing / RAD), by * Math.cos(s.bearing / RAD), radius_m));
        const score = s.score * (1.2 - cloud);
        if (!best || score > best.score) best = { score, at: { ...at, heading_deg: (s.bearing + 360) % 360, time: s.bearing >= 0 ? "dawn" : "dusk", basin_m: s.basin_m, green: s.green, cloud } };
        break;
      }
    }
  }
  return best ? { ok: true, at: best.at } : { ok: false, why: "No shore was found that can be stood on." };
}
