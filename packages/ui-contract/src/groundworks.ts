// Ground people dig out or fill in (the record's `set_groundwork` and `groundworks_on`) in the screens' terms: the
// tools' shapes, what is said of a spot that was worked, and one change as one Undo. The world's own ground is never
// changed: the kernel and the renderer lay the works over it in the order made.
import type { AppliedEdit, Workspace } from "./view.ts";
import type { IntentResult, ViewSession } from "./session.ts";
import type { Json } from "./json.ts";
import type { PointOfInterest } from "./points-of-interest.ts";
import { say, sayNumber } from "./figures.ts";
import type { LandingScar } from "./landing.ts";
import { YEAR_S } from "./intent.ts";

/** A groundwork's shape, as the kernel words it. */
export interface GroundShape {
  /** [lat_deg, lon_deg]: one point is a round spot, more are a line. */
  line: [number, number][];
  /** Half the width that gets the whole change, m. */
  half_width_m: number;
  /** How far beyond that the change fades to nothing, m. */
  side_m: number;
  /** Metres added (below 0: taken), or the level the ground is brought to (one, or one for each point), m. */
  change: { by_m: number } | { to_m: number[] };
  /** Bring to a level by digging alone, or by filling alone. */
  only?: "dig" | "fill";
  /** It is a dam: a wall that holds a lake back, the water kept this far below the wall's top, m. */
  freeboard_m?: number;
  /** Each point is its own round spot and nothing joins them (the dents a lander's feet leave); only with `by_m`. */
  spots?: boolean;
  /** Swept by a jet, not dug over: loose stones up to `stone_m` wide are gone within `out_m` of the middle, and narrower ones
   * beyond it as the square of the distance; wider ones stay. The
   * ground's old skin is gone out to `bared_m`: it shows in another tone there. */
  sweeps?: { stone_m: number; out_m: number; bared_m: number };
  /** It is a hollow under the ground, this high from floor to roof, m; its `to_m` is its floor. `open`: a shaft, up to the sky. */
  under?: { high_m: number; open?: boolean };
  /** A vehicle's tracks: the change is a pair of ruts this far apart, middle to middle, one each side of the line, m.
   * `half_width_m` and `side_m` are one rut's. */
  ruts_m?: number;
}

/** The lake behind a dam (kernel `read_dams`): never kept, always worked out from the ground. */
export interface DamLake {
  /** Its surface, m on the world's datum. */
  level_m: number;
  /** It stands at a gap in the ground, below the wall's top. */
  spills: boolean;
  /** It runs on past the ground that was looked at. */
  runs_on: boolean;
  area_m2: number;
  volume_m3: number;
  deepest_m: number;
  /** How far from the wall the water reaches, m. */
  reaches_m: number;
  /** The cells it covers: `cell_m` wide on a flat sheet at `middle`, as [row north, first, last column east]. */
  middle: [number, number];
  cell_m: number;
  rows: [number, number, number][];
  holds?: { filling_time_s?: number; foot_pressure_pa: number; push_n_m: number; fall_w: number };
}

/** A wall across a valley and what it holds back (kernel `read_dams`). */
export interface Dam {
  wall: [number, number][];
  length_m: number;
  crest_m: number;
  foot_m: number;
  foot: [number, number];
  river?: { flow_m3_s: number; fall?: number; drains_m2?: number };
  lake?: DamLake;
  /** What the storm asked about does (only where one was). */
  flood?: DamFlood;
  /** What its water is shown doing: going over the top, or out through the broken wall. Absent: held. */
  water?: DamWater;
}
export type DamWater = "spill" | "break";

/** A storm over a dam, and how its flood is followed down the valley (kernel `read_dams`, `storm`). */
export interface DamStorm {
  rain_mm_day: number;
  /** How long it rains so, s (10 hours where nobody says), and how wide the storm is, m. */
  lasts_s?: number;
  across_m?: number;
  /** How far down the valley, m, and how much of the sky the trees there close, 0 to 1. */
  run_m?: number;
  woods?: number;
  places?: [number, number][];
}

/** A flood where it crosses the valley: its middle and its two edges, left and right looking down the valley. */
export interface FloodCut {
  at: [number, number];
  left: [number, number];
  right: [number, number];
  level_m: number;
  deep_m: number;
  flow_m3_s: number;
  speed_m_s: number;
  /** How far down the river from the dam, m, and about when it gets there after it leaves the dam, s. */
  along_m: number;
  after_s: number;
}

