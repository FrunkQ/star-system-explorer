// Where a set of built things goes when some of them belong by a kind of ground (pack `groups`, `near` on a thing): one
// that belongs on a river bank takes the whole set to the nearest river, and one that belongs among hills looks for the
// roughest ground round its own spot. The kernel's rivers and heights are read, never changed, and a world that has no
// such ground near leaves the thing where the set puts it, and says so.
import { POI_SCAN, sayNumber, spotBeside, type DesignGroup, type GroundSpot, type ViewSession } from "../../ui-contract/src/index.ts";
import { RIVER_BANK_SLOPE, type River } from "./ground-rivers.ts";
import { BESIDE_M, laidFrom, settleDam, type DamWork } from "./settle-dam.ts";
import { PEAKS_REACH, peaksRound } from "./settle-peaks.ts";
import { floorFromRefusal, heightAt, isLiquid, patchKeys, readPatch, type Patch } from "./surface-patch.ts";

type Thing = DesignGroup["things"][number];
export type SetReader = Pick<ViewSession, "groundCharacter" | "surfaceTilesAt" | "readDams">;

/** Room left between a river's bank and the middle of the thing beside it, m: a station's slab and a way round it. */
export const BANK_ROOM_M = 60;
/** A set this near to where it belongs is there, m. */
const SAME_M = 5;
/** How far a thing among hills may stand from its own spot, m, and the patch of ground its roughness is judged over. */
export const HILLS_WITHIN_M = 4000;
const HILLS_OVER_M = 500;
/** Ground asked at this level first; the kernel names its own floor when that is coarser. */
const FINE_LEVEL = 12;
/** The most tiles one ask brings. */
const TILES_AN_ASK = 24;

const D = Math.PI / 180;
/** Metres east and north of a place (small angles, good to under a percent over the scan). */
export function metresFrom(at: GroundSpot, p: { lat_deg: number; lon_deg: number }, radius_m: number): [number, number] {
  return [radius_m * (((p.lon_deg - at.lon_deg + 540) % 360) - 180) * D * Math.cos(at.lat_deg * D), radius_m * (p.lat_deg - at.lat_deg) * D];
}

interface Reach {
  a: [number, number];
  b: [number, number];
  /** From the river's middle to where its banks meet the ground, m. */
  half_m: number;
  /** The ground its banks meet, m. */
  bank_m: number;
}

export function reachesOf(rivers: readonly River[], at: GroundSpot, radius_m: number): Reach[] {
  const out: Reach[] = [];
  for (const r of rivers) {
    if (r.state !== "flowing") continue;
    for (let i = 0; i + 1 < r.vertices.length; i++) {
      const [p, q] = [r.vertices[i]!, r.vertices[i + 1]!];
      const half = (v: typeof p) => v.channel_width_m / 2 + Math.max(0, v.bank_m - (v.z_m - v.depth_m)) / RIVER_BANK_SLOPE;
      out.push({ a: metresFrom(at, p, radius_m), b: metresFrom(at, q, radius_m), half_m: Math.max(half(p), half(q)), bank_m: Math.max(p.bank_m, q.bank_m) });
    }
  }
  return out;
}

/** The nearest point of a reach to a point, and how far off it is. */
export function nearestOn(r: Reach, x: number, y: number): { x: number; y: number; d: number } {
  const [ex, ey] = [r.b[0] - r.a[0], r.b[1] - r.a[1]];
  const l2 = ex * ex + ey * ey;
  const t = l2 > 0 ? Math.min(1, Math.max(0, ((x - r.a[0]) * ex + (y - r.a[1]) * ey) / l2)) : 0;
  const [px, py] = [r.a[0] + t * ex, r.a[1] + t * ey];
  return { x: px, y: py, d: Math.hypot(x - px, y - py) };
}

/**
 * How far to move a whole set, metres east and north, so that `bank` stands on the bank of the nearest flowing river and
 * nothing else of the set stands in one, and where the far bank is across the water from it, metres from the set's own
 * middle; null where no river in the read will do.
 */
