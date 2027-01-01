// Where a base goes and what the spot is like (BM1; Alex 25 Dec 2026: "it just knows to need to place them at an
// interesting PoI on the planet"). The points are the world's own (`surface_landmarks`, points-of-interest.ts); the
// ground is judged as a landing judges it (`plan_descent`'s site), and the air, sunlight, day and radiation are the
// kernel's reads. Nothing is worked out here but which of the points suits.
import type { BaseSumsAsk } from "./base-sums.ts";
import { keyedShare, spotBeside, type GroundSpot } from "./by-hand.ts";
import { PRESENT_S } from "./present.ts";
import { constant, sheetUnitFactor } from "./sheet.ts";
import { poiOrder, poiWords, poisFromLandmarks, type PointOfInterest } from "./points-of-interest.ts";
import { bareGroundK, readPlaceWeather } from "./place-weather.ts";
import { systemOfPlace } from "./party.ts";
import type { ViewSession } from "./session.ts";

/** What a base asks of its spot: the figures known, and whether a person can walk about there. */
export interface BaseSpot {
  ask: Partial<BaseSumsAsk>;
  walkable: boolean;
  wet: boolean;
  temperature_k?: number;
  /** The weight things have there, m/s². */
  gravity_m_s2?: number;
  /** The habitability class there, in the pack's words. */
  outside?: string;
}

/** A pack's order for one of its templates: what the maker builds where the world's codes call for it. */
export interface BaseOrderRow {
  /** The template it is for. */
  id: string;
  purpose: string;
  people: number;
  pads?: number;
  /** For the look: rich, old, garrison... */
  words?: string[];
  spun?: boolean;
  /** Down on the world, wherever its template stands: a hideout hides. */
  ground?: boolean;
}

/** Every order the campaign's packs bring (`provides.other.base_orders.orders`), by template id, a later pack's winning. */
export function baseOrders(packs: readonly { id: string }[]): Map<string, BaseOrderRow> {
  const out = new Map<string, BaseOrderRow>();
  for (const p of packs) for (const o of (p as { provides?: { other?: { base_orders?: { orders?: BaseOrderRow[] } } } }).provides?.other?.base_orders?.orders ?? []) out.set(o.id, o);
  return out;
}

const DAY_S = constant("day");

/** The spot as the kernel reads it: the world's own open ground is read by `base_sums` from `world`, and the weather there,
 * where there is weather, says the air, the warmth and the wind at the spot itself. With no air there is only the ground's own
 * heat, which the kernel means over the year itself. */
export async function readBaseSpot(session: ViewSession, world: string, lat_deg: number, lon_deg: number, at_s?: bigint): Promise<BaseSpot> {
  const system = systemOfPlace(world);
  const day = Number((at_s ?? PRESENT_S) - PRESENT_S) / DAY_S;
  const [weather, g] = system
    ? await Promise.all([readPlaceWeather(session, { system, body: world, lat: lat_deg, lon: lon_deg, day, ground: null }).catch(() => null), session.bodyResult?.(system, world, "gravity_m_s2").catch(() => null)])
    : [null, null];
  const w = weather?.ok ? weather.weather : null;
  const bare_k = bareGroundK(w);
  return {
    ask: {
      world,
      latitude_deg: lat_deg,
      ...(w ? { pressure_pa: w.now.pressure_bar * sheetUnitFactor("bar"), ...(bare_k === null ? { temperature_k: w.now.temperature_k } : {}), gust_m_s: w.now.wind_m_s * (1 + w.now.gustiness) } : {}),
    },
    // Only the easiest class or two: no mask, no suit.
    walkable: !!w?.outside && w.outside.steps_from_easiest <= 1,
    wet: (w?.year ?? []).some((m) => m.falling_mm_day > 1) || (w?.now.falling_mm_day ?? 0) > 1,
    ...(w ? { temperature_k: bare_k ?? w.now.temperature_k } : {}),
    ...(typeof g === "number" ? { gravity_m_s2: g } : {}),
    ...(w?.outside?.name ? { outside: w.outside.name } : {}),
  };
}

/** The points a purpose likes, best first: its own kinds in its own order, then anything notable; each with a throw of
 * the seed, so two bases on one world do not fight over one mountain. `taken` are places something already stands at. */