export interface Flood {
  cuts: FloodCut[];
  /** The places asked about, in order; null where the flood does not go by one. */
  places: ({ level_m: number; deep_m: number; after_s: number } | null)[];
}

/** What a storm sends over a dam's top, and what its lake does if the wall gives way. */
export interface DamFlood {
  why?: string;
  /** The land whose rain gets to the lake in time, m²; what goes over the top, m³/s, and how deep it stands there, m. */
  land_m2: number;
  over_m3_s: number;
  over_deep_m: number;
  /** How long after the rain starts it goes over, s; absent where it never does. */
  over_after_s?: number;
  spill?: Flood;
  break_m3_s: number;
  breaks: Flood;
}

/** What `read_dams` answers: `why` where there is no dam to show. */
export interface DamsRead {
  body: string;
  label: string;
  liquid?: string;
  gravity_m_s2: number;
  dams: Dam[];
  why?: string;
}

/** A groundwork as the reader is told of it (kernel `groundworks_on`). */
export interface Groundwork {
  groundwork: string;
  world: string;
  id: string;
  shape: GroundShape;
  name?: string;
  made_by?: string;
  /** What kind of thing it is, in words: "mine pit", "spoil tip", "dam". */
  kind?: string;
  /** The address of the thing it was made for (a mine, a base): who does not know of that is not told of the work. Players are never sent this. */
  made_for?: string | null;
  /** The game master passes it off as a natural feature under this name ("" for none). Players are never sent this. */
  natural?: string;
  /** Known to be somebody's work; false only in what a player is told of one passed off as natural. */
  artificial: boolean;
  since_s?: number;
  reason?: string;
}

/** What `set_groundwork` takes. */
export interface GroundworkDraft {
  world: string;
  id: string;
  shape?: GroundShape;
  name?: string;
  made_by?: string;
  /** What kind of thing it is, in words: "mine pit", "spoil tip", "dam". */
  kind?: string;
  /** The address of the thing it is made for: players know of the work when they know of that. Left out, a change keeps the one it had; null: for no thing. */
  made_for?: string | null;
  natural?: string;
  reason?: string;
  withdraw?: boolean;
  /** When it is made, s. */
  at_s?: number;
}

/** The tools: what a press on the ground does. */
export type GroundTool = "dig" | "raise" | "level" | "cut" | "bank" | "dam";
export const GROUND_TOOLS: readonly { id: GroundTool; label: string; says: string; line: boolean }[] = [
  { id: "dig", label: "Dig", says: "Take ground away round a spot", line: false },
  { id: "raise", label: "Raise", says: "Add ground round a spot", line: false },
  { id: "level", label: "Level", says: "Bring the ground round a spot to one height: a pad, a floor, a terrace", line: false },
  { id: "cut", label: "Cut", says: "Dig along a line, falling evenly from its first point to its last: a channel, a road through a hill", line: true },
  { id: "bank", label: "Bank", says: "Build up along a line, level with its first point: a causeway, a rampart, a dyke", line: true },
  { id: "dam", label: "Dam", says: "Build a wall across a valley, as short as it can be, and let the river fill a lake behind it", line: false },
];

/** The shape a tool makes at the points pressed (`ground` their heights), `wide_m` across its full change, `by_m` deep or high. */
export function toolShape(tool: GroundTool, points: readonly { lat: number; lon: number; z: number }[], wide_m: number, by_m: number): GroundShape | null {
  if (!points.length || !(wide_m > 0)) return null;
  const line = points.map((p): [number, number] => [p.lat, p.lon]);
  const by = Math.abs(by_m);
  const shape = (change: GroundShape["change"], side_m: number, only?: "dig" | "fill"): GroundShape => ({ line, half_width_m: wide_m / 2, side_m, change, ...(only ? { only } : {}) });
  // Sides stand at about 40 degrees, which loose ground holds: the fade is steepest half way, at 1.5 times its mean.
  const side = Math.max(1, 1.8 * by);
  const z = points[0]!.z;
  switch (tool) {
    case "dig":
      return by > 0 ? shape({ by_m: -by }, side) : null;
    case "raise":
      return by > 0 ? shape({ by_m: by }, side) : null;
    case "level":
      return shape({ to_m: [z] }, Math.max(2, wide_m / 4));
    case "cut": {
      if (line.length < 2 || !(by > 0)) return null;
      // Water runs down it: its floor never rises on the way.
      let low = Infinity;
      const floor = points.map((p) => (low = Math.min(low, p.z - by)));
      return shape({ to_m: floor }, side, "dig");
    }
    case "bank":
      return line.length < 2 || !(by > 0) ? null : shape({ to_m: line.map(() => z + by) }, side, "fill");
    case "dam":
      // Its line is found on the ground by the kernel (damShape).
      return null;
  }
}

