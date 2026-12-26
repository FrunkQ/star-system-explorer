// The kinds of land one world has, and a good place to see each: "Find a place" on the Land screen, and anything else
// that wants somewhere to go (Alex, 26 Dec 2026: "why do we have a 'find a jungle' as an option? Seems weird - what
// about every other available biome"). `readLand` lists them, `findLand` picks a place of one.
//
// Nothing here decides what a place is. What grows is the kernel's living cover, the climate is its zones (the climate
// pack's own areas and labels), the ground is its tiles' material and cover, and the landforms are the survey
// register's features. This file gathers which of them the world has, so a world never offers a kind it lacks: a world
// with nothing living lists no woods, and a pack's new climate area is listed with no change here.
import { COVERS, direction, faceOf, MATERIALS, type SurfaceTile } from "./globe.ts";
import { sayNumber, say } from "./figures.ts";
import type { LivingRead } from "./living.ts";
import { readPlaceWeather } from "./place-weather.ts";
import { zoneAt, zoneCell, zoneCellCentre, type ZoneMap } from "./planet-map.ts";
import { poisFromLandmarks, poiWords, type PointOfInterest } from "./points-of-interest.ts";
import type { ViewSession } from "./session.ts";

export const LAND_GROUPS = [
  { id: "living", label: "What grows" },
  { id: "climate", label: "Climate" },
  { id: "ground", label: "Ground" },
  { id: "landform", label: "Landforms" },
] as const;
export type LandGroup = (typeof LAND_GROUPS)[number]["id"];

export interface LandKind {
  /** `living:woods`, `climate:<area>`, `ground:<material or cover>`, `landform:<what>`. */
  id: string;
  group: LandGroup;
  label: string;
  /** Why this land is called that, in the pack's own words where it gives them. */
  because: string;
  /** Its share of the world's land, 0 to 1; absent for a landform. */
  share?: number;
}

/** At least this much of the sky closed by tall plants counts as thick woods; above the second, open woods. */
const CLOSED = 0.6;
const OPEN = 0.2;
/** At least this share of the ground under low plants counts as low plants growing. */
const LOW = 0.3;
/** Cells along a cube face where the world has no climate zones to give the grid. */
const CELLS = 32;
/** Places of one kind lie at least this far apart, degrees of arc, so a second look is another wood and not its far edge. */
const APART_DEG = 8;
/** How many places of a kind are kept to go round. */
const MOST = 8;
/** A cell is flat where its slope is among this share of the land's least, before the kernel judges the spot itself. */
const FLATTEST = 0.1;

const LIVING = {
  woods: { label: "Thick woods", because: "Tall plants close over the ground." },
  "open-woods": { label: "Open woods", because: "Tall plants stand apart, with sky between them." },
  "low-plants": { label: "Low plants", because: "Plants cover the ground, with few tall ones." },
} as const;

const GROUND: Readonly<Record<string, string>> = {
  basalt: "Basalt",
  granite: "Granite",
  regolith: "Loose broken rock",
  ice: "Ice",
  sediment: "Sediment",
  lava: "Fresh lava",
  "organic sediment": "Organic sediment",
  carbon: "Carbon",
  magma: "Molten rock",
};

/**
 * Landforms by the register's kinds (the catalogue's Latin words among them). `size_m` is the size that shows one best
 * from the ground: a crater a few tens of kilometres across has its far wall in sight, and a mountain is one mountain and
 * not a chain across half the world. Without it the biggest is best.
 */
