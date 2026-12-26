// Finding a place on a world by what is there: the thickest woods, and of those the one with the most rain falling now.
// The ground of a made-up world is its own in every campaign, so a place to go is looked for, never typed. Reads the
// kernel's living cover on the whole world once (level 0, about 40 km a sample) and its weather at a few places.
import { placeWeatherOf, stormAt, stormMarks, type GroundSpot, type LivingRead, type StormMark, type SurfaceTile, type ViewSession } from "../../ui-contract/src/index.ts";
import type { LivingReader } from "./living-look.ts";
import { nearestRiver, roughestNear, type SetReader } from "./settle-set.ts";
import { tileSpot } from "./surface-patch.ts";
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
export function thickestWoods(living: LivingRead, most = 8, apart_deg = APART_DEG): Woods[] {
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
  const near = Math.cos((apart_deg * Math.PI) / 180);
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

/** What a set of sites wants round it (a pack's group, `setting`): it is looked for on the whole world. Woods always. */
export type Want = "river" | "hills" | "storm";
export type SettingReader = LivingReader & SetReader & Pick<ViewSession, "weather" | "surfaceTiles">;

export interface Setting {
  lat_deg: number;
  lon_deg: number;
  canopy_m: number;
  closure: number;
  /** How far off the nearest flowing river is, m. */
  river_m?: number;
  /** How much the ground rises and falls over a kilometre at its roughest near there, m. */
  relief_m?: number;
  /** The storm on its way: its kind, and in how many days it is on the place. */
  storm?: { kind: string; in_days: number; /** The rain when its middle is nearest, mm a day. */ rain_mm_day: number };
}

/** Days ahead a storm is looked for, and how often the kernel is asked for the storms there are (one lives about nine days). */
const STORM_WITHIN_DAYS = 240;
const STORM_EVERY_DAYS = 5;
/** Woods this tall are as good as taller ones, m. */
const TALL_M = 30;
const tall = (w: Pick<Woods, "canopy_m">) => Math.min(1, w.canopy_m / TALL_M);
/**
 * Places looked at closely (a river scan each, about 0.4 s), the likeliest first, until this many have all that is
 * wanted, a storm that soaks it included: those have their hills read. Looking at every one took a minute, two on a slow machine, for the same place.
 */
const LOOK_CLOSELY = 64;
const READ_CLOSELY = 4;
/** Rain that makes a storm worth going for, mm a day: less than this is a wet day, and the search looks further. */
const SOAKING_MM_DAY = 20;
/** Places looked at lie at least this far apart, degrees of arc: a region scan is about a degree across. */
const LOOK_APART_DEG = 1;

/** A storm is on a place when its middle is within this share of its size: its rain falls hardest round the middle. */
const ON_IT = 0.75;

/** A storm and where its middle is, step by step: worked once, then met with every place looked at. */
interface StormPath {
  storm: StormMark;
  steps: { t: number; at: [number, number, number] }[];
}
const STORM_STEP_DAYS = 0.125;
export function stormPaths(storms: readonly StormMark[], day: number): StormPath[] {
  return storms.map((storm) => {
    const steps: StormPath["steps"] = [];
    for (let t = Math.max(day, storm.born); t <= Math.min(storm.ends, day + STORM_WITHIN_DAYS); t += STORM_STEP_DAYS) steps.push({ t, at: dirOf(stormAt(storm, t, false)) });
    return { storm, steps };
  });
}

/**
 * The storm likely to bring a place the most rain in the days looked at, having come from outside it: how many days until
 * it is on the place and until its middle is nearest. Null where none does. `draw` only sorts: how tightly it turns (its
 * wind over its size, which is what draws the damp air in), less the further off it passes. The kernel gives the rain.
 */
export function stormOver(paths: readonly StormPath[], day: number, d: readonly number[], radius_m: number): { kind: string; in_days: number; worst_in_days: number; draw: number } | null {
  let best: { kind: string; in_days: number; worst_in_days: number; draw: number } | null = null;
  for (const { storm: s, steps } of paths) {
    // The cosine of the angle within which it is on the place: a bigger one is nearer.
    const near = Math.cos(Math.min(Math.PI, (ON_IT * 1000 * s.size_km) / radius_m));
    let out = false;
    let on: number | null = null;
    let pass = { t: 0, cos: -1 };
    for (const { t, at: c } of steps) {
      const cos = c[0] * d[0]! + c[1] * d[1]! + c[2] * d[2]!;
      if (cos < near) out = true;
      else if (out) {
        on ??= t;
        if (cos > pass.cos) pass = { t, cos };
      }
    }
    if (on === null) continue;
    const miss = (Math.acos(Math.min(1, pass.cos)) * radius_m) / (1000 * s.size_km);
    const draw = (s.strength / s.size_km) * Math.exp(-2 * miss * miss);
    if (!best || draw > best.draw) best = { kind: s.kind, in_days: on - day, worst_in_days: pass.t - day, draw };
  }
  return best;
}
const dirOf = (p: { lat: number; lon: number }): [number, number, number] => {
  const [la, lo] = [(p.lat * Math.PI) / 180, (p.lon * Math.PI) / 180];
  return [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
};

/** The most water gathered on the samples round a direction (the wear's own drainage, 0 to 255), on the whole-world tiles. */
function flowNear(tiles: readonly SurfaceTile[], d: [number, number, number]): number {
  const n = tiles[0]?.samples ?? 0;
  if (!n) return 0;
  const { key, si, sj } = tileSpot(d, 0, n);
  const t = tiles.find((x) => x.key.face === key.face && x.key.level === 0);
  if (!t) return 0;
  let most = 0;
  for (let j = Math.max(0, Math.round(sj) - 1); j <= Math.min(n - 1, Math.round(sj) + 1); j++) for (let i = Math.max(0, Math.round(si) - 1); i <= Math.min(n - 1, Math.round(si) + 1); i++) most = Math.max(most, t.flow?.[j * n + i] ?? 0);
  return most;
}

/**
 * The place on a world that has the most of what is wanted: closed woods first, then a storm about to arrive, a flowing
 * river near, and the roughest ground beside it. Everything is read from the kernel for this world on this date; where
 * no place has it all, the best there is comes back with what it lacks left out.
 */
export async function findSetting(k: SettingReader, at: { system: string; body: string; day: number; radius_m: number }, wants: readonly Want[]): Promise<{ ok: true; at: Setting } | { ok: false; why: string }> {
  if (!k.livingCover) return { ok: false, why: "This screen cannot read what grows here." };
  const { system, body, radius_m } = at;
  const r = await k.livingCover({ system, body, tiles: [0, 1, 2, 3, 4, 5].map((face) => ({ face, level: 0, x: 0, y: 0 })) });
  if (!r.ok) return { ok: false, why: r.message };
  if (!r.living.land_life) return { ok: false, why: `No plants here: ${r.living.why[0] ?? "nothing lives on this land"}.` };
  const seen = new Map<string, StormMark>();
  for (let ahead = 0; wants.includes("storm") && ahead <= STORM_WITHIN_DAYS; ahead += STORM_EVERY_DAYS) {
    const read = await k.weather({ want: "systems", system, body, day: at.day + ahead });
    if (!read.ok) break;
    for (const s of stormMarks(read.data as unknown as StormMark[])) if (s.track?.length && !seen.has(s.id)) seen.set(s.id, s);
  }
  const storms = stormPaths([...seen.values()], at.day);
  const woods = thickestWoods(r.living, LOOK_CLOSELY * 40, LOOK_APART_DEG).map((w) => ({ w, storm: stormOver(storms, at.day, dirOf({ lat: w.lat_deg, lon: w.lon_deg }), radius_m) }));
  if (!woods.length) return { ok: false, why: "Plants grow here, but no wood closes over the ground anywhere." };
  // Rivers big enough to carve a channel are few: the whole-world tiles say where water gathers, so the scans go there.
  const wet = wants.includes("river") ? await k.surfaceTiles(system, body) : null;
  const flows = (w: Woods) => (wet?.ok ? flowNear(wet.tiles, dirOf({ lat: w.lat_deg, lon: w.lon_deg })) : 0);
  const byRiver = woods.filter((x) => flows(x.w) > 0);
  if (byRiver.length) woods.splice(0, woods.length, ...byRiver);
  // The ones with the hardest storm coming first, tall woods before low ones.
  const worth = (x: (typeof woods)[number]) => (x.storm?.draw ?? 0) * tall(x.w);
  if (storms.length) woods.sort((a, b) => worth(b) - worth(a));
  const rainWith = async (spot: GroundSpot, in_days: number) => {
    const w = await k.weather({ want: "place", system, body, lat: spot.lat_deg, lon: spot.lon_deg, day: at.day + in_days });
    return (w.ok ? placeWeatherOf(w.data)?.now.falling_mm_day : undefined) ?? 0;
  };
  const looked: { at: Setting; bank: GroundSpot; worst?: { kind: string; in_days: number; worst_in_days: number } }[] = [];
  const soaked = (x: (typeof looked)[number]) => (x.at.storm?.rain_mm_day ?? 0) >= SOAKING_MM_DAY;
  const has = (x: (typeof looked)[number]) => (x.worst ? 2 : 0) + (x.at.river_m !== undefined ? 2 : 0) + (soaked(x) ? 1 : 0);
  const whole = (x: (typeof looked)[number]) => (!wants.includes("river") || x.at.river_m !== undefined) && (!wants.includes("storm") || soaked(x));
  for (const { w, storm } of woods.slice(0, LOOK_CLOSELY)) {
    const here: Setting = { ...w };
    let bank: GroundSpot = { lat_deg: w.lat_deg, lon_deg: w.lon_deg };
    if (wants.includes("river")) {
      const near = await nearestRiver(k, system, body, radius_m, bank);
      if (near) ((here.river_m = near.off_m), (bank = near.at));
    }
    // The kernel's own rain there with the storm at its nearest: a near miss on the chart can still be a dry one.
    if (storm && (here.river_m !== undefined || !wants.includes("river"))) here.storm = { kind: storm.kind, in_days: storm.in_days, rain_mm_day: await rainWith(bank, storm.worst_in_days) };
    looked.push({ at: here, bank, ...(storm ? { worst: storm } : {}) });
    if (looked.filter(whole).length >= READ_CLOSELY) break;
  }
  const scene = (x: (typeof looked)[number]) => (x.at.storm?.rain_mm_day ?? 0) * tall(x.at);
  looked.sort((a, b) => has(b) - has(a) || scene(b) - scene(a));
  let best = looked.filter((x) => has(x) === has(looked[0]!)).slice(0, READ_CLOSELY);
  for (const x of best) if (x.worst && !x.at.storm) x.at.storm = { kind: x.worst.kind, in_days: x.worst.in_days, rain_mm_day: await rainWith(x.bank, x.worst.worst_in_days) };
  const most = Math.max(...best.map(scene));
  best = best.filter((x) => scene(x) >= most / 2);
  if (wants.includes("hills")) {
    for (const x of best) {
      const rough = await roughestNear(k, system, body, x.bank, radius_m);
      if (rough) x.at.relief_m = rough.relief_m;
    }
    best.sort((a, b) => (b.at.relief_m ?? 0) - (a.at.relief_m ?? 0));
  }
  const { at: found, bank } = best[0]!;
  return { ok: true, at: { ...found, lat_deg: bank.lat_deg, lon_deg: bank.lon_deg } };
}