export function bankShift(rivers: readonly River[], at: GroundSpot, radius_m: number, things: readonly Pick<Thing, "east_m" | "north_m" | "near">[], bank: number): { shift: [number, number]; across: [number, number] } | null {
  const reaches = reachesOf(rivers, at, radius_m);
  const w = things[bank]!;
  const tries = reaches
    .map((r) => ({ r, n: nearestOn(r, w.east_m, w.north_m) }))
    .sort((p, q) => p.n.d - q.n.d);
  for (const { r, n } of tries) {
    const [ex, ey] = [r.b[0] - r.a[0], r.b[1] - r.a[1]];
    const l = Math.hypot(ex, ey) || 1;
    const side = Math.sign((w.east_m - n.x) * -ey + (w.north_m - n.y) * ex) || 1;
    // The bank on the set's own side first, then the far one.
    for (const s of [side, -side]) {
      const off = r.half_m + BANK_ROOM_M;
      const shift: [number, number] = [n.x + (s * -ey * off) / l - w.east_m, n.y + (s * ex * off) / l - w.north_m];
      const clear = things.every((t) => t.near === "far bank" || reaches.every((o) => nearestOn(o, t.east_m + shift[0], t.north_m + shift[1]).d >= o.half_m + BANK_ROOM_M - 1));
      if (clear) return { shift, across: [n.x - (s * -ey * off) / l, n.y - (s * ex * off) / l] };
    }
  }
  return null;
}

/** The roughest dry ground of a patch: the spot whose surroundings rise and fall most, and by how much, m. */
export function roughest(p: Patch, within_m: number, over_m: number): { x: number; y: number; relief_m: number } | null {
  let best: { x: number; y: number; relief_m: number } | null = null;
  const step = over_m / 2;
  for (let y = -within_m; y <= within_m; y += step)
    for (let x = -within_m; x <= within_m; x += step) {
      if (Math.hypot(x, y) > within_m) continue;
      let hi = -Infinity;
      let lo = Infinity;
      for (const dy of [-over_m, -step, 0, step, over_m])
        for (const dx of [-over_m, -step, 0, step, over_m]) {
          const h = heightAt(p, x + dx, y + dy);
          hi = Math.max(hi, h);
          lo = Math.min(lo, h);
        }
      if (!best || hi - lo > best.relief_m) best = { x, y, relief_m: hi - lo };
    }
  return best;
}

/** Ground this level or better is as good as a base asks for, as a share (about four degrees). */
const LEVEL_ENOUGH = 0.07;
/** A steeper spot nearer beats a leveller one farther off by this much slope a kilometre. */
const SLOPE_A_KM = 0.03;

/**
 * Where a thing `over_m` in reach would stand most level round a spot: the spot itself where that is level enough, else
 * the best dry ground within `within_m`, a near one before one a little leveller; metres east and north, with the slope
 * (rise over run, across the whole of it) there and at the spot. `keep`: ground it must leave free, where someone stands.
 */
export function levellest(p: Patch, within_m: number, over_m: number, keep?: { x: number; y: number; r_m: number }): { x: number; y: number; slope: number; was: number } {
  const slopeAt = (x: number, y: number): number => {
    const h = (dx: number, dy: number) => heightAt(p, x + dx * over_m, y + dy * over_m);
    let worst = 0;
    for (const [dx, dy] of [[1, 0], [0, 1], [Math.SQRT1_2, Math.SQRT1_2], [Math.SQRT1_2, -Math.SQRT1_2]] as const) {
      const [a, m, b] = [h(-dx, -dy), h(0, 0), h(dx, dy)];
      worst = Math.max(worst, Math.abs(b - a) / (2 * over_m), Math.abs(m - a) / over_m, Math.abs(b - m) / over_m);
    }
    return worst;
  };
  const wet = (x: number, y: number) => {
    const at = (v: number) => Math.min(p.n - 1, Math.max(0, Math.round((v + p.half_m) / p.step_m)));
    return isLiquid(p.cover[at(y) * p.n + at(x)]!);
  };
  const was = slopeAt(0, 0);
  let best = { x: 0, y: 0, slope: was, was };
  if (was <= LEVEL_ENOUGH && !wet(0, 0)) return best;
  let cost = wet(0, 0) ? Infinity : was;
  const step = Math.max(p.step_m, over_m / 2);
  for (let y = -within_m; y <= within_m; y += step)
    for (let x = -within_m; x <= within_m; x += step) {
      const far = Math.hypot(x, y);
      if (far > within_m || wet(x, y) || (keep && Math.hypot(x - keep.x, y - keep.y) < keep.r_m)) continue;
      const slope = slopeAt(x, y);
      const c = Math.max(slope, LEVEL_ENOUGH) + (SLOPE_A_KM * far) / 1000;
      if (c < cost - 1e-9) ((cost = c), (best = { x, y, slope, was }));
    }
  return best;
}

