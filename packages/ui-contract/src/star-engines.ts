// Engines that push a star, as the screens read and write them (kernel `star_engines`): each engine's push and dates,
// where the star goes with them and without, the stars it ends up beside, how far out its worlds go with it. The form
// an engine is written as (`construct.design` `{form: {type, settings, runs}}`) is every megastructure's own.
import type { Json } from "./json.ts";
import { starOnMap } from "./local-map.ts";
import type { MapPoint } from "./your-systems.ts";

export type V3 = [number, number, number];

/** When a built thing works: universe seconds, a condition, or switched off. */
export interface FormRuns {
  from_s?: number;
  to_s?: number;
  when?: unknown;
  off?: boolean;
}
export interface StarEngineForm {
  type: string;
  settings: Record<string, number>;
  runs: FormRuns;
}
export interface StarEngine {
  address: string;
  name: string;
  form: string;
  /** Its `construct.design` as written; null for one being tried and not written. */
  design: Json | null;
  figures: Record<string, number>;
  off: boolean;
  running: boolean;
  push_m_s2: number | null;
  thrust_n: number | null;
  mass_flow_kg_s: number | null;
  runs: { from_s: number; to_s: number; ended: string }[];
}
export interface StarAt {
  mass_msun: number;
  luminosity_lsun: number;
  teff_k: number;
  phase: string;
  dies_s: number;
}
export interface PathPoint {
  t_myr: number;
  free_here: V3;
  pushed_here: V3;
  apart_pc: number;
  /** Toward the galaxy's centre, along its turning, north, pc. */
  apart: V3;
  faster_kms: number;
}
export interface Beside {
  address: string;
  distance_pc: number;
}
export interface StarEnginesRead {
  system: string;
  /** The star the engines push, in the system. */
  star_address: string | null;
  why: string | null;
  now_s: number;
  span_myr: number;
  engines: StarEngine[];
  faults: string[];
  follow: { push_m_s2: number; at_s: number; holds_au: number; outside: string[] } | null;
  stirred: { address: string; within_myr: number }[];
  lifetime: { years: number; moved_km: number; speed_m_s: number } | null;
  path: PathPoint[];
  beside: { free: Beside[]; pushed: Beside[] } | null;
  star_then: { now: StarAt; without: StarAt; with: StarAt } | null;
}

/** The kernel's `star_engines` answer; null when it holds no engine list. */
export function readStarEngines(j: Json): StarEnginesRead | null {
  const o = j as unknown as (Partial<StarEnginesRead> & { system?: string }) | null;
  if (!o || typeof o.system !== "string" || !Array.isArray(o.engines)) return null;
  return {
    system: o.system,
    star_address: o.star_address ?? null,
    why: o.why ?? null,
    now_s: Number(o.now_s ?? 0),
    span_myr: Number(o.span_myr ?? 0),
    engines: o.engines,
    faults: o.faults ?? [],
    follow: o.follow ?? null,
    stirred: o.stirred ?? [],
    lifetime: o.lifetime ?? null,
    path: o.path ?? [],
    beside: o.beside ?? null,
    star_then: o.star_then ?? null,
  };
}

/** One setting an engine has: what it is called, the unit it is typed in and how that turns to the form's own. */
export interface EngineDial {
  id: string;
  words: string;
  unit: string;
  about: string;
  /** What the form holds for one of the typed unit. */
  each: number;
  min: number;
  max: number;
  step: number;
}
const TURN: EngineDial[] = [
  { id: "aim_deg", words: "Push direction", unit: "°", about: "0 is forward, the way the galaxy turns; 90 is toward the galaxy's centre; 180 is back", each: 1, min: -180, max: 180, step: 5 },
  { id: "aim_up_deg", words: "Up out of the disc", unit: "°", about: "90 is the galaxy's north, -90 its south", each: 1, min: -90, max: 90, step: 5 },
];
/** The two engines SSE3 had, by their form's type. */
export const STAR_ENGINES: readonly { type: string; name: string; about: string; start: Record<string, number>; dials: readonly EngineDial[] }[] = [
  {
    type: "shkadov-thruster",
    name: "Shkadov thruster",
    about: "A mirror held up by the star's own light. It sends light back over the star, so the light that leaves goes one way and pushes the star the other. It can only push along the line from the mirror through the star.",
    start: { coverage: 90, reflect: 0.9, aim_deg: 0, aim_up_deg: 0 },
    dials: [
      { id: "coverage", words: "Mirror's half angle", unit: "°", about: "90 covers half the star's sky, and pushes hardest for its size", each: 1, min: 5, max: 175, step: 5 },
      { id: "reflect", words: "Light sent back", unit: "%", about: "what the mirror reflects of the light that falls on it", each: 0.01, min: 0, max: 100, step: 1 },
      ...TURN,
    ],
  },
  {
    type: "caplan-thruster",
    name: "Caplan thruster",
    about: "Gas is lifted off the star and thrown away as a jet. It pushes far harder than a mirror and uses the star up: lighter, dimmer, longer lived, its worlds farther out.",
    start: { mass_flow_kg_s: 1e14, jet_speed_m_s: 3e6, aim_deg: 0, aim_up_deg: 0 },
    dials: [
      { id: "mass_flow_kg_s", words: "Gas thrown away", unit: "billion tonnes a second", about: "never more than a tenth of the star's light can lift", each: 1e12, min: 0, max: 1e6, step: 10 },
      { id: "jet_speed_m_s", words: "Jet speed", unit: "km/s", about: "3,000 km/s is a hundredth of the speed of light", each: 1000, min: 0, max: 290_000, step: 100 },
      ...TURN,
    ],
  },
];
export const engineKind = (type: string) => STAR_ENGINES.find((e) => e.type === type);