/** Half the width of a dam's walkway, m; how far under its top the lake is kept; how far its middle bows upstream, as a share of its length. */
const WALKWAY_HALF_M = 4;
export const DAM_FREEBOARD_M = 3;
const BOW = 0.16;
/** Straight pieces a bowed wall is laid in. */
const BOW_PIECES = 16;

const RAD = Math.PI / 180;
/** Metres east and north of `at` on a flat sheet there, and back: a wall is short enough for it. */
const flat = (at: readonly [number, number], p: readonly [number, number], radius_m: number): [number, number] => [(((p[1] - at[1] + 540) % 360) - 180) * RAD * radius_m * Math.cos(at[0] * RAD), (p[0] - at[0]) * RAD * radius_m];
const back = (at: readonly [number, number], [x, y]: readonly [number, number], radius_m: number): [number, number] => [at[0] + y / radius_m / RAD, at[1] + x / (radius_m * Math.cos(at[0] * RAD)) / RAD];

/** Which side of a dam its lake lies on: +1 to the left of its line from first point to last, -1 to the right. */
export function lakeSide(dam: Pick<Dam, "wall" | "lake">, radius_m: number): 1 | -1 {
  const l = dam.lake;
  if (!l?.rows.length) return 1;
  let [x, y, n] = [0, 0, 0];
  for (const [j, a, b] of l.rows) ((n += b - a + 1), (x += ((a + b) / 2) * (b - a + 1)), (y += j * (b - a + 1)));
  const a = dam.wall[0]!;
  const b = flat(a, dam.wall[dam.wall.length - 1]!, radius_m);
  const m = flat(a, l.middle, radius_m);
  return b[0] * (m[1] + (y / n) * l.cell_m) - b[1] * (m[0] + (x / n) * l.cell_m) >= 0 ? 1 : -1;
}

/** A dam's wall bowed toward its lake, as an arch leans on its valley's sides. */
export function bowed(dam: Pick<Dam, "wall" | "lake">, radius_m: number): [number, number][] {
  const a = dam.wall[0]!;
  const b = flat(a, dam.wall[dam.wall.length - 1]!, radius_m);
  const side = lakeSide(dam, radius_m);
  return Array.from({ length: BOW_PIECES + 1 }, (_, i) => {
    const t = i / BOW_PIECES;
    const out = 4 * BOW * t * (1 - t) * side;
    return back(a, [b[0] * t - b[1] * out, b[1] * t + b[0] * out], radius_m);
  });
}

/** The groundwork a dam is kept as: a wall filled up to its top, with a way along it. */
export function damShape(dam: Pick<Dam, "wall" | "crest_m">, freeboard_m = DAM_FREEBOARD_M): GroundShape {
  return { line: dam.wall.map(([la, lo]): [number, number] => [la, lo]), half_width_m: WALKWAY_HALF_M, side_m: 0, change: { to_m: [dam.crest_m] }, only: "fill", freeboard_m };
}

/** The groundwork that widens a dam's lake: a basin dug along it, from the wall's shoulders back. Null where the lake is
 * too short for one. */
export function basinShape(dam: Pick<Dam, "wall" | "lake" | "length_m">, radius_m: number, b: { long_m: number; half_m: number; deep_m: number }): GroundShape | null {
  const l = dam.lake;
  if (!l?.rows.length) return null;
  const a = dam.wall[0]!;
  const mid = dam.wall[dam.wall.length >> 1]!;
  const o = flat(a, l.middle, radius_m);
  const m = flat(a, mid, radius_m);
  // The lake's own middle line: its cells gathered by how far they lie from the wall.
  const bins = new Map<number, [number, number, number]>();
  for (const [j, from, to] of l.rows)
    for (let i = from; i <= to; i++) {
      const p: [number, number] = [o[0] + i * l.cell_m, o[1] + j * l.cell_m];
      const k = Math.floor(Math.hypot(p[0] - m[0], p[1] - m[1]) / BASIN_STEP_M);
      const q = bins.get(k) ?? [0, 0, 0];
      bins.set(k, [q[0] + p[0], q[1] + p[1], q[2] + 1]);
    }
  // Clear of the wall and of what stands at its ends.
  const from_m = Math.max(dam.length_m / 2, 0) + b.half_m;
  const line = [...bins].filter(([k]) => k * BASIN_STEP_M >= from_m && k * BASIN_STEP_M <= from_m + b.long_m).sort((x, y) => x[0] - y[0]).map(([, [x, y, n]]) => back(a, [x / n, y / n], radius_m));
  if (line.length < 2) return null;
  return { line, half_width_m: b.half_m, side_m: b.deep_m * BASIN_SIDE, change: { to_m: [l.level_m - b.deep_m] }, only: "dig" };
}
/** The basin's line is laid in pieces this long, m, and its sides run out this many metres for each it is deep. */
const BASIN_STEP_M = 250;
const BASIN_SIDE = 4;