/** The levellest ground near a spot, read at the finest the kernel has; null where the ground cannot be read. */
export async function levelNear(k: Pick<SetReader, "surfaceTilesAt">, system: string, body: string, radius_m: number, at: GroundSpot, within_m: number, over_m: number, keep?: { x: number; y: number; r_m: number }): Promise<{ at: GroundSpot; east_m: number; north_m: number; slope: number; was: number } | null> {
  const p = await patchRound(k, system, body, at, radius_m, within_m + over_m);
  if (!p) return null;
  const b = levellest(p, within_m, over_m, keep);
  return { at: b.x || b.y ? spotBeside(at, radius_m, b.x, b.y) : at, east_m: b.x, north_m: b.y, slope: b.slope, was: b.was };
}

/** A round hollow with a rim all round it: its middle, metres east and north, how far out the rim is and how high it stands over the floor. */
export interface Bowl {
  x: number;
  y: number;
  rim_m: number;
  deep_m: number;
}
/** A hollow counts as a crater where its lowest rim stands this much of the rim's distance over the floor (fudge register, BM2-dome). */
const BOWL_RISE = 0.05;
/** And no more than this: a fresh crater is a fifth as deep as it is wide, and anything steeper has no floor to build on (Pike 1977). */
const BOWL_STEEP = 0.4;
/** How much of the way to the rim its floor is read over. */
const BOWL_FLOOR = 0.5;

/** The best crater on a patch whose rim lies between two distances from its middle: the deepest for its size, dry, with a rim on every side. */
export function craterOn(p: Patch, least_m: number, most_m: number): Bowl | null {
  const ring = Array.from({ length: 12 }, (_, i) => [Math.cos((i * Math.PI) / 6), Math.sin((i * Math.PI) / 6)] as const);
  const wet = (x: number, y: number) => {
    const at = (v: number) => Math.min(p.n - 1, Math.max(0, Math.round((v + p.half_m) / p.step_m)));
    return isLiquid(p.cover[at(y) * p.n + at(x)]!);
  };
  let best: (Bowl & { v: number }) | null = null;
  for (let r = least_m; r <= most_m; r *= 1.15) {
    const step = Math.max(p.step_m, r / 6);
    const room = p.half_m - r;
    for (let y = -room; y <= room; y += step)
      for (let x = -room; x <= room; x += step) {
        const mid = heightAt(p, x, y);
        let rim = Infinity;
        let floor = mid;
        for (const [c, s] of ring) {
          rim = Math.min(rim, heightAt(p, x + c * r, y + s * r));
          floor = Math.max(floor, heightAt(p, x + c * r * BOWL_FLOOR, y + s * r * BOWL_FLOOR));
        }
        // Down from the rim on every side, and lower at the middle than half way out.
        const deep = rim - mid;
        const v = Math.min(deep, 2 * (rim - floor)) / r;
        if (v >= BOWL_RISE && deep <= BOWL_STEEP * r && (!best || v > best.v) && !wet(x, y)) best = { x, y, rim_m: r, deep_m: deep, v };
      }
  }
  return best && { x: best.x, y: best.y, rim_m: best.rim_m, deep_m: best.deep_m };
}

/** A crater near a spot that a thing `least_m` in reach fits in, so a dome can stand on its rim; null where there is none that size. */
export async function craterNear(k: Pick<SetReader, "surfaceTilesAt">, system: string, body: string, radius_m: number, at: GroundSpot, least_m: number, most_m: number): Promise<(Bowl & { at: GroundSpot }) | null> {
  const p = await patchRound(k, system, body, at, radius_m, CRATER_WITHIN * most_m, 161);
  const b = p && craterOn(p, least_m, most_m);
  return b && { ...b, at: spotBeside(at, radius_m, b.x, b.y) };
}
/** How far a crater is looked for, in the widest rims looked for. */
const CRATER_WITHIN = 4;