const LANDFORMS: readonly { what: string; label: string; because: string; kinds: readonly string[]; size_m?: number }[] = [
  { what: "crater", label: "Crater", because: "Something struck here.", kinds: ["crater"], size_m: 20_000 },
  { what: "mountain", label: "Mountain", because: "High ground over its surroundings.", kinds: ["peak", "mons", "massif", "range"], size_m: 300_000 },
  { what: "volcano", label: "Volcano", because: "Lava built this up.", kinds: ["volcano", "shield", "patera"], size_m: 600_000 },
  { what: "canyon", label: "Canyon or valley", because: "The ground is cut or pulled open here.", kinds: ["rift", "chasma", "vallis", "fossa", "rima"] },
  { what: "ridge", label: "Ridge", because: "The ground is pushed up in a long line.", kinds: ["double-ridge", "ridge", "dorsum"] },
  { what: "cliff", label: "Cliff", because: "The ground drops in one long step.", kinds: ["scarp", "rupes"] },
  { what: "dunes", label: "Dunes", because: "Wind heaps loose grains here.", kinds: ["dune-field", "unda"] },
  { what: "broken", label: "Broken ground", because: "The surface is cracked into blocks.", kinds: ["chaos", "tessera", "labyrinthus"] },
];

export interface LandPlace {
  lat_deg: number;
  lon_deg: number;
}

export interface Woods extends LandPlace {
  /** Share of the sky the trees close, 0 to 1. */
  closure: number;
  canopy_m: number;
}

const placeOf = (d: readonly number[]): LandPlace => ({ lat_deg: (Math.asin(d[2]!) * 180) / Math.PI, lon_deg: (Math.atan2(d[1]!, d[0]!) * 180) / Math.PI });

/** The first `most` of a list, best first, that lie at least `apart_deg` from each other. */
function wellApart<T extends { d: readonly number[] }>(best: readonly T[], most: number, apart_deg: number): T[] {
  const near = Math.cos((apart_deg * Math.PI) / 180);
  const out: T[] = [];
  for (const x of best) {
    if (out.length >= most) break;
    if (out.every((o) => o.d[0]! * x.d[0]! + o.d[1]! * x.d[1]! + o.d[2]! * x.d[2]! < near)) out.push(x);
  }
  return out;
}

/** The thickest, tallest, wettest woods on the tiles, best first, each with woods all round it. */
export function thickestWoods(living: LivingRead, most = MOST, apart_deg = APART_DEG): Woods[] {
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
        const d = direction(t.key.face, -1 + span * (t.key.x + i / last), -1 + span * (t.key.y + j / last));
        all.push({ score: Math.min(c, ring) * canopy_m * (t.moist[k]! / 255), w: { ...placeOf(d), closure: c, canopy_m }, d });
      }
    }
  }
  all.sort((a, b) => b.score - a.score);
  return wellApart(all, most, apart_deg).map((x) => x.w);
}

/** A world's land cell by cell, the kinds found on it, and its landforms by kind id. */
export interface Land {
  n: number;
  /** Every kind the world has, in the groups' order, the most of it first. */
  kinds: LandKind[];
  /** The kind ids of each cell of the cube grid (the kernel's cell order); none under a sea. */
  of: readonly (readonly string[])[];
  marks: ReadonlyMap<string, readonly PointOfInterest[]>;
  living: LivingRead | null;
  /** Places already judged (woods by the rain on a day, flat ground by its slope), so a second look is at once. */
  judged: Map<string, readonly FoundLand[]>;
}