/** The shortest wall this high through a place, bowed toward the lake it holds, and what the kernel says of it. */
export async function damThrough(k: Pick<ViewSession, "readDams">, where: { system: string; body: string; at_s?: number }, at: [number, number], height_m: number, radius_m: number, more: { freeboard_m?: number; storm?: DamStorm } = {}): Promise<{ dam: Dam | null; why: string; liquid?: string }> {
  if (!k.readDams) return { dam: null, why: "This screen cannot read where a dam would hold." };
  const first = await k.readDams({ ...where, through: at, height_m });
  if (!first.ok) return { dam: null, why: first.message };
  const straight = first.read.dams[0];
  if (!straight) return { dam: null, why: first.read.why ?? "no wall fits here" };
  const r = straight.lake ? await k.readDams({ ...where, wall: bowed(straight, radius_m), crest_m: straight.crest_m, ...more }) : first;
  return { dam: (r.ok && r.read.dams[0]) || straight, why: "", ...(first.read.liquid ? { liquid: first.read.liquid } : {}) };
}

const size = (m: number) => (m >= 1000 ? `${sayNumber(m / 1000, 2)} km` : `${sayNumber(m, 2)} m`);
const area = (m2: number) => (m2 >= 1e5 ? `${sayNumber(m2 / 1e6, 2)} km²` : `${sayNumber(m2, 2)} m²`);
const YEAR = Number(YEAR_S);
const HOUR = 60 * 60;
const DAY = 24 * HOUR;
const lasts = (s: number) => (s >= 2 * YEAR ? `${sayNumber(s / YEAR, 2)} years` : s >= 2 * DAY ? `${sayNumber(s / DAY, 2)} days` : s >= 2 * HOUR ? `${sayNumber(s / HOUR, 2)} hours` : `${sayNumber(s / 60, 2)} minutes`);

/** A dam and its lake in a sentence or two. */
export function damSays(dam: Dam, liquid?: string): string {
  const l = dam.lake;
  const wall = `A wall ${size(dam.crest_m - dam.foot_m)} high and ${size(dam.length_m)} long`;
  if (!l) return `${wall}. It holds nothing back here.`;
  const held = `holds back a lake${liquid && liquid !== "water" ? ` of ${liquid}` : ""} ${size(l.level_m - dam.foot_m)} deep at the wall, ${l.runs_on ? "more than " : ""}${size(l.reaches_m)} long, ${l.runs_on ? "more than " : ""}${area(l.area_m2)}`;
  const spills = l.spills ? " It stands lower than the wall because it finds a gap in the ground to leave by." : "";
  const fill = l.holds?.filling_time_s ? ` The river would take ${l.runs_on ? "more than " : ""}${lasts(l.holds.filling_time_s)} to fill it.` : dam.river ? "" : " No river runs here to fill it.";
  return `${wall} ${held}.${spills}${fill}`;
}

/** What a dam's flood does, a line each, with what it does at each named place (in the order the storm was asked with). */
export function floodSays(dam: Dam, water: DamWater, places: readonly string[]): string[] {
  const f = dam.flood;
  if (!f) return [];
  if (f.why) return [`No flood to follow: ${f.why}.`];
  if (water === "spill" && !f.spill) return ["The lake holds this rain: none goes over the wall."];
  const down = water === "spill" ? f.spill! : f.breaks;
  const flow = (q: number) => `${sayNumber(q, 2)} m³ a second`;
  const head = water === "spill" ? `The lake tops the wall ${lasts(f.over_after_s ?? 0)} after the rain starts. ${flow(f.over_m3_s)} goes over it, ${size(f.over_deep_m)} deep.` : `The wall gives way: ${flow(f.break_m3_s)} at once.`;
  const met = places.flatMap((name, i) => (down.places[i] ? [{ name, ...down.places[i]! }] : [])).sort((p, q) => p.after_s - q.after_s);
  const wet = met.filter((p) => p.deep_m > 0.05);
  const dry = met.filter((p) => !(p.deep_m > 0.05)).map((p) => p.name);
  const at = [...wet.map((p) => `${p.name}: ${size(p.deep_m)} under water, ${lasts(p.after_s)} later.`), ...(dry.length ? [`Dry: ${dry.join(", ")}.`] : [])];
  return [head, ...at];
}

