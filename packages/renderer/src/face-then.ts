// A world's True face at another date of its star's life (TP11): the same reader every True face is read through, with
// the world answered as the kernel says it is then. The sea stands lower in the same basins, what grows is that date's,
// the air is that date's, and steam closes the sky. So one face maker draws every date, and the globe, the card and the
// ground wear the same world: this file draws nothing itself.
import { constant, type DateUnder, type Json, type SurfaceTile } from "../../ui-contract/src/index.ts";
import { airFactsThen, seaStandsAt, steamSky, thawed, withSeaAt, type AirSaid } from "./ground-then.ts";
import type { FaceReader } from "./true-air.ts";
import type { WeatherCell, WeatherTile } from "./weather.ts";

/** With the ground's mean this hot no ice lies anywhere on it, poles and all: where water boils under one atmosphere, K. */
const NO_ICE_K = constant("T0C") + 100;

/** A world's own ground tiles with that share of its sea left and its mean ground that warm: dry floors bare, no ice on hot ground. */
export function groundThen(tiles: readonly SurfaceTile[], sea_left: number, t_surface_k?: number): SurfaceTile[] {
  const wet = withSeaAt(tiles, seaStandsAt(tiles, sea_left));
  return (t_surface_k ?? 0) > NO_ICE_K ? thawed(wet) : wet;
}

/**
 * A weather cell at the date. While there is a sea its own weather goes on, its low cloud giving way to the steam's
 * deck where that covers more; with none left the sky is clear but for the steam.
 */
function cellThen(c: WeatherCell, steam: ReturnType<typeof steamSky>, sea: boolean): WeatherCell {
  const deck = steam?.deck;
  const [first] = c.layers;
  const layers = deck && first ? [{ ...first, cloud_cover: deck.cover, cloud_type: "stratus", condensate: "water", optical_depth: deck.optical_depth, base_m: deck.base_m, top_m: deck.top_m }] : [];
  if (sea) return layers.length && layers[0]!.cloud_cover > first!.cloud_cover ? { ...c, layers: [...layers, ...c.layers.slice(1)] } : c;
  return { ...c, layers, precip_kind: "", precip_mm_day: 0, lightning_km2_yr: 0, aerosols: [] };
}

/** Today's weather over each world a date was asked for, by the ask: a date only lays its own cloud over it, so it is read once. */
const todays = new WeakMap<object, Map<string, ReturnType<FaceReader["weather"]>>>();
function todaysWeather(k: FaceReader, ask: Record<string, unknown>): ReturnType<FaceReader["weather"]> {
  let kept = todays.get(k);
  if (!kept) todays.set(k, (kept = new Map()));
  const key = JSON.stringify(ask, (_, v: unknown) => (typeof v === "bigint" ? String(v) : v));
  let r = kept.get(key);
  if (!r) {
    // One world's six faces, and the one before it.
    if (kept.size >= 12) kept.delete(kept.keys().next().value!);
    kept.set(key, (r = k.weather(ask)));
    void r.then((x) => void (x.ok || kept.delete(key)));
  }
  return r;
}

/** `k`, answering for `body` as it is at the date `under`; every other world and every other ask as today. */
export async function readerThen<K extends FaceReader>(k: K, system: string, body: string, under: DateUnder): Promise<K> {
  const asked = await k.livingCover?.({ system, body, tiles: [], under });
  const said: AirSaid | null = (asked?.ok && asked.living.then) || null;
  const world = (facts: Record<string, Json>, surf: Record<string, unknown> | undefined) => ({ gravity_m_s2: Number(surf?.gravity_m_s2) || 9.8, radius_m: Number(surf?.reference_radius_m ?? facts["body.radius"]) || 6e6 });
  const dated = JSON.stringify(under);
  let steam: ReturnType<typeof steamSky> = null;
  const then: Partial<FaceReader> = {
    async surfaceTiles(sys, b) {
      const r = await k.surfaceTiles(sys, b);
      if (!r.ok || b !== body || r.kind === "cloud-deck") return r;
      const tiles = groundThen(r.tiles, under.sea_left, said?.t_surface_k);
      // Another ground by another name: the picture on the GPU is kept until a tile's hash moves (texture-ladder.ts), and
      // what grows on a tile changes with the date too.
      return { ...r, tiles: tiles.map((t) => ({ ...t, hash: `${t.hash}@${dated}` })) };
    },
    ...(k.livingCover ? { livingCover: (ask) => k.livingCover!(ask.body === body && !ask.under ? { ...ask, under } : ask) } : {}),
    async weather(ask) {
      const field = ask.want === "field" && ask.body === body;
      const r = await (field ? todaysWeather(k, ask) : k.weather(ask));
      // Its own weather still blows while it has a sea and no steam to speak of.
      if (!r.ok || !field || (!steam && under.sea_left > 0)) return r;
      const t = r.data as WeatherTile;
      return { ok: true, data: { ...t, cells: t.cells.map((c) => cellThen(c, steam, under.sea_left > 0)) } };
    },
    ...(k.resolvedSystem
      ? {
          async resolvedSystem(sys) {
            const r = await k.resolvedSystem!(sys);
            const facts = r.ok ? r.result.facts[body] : undefined;
            if (!r.ok || !facts || !said) return r;
            const surf = r.result.surfaces.find((s) => s.address === body) as Record<string, unknown> | undefined;
            const air = airFactsThen(world(facts, surf), said);
            const { "v3.atmosphere": _v, ...kept } = facts;
            const its = { ...kept, "atmosphere.surface_pressure": air?.pressure_pa ?? 0, "atmosphere.composition_label": (air?.composition ?? {}) as Json };
            const surfaces = r.result.surfaces.map((s) => (s.address === body ? { ...s, t_surface_now_k: said.t_surface_k } : s));
            return { ...r, result: { ...r.result, surfaces, facts: { ...r.result.facts, [body]: its } } };
          },
        }
      : {}),
  };
  if (under.steam_pa > 0 && said) {
    const rs = await k.resolvedSystem?.(system);
    const facts = rs?.ok ? (rs.result.facts[body] ?? {}) : {};
    const surf = rs?.ok ? (rs.result.surfaces.find((s) => s.address === body) as Record<string, unknown> | undefined) : undefined;
    steam = steamSky(under.steam_pa, under.sea_left, said.pressure_bar, world(facts, surf).gravity_m_s2);
  }
  // The session's own methods, bound to it: they use its private state.
  return new Proxy(k, {
    get: (t, p) => {
      const own = (then as Record<string | symbol, unknown>)[p];
      if (own) return own;
      const v = (t as Record<string | symbol, unknown>)[p];
      return typeof v === "function" ? (v as (...x: unknown[]) => unknown).bind(t) : v;
    },
  });
}
