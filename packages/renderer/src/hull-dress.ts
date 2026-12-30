// How a megastructure is dressed (MY0; design SSE4-megastructure-shipyard-design.md 4 and 6): `form.dress` on its record, all
// of it optional, and the pack's table of districts and styles (base-ships `hull_districts` and `hull_styles`). Looks only: the kernel carries the
// dress and reads none of it but `docks`, the ports in use (sse-nav forms.rs `Opened`). One quiet colour to a hull; districts differ in tone, shine and relief, never in hue (Alex, 27
// Dec 2026: "less like a football design"), and the great dish is a bowl sunk in it ("the antenna sunk").
import type { Livery } from "./belly-lander.ts";
import type { DistrictRule } from "./hull-rule.ts";

export const DRESS_FORMAT = "sse.dress/1";
export const CARVED = ["dish", "mouth", "trench"] as const;
export type Carved = (typeof CARVED)[number];

/** One big placed thing, cut into the hull. */
export interface HullFeature {
  id: string;
  kind: Carved;
  /** The named face it is on: a ball's or a torus's "hull", a cylinder's "wall", a disc's "top". */
  sheet: string;
  /** Where on that face: round it and up it, 0 to 1. */
  at: [number, number];
  /** A dish's or a mouth's width, a trench's width, metres. */
  size_m: number;
  depth_m?: number;
  /** A trench's length round the hull, degrees (360 goes all the way round), and how it is turned from running level. */
  long_deg?: number;
  turn_deg?: number;
}
export interface HullDress {
  format?: typeof DRESS_FORMAT;
  style?: string;
  /** Roll again changes only this. */
  seed?: number;
  busy?: number;
  worn?: number;
  lit?: number;
  ports?: number;
  livery?: Livery;
  /** Absent: the style's usual ones, placed by the seed. */
  features?: HullFeature[];
  /** Kept as they came for the packages that read them (MY5, MY7). */
  pinned?: unknown[];
  /** The hull's ports that are in use or have a name: a hull has too many to list (form-hull.ts `OpenPort`). */
  docks?: { id: string; name: string; off_m: [number, number, number]; door_m?: [number, number] }[];
  inside?: unknown;
}
export const MAX_FEATURES = 64;
export const MAX_DOCKS = 64;
/** Carved features drawn at once: each is looked at by every pixel of the hull. */
export const MAX_CARVED = 8;

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** The reasons a dress is refused, or none. */
export function checkDress(d: unknown): string[] {
  if (!isObj(d)) return ["dress must be an object"];
  const why: string[] = [];
  const known = ["format", "style", "seed", "busy", "worn", "lit", "ports", "livery", "features", "pinned", "docks", "inside"];
  for (const f of Object.keys(d)) if (!known.includes(f)) why.push(`dress: unknown field "${f}"`);
  if (d.format !== undefined && d.format !== DRESS_FORMAT) why.push(`dress: format must be "${DRESS_FORMAT}"`);
  if (d.style !== undefined && typeof d.style !== "string") why.push("dress: style must be a style's id");
  if (d.seed !== undefined && (!Number.isInteger(d.seed) || (d.seed as number) < 0 || (d.seed as number) > 0xffffffff)) why.push("dress: seed must be a whole number from 0 to 4294967295");
  for (const f of ["busy", "worn", "lit", "ports"]) if (d[f] !== undefined && (!isNum(d[f]) || (d[f] as number) < 0 || (d[f] as number) > 1)) why.push(`dress: ${f} must be from 0 to 1`);
  if (d.docks !== undefined) {
    if (!Array.isArray(d.docks) || d.docks.length > MAX_DOCKS) why.push(`dress: docks must be a list of at most ${MAX_DOCKS}`);
    else if (!d.docks.every((o: unknown) => isObj(o) && typeof o.id === "string" && typeof o.name === "string" && Array.isArray(o.off_m) && o.off_m.length === 3 && o.off_m.every(isNum) && (o.door_m === undefined || (Array.isArray(o.door_m) && o.door_m.length === 2 && o.door_m.every(isNum))))) why.push("dress: each dock needs an id, a name and off_m, three numbers; door_m is two");
  }
  if (d.features === undefined) return why;
  if (!Array.isArray(d.features) || d.features.length > MAX_FEATURES) return [...why, `dress: features must be a list of at most ${MAX_FEATURES}`];
  if (d.features.length > MAX_CARVED) why.push(`dress: at most ${MAX_CARVED} features are carved`);
  d.features.forEach((f: unknown, i) => {
    const name = `dress: feature ${i + 1}`;
    if (!isObj(f)) return void why.push(`${name} must be an object`);
    for (const k of Object.keys(f)) if (!["id", "kind", "sheet", "at", "size_m", "depth_m", "long_deg", "turn_deg"].includes(k)) why.push(`${name}: unknown field "${k}"`);
    if (typeof f.id !== "string" || typeof f.sheet !== "string") why.push(`${name}: id and sheet must be words`);
    if (!CARVED.includes(f.kind as Carved)) why.push(`${name}: kind must be one of ${CARVED.join(", ")}`);
    if (!Array.isArray(f.at) || f.at.length !== 2 || !f.at.every((v) => isNum(v) && v >= 0 && v <= 1)) why.push(`${name}: at must be two numbers from 0 to 1`);
    if (!isNum(f.size_m) || f.size_m <= 0) why.push(`${name}: size_m must be above 0`);
    if (f.depth_m !== undefined && (!isNum(f.depth_m) || f.depth_m <= 0)) why.push(`${name}: depth_m must be above 0`);
    if (f.long_deg !== undefined && (!isNum(f.long_deg) || f.long_deg <= 0 || f.long_deg > 360)) why.push(`${name}: long_deg must be above 0 and at most 360`);
    if (f.turn_deg !== undefined && !isNum(f.turn_deg)) why.push(`${name}: turn_deg must be a number`);
  });
  return why;
}