/** The levelled ground people built on, whose fate in a flood is told. */
export const floodPlaces = (works: readonly Groundwork[]): Groundwork[] => works.filter((k) => k.name && k.shape.line.length === 1 && "to_m" in k.shape.change && !k.shape.under);

/**
 * The dams of `works` (one list, by its works' ids) as someone told only `told` of them has them: by the ids they were
 * given, with a flood saying what it does to the places they know of. A work is the same one when it has the same shape.
 */
export function toldDams(works: readonly Groundwork[], told: readonly Groundwork[], dams: Readonly<Record<string, Dam>>): Record<string, Dam> {
  const shape = (g: Groundwork) => JSON.stringify(g.shape);
  const places = floodPlaces(works).map(shape);
  const theirs = floodPlaces(told).map((g) => places.indexOf(shape(g)));
  return Object.fromEntries(
    told.flatMap((t) => {
      const of = works.find((g) => dams[g.id] && shape(g) === shape(t));
      if (!of) return [];
      const d = dams[of.id]!;
      const down = <F extends Flood>(f: F): F => ({ ...f, places: theirs.map((i) => f.places[i] ?? null) });
      return [[t.id, d.flood ? { ...d, flood: { ...d.flood, ...(d.flood.spill ? { spill: down(d.flood.spill) } : {}), ...(d.flood.breaks ? { breaks: down(d.flood.breaks) } : {}) } } : d]];
    }),
  );
}

/** Something placed on a world's ground that work may be done for. */
export interface StandsThere {
  /** Its address. */
  id: string;
  lat_deg: number;
  lon_deg: number;
  /** Players do not know of it. */
  gm_only?: boolean;
}

/** How near a thing only the game master knows of new work is taken to be for it, m from the work's edge. */
export const DUG_FOR_M = 200;

/**
 * The thing new ground work is taken to be for, by its address: what the work it digs into was made for (a cave widened, a
 * pit dug deeper), else the nearest thing standing close by that players do not know of, so digging there gives nothing
 * away. Undefined: for no thing, and players see it. Only a first answer: the game master can say otherwise.
 */
export function dugFor(shape: GroundShape, radius_m: number, works: readonly Pick<Groundwork, "shape" | "kind" | "made_for">[], things: readonly StandsThere[]): string | undefined {
  const [la, lo] = shape.line[0]!;
  const k = (radius_m * Math.PI) / 180;
  const flat = (line: readonly (readonly [number, number])[]) => line.map(([a, b]): [number, number] => [(((b - lo + 540) % 360) - 180) * k * Math.cos((la * Math.PI) / 180), (a - la) * k]);
  const reach = (g: GroundShape) => g.half_width_m + g.side_m;
  const here = flat(shape.line);
  const met = works.filter((w) => w.made_for && w.kind !== LANDING_MARK && apart(here, flat(w.shape.line)) <= reach(shape) + reach(w.shape));
  if (met.length) return met[met.length - 1]!.made_for!;
  const near = things.filter((t) => t.gm_only).map((t) => ({ id: t.id, m: apart(here, flat([[t.lat_deg, t.lon_deg]])) - reach(shape) })).sort((a, b) => a.m - b.m)[0];
  return near && near.m <= DUG_FOR_M ? near.id : undefined;
}

type Flat = readonly (readonly [number, number])[];