/** Every kind of land a world has, from what was read of it. */
export function landOf(tiles: readonly SurfaceTile[], zones: ZoneMap | null, living: LivingRead | null, points: readonly PointOfInterest[] = []): Land {
  const n = zones?.n ?? CELLS;
  const found = new Map<string, { kind: LandKind; cells: number }>();
  const of: string[][] = [];
  const slopes: { cell: number; slope: number }[] = [];
  const faces = [0, 1, 2, 3, 4, 5].map((f) => tiles.find((x) => x.key.level === 0 && x.key.face === f));
  const grows = [0, 1, 2, 3, 4, 5].map((f) => (living?.land_life ? living.tiles.find((x) => x.key.level === 0 && x.key.face === f) : undefined));
  const sample = (samples: number, u: number, v: number) => Math.round(((v + 1) / 2) * (samples - 1)) * samples + Math.round(((u + 1) / 2) * (samples - 1));
  for (let cell = 0; cell < 6 * n * n; cell++) {
    const d = zoneCellCentre(n, cell);
    const { face, u, v } = faceOf(d);
    const t = faces[face];
    const mine: string[] = [];
    of.push(mine);
    if (!t) continue;
    const k = sample(t.samples, u, v);
    const cover = COVERS[t.cover[k]!] ?? "none";
    if (cover === "water" || cover === "hydrocarbon") continue;
    slopes.push({ cell, slope: t.slope_ddeg?.[k] ?? 0 });
    const add = (group: LandGroup, what: string, label: string, because: string) => {
      const id = `${group}:${what}`;
      const f = found.get(id) ?? { kind: { id, group, label, because }, cells: 0 };
      f.cells++;
      found.set(id, f);
      mine.push(id);
    };
    const l = grows[face];
    if (l) {
      const q = sample(l.samples, u, v);
      const closure = l.closure[q]! / 255;
      const what = closure >= CLOSED ? "woods" : closure >= OPEN ? "open-woods" : l.ground[q]! / 255 >= LOW ? "low-plants" : null;
      if (what) add("living", what, LIVING[what].label, LIVING[what].because);
    }
    const z = zones ? zoneAt(zones, d, false) : null;
    if (z) add("climate", z.area, z.label, z.because);
    const what = cover === "none" ? (MATERIALS[t.material[k]!] ?? "") : cover;
    if (GROUND[what]) add("ground", what, GROUND[what], "This is what the ground is made of.");
  }
  const land = slopes.length;
  const all = [...found.values()].map((f) => ({ ...f.kind, share: f.cells / Math.max(1, land) }));
  const count = (g: LandGroup) => all.filter((k) => k.group === g).length;
  // A climate or a ground that is the same everywhere tells no place from another. The rock is offered where the
  // climate does not already part the land: a world of deserts and tundra is known by those.
  const kinds: LandKind[] = all.filter((k) => k.group === "living" || (k.group === "climate" ? count("climate") > 1 : count("ground") > 1 && count("climate") <= 1));
  const order = LAND_GROUPS.map((g) => g.id as string);
  kinds.sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group) || b.share! - a.share! || (a.id < b.id ? -1 : 1));
  if (land) {
    slopes.sort((a, b) => a.slope - b.slope || a.cell - b.cell);
    for (const s of slopes.slice(0, Math.max(1, Math.round(land * FLATTEST)))) of[s.cell]!.push("landform:flat");
    kinds.push({ id: "landform:flat", group: "landform", label: "Flat ground", because: "The least sloping land there is." });
  }
  const marks = new Map<string, PointOfInterest[]>();
  for (const f of LANDFORMS) {
    const mine = points.filter((p) => f.kinds.includes(p.kind));
    if (!mine.length) continue;
    // One with a name first: somebody thought it worth one. Then the size that shows best.
    const off = (p: PointOfInterest) => (f.size_m ? Math.abs(Math.log(Math.max(1, p.size_m) / f.size_m)) : -p.size_m);
    mine.sort((a, b) => Number(b.name !== null) - Number(a.name !== null) || off(a) - off(b) || (a.id < b.id ? -1 : 1));
    marks.set(`landform:${f.what}`, mine);
    kinds.push({ id: `landform:${f.what}`, group: "landform", label: f.label, because: f.because });
  }
  return { n, kinds, of, marks, living, judged: new Map() };
}

/**
 * The cells furthest inside a kind, best first and well apart: most steps from any cell that is something else, so a
 * desert's place is in the desert and not on its edge. Of equals, the one nearest the equator, where the light is best.
 */
