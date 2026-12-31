// What grows on a world's ground (VG2, op `read_living_cover`): the kernel's living cover tile by tile, and what its
// plants look like. Statistics are the kernel's and the same for everyone; which plant stands where is drawn.
import { unpackChannel, type Channel } from "./globe.ts";
import type { LaneArray } from "../../kernel-client/src/index.ts";

type Key = { face: number; level: number; x: number; y: number };

/** A date of its star's life as a world's ground feels it (world-then.ts): the light then over now, the shares of the sea and the air left, and the steam's weight. */
export interface DateUnder {
  starlight: number;
  sea_left: number;
  air_left: number;
  steam_pa: number;
}

/** What a `read_living_cover` asks for: the living cover on tiles by key, at most `LIVING_TILES` a read. */
export interface LivingCoverAsk {
  /** A what-if to read the world on (ED17); left out, the campaign. */
  branch?: string;
  system: string;
  body: string;
  tiles: readonly Key[];
  /** Another date of its star's life (world-then.ts `growsUnder`). */
  under?: DateUnder;
}

/** The most tiles one read takes (kernel living.rs `MAX_TILES`). */
export const LIVING_TILES = 64;

/** One lineage of light-feeding life (or the fungi that rot it) and the colour a deep stand of it sends back. */
export interface LineageColour {
  lineage: "mat" | "flora" | "second" | "fungal";
  pigment?: string;
  label: string;
  word: string;
  /** Reflectance, linear, at red, green and blue. */
  rgb: readonly [number, number, number];
  pinned?: boolean;
}

/** One kind of plant (kernel sse-life plants.rs `PlantKind`): lengths as shares of its height unless they end in `_m`. */
export interface PlantKind {
  id: string;
  part: "tall" | "bush" | "ground" | "fungal";
  form: string;
  /** The lineage whose colour it wears. */
  colour: LineageColour["lineage"];
  /** Its height over the canopy's (tall and bush), and in metres where the canopy is at its tallest. */
  height: number;
  height_m: number;
  /** Stem thickness, clear stem below the crown, and crown width, over height. */
  stem: number;
  clear: number;
  width: number;
  /** How it is built: `branches` (a tree or a bush), or one of the plans a world unlike Earth grows. */
  plan: "branches" | "sails" | "fan" | "spiral" | "dishes" | "globes" | "hoops" | "ribbons";
  /** Times its shape repeats round the stem (2: one flat plane), turns its parts make from foot to top, lobes on a collector's edge. */
  fold: number;
  twist: number;
  lobes: number;
  /** The crown's outline: 0 a spire, 1 a dome, 2 a flat top. */
  crown: number;
  tiers: number;
  leaf_m: number;
  leaf_aspect: number;
  droop: number;
  lean_deg: number;
  /** Leans to its star, which never moves in its sky. */
  to_star: boolean;
  /** The star height its leaves are set for, degrees. */
  sun_deg: number;
  /** The moisture it does best at, 0 (dry) to 1 (wet). */
  moist: number;
  share: number;
}

/** What a world's land life looks like. */
export interface LivingLook {
  colours: LineageColour[];
  kinds: PlantKind[];
  light: { peak_nm: number; par_share: number; photons_m2_s: number; from: string };
  gravity_m_s2: number;
  air_kg_m3: number;
  wind_m_s: number;
  locked: boolean;
  canopy_max_m: number;
  /** How the plants are packed, where the world's record sets them thicker than its climate feeds (VG7); absent: as grown. */
  growth?: PlantGrowth;
}

/**
 * A thicker growth (kernel settings `life_plants.growths`): low plants `leaf` times bigger and `apart` times as far
 * apart, the share of the low cover's ground its bushes take, and the share of their light left on the ground under
 * them. The covers a read gives are already as thick as it makes them.
 */
export interface PlantGrowth {
  id: string;
  leaf: number;
  apart: number;
  bushes: number;
  floor: number;
}

/** The facts a maker sets a world's plants by; each absent leaves it to the world (sse-life plants.rs `Chosen`). */
export const PLANT_FACTS = { growth: "life.plants.growth", shapes: "life.plants.shapes" } as const;

/** How thick plants may be set, thinnest first; "" is as the climate feeds them. */
export const PLANT_GROWTHS = [
  { id: "", label: "As grown" },
  { id: "thick", label: "Thick" },
  { id: "jungle", label: "Jungle" },
] as const;

/** The shapes plants may be set to take, any of them together; none is the world's own mix (sse-life plants.rs `PLANS`). */
export const PLANT_SHAPES = [
  { id: "branches", label: "Like Earth's" },
  { id: "sails", label: "Sails" },
  { id: "fan", label: "Fans" },
  { id: "spiral", label: "Spirals" },
  { id: "dishes", label: "Dishes" },
  { id: "globes", label: "Globes" },
  { id: "hoops", label: "Hoops" },
  { id: "ribbons", label: "Ribbons" },
] as const;

/** The shapes a fact's text names, those known only. */
export function plantShapesOf(text: unknown): string[] {
  const said = typeof text === "string" ? text.split(",").map((s) => s.trim()) : [];
  return PLANT_SHAPES.map((s) => s.id).filter((id) => said.includes(id));
}

/** One tile's living cover, a value a sample, on the same samples as its surface tile. */
export interface LivingTile {
  key: Key;
  samples: number;
  spacing_m: number;
  /** Share of the sky tall plants close, 0..255. */
  closure: Channel;
  /** Share of the ground low plants cover, 0..255. */
  ground: Channel;
  /** Water given up over what the air could take, 0..255. */
  moist: Channel;
  /** How tall the tall plants stand, decimetres. */
  canopy_dm: Channel;
}

/** The read's answer: without `land_life` no look and no tiles, and `why` says why. */
export interface LivingRead {
  alive: boolean;
  land_life: boolean;
  look?: LivingLook;
  tiles: LivingTile[];
  why: string[];
  /** Asked for another date: what it was asked under, the ground's mean temperature then, K, all the air on it, steam with it, bar, and each gas's share of that by the kernel's names, and whether the plants that heat has just killed burn. */
  then?: DateUnder & { t_surface_k: number; pressure_bar: number; gases: Record<string, number>; burning?: boolean };
}

const WIDTH = { closure: 1, ground: 1, moist: 1, canopy_dm: 2 } as const;

/** The answer with its packed tiles unpacked. */
export function unpackLiving(raw: Record<string, unknown>): LivingRead {
  const tiles = ((raw.tiles as (LivingTile & { packed?: Record<string, string | LaneArray> })[] | undefined) ?? []).map((t) => {
    if (!t.packed) return t;
    const { packed, ...rest } = t;
    const out: Record<string, unknown> = { ...rest };
    for (const [k, w] of Object.entries(WIDTH)) out[k] = unpackChannel(k, packed[k] as string | Exclude<Channel, number[]>, w, false);
    return out as unknown as LivingTile;
  });
  return { alive: raw.alive === true, land_life: raw.land_life === true, ...(raw.look ? { look: raw.look as LivingLook } : {}), tiles, why: (raw.why as string[] | undefined) ?? [], ...(raw.then ? { then: raw.then as LivingRead["then"] & {} } : {}) };
}