/** How far apart two lines run at their nearest, 0 where they cross. */
function apart(a: Flat, b: Flat): number {
  const legs = (l: Flat) => (l.length > 1 ? l.slice(1).map((q, i) => [l[i]!, q] as const) : [[l[0]!, l[0]!] as const]);
  const side = (p: Flat[number], q: Flat[number], r: Flat[number]) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const off = (r: Flat[number], [p, q]: readonly [Flat[number], Flat[number]]) => {
    const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
    const l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((r[0] - p[0]) * dx + (r[1] - p[1]) * dy) / l2)) : 0;
    return Math.hypot(r[0] - p[0] - t * dx, r[1] - p[1] - t * dy);
  };
  let least = Infinity;
  for (const u of legs(a))
    for (const v of legs(b)) {
      if (side(u[0], u[1], v[0]) * side(u[0], u[1], v[1]) < 0 && side(v[0], v[1], u[0]) * side(v[0], v[1], u[1]) < 0) return 0;
      least = Math.min(least, off(u[0], v), off(u[1], v), off(v[0], u), off(v[1], u));
    }
  return least;
}

/** The id of a new groundwork: one after the last standing, since an id used before keeps its place in the order laid. */
export function nextGroundworkId(standing: readonly { id: string }[]): string {
  const n = standing.map((g) => Number(/^ground-(\d+)$/.exec(g.id)?.[1] ?? 0));
  return `ground-${Math.max(0, ...n) + 1}`;
}

const metres = (m: number) => sayNumber(Math.abs(m), 0, { upTo: Math.abs(m) >= 10 ? 0 : 1 });

/** Rock moved, in words a person can picture. */
export function rockSays(dug_m3: number, filled_m3: number): string {
  const size = (v: number) => (v >= 1e9 ? `${sayNumber(v / 1e9, 2)} km³` : `${sayNumber(v, 2)} m³`);
  const parts = [...(dug_m3 >= 0.5 ? [`digs out ${size(dug_m3)}`] : []), ...(filled_m3 >= 0.5 ? [`fills in ${size(filled_m3)}`] : [])];
  return parts.length ? parts.join(", ") : "moves no ground";
}

/** What a press on the ground says. `now_m` is its height as it stands, `was_m` before anyone worked it. */
export interface SpotSays {
  title: string;
  lines: string[];
  /** The last work that reaches the spot and may be told of (its place in the list), for the game master's controls. */
  work?: number;
}

/**
 * What is said of a spot of ground. `did` is what each work did there, in the order made. Players see only what the
 * record told them: ground passed off as natural is an ordinary natural feature, by its name if it has one. Over the
 * spot may stand the lake a dam holds (`lake`: which work's, and its surface): the press met that, not the bed under it.
 */
export function spotSays(works: readonly Groundwork[], did: readonly { work: number; by_m: number }[], spot: { now_m: number; was_m: number; material?: string; sea?: boolean; lake?: { work: number; level_m: number } }): SpotSays {
  const up = (z: number) => `${metres(z)} m ${z < 0 ? "below" : "above"} ${spot.sea ? "sea level" : "this world's zero height"}`;
  const height = `${up(spot.now_m)}${spot.material ? `, ${spot.material}` : ""}.`;
  const held = spot.lake && works[spot.lake.work];
  if (spot.lake && held && spot.lake.level_m > spot.now_m) {
    const deep = `a lake, ${metres(spot.lake.level_m - spot.now_m)} m deep here`;
    const surface = `Its surface is ${up(spot.lake.level_m)}.`;
    if (!held.artificial) return { title: deep.replace(/^a/, "A"), lines: [surface] };
    const told = held.natural === undefined ? [] : [held.natural ? `Players are told it is a natural feature, ${held.natural}.` : "Players are told it is natural."];
    return { title: `Artificial: ${deep}`, lines: [`Held back by ${held.name || "a dam"}.`, ...told, surface], work: spot.lake.work };
  }
  // Less than a hand's depth is the fade at a work's edge, not something anyone would see; what a landing left is seen by its bare ground.
  const slight = (g: Groundwork) => g.kind === LANDING_MARK || g.kind === WHEEL_TRACKS;
  const here = did.filter((d) => works[d.work] && Math.abs(d.by_m) >= (slight(works[d.work]!) ? 0.005 : 0.05));
  if (!here.length) return { title: "Natural ground", lines: [height] };
  const last = here[here.length - 1]!.work;
  const known = here.filter((d) => works[d.work]!.artificial);
  if (!known.length) {
    const name = [...here].reverse().map((d) => works[d.work]!.name).find((n) => n);
    return { title: name || "Natural ground", lines: [height] };
  }
  const by = known.reduce((s, d) => s + d.by_m, 0);
  const lines: string[] = [];
  const dam = works[last]!.artificial && works[last]!.shape.freeboard_m !== undefined;
  for (const d of [...known].reverse()) {
    const w = works[d.work]!;
    // A dam says it is one in the title.
    const kind = w.kind && !(dam && w === works[last]) ? w.kind : "";
    const who = [w.name && kind ? `${w.name} (${kind})` : w.name || kind.replace(/^./, (c) => c.toUpperCase()), w.made_by ? `${w.name || kind ? "made" : "Made"} by ${w.made_by}` : ""].filter(Boolean).join(", ");
    // The benches of one pit say what it is once.
    if (who && !lines.includes(`${who}.`)) lines.push(`${who}.`);
    if (w.natural !== undefined) {
      const told = w.natural ? `Players are told it is a natural feature, ${w.natural}.` : "Players are told it is natural.";
      if (!lines.includes(told)) lines.push(told);
    }
  }
  // Only who knows of every work here can say what the ground was.
  lines.push(known.length === here.length ? `The ground here was ${up(spot.was_m)}; it is now ${spot.now_m < 0 !== spot.was_m < 0 ? up(spot.now_m) : `${metres(spot.now_m)} m`}.` : height);
  if (dam) return { title: `Artificial: a dam, ${metres(by)} m high here`, lines, work: last };
  if (known.every((d) => works[d.work]!.kind === WHEEL_TRACKS)) return { title: `Wheel tracks, ${say(Math.abs(by), "length", undefined, { sig: 2 }).text} deep`, lines, work: last };
  return { title: Math.abs(by) < 0.05 ? "Artificial: worked over" : by < 0 ? `Artificial: dug out, ${metres(by)} m` : `Artificial: filled in, ${metres(by)} m`, lines, work: last };
}