/** A row of the pack's district table. */
export interface District extends DistrictRule<number> {
  id: string;
  name: string;
  /** Its paint against the hull's own, and how it shines. */
  tone: number;
  rough: number;
  metal: number;
  /** How much of its walls is lit windows, and how many lamps stand on it, at Lit 1. */
  windows: number;
  lamps: number;
  /** Where it would rather be: how much more of it there is towards the poles, and in the carved places. */
  polar?: number;
  carved?: number;
}
/** A style: one colour, and how much of each district. */
export interface HullStyle {
  id: string;
  name: string;
  colour: [number, number, number];
  lamp: [number, number, number];
  shares: Record<string, number>;
  /** The carved features it usually has. */
  usual: Partial<Record<Carved, number>>;
}
export interface HullTables {
  districts: District[];
  styles: HullStyle[];
}
export const MAX_DISTRICTS = 7;
/** Lit rooms and lamps against a white surface in full sunlight. */
export const GLOW = 0.6;

/** The pack's tables (`provides.other` of base-ships, or of a pack that adds to it), or why they cannot be read. */
export function readHullTables(other: { hull_districts?: unknown; hull_styles?: unknown } | undefined): { tables: HullTables | null; why: string[] } {
  if (!Array.isArray(other?.hull_districts) || !Array.isArray(other.hull_styles)) return { tables: null, why: ["hull_districts and hull_styles must be lists"] };
  const [districts, styles] = [other.hull_districts as District[], other.hull_styles as HullStyle[]];
  const why: string[] = [];
  if (!districts.length || districts.length > MAX_DISTRICTS) why.push(`hull_districts: from 1 to ${MAX_DISTRICTS} rows`);
  if (!styles.length) why.push("hull_styles: at least one row");
  for (const d of districts) {
    for (const f of ["raise", "stop", "port", "rough", "metal", "windows", "lamps"] as const) if (!isNum(d[f]) || d[f] < 0 || d[f] > 1) why.push(`district ${d.id}: ${f} must be from 0 to 1`);
    for (const f of ["relief", "cap_m", "street_m", "tone"] as const) if (!isNum(d[f]) || d[f] < 0) why.push(`district ${d.id}: ${f} must be 0 or more`);
  }
  const ids = new Set(districts.map((d) => d.id));
  if (ids.size !== districts.length) why.push("hull_districts: two rows have one id");
  for (const s of styles) {
    for (const d of Object.keys(s.shares ?? {})) if (!ids.has(d)) why.push(`style ${s.id}: no district "${d}"`);
    if (!Object.values(s.shares ?? {}).some((x) => x > 0)) why.push(`style ${s.id}: no shares`);
    if (![s.colour, s.lamp].every((c) => Array.isArray(c) && c.length === 3 && c.every(isNum))) why.push(`style ${s.id}: colour and lamp must be three numbers`);
  }
  return { tables: why.length ? null : { districts, styles }, why };
}

/** A dress with nothing left out, against the tables. */
export interface Worn {
  style: HullStyle;
  seed: number;
  busy: number;
  worn: number;
  lit: number;
  ports: number;
  /** The districts as this dress has them: the sliders put in. */
  districts: District[];
}
export function wear(d: HullDress, t: HullTables): Worn {
  const style = t.styles.find((s) => s.id === d.style) ?? t.styles[0]!;
  const [busy, ports, lit] = [d.busy ?? 0.5, d.ports ?? 0.5, d.lit ?? 0.5];
  const districts = t.districts.map((r) => ({
    ...r,
    raise: Math.min(0.92, r.raise * (0.5 + busy)),
    stop: Math.min(0.9, r.stop * (1.5 - busy)),
    port: Math.min(0.6, r.port * 2 * ports),
    windows: r.windows * lit,
    lamps: r.lamps * lit,
  }));
  return { style, seed: d.seed ?? 0, busy, worn: d.worn ?? 0.35, lit, ports, districts };
}
/** Each district's share of a sheet, added to those before it. `polar`: how near the sheet is to a pole, 0 to 1. */
export function sharesOf(w: Worn, polar: number, carved: boolean): number[] {
  const each = w.districts.map((d) => (w.style.shares[d.id] ?? 0) * (1 + (d.polar ?? 0) * polar) * (carved ? 1 + (d.carved ?? 0) : 1));
  const all = each.reduce((a, b) => a + b, 0) || 1;
  let sum = 0;
  return Array.from({ length: MAX_DISTRICTS }, (_, i) => (sum += (each[i] ?? 0) / all));
}
/**
 * A dressed hull as a speck, before any of it is worth drawing (gpu-hull.ts): its paint on the mean, and the light it gives of
 * itself on the scale of a white surface in full sunlight.
 */
export function farLook(w: Worn): { colour: [number, number, number]; glow: [number, number, number] } {
  const upTo = sharesOf(w, 0, false);
  const mean = (f: (d: District) => number) => w.districts.reduce((sum, d, i) => sum + f(d) * (upTo[i]! - (upTo[i - 1] ?? 0)), 0);
  const [tone, light] = [mean((d) => d.tone), GLOW * mean((d) => 0.05 * d.lamps + 0.11 * d.windows)];
  return { colour: w.style.colour.map((c) => c * tone) as [number, number, number], glow: w.style.lamp.map((c) => c * light) as [number, number, number] };
}