/** A new engine of a type, starting at a date. */
export const newEngine = (type: string, from_s: number): StarEngineForm => ({ type, settings: { ...(engineKind(type)?.start ?? {}) }, runs: { from_s } });

/** The engine a construct's design describes, if it is one; the rest of the design is kept in `rest`. */
export function engineOf(design: unknown): { form: StarEngineForm; design: Record<string, unknown> } | null {
  const d = design as { form?: { type?: string; settings?: Record<string, unknown>; runs?: FormRuns } } | null;
  const f = d?.form;
  if (!f || typeof f.type !== "string" || !engineKind(f.type)) return null;
  const settings = Object.fromEntries(Object.entries(f.settings ?? {}).filter((x): x is [string, number] => typeof x[1] === "number"));
  return { form: { type: f.type, settings, runs: { ...(f.runs ?? {}) } }, design: d as Record<string, unknown> };
}

/** The design with its engine as set: everything else about it (its shape, its look) is left as it was. */
export function withEngine(design: Record<string, unknown>, form: StarEngineForm): Record<string, unknown> {
  const was = (design.form ?? {}) as Record<string, unknown>;
  const runs = Object.fromEntries(Object.entries(form.runs).filter(([, v]) => v !== undefined && v !== false));
  return { ...design, form: { ...was, type: form.type, settings: { ...((was.settings as object | undefined) ?? {}), ...form.settings }, runs } };
}

/** Both paths on the star map, round the centre system's place, in the map's unit; null when a parsec has no size there. */
export function pathsOnMap(r: StarEnginesRead, centre: MapPoint, unit: string | null): { free: MapPoint[]; pushed: MapPoint[] } | null {
  const line = (k: "free_here" | "pushed_here") => r.path.map((p) => starOnMap({ xyz_pc: p[k] }, centre, unit));
  const [free, pushed] = [line("free_here"), line("pushed_here")];
  return free.length && [...free, ...pushed].every((p) => p !== null) ? { free: free as MapPoint[], pushed: pushed as MapPoint[] } : null;
}

/**
 * How the new path leaves the old one, seen from the galaxy's north: the old path is held at the middle, so what is
 * drawn is only what the engine did. `across` is along the galaxy's turning, `up` toward its centre, both from -1 to 1
 * of `reach_pc`.
 */
export function apartDrawing(path: readonly PathPoint[]): { reach_pc: number; points: { across: number; up: number; t_myr: number }[] } {
  const reach = Math.max(0, ...path.map((p) => Math.hypot(p.apart[0], p.apart[1])));
  return { reach_pc: reach, points: path.map((p) => ({ across: reach ? p.apart[1] / reach : 0, up: reach ? p.apart[0] / reach : 0, t_myr: p.t_myr })) };
}

/** The stars near the end of one path and not the other, and those near both. */
export function neighboursChange(b: { free: Beside[]; pushed: Beside[] }): { left: Beside[]; met: Beside[]; kept: number } {
  const has = (l: readonly Beside[], x: Beside) => l.some((y) => y.address === x.address);
  return { left: b.free.filter((x) => !has(b.pushed, x)), met: b.pushed.filter((x) => !has(b.free, x)), kept: b.free.filter((x) => has(b.pushed, x)).length };
}