/** The undo stack's field for a groundwork: before and after hold the draft that stood, or only the date where there was none. */
export const GROUNDWORK = "groundwork";

const draftOf = (g: Groundwork): GroundworkDraft => ({
  world: g.world,
  id: g.id,
  shape: g.shape,
  ...(g.name ? { name: g.name } : {}),
  ...(g.made_by ? { made_by: g.made_by } : {}),
  ...(g.kind ? { kind: g.kind } : {}),
  ...(g.made_for ? { made_for: g.made_for } : {}),
  ...(g.natural !== undefined ? { natural: g.natural } : {}),
  ...(g.reason ? { reason: g.reason } : {}),
});

/** The intent that has a groundwork stand as `now` from `at_s` on (null: gone). */
export function groundworkIntent(address: string, now: GroundworkDraft | null, at_s: number): { kind: "write"; op: "set_groundwork"; ask: Json } {
  const cut = address.lastIndexOf("/groundwork:");
  const gone = { world: address.slice(0, cut), id: address.slice(cut + "/groundwork:".length), withdraw: true };
  // Plain data: an entry read back from the undo stack is the page's own live state, which no worker can be sent.
  return { kind: "write", op: "set_groundwork", ask: JSON.parse(JSON.stringify({ ...(now ?? gone), at_s: Math.round(at_s) })) as Json };
}

/** Take a groundwork back to how it stood on one side of an entry of the undo stack. */
export function groundworkBack(e: AppliedEdit, now_s: number): ReturnType<typeof groundworkIntent> {
  const [to, from] = [e.before.value, e.after.value] as unknown as GroundworkDraft[];
  return groundworkIntent(e.address, to!.shape ? to! : null, Math.max(now_s, to!.at_s ?? 0, from!.at_s ?? 0));
}

/** Works dug or heaped as one thing: the benches of a pit are rounds of one kind and name about one middle. */
export function oneWork(a: Groundwork, b: Groundwork): boolean {
  if (a === b) return true;
  // One drive's tracks are laid in several lines at one moment.
  if (a.kind === WHEEL_TRACKS && b.kind === WHEEL_TRACKS) return a.since_s !== undefined && a.since_s === b.since_s;
  const [p, q] = [a.shape.line, b.shape.line];
  // A landing's sweep, pit and dents: its feet stand round the middle of the others.
  if (a.kind === LANDING_MARK && b.kind === LANDING_MARK) {
    const [feet, dish] = a.shape.spots ? [a, b] : [b, a];
    const [la, lo] = dish.shape.line[0]!;
    if (feet.shape.spots && !dish.shape.spots) return [la, lo].every((v, k) => Math.min(...feet.shape.line.map((f) => f[k]!)) <= v && v <= Math.max(...feet.shape.line.map((f) => f[k]!)));
  }
  return !!(a.name || a.kind) && a.name === b.name && a.kind === b.kind && p.length === 1 && q.length === 1 && p[0]![0] === q[0]![0] && p[0]![1] === q[0]![1];
}

