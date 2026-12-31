// A world's ground at another date of its star's life (GD1, GD2): its sea standing lower in the same basins, the steam
// the sea turned into overhead, and the air that is left. How much is left of each is the kernel's (sse-time worlds.rs,
// handed on by ui-contract world-then.ts); this file only finds where that much water stands on this world's own map
// and what that much air looks like from under it. Nothing is kept: the same date draws the same ground.
import { sheetUnitFactor, type Json, type LivingRead, type SurfaceTile } from "../../ui-contract/src/index.ts";
import { airFromOptics, airRequest, formulaOf, type Air, type AirFacts } from "./atmosphere.ts";
import type { CloudDeck, GroundWeather } from "./ground-weather.ts";
import { COVER_ICE, COVER_WATER, isSea, openGround } from "./surface-patch.ts";
import { withGasAbsorb } from "./true-air.ts";
import type { AirShape } from "./air-luts.ts";

/**
 * How high the sea stands with `share` of its water left, m from today's level (0 or below; minus infinity with none):
 * the level at which the basins of the world's own map (its six level-0 faces) hold that share of what they hold today.
 */
export function seaStandsAt(map: readonly SurfaceTile[], share: number): number {
  if (share >= 1) return 0;
  if (share <= 0) return Number.NEGATIVE_INFINITY;
  const depth: number[] = [];
  const area: number[] = [];
  for (const t of map) {
    if (t.key.level !== 0) continue;
    const n = t.samples;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const k = j * n + i;
        const d = -t.elevation_dm[k]! / 10;
        if (!(d > 0) || !(isSea(t.cover[k]!) || t.cover[k] === COVER_ICE)) continue;
        const [u, v] = [(2 * (i + 0.5)) / n - 1, (2 * (j + 0.5)) / n - 1];
        depth.push(d);
        // A cube face's sample seen from the middle of the world.
        area.push((1 + u * u + v * v) ** -1.5);
      }
  }
  if (!depth.length) return 0;
  const holds = (down: number) => depth.reduce((sum, d, q) => sum + area[q]! * Math.max(0, d - down), 0);
  const want = share * holds(0);
  let [lo, hi] = [0, depth.reduce((a, b) => Math.max(a, b), 0)];
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (holds(mid) > want) lo = mid;
    else hi = mid;
  }
  return -(lo + hi) / 2;
}

/**
 * The ground with the sea standing at `sea_m`: the same tiles, bare where their floor is above it. The kernel's heights
 * are the sea floor's already, so what shows is the basin the water stood in. A sea that boils leaves no ice and no
 * lying snow. Today's level (0) hands the tiles back as they are.
 */
export function withSeaAt(tiles: readonly SurfaceTile[], sea_m: number): SurfaceTile[] {
  return sea_m >= 0 ? (tiles as SurfaceTile[]) : bared(tiles, (c, e_m) => (isSea(c) || c === COVER_ICE ? (e_m < sea_m ? (c === COVER_ICE ? COVER_WATER : c) : 0) : c));
}

/** The ground with no ice, frost or lying snow left on it. */
export const thawed = (tiles: readonly SurfaceTile[]): SurfaceTile[] => bared(tiles, (c) => (c === COVER_ICE ? 0 : c));

/**
 * The ground under another cover, its lying snow gone. The kernel's albedo is that of what lay on a place, so ground
 * newly bare takes what this world's own open ground of that rock sends back (of any rock where none of it is open).
 */
function bared(tiles: readonly SurfaceTile[], coverAt: (cover: number, elevation_m: number) => number): SurfaceTile[] {
  const sends = openGround(tiles);
  return tiles.map(({ snow, lake_dm, ...t }) => {
    const cover = Uint8Array.from(t.cover, (c, k) => coverAt(c, t.elevation_dm[k]! / 10));
    const albedo = Array.from(t.albedo, (a, k) => (cover[k] === 0 && (t.cover[k] !== 0 || snow?.[k]! > 0) ? (sends(t.material[k]!)?.albedo ?? a) : a));
    // A lake whose water is gone has no depth left either.
    return { ...t, cover, albedo: Uint16Array.from(albedo), ...(lake_dm ? { lake_dm: Uint32Array.from(lake_dm, (d, k) => (cover[k] === 0 ? 0 : d)) } : {}) };
  });
}

// ------------------------------------------------------------------------------------------------ the air

/** What the ground's air is at a date: its pressure, its temperature and its optics, and whether what died of heat burns. */
export interface ThenAir {
  t_k: number;
  pressure_bar: number;
  air: Air | null;
  burning: boolean;
}

/**
 * The most steam the sky's light tables are given, Pa: they follow light through a few scatterings, and under a deeper
 * sky it is scattered many times over. What is above this is counted into the cloud's depth (`steamSky`), which takes
 * light out as such a sky does (fudge register, GD2-steam-sky).
 */
const STEAM_IN_TABLES_PA = 1e5;
/** An air thinner than this scatters nothing anybody could see, Pa. */
const NO_AIR_PA = 1;