export function deepestIn(land: Pick<Land, "n" | "of">, id: string, most = MOST): LandPlace[] {
  const { n, of } = land;
  const inside = of.map((k) => k.includes(id));
  const step = Math.PI / 2 / n;
  // The cells one step out to each side, over the cube's edges too.
  const beside = (cell: number): number[] => {
    const d = zoneCellCentre(n, cell);
    const a = Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    const e = unit([a[1]! * d[2] - a[2]! * d[1], a[2]! * d[0] - a[0]! * d[2], a[0]! * d[1] - a[1]! * d[0]]);
    const f = [d[1] * e[2]! - d[2] * e[1]!, d[2] * e[0]! - d[0] * e[2]!, d[0] * e[1]! - d[1] * e[0]!];
    return [0, 1, 2, 3, 4, 5, 6, 7].map((q) => {
      const c = Math.cos((q * Math.PI) / 4) * step;
      const s = Math.sin((q * Math.PI) / 4) * step;
      return zoneCell({ n }, unit(d.map((x, i) => x + c * e[i]! + s * f[i]!)));
    });
  };
  const near = inside.map((x, c) => (x ? beside(c) : []));
  const depth = inside.map((x) => (x ? Infinity : 0));
  let edge = near.flatMap((b, c) => (inside[c] && b.some((x) => !inside[x]) ? [c] : []));
  for (const c of edge) depth[c] = 1;
  for (let at = 2; edge.length; at++) {
    const next: number[] = [];
    for (const c of edge) for (const b of near[c]!) if (depth[b] === Infinity) ((depth[b] = at), next.push(b));
    edge = next;
  }
  const cells = inside.flatMap((x, c) => (x ? [{ c, d: zoneCellCentre(n, c), depth: depth[c]! }] : []));
  cells.sort((a, b) => (a.depth === b.depth ? Math.abs(a.d[2]) - Math.abs(b.d[2]) || a.c - b.c : b.depth - a.depth));
  return wellApart(cells, most, APART_DEG).map(({ d }) => placeOf(d));
}

function unit(d: readonly number[]): number[] {
  const l = Math.hypot(d[0]!, d[1]!, d[2]!);
  return d.map((x) => x / l);
}

export type LandReader = Pick<ViewSession, "surfaceTiles" | "surveyClimate" | "livingCover" | "planDescent" | "weather">;

/** Every feature the register has, not a short list: craters come last in it. */
const ALL_PLACES = 100_000;

/**
 * Read which kinds of land a world has (game master only; a second or two the first time, then kept by the kernel).
 * `measured`: its ground is measured (fact `surface.heights`), so a feature the kernel made up gets no name.
 */
export async function readLand(k: LandReader, at: { system: string; body: string; measured?: boolean }, tiles?: readonly SurfaceTile[]): Promise<{ ok: true; land: Land } | { ok: false; why: string }> {
  const { system, body } = at;
  const ground = tiles ? { ok: true as const, tiles } : await k.surfaceTiles(system, body);
  if (!ground.ok) return { ok: false, why: ground.message };
  if (!ground.tiles.length) return { ok: false, why: "This world has no ground to stand on." };
  // Without one of these the world still has the rest to offer.
  const climate = await k.surveyClimate(system, body, { places: ALL_PLACES });
  const living = await k.livingCover({ system, body, tiles: [0, 1, 2, 3, 4, 5].map((face) => ({ face, level: 0, x: 0, y: 0 })) });
  return { ok: true, land: landOf(ground.tiles, climate.ok ? (climate.climate.zones ?? null) : null, living.ok ? living.living : null, climate.ok ? poisFromLandmarks(climate.places ?? [], at.measured) : []) };
}

export interface FoundLand extends LandPlace {
  label: string;
  /** What is there, a sentence. */
  says: string;
  /** Across, m, for a landform. */
  size_m?: number;
}

/** Spots the kernel judges for level ground before the best is taken: each is a landing's worth of reading. */
const LEVEL_TRIES = 4;