/** What kind of thing the mark a landing leaves is (LB1). */
export const LANDING_MARK = "landing mark";

/** What kind of thing the ruts a drive leaves are (GV2b). */
export const WHEEL_TRACKS = "wheel tracks";

/** The mark a landing left, in words; "" where it left none. */
export function scarSays(s: LandingScar): string {
  const long = (m: number) => (m < 1 ? `${sayNumber(100 * m, 2)} cm` : say(m, "length", undefined, { sig: 2 }).text);
  const did = [
    s.swept && s.swept.depth_m >= 0.005 ? `swept the ground ${long(s.swept.depth_m)} deep, out to ${long(s.swept.radius_m)}` : s.swept ? `blew the dust away, out to ${long(s.dust_m)}` : "",
    s.pit ? `dug a pit ${long(s.pit.depth_m)} deep and ${long(2 * s.pit.radius_m)} wide${s.to_rock ? ", down to the rock" : ""}` : "",
  ].filter(Boolean);
  const engines = did.length ? `The engines ${did.join(" and ")}.` : "";
  return [engines, s.foot_m && s.foot_m >= 0.005 ? `The feet sank ${long(s.foot_m)}.` : ""].filter(Boolean).join(" ");
}

/** What people have made of the ground, for a map: one mark for each work known to be somebody's, by its name or what it is. Wheel tracks are for the ground, not the map. */
export function madeGround(works: readonly Groundwork[]): PointOfInterest[] {
  const seen: Groundwork[] = [];
  for (const w of works) if (w.artificial && (w.name || w.kind) && w.kind !== WHEEL_TRACKS && !seen.some((s) => oneWork(s, w))) seen.push(w);
  return seen.map((w) => {
    const [lat_deg, lon_deg] = w.shape.line[w.shape.line.length >> 1]!;
    return { id: w.groundwork, name: w.name || w.kind!.replace(/^./, (c) => c.toUpperCase()), kind: `${w.kind || "ground worked"}, artificial`, lat_deg, lon_deg, size_m: 2 * (w.shape.half_width_m + w.shape.side_m), notable: true, from: "place" };
  });
}

/** Make, change or take away a groundwork as one change with one Undo. `was` is the one that stands there now, if any;
 * `joined`: it is part of the deed noted just before it. */
export async function commitGroundwork(session: ViewSession, ws: Pick<Workspace, "noteApplied">, was: Groundwork | null, now: GroundworkDraft | null, at_s: number, joined = false): Promise<IntentResult> {
  const r = await session.send(groundworkIntent(addressOf(was, now), now, at_s));
  if (r.status === "applied") noteWork(ws, was, now, at_s, r.event_id, joined);
  return r;
}

/**
 * Make several new groundworks as one change with one Undo (the parts of a landing's mark). They are all sent before the
 * first is answered, so what the screens read again after a change is read once, not once for each. Returns those made.
 */
export async function commitGroundworks(session: ViewSession, ws: Pick<Workspace, "noteApplied">, drafts: readonly GroundworkDraft[], at_s: number): Promise<GroundworkDraft[]> {
  const got = await Promise.all(drafts.map((d) => session.send(groundworkIntent(addressOf(null, d), d, at_s))));
  const made: GroundworkDraft[] = [];
  got.forEach((r, i) => {
    if (r.status !== "applied") return;
    noteWork(ws, null, drafts[i]!, at_s, r.event_id, made.length > 0);
    made.push(drafts[i]!);
  });
  return made;
}

const addressOf = (was: Groundwork | null, now: GroundworkDraft | null) => was?.groundwork ?? `${now!.world}/groundwork:${now!.id}`;

function noteWork(ws: Pick<Workspace, "noteApplied">, was: Groundwork | null, now: GroundworkDraft | null, at_s: number, event_id: AppliedEdit["event_id"], joined: boolean) {
  // An Undo is never dated before what it takes back, wherever the clock has been moved to since.
  const side = (d: GroundworkDraft | null): AppliedEdit["before"] => ({ value: (d ? { ...d, at_s } : { at_s }) as unknown as Json, display: d ? d.name || "ground worked" : "ground as it was" });
  ws.noteApplied({ address: addressOf(was, now), field: GROUNDWORK, before: side(was ? draftOf(was) : null), after: side(now), event_id, ...(joined ? { joined: true as const } : {}) });
}