/** What the kernel says of the air at a date (`read_living_cover`, `then`). */
export type AirSaid = Pick<NonNullable<LivingRead["then"]>, "pressure_bar" | "gases" | "steam_pa" | "t_surface_k">;

/** That air as the sky's light tables take it: the kernel's gases at the kernel's pressure and warmth, the steam no deeper than the tables follow. */
export function airFactsThen(world: Pick<AirFacts, "gravity_m_s2" | "radius_m">, said: AirSaid): AirFacts | null {
  const all = said.pressure_bar * sheetUnitFactor("bar");
  const beyond = Math.max(0, said.steam_pa - STEAM_IN_TABLES_PA);
  const pressure_pa = all - beyond;
  if (!(pressure_pa > NO_AIR_PA)) return null;
  const composition = Object.fromEntries(Object.entries(said.gases).map(([g, x]) => [formulaOf(g), (x * all - (g === "h2o" ? beyond : 0)) / pressure_pa]));
  return { gravity_m_s2: world.gravity_m_s2, radius_m: world.radius_m, pressure_pa, temperature_k: said.t_surface_k, composition };
}

type AirReader = Parameters<typeof withGasAbsorb>[0] & { readAirOptics(airs: Json[]): Promise<{ ok: true; airs: Json[] } | { ok: false; message: string }> };

/** That air's optics, by the kernel, as today's are read. Null: no air to draw. */
export async function readAirThen(k: AirReader, address: string, world: Pick<AirFacts, "gravity_m_s2" | "radius_m">, said: AirSaid): Promise<Air | null> {
  const f = airFactsThen(world, said);
  const req = f ? airRequest(address, f) : null;
  if (!f || !req) return null;
  const r = await k.readAirOptics([req.air]);
  return r.ok && r.airs[0] ? withGasAbsorb(k, address, f, airFromOptics(r.airs[0] as Parameters<typeof airFromOptics>[0], req)) : null;
}

/** The share of steam in the air at which cloud closes the sky; how deep a cloud each kilogram of it over a square metre keeps up, and the deepest (fudge register, GD2-steam-sky). */
const CLOSES_AT = 0.3;
const DEPTH_PER_KG_M2 = 0.4;
const DEEPEST = 60;
/** The steam cloud's base over a boiling sea, and over dry hot ground, where it is held up by its own heat, m. */
const BASE_WET_M = 900;
const BASE_DRY_M = 9000;
/** One bar of steam scatters green light this deep, straight up; cloud drops send it on four times out of twenty as far as gas does (1 − g, g = 0.85). */
const STEAM_GREEN_PER_PA = 1.2e-6;
const CLOUD_ONWARD = 0.15;

/**
 * The sky under the steam of a boiling sea: one deck of cloud from edge to edge, as deep as the steam over it feeds.
 * Null while there is too little steam to close the sky.
 */
export function steamSky(steam_pa: number, sea_left: number, pressure_bar: number, gravity_m_s2: number, site_z = 0): GroundWeather | null {
  const share = Math.min(1, steam_pa / Math.max(1, pressure_bar * sheetUnitFactor("bar")));
  const cover = 1 - Math.exp(-((share / CLOSES_AT) ** 2));
  if (!(cover > 0.02)) return null;
  const drops = Math.min(DEEPEST, (DEPTH_PER_KG_M2 * steam_pa) / Math.max(0.1, gravity_m_s2));
  const beyond = (Math.max(0, steam_pa - STEAM_IN_TABLES_PA) * STEAM_GREEN_PER_PA) / CLOUD_ONWARD;
  const lift_m = sea_left > 0 ? BASE_WET_M : BASE_DRY_M;
  const deck: CloudDeck = { cover, base_m: site_z + lift_m, top_m: site_z + 3 * lift_m, lift_m, optical_depth: drops + beyond };
  return { deck, falls: null, wind: [4, 2] };
}

/**
 * Today's dust and haze under the steam: the cloud's rain washes it out of the air as the cloud closes the sky, so it goes
 * with the clear sky that is left (fudge register, GD2-steam-sky). In hundredths, as the sky's tables are made again at each.
 */
export function hazeUnder<H extends { tau: number }>(haze: H | null, cover: number): H | null {
  const left = Math.round((1 - cover) * 100) / 100;
  return !haze || left <= 0 ? null : left >= 1 ? haze : { ...haze, tau: haze.tau * left };
}

// ------------------------------------------------------------------------------------------------ the fire

/**
 * The smoke over ground whose plants are burning, as the sky's haze: a whole world's plants burn at once, so it is far
 * deeper and sootier than over any fire measured, and browner the bluer the light (fudge register, GD2-fire).
 */
export const FIRE_SMOKE: NonNullable<AirShape["haze"]> = { tau: 7, albedo: [0.86, 0.82, 0.74], g: 0.65 };
/** What a burnt plant sends back of the light on it, linear (fudge register, GD2-fire). */
export const CHAR: readonly [number, number, number] = [0.045, 0.038, 0.033];