/**
 * A good place of one kind. `turn` counts looks at the same kind: 0 is the best, 1 the next, and round again.
 * `size_m` keeps to landforms within a range across, for something that has to fit (a dome over a crater).
 */
export async function findLand(k: LandReader, at: { system: string; body: string; day: number }, land: Land, id: string, opts: { turn?: number; size_m?: readonly [number, number] } = {}): Promise<{ ok: true; at: FoundLand } | { ok: false; why: string }> {
  const kind = land.kinds.find((x) => x.id === id);
  if (!kind) return { ok: false, why: "This world has no land of that kind." };
  const turn = opts.turn ?? 0;
  const marks = land.marks.get(id);
  if (marks) {
    const fit = opts.size_m ? marks.filter((p) => p.size_m >= opts.size_m![0] && p.size_m <= opts.size_m![1]) : marks;
    const p = fit[turn % Math.max(1, fit.length)];
    if (!p) return { ok: false, why: `No ${kind.label.toLowerCase()} here is that size.` };
    const across = p.size_m > 0 ? `, ${say(p.size_m, "length").text} across` : "";
    return { ok: true, at: { lat_deg: p.lat_deg, lon_deg: p.lon_deg, size_m: p.size_m, label: p.name ?? kind.label, says: p.name ? `${poiWords(p)}${across}. ${kind.because}` : `${kind.label}${across}. ${kind.because}` } };
  }
  const key = id === "living:woods" ? `${id}@${at.day}` : id;
  const places = land.judged.get(key) ?? (await judge(k, at, land, kind));
  land.judged.set(key, places);
  const p = places[turn % Math.max(1, places.length)];
  return p ? { ok: true, at: p } : { ok: false, why: "This world has no land of that kind." };
}

/** The places of a kind that covers land, best first, each with what is there. */
async function judge(k: LandReader, at: { system: string; body: string; day: number }, land: Land, kind: LandKind): Promise<FoundLand[]> {
  const { system, body } = at;
  const woods = kind.id === "living:woods" && land.living ? thickestWoods(land.living) : [];
  if (woods.length) {
    // The wettest first: woods in the rain are the ones to see.
    const wet: { w: Woods; rain: number }[] = [];
    for (const w of woods) {
      const r = await readPlaceWeather(k, { system, body, lat: w.lat_deg, lon: w.lon_deg, day: at.day, ground: null });
      wet.push({ w, rain: r.ok ? r.weather.now.falling_mm_day : 0 });
    }
    wet.sort((a, b) => b.rain - a.rain);
    return wet.map(({ w, rain }) => ({ lat_deg: w.lat_deg, lon_deg: w.lon_deg, label: kind.label, says: `Trees up to ${Math.round(w.canopy_m)} m close ${Math.round(w.closure * 100)}% of the sky, and ${rain >= 0.1 ? `${sayNumber(rain, 2)} mm a day is falling` : "nothing is falling now"}.` }));
  }
  const places = deepestIn(land, kind.id);
  if (kind.id !== "landform:flat") return places.map((p) => ({ ...p, label: kind.label, says: `${kind.because} ${landShare(kind.share ?? 0)} of the land is like this.` }));
  const level: { p: LandPlace; slope: number }[] = [];
  for (const p of places.slice(0, LEVEL_TRIES)) {
    const r = await k.planDescent({ system, body, ...p, lander: "capsule" });
    const s = r.ok ? r.plan.site : null;
    level.push({ p, slope: s && !s.under_liquid ? Math.max(s.slope_deg, s.local_slope_deg) : Infinity });
  }
  level.sort((a, b) => a.slope - b.slope);
  return level.map(({ p, slope }) => ({ ...p, label: kind.label, says: Number.isFinite(slope) ? `The ground here slopes ${sayNumber(slope, 2)}°.` : kind.because }));
}

/** A share of the land in words. */
export const landShare = (share: number): string => (share < 0.01 ? "Under 1%" : `${Math.round(share * 100)}%`);