export async function patchRound(k: Pick<SetReader, "surfaceTilesAt">, system: string, body: string, at: GroundSpot, radius_m: number, half_m: number, n = 81): Promise<Patch | null> {
  let level = FINE_LEVEL;
  // On a small world, or over a wide patch, a coarser level covers it in one ask.
  while (level > 0 && patchKeys(at.lat_deg, at.lon_deg, half_m, level, radius_m).length > TILES_AN_ASK) level--;
  for (let tries = 0; tries < 3; tries++) {
    const r = await k.surfaceTilesAt(system, body, patchKeys(at.lat_deg, at.lon_deg, half_m, level, radius_m));
    if (!r.ok) return null;
    const floor = r.refused.map((x) => floorFromRefusal(x.why)).find((x) => x !== null);
    if (floor !== undefined && floor !== null && floor < level) level = floor;
    else return r.tiles.length ? readPatch(r.tiles, at.lat_deg, at.lon_deg, radius_m, half_m, n) : null;
  }
  return null;
}

/** The region scan with nothing smaller than itself listed: only its rivers are read here, and the landforms cost most of the time. */
export const RIVERS_ONLY = { ...POI_SCAN, min_size_m: POI_SCAN.radius_m };

/** The nearest point of a flowing river within a region scan of a place, and how far off it is, m. */
export async function nearestRiver(k: Pick<SetReader, "groundCharacter">, system: string, body: string, radius_m: number, at: GroundSpot): Promise<{ at: GroundSpot; off_m: number } | null> {
  const r = await k.groundCharacter({ system, body, tiles: [], site: { lat_deg: at.lat_deg, lon_deg: at.lon_deg, ...RIVERS_ONLY } });
  if (!r.ok) return null;
  return nearestReach((r.ground.rivers ?? []) as River[], at, radius_m);
}

function nearestReach(rivers: readonly River[], at: GroundSpot, radius_m: number): { at: GroundSpot; off_m: number } | null {
  const near = reachesOf(rivers, at, radius_m)
    .map((x) => nearestOn(x, 0, 0))
    .sort((a, b) => a.d - b.d)[0];
  return near ? { at: spotBeside(at, radius_m, near.x, near.y), off_m: near.d } : null;
}

/** The roughest ground within reach of a place: metres east and north of it, and how much it rises and falls. */
export async function roughestNear(k: Pick<SetReader, "surfaceTilesAt">, system: string, body: string, at: GroundSpot, radius_m: number): Promise<{ x: number; y: number; relief_m: number } | null> {
  const p = await patchRound(k, system, body, at, radius_m, HILLS_WITHIN_M + HILLS_OVER_M);
  return p && roughest(p, HILLS_WITHIN_M, HILLS_OVER_M);
}