export function sitesFor(points: readonly PointOfInterest[], kinds: readonly string[] | undefined, seed: number, taken: readonly { lat_deg: number; lon_deg: number }[] = []): PointOfInterest[] {
  const any = !kinds?.length || kinds.includes("any");
  const rank = (p: PointOfInterest) => {
    const i = (kinds ?? []).findIndex((k) => p.kind.includes(k));
    return (i >= 0 ? Math.min(2, i * 0.2) : any ? 1 : 5) + (p.notable ? 0 : 1.5) + 2.2 * keyedShare(`${seed}/${p.id}`) + (Math.abs(p.lat_deg) > 75 ? 2 : 0) + (taken.some((t) => Math.hypot(t.lat_deg - p.lat_deg, t.lon_deg - p.lon_deg) < 1) ? 6 : 0);
  };
  return poiOrder(points.filter((p) => !["ocean", "continent", "deep"].includes(p.kind) && !p.id.startsWith("climate@")))
    .map((p) => ({ p, v: rank(p) }))
    .sort((a, b) => a.v - b.v)
    .map((x) => x.p);
}

export interface BaseSite {
  spot: GroundSpot;
  /** The point it is by, and in words how it lies to it. */
  by: PointOfInterest | null;
  words: string;
}

/** Ground a base is content with: this level or better, dry, and what a lander would call fit. */
const GOOD_SLOPE_DEG = 6;
/** How many spots it judges before it takes the best of them: each is a landing's worth of reading. */
const TRIES = 6;

/** Dry, level ground by a point that suits: beside it, not in it. One spot by each point in turn, best points first, and
 * the first good one is taken; where none can be judged, the first point's side. */
export async function findSite(session: ViewSession, world: { address: string; radius_m: number; label: string }, kinds: readonly string[] | undefined, seed: number, taken: readonly { lat_deg: number; lon_deg: number }[] = []): Promise<BaseSite> {
  const system = systemOfPlace(world.address);
  const marks = system ? await session.surfaceLandmarks(system, world.address, 120).catch(() => null) : null;
  const points = sitesFor(marks?.ok ? poisFromLandmarks(marks.landmarks) : [], kinds, seed, taken).slice(0, 3);
  let best: { site: BaseSite; v: number } | null = null;
  for (let n = 0; n < TRIES && points.length; n++) {
    const p = points[n % points.length]!;
    const k = Math.floor(n / points.length);
    const a = 2 * Math.PI * keyedShare(`${seed}/${p.id}/${k}`);
    // Off its edge for a small thing; for one as wide as a county, part of the way out.
    // A lake or a sea is gone all the way round, or the spot is in it.
    const off = Math.min(/^(lake|sea|inland-sea|bay|gulf)$/.test(p.kind) ? Infinity : 60_000, Math.max(1500, 0.55 * p.size_m)) * (0.9 + 0.35 * k);
    const t = spotBeside({ lat_deg: p.lat_deg, lon_deg: p.lon_deg }, world.radius_m, off * Math.sin(a), off * Math.cos(a));
    const j = await session.planDescent({ system: system!, body: world.address, lat_deg: t.lat_deg, lon_deg: t.lon_deg, lander: "capsule" }).catch(() => null);
    const s = j?.ok ? j.plan.site : null;
    const v = s ? (s.under_liquid ? 1000 : 0) + Math.max(s.slope_deg, s.local_slope_deg) + (s.ok ? 0 : 5) : 40;
    if (!best || v < best.v) best = { v, site: { spot: { lat_deg: round5(t.lat_deg), lon_deg: round5(t.lon_deg) }, by: p, words: `near ${pointWords(p)}` } };
    if (best.v < GOOD_SLOPE_DEG) break;
  }
  if (best && best.v < 1000) return best.site;
  // Nothing is known of its land: a spot in its middle latitudes.
  return { spot: { lat_deg: round5(40 * (keyedShare(`${seed}/lat`) - 0.5)), lon_deg: round5(360 * keyedShare(`${seed}/lon`) - 180) }, by: null, words: `on ${world.label}` };
}

const round5 = (x: number) => Math.round(x * 1e5) / 1e5;
const pointWords = (p: PointOfInterest): string => (p.name ? `${p.name} (${p.kind.replace(/-/g, " ")})` : `a ${poiWords(p).toLowerCase()}`);