/** Each thing's spot on the ground (null for one in orbit), and what was moved or could not be, in words. */
export async function settleSet(k: SetReader, system: string, body: string, radius_m: number, at: GroundSpot, group: Pick<DesignGroup, "things" | "dam">): Promise<{ spots: (GroundSpot | null)[]; says: string[]; works: DamWork[] }> {
  const { things } = group;
  let works: DamWork[] = [];
  let byDam: Map<Thing, GroundSpot> | null = null;
  const says: string[] = [];
  const km = (m: number) => (m >= 1000 ? `${sayNumber(m / 1000, 2)} km` : `${sayNumber(m, 2)} m`);
  const down = things.filter((t) => !t.height_km);
  let [e, n] = [0, 0];
  let across: [number, number] | null = null;
  // A dam takes the set to its valley and turns it with the river: what is by nothing there goes with whichever of the
  // things on the flood plain it is closest to (else with the one at the wall's end), turned as that is.
  let turned: ((t: Thing) => GroundSpot) | null = null;
  const end = group.dam ? down.findIndex((t) => t.near === "dam") : -1;
  if (end >= 0) {
    const w = down[end]!;
    const mid = spotBeside(at, radius_m, w.east_m, w.north_m);
    const r = await k.groundCharacter({ system, body, tiles: [], site: { lat_deg: mid.lat_deg, lon_deg: mid.lon_deg, ...RIVERS_ONLY } });
    const rivers = r.ok ? ((r.ground.rivers ?? []) as River[]) : [];
    const near = nearestReach(rivers, mid, radius_m);
    const d = near ? await settleDam(k, system, body, radius_m, near.at, group, rivers) : { why: "no river runs near" };
    if ("why" in d) says.push(`${group.dam!.name} could not be built: ${d.why}`);
    else {
      works = d.works;
      byDam = d.spots;
      const plain = [...d.spots.keys()].filter((t) => t.near === "flood plain");
      if (plain.length) says.push(`${plain.map((t) => t.name).join(" and ")} on the flood plain below ${group.dam!.name}`);
      const moved = Math.hypot(...metresFrom(mid, d.spots.get(w)!, radius_m));
      if (moved > SAME_M) says.push(`moved ${km(moved)} so that ${w.name} is at the end of ${group.dam!.name}`);
      const off = (t: Thing, q: Thing) => Math.hypot(t.east_m - q.east_m, t.north_m - q.north_m);
      turned = (t) => {
        const q = t.near === "hills" ? w : ([...plain].sort((a, b) => off(t, a) - off(t, b))[0] ?? w);
        const by = laidFrom(d.spots.get(q)!, radius_m, t.east_m - q.east_m, t.north_m - q.north_m);
        // Between two that stand together (a light on the track from the pad to the base) it keeps its share of the way,
        // also where the second moved back from the river.
        const o = t.near === "hills" ? undefined : plain.find((p) => p !== q && off(p, q) <= BESIDE_M);
        if (!o) return by;
        const share = ((t.east_m - q.east_m) * (o.east_m - q.east_m) + (t.north_m - q.north_m) * (o.north_m - q.north_m)) / off(o, q) ** 2;
        const other = metresFrom(by, laidFrom(d.spots.get(o)!, radius_m, t.east_m - o.east_m, t.north_m - o.north_m), radius_m);
        const f = Math.max(0, 2 * share - 0.5);
        return { ...spotBeside(by, radius_m, other[0] * f, other[1] * f), faces_deg: by.faces_deg ?? 0 };
      };
    }
  }
  const bank = down.findIndex((t) => t.near === "river");
  if (bank >= 0) {
    const w = down[bank]!;
    const mid = spotBeside(at, radius_m, w.east_m, w.north_m);
    const r = await k.groundCharacter({ system, body, tiles: [], site: { lat_deg: mid.lat_deg, lon_deg: mid.lon_deg, ...POI_SCAN } });
    const found = r.ok ? bankShift((r.ground.rivers ?? []) as River[], at, radius_m, down, bank) : null;
    if (found) {
      across = found.across;
      // Already on the bank (the place was looked for): a metre or two of rounding moves nothing.
      if (Math.hypot(...found.shift) > SAME_M) [e, n] = found.shift;
      if (e || n) says.push(`moved ${km(Math.hypot(e, n))} so that ${w.name} is on a river bank`);
    } else says.push(`no river runs within ${km(POI_SCAN.radius_m)}, so ${w.name} stands without one`);
  }
  const spots: (GroundSpot | null)[] = [];
  for (const t of things) {
    if (t.height_km) {
      spots.push(null);
      continue;
    }
    const dammed = byDam?.get(t);
    if (dammed) {
      spots.push(dammed);
      continue;
    }
    if (t.near === "far bank" && across) {
      spots.push(spotBeside(at, radius_m, across[0], across[1]));
      continue;
    }
    const buried = t.buried !== undefined ? { buried: t.buried } : {};
    const spot = turned ? turned(t) : spotBeside(at, radius_m, t.east_m + e, t.north_m + n);
    const rough = t.near === "hills" ? await roughestNear(k, system, body, spot, radius_m) : null;
    const faces = ((spot.faces_deg ?? 0) + (t.faces_deg ?? 0)) % 360;
    const stands = rough ? spotBeside(spot, radius_m, rough.x, rough.y) : spot;
    spots.push({ ...stands, ...(turned || t.faces_deg !== undefined ? { faces_deg: faces } : {}), ...buried });
    const round = t.peaks ? await patchRound(k, system, body, stands, radius_m, PEAKS_REACH * t.peaks.off_m) : null;
    if (round) works = [...works, ...peaksRound(round, stands, faces, t.peaks!, radius_m)];
  }
  return { spots, says, works };
}
